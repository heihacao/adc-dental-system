const api = require('../../utils/request');
const fmt = require('../../utils/format');
const live = require('../../utils/live');

const STAFF_ROLES = ['reception', 'dentist', 'manager', 'admin'];

Page({
  data: {
    ready: false,
    isStaff: false,
    role: 'patient',
    roleText: '',
    loading: true,
    error: '',
    serverTime: '',
    greeting: '',
    p: null,          // 患者首页数据
    d: null           // 门店经营看板
  },

  onShow() {
    const user = wx.getStorageSync('adc_user');
    if (!wx.getStorageSync('adc_token') || !user) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    const isStaff = STAFF_ROLES.indexOf(user.role) >= 0;
    this.setData({
      isStaff,
      role: user.role,
      roleText: fmt.ROLE_TEXT[user.role] || user.role,
      greeting: fmt.greeting()
    });
    this.load(true);
    /* 门店看板 12 秒、患者首页 20 秒轮询一次版本号，有变化才刷新 */
    live.start(this, isStaff ? 12000 : 20000, () => this.sync());
  },

  onHide() { live.stop(this); },
  onUnload() { live.stop(this); },

  onPullDownRefresh() {
    this.load(false).then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  async sync() {
    const diff = await live.changed(this);
    if (diff) await this.load(false);
  },

  async load(showLoading) {
    if (showLoading) this.setData({ loading: !this.data.ready, error: '' });
    this.__busy = true;
    try {
      if (this.data.isStaff) await this.loadStaff();
      else await this.loadPatient();
      this.setData({ ready: true, loading: false, error: '' });
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    } finally {
      this.__busy = false;
    }
  },

  /* ---------------- 患者首页 ---------------- */
  async loadPatient() {
    const h = await api.get('/api/portal/home');

    h.initial = (h.patient.name || '患').slice(0, 1);
    h.allergyNames = h.allergies.map((a) => a.allergy_name).join('、');

    h.spend.values = h.spend.months.map((m) => m.amount);
    h.spend.labels = h.spend.months.map((m) => m.label);
    h.spend.totalText = fmt.money(h.spend.total);
    h.spend.peak = h.spend.months.reduce((a, b) => (b.amount > (a ? a.amount : -1) ? b : a), null);

    h.composition = h.composition.map((c) => ({
      name: c.name,
      amountText: fmt.money(c.amount),
      percent: Math.max(3, c.ratio),
      ratio: c.ratio,
      sub: '占比 ' + c.ratio + '%'
    }));

    if (h.next) {
      if (h.next.in_days === 0) h.next.countdown = '就在今天';
      else if (h.next.in_days === 1) h.next.countdown = '明天';
      else h.next.countdown = '还有 ' + h.next.in_days + ' 天';
    }

    if (h.recall) {
      h.recall.stateText = h.recall.due
        ? '距上次' + h.recall.tip + '已 ' + h.recall.days + ' 天'
        : '下次' + h.recall.tip + '还有 ' + h.recall.remain + ' 天';
    }

    h.recent = h.recent.map((r) => {
      let status = '未开单';
      let cls = 'grey';
      if (r.invoice_status === 'VOID') { status = '已作废'; cls = 'grey'; }
      else if (r.total_price != null) { status = '已结算'; cls = 'green'; }
      return { ...r, money: fmt.money(r.total_price), status, statusCls: cls };
    });

    h.stats.spentText = fmt.compact(h.stats.spent);

    this.setData({ p: h, serverTime: h.server_time });
  },

  /* ---------------- 门店经营看板 ---------------- */
  async loadStaff() {
    const d = await api.get('/api/portal/staff/dashboard?days=14');
    const k = d.kpi;

    k.todayText = fmt.money(k.today_revenue);
    k.todayDeltaText = fmt.signed(k.today_delta);
    k.todayDeltaCls = k.today_delta >= 0 ? 'up' : 'down';
    k.monthText = fmt.compact(k.month_revenue);
    k.monthDeltaText = fmt.signed(k.month_delta);
    k.monthDeltaCls = k.month_delta >= 0 ? 'up' : 'down';
    k.avgText = fmt.money(k.avg_ticket);
    k.attenText = k.attendance_rate + '%';
    k.todaySub = '较昨日 ' + k.todayDeltaText;

    d.trend.totalText = fmt.money(d.trend.total);
    d.trend.avgText = fmt.money(d.trend.avg);
    d.trend.peakText = fmt.money(Math.max.apply(null, d.trend.values.concat([0])));

    d.mix = d.mix.map((m) => ({
      name: m.name,
      amountText: fmt.money(m.amount),
      percent: Math.max(3, m.ratio),
      ratio: m.ratio,
      sub: m.units + ' 件'
    }));

    d.rank = d.rank.map((r) => ({
      name: r.name,
      amountText: fmt.money(r.amount),
      percent: Math.max(4, r.percent),
      sub: r.visits + ' 人次',
      top: r.top
    }));

    d.latest = d.latest.map((r) => ({ ...r, money: fmt.money(r.total_price) }));

    this.setData({ d, serverTime: d.server_time });
  },

  /* ---------------- 交互 ---------------- */
  goBook() { wx.switchTab({ url: '/pages/book/book' }); },
  goLedger() { wx.switchTab({ url: '/pages/ledger/ledger' }); },
  goVisits() { wx.navigateTo({ url: '/pages/visits/visits' }); },
  goInvoices() { wx.navigateTo({ url: '/pages/invoices/invoices' }); },

  openVisit(e) {
    wx.navigateTo({ url: '/pages/visit-detail/visit-detail?id=' + e.currentTarget.dataset.id });
  },

  callClinic() {
    const phone = (this.data.p && this.data.p.next && this.data.p.next.clinic_phone) || '400-800-0000';
    wx.makePhoneCall({ phoneNumber: phone, fail() {} });
  },

  refreshNow() {
    wx.showToast({ title: '已刷新', icon: 'none', duration: 600 });
    this.load(false);
  },

  goSchedule() { wx.switchTab({ url: '/pages/book/book' }); }
});
