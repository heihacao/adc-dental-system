'use strict';
/* 主数据：诊所 / 牙医与资格 / 治疗项目 / 过敏症字典 */
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');

/* ---------------- 诊所 ---------------- */
on('GET', '/api/clinics', async (ctx) => {
  auth.requireAuth(ctx);
  const rows = await db.query(
    `SELECT c.*,
            (SELECT COUNT(*) FROM visit v WHERE v.clinic_id = c.clinic_id) AS visit_count,
            (SELECT COUNT(DISTINCT v.dentist_id) FROM visit v WHERE v.clinic_id = c.clinic_id) AS dentist_count
       FROM clinic c ORDER BY c.clinic_id`
  );
  return { items: rows };
});

on('POST', '/api/clinics', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const b = ctx.body;
  if (!b.clinic_name || !b.postal_address || !b.supervisor_name || !b.phone) {
    throw new HttpError(400, '诊所名称、地址、主管与电话为必填项', 'INVALID_INPUT');
  }
  const id = await db.insert('clinic', {
    clinic_name: b.clinic_name,
    postal_address: b.postal_address,
    supervisor_name: b.supervisor_name,
    phone: b.phone,
    email: b.email || null,
    area_m2: b.area_m2 ? Number(b.area_m2) : null
  });
  return { clinic_id: id };
});

on('PUT', '/api/clinics/:id', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const b = ctx.body;
  await db.update('clinic', 'clinic_id', Number(ctx.params.id), {
    clinic_name: b.clinic_name,
    postal_address: b.postal_address,
    supervisor_name: b.supervisor_name,
    phone: b.phone,
    email: b.email,
    area_m2: b.area_m2 === '' || b.area_m2 === undefined ? undefined : Number(b.area_m2)
  });
  return { ok: true };
});

/* ---------------- 牙医与资格证书 ---------------- */
on('GET', '/api/dentists', async (ctx) => {
  auth.requireAuth(ctx);
  const dentists = await db.query(
    `SELECT d.*,
            (SELECT COUNT(*) FROM visit v WHERE v.dentist_id = d.dentist_id) AS visit_count,
            (SELECT COUNT(*) FROM dentist_qualification q WHERE q.dentist_id = d.dentist_id) AS qualification_count
       FROM dentist d ORDER BY d.dentist_id`
  );
  const quals = await db.query(
    `SELECT dq.dentist_id, q.qualification_id, q.qualification_name, dq.assigned_date
       FROM dentist_qualification dq JOIN qualification q ON q.qualification_id = dq.qualification_id`
  );
  const map = {};
  for (const q of quals) (map[q.dentist_id] = map[q.dentist_id] || []).push(q);
  dentists.forEach((d) => { d.qualifications = map[d.dentist_id] || []; });
  return { items: dentists };
});

on('POST', '/api/dentists', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const b = ctx.body;
  if (!b.name || !b.phone) throw new HttpError(400, '姓名与电话为必填项', 'INVALID_INPUT');
  const id = await db.insert('dentist', {
    name: b.name,
    date_of_birth: b.date_of_birth || null,
    home_address: b.home_address || null,
    phone: b.phone,
    email: b.email || null,
    is_partner: b.is_partner ? 1 : 0
  });
  return { dentist_id: id };
});

on('PUT', '/api/dentists/:id', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const b = ctx.body;
  await db.update('dentist', 'dentist_id', Number(ctx.params.id), {
    name: b.name,
    date_of_birth: b.date_of_birth,
    home_address: b.home_address,
    phone: b.phone,
    email: b.email,
    is_partner: b.is_partner === undefined ? undefined : (b.is_partner ? 1 : 0)
  });
  return { ok: true };
});

on('GET', '/api/qualifications', async (ctx) => {
  auth.requireAuth(ctx);
  const rows = await db.query(
    `SELECT q.*,
            (SELECT COUNT(*) FROM dentist_qualification dq WHERE dq.qualification_id = q.qualification_id) AS holder_count
       FROM qualification q ORDER BY q.qualification_id`
  );
  return { items: rows };
});

