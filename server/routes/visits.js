'use strict';
/* 就诊与治疗明细：预约、到诊、取消、录入治疗项目 */
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');
const config = require('../config');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const round2 = (n) => Math.round(Number(n) * 100) / 100;

function statusOf(v) {
  if (Number(v.cancelled) === 1) return 'CANCELLED';
  if (Number(v.attended) === 1) return 'ATTENDED';
  if (v.visit_date < today()) return 'NO_SHOW';
  return 'BOOKED';
}

/* 就诊详情（含患者、过敏症、治疗明细、结算单），供多处复用 */
async function loadVisit(id) {
  const v = await db.get(
    `SELECT v.*, p.name AS patient_name, p.phone AS patient_phone, p.date_of_birth,
            p.billing_address, p.emergency_contact_name, p.emergency_contact_phone,
            d.name AS dentist_name, c.clinic_name
       FROM visit v
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.visit_id = ?`,
    [id]
  );
  if (!v) return null;

  v.allergies = await db.query(
    `SELECT a.allergy_id, a.allergy_name
       FROM patient_allergy pa JOIN allergy a ON a.allergy_id = pa.allergy_id
      WHERE pa.patient_id = ? ORDER BY a.allergy_id`,
    [v.patient_id]
  );

  v.treatments = await db.query(
    `SELECT vt.detail_id, vt.treatment_id, vt.units, vt.unit_price, vt.subtotal,
            t.treatment_name
       FROM visit_treatment vt JOIN treatment t ON t.treatment_id = vt.treatment_id
      WHERE vt.visit_id = ? ORDER BY vt.detail_id`,
    [id]
  );

  v.invoice = await db.get(
    `SELECT invoice_id, invoice_date, total_price, status, void_reason, void_at
       FROM invoice WHERE visit_id = ?`,
    [id]
  );

  v.total_amount = round2(v.treatments.reduce((s, t) => s + Number(t.subtotal), 0));
  v.status = statusOf(v);
  return v;
}

function assertInScope(user, visit) {
  if (user.role === 'admin') return;
  if (user.role === 'patient') {
    if (Number(visit.patient_id) !== Number(user.patient_id)) {
      throw new HttpError(403, '只能查看本人的就诊记录', 'OUT_OF_SCOPE');
    }
    return;
  }
  if (user.role === 'dentist') {
    if (Number(visit.dentist_id) !== Number(user.dentist_id)) {
      throw new HttpError(403, '只能操作本人的接诊记录', 'OUT_OF_SCOPE');
    }
    return;
  }
  auth.assertClinic(user, visit.clinic_id);
}

