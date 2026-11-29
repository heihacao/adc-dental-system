const api = require('../../utils/request');
const fmt = require('../../utils/format');

Page({
  data: {
    loading: true,
    error: '',
    all: [],
    items: [],
    tab: 'ALL',
    totalText: '¥0',
    issuedCount: 0,
    voidCount: 0
  },

  onShow() {
    if (!wx.getStorageSync('adc_token')) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  async load() {
    try {
      const r = await api.get('/api/portal/invoices');
      const all = r.items.map((i) => ({
        ...i,
        money: fmt.money(i.total_price),
        summary: (i.clinic_name || '') + ' · ' + (i.dentist_name || ''),
        statusText: i.status === 'ISSUED' ? '已开单' : '已作废',
        statusCls: i.status === 'ISSUED' ? 'green' : 'grey'
      }));
      const issued = all.filter((i) => i.status === 'ISSUED');
      const total = issued.reduce((s, i) => s + Number(i.total_price), 0);
      this.setData({
        all,
        items: all,
        loading: false,
        error: '',
        totalText: fmt.money(total),
        issuedCount: issued.length,
        voidCount: all.length - issued.length
      });
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.key;
    const items = tab === 'ALL' ? this.data.all : this.data.all.filter((i) => i.status === tab);
    this.setData({ tab, items });
  },

  open(e) {
    wx.navigateTo({ url: '/pages/invoice-detail/invoice-detail?id=' + e.currentTarget.dataset.id });
  }
});
