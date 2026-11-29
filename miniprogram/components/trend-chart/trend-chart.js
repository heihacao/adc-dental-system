/**
 * trend-chart 趋势图（canvas 2d 折线 + 渐变面积）
 * 用法：<trend-chart values="{{trend.values}}" labels="{{trend.labels}}" height="{{190}}" />
 * 支持点击/滑动查看某一天的数值，不依赖任何第三方图表库。
 */
Component({
  properties: {
    values: { type: Array, value: [] },
    labels: { type: Array, value: [] },
    height: { type: Number, value: 190 },
    color: { type: String, value: '#6C4BE8' },
    color2: { type: String, value: '#9B7BF7' },
    unit: { type: String, value: '¥' }
  },

  data: { sel: -1 },

  lifetimes: {
    ready() {
      this.init();
    }
  },

  observers: {
    'values, labels': function () {
      if (this._ctx) this.draw();
    }
  },

  methods: {
    init() {
      const q = this.createSelectorQuery();
      q.select('#tc').fields({ node: true, size: true }).exec((res) => {
        const r = res && res[0];
        if (!r || !r.node) return;
        const canvas = r.node;
        let dpr = 2;
        try {
          dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
        } catch (e) { /* 兜底 2 倍 */ }
        canvas.width = Math.floor(r.width * dpr);
        canvas.height = Math.floor(r.height * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        this._ctx = ctx;
        this._w = r.width;
        this._h = r.height;
        this.draw();
      });
    },

    onTouch(e) {
      const vals = this.data.values || [];
      const n = vals.length;
      if (!n || !this._ctx) return;
      const x = (e.touches && e.touches[0] ? e.touches[0].x : 0);
      const padL = 8;
      const padR = 8;
      const step = n > 1 ? (this._w - padL - padR) / (n - 1) : 0;
      let idx = step ? Math.round((x - padL) / step) : 0;
      idx = Math.max(0, Math.min(n - 1, idx));
      this.setData({ sel: idx });
      this.draw();
    },

    onLeave() {
      this.setData({ sel: -1 });
      this.draw();
    },

    draw() {
      const ctx = this._ctx;
      if (!ctx) return;
      const w = this._w;
      const h = this._h;
      const vals = (this.data.values || []).map((v) => Number(v) || 0);
      const labels = this.data.labels || [];
      const n = vals.length;
      ctx.clearRect(0, 0, w, h);
      if (!n) return;

      const padL = 8;
      const padR = 8;
      const padT = 26;
      const padB = 22;
      const maxRaw = Math.max.apply(null, vals.concat([1]));
      const max = maxRaw * 1.18;
      const step = n > 1 ? (w - padL - padR) / (n - 1) : 0;
      const xAt = (i) => (n > 1 ? padL + step * i : w / 2);
      const yAt = (v) => padT + (1 - v / max) * (h - padT - padB);

      /* 网格线 */
      ctx.save();
      ctx.strokeStyle = '#F0ECFB';
      ctx.lineWidth = 1;
      for (let g = 0; g < 3; g++) {
        const y = padT + ((h - padT - padB) / 2) * g;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
      }
      ctx.restore();

      /* 面积填充 */
      const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
      grad.addColorStop(0, 'rgba(108,75,232,0.22)');
      grad.addColorStop(1, 'rgba(108,75,232,0.01)');
      ctx.beginPath();
      ctx.moveTo(xAt(0), yAt(vals[0]));
      for (let i = 1; i < n; i++) {
        const x0 = xAt(i - 1);
        const y0 = yAt(vals[i - 1]);
        const x1 = xAt(i);
        const y1 = yAt(vals[i]);
        const mx = (x0 + x1) / 2;
        ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
      }
      ctx.lineTo(xAt(n - 1), h - padB);
      ctx.lineTo(xAt(0), h - padB);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      /* 折线 */
      const lineGrad = ctx.createLinearGradient(padL, 0, w - padR, 0);
      lineGrad.addColorStop(0, this.data.color2);
      lineGrad.addColorStop(1, this.data.color);
      ctx.beginPath();
      ctx.moveTo(xAt(0), yAt(vals[0]));
      for (let i = 1; i < n; i++) {
        const x0 = xAt(i - 1);
        const y0 = yAt(vals[i - 1]);
        const x1 = xAt(i);
        const y1 = yAt(vals[i]);
        const mx = (x0 + x1) / 2;
        ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
      }
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      /* 选中态竖线 */
      const sel = this.data.sel;
      if (sel >= 0 && sel < n) {
        const sx = xAt(sel);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(108,75,232,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, padT - 6);
        ctx.lineTo(sx, h - padB);
        ctx.stroke();
        ctx.restore();

        /* 数值气泡 */
        const txt = this.data.unit + this.fmt(vals[sel]);
        ctx.font = '11px -apple-system, sans-serif';
        const tw = ctx.measureText(txt).width + 18;
        let bx = sx - tw / 2;
        bx = Math.max(2, Math.min(w - tw - 2, bx));
        const by = 2;
        this.roundRect(ctx, bx, by, tw, 22, 11);
        ctx.fillStyle = '#6C4BE8';
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, bx + tw / 2, by + 11.5);
      }

      /* 末端点 */
      const lx = xAt(n - 1);
      const ly = yAt(vals[n - 1]);
      ctx.beginPath();
      ctx.arc(lx, ly, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(108,75,232,0.16)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = this.data.color;
      ctx.stroke();

      /* 横轴标签 */
      const every = n <= 8 ? 1 : Math.ceil(n / 5);
      ctx.font = '10px -apple-system, sans-serif';
      ctx.fillStyle = '#A8A3BC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i < n; i++) {
        if (i % every !== 0 && i !== n - 1) continue;
        ctx.fillText(labels[i] || '', xAt(i), h - padB + 6);
      }
    },

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r);
      ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h);
      ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    },

    fmt(v) {
      if (v >= 10000) return (v / 10000).toFixed(1) + '万';
      return String(Math.round(v));
    }
  }
});
