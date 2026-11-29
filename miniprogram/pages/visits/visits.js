const api = require('../../utils/request');
const fmt = require('../../utils/format');

Page({
  data: {
    loading: true,
    error: '',
    all: [],
    items: [],
    tab: 'ALL',
    tabs: [
      { key: 'ALL', label: '全部' },
      { key: 'BOOKED', label: '待就诊' },
      { key: 'ATTENDED', label: '已到诊' },
      { key: 'CANCELLED', label: '已取消' }
    ]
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
      const r = await api.get('/api/portal/visits');
      const all = r.items.map((v) => {
        const st = fmt.statusText(v);
        const key = v.status === 'CANCELLED' ? 'CANCELLED'
          : v.status === 'ATTENDED' ? 'ATTENDED'
            : v.status === 'NO_SHOW' ? 'NO_SHOW' : 'BOOKED';
        return {
          ...v,
          money: fmt.money(v.amount),
          statusText: st.text,
          statusCls: st.cls,
          key,
          cancellable: key === 'BOOKED',
          week: fmt.weekDay(v.visit_date)
        };
      });
      this.setData({ all, loading: false, error: '' });
      this.applyTab(this.data.tab, all);
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.key;
    this.setData({ tab });
    this.applyTab(tab, this.data.all);
  },

  applyTab(tab, all) {
    const items = tab === 'ALL' ? all : all.filter((v) => v.key === tab);
    this.setData({ items });
  },

  open(e) {
    wx.navigateTo({ url: '/pages/visit-detail/visit-detail?id=' + e.currentTarget.dataset.id });
  },

  goBook() { wx.switchTab({ url: '/pages/book/book' }); },

  cancel(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.all.find((v) => String(v.visit_id) === String(id));
    wx.showModal({
      title: '取消预约',
      content: '确认取消 ' + item.visit_date + ' ' + item.visit_time + ' 在' +
        item.clinic_name + '的预约？取消会计入就诊记录。',
      confirmColor: '#EF5F7F',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.patch('/api/visits/' + id, { action: 'cancel', cancel_reason: '患者小程序自助取消' });
          wx.showToast({ title: '已取消', icon: 'success' });
          this.load();
        } catch (err) {
          wx.showModal({ title: '取消失败', content: err.message, showCancel: false });
        }
      }
    });
  }
});
