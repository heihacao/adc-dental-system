// =========================================================================
// 部署配置 —— 生产域名 huanghuacaihub.cn（服务器实例 b0922dce065445a1b53eeefbefe16337）
//
// 按 envVersion 智能切换：
//   - release（正式版）        → https://huanghuacaihub.cn（域名备案已通过）
//   - develop / trial（开发版、体验版）→ 云服务器调试口 http://47.92.72.69:3700
//   - 开发者工具内             → http://127.0.0.1:3700
//
// 云服务器 3700 已放行，体验版真机无需与电脑同 WiFi。
// 正式版上线前在开发设置「服务器域名 → request 合法域名」登记 huanghuacaihub.cn。
// =========================================================================

const PROD_BASE = 'https://huanghuacaihub.cn';
// 调试后端：优先走云服务器公网调试口（安全组放行 3700 后可用，手机不受局域网限制）；
// 若临时用电脑局域网联调，改为 http://100.65.133.114:3700 并放行 Windows 防火墙 3700
const LAN_DEBUG_BASE = 'http://47.92.72.69:3700';

function resolveBaseUrl() {
  try {
    const sys = wx.getSystemInfoSync();
    if (sys.platform === 'devtools') return 'http://127.0.0.1:3700';
  } catch (e) { /* 忽略 */ }
  try {
    const env = wx.getAccountInfoSync().miniProgram.envVersion;
    if (env === 'release') return PROD_BASE;
    return LAN_DEBUG_BASE; // develop / trial
  } catch (e) {
    return PROD_BASE;
  }
}

module.exports = {
  BASE_URL: resolveBaseUrl(),
  API_DOMAIN: 'huanghuacaihub.cn'
};
