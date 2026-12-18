'use strict';
/* =========================================================================
 * 小程序接口
 * -------------------------------------------------------------------------
 * 患者端：首页聚合 / 消费流水 / 档案 / 可预约时段 / 就诊 / 结算单
 * 门店端：经营看板 / 今日接诊 / 收入流水 / 员工信息
 * 公共  ：/api/portal/version —— 轻量版本号，供客户端增量轮询
 *
 * 说明：门店端不另开一套鉴权，直接复用 sys_user 的五种角色；
 *       数据范围由「总部看全部 / 主管前台看本店 / 牙医看本人」收敛。
 * ========================================================================= */
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');
const config = require('../config');

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const addDays = (d, n) => {
  const x = new Date(d.getTime());
  x.setDate(x.getDate() + n);
  return x;
};
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const monthOf = (s) => String(s).slice(0, 7);
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const weekdayOf = (s) => WEEK[new Date(String(s).replace(/-/g, '/') + ' 00:00:00').getDay()];
const nowText = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const STAFF_ROLES = ['reception', 'dentist', 'manager', 'admin'];
const ROLE_TEXT = {
  reception: '前台', dentist: '牙医', manager: '门店主管', admin: '总部管理员', patient: '患者'
};

/* 复诊建议周期（天）：按最近一次治疗项目给建议，未命中用 180 天 */
const RECALL_RULES = [
  { key: '正畸', days: 30, tip: '正畸复诊' },
  { key: '洁牙', days: 180, tip: '洁牙复查' },
  { key: '牙周', days: 90, tip: '牙周维护' },
  { key: '根管', days: 365, tip: '根管治疗后复查' },
  { key: '种植', days: 180, tip: '种植复查' },
  { key: '充填', days: 365, tip: '充填体检查' },
  { key: '拔牙', days: 7, tip: '拔牙后复诊拆线' }
];
const DEFAULT_RECALL = 180;

/* ---------------- 角色与数据范围 ---------------- */
function staffUser(ctx) {
  return auth.requireRole(ctx, STAFF_ROLES);
}

function scopeOf(user) {
  if (user.role === 'admin') return { clinicId: null, dentistId: null, label: '全部门店' };
  if (user.role === 'dentist') {
    return { clinicId: user.clinic_id || null, dentistId: user.dentist_id || null, label: '' };
  }
  return { clinicId: user.clinic_id || null, dentistId: null, label: '' };
}

/* 拼出按诊所 / 牙医收敛的 WHERE 片段 */
function scopeSql(scope, alias) {
  const a = alias || 'v';
  const parts = [];
  const params = [];
  if (scope.clinicId) { parts.push(`${a}.clinic_id = ?`); params.push(scope.clinicId); }
  if (scope.dentistId) { parts.push(`${a}.dentist_id = ?`); params.push(scope.dentistId); }
  return { sql: parts.length ? ` AND ${parts.join(' AND ')}` : '', params };
}

async function scopeLabel(scope) {
  if (scope.label) return scope.label;
  if (scope.clinicId) {
    const c = await db.get('SELECT clinic_name FROM clinic WHERE clinic_id = ?', [scope.clinicId]);
    return c ? c.clinic_name : '本门店';
  }
  return '全部门店';
}

/* ---------------- 客户端增量轮询用版本号 ---------------- */
on('GET', '/api/portal/version', async (ctx) => {
  auth.requireAuth(ctx);
  const u = await db.get('SELECT COUNT(*) AS c FROM visit');
  const i = await db.get('SELECT COUNT(*) AS c, COALESCE(MAX(invoice_id), 0) AS m FROM invoice');
  const t = await db.get('SELECT COUNT(*) AS c FROM visit_treatment');
  return {
    as_of: new Date().toISOString(),
    server_time: nowText(),
    visit_count: u.c,
    invoice_count: i.c,
    invoice_max: i.m,
    detail_count: t.c
  };
});

/* =========================================================================
 * 患者端
 * ========================================================================= */

