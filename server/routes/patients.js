'use strict';
/* 患者档案与过敏症 */
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');
const config = require('../config');

async function attachAllergies(patients) {
  if (!patients.length) return patients;
  const ids = patients.map((p) => p.patient_id);
  const marks = ids.map(() => '?').join(',');
  const rows = await db.query(
    `SELECT pa.patient_id, a.allergy_id, a.allergy_name
       FROM patient_allergy pa JOIN allergy a ON a.allergy_id = pa.allergy_id
      WHERE pa.patient_id IN (${marks})
      ORDER BY a.allergy_id`,
    ids
  );
  const map = {};
  for (const r of rows) (map[r.patient_id] = map[r.patient_id] || []).push(r);
  patients.forEach((p) => { p.allergies = map[p.patient_id] || []; });
  return patients;
}

on('GET', '/api/patients', async (ctx) => {
  auth.requireAuth(ctx);
  const q = String(ctx.query.q || '').trim();
  const size = Math.min(Number(ctx.query.size || 30), 200);
  const page = Math.max(Number(ctx.query.page || 1), 1);
  const offset = (page - 1) * size;

  const where = [];
  const params = [];
  if (q) {
    where.push('(p.name LIKE ? OR p.phone LIKE ? OR p.email LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const totalRow = await db.get(`SELECT COUNT(*) AS c FROM patient p ${w}`, params);
  const items = await db.query(
    `SELECT p.*,
            (SELECT MAX(v.visit_date) FROM visit v WHERE v.patient_id = p.patient_id) AS last_visit_date,
            (SELECT COUNT(*) FROM visit v WHERE v.patient_id = p.patient_id) AS visit_count
       FROM patient p ${w}
      ORDER BY p.patient_id DESC
      LIMIT ? OFFSET ?`,
    [...params, size, offset]
  );
  await attachAllergies(items);
  return { items, total: Number(totalRow.c), page, size };
});

on('GET', '/api/patients/:id', async (ctx) => {
  auth.requireAuth(ctx);
  const id = Number(ctx.params.id);
  const p = await db.get('SELECT * FROM patient WHERE patient_id = ?', [id]);
  if (!p) throw new HttpError(404, '患者不存在', 'NOT_FOUND');
  await attachAllergies([p]);

  const visits = await db.query(
    `SELECT v.visit_id, v.visit_date, v.visit_time, v.attended, v.cancelled,
            c.clinic_name, d.name AS dentist_name,
            (SELECT COALESCE(SUM(subtotal), 0) FROM visit_treatment vt WHERE vt.visit_id = v.visit_id) AS amount
       FROM visit v
       JOIN clinic c ON c.clinic_id = v.clinic_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
      WHERE v.patient_id = ?
      ORDER BY v.visit_date DESC, v.visit_time DESC
      LIMIT 20`,
    [id]
  );

  return { patient: p, visits };
});

on('POST', '/api/patients', async (ctx) => {
  auth.requireRole(ctx, ['reception', 'manager', 'admin']);
  const b = ctx.body;
  const required = ['name', 'phone', 'emergency_contact_name', 'emergency_contact_phone'];
  for (const k of required) {
    if (!String(b[k] || '').trim()) {
      throw new HttpError(400, '姓名、电话、紧急联系人姓名与电话为必填项', 'INVALID_INPUT');
    }
  }
  const dup = await db.get('SELECT patient_id FROM patient WHERE phone = ?', [String(b.phone).trim()]);
  if (dup) throw new HttpError(409, '该手机号已存在患者档案', 'DUPLICATE');

  const id = await db.insert('patient', {
    name: String(b.name).trim(),
    date_of_birth: b.date_of_birth || null,
    billing_address: b.billing_address || null,
    phone: String(b.phone).trim(),
    email: b.email || null,
    emergency_contact_name: b.emergency_contact_name,
    emergency_contact_phone: b.emergency_contact_phone,
    created_at: new Date().toISOString().slice(0, 10)
  });

  /* 同步开通患者端（微信小程序）账号：账号 = 手机号，初始口令为演示口令 */
  const existUser = await db.get('SELECT user_id FROM sys_user WHERE account = ?', [String(b.phone).trim()]);
  if (!existUser) {
    await db.insert('sys_user', {
      account: String(b.phone).trim(),
      password_hash: auth.hashPassword(config.auth.demoPassword),
      display_name: String(b.name).trim(),
      role: 'patient',
      patient_id: id,
      phone: String(b.phone).trim(),
      active: 1
    });
  }

  return { patient_id: id, login_account: existUser ? null : String(b.phone).trim() };
});

on('PUT', '/api/patients/:id', async (ctx) => {
  auth.requireRole(ctx, ['reception', 'manager', 'admin']);
  const id = Number(ctx.params.id);
  const b = ctx.body;
  const changes = await db.update('patient', 'patient_id', id, {
    name: b.name,
    date_of_birth: b.date_of_birth,
    billing_address: b.billing_address,
    phone: b.phone,
    email: b.email,
    emergency_contact_name: b.emergency_contact_name,
    emergency_contact_phone: b.emergency_contact_phone
  });
  if (!changes) throw new HttpError(404, '患者不存在', 'NOT_FOUND');

  /* 手机号变更时同步更新患者端登录账号 */
  if (b.phone) {
    const phone = String(b.phone).trim();
    const user = await db.get("SELECT user_id FROM sys_user WHERE patient_id = ? AND role = 'patient'", [id]);
    if (user) {
      const taken = await db.get('SELECT user_id FROM sys_user WHERE account = ? AND user_id <> ?', [phone, user.user_id]);
      if (!taken) {
        await db.update('sys_user', 'user_id', user.user_id, { account: phone, phone, display_name: b.name || undefined });
      }
    }
  }
  return { ok: true };
});

/* 过敏症：患者就诊安全前置，任何角色可读，前台/主管可写 */
on('POST', '/api/patients/:id/allergies', async (ctx) => {
  auth.requireRole(ctx, ['reception', 'manager', 'admin']);
  const patientId = Number(ctx.params.id);
  const allergyId = Number(ctx.body.allergy_id);
  const p = await db.get('SELECT patient_id FROM patient WHERE patient_id = ?', [patientId]);
  if (!p) throw new HttpError(404, '患者不存在', 'NOT_FOUND');
  const a = await db.get('SELECT allergy_id FROM allergy WHERE allergy_id = ?', [allergyId]);
  if (!a) throw new HttpError(404, '过敏症字典中无该项', 'NOT_FOUND');
  const exist = await db.get('SELECT 1 AS x FROM patient_allergy WHERE patient_id = ? AND allergy_id = ?',
    [patientId, allergyId]);
  if (exist) throw new HttpError(409, '该过敏症已记录', 'DUPLICATE');
  await db.insert('patient_allergy', { patient_id: patientId, allergy_id: allergyId });
  return { ok: true };
});

on('DELETE', '/api/patients/:id/allergies/:aid', async (ctx) => {
  auth.requireRole(ctx, ['reception', 'manager', 'admin']);
  await db.run('DELETE FROM patient_allergy WHERE patient_id = ? AND allergy_id = ?',
    [Number(ctx.params.id), Number(ctx.params.aid)]);
  return { ok: true };
});