/* ---------------- 列表 ---------------- */
on('GET', '/api/visits', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const q = ctx.query;

  const where = [];
  const params = [];

  if (q.date) { where.push('v.visit_date = ?'); params.push(q.date); }
  if (q.from) { where.push('v.visit_date >= ?'); params.push(q.from); }
  if (q.to) { where.push('v.visit_date <= ?'); params.push(q.to); }
  if (q.clinic_id) { where.push('v.clinic_id = ?'); params.push(Number(q.clinic_id)); }
  if (q.dentist_id) { where.push('v.dentist_id = ?'); params.push(Number(q.dentist_id)); }
  if (q.patient_id) { where.push('v.patient_id = ?'); params.push(Number(q.patient_id)); }
  if (q.q) {
    where.push('(p.name LIKE ? OR p.phone LIKE ?)');
    params.push(`%${q.q}%`, `%${q.q}%`);
  }
  if (q.status) {
    where.push(`(CASE WHEN v.cancelled = 1 THEN 'CANCELLED'
                       WHEN v.attended = 1 THEN 'ATTENDED'
                       WHEN v.visit_date < ? THEN 'NO_SHOW' ELSE 'BOOKED' END) = ?`);
    params.push(today(), q.status);
  }

  /* 角色数据范围 */
  if (user.role === 'dentist') { where.push('v.dentist_id = ?'); params.push(user.dentist_id); }
  else if (user.role === 'patient') { where.push('v.patient_id = ?'); params.push(user.patient_id); }
  else if (user.role !== 'admin' && user.clinic_id) { where.push('v.clinic_id = ?'); params.push(user.clinic_id); }

  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const limit = Math.min(Number(q.limit || 100), 300);
  const offset = Math.max(Number(q.offset || 0), 0);

  const items = await db.query(
    `SELECT v.visit_id, v.patient_id, v.dentist_id, v.clinic_id, v.visit_date, v.visit_time,
            v.special_note, v.attended, v.cancelled, v.cancel_reason,
            p.name AS patient_name, p.phone AS patient_phone,
            d.name AS dentist_name, c.clinic_name,
            (SELECT COALESCE(SUM(subtotal), 0) FROM visit_treatment vt WHERE vt.visit_id = v.visit_id) AS total_amount,
            (SELECT COUNT(*) FROM visit_treatment vt WHERE vt.visit_id = v.visit_id) AS detail_count,
            i.invoice_id, i.status AS invoice_status
       FROM visit v
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
       LEFT JOIN invoice i ON i.visit_id = v.visit_id
       ${w}
      ORDER BY v.visit_date DESC, v.visit_time DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  items.forEach((v) => {
    v.status = statusOf(v);
    v.total_amount = round2(v.total_amount);
    // 过敏症摘要，列表上直接可见（避免前台反复点开详情）
    v.has_allergy = false;
  });

  if (items.length) {
    const ids = items.map((v) => v.patient_id);
    const marks = ids.map(() => '?').join(',');
    const rows = await db.query(
      `SELECT pa.patient_id, a.allergy_name
         FROM patient_allergy pa JOIN allergy a ON a.allergy_id = pa.allergy_id
        WHERE pa.patient_id IN (${marks})`,
      ids
    );
    const set = new Set(rows.map((r) => r.patient_id));
    items.forEach((v) => { v.has_allergy = set.has(v.patient_id); });
  }

  const totalRow = await db.get(
    `SELECT COUNT(*) AS c FROM visit v JOIN patient p ON p.patient_id = v.patient_id ${w}`,
    params
  );

  return { items, total: Number(totalRow.c) };
});

on('GET', '/api/visits/:id', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const v = await loadVisit(Number(ctx.params.id));
  if (!v) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  assertInScope(user, v);
  return v;
});

/* ---------------- 新建预约（UC-01） ---------------- */
on('POST', '/api/visits', async (ctx) => {
  const user = auth.requireRole(ctx, ['reception', 'manager', 'admin', 'patient']);
  const b = ctx.body;

  const patientId = user.role === 'patient' ? user.patient_id : Number(b.patient_id);
  const dentistId = Number(b.dentist_id);
  const clinicId = Number(b.clinic_id);
  const date = String(b.visit_date || '');
  const time = String(b.visit_time || '');

  if (!patientId) throw new HttpError(400, '请选择患者', 'INVALID_INPUT');
  if (!dentistId || !clinicId) throw new HttpError(400, '请选择诊所与接诊牙医', 'INVALID_INPUT');
  if (!DATE_RE.test(date)) throw new HttpError(400, '就诊日期格式应为 YYYY-MM-DD', 'INVALID_INPUT');
  if (!TIME_RE.test(time)) throw new HttpError(400, '就诊时间格式应为 HH:MM', 'INVALID_INPUT');

  /* 字段列表：就诊 = 患者 + 诊所 + 就诊日期 + 就诊时间 + 接诊牙医 (+ 特殊需求) */
  const patient = await db.get('SELECT patient_id FROM patient WHERE patient_id = ?', [patientId]);
  if (!patient) throw new HttpError(404, '患者不存在', 'NOT_FOUND');
  const dentist = await db.get('SELECT dentist_id FROM dentist WHERE dentist_id = ?', [dentistId]);
  if (!dentist) throw new HttpError(404, '牙医不存在', 'NOT_FOUND');
  const clinic = await db.get('SELECT clinic_id FROM clinic WHERE clinic_id = ?', [clinicId]);
  if (!clinic) throw new HttpError(404, '诊所不存在', 'NOT_FOUND');

  if (user.role !== 'admin' && user.role !== 'patient') auth.assertClinic(user, clinicId);

  /* 营业时段校验 */
  const [hh, mm] = time.split(':').map(Number);
  const minutes = hh * 60 + mm;
  if (minutes < config.business.openHour * 60 || minutes >= config.business.closeHour * 60) {
    throw new HttpError(400,
      `预约时间须在 ${config.business.openHour}:00 - ${config.business.closeHour}:00 之间`, 'OUT_OF_HOURS');
  }

  /* 业务规则：同一牙医同一时段不可重复安排；同一患者同一时段不可重复预约 */
  const conflict = await db.get(
    `SELECT visit_id FROM visit
      WHERE dentist_id = ? AND visit_date = ? AND visit_time = ? AND cancelled = 0`,
    [dentistId, date, time]
  );
  if (conflict) throw new HttpError(409, '该牙医此时段已有预约，请另选时段', 'DENTIST_BUSY');

  const dup = await db.get(
    `SELECT visit_id FROM visit
      WHERE patient_id = ? AND visit_date = ? AND visit_time = ? AND cancelled = 0`,
    [patientId, date, time]
  );
  if (dup) throw new HttpError(409, '该患者此时段已有一条预约', 'PATIENT_BUSY');

  const id = await db.insert('visit', {
    patient_id: patientId,
    dentist_id: dentistId,
    clinic_id: clinicId,
    visit_date: date,
    visit_time: time,
    special_note: b.special_note || null,
    attended: 0,
    cancelled: 0,
    created_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
  });

  if (user.role === 'patient') {
    /* 患者自助预约时校验：不得重复预约未来同一牙医同一天 */
    const sameDay = await db.get(
      `SELECT visit_id FROM visit WHERE patient_id = ? AND dentist_id = ? AND visit_date = ? AND cancelled = 0 AND visit_id <> ?`,
      [patientId, dentistId, date, id]
    );
    if (sameDay) {
      await db.run('DELETE FROM visit WHERE visit_id = ?', [id]);
      throw new HttpError(409, '当天已预约该牙医，请勿重复预约', 'DUPLICATE');
    }
  }

  return loadVisit(id);
});

/* ---------------- 到诊 / 取消 / 备注 ---------------- */
on('PATCH', '/api/visits/:id', async (ctx) => {
  const user = auth.requireRole(ctx, ['reception', 'manager', 'admin', 'dentist']);
  const v = await loadVisit(Number(ctx.params.id));
  if (!v) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  assertInScope(user, v);

  const b = ctx.body;

  if (b.action === 'attend') {
    if (v.cancelled) throw new HttpError(409, '已取消的就诊不能登记到诊', 'INVALID_STATE');
    if (v.invoice && v.invoice.status === 'ISSUED') throw new HttpError(409, '已开结算单，无需重复到诊', 'INVALID_STATE');
    await db.update('visit', 'visit_id', v.visit_id, { attended: 1 });
    return loadVisit(v.visit_id);
  }

  if (b.action === 'cancel') {
    if (v.attended) throw new HttpError(409, '已到诊的就诊不能取消，如需冲销请作废结算单', 'INVALID_STATE');
    if (v.invoice && v.invoice.status === 'ISSUED') {
      throw new HttpError(409, '该就诊已生成结算单，请先由主管作废结算单再取消', 'INVALID_STATE');
    }
    const reason = String(b.cancel_reason || '').trim();
    if (!reason) throw new HttpError(400, '取消预约必须填写原因', 'INVALID_INPUT');
    await db.update('visit', 'visit_id', v.visit_id, {
      cancelled: 1,
      cancel_reason: reason,
      cancelled_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
    });
    return loadVisit(v.visit_id);
  }

  if (b.special_note !== undefined) {
    await db.update('visit', 'visit_id', v.visit_id, { special_note: b.special_note || null });
    return loadVisit(v.visit_id);
  }

  throw new HttpError(400, '未知操作', 'INVALID_INPUT');
});

/* ---------------- 治疗明细（UC-02） ---------------- */
on('POST', '/api/visits/:id/treatments', async (ctx) => {
  const user = auth.requireRole(ctx, ['dentist', 'reception', 'manager', 'admin']);
  const visit = await loadVisit(Number(ctx.params.id));
  if (!visit) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  assertInScope(user, visit);

  if (!visit.attended) throw new HttpError(409, '患者尚未到诊，不能录入治疗项目', 'INVALID_STATE');
  if (visit.cancelled) throw new HttpError(409, '已取消的就诊不能录入治疗项目', 'INVALID_STATE');
  if (visit.invoice && visit.invoice.status === 'ISSUED') {
    throw new HttpError(409, '结算单已生成，如需调整请先申请作废', 'INVOICE_LOCKED');
  }

  const treatmentId = Number(ctx.body.treatment_id);
  const units = Number(ctx.body.units);
  if (!treatmentId) throw new HttpError(400, '请选择治疗项目', 'INVALID_INPUT');
  if (!Number.isInteger(units) || units < 1 || units > 20) {
    throw new HttpError(400, '标准单位数量应为 1-20 的整数', 'INVALID_INPUT');
  }

  const t = await db.get('SELECT * FROM treatment WHERE treatment_id = ?', [treatmentId]);
  if (!t) throw new HttpError(404, '治疗项目不存在', 'NOT_FOUND');

  /* 单价快照：以录入时点的标准单位价格写入，之后调价不影响历史单据 */
  const unitPrice = Number(t.standard_unit_price);
  const subtotal = round2(unitPrice * units);
  const detailId = await db.insert('visit_treatment', {
    visit_id: visit.visit_id,
    treatment_id: treatmentId,
    units,
    unit_price: unitPrice,
    subtotal
  });

  return { detail_id: detailId, visit: await loadVisit(visit.visit_id) };
});

on('PATCH', '/api/visits/:id/treatments/:detailId', async (ctx) => {
  const user = auth.requireRole(ctx, ['dentist', 'reception', 'manager', 'admin']);
  const visit = await loadVisit(Number(ctx.params.id));
  if (!visit) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  assertInScope(user, visit);
  if (visit.invoice && visit.invoice.status === 'ISSUED') {
    throw new HttpError(409, '结算单已生成，明细不可修改', 'INVOICE_LOCKED');
  }

  const detail = await db.get('SELECT * FROM visit_treatment WHERE detail_id = ? AND visit_id = ?',
    [Number(ctx.params.detailId), visit.visit_id]);
  if (!detail) throw new HttpError(404, '治疗明细不存在', 'NOT_FOUND');

  const units = Number(ctx.body.units);
  if (!Number.isInteger(units) || units < 1 || units > 20) {
    throw new HttpError(400, '标准单位数量应为 1-20 的整数', 'INVALID_INPUT');
  }
  await db.update('visit_treatment', 'detail_id', detail.detail_id, {
    units, subtotal: round2(Number(detail.unit_price) * units)
  });
  return loadVisit(visit.visit_id);
});

on('DELETE', '/api/visits/:id/treatments/:detailId', async (ctx) => {
  const user = auth.requireRole(ctx, ['dentist', 'reception', 'manager', 'admin']);
  const visit = await loadVisit(Number(ctx.params.id));
  if (!visit) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  assertInScope(user, visit);
  if (visit.invoice && visit.invoice.status === 'ISSUED') {
    throw new HttpError(409, '结算单已生成，明细不可删除', 'INVOICE_LOCKED');
  }
  await db.run('DELETE FROM visit_treatment WHERE detail_id = ? AND visit_id = ?',
    [Number(ctx.params.detailId), visit.visit_id]);
  return loadVisit(visit.visit_id);
});

/* ---------------- 可选时段（供预约界面避免冲突） ---------------- */
on('GET', '/api/slots', async (ctx) => {
  auth.requireAuth(ctx);
  const dentistId = Number(ctx.query.dentist_id);
  const date = String(ctx.query.date || '');
  if (!dentistId || !DATE_RE.test(date)) throw new HttpError(400, '请提供牙医与日期', 'INVALID_INPUT');

  const rows = await db.query(
    'SELECT visit_time FROM visit WHERE dentist_id = ? AND visit_date = ? AND cancelled = 0',
    [dentistId, date]
  );
  const taken = new Set(rows.map((r) => r.visit_time));
  const slots = [];
  for (let m = config.business.openHour * 60; m < config.business.closeHour * 60; m += config.business.slotMinutes) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    const t = `${hh}:${mm}`;
    slots.push({ time: t, available: !taken.has(t) });
  }
  return { date, dentist_id: dentistId, slots };
});

module.exports = { loadVisit, statusOf, today };
