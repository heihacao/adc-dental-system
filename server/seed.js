'use strict';
/* =========================================================================
 * 演示数据播种（确定性伪随机，保证每次生成结果一致）
 * 覆盖：4 家诊所 / 7 位牙医 / 8 类证书 / 8 个治疗项目 / 8 种过敏症 /
 *       48 位患者 / 近 180 天约 900 条就诊 / 治疗明细 / 结算单 / 三个季度业绩
 * ========================================================================= */
const db = require('./db');
const auth = require('./auth');
const config = require('./config');

/* ---------- 确定性随机 ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261019);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

/* ---------- 日期工具 ---------- */
function ymd(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(d, n) {
  const x = new Date(d.getTime());
  x.setDate(x.getDate() + n);
  return x;
}
function quarterOf(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${d.getFullYear()}Q${Math.floor(d.getMonth() / 3) + 1}`;
}
function prevQuarter(cur) {
  const y = Number(cur.slice(0, 4));
  const q = Number(cur.slice(5));
  return q === 1 ? `${y - 1}Q4` : `${y}Q${q - 1}`;
}

/* ---------- 基础字典 ---------- */
const CLINICS = [
  { clinic_name: '静安旗舰诊所', postal_address: '上海市静安区南京西路 1266 号 3 层', supervisor_name: '许静', phone: '021-6288-1200', email: 'jingan@adc-dental.cn', area_m2: 420 },
  { clinic_name: '浦东世纪诊所', postal_address: '上海市浦东新区世纪大道 88 号 2 层', supervisor_name: '李承', phone: '021-5888-3400', email: 'pudong@adc-dental.cn', area_m2: 356 },
  { clinic_name: '杭州西湖诊所', postal_address: '杭州市西湖区文三路 258 号 1 层', supervisor_name: '周敏', phone: '0571-8820-6600', email: 'hangzhou@adc-dental.cn', area_m2: 310 },
  { clinic_name: '苏州园区诊所', postal_address: '苏州市工业园区星海街 199 号 2 层', supervisor_name: '吴磊', phone: '0512-6288-9900', email: 'suzhou@adc-dental.cn', area_m2: 285 }
];

const QUALIFICATIONS = ['口腔全科医师', '口腔种植专科', '口腔正畸专科', '儿童口腔专科', '牙周治疗专科', '显微根管治疗'];

const DENTISTS = [
  { name: '陈志远', phone: '13901880011', email: 'chen.zy@adc-dental.cn', dob: '1982-04-11', partner: 1, quals: [0, 1, 5] },
  { name: '林嘉怡', phone: '13901880012', email: 'lin.jy@adc-dental.cn', dob: '1988-09-23', partner: 0, quals: [0, 2, 3] },
  { name: '赵启明', phone: '13901880013', email: 'zhao.qm@adc-dental.cn', dob: '1979-01-30', partner: 1, quals: [0, 1, 4] },
  { name: '孙悦', phone: '13901880014', email: 'sun.yue@adc-dental.cn', dob: '1990-06-18', partner: 0, quals: [0, 3] },
  { name: '黄文博', phone: '13901880015', email: 'huang.wb@adc-dental.cn', dob: '1985-11-07', partner: 0, quals: [0, 2, 5] },
  { name: '徐倩', phone: '13901880016', email: 'xu.qian@adc-dental.cn', dob: '1992-03-05', partner: 0, quals: [0, 4] },
  { name: '马晓东', phone: '13901880017', email: 'ma.xd@adc-dental.cn', dob: '1983-08-21', partner: 1, quals: [0, 1, 5] }
];

const TREATMENTS = [
  { name: '初诊检查与方案设计', price: 80 },
  { name: '超声波洁牙', price: 380 },
  { name: '树脂充填（单面）', price: 450 },
  { name: '显微根管治疗（单根）', price: 1200 },
  { name: '全瓷冠修复', price: 2800 },
  { name: '种植体植入（单颗）', price: 8800 },
  { name: '正畸复诊调整', price: 600 },
  { name: '儿童全口涂氟', price: 260 }
];

const ALLERGIES = ['青霉素过敏', '磺胺类药物过敏', '阿司匹林过敏', '布洛芬过敏', '利多卡因过敏', '乳胶过敏', '金属镍过敏', '碘造影剂过敏'];

const SURNAMES = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈'.split('');
const GIVEN = ['明', '伟', '芳', '娜', '强', '磊', '洋', '静', '敏', '杰', '涛', '超', '霞', '平', '刚', '婷', '雪', '琳', '晨', '睿', '欣', '嘉', '文', '博', '子涵', '思远', '雨桐', '一鸣', '雅雯', '浩然'];

const REASONS = ['患者临时出差', '身体不适改期', '天气原因', '与其他就诊冲突', '患者主动取消', '家人陪同不便'];
const NOTES = ['对冷水敏感，需提前告知', '既往有牙科恐惧，操作需缓慢', '要求使用无乳胶手套', '需家属陪同', '上次治疗后有轻微肿胀'];

/* ---------- 主流程 ---------- */
async function isEmpty() {
  const row = await db.get('SELECT COUNT(*) AS c FROM sys_user');
  return !row || Number(row.c) === 0;
}

/* 每次启动都校准演示数据：保证今天每家诊所都有 2 个待接诊预约，
   并保证重点患者账号有“下次就诊”，避免旧库过期后老师演示时看不到闭环入口。 */
async function ensureTodayDemo() {
  const added = { pending: 0, future: 0 };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dateStr = ymd(today);

  const clinics = await db.query('SELECT clinic_id FROM clinic ORDER BY clinic_id');
  const dentists = await db.query('SELECT dentist_id FROM dentist ORDER BY dentist_id');
  const patients = await db.query('SELECT patient_id FROM patient ORDER BY patient_id');
  if (!clinics.length || !dentists.length || !patients.length) return added;

  /* 今日待接诊：每个诊所至少 2 个 */
  const times = ['14:00', '16:30'];
  for (let ci = 0; ci < clinics.length; ci++) {
    const clinicId = clinics[ci].clinic_id;
    const row = await db.get(
      `SELECT COUNT(*) AS c FROM visit
        WHERE clinic_id = ? AND visit_date = ? AND attended = 0 AND cancelled = 0`,
      [clinicId, dateStr]
    );
    let need = Math.max(0, 2 - Number(row && row.c ? row.c : 0));
    for (let k = 0; k < times.length && need > 0; k++) {
      const dentistId = dentists[(ci + k) % dentists.length].dentist_id;
      const conflict = await db.get(
        `SELECT COUNT(*) AS c FROM visit
          WHERE dentist_id = ? AND visit_date = ? AND visit_time = ? AND cancelled = 0`,
        [dentistId, dateStr, times[k]]
      );
      if (Number(conflict && conflict.c ? conflict.c : 0) > 0) continue;
      const patientId = patients[(ci * 5 + k * 3) % patients.length].patient_id;
      await db.insert('visit', {
        patient_id: patientId,
        dentist_id: dentistId,
        clinic_id: clinicId,
        visit_date: dateStr,
        visit_time: times[k],
        special_note: k === 0 ? '意向项目：超声波洁牙（预估 ¥280）' : null,
        attended: 0,
        cancelled: 0,
        cancel_reason: null,
        cancelled_at: null,
        created_at: dateStr + ' 08:00:00'
      });
      need--;
      added.pending++;
    }
  }

  /* 重点患者：保证小程序首页能看到“下次就诊 / 复诊提醒” */
  const demos = [
    { account: '13810000000', dentist: 0, clinic: 0, days: 1, time: '10:00', note: '复诊提醒演示：请按时到诊' },
    { account: '13810006165', dentist: 4, clinic: 1, days: 2, time: '10:30', note: '复诊提醒演示：种植体复查' }
  ];
  const tomorrow = ymd(addDays(today, 1));
  for (const d of demos) {
    const u = await db.get(
      `SELECT p.patient_id FROM sys_user u
        JOIN patient p ON p.patient_id = u.patient_id
       WHERE u.account = ?`,
      [d.account]
    );
    if (!u) continue;
    const exists = await db.get(
      `SELECT COUNT(*) AS c FROM visit
        WHERE patient_id = ? AND visit_date >= ? AND cancelled = 0`,
      [u.patient_id, tomorrow]
    );
    if (Number(exists && exists.c ? exists.c : 0) > 0) continue;
    const dateStr2 = ymd(addDays(today, d.days));
    const dentistId = dentists[Math.min(d.dentist, dentists.length - 1)].dentist_id;
    const clinicId = clinics[Math.min(d.clinic, clinics.length - 1)].clinic_id;
    const conflict = await db.get(
      `SELECT COUNT(*) AS c FROM visit
        WHERE dentist_id = ? AND visit_date = ? AND visit_time = ? AND cancelled = 0`,
      [dentistId, dateStr2, d.time]
    );
    if (Number(conflict && conflict.c ? conflict.c : 0) > 0) continue;
    await db.insert('visit', {
      patient_id: u.patient_id,
      dentist_id: dentistId,
      clinic_id: clinicId,
      visit_date: dateStr2,
      visit_time: d.time,
      special_note: d.note,
      attended: 0,
      cancelled: 0,
      cancel_reason: null,
      cancelled_at: null,
      created_at: dateStr + ' 08:00:00'
    });
    added.future++;
  }
  return added;
}

async function reset() {
  const tables = ['invoice', 'visit_treatment', 'performance', 'visit', 'patient_allergy',
    'dentist_qualification', 'treatment', 'qualification', 'dentist', 'allergy', 'patient', 'clinic', 'sys_user'];
  for (const t of tables) {
    try { await db.run(`DELETE FROM ${t}`); } catch (e) { /* ignore */ }
  }
  if (db.driver === 'sqlite') {
    for (const t of tables) {
      try { await db.run(`DELETE FROM sqlite_sequence WHERE name = ?`, [t]); } catch (e) { /* ignore */ }
    }
  }
}

async function seed({ force = false } = {}) {
  if (force) await reset();
  if (!(await isEmpty())) {
    const demo = await ensureTodayDemo();
    return { seeded: false, demo };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  /* 诊所 */
  const clinicIds = [];
  for (const c of CLINICS) clinicIds.push(await db.insert('clinic', c));

  /* 资格字典 */
  const qualIds = [];
  for (const q of QUALIFICATIONS) qualIds.push(await db.insert('qualification', { qualification_name: q }));

  /* 牙医 + 资格 */
  const dentistIds = [];
  for (const d of DENTISTS) {
    const id = await db.insert('dentist', {
      name: d.name, date_of_birth: d.dob, home_address: '上海市' + pick(['静安区', '徐汇区', '长宁区', '浦东新区']) + '某某路 ' + int(10, 999) + ' 号',
      phone: d.phone, email: d.email, is_partner: d.partner
    });
    dentistIds.push(id);
    for (const qi of d.quals) {
      await db.insert('dentist_qualification', {
        dentist_id: id, qualification_id: qualIds[qi], assigned_date: ymd(addDays(today, -int(200, 1500)))
      });
    }
  }

  /* 治疗项目 */
  const treatmentIds = [];
  for (const t of TREATMENTS) {
    treatmentIds.push(await db.insert('treatment', { treatment_name: t.name, standard_unit_price: t.price }));
  }

  /* 过敏症 */
  const allergyIds = [];
  for (const a of ALLERGIES) allergyIds.push(await db.insert('allergy', { allergy_name: a }));

  /* 患者 + 过敏记录 */
  const patientIds = [];
  const patientPhones = [];
  for (let i = 0; i < 48; i++) {
    const name = SURNAMES[i % SURNAMES.length] + pick(GIVEN);
    const phone = '138' + String(10000000 + i * 137).slice(0, 8);
    patientPhones.push(phone);
    const id = await db.insert('patient', {
      name,
      date_of_birth: ymd(new Date(int(1955, 2018), int(0, 11), int(1, 28))),
      billing_address: '上海市' + pick(['静安区', '黄浦区', '徐汇区', '浦东新区', '普陀区']) + '某某路 ' + int(10, 999) + ' 弄 ' + int(1, 20) + ' 号',
      phone,
      email: rnd() < 0.5 ? `patient${i + 1}@example.com` : null,
      emergency_contact_name: SURNAMES[int(0, SURNAMES.length - 1)] + pick(GIVEN),
      emergency_contact_phone: '139' + String(20000000 + i * 271).slice(0, 8),
      created_at: ymd(addDays(today, -int(30, 900)))
    });
    patientIds.push(id);
    if (rnd() < 0.45) {
      const n = rnd() < 0.25 ? 2 : 1;
      const used = new Set();
      for (let k = 0; k < n; k++) {
        const ai = int(0, allergyIds.length - 1);
        if (used.has(ai)) continue;
        used.add(ai);
        await db.insert('patient_allergy', { patient_id: id, allergy_id: allergyIds[ai] });
      }
    }
  }

  /* 系统用户：桌面端四角色 + 患者端账号 */
  const demoPwd = config.auth.demoPassword;
  const users = [
    { account: 'admin', name: 'Andrew Chen', role: 'admin', clinic: null, dentist: null, patient: null, phone: '13800000000' },
    { account: 'manager', name: '许静', role: 'manager', clinic: clinicIds[0], dentist: null, patient: null, phone: '13800000002' },
    { account: 'reception', name: '王琳', role: 'reception', clinic: clinicIds[0], dentist: null, patient: null, phone: '13800000001' },
    { account: 'dentist', name: '陈志远', role: 'dentist', clinic: clinicIds[0], dentist: dentistIds[0], patient: null, phone: '13800000003' }
  ];
  for (let i = 0; i < patientIds.length; i++) {
    users.push({
      account: patientPhones[i], name: (await db.get('SELECT name FROM patient WHERE patient_id = ?', [patientIds[i]])).name,
      role: 'patient', clinic: null, dentist: null, patient: patientIds[i], phone: patientPhones[i]
    });
  }
  for (const u of users) {
    await db.insert('sys_user', {
      account: u.account,
      password_hash: auth.hashPassword(demoPwd),
      display_name: u.name,
      role: u.role,
      clinic_id: u.clinic,
      dentist_id: u.dentist,
      patient_id: u.patient,
      phone: u.phone,
      active: 1
    });
  }

  /* 就诊记录：近 180 天 + 今天与未来 3 天 */
  const slots = [];
  for (let h = config.business.openHour; h < config.business.closeHour; h++) {
    slots.push(`${String(h).padStart(2, '0')}:00`);
    slots.push(`${String(h).padStart(2, '0')}:30`);
  }
  const used = new Set();          // dentist|date|time 去重（牙医时段冲突校验）
  const visits = [];

  async function addVisit(dateStr, isPast, dayIndex) {
    const dentistId = pick(dentistIds);
    const clinicId = pick(clinicIds);
    const time = pick(slots);
    const key = `${dentistId}|${dateStr}|${time}`;
    if (used.has(key)) return;
    used.add(key);

    const patientId = pick(patientIds);
    let attended = 0, cancelled = 0, reason = null, at = null;
    if (isPast) {
      const r = rnd();
      if (r < 0.82) attended = 1;
      else if (r < 0.91) { cancelled = 1; reason = pick(REASONS); at = dateStr + ' 08:30:00'; }
      // 其余为爽约：attended=0 且 cancelled=0
    } else if (dayIndex === 0 && time < '12:00') {
      attended = 1;
    }

    const visitId = await db.insert('visit', {
      patient_id: patientId,
      dentist_id: dentistId,
      clinic_id: clinicId,
      visit_date: dateStr,
      visit_time: time,
      special_note: rnd() < 0.18 ? pick(NOTES) : null,
      attended,
      cancelled,
      cancel_reason: reason,
      cancelled_at: at,
      created_at: dateStr + ' 08:00:00'
    });
    visits.push({ visitId, dentistId, clinicId, patientId, dateStr, attended, cancelled });
  }

  for (let d = 180; d >= 0; d--) {
    const date = addDays(today, -d);
    const dow = date.getDay();
    const n = dow === 0 || dow === 6 ? int(4, 6) : int(6, 10);
    for (let k = 0; k < n; k++) await addVisit(ymd(date), d > 0, d);
  }
  for (let d = 1; d <= 3; d++) {
    const date = addDays(today, d);
    for (let k = 0; k < int(3, 5); k++) await addVisit(ymd(date), false, d);
  }

  /* 每个门店今天下午保留 2 个「待接诊」预约：
     保证小程序门店端可完整演示 登记到诊 → 记治疗 → 开结算单 的闭环 */
  for (let ci = 0; ci < clinicIds.length; ci++) {
    const times = ['14:00', '16:30'];
    for (let k = 0; k < times.length; k++) {
      const dentistId = dentistIds[(ci + k) % dentistIds.length];
      const dateStr = ymd(today);
      const key = `${dentistId}|${dateStr}|${times[k]}`;
      if (used.has(key)) continue;
      used.add(key);
      const patientId = patientIds[(ci * 5 + k * 3) % patientIds.length];
      const visitId = await db.insert('visit', {
        patient_id: patientId,
        dentist_id: dentistId,
        clinic_id: clinicIds[ci],
        visit_date: dateStr,
        visit_time: times[k],
        special_note: k === 0 ? '意向项目：超声波洁牙（预估 ¥280）' : null,
        attended: 0,
        cancelled: 0,
        cancel_reason: null,
        cancelled_at: null,
        created_at: dateStr + ' 08:00:00'
      });
      visits.push({ visitId, dentistId, clinicId: clinicIds[ci], patientId, dateStr, attended: 0, cancelled: 0 });
    }
  }

  /* 治疗明细 + 结算单 */
  const invoicedVisits = new Set();
  for (const v of visits) {
    if (!v.attended) continue;
    const lines = int(1, 3);
    let total = 0;
    const usedT = new Set();
    for (let i = 0; i < lines; i++) {
      const ti = int(0, treatmentIds.length - 1);
      if (usedT.has(ti)) continue;
      usedT.add(ti);
      const t = TREATMENTS[ti];
      const units = t.name.includes('洁牙') || t.name.includes('检查') || t.name.includes('涂氟') ? 1 : int(1, 2);
      const subtotal = Math.round(t.price * units * 100) / 100;
      total += subtotal;
      await db.insert('visit_treatment', {
        visit_id: v.visitId, treatment_id: treatmentIds[ti], units, unit_price: t.price, subtotal
      });
    }
    if (total > 0 && rnd() < 0.86) {
      await db.insert('invoice', {
        visit_id: v.visitId, invoice_date: v.dateStr, total_price: Math.round(total * 100) / 100,
        status: 'ISSUED'
      });
      invoicedVisits.add(v.visitId);
    }
  }

  /* 归档过去三个季度的业绩（口径与接口一致） */
  const curQ = quarterOf(ymd(today));
  let q = prevQuarter(curQ);
  const archived = [];
  for (let i = 0; i < 3; i++) {
    archived.push(q);
    q = prevQuarter(q);
  }
  for (const quarter of archived) {
    const rows = await computeQuarter(quarter);
    for (const r of rows) {
      await db.insert('performance', {
        dentist_id: r.dentist_id,
        quarter,
        revenue: r.revenue,
        cost: r.cost,
        operating_expense: r.operating_expense,
        incentive: r.incentive,
        closed_at: ymd(today) + ' 00:00:00'
      });
    }
  }

  const result = {
    seeded: true,
    clinics: clinicIds.length,
    dentists: dentistIds.length,
    patients: patientIds.length,
    visits: visits.length,
    invoices: invoicedVisits.size,
    quarters: archived.reverse()
  };
  result.demo = await ensureTodayDemo();
  return result;
}

/* 按季度汇总牙医业绩（保留两位小数；口径见 config.business） */
async function computeQuarter(quarter) {
  const range = quarterRange(quarter);

  const dentists = await db.query('SELECT dentist_id, name FROM dentist ORDER BY dentist_id');

  // 一次聚合完成，避免逐行查询；日期存为字符串，按区间比较可跨库通用
  const agg = await db.query(
    `SELECT v.dentist_id, SUM(i.total_price) AS revenue, COUNT(*) AS cnt
       FROM invoice i
       JOIN visit v ON v.visit_id = i.visit_id
      WHERE i.status = 'ISSUED' AND v.visit_date >= ? AND v.visit_date <= ?
      GROUP BY v.dentist_id`,
    [range.from, range.to]
  );
  const map = {};
  for (const a of agg) {
    map[a.dentist_id] = { revenue: Number(a.revenue || 0), cnt: Number(a.cnt || 0) };
  }

  return dentists.map((d) => {
    const revenue = Math.round((map[d.dentist_id] ? map[d.dentist_id].revenue : 0) * 100) / 100;
    const cost = Math.round(revenue * config.business.costRatio * 100) / 100;
    const operating = Math.round(revenue * config.business.operatingRatio * 100) / 100;
    const net = Math.round((revenue - cost - operating) * 100) / 100;
    return {
      dentist_id: d.dentist_id,
      dentist_name: d.name,
      revenue,
      invoice_count: map[d.dentist_id] ? map[d.dentist_id].cnt : 0,
      cost,
      operating_expense: operating,
      net_profit: net,
      incentive: Math.round(net * config.business.incentiveRatio * 100) / 100
    };
  }).sort((a, b) => b.revenue - a.revenue);
}

function quarterRange(quarter) {
  const y = Number(quarter.slice(0, 4));
  const qi = Number(quarter.slice(5));
  const startMonth = (qi - 1) * 3;
  const from = `${y}-${String(startMonth + 1).padStart(2, '0')}-01`;
  const endDate = new Date(y, startMonth + 3, 0);
  const p = (n) => String(n).padStart(2, '0');
  const to = `${endDate.getFullYear()}-${p(endDate.getMonth() + 1)}-${p(endDate.getDate())}`;
  return { from, to };
}

module.exports = { seed, reset, ensureTodayDemo, computeQuarter, quarterRange, quarterOf, prevQuarter, ymd, addDays };
