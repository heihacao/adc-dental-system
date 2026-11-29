// =========================================================================
// 网络请求封装：统一 BASE_URL、令牌、401 回登录、错误提示
// =========================================================================
const config = require('../config');

function ensureConfigured() {
  if (!config.BASE_URL) {
    wx.showModal({
      title: '尚未配置服务器',
      content: '请在 miniprogram/config.js 中填写 BASE_URL（后端 API 地址），' +
        '本地调试可在开发者工具「详情 → 本地设置」勾选“不校验合法域名”。',
      showCancel: false
    });
    return false;
  }
  return true;
}

function request(path, method, data) {
  return new Promise(function (resolve, reject) {
    if (!ensureConfigured()) {
      reject(new Error('BASE_URL 未配置'));
      return;
    }
    wx.request({
      url: config.BASE_URL + path,
      method: method || 'GET',
      data: data || undefined,
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (wx.getStorageSync('adc_token') || '')
      },
      success(res) {
        if (res.statusCode === 401) {
          wx.removeStorageSync('adc_token');
          wx.removeStorageSync('adc_user');
          wx.reLaunch({ url: '/pages/login/login' });
          reject(new Error('登录已失效，请重新登录'));
          return;
        }
        if (res.statusCode >= 400) {
          reject(new Error((res.data && res.data.message) || ('请求失败（' + res.statusCode + '）')));
          return;
        }
        resolve(res.data);
      },
      fail() {
        reject(new Error('网络请求失败，请确认服务器已启动且 BASE_URL 配置正确'));
      }
    });
  });
}

module.exports = {
  get(path) { return request(path, 'GET'); },
  post(path, data) { return request(path, 'POST', data); },
  put(path, data) { return request(path, 'PUT', data); },
  patch(path, data) { return request(path, 'PATCH', data); },
  configured: ensureConfigured,
  baseUrl: function () { return config.BASE_URL; }
};
