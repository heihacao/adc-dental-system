/* =========================================================================
 * UI 基础组件：转义、格式化、图标、提示、模态框、确认框、状态标签
 * ========================================================================= */
(function () {
  'use strict';

  var ICONS = {
    grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    receipt: '<path d="M5.5 3h13v18l-2.6-1.8L13.5 21l-1.5-1.7L10.5 21l-2.4-1.8L5.5 21z"/><path d="M9 8h6M9 11.5h6"/>',
    users: '<circle cx="9" cy="8" r="3.4"/><path d="M3 20.2c0-3.4 2.8-5.6 6-5.6s6 2.2 6 5.6"/><path d="M16 5.4a3.1 3.1 0 0 1 0 5.8M17.8 14.6c2 .8 3.2 2.6 3.2 5"/>',
    badge: '<circle cx="12" cy="9" r="5.2"/><path d="M8.6 13.4 7 21l5-2.6L17 21l-1.6-7.6"/>',
    tag: '<path d="M20.4 12.6 12.5 20.5 3.5 11.5V3.5h8z"/><circle cx="7.6" cy="7.6" r="1.3"/>',
    building: '<path d="M4 21V6.5L12 3l8 3.5V21"/><path d="M9.2 21v-5.4h5.6V21"/><path d="M8 9.5h2M14 9.5h2M8 13h2M14 13h2"/>',
    chart: '<path d="M4 20V10.5M10 20V4.5M16 20v-6.5M22 20H2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m4.5 12.5 5 5L20 6.5"/>',
    alert: '<path d="M12 3.2 2.6 20h18.8z"/><path d="M12 9v4.6M12 17.1v.1"/>',
    logout: '<path d="M15 4h3.2A1.8 1.8 0 0 1 20 5.8v12.4a1.8 1.8 0 0 1-1.8 1.8H15"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    printer: '<path d="M6.5 9V3.5h11V9"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6.5 15h11v5.5h-11z"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m5.8 5.8 12.4 12.4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.4l3.4 2"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="m14 6 4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    phone: '<path d="M6 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c0 1-1 2-2 2C10 21 3 14 3 4c0-1 1-1 3-1z"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
  };

  function icon(name, size) {
    var p = ICONS[name] || '';
    return '<svg width="' + (size || 15) + '" height="' + (size || 15) + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(n) {
    if (n == null || isNaN(Number(n))) return '—';
    return '¥' + Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }
  function num(n) { return Number(n || 0).toLocaleString('zh-CN'); }
  function pct(n, digits) { return (Number(n || 0) * 100).toFixed(digits == null ? 1 : digits) + '%'; }
  function pad(n) { return String(n).padStart(2, '0'); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function md(s) { return s ? String(s).slice(5).replace('-', '/') : '—'; }

  function toast(msg, type) {
    var root = document.getElementById('toast-root');
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'ok');
    el.innerHTML = icon(type === 'err' ? 'alert' : 'check', 15) + '<span>' + esc(msg) + '</span>';
    root.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 200);
    }, 2600);
  }

  /* ---------- 模态框 ---------- */
  function modal(opts) {
    opts = opts || {};
    var root = document.getElementById('modal-root');
    root.classList.remove('hidden');
    root.innerHTML =
      '<div class="modal-mask">' +
        '<div class="modal" style="width:' + (opts.width || 620) + 'px">' +
          '<div class="modal-head">' +
            '<div><h3>' + esc(opts.title || '') + '</h3>' +
              (opts.subtitle ? '<p>' + esc(opts.subtitle) + '</p>' : '') + '</div>' +
            '<button class="icon-btn" data-close aria-label="关闭">' + icon('x', 16) + '</button>' +
          '</div>' +
          '<div class="modal-body">' + (opts.body || '') + '</div>' +
          '<div class="modal-foot">' + (opts.footer || '') + '</div>' +
        '</div>' +
      '</div>';

    var api = {
      root: root,
      body: root.querySelector('.modal-body'),
      foot: root.querySelector('.modal-foot'),
      close: function () {
        root.classList.add('hidden');
        root.innerHTML = '';
        document.body.style.overflow = '';
        if (opts.onClose) opts.onClose();
      },
      setBody: function (html) { api.body.innerHTML = html; },
      setFoot: function (html) { api.foot.innerHTML = html; }
    };
    document.body.style.overflow = 'hidden';
    root.querySelector('[data-close]').onclick = api.close;
    root.querySelector('.modal-mask').addEventListener('mousedown', function (e) {
      if (e.target.classList.contains('modal-mask')) api.close();
    });
    return api;
  }

  /* ---------- 确认框 ---------- */
  function confirmBox(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (!done) { done = true; resolve(v); } }
      var m = modal({
        title: opts.title || '请确认',
        width: 420,
        body: '<p style="font-size:13px;line-height:1.7;color:#2b3641">' + esc(message) + '</p>' +
          (opts.hint ? '<p class="mini-note" style="margin-top:8px">' + esc(opts.hint) + '</p>' : ''),
        footer: '<button class="btn" data-no>取消</button>' +
          '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-yes>' + esc(opts.okText || '确认') + '</button>',
        onClose: function () { finish(false); }
      });
      m.foot.querySelector('[data-no]').onclick = function () { finish(false); m.close(); };
      m.foot.querySelector('[data-yes]').onclick = function () { finish(true); m.close(); };
    });
  }

  /* ---------- 输入框（替代 prompt） ---------- */
  function promptBox(opts) {
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (!done) { done = true; resolve(v); } }
      var m = modal({
        title: opts.title || '请输入',
        width: 460,
        body: '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">' +
          esc(opts.label || '') + '</span><input class="input" id="pb-input" placeholder="' +
          esc(opts.placeholder || '') + '" value="' + esc(opts.value || '') + '"></label>' +
          (opts.hint ? '<p class="mini-note">' + esc(opts.hint) + '</p>' : ''),
        footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>' +
          esc(opts.okText || '确定') + '</button>',
        onClose: function () { finish(null); }
      });
      var input = m.body.querySelector('#pb-input');
      input.focus();
      m.foot.querySelector('[data-no]').onclick = function () { finish(null); m.close(); };
      m.foot.querySelector('[data-yes]').onclick = function () {
        var v = input.value.trim();
        if (!v && opts.required !== false) { input.focus(); return; }
        finish(v); m.close();
      };
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') m.foot.querySelector('[data-yes]').click();
      });
    });
  }

  /* ---------- 状态标签 ---------- */
  var VISIT_STATUS = {
    BOOKED: { text: '已预约', cls: 'blue' },
    ATTENDED: { text: '已到诊', cls: 'green' },
    CANCELLED: { text: '已取消', cls: 'grey' },
    NO_SHOW: { text: '未到诊', cls: 'red' }
  };
  function visitPill(status) {
    var s = VISIT_STATUS[status] || { text: status, cls: 'grey' };
    return '<span class="pill ' + s.cls + '">' + s.text + '</span>';
  }
  function invoicePill(status) {
    if (!status) return '<span class="pill grey">未开单</span>';
    return status === 'ISSUED'
      ? '<span class="pill green">已开单</span>'
      : '<span class="pill grey">已作废</span>';
  }

  function loading(text) {
    return '<div class="loading"><div class="spin"></div>' + esc(text || '正在加载…') + '</div>';
  }

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  window.UI = {
    icon: icon, esc: esc, money: money, num: num, pct: pct, md: md,
    todayStr: todayStr, addDays: addDays,
    toast: toast, modal: modal, confirm: confirmBox, prompt: promptBox,
    visitPill: visitPill, invoicePill: invoicePill, loading: loading, el: el
  };
})();
