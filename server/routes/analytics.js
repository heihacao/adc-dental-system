'use strict';
/* 运营看板与季度业绩核算 */
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');
const config = require('../config');

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function addDays(d, n) { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
const todayStr = () => ymd(new Date());
function monthOf(s) { return String(s).slice(0, 7); }

function quarterOf(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${d.getFullYear()}Q${Math.floor(d.getMonth() / 3) + 1}`;
}
function prevQuarter(q) {
  const y = Number(q.slice(0, 4));
  const qi = Number(q.slice(5));
  return qi === 1 ? `${y - 1}Q4` : `${y}Q${qi - 1}`;
}
function quarterRange(q) {
  const y = Number(q.slice(0, 4));
  const qi = Number(q.slice(5));
  const startMonth = (qi - 1) * 3;
  const from = `${y}-${pad(startMonth + 1)}-01`;
  const end = new Date(y, startMonth + 3, 0);
  return { from, to: ymd(end) };
}

function scope(user, requested) {
  if (user.role === 'admin') return requested ? Number(requested) : null;
  return user.clinic_id ? Number(user.clinic_id) : null;
}

/* ---------------- 工作台 ---------------- */
on('GET', '/api/dashboard', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const clinicId = scope(user, ctx.query.clinic_id);
  const today = todayStr();
  const monthStart = today.slice(0, 7) + '-01';
  const from30 = ymd(addDays(new Date(), -30));
  const from90 = ymd(addDays(new Date(), -90));
  const from7 = ymd(addDays(new Date(), -7));

  const cWhere = clinicId ? ' AND v.clinic_id = ?' : '';
  const cParam = clinicId ? [clinicId] : [];

  /* 今日预约与到诊 */
  const todayRows = await db.query(
    `SELECT v.visit_id, v.visit_time, v.attended, v.cancelled,
            p.name AS patient_name, p.phone AS patient_phone, p.patient_id,
            d.name AS dentist_name, c.clinic_name,
            (SELECT COUNT(*) FROM patient_allergy pa WHERE pa.patient_id = v.patient_id) AS allergy_count
       FROM visit v
       JOIN patient p ON p.patient_id = v.patient_id
       JOIN dentist d ON d.dentist_id = v.dentist_id
       JOIN clinic c ON c.clinic_id = v.clinic_id
      WHERE v.visit_date = ?${cWhere}
      ORDER BY v.visit_time`,
    [today, ...cParam]
  );

  /* 本月营收 */
  const monthRevenueRow = await db.get(
    `SELECT COALESCE(SUM(i.total_price), 0) AS amount, COUNT(*) AS cnt
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND v.visit_date >= ?${cWhere}`,
    [monthStart, ...cParam]
  );

  /* 近 30 天取消率 */
  const cancelRow = await db.get(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN v.cancelled = 1 THEN 1 ELSE 0 END) AS cancelled
       FROM visit v WHERE v.visit_date >= ?${cWhere}`,
    [from30, ...cParam]
  );
  const total30 = Number(cancelRow.total || 0);
  const cancelled30 = Number(cancelRow.cancelled || 0);
  const cancelRate = total30 ? cancelled30 / total30 : 0;

  /* 待开单：近 7 天已到诊、有明细、尚未开单 */
  const pendingRow = await db.get(
    `SELECT COUNT(*) AS c FROM visit v
      WHERE v.attended = 1 AND v.cancelled = 0 AND v.visit_date >= ? AND v.visit_date <= ?${cWhere}
        AND EXISTS (SELECT 1 FROM visit_treatment vt WHERE vt.visit_id = v.visit_id)
        AND NOT EXISTS (SELECT 1 FROM invoice i WHERE i.visit_id = v.visit_id AND i.status = 'ISSUED')`,
    [from7, today, ...cParam]
  );

  /* 近 6 个月营收与就诊量趋势（按日期取回后在内存聚合，避免方言差异） */
  const halfYearAgo = ymd(new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1));
  const invoices = await db.query(
    `SELECT v.visit_date, i.total_price
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND v.visit_date >= ?${cWhere}`,
    [halfYearAgo, ...cParam]
  );
  const visitsForTrend = await db.query(
    `SELECT v.visit_date FROM visit v WHERE v.visit_date >= ? AND v.cancelled = 0${cWhere}`,
    [halfYearAgo, ...cParam]
  );
  const trendMap = {};
  for (let i = 5; i >= 0; i--) {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1);
    trendMap[`${d.getFullYear()}-${pad(d.getMonth() + 1)}`] = { month: `${d.getMonth() + 1}月`, revenue: 0, visits: 0 };
  }
  invoices.forEach((r) => {
    const k = monthOf(r.visit_date);
    if (trendMap[k]) trendMap[k].revenue += Number(r.total_price || 0);
  });
  visitsForTrend.forEach((r) => {
    const k = monthOf(r.visit_date);
    if (trendMap[k]) trendMap[k].visits += 1;
  });
  const trend = Object.keys(trendMap).sort().map((k) => ({
    month: trendMap[k].month, revenue: round2(trendMap[k].revenue), visits: trendMap[k].visits
  }));

  /* 各诊所营收（本月） */
  const clinicRevenue = await db.query(
    `SELECT c.clinic_id, c.clinic_name,
            COALESCE(SUM(CASE WHEN i.status = 'ISSUED' AND v.visit_date >= ? THEN i.total_price ELSE 0 END), 0) AS revenue,
            COUNT(CASE WHEN i.status = 'ISSUED' AND v.visit_date >= ? THEN 1 END) AS invoice_count
       FROM clinic c
       LEFT JOIN visit v ON v.clinic_id = c.clinic_id
       LEFT JOIN invoice i ON i.visit_id = v.visit_id
      GROUP BY c.clinic_id, c.clinic_name
      ORDER BY revenue DESC`,
    [monthStart, monthStart]
  );

  /* 近 90 天治疗项目排行 */
  const detailRows = await db.query(
    `SELECT t.treatment_name, SUM(vt.units) AS units, SUM(vt.subtotal) AS amount
       FROM visit_treatment vt
       JOIN treatment t ON t.treatment_id = vt.treatment_id
       JOIN visit v ON v.visit_id = vt.visit_id
      WHERE v.visit_date >= ? AND v.cancelled = 0${cWhere}
      GROUP BY t.treatment_name
      ORDER BY amount DESC
      LIMIT 6`,
    [from90, ...cParam]
  );

  /* 牙医接诊量（近 30 天） */
  const dentistLoad = await db.query(
    `SELECT d.dentist_id, d.name, COUNT(*) AS visits
       FROM visit v JOIN dentist d ON d.dentist_id = v.dentist_id
      WHERE v.visit_date >= ? AND v.cancelled = 0${cWhere}
      GROUP BY d.dentist_id, d.name
      ORDER BY visits DESC`,
    [from30, ...cParam]
  );

  return {
    scope: { clinic_id: clinicId, today },
    kpi: {
      today_total: todayRows.length,
      today_attended: todayRows.filter((r) => Number(r.attended) === 1).length,
      today_waiting: todayRows.filter((r) => Number(r.attended) === 0 && Number(r.cancelled) === 0).length,
      month_revenue: round2(monthRevenueRow.amount),
      month_invoices: Number(monthRevenueRow.cnt || 0),
      cancel_rate: round2(cancelRate * 100) / 100,
      cancelled_30d: cancelled30,
      total_30d: total30,
      pending_invoices: Number(pendingRow.c || 0)
    },
    trend,
    clinic_revenue: clinicRevenue.map((r) => ({ ...r, revenue: round2(r.revenue) })),
    top_treatments: detailRows.map((r) => ({ ...r, amount: round2(r.amount), units: Number(r.units || 0) })),
    dentist_load: dentistLoad.map((r) => ({ ...r, visits: Number(r.visits) })),
    today_queue: todayRows.map((r) => ({
      visit_id: r.visit_id, visit_time: r.visit_time, patient_id: r.patient_id,
      patient_name: r.patient_name, patient_phone: r.patient_phone,
      dentist_name: r.dentist_name, clinic_name: r.clinic_name,
      attended: Number(r.attended), cancelled: Number(r.cancelled),
      allergy_count: Number(r.allergy_count)
    }))
  };
});

