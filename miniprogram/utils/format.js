// =========================================================================
// 格式化工具
// =========================================================================
function money(n) {
  if (n == null || isNaN(Number(n))) return '—';
  return '¥' + Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

/* 大额缩写：¥1.2万 */
function compact(n) {
  const v = Number(n || 0);
  if (Math.abs(v) >= 100000000) return (v / 100000000).toFixed(2) + '亿';
  if (Math.abs(v) >= 10000) return (v / 10000).toFixed(1) + '万';
  return (Math.round(v * 100) / 100).toLocaleString('zh-CN');
}

/* 带符号的增减值 */
function signed(n) {
  const v = Number(n || 0);
  if (!v) return '0';
  return (v > 0 ? '+' : '−') + compact(Math.abs(v));
}

function md(s) {
  if (!s) return '—';
  return String(s).slice(5).replace('-', '/');
}

function weekDay(dateStr) {
  if (!dateStr) return '';
  const d = new Date(String(dateStr).replace(/-/g, '/') + ' 00:00:00');
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function statusText(visit) {
  if (visit.cancelled || visit.status === 'CANCELLED') return { text: '已取消', cls: 'grey' };
  if (visit.attended || visit.status === 'ATTENDED') return { text: '已到诊', cls: 'green' };
  if (visit.visit_date && visit.visit_date < todayStr()) return { text: '未到诊', cls: 'red' };
  return { text: '已预约', cls: 'blue' };
}

/* 未来 n 天日期数组 */
function nextDays(n) {
  const out = [];
  const p = (x) => String(x).padStart(2, '0');
  for (let i = 1; i <= n; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    out.push({
      date: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()),
      label: (d.getMonth() + 1) + '月' + d.getDate() + '日',
      week: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
    });
  }
  return out;
}

/* 以今天为中心的 n 天（含今天），用于门店排班切换 */
function aroundDays(n) {
  const out = [];
  const p = (x) => String(x).padStart(2, '0');
  const today = todayStr();
  for (let i = -Math.floor(n / 2); i <= Math.floor(n / 2); i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const date = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    out.push({
      date,
      label: (d.getMonth() + 1) + '/' + d.getDate(),
      week: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()],
      today: date === today
    });
  }
  return out;
}

const ROLE_TEXT = {
  patient: '患者',
  reception: '前台',
  dentist: '牙医',
  manager: '门店主管',
  admin: '总部管理员'
};

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

module.exports = {
  money, compact, signed, md, weekDay, todayStr, statusText,
  nextDays, aroundDays, ROLE_TEXT, greeting
};
