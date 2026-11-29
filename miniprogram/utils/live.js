// =========================================================================
// 实时数据：轻量版本轮询 + 定时器管理
// -------------------------------------------------------------------------
// 做法：客户端每 N 秒请求 /api/portal/version（只返回几个计数，几十字节），
//       计数发生变化才真正拉取业务数据，既保证「数据持续更新」，又避免
//       反复拉整页数据造成的流量与卡顿。
// =========================================================================
const api = require('./request');

/* 启动轮询：页面 onShow 调用，onHide / onUnload 调用 stop */
function start(page, ms, task) {
  stop(page);
  page.__poll = setInterval(() => {
    if (page.__busy) return;      // 上一次还没结束，跳过本轮
    task();
  }, ms);
}

function stop(page) {
  if (page.__poll) {
    clearInterval(page.__poll);
    page.__poll = null;
  }
}

/* 数据是否变化；同时把服务器时间写回页面，用于「更新于 hh:mm:ss」 */
async function changed(page) {
  try {
    const v = await api.get('/api/portal/version');
    page.setData({ serverTime: v.server_time });
    const key = v.visit_count + '|' + v.invoice_count + '|' + v.detail_count;
    const diff = page.__vkey !== undefined && page.__vkey !== key;
    page.__vkey = key;
    return diff;
  } catch (e) {
    return false;
  }
}

module.exports = { start, stop, changed };
