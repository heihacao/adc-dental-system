const api = require('../../utils/request');
const fmt = require('../../utils/format');

const STAFF_ROLES = ['reception', 'dentist', 'manager', 'admin'];

Page({
  data: {
    isStaff: false,
    loading: true,
    error: '',
    /* 患者 */
    patient: null,
    allergies: [],
    allergyNames: '',
    initial: '',
    /* 员工 */
    staff: null,
    roleText: ''
  },

  onShow() {
    const user = wx.getStorageSync('adc_user');
    if (!wx.getStorageSync('adc_token') || !user) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    const isStaff = STAFF_ROLES.indexOf(user.role) >= 0;
    this.setData({ isStaff, roleText: fmt.ROLE_TEXT[user.role] || user.role });
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  async load() {
    try {
      if (this.data.isStaff) {
        const s = await api.get('/api/portal/staff/profile');
        s.initial = String(s.user.display_name || '员').slice(0, 1);
        s.qualText = s.qualifications.length ? s.qualifications.join('、') : '暂未登记';
        this.setData({ staff: s, loading: false, error: '' });
      } else {
        const r = await api.get('/api/portal/profile');
        this.setData({
          patient: r.patient,
          initial: String(r.patient.name || '患').slice(0, 1),
          allergyNames: r.allergies.map((a) => a.allergy_name).join('、'),
          allergies: r.allergies,
          loading: false,
          error: ''
        });
      }
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    }
  },

  goVisits() { wx.navigateTo({ url: '/pages/visits/visits' }); },
  goInvoices() { wx.navigateTo({ url: '/pages/invoices/invoices' }); },
  goLedger() { wx.switchTab({ url: '/pages/ledger/ledger' }); },
  goSchedule() { wx.switchTab({ url: '/pages/book/book' }); },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '确定退出当前账号？',
      success: (res) => {
        if (!res.confirm) return;
        wx.removeStorageSync('adc_token');
        wx.removeStorageSync('adc_user');
        getApp().globalData.user = null;
        wx.reLaunch({ url: '/pages/login/login' });
      }
    });
  }
});
