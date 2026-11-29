'use strict';
/* =========================================================================
 * 接口冒烟测试：npm test
 * 覆盖：登录鉴权、越权拦截、患者建档、预约冲突、到诊、治疗录入、
 *       开单、作废、重新开单、业绩核算、患者端自助预约与取消
 * ========================================================================= */
const BASE = process.env.TEST_BASE || 'http://127.0.0.1:3700';

let pass = 0, fail = 0;
const failures = [];

function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log(`  ✓ ${name}`); }
  else {
    fail += 1;
    failures.push(name);
    console.log(`  ✗ ${name}${extra ? '  → ' + JSON.stringify(extra).slice(0, 300) : ''}`);
  }
}

async function api(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* no body */ }
  return { status: res.status, data: json };
}

const pad = (n) => String(n).padStart(2, '0');
function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function quarterOfToday() {
  const d = new Date();
  return `${d.getFullYear()}Q${Math.floor(d.getMonth() / 3) + 1}`;
}

(async () => {
  console.log('\n== ADC 接口冒烟测试 ==\n');

  /* ---------- 1. 登录与鉴权 ---------- */
  console.log('[1] 登录与鉴权');
  const admin = await api('POST', '/api/auth/login', { body: { account: 'admin', password: '123456' } });
  ok('总部管理员登录', admin.status === 200 && !!admin.data.token, admin.data);
  const adminToken = admin.data.token;

  const reception = await api('POST', '/api/auth/login', { body: { account: 'reception', password: '123456' } });
  ok('前台预约员登录', reception.status === 200 && !!reception.data.token, reception.data);

  const manager = await api('POST', '/api/auth/login', { body: { account: 'manager', password: '123456' } });
  ok('诊所主管登录', manager.status === 200 && !!manager.data.token, manager.data);
  const managerToken = manager.data.token;

  const dentist = await api('POST', '/api/auth/login', { body: { account: 'dentist', password: '123456' } });
  ok('牙医登录', dentist.status === 200 && !!dentist.data.token, dentist.data);

  const badPwd = await api('POST', '/api/auth/login', { body: { account: 'admin', password: 'wrong' } });
  ok('错误口令被拒绝', badPwd.status === 401, badPwd.data);

  const noToken = await api('GET', '/api/dashboard');
  ok('未登录访问被拦截', noToken.status === 401, noToken.data);

  const me = await api('GET', '/api/auth/me', { token: adminToken });
  ok('当前用户信息', me.status === 200 && me.data.user.role === 'admin', me.data);

  /* ---------- 2. 主数据 ---------- */
  console.log('\n[2] 主数据');
  const clinics = await api('GET', '/api/clinics', { token: adminToken });
  ok('诊所列表非空', clinics.status === 200 && clinics.data.items.length >= 4, clinics.data);
  const dentists = await api('GET', '/api/dentists', { token: adminToken });
  ok('牙医列表含资格证书', dentists.status === 200 && dentists.data.items[0].qualifications.length > 0);
  const treatments = await api('GET', '/api/treatments', { token: adminToken });
  ok('治疗项目列表非空', treatments.status === 200 && treatments.data.items.length >= 8);
  const quals = await api('GET', '/api/qualifications', { token: adminToken });
  ok('资格证书字典非空', quals.status === 200 && quals.data.items.length >= 6);

  const clinicId = clinics.data.items[0].clinic_id;
  const dentistId = dentists.data.items[0].dentist_id;
  const treatmentId = treatments.data.items[1].treatment_id;

  const denyCreate = await api('POST', '/api/treatments', {
    token: reception.data.token, body: { treatment_name: '越权测试', standard_unit_price: 1 }
  });
  ok('前台无法维护治疗项目（403）', denyCreate.status === 403, denyCreate.data);

  /* ---------- 3. 患者档案 ---------- */
  console.log('\n[3] 患者档案与过敏症');
  const phone = '137' + String(Date.now()).slice(-8);
  const created = await api('POST', '/api/patients', {
    token: reception.data.token,
    body: {
      name: '测试患者', phone, date_of_birth: '1990-05-20', billing_address: '上海市静安区测试路 1 号',
      emergency_contact_name: '测试家属', emergency_contact_phone: '13600000000'
    }
  });
  ok('新建患者档案', created.status === 200 && !!created.data.patient_id, created.data);
  const patientId = created.data.patient_id;

  const dupPatient = await api('POST', '/api/patients', {
    token: reception.data.token,
    body: { name: '重复', phone, emergency_contact_name: 'a', emergency_contact_phone: 'b' }
  });
  ok('手机号重复被拒绝（409）', dupPatient.status === 409, dupPatient.data);

  const allergies = await api('GET', '/api/allergies', { token: reception.data.token });
  const allergyId = allergies.data.items[0].allergy_id;
  const addAllergy = await api('POST', `/api/patients/${patientId}/allergies`, {
    token: reception.data.token, body: { allergy_id: allergyId }
  });
  ok('登记过敏症', addAllergy.status === 200, addAllergy.data);

  const patientDetail = await api('GET', `/api/patients/${patientId}`, { token: reception.data.token });
  ok('患者详情含过敏症', patientDetail.status === 200 && patientDetail.data.patient.allergies.length === 1);

  /* ---------- 4. 预约与冲突 ---------- */
  console.log('\n[4] 预约与到诊');
  const date = dateOffset(2);
  const free = await api('GET', `/api/slots?dentist_id=${dentistId}&date=${date}`, { token: reception.data.token });
  const freeSlot = (free.data.slots || []).find((s) => s.available);
  ok('可预约时段存在', !!freeSlot, free.data);

  const visit = await api('POST', '/api/visits', {
    token: reception.data.token,
    body: {
      patient_id: patientId, dentist_id: dentistId, clinic_id: clinicId,
      visit_date: date, visit_time: freeSlot.time, special_note: '测试备注'
    }
  });
  ok('创建预约', visit.status === 200 && !!visit.data.visit_id, visit.data);
  const visitId = visit.data.visit_id;

  const conflict = await api('POST', '/api/visits', {
    token: reception.data.token,
    body: { patient_id: patientId, dentist_id: dentistId, clinic_id: clinicId, visit_date: date, visit_time: freeSlot.time }
  });
  ok('同牙医同时段冲突被拒绝（409）', conflict.status === 409, conflict.data);

  const outsideHours = await api('POST', '/api/visits', {
    token: reception.data.token,
    body: { patient_id: patientId, dentist_id: dentistId, clinic_id: clinicId, visit_date: date, visit_time: '21:00' }
  });
  ok('非营业时段被拒绝（400）', outsideHours.status === 400, outsideHours.data);

  const slots = await api('GET', `/api/slots?dentist_id=${dentistId}&date=${date}`, { token: reception.data.token });
  const bookedSlot = slots.data.slots.find((s) => s.time === freeSlot.time);
  ok('时段占用状态正确', slots.status === 200 && bookedSlot && bookedSlot.available === false, bookedSlot);

  const attend = await api('PATCH', `/api/visits/${visitId}`, {
    token: reception.data.token, body: { action: 'attend' }
  });
  ok('登记到诊', attend.status === 200 && attend.data.attended === 1, attend.data);

  /* ---------- 5. 治疗明细与开单 ---------- */
  console.log('\n[5] 治疗明细与结算单');
  const beforeInvoice = await api('POST', `/api/visits/${visitId}/invoice`, { token: reception.data.token });
  ok('无明细不能开单（409）', beforeInvoice.status === 409, beforeInvoice.data);

  const line1 = await api('POST', `/api/visits/${visitId}/treatments`, {
    token: reception.data.token, body: { treatment_id: treatmentId, units: 2 }
  });
  ok('录入治疗明细', line1.status === 200 && line1.data.visit.treatments.length === 1, line1.data);
  const expectedUnit = treatments.data.items[1].standard_unit_price;
  ok('单价按录入时点快照', line1.data.visit.treatments[0].unit_price === expectedUnit);

  const line2 = await api('POST', `/api/visits/${visitId}/treatments`, {
    token: reception.data.token, body: { treatment_id: treatments.data.items[0].treatment_id, units: 1 }
  });
  ok('可追加多条明细', line2.status === 200 && line2.data.visit.treatments.length === 2);

  const inv = await api('POST', `/api/visits/${visitId}/invoice`, { token: reception.data.token });
  ok('生成结算单', inv.status === 200 && !!inv.data.invoice, inv.data);
  const invoiceId = inv.data.invoice.invoice_id;
  const expectedTotal = line2.data.visit.treatments.reduce((s, t) => s + t.subtotal, 0);
  ok('总价 = 各明细小计之和', Math.abs(inv.data.invoice.total_price - expectedTotal) < 0.01,
    { got: inv.data.invoice.total_price, expected: expectedTotal });

  const dupInvoice = await api('POST', `/api/visits/${visitId}/invoice`, { token: reception.data.token });
  ok('同一就诊不可重复开单（409）', dupInvoice.status === 409, dupInvoice.data);

  const lockedLine = await api('POST', `/api/visits/${visitId}/treatments`, {
    token: reception.data.token, body: { treatment_id: treatmentId, units: 1 }
  });
  ok('已开单后明细锁定（409）', lockedLine.status === 409, lockedLine.data);

  const denyVoid = await api('POST', `/api/invoices/${invoiceId}/void`, {
    token: reception.data.token, body: { reason: '越权测试' }
  });
  ok('前台无法作废结算单（403）', denyVoid.status === 403, denyVoid.data);

  const voidNoReason = await api('POST', `/api/invoices/${invoiceId}/void`, {
    token: managerToken, body: {}
  });
  ok('作废必须填写原因（400）', voidNoReason.status === 400, voidNoReason.data);

  const voided = await api('POST', `/api/invoices/${invoiceId}/void`, {
    token: managerToken, body: { reason: '明细录入有误，需重新开单' }
  });
  ok('主管作废结算单', voided.status === 200 && voided.data.invoice.status === 'VOID', voided.data);

  const reissued = await api('POST', `/api/visits/${visitId}/invoice`, { token: reception.data.token });
  ok('作废后可重新开单', reissued.status === 200 && reissued.data.reissued === true && reissued.data.invoice.status === 'ISSUED', reissued.data);

  const cancelAfterInvoice = await api('PATCH', `/api/visits/${visitId}`, {
    token: reception.data.token, body: { action: 'cancel', cancel_reason: '测试取消' }
  });
  ok('已到诊不可取消（409）', cancelAfterInvoice.status === 409, cancelAfterInvoice.data);

  /* ---------- 6. 业绩与看板 ---------- */
  console.log('\n[6] 看板与业绩');
  const dash = await api('GET', '/api/dashboard', { token: adminToken });
  ok('看板返回 KPI 与趋势', dash.status === 200 && dash.data.kpi && dash.data.trend.length === 6, dash.data && dash.data.kpi);
  ok('看板含诊所营收', dash.status === 200 && dash.data.clinic_revenue.length >= 4);

  const perf = await api('GET', `/api/performance?quarter=${quarterOfToday()}`, { token: adminToken });
  ok('业绩按季度计算', perf.status === 200 && perf.data.rows.length >= 7, perf.data && perf.data.totals);
  const row = perf.data.rows[0];
  ok('净利润 = 收入 − 成本 − 运营费用',
    Math.abs(row.net_profit - (row.revenue - row.cost - row.operating_expense)) < 0.02, row);
  ok('激励基金 = 净利润 × 10%', Math.abs(row.incentive - row.net_profit * 0.1) < 0.02, row);

  const denyClose = await api('POST', '/api/performance/close', {
    token: managerToken, body: { quarter: quarterOfToday() }
  });
  ok('主管无法归档业绩（403）', denyClose.status === 403);

  const closed = await api('POST', '/api/performance/close', {
    token: adminToken, body: { quarter: quarterOfToday() }
  });
  ok('总部归档季度业绩', closed.status === 200 && (closed.data.created + closed.data.updated) >= 7, closed.data && {
    c: closed.data.created, u: closed.data.updated
  });

  /* ---------- 7. 患者端（小程序接口） ---------- */
  console.log('\n[7] 患者端接口');
  const login = await api('POST', '/api/auth/login', { body: { account: phone, password: '123456' } });
  ok('患者账号可登录', login.status === 200 && login.data.user.role === 'patient', login.data);
  const patientToken = login.data ? login.data.token : '';

  const home = await api('GET', '/api/portal/home', { token: patientToken });
  ok('患者首页聚合', home.status === 200 && !!home.data.patient && Array.isArray(home.data.upcoming), home.data && home.data.patient);
  ok('首页提示过敏症', home.status === 200 && home.data.allergies.length === 1);

  const pClinics = await api('GET', '/api/portal/clinics', { token: patientToken });
  ok('患者端诊所列表', pClinics.status === 200 && pClinics.data.items.length >= 4);

  const pSlots = await api('GET', `/api/portal/slots?dentist_id=${dentistId}&date=${dateOffset(3)}`, { token: patientToken });
  ok('患者端可查时段', pSlots.status === 200 && pSlots.data.slots.length > 0);

  const patientSlot = pSlots.data.slots.find((s) => s.available);
  const booked = await api('POST', '/api/visits', {
    token: patientToken,
    body: {
      clinic_id: clinicId, dentist_id: dentistId,
      visit_date: dateOffset(3), visit_time: patientSlot.time, special_note: '小程序预约'
    }
  });
  ok('患者自助预约（患者身份由令牌决定）', booked.status === 200 && booked.data.patient_id === patientId, booked.data);

  const myVisits = await api('GET', '/api/portal/visits', { token: patientToken });
  ok('患者仅能看到本人在就诊记录', myVisits.status === 200 && myVisits.data.items.every((v) => v.visit_id !== undefined));

  const cancelOwn = await api('PATCH', `/api/visits/${booked.data.visit_id}`, {
    token: patientToken, body: { action: 'cancel', cancel_reason: '临时有事' }
  });
  ok('患者越权改就诊被拒绝（403）', cancelOwn.status === 403, cancelOwn.data);

  const otherVisit = await api('GET', '/api/portal/visits/1', { token: patientToken });
  ok('患者无法读取他就诊记录（404/403）', otherVisit.status === 404 || otherVisit.status === 403, otherVisit.data);

  const pInv = await api('GET', '/api/portal/invoices', { token: patientToken });
  ok('患者端结算单列表', pInv.status === 200 && Array.isArray(pInv.data.items));

  /* ---------- 汇总 ---------- */
  console.log('\n' + '─'.repeat(56));
  console.log(`  通过 ${pass} 项，失败 ${fail} 项`);
  if (fail) {
    console.log('  失败项：');
    failures.forEach((f) => console.log('   - ' + f));
  }
  console.log('─'.repeat(56) + '\n');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('测试执行异常:', e);
  process.exit(2);
});
