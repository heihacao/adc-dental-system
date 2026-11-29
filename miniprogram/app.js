// =========================================================================
// ADC 牙科连锁 · 微信小程序（患者端）
// =========================================================================
const config = require('./config');

App({
  globalData: {
    user: null,        // 登录后保存 { name, role, patient }
    baseUrl: config.BASE_URL,
    apiDomain: config.API_DOMAIN
  },

  onLaunch() {
    const token = wx.getStorageSync('adc_token');
    if (token) {
      this.globalData.user = wx.getStorageSync('adc_user') || null;
    }
  }
});
