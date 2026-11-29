/**
 * mini-bars 竖向迷你柱状图（纯 CSS，点击柱子查看数值）
 * values / labels 一一对应；highlightLast 高亮最后一根
 */
Component({
  properties: {
    values: { type: Array, value: [] },
    labels: { type: Array, value: [] },
    unit: { type: String, value: '¥' },
    highlightLast: { type: Boolean, value: true },
    height: { type: Number, value: 132 }   // rpx
  },

  data: { items: [], sel: -1 },

  observers: {
    'values, labels': function (values, labels) {
      const vals = (values || []).map((v) => Number(v) || 0);
      const max = Math.max.apply(null, vals.concat([1]));
      const last = vals.length - 1;
      const items = vals.map((v, i) => ({
        label: (labels || [])[i] || '',
        value: v,
        h: v <= 0 ? 2 : Math.max(6, Math.round((v / max) * 100)),
        text: this.fmt(v)
      }));
      this.setData({ items, sel: this.data.highlightLast ? last : -1 });
    }
  },

  methods: {
    pick(e) {
      const i = Number(e.currentTarget.dataset.index);
      this.setData({ sel: this.data.sel === i ? -1 : i });
    },
    fmt(v) {
      if (v >= 10000) return (v / 10000).toFixed(1) + '万';
      if (v >= 1000) return String(Math.round(v));
      return String(Math.round(v * 100) / 100);
    }
  }
});
