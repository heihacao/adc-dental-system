/* 小程序接口冒烟测试：patient / manager 两条主线 */
'use strict';
const BASE = process.env.BASE || 'http://127.0.0.1:3701';

async function login(account, password) {
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account, password })
  });
  const j = await r.json();
  if (!j.token) throw new Error('登录失败：' + JSON.stringify(j));
  return j;
}

function client(token) {
  return (path) => fetch(BASE + path, { headers: { Authorization: 'Bearer ' + token } })
    .then(async (r) => {
      const j = await r.json();
      if (r.status >= 400) throw new Error(path + ' -> ' + r.status + ' ' + JSON.stringify(j));
      return j;
    });
}

(async () => {
  /* ---------- 患者 ---------- */
  const p = await login('13810000000', '123456');
  console.log('患者登录：', p.user.name, p.user.role);
  const pg = client(p.token);

  const home = await pg('/api/portal/home');
  console.log('home.stats =', JSON.stringify(home.stats));
  console.log('支出 6 个月 =', home.spend.months.map((m) => m.label + ':' + m.amount).join('  '));
  console.log('构成 =', home.composition.map((c) => c.name + ' ' + c.ratio + '%').join(' | '));
  console.log('复诊 =', JSON.stringify(home.recall));
  console.log('下次就诊 =', home.next ? home.next.visit_date + ' ' + home.next.countdown : '无');
  console.log('最近就诊 =', home.recent.length, '条');

  const ledger = await pg('/api/portal/ledger');
  console.log('流水汇总 =', JSON.stringify(ledger.summary));
  console.log('流水分组 =', ledger.groups.length, '个月');
  if (ledger.groups[0]) console.log('  首组 =', ledger.groups[0].label, ledger.groups[0].amount, ledger.groups[0].items[0]);

  const tr = await pg('/api/portal/treatments');
  console.log('诊疗项目 =', tr.items.length, '项');

  const p2 = await login('13810006165', '123456');
  const h2 = await client(p2.token)('/api/portal/home');
  console.log('魏思远 下次就诊 =', h2.next ? (h2.next.visit_date + ' ' + h2.next.week + ' ' + h2.next.countdown) : '无');
  console.log('魏思远 复诊 =', JSON.stringify(h2.recall));
  console.log('魏思远 待就诊 =', h2.stats.upcoming, '历史 =', h2.stats.visits);

  const ver = await pg('/api/portal/version');
  console.log('version =', JSON.stringify(ver));

  /* ---------- 门店主管 ---------- */
  const m = await login('manager', '123456');
  console.log('\n主管登录：', m.user.name, m.user.role, 'clinic', m.user.clinic_id);
  const mg = client(m.token);

  const dash = await mg('/api/portal/staff/dashboard?days=14');
  console.log('看板范围 =', dash.scope, '| KPI =', JSON.stringify(dash.kpi));
  console.log('趋势 =', dash.trend.labels.join(','), '\n       ', dash.trend.values.join(','));
  console.log('收入结构 =', dash.mix.map((x) => x.name + ' ' + x.ratio + '%').join(' | '));
  console.log('牙医排行 =', dash.rank.map((x) => x.name + ' ' + x.amount).join(' | '));
  console.log('最近开单 =', dash.latest.length);

  const sch = await mg('/api/portal/staff/schedule');
  console.log('今日接诊 =', sch.date, sch.weekday, '共', sch.stats.total, '预约', JSON.stringify(sch.stats));

  const l2 = await mg('/api/portal/staff/ledger?days=7');
  console.log('收入流水 7 天 =', JSON.stringify(l2.summary));
  console.log('  分组 =', l2.groups.length, '天；首日', l2.groups[0] && (l2.groups[0].label + ' ' + l2.groups[0].amount + ' ' + l2.groups[0].items[0].patient_name));
  console.log('  日柱 =', l2.daily.map((d) => d.label + ':' + d.amount).join(' '));

  const l30 = await mg('/api/portal/staff/ledger?days=30&status=VOID');
  console.log('作废筛选 =', l30.summary.void_count, '笔');

  const prof = await mg('/api/portal/staff/profile');
  console.log('员工信息 =', prof.user.display_name, prof.user.role_text, prof.user.scope);

  /* ---------- 权限隔离 ---------- */
  try {
    await pg('/api/portal/staff/dashboard');
    console.log('!! 患者访问门店接口未被拦截');
  } catch (e) {
    console.log('患者访问门店接口被拦截 ✓');
  }
  try {
    await mg('/api/portal/home');
    console.log('!! 员工访问患者接口未被拦截');
  } catch (e) {
    console.log('员工访问患者接口被拦截 ✓');
  }

  console.log('\n全部接口检查完成');
})().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
