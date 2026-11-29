'use strict';
/* 结算单：开单、列表、详情、作废、重新开单（状态机 未生成 → 已生成 → 已作废 → 已生成） */
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');
const { loadVisit } = require('./visits');

const round2 = (n) => Math.round(Number(n) * 100) / 100;
const todayStr = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

async function loadInvoice(id) {
  const inv = await db.get(
    `SELECT i.*, v.patient_id, v.dentist_id, v.clinic_id, v.visit_date, v.visit_time,
            p.name AS patient_name, p.phone AS patient_phone, p.billing_address,
            d.name AS dentist_name, c.clinic_name, c.postal_address AS clinic_address, c.phone AS clinic_phone
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE i.invoice_id = ?`,
    [id]
  );
  if (!inv) return null;
  inv.lines = await db.query(
    `SELECT vt.detail_id, vt.units, vt.unit_price, vt.subtotal, t.treatment_name
       FROM visit_treatment vt JOIN treatment t ON t.treatment_id = vt.treatment_id
      WHERE vt.visit_id = ? ORDER BY vt.detail_id`,
    [inv.visit_id]
  );
  return inv;
}

/* ---------------- 开单（含作废后重新开单） ---------------- */
on('POST', '/api/visits/:id/invoice', async (ctx) => {
  const user = auth.requireRole(ctx, ['reception', 'manager', 'admin']);
  const visit = await loadVisit(Number(ctx.params.id));
  if (!visit) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  auth.assertClinic(user, visit.clinic_id);

  if (!visit.attended) throw new HttpError(409, '患者尚未到诊，不能生成结算单', 'INVALID_STATE');
  if (visit.cancelled) throw new HttpError(409, '已取消的就诊不能生成结算单', 'INVALID_STATE');
  if (!visit.treatments.length) throw new HttpError(409, '该就诊没有治疗明细，不能生成结算单', 'NO_DETAIL');
  if (visit.invoice && visit.invoice.status === 'ISSUED') {
    throw new HttpError(409, '该就诊已生成结算单，如需重开请先作废', 'DUPLICATE');
  }

  /* 总价由服务端按明细重算，不接受前端传值（防止篡改） */
  const total = round2(visit.treatments.reduce((s, t) => s + Number(t.subtotal), 0));
  const date = todayStr();

  if (visit.invoice && visit.invoice.status === 'VOID') {
    await db.update('invoice', 'invoice_id', visit.invoice.invoice_id, {
      invoice_date: date, total_price: total, status: 'ISSUED',
      void_reason: null, void_by: null, void_at: null
    });
    return { invoice: await loadInvoice(visit.invoice.invoice_id), reissued: true };
  }

  const id = await db.insert('invoice', {
    visit_id: visit.visit_id, invoice_date: date, total_price: total, status: 'ISSUED'
  });
  return { invoice: await loadInvoice(id), reissued: false };
});

/* ---------------- 列表 ---------------- */
on('GET', '/api/invoices', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const q = ctx.query;
  const where = [];
  const params = [];

  if (q.status) { where.push('i.status = ?'); params.push(q.status); }
  if (q.from) { where.push('i.invoice_date >= ?'); params.push(q.from); }
  if (q.to) { where.push('i.invoice_date <= ?'); params.push(q.to); }
  if (q.clinic_id) { where.push('v.clinic_id = ?'); params.push(Number(q.clinic_id)); }
  if (q.q) {
    where.push('(p.name LIKE ? OR p.phone LIKE ? OR CAST(i.invoice_id AS CHAR) LIKE ?)');
    params.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`);
  }
  if (user.role !== 'admin' && user.role !== 'patient' && user.clinic_id) {
    where.push('v.clinic_id = ?'); params.push(user.clinic_id);
  }
  if (user.role === 'patient') { where.push('v.patient_id = ?'); params.push(user.patient_id); }

  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const limit = Math.min(Number(q.limit || 100), 300);

  const items = await db.query(
    `SELECT i.invoice_id, i.visit_id, i.invoice_date, i.total_price, i.status,
            i.void_reason, i.void_at,
            p.name AS patient_name, p.phone AS patient_phone,
            d.name AS dentist_name, c.clinic_name, v.visit_date
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
       ${w}
      ORDER BY i.invoice_date DESC, i.invoice_id DESC
      LIMIT ?`,
    [...params, limit]
  );

  const sumWhere = w ? `${w} AND i.status = 'ISSUED'` : `WHERE i.status = 'ISSUED'`;
  const sum = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount, COUNT(*) AS cnt
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN patient p ON p.patient_id = v.patient_id
       ${sumWhere}`,
    params
  );

  return { items, total: Number(sum.cnt), amount: round2(sum.amount) };
});

on('GET', '/api/invoices/:id', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const inv = await loadInvoice(Number(ctx.params.id));
  if (!inv) throw new HttpError(404, '结算单不存在', 'NOT_FOUND');
  if (user.role === 'patient' && Number(inv.patient_id) !== Number(user.patient_id)) {
    throw new HttpError(403, '只能查看本人的结算单', 'OUT_OF_SCOPE');
  }
  if (['reception', 'manager', 'dentist'].includes(user.role)) auth.assertClinic(user, inv.clinic_id);
  return inv;
});

/* ---------------- 作废（须主管授权） ---------------- */
on('POST', '/api/invoices/:id/void', async (ctx) => {
  const user = auth.requireRole(ctx, ['manager', 'admin']);
  const inv = await loadInvoice(Number(ctx.params.id));
  if (!inv) throw new HttpError(404, '结算单不存在', 'NOT_FOUND');
  if (user.role === 'manager') auth.assertClinic(user, inv.clinic_id);

  if (inv.status === 'VOID') throw new HttpError(409, '该结算单已作废', 'INVALID_STATE');
  const reason = String(ctx.body.reason || '').trim();
  if (!reason) throw new HttpError(400, '作废结算单必须填写原因', 'INVALID_INPUT');

  await db.update('invoice', 'invoice_id', inv.invoice_id, {
    status: 'VOID',
    void_reason: reason,
    void_by: user.user_id,
    void_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
  });

  return { invoice: await loadInvoice(inv.invoice_id) };
});
