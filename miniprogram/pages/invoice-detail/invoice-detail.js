const api = require('../../utils/request');
const fmt = require('../../utils/format');

Page({
  data: { loading: true, inv: null },

  onLoad(options) {
    this.invoiceId = options.id;
  },

  onShow() {
    this.load();
  },

  async load() {
    try {
      const inv = await api.get('/api/portal/invoices/' + this.invoiceId);
      inv.money = fmt.money(inv.total_price);
      inv.lines = inv.lines.map(l => ({
        ...l,
        price: fmt.money(l.unit_price),
        sub: fmt.money(l.subtotal)
      }));
      this.setData({ inv, loading: false });
    } catch (e) {
      this.setData({ loading: false, error: e.message });
    }
  }
});
