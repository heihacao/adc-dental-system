const api = require('../../utils/request');
const fmt = require('../../utils/format');

Page({
  data: { loading: true, v: null },

  onLoad(options) {
    this.visitId = options.id;
  },

  onShow() {
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const v = await api.get('/api/portal/visits/' + this.visitId);
      v.money = fmt.money(v.total_amount);
      v.allergyNames = v.allergies.map(a => a.allergy_name).join('、');
      v.treatments = v.treatments.map(t => ({ ...t, price: fmt.money(t.unit_price), sub: fmt.money(t.subtotal) }));
      v.invoiceMoney = v.invoice ? fmt.money(v.invoice.total_price) : '';
      v.status = fmt.statusText(v);
      this.setData({ v, loading: false });
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    }
  },

  goBook() { wx.switchTab({ url: '/pages/book/book' }); }
});