/* ---------------- 季度业绩 ---------------- */
async function computePerformance(quarter, clinicId) {
  const range = quarterRange(quarter);
  const dentists = clinicId
    ? await db.query(
      `SELECT DISTINCT d.dentist_id, d.name FROM dentist d
         JOIN visit v ON v.dentist_id = d.dentist_id
        WHERE v.clinic_id = ? ORDER BY d.dentist_id`, [clinicId])
    : await db.query('SELECT dentist_id, name FROM dentist ORDER BY dentist_id');

  const cWhere = clinicId ? ' AND v.clinic_id = ?' : '';
  const params = clinicId ? [range.from, range.to, clinicId] : [range.from, range.to];
  const agg = await db.query(
    `SELECT v.dentist_id, SUM(i.total_price) AS revenue, COUNT(*) AS cnt
       FROM invoice i JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND v.visit_date >= ? AND v.visit_date <= ?${cWhere}
      GROUP BY v.dentist_id`,
    params
  );
  const map = {};
  agg.forEach((a) => { map[a.dentist_id] = { revenue: Number(a.revenue || 0), cnt: Number(a.cnt || 0) }; });

  const rows = dentists.map((d) => {
    const revenue = round2(map[d.dentist_id] ? map[d.dentist_id].revenue : 0);
    const cost = round2(revenue * config.business.costRatio);
    const operating = round2(revenue * config.business.operatingRatio);
    const net = round2(revenue - cost - operating);
    return {
      dentist_id: d.dentist_id,
      dentist_name: d.name,
      revenue,
      invoice_count: map[d.dentist_id] ? map[d.dentist_id].cnt : 0,
      cost,
      operating_expense: operating,
      net_profit: net,
      incentive: round2(net * config.business.incentiveRatio)
    };
  });

  return rows.sort((a, b) => b.revenue - a.revenue);
}

