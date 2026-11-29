/* 角色数据范围检查（临时脚本） */
'use strict';
const B = process.env.BASE || 'http://127.0.0.1:3701';

async function login(a) {
  const r = await fetch(B + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: a, password: '123456' })
  });
  return r.json();
}

(async () => {
  const accounts = ['dentist', 'reception', 'admin', 'manager'];
  for (const acc of accounts) {
    const j = await login(acc);
    const g = (p) => fetch(B + p, { headers: { Authorization: 'Bearer ' + j.token } }).then((r) => r.json());
    const d = await g('/api/portal/staff/dashboard?days=7');
    const s = await g('/api/portal/staff/schedule');
    const l = await g('/api/portal/staff/ledger?days=30');
    console.log(
      acc.padEnd(10),
      '| 范围', (d.scope || '').padEnd(8),
      '| 今日', d.kpi.today_revenue,
      '| 本月', d.kpi.month_revenue,
      '| 今日接诊', s.stats.total,
      '| 30天流水', l.summary.total, '/', l.summary.count, '笔'
    );
  }
})().catch((e) => console.error('ERR', e.message));
