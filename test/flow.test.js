/* 门店闭环：到诊 → 记治疗 → 开单 → 看板/流水变化 */
'use strict';
const B = process.env.BASE || 'http://127.0.0.1:3701';

async function call(token, path, method, body) {
  const r = await fetch(B + path, {
    method: method || 'GET',
    headers: Object.assign(
      { 'Content-Type': 'application/json' },
      token ? { Authorization: 'Bearer ' + token } : {}
    ),
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json();
  if (r.status >= 400) throw new Error(path + ' -> ' + r.status + ' ' + JSON.stringify(j));
  return j;
}

(async () => {
  const login = await call(null, '/api/auth/login', 'POST', { account: 'reception', password: '123456' });
  const t = login.token;

  const before = await call(t, '/api/portal/staff/dashboard');
  console.log('操作前 今日营收 =', before.kpi.today_revenue, '单数 =', before.kpi.today_invoices);

  const sched = await call(t, '/api/portal/staff/schedule');
  const target = sched.items.find((i) => i.status === 'BOOKED');
  if (!target) {
    console.log('今日没有待接诊记录，跳过闭环测试');
    return;
  }
  console.log('目标预约 =', target.visit_id, target.patient_name, target.visit_time);

  await call(t, '/api/visits/' + target.visit_id, 'PATCH', { action: 'attend' });
  console.log('① 已登记到诊');

  const treats = await call(t, '/api/treatments');
  const t1 = treats.items[0];
  await call(t, '/api/visits/' + target.visit_id + '/treatments', 'POST', { treatment_id: t1.treatment_id, units: 2 });
  await call(t, '/api/visits/' + target.visit_id + '/treatments', 'POST', { treatment_id: treats.items[2].treatment_id, units: 1 });
  console.log('② 已录入治疗明细：', t1.treatment_name, '×2 +', treats.items[2].treatment_name, '×1');

  const afterTreat = await call(t, '/api/portal/staff/schedule');
  const row = afterTreat.items.find((i) => i.visit_id === target.visit_id);
  console.log('   明细 =', row.detail_count, '项，金额 =', row.amount);

  const inv = await call(t, '/api/visits/' + target.visit_id + '/invoice', 'POST', {});
  const issued = inv.invoice || inv;
  console.log('③ 已开结算单 #' + issued.invoice_id, issued.total_price);

  const after = await call(t, '/api/portal/staff/dashboard');
  console.log('操作后 今日营收 =', after.kpi.today_revenue, '单数 =', after.kpi.today_invoices);
  console.log('   增量 =', after.kpi.today_revenue - before.kpi.today_revenue);

  const ledger = await call(t, '/api/portal/staff/ledger?days=1');
  console.log('④ 今日流水首笔 =', ledger.groups[0].items[0].patient_name, ledger.groups[0].items[0].total_price, ledger.groups[0].items[0].summary);

  const ver = await call(t, '/api/portal/version');
  console.log('⑤ 版本号（客户端据此判断刷新）=', ver.invoice_count, ver.invoice_max);

  /* 重复开单应被拒绝 */
  try {
    await call(t, '/api/visits/' + target.visit_id + '/invoice', 'POST', {});
    console.log('!! 重复开单未被拦截');
  } catch (e) {
    console.log('⑥ 重复开单被拦截 ✓');
  }
})().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