on('GET', '/api/performance', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const quarter = String(ctx.query.quarter || quarterOf(todayStr()));
  if (!/^\d{4}Q[1-4]$/.test(quarter)) throw new HttpError(400, '季度格式应为 YYYYQn', 'INVALID_INPUT');
  const clinicId = scope(user, ctx.query.clinic_id);

  const rows = await computePerformance(quarter, clinicId);
  const archived = await db.query(
    `SELECT p.*, d.name AS dentist_name
       FROM performance p JOIN dentist d ON d.dentist_id = p.dentist_id
      WHERE p.quarter = ? ORDER BY p.revenue DESC`,
    [quarter]
  );

  const totals = rows.reduce((acc, r) => {
    acc.revenue = round2(acc.revenue + r.revenue);
    acc.cost = round2(acc.cost + r.cost);
    acc.operating_expense = round2(acc.operating_expense + r.operating_expense);
    acc.net_profit = round2(acc.net_profit + r.net_profit);
    acc.incentive = round2(acc.incentive + r.incentive);
    return acc;
  }, { revenue: 0, cost: 0, operating_expense: 0, net_profit: 0, incentive: 0 });

  return {
    quarter,
    range: quarterRange(quarter),
    ratio: {
      cost: config.business.costRatio,
      operating: config.business.operatingRatio,
      incentive: config.business.incentiveRatio
    },
    rows,
    totals,
    archived: archived.map((a) => ({
      ...a,
      revenue: round2(a.revenue), cost: round2(a.cost),
      operating_expense: round2(a.operating_expense), incentive: round2(a.incentive)
    }))
  };
});

on('POST', '/api/performance/close', async (ctx) => {
  auth.requireRole(ctx, ['admin']);
  const quarter = String(ctx.body.quarter || '');
  if (!/^\d{4}Q[1-4]$/.test(quarter)) throw new HttpError(400, '季度格式应为 YYYYQn', 'INVALID_INPUT');

  const rows = await computePerformance(quarter, null);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  let created = 0, updated = 0;

  for (const r of rows) {
    const exist = await db.get('SELECT performance_id FROM performance WHERE dentist_id = ? AND quarter = ?',
      [r.dentist_id, quarter]);
    if (exist) {
      await db.update('performance', 'performance_id', exist.performance_id, {
        revenue: r.revenue, cost: r.cost, operating_expense: r.operating_expense,
        incentive: r.incentive, closed_at: now
      });
      updated += 1;
    } else {
      await db.insert('performance', {
        dentist_id: r.dentist_id, quarter, revenue: r.revenue, cost: r.cost,
        operating_expense: r.operating_expense, incentive: r.incentive, closed_at: now
      });
      created += 1;
    }
  }

  return { quarter, created, updated, rows };
});

on('GET', '/api/performance/quarters', async (ctx) => {
  auth.requireAuth(ctx);
  const rows = await db.query('SELECT DISTINCT quarter FROM performance ORDER BY quarter DESC');
  const current = quarterOf(todayStr());
  const list = rows.map((r) => r.quarter);
  return { current, quarters: [current, ...list.filter((q) => q !== current)] };
});
