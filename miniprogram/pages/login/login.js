const api = require('../../utils/request');

Page({
  data: {
    phone: '',
    password: '',
    loading: false,
    configured: api.baseUrl() !== '',
    error: '',
    demos: [
      { label: '患者', account: '13810006165', desc: '魏思远' },
      { label: '门店主管', account: 'manager', desc: '许静' },
      { label: '前台', account: 'reception', desc: '王琳' },
      { label: '牙医', account: 'dentist', desc: '陈志远' }
    ]
  },

  onPhone(e) { this.setData({ phone: e.detail.value, error: '' }); },
  onPwd(e) { this.setData({ password: e.detail.value, error: '' }); },

  fillDemo(e) {
    const item = this.data.demos[Number(e.currentTarget.dataset.index)];
    this.setData({ phone: item.account, password: '123456', error: '' });
  },

  async doLogin() {
    if (this.data.loading) return;
    const phone = (this.data.phone || '').trim();
    const pwd = this.data.password;
    if (!phone) { this.setData({ error: '请输入手机号或工号' }); return; }
    if (!pwd) { this.setData({ error: '请输入密码' }); return; }

    this.setData({ loading: true, error: '' });
    try {
      const r = await api.post('/api/auth/login', { account: phone, password: pwd });
      wx.setStorageSync('adc_token', r.token);
      wx.setStorageSync('adc_user', r.user);
      getApp().globalData.user = r.user;
      wx.reLaunch({ url: '/pages/home/home' });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ loading: false });
    }
  }
});
