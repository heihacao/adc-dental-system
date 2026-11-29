const api = require('../../utils/request');
const fmt = require('../../utils/format');
const live = require('../../utils/live');

const STAFF_ROLES = ['reception', 'dentist', 'manager', 'admin'];

Page({
  data: {
    isStaff: false,
    loading: true,
    error: '',
    serverTime: '',
    /* 患者 */
    p: null,
    /* 门店 */
    days: 7,
    status: 'ALL',
    keyword: '',
    d: null
  },

  onShow() {
    const user = wx.getStorageSync('adc_user');
    if (!wx.getStorageSync('adc_token') || !user) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    const isStaff = STAFF_ROLES.indexOf(user.role) >= 0;
    this.setData({ isStaff });
    wx.setNavigationBarTitle({ title: isStaff ? '收入流水' : '消费流水' });
    this.load(true);
    live.start(this, 15000, () => this.sync());
  },

  onHide() { live.stop(this); },
  onUnload() { live.stop(this); },

  onPullDownRefresh() {
    this.load(false).then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  async sync() {
    const diff = await live.changed(this);
    if (diff) this.load(false);
  },

  async load(showLoading) {
    if (showLoading) this.setData({ loading: !this.data.p && !this.data.d, error: '' });
    this.__busy = true;
    try {
      if (this.data.isStaff) await this.loadStaff();
      else await this.loadPatient();
      this.setData({ loading: false, error: '' });
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    } finally {
      this.__busy = false;
    }
  },

  /* ---------------- 患者消费流水 ---------------- */
  async loadPatient() {
    const r = await api.get('/api/portal/ledger');
    const d = r;
    d.summary.totalText = fmt.money(d.summary.total);
    d.summary.monthText = fmt.money(d.summary.month);
    d.summary.avgText = fmt.money(d.summary.avg);
    d.groups = d.groups.map((g) => ({
      ...g,
      amountText: fmt.money(g.amount),
      items: g.items.map((it) => ({
        ...it,
        money: fmt.money(it.total_price),
        statusText: it.status === 'ISSUED' ? '已结算' : '已作废',
        statusCls: it.status === 'ISSUED' ? 'green' : 'grey'
      }))
    }));
    this.setData({ p: d, serverTime: d.server_time });
  },

  /* ---------------- 门店收入流水 ---------------- */
  async loadStaff() {
    const { days, status, keyword } = this.data;
    const qs = '?days=' + days + '&status=' + status +
      (keyword ? '&keyword=' + encodeURIComponent(keyword) : '');
    const r = await api.get('/api/portal/staff/ledger' + qs);
    const d = r;
    d.summary.totalText = fmt.money(d.summary.total);
    d.summary.avgText = fmt.money(d.summary.avg);
    d.summary.voidText = fmt.money(d.summary.void_amount);
    d.dailyValues = d.daily.map((x) => x.amount);
    d.dailyLabels = d.daily.map((x) => x.label);
    d.peakText = fmt.money(Math.max.apply(null, d.dailyValues.concat([0])));
    d.groups = d.groups.map((g) => ({
      ...g,
      amountText: fmt.money(g.amount),
      items: g.items.map((it) => ({
        ...it,
        money: fmt.money(it.total_price),
        statusText: it.status === 'ISSUED' ? '已收款' : '已作废',
        statusCls: it.status === 'ISSUED' ? 'green' : 'grey'
      }))
    }));
    this.setData({ d, serverTime: d.server_time });
  },

  switchDays(e) {
    const days = Number(e.currentTarget.dataset.days);
    if (days === this.data.days) return;
    this.setData({ days });
    this.load(true);
  },

  switchStatus(e) {
    const status = e.currentTarget.dataset.status;
    if (status === this.data.status) return;
    this.setData({ status });
    this.load(true);
  },

  onSearch(e) {
    const kw = e.detail.value;
    this.setData({ keyword: kw });
    clearTimeout(this.__st);
    this.__st = setTimeout(() => this.load(true), 400);
  },

  openInvoice(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    if (this.data.isStaff) {
      wx.showModal({
        title: '结算单 #' + id,
        content: '员工端查看纸质单据请在桌面端「结算单」模块打印；此处仅展示收款流水。',
        showCancel: false
      });
      return;
    }
    wx.navigateTo({ url: '/pages/invoice-detail/invoice-detail?id=' + id });
  },

  goInvoices() {
    wx.navigateTo({ url: '/pages/invoices/invoices' });
  }
});