/* 首页聚合：档案 + 就诊 + 支出趋势 + 项目构成 + 复诊提醒 */
on('GET', '/api/portal/home', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const pid = user.patient_id;
  const today = todayStr();

  const patient = await db.get('SELECT * FROM patient WHERE patient_id = ?', [pid]);
  const allergies = await db.query(
    `SELECT a.allergy_id, a.allergy_name
       FROM patient_allergy pa JOIN allergy a ON a.allergy_id = pa.allergy_id
      WHERE pa.patient_id = ?`,
    [pid]
  );

  const upcoming = await db.query(
    `SELECT v.visit_id, v.visit_date, v.visit_time, v.special_note,
            d.name AS dentist_name, c.clinic_name, c.postal_address, c.phone AS clinic_phone
       FROM visit v
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.patient_id = ? AND v.cancelled = 0 AND v.attended = 0 AND v.visit_date >= ?
      ORDER BY v.visit_date, v.visit_time`,
    [pid, today]
  );

  const recent = await db.query(
    `SELECT v.visit_id, v.visit_date, v.visit_time, v.attended, v.cancelled,
            d.name AS dentist_name, c.clinic_name, i.invoice_id, i.total_price, i.status AS invoice_status
       FROM visit v
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
       LEFT JOIN invoice i ON i.visit_id = v.visit_id
      WHERE v.patient_id = ? AND v.visit_date <= ?
      ORDER BY v.visit_date DESC, v.visit_time DESC
      LIMIT 5`,
    [pid, today]
  );

  /* 近 6 个月结算支出（只统计已开单，作废不计入） */
  const from6 = ymd(new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1));
  const paid = await db.query(
    `SELECT i.invoice_date, i.total_price
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE v.patient_id = ? AND i.status = 'ISSUED' AND i.invoice_date >= ?`,
    [pid, from6]
  );
  const months = [];
  for (let k = 5; k >= 0; k--) {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - k, 1);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    months.push({ key, label: `${d.getMonth() + 1}月`, amount: 0, count: 0 });
  }
  paid.forEach((r) => {
    const m = months.find((x) => x.key === monthOf(r.invoice_date));
    if (m) { m.amount += Number(r.total_price); m.count += 1; }
  });
  months.forEach((m) => { m.amount = round2(m.amount); });
  const spendTotal = round2(months.reduce((s, m) => s + m.amount, 0));
  const spendMax = Math.max(1, ...months.map((m) => m.amount));

  /* 近一年项目构成（Top 4 + 其他） */
  const from365 = ymd(addDays(new Date(), -365));
  const mixRows = await db.query(
    `SELECT t.treatment_name AS name, SUM(vt.subtotal) AS amount
       FROM visit_treatment vt
       JOIN treatment t ON t.treatment_id = vt.treatment_id
       JOIN visit v ON v.visit_id = vt.visit_id
       JOIN invoice i ON i.visit_id = v.visit_id AND i.status = 'ISSUED'
      WHERE v.patient_id = ? AND v.visit_date >= ?
      GROUP BY t.treatment_name
      ORDER BY amount DESC`,
    [pid, from365]
  );
  const mixTotal = mixRows.reduce((s, r) => s + Number(r.amount), 0) || 1;
  const composition = mixRows.slice(0, 4).map((r) => ({
    name: r.name, amount: round2(r.amount), ratio: Math.round((Number(r.amount) / mixTotal) * 100)
  }));
  if (mixRows.length > 4) {
    const rest = mixRows.slice(4).reduce((s, r) => s + Number(r.amount), 0);
    composition.push({ name: '其他', amount: round2(rest), ratio: Math.round((rest / mixTotal) * 100) });
  }

  /* 复诊提醒：最近一次到诊 + 项目建议周期 */
  const lastVisit = await db.get(
    `SELECT v.visit_id, v.visit_date, d.name AS dentist_name, c.clinic_name
       FROM visit v JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.patient_id = ? AND v.attended = 1 AND v.cancelled = 0
      ORDER BY v.visit_date DESC LIMIT 1`,
    [pid]
  );
  let recall = null;
  if (lastVisit) {
    const lastTreat = await db.query(
      `SELECT t.treatment_name AS name FROM visit_treatment vt
         JOIN treatment t ON t.treatment_id = vt.treatment_id
        WHERE vt.visit_id = ?`,
      [lastVisit.visit_id]
    );
    let rule = null;
    for (const r of RECALL_RULES) {
      if (lastTreat.some((t) => String(t.name).indexOf(r.key) >= 0)) { rule = r; break; }
    }
    const cycle = rule ? rule.days : DEFAULT_RECALL;
    const days = Math.floor((new Date(today.replace(/-/g, '/')) - new Date(lastVisit.visit_date.replace(/-/g, '/'))) / 86400000);
    recall = {
      last_date: lastVisit.visit_date,
      dentist_name: lastVisit.dentist_name,
      treatment: lastTreat.map((t) => t.name).slice(0, 2).join('、'),
      cycle,
      days,
      due: days >= cycle && upcoming.length === 0,
      remain: Math.max(0, cycle - days),
      tip: rule ? rule.tip : '常规口腔检查'
    };
  }

  const totalSpent = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount, COUNT(*) AS cnt
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE v.patient_id = ? AND i.status = 'ISSUED'`,
    [pid]
  );

  const next = upcoming[0] || null;
  const nextIn = next
    ? Math.round((new Date(next.visit_date.replace(/-/g, '/')) - new Date(today.replace(/-/g, '/'))) / 86400000)
    : null;
  const nextCountdown = nextIn === null ? null
    : nextIn === 0 ? '就在今天'
      : nextIn === 1 ? '明天'
        : `还有 ${nextIn} 天`;

  return {
    as_of: new Date().toISOString(),
    server_time: nowText(),
    patient,
    allergies,
    upcoming,
    next: next ? { ...next, in_days: nextIn, countdown: nextCountdown, week: weekdayOf(next.visit_date) } : null,
    recent: recent.map((r) => ({ ...r, total_price: r.total_price == null ? null : round2(r.total_price) })),
    spend: { months, total: spendTotal, max: spendMax },
    composition,
    recall,
    stats: {
      upcoming: upcoming.length,
      visits: (await db.get('SELECT COUNT(*) AS c FROM visit WHERE patient_id = ?', [pid])).c,
      spent: round2(totalSpent.amount),
      invoices: totalSpent.cnt
    }
  };
});

/* 可预约诊疗项目（供预约页选项目、估算费用） */
on('GET', '/api/portal/treatments', async (ctx) => {
  auth.requireRole(ctx, ['patient']);
  const items = await db.query(
    'SELECT treatment_id, treatment_name, standard_unit_price FROM treatment ORDER BY treatment_id'
  );
  return { items: items.map((t) => ({ ...t, standard_unit_price: round2(t.standard_unit_price) })) };
});

/* 患者消费流水：按月分组 */
on('GET', '/api/portal/ledger', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const pid = user.patient_id;
  const limit = Math.min(300, Math.max(10, Number(ctx.query.limit || 120)));

  const rows = await db.query(
    `SELECT i.invoice_id, i.invoice_date, i.total_price, i.status, v.visit_date, v.visit_time,
            d.name AS dentist_name, c.clinic_name
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.patient_id = ?
      ORDER BY i.invoice_date DESC, i.invoice_id DESC
      LIMIT ?`,
    [pid, limit]
  );

  /* 项目摘要：一次查出本页涉及的明细，避免逐条查询 */
  const ids = rows.map((r) => r.invoice_id);
  let detailMap = {};
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    const details = await db.query(
      `SELECT i.invoice_id, t.treatment_name
         FROM invoice i
         JOIN visit_treatment vt ON vt.visit_id = i.visit_id
         JOIN treatment t ON t.treatment_id = vt.treatment_id
        WHERE i.invoice_id IN (${marks})
        ORDER BY vt.detail_id`,
      ids
    );
    details.forEach((d) => { (detailMap[d.invoice_id] = detailMap[d.invoice_id] || []).push(d.treatment_name); });
  }

  const groups = [];
  const index = {};
  rows.forEach((r) => {
    const key = monthOf(r.invoice_date);
    if (!index[key]) {
      index[key] = { month: key, label: `${Number(key.slice(5))}月`, amount: 0, count: 0, items: [] };
      groups.push(index[key]);
    }
    const names = detailMap[r.invoice_id] || [];
    const item = {
      invoice_id: r.invoice_id,
      invoice_date: r.invoice_date,
      visit_date: r.visit_date,
      status: r.status,
      total_price: round2(r.total_price),
      clinic_name: r.clinic_name,
      dentist_name: r.dentist_name,
      summary: names.slice(0, 2).join('、') + (names.length > 2 ? ` 等 ${names.length} 项` : '')
    };
    if (r.status === 'ISSUED') {
      index[key].amount = round2(index[key].amount + item.total_price);
      index[key].count += 1;
    }
    index[key].items.push(item);
  });

  const issued = rows.filter((r) => r.status === 'ISSUED');
  const total = issued.reduce((s, r) => s + Number(r.total_price), 0);
  const thisMonth = issued.filter((r) => monthOf(r.invoice_date) === monthOf(todayStr()))
    .reduce((s, r) => s + Number(r.total_price), 0);

  return {
    as_of: new Date().toISOString(),
    server_time: nowText(),
    summary: {
      total: round2(total),
      month: round2(thisMonth),
      count: issued.length,
      avg: issued.length ? round2(total / issued.length) : 0,
      void_count: rows.length - issued.length
    },
    groups
  };
});

on('GET', '/api/portal/profile', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const patient = await db.get('SELECT * FROM patient WHERE patient_id = ?', [user.patient_id]);
  const allergies = await db.query(
    `SELECT a.allergy_id, a.allergy_name FROM patient_allergy pa
       JOIN allergy a ON a.allergy_id = pa.allergy_id WHERE pa.patient_id = ?`,
    [user.patient_id]
  );
  return { patient, allergies };
});

on('PUT', '/api/portal/profile', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const b = ctx.body;
  const patch = {};
  if (b.phone !== undefined) {
    if (!String(b.phone).trim()) throw new HttpError(400, '手机号不能为空', 'INVALID_INPUT');
    patch.phone = String(b.phone).trim();
  }
  if (b.billing_address !== undefined) patch.billing_address = b.billing_address;
  if (b.email !== undefined) patch.email = b.email;
  if (b.emergency_contact_name !== undefined) patch.emergency_contact_name = b.emergency_contact_name;
  if (b.emergency_contact_phone !== undefined) patch.emergency_contact_phone = b.emergency_contact_phone;
  if (Object.keys(patch).length) await db.update('patient', 'patient_id', user.patient_id, patch);
  return { ok: true };
});

/* 预约用的诊所与牙医（含资格，便于按资质选择） */
on('GET', '/api/portal/clinics', async (ctx) => {
  auth.requireRole(ctx, ['patient']);
  return {
    items: await db.query('SELECT clinic_id, clinic_name, postal_address, phone FROM clinic ORDER BY clinic_id')
  };
});

on('GET', '/api/portal/dentists', async (ctx) => {
  auth.requireRole(ctx, ['patient']);
  const clinicId = Number(ctx.query.clinic_id || 0);
  /* 牙医与诊所按就诊记录关联（设计文档中牙医不固定驻店，看实际排班） */
  const dentists = await db.query(
    `SELECT d.dentist_id, d.name,
            COUNT(v.visit_id) AS visits
       FROM dentist d
       LEFT JOIN visit v ON v.dentist_id = d.dentist_id
            ${clinicId ? 'AND v.clinic_id = ' + Number(clinicId) : ''}
      GROUP BY d.dentist_id, d.name
      ORDER BY visits DESC, d.dentist_id`
  );
  const quals = await db.query(
    `SELECT dq.dentist_id, q.qualification_name FROM dentist_qualification dq
       JOIN qualification q ON q.qualification_id = dq.qualification_id`
  );
  const map = {};
  quals.forEach((q) => { (map[q.dentist_id] = map[q.dentist_id] || []).push(q.qualification_name); });
  dentists.forEach((d) => { d.qualifications = map[d.dentist_id] || []; });
  return { items: dentists };
});

/* 可预约时段：按牙医 + 日期返回，已占用时段不可选 */
on('GET', '/api/portal/slots', async (ctx) => {
  auth.requireRole(ctx, ['patient']);
  const dentistId = Number(ctx.query.dentist_id);
  const date = String(ctx.query.date || '');
  if (!dentistId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpError(400, '请提供牙医与日期', 'INVALID_INPUT');
  }
  const rows = await db.query(
    'SELECT visit_time FROM visit WHERE dentist_id = ? AND visit_date = ? AND cancelled = 0',
    [dentistId, date]
  );
  const taken = new Set(rows.map((r) => r.visit_time));
  const slots = [];
  for (let m = config.business.openHour * 60; m < config.business.closeHour * 60; m += config.business.slotMinutes) {
    const t = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    slots.push({ time: t, available: !taken.has(t) });
  }
  const isPast = date < todayStr();
  return { date, dentist_id: dentistId, slots: isPast ? slots.map((s) => ({ ...s, available: false })) : slots };
});

/* 我的就诊 / 结算单 */
on('GET', '/api/portal/visits', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const items = await db.query(
    `SELECT v.visit_id, v.visit_date, v.visit_time, v.attended, v.cancelled, v.special_note,
            d.name AS dentist_name, c.clinic_name,
            (SELECT COALESCE(SUM(subtotal), 0) FROM visit_treatment vt WHERE vt.visit_id = v.visit_id) AS amount,
            i.invoice_id, i.status AS invoice_status
       FROM visit v
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
       LEFT JOIN invoice i ON i.visit_id = v.visit_id
      WHERE v.patient_id = ?
      ORDER BY v.visit_date DESC, v.visit_time DESC
      LIMIT 100`,
    [user.patient_id]
  );
  const today = todayStr();
  return {
    items: items.map((v) => ({
      ...v,
      amount: round2(v.amount),
      status: Number(v.cancelled) === 1 ? 'CANCELLED'
        : Number(v.attended) === 1 ? 'ATTENDED'
          : v.visit_date < today ? 'NO_SHOW' : 'BOOKED'
    }))
  };
});

on('GET', '/api/portal/visits/:id', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const v = await db.get(
    `SELECT v.*, d.name AS dentist_name, c.clinic_name, c.postal_address, c.phone AS clinic_phone
       FROM visit v JOIN dentist d ON d.dentist_id = v.dentist_id JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.visit_id = ? AND v.patient_id = ?`,
    [Number(ctx.params.id), user.patient_id]
  );
  if (!v) throw new HttpError(404, '就诊记录不存在', 'NOT_FOUND');
  v.treatments = await db.query(
    `SELECT vt.units, vt.unit_price, vt.subtotal, t.treatment_name
       FROM visit_treatment vt JOIN treatment t ON t.treatment_id = vt.treatment_id
      WHERE vt.visit_id = ? ORDER BY vt.detail_id`,
    [v.visit_id]
  );
  v.invoice = await db.get('SELECT * FROM invoice WHERE visit_id = ?', [v.visit_id]);
  v.allergies = await db.query(
    `SELECT a.allergy_name FROM patient_allergy pa JOIN allergy a ON a.allergy_id = pa.allergy_id
      WHERE pa.patient_id = ?`, [user.patient_id]
  );
  v.total_amount = round2(v.treatments.reduce((s, t) => s + Number(t.subtotal), 0));
  return v;
});

on('GET', '/api/portal/invoices', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const items = await db.query(
    `SELECT i.invoice_id, i.invoice_date, i.total_price, i.status, v.visit_date,
            d.name AS dentist_name, c.clinic_name
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.patient_id = ?
      ORDER BY i.invoice_date DESC LIMIT 50`,
    [user.patient_id]
  );
  return { items: items.map((r) => ({ ...r, total_price: round2(r.total_price) })) };
});

on('GET', '/api/portal/invoices/:id', async (ctx) => {
  const user = auth.requireRole(ctx, ['patient']);
  const inv = await db.get(
    `SELECT i.*, v.visit_date, v.visit_time, p.name AS patient_name, p.billing_address,
            d.name AS dentist_name, c.clinic_name, c.postal_address AS clinic_address, c.phone AS clinic_phone
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE i.invoice_id = ? AND v.patient_id = ?`,
    [Number(ctx.params.id), user.patient_id]
  );
  if (!inv) throw new HttpError(404, '结算单不存在', 'NOT_FOUND');
  inv.lines = await db.query(
    `SELECT vt.units, vt.unit_price, vt.subtotal, t.treatment_name
       FROM visit_treatment vt JOIN treatment t ON t.treatment_id = vt.treatment_id
      WHERE vt.visit_id = ? ORDER BY vt.detail_id`,
    [inv.visit_id]
  );
  inv.total_price = round2(inv.total_price);
  return inv;
});

/* =========================================================================
 * 门店端
 * ========================================================================= */

/* 经营看板 */
on('GET', '/api/portal/staff/dashboard', async (ctx) => {
  const user = staffUser(ctx);
  const scope = scopeOf(user);
  const s = scopeSql(scope, 'v');
  const today = todayStr();
  const days = Math.min(30, Math.max(7, Number(ctx.query.days || 14)));
  const from = ymd(addDays(new Date(), -(days - 1)));
  const monthStart = today.slice(0, 7) + '-01';
  const prevMonthStart = (() => {
    const d = new Date();
    return ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1));
  })();
  const prevMonthSameDay = (() => {
    const d = new Date();
    const day = d.getDate();
    const prev = new Date(d.getFullYear(), d.getMonth() - 1, day);
    return ymd(prev);
  })();

  const todayRev = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount, COUNT(*) AS cnt
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND i.invoice_date = ?${s.sql}`,
    [today, ...s.params]
  );
  const yestRev = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND i.invoice_date = ?${s.sql}`,
    [ymd(addDays(new Date(), -1)), ...s.params]
  );
  const monthRev = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount, COUNT(*) AS cnt
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND i.invoice_date >= ?${s.sql}`,
    [monthStart, ...s.params]
  );
  const prevMonthRev = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND i.invoice_date >= ? AND i.invoice_date <= ?${s.sql}`,
    [prevMonthStart, prevMonthSameDay, ...s.params]
  );

  /* 今日就诊：预约量 / 已到诊 / 已取消 */
  const todayVisit = await db.get(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN v.attended = 1 THEN 1 ELSE 0 END) AS attended,
            SUM(CASE WHEN v.cancelled = 1 THEN 1 ELSE 0 END) AS cancelled
       FROM visit v WHERE v.visit_date = ?${s.sql}`,
    [today, ...s.params]
  );

  /* 近 30 天到诊率 */
  const from30 = ymd(addDays(new Date(), -30));
  const att = await db.get(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN v.attended = 1 THEN 1 ELSE 0 END) AS attended
       FROM visit v WHERE v.visit_date >= ? AND v.visit_date <= ? AND v.cancelled = 0${s.sql}`,
    [from30, today, ...s.params]
  );

  /* 营收趋势 */
  const trendRows = await db.query(
    `SELECT i.invoice_date AS d, SUM(i.total_price) AS amount, COUNT(*) AS cnt
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND i.invoice_date >= ?${s.sql}
      GROUP BY i.invoice_date`,
    [from, ...s.params]
  );
  const tMap = {};
  trendRows.forEach((r) => { tMap[r.d] = { amount: Number(r.amount), cnt: Number(r.cnt) }; });
  const trend = { labels: [], values: [], counts: [], dates: [] };
  for (let k = 0; k < days; k++) {
    const d = addDays(new Date(), -(days - 1 - k));
    const key = ymd(d);
    trend.dates.push(key);
    trend.labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
    trend.values.push(round2((tMap[key] && tMap[key].amount) || 0));
    trend.counts.push((tMap[key] && tMap[key].cnt) || 0);
  }
  const trendTotal = round2(trend.values.reduce((a, b) => a + b, 0));

  /* 项目结构（近 30 天，按收入） */
  const mixRows = await db.query(
    `SELECT t.treatment_name AS name, SUM(vt.subtotal) AS amount, SUM(vt.units) AS units
       FROM visit_treatment vt
       JOIN treatment t ON t.treatment_id = vt.treatment_id
       JOIN visit v ON v.visit_id = vt.visit_id
       JOIN invoice i ON i.visit_id = v.visit_id AND i.status = 'ISSUED'
      WHERE v.visit_date >= ?${s.sql}
      GROUP BY t.treatment_name
      ORDER BY amount DESC`,
    [from30, ...s.params]
  );
  const mixTotal = mixRows.reduce((a, r) => a + Number(r.amount), 0) || 1;
  const mix = mixRows.slice(0, 5).map((r) => ({
    name: r.name, amount: round2(r.amount), units: Number(r.units),
    ratio: Math.round((Number(r.amount) / mixTotal) * 100)
  }));

  /* 牙医业绩排行（近 30 天） */
  const rankRows = await db.query(
    `SELECT d.name AS name, SUM(i.total_price) AS amount, COUNT(DISTINCT v.visit_id) AS visits
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
      WHERE i.status = 'ISSUED' AND v.visit_date >= ?${s.sql}
      GROUP BY d.dentist_id, d.name
      ORDER BY amount DESC
      LIMIT 5`,
    [from30, ...s.params]
  );
  const rankMax = Math.max(1, ...rankRows.map((r) => Number(r.amount)));
  const rank = rankRows.map((r, i) => ({
    name: r.name, amount: round2(r.amount), visits: Number(r.visits),
    percent: Math.round((Number(r.amount) / rankMax) * 100), top: i === 0
  }));

  /* 最近开单（看板底部滚动） */
  const latest = await db.query(
    `SELECT i.invoice_id, i.invoice_date, i.total_price, p.name AS patient_name, d.name AS dentist_name
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
      WHERE i.status = 'ISSUED'${s.sql}
      ORDER BY i.invoice_id DESC LIMIT 5`,
    [...s.params]
  );

  return {
    as_of: new Date().toISOString(),
    server_time: nowText(),
    scope: await scopeLabel(scope),
    role_text: ROLE_TEXT[user.role] || user.role,
    kpi: {
      today_revenue: round2(todayRev.amount),
      today_invoices: Number(todayRev.cnt),
      yesterday_revenue: round2(yestRev.amount),
      today_delta: round2(todayRev.amount) - round2(yestRev.amount),
      month_revenue: round2(monthRev.amount),
      month_invoices: Number(monthRev.cnt),
      month_delta: round2(monthRev.amount) - round2(prevMonthRev.amount),
      avg_ticket: monthRev.cnt ? round2(monthRev.amount / monthRev.cnt) : 0,
      today_visits: Number(todayVisit.total || 0),
      today_attended: Number(todayVisit.attended || 0),
      today_cancelled: Number(todayVisit.cancelled || 0),
      attendance_rate: att.total ? Math.round((Number(att.attended) / Number(att.total)) * 100) : 0
    },
    trend: { ...trend, total: trendTotal, avg: round2(trendTotal / days) },
    mix,
    rank,
    latest: latest.map((r) => ({ ...r, total_price: round2(r.total_price) }))
  };
});

/* 今日（或指定日）接诊列表 */
on('GET', '/api/portal/staff/schedule', async (ctx) => {
  const user = staffUser(ctx);
  const scope = scopeOf(user);
  const s = scopeSql(scope, 'v');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx.query.date || '')) ? String(ctx.query.date) : todayStr();

  const rows = await db.query(
    `SELECT v.visit_id, v.visit_date, v.visit_time, v.attended, v.cancelled, v.special_note,
            p.patient_id, p.name AS patient_name, p.phone AS patient_phone,
            d.name AS dentist_name, c.clinic_name,
            i.invoice_id, i.status AS invoice_status, i.total_price,
            (SELECT COUNT(*) FROM patient_allergy pa WHERE pa.patient_id = v.patient_id) AS allergy_count,
            (SELECT COALESCE(SUM(subtotal), 0) FROM visit_treatment vt WHERE vt.visit_id = v.visit_id) AS amount,
            (SELECT COUNT(*) FROM visit_treatment vt WHERE vt.visit_id = v.visit_id) AS detail_count
       FROM visit v
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
       LEFT JOIN invoice i ON i.visit_id = v.visit_id
      WHERE v.visit_date = ?${s.sql}
      ORDER BY v.visit_time, v.visit_id`,
    [date, ...s.params]
  );

  const items = rows.map((r) => ({
    ...r,
    amount: round2(r.amount),
    total_price: r.total_price == null ? null : round2(r.total_price),
    status: Number(r.cancelled) === 1 ? 'CANCELLED'
      : Number(r.attended) === 1 ? 'ATTENDED' : 'BOOKED'
  }));

  return {
    as_of: new Date().toISOString(),
    server_time: nowText(),
    date,
    weekday: weekdayOf(date),
    scope: await scopeLabel(scope),
    can_invoice: ['reception', 'manager', 'admin'].includes(user.role),
    can_attend: true,
    stats: {
      total: items.length,
      booked: items.filter((i) => i.status === 'BOOKED').length,
      attended: items.filter((i) => i.status === 'ATTENDED').length,
      cancelled: items.filter((i) => i.status === 'CANCELLED').length,
      revenue: round2(items.filter((i) => i.invoice_status === 'ISSUED').reduce((a, b) => a + Number(b.total_price || 0), 0))
    },
    items
  };
});

/* 收入流水：按日分组，含日小计与区间汇总 */
on('GET', '/api/portal/staff/ledger', async (ctx) => {
  const user = staffUser(ctx);
  const scope = scopeOf(user);
  const s = scopeSql(scope, 'v');
  const days = Math.min(90, Math.max(1, Number(ctx.query.days || 7)));
  const status = String(ctx.query.status || 'ALL').toUpperCase();
  const keyword = String(ctx.query.keyword || '').trim();
  const to = todayStr();
  const from = ymd(addDays(new Date(), -(days - 1)));

  const cond = [`i.invoice_date >= ?`, `i.invoice_date <= ?`];
  const params = [from, to];
  if (status === 'ISSUED' || status === 'VOID') { cond.push('i.status = ?'); params.push(status); }
  if (keyword) { cond.push('(p.name LIKE ? OR p.phone LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`); }

  const rows = await db.query(
    `SELECT i.invoice_id, i.invoice_date, i.total_price, i.status, i.void_reason,
            v.visit_id, v.visit_date, v.visit_time,
            p.name AS patient_name, p.phone AS patient_phone,
            d.name AS dentist_name, c.clinic_name
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE ${cond.join(' AND ')}${s.sql}
      ORDER BY i.invoice_date DESC, i.invoice_id DESC
      LIMIT 400`,
    [...params, ...s.params]
  );

  const ids = rows.map((r) => r.invoice_id);
  const detailMap = {};
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    const details = await db.query(
      `SELECT i.invoice_id, t.treatment_name
         FROM invoice i
         JOIN visit_treatment vt ON vt.visit_id = i.visit_id
         JOIN treatment t ON t.treatment_id = vt.treatment_id
        WHERE i.invoice_id IN (${marks})
        ORDER BY vt.detail_id`,
      ids
    );
    details.forEach((d) => { (detailMap[d.invoice_id] = detailMap[d.invoice_id] || []).push(d.treatment_name); });
  }

  const groups = [];
  const gIndex = {};
  rows.forEach((r) => {
    const key = r.invoice_date;
    if (!gIndex[key]) {
      gIndex[key] = { date: key, label: key.slice(5).replace('-', '/'), weekday: weekdayOf(key), amount: 0, count: 0, void_count: 0, items: [] };
      groups.push(gIndex[key]);
    }
    const g = gIndex[key];
    const names = detailMap[r.invoice_id] || [];
    const item = {
      invoice_id: r.invoice_id,
      visit_time: r.visit_time,
      status: r.status,
      total_price: round2(r.total_price),
      patient_name: r.patient_name,
      patient_phone: r.patient_phone,
      dentist_name: r.dentist_name,
      clinic_name: r.clinic_name,
      summary: names.length ? names.slice(0, 2).join('、') + (names.length > 2 ? ` 等 ${names.length} 项` : '') : '—'
    };
    if (r.status === 'ISSUED') { g.amount = round2(g.amount + item.total_price); g.count += 1; }
    else g.void_count += 1;
    g.items.push(item);
  });

  const issued = rows.filter((r) => r.status === 'ISSUED');
  const total = issued.reduce((a, r) => a + Number(r.total_price), 0);
  const voidRows = rows.filter((r) => r.status === 'VOID');

  /* 区间内每日柱状（补齐无流水的日期） */
  const daily = [];
  for (let k = 0; k < days; k++) {
    const d = addDays(new Date(), -(days - 1 - k));
    const key = ymd(d);
    const g = gIndex[key];
    daily.push({
      date: key,
      label: days > 14 ? `${d.getMonth() + 1}/${d.getDate()}` : `${d.getMonth() + 1}/${d.getDate()}`,
      amount: g ? g.amount : 0,
      count: g ? g.count : 0
    });
  }

  return {
    as_of: new Date().toISOString(),
    server_time: nowText(),
    scope: await scopeLabel(scope),
    range: { from, to, days },
    summary: {
      total: round2(total),
      count: issued.length,
      avg: issued.length ? round2(total / issued.length) : 0,
      void_count: voidRows.length,
      void_amount: round2(voidRows.reduce((a, r) => a + Number(r.total_price), 0))
    },
    daily,
    groups
  };
});

/* 员工信息（我的页） */
on('GET', '/api/portal/staff/profile', async (ctx) => {
  const user = staffUser(ctx);
  const scope = scopeOf(user);
  let clinic = null;
  let dentist = null;
  if (scope.clinicId) {
    clinic = await db.get('SELECT * FROM clinic WHERE clinic_id = ?', [scope.clinicId]);
  }
  if (scope.dentistId) {
    dentist = await db.get('SELECT * FROM dentist WHERE dentist_id = ?', [scope.dentistId]);
  }
  const quals = scope.dentistId
    ? await db.query(
      `SELECT q.qualification_name FROM dentist_qualification dq
         JOIN qualification q ON q.qualification_id = dq.qualification_id
        WHERE dq.dentist_id = ?`, [scope.dentistId])
    : [];
  return {
    user: {
      display_name: user.display_name,
      account: user.account,
      role: user.role,
      role_text: ROLE_TEXT[user.role] || user.role,
      scope: await scopeLabel(scope)
    },
    clinic,
    dentist,
    qualifications: quals.map((q) => q.qualification_name)
  };
});
