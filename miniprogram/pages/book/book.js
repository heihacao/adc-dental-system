const api = require('../../utils/request');
const fmt = require('../../utils/format');
const live = require('../../utils/live');

const STAFF_ROLES = ['reception', 'dentist', 'manager', 'admin'];

Page({
  data: {
    isStaff: false,
    /* --- 患者预约 --- */
    step: 1,
    clinics: [],
    dentists: [],
    days: [],
    dayIndex: 0,
    slots: [],
    note: '',
    clinic: null,
    dentist: null,
    date: '',
    slot: null,
    treatments: [],
    estimateText: '¥0',
    submitting: false,
    /* --- 门店接诊 --- */
    shiftDays: [],
    schedDate: '',
    sched: null,
    serverTime: '',
    /* 记治疗弹层 */
    sheetOpen: false,
    sheetVisitId: null,
    sheetPatient: '',
    sheetTreatments: [],
    sheetPick: 0,
    sheetUnits: 1,
    sheetSaving: false
  },

  onLoad() {
    this.setData({ days: fmt.nextDays(7), shiftDays: fmt.aroundDays(7) });
  },

  onShow() {
    const user = wx.getStorageSync('adc_user');
    if (!wx.getStorageSync('adc_token') || !user) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    const isStaff = STAFF_ROLES.indexOf(user.role) >= 0;
    this.setData({ isStaff });
    if (isStaff) {
      wx.setNavigationBarTitle({ title: '今日接诊' });
      this.loadSchedule(this.data.schedDate || fmt.todayStr());
      live.start(this, 15000, () => this.syncSchedule());
    } else {
      wx.setNavigationBarTitle({ title: '预约挂号' });
      this.loadClinics();
      if (!this.data.treatments.length) this.loadTreatments();
    }
  },

  onHide() { live.stop(this); },
  onUnload() { live.stop(this); },

  onPullDownRefresh() {
    const task = this.data.isStaff
      ? this.loadSchedule(this.data.schedDate || fmt.todayStr())
      : this.loadClinics();
    task.then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  /* ===================== 门店：接诊列表 ===================== */
  async syncSchedule() {
    const diff = await live.changed(this);
    if (diff) this.loadSchedule(this.data.schedDate || fmt.todayStr(), true);
  },

  async loadSchedule(date, silent) {
    this.__busy = true;
    if (!silent) this.setData({ sched: null });
    try {
      const s = await api.get('/api/portal/staff/schedule?date=' + date);
      s.items = s.items.map((it) => {
        const st = fmt.statusText(it);
        let action = '';
        if (it.status === 'BOOKED') action = 'attend';
        else if (it.status === 'ATTENDED' && !it.invoice_id) action = 'record';
        return {
          ...it,
          statusText: st.text,
          statusCls: st.cls,
          amountText: fmt.money(it.amount || it.total_price || 0),
          allergy: it.allergy_count > 0,
          action
        };
      });
      this.setData({ sched: s, schedDate: s.date, serverTime: s.server_time });
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    } finally {
      this.__busy = false;
    }
  },

  pickShift(e) {
    const date = e.currentTarget.dataset.date;
    if (date === this.data.schedDate) return;
    this.loadSchedule(date);
  },

  async attend(e) {
    const id = e.currentTarget.dataset.id;
    try {
      await api.patch('/api/visits/' + id, { action: 'attend' });
      wx.showToast({ title: '已登记到诊', icon: 'success' });
      this.loadSchedule(this.data.schedDate, true);
    } catch (err) {
      wx.showModal({ title: '操作失败', content: err.message, showCancel: false });
    }
  },

  async bill(e) {
    const id = e.currentTarget.dataset.id;
    const amount = e.currentTarget.dataset.amount;
    wx.showModal({
      title: '生成结算单',
      content: '按治疗明细生成结算单，金额 ' + amount + '，开单后不可直接修改。',
      confirmText: '确认开单',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const res2 = await api.post('/api/visits/' + id + '/invoice', {});
          const inv = res2.invoice || res2;
          wx.showModal({
            title: res2.reissued ? '已重新开单' : '开单成功',
            content: '结算单 #' + inv.invoice_id + ' · ' + fmt.money(inv.total_price),
            showCancel: false
          });
          this.loadSchedule(this.data.schedDate, true);
        } catch (err) {
          wx.showModal({ title: '开单失败', content: err.message, showCancel: false });
        }
      }
    });
  },

  callPatient(e) {
    wx.makePhoneCall({ phoneNumber: String(e.currentTarget.dataset.phone || ''), fail() {} });
  },

  /* ---------------- 记治疗弹层（录入治疗明细） ---------------- */
  async openTreat(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || '';
    let list = this.data.sheetTreatments;
    if (!list.length) {
      try {
        const r = await api.get('/api/treatments');
        list = r.items.map((t) => ({
          ...t,
          priceText: fmt.money(t.standard_unit_price),
          on: false
        }));
        this.setData({ sheetTreatments: list });
      } catch (err) {
        wx.showToast({ title: err.message, icon: 'none' });
        return;
      }
    }
    this.setData({
      sheetOpen: true,
      sheetVisitId: id,
      sheetPatient: name,
      sheetPick: 0,
      sheetUnits: 1
    });
  },

  closeSheet() { this.setData({ sheetOpen: false }); },

  pickTreat(e) { this.setData({ sheetPick: Number(e.currentTarget.dataset.index) }); },

  stepUnits(e) {
    const delta = Number(e.currentTarget.dataset.delta);
    const units = Math.max(1, Math.min(20, this.data.sheetUnits + delta));
    this.setData({ sheetUnits: units });
  },

  async saveTreat() {
    const { sheetVisitId, sheetTreatments, sheetPick, sheetUnits, sheetSaving } = this.data;
    if (sheetSaving) return;
    const t = sheetTreatments[sheetPick];
    if (!t) { wx.showToast({ title: '请选择治疗项目', icon: 'none' }); return; }
    this.setData({ sheetSaving: true });
    try {
      await api.post('/api/visits/' + sheetVisitId + '/treatments', {
        treatment_id: t.treatment_id,
        units: sheetUnits
      });
      wx.showToast({ title: '已记录', icon: 'success' });
      this.setData({ sheetOpen: false });
      this.loadSchedule(this.data.schedDate, true);
    } catch (err) {
      wx.showModal({ title: '记录失败', content: err.message, showCancel: false });
    } finally {
      this.setData({ sheetSaving: false });
    }
  },

  /* ===================== 患者：预约 ===================== */
  async loadClinics() {
    try {
      const r = await api.get('/api/portal/clinics');
      this.setData({ clinics: r.items });
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    }
  },

  async loadTreatments() {
    try {
      const r = await api.get('/api/portal/treatments');
      this.setData({
        treatments: r.items.map((t) => ({
          ...t,
          priceText: fmt.money(t.standard_unit_price),
          on: false
        }))
      });
    } catch (e) { /* 项目加载失败不阻断预约 */ }
  },

  pickClinic(e) {
    const clinic = this.data.clinics[e.currentTarget.dataset.index];
    this.setData({ clinic, step: 2 });
    this.loadDentists(clinic.clinic_id);
  },

  async loadDentists(clinicId) {
    try {
      const r = await api.get('/api/portal/dentists?clinic_id=' + (clinicId || ''));
      this.setData({ dentists: r.items.map((d) => ({ ...d, initial: String(d.name || '医').slice(0, 1) })) });
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    }
  },

  pickDentist(e) {
    const dentist = this.data.dentists[e.currentTarget.dataset.index];
    this.setData({ dentist, step: 3 });
    this.loadSlots();
  },

  pickDay(e) {
    this.setData({ dayIndex: Number(e.currentTarget.dataset.index), slot: null });
    this.loadSlots();
  },

  async loadSlots() {
    const { dentist, days, dayIndex } = this.data;
    if (!dentist) return;
    const date = days[dayIndex].date;
    try {
      const r = await api.get('/api/portal/slots?dentist_id=' + dentist.dentist_id + '&date=' + date);
      this.setData({ slots: r.slots, date });
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    }
  },

  pickSlot(e) {
    const slot = this.data.slots[e.currentTarget.dataset.index];
    if (!slot.available) return;
    this.setData({ slot });
  },

  toggleTreat(e) {
    const id = Number(e.currentTarget.dataset.id);
    let sum = 0;
    const treatments = this.data.treatments.map((t) => {
      const on = t.treatment_id === id ? !t.on : t.on;
      if (on) sum += Number(t.standard_unit_price);
      return { ...t, on };
    });
    this.setData({ treatments, estimateText: fmt.money(sum) });
  },

  onNote(e) { this.setData({ note: e.detail.value }); },

  back() { this.setData({ step: Math.max(1, this.data.step - 1) }); },

  async submit() {
    const { clinic, dentist, date, slot, note, submitting, treatments } = this.data;
    if (!clinic || !dentist || !date || !slot) {
      wx.showToast({ title: '请完成诊所、牙医与时段选择', icon: 'none' });
      return;
    }
    if (submitting) return;

    /* 意向项目拼进备注，前台接诊时可直接看到预估费用 */
    const names = treatments.filter((t) => t.on).map((t) => t.treatment_name);
    const parts = [];
    if (names.length) parts.push('意向项目：' + names.join('、') + '（预估 ' + this.data.estimateText + '）');
    if (note) parts.push(note);

    this.setData({ submitting: true });
    try {
      await api.post('/api/visits', {
        clinic_id: clinic.clinic_id,
        dentist_id: dentist.dentist_id,
        visit_date: date,
        visit_time: slot.time,
        special_note: parts.join('；') || null
      });
      wx.showModal({
        title: '预约成功',
        content: clinic.clinic_name + '\n' + date + ' ' + slot.time + '\n接诊牙医：' + dentist.name,
        showCancel: false,
        confirmText: '查看记录',
        success: () => {
          this.setData({
            step: 1, clinic: null, dentist: null, slot: null, note: '',
            estimateText: '¥0',
            treatments: treatments.map((t) => ({ ...t, on: false }))
          });
          wx.navigateTo({ url: '/pages/visits/visits' });
        }
      });
    } catch (e) {
      wx.showModal({ title: '预约失败', content: e.message, showCancel: false });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