on('POST', '/api/qualifications', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const name = String(ctx.body.qualification_name || '').trim();
  if (!name) throw new HttpError(400, '证书名称不能为空', 'INVALID_INPUT');
  const exist = await db.get('SELECT qualification_id FROM qualification WHERE qualification_name = ?', [name]);
  if (exist) throw new HttpError(409, '该资格证书已存在', 'DUPLICATE');
  const id = await db.insert('qualification', { qualification_name: name });
  return { qualification_id: id };
});

/* 分配资格证书：UC-05 的实现 */
on('POST', '/api/dentists/:id/qualifications', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const dentistId = Number(ctx.params.id);
  const qualId = Number(ctx.body.qualification_id);
  if (!qualId) throw new HttpError(400, '请选择资格证书', 'INVALID_INPUT');

  const dentist = await db.get('SELECT dentist_id FROM dentist WHERE dentist_id = ?', [dentistId]);
  if (!dentist) throw new HttpError(404, '牙医不存在', 'NOT_FOUND');
  const qual = await db.get('SELECT qualification_id FROM qualification WHERE qualification_id = ?', [qualId]);
  if (!qual) throw new HttpError(404, '资格证书字典中无该证书，请先维护字典', 'NOT_FOUND');

  const exist = await db.get(
    'SELECT 1 AS x FROM dentist_qualification WHERE dentist_id = ? AND qualification_id = ?',
    [dentistId, qualId]
  );
  if (exist) throw new HttpError(409, '该牙医已具备此资格证书，无需重复分配', 'DUPLICATE');

  await db.insert('dentist_qualification', {
    dentist_id: dentistId, qualification_id: qualId, assigned_date: new Date().toISOString().slice(0, 10)
  });
  return { ok: true };
});

on('DELETE', '/api/dentists/:id/qualifications/:qid', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  await db.run('DELETE FROM dentist_qualification WHERE dentist_id = ? AND qualification_id = ?',
    [Number(ctx.params.id), Number(ctx.params.qid)]);
  return { ok: true };
});

/* ---------------- 治疗项目 ---------------- */
on('GET', '/api/treatments', async (ctx) => {
  auth.requireAuth(ctx);
  const rows = await db.query(
    `SELECT t.*,
            (SELECT COUNT(*) FROM visit_treatment vt WHERE vt.treatment_id = t.treatment_id) AS used_count
       FROM treatment t ORDER BY t.treatment_id`
  );
  return { items: rows };
});

on('POST', '/api/treatments', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const name = String(ctx.body.treatment_name || '').trim();
  const price = Number(ctx.body.standard_unit_price);
  if (!name) throw new HttpError(400, '治疗项目名称不能为空', 'INVALID_INPUT');
  if (!(price >= 0)) throw new HttpError(400, '标准单位价格必须为非负数', 'INVALID_INPUT');
  const id = await db.insert('treatment', { treatment_name: name, standard_unit_price: price });
  return { treatment_id: id };
});

on('PUT', '/api/treatments/:id', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const price = Number(ctx.body.standard_unit_price);
  if (!(price >= 0)) throw new HttpError(400, '标准单位价格必须为非负数', 'INVALID_INPUT');
  await db.update('treatment', 'treatment_id', Number(ctx.params.id), {
    treatment_name: ctx.body.treatment_name,
    standard_unit_price: price
  });
  return { ok: true, note: '调价仅影响此后新增的治疗明细，历史明细保留计价时点的单价快照' };
});

/* ---------------- 过敏症字典 ---------------- */
on('GET', '/api/allergies', async (ctx) => {
  auth.requireAuth(ctx);
  return { items: await db.query('SELECT * FROM allergy ORDER BY allergy_id') };
});

on('POST', '/api/allergies', async (ctx) => {
  auth.requireRole(ctx, ['reception', 'manager', 'admin']);
  const name = String(ctx.body.allergy_name || '').trim();
  if (!name) throw new HttpError(400, '过敏症名称不能为空', 'INVALID_INPUT');
  const exist = await db.get('SELECT allergy_id FROM allergy WHERE allergy_name = ?', [name]);
  if (exist) throw new HttpError(409, '该过敏症已存在', 'DUPLICATE');
  return { allergy_id: await db.insert('allergy', { allergy_name: name }) };
});
