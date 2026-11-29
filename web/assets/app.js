/* =========================================================================
 * ADC 牙科连锁管理系统 · 管理端应用层
 * 所有数据来自后端 REST API（无本地模拟数据）
 * ========================================================================= */
(function () {
  'use strict';

  var esc = UI.esc, money = UI.money, num = UI.num, pct = UI.pct;
  var icon = UI.icon, toast = UI.toast, md = UI.md;

  var S = {
    user: null,
    camps: { clinics: [], dentists: [], treatments: [], allergies: [], qualifications: [] },
    filters: {
      appointments: { date: UI.todayStr(), status: '', q: '', clinic_id: '' },
      invoices: { status: '', from: '', to: '', q: '' },
      patients: { q: '' }
    }
  };

  var NAV = [
    { key: 'dashboard', label: '工作台', icon: 'grid', group: '运营', roles: ['reception', 'dentist', 'manager', 'admin'] },
    { key: 'appointments', label: '预约与就诊', icon: 'calendar', group: '运营', roles: ['reception', 'dentist', 'manager', 'admin'] },
    { key: 'invoices', label: '结算单', icon: 'receipt', group: '运营', roles: ['reception', 'manager', 'admin'] },
    { key: 'patients', label: '患者档案', icon: 'users', group: '运营', roles: ['reception', 'dentist', 'manager', 'admin'] },
    { key: 'dentists', label: '牙医与资格', icon: 'badge', group: '主数据', roles: ['reception', 'manager', 'admin'] },
    { key: 'treatments', label: '治疗项目', icon: 'tag', group: '主数据', roles: ['reception', 'manager', 'admin'] },
    { key: 'clinics', label: '诊所管理', icon: 'building', group: '主数据', roles: ['manager', 'admin'] },
    { key: 'performance', label: '季度业绩', icon: 'chart', group: '分析', roles: ['dentist', 'manager', 'admin'] }
  ];

  var ROLE_LABEL = {
    admin: '总部管理员', manager: '诊所主管', reception: '前台预约员', dentist: '牙医', patient: '患者'
  };

  function can(role) {
    return NAV.filter(function (n) { return n.roles.indexOf(role) >= 0; });
  }

  /* =====================================================================
   * 启动与登录
   * ===================================================================== */
  async function boot() {
    window.addEventListener('hashchange', route);
    window.addEventListener('adc:unauthorized', function () {
      S.user = null;
      renderLogin('登录已失效，请重新登录');
    });

    var token = API.getToken();
    var cached = API.getUser();
    if (!token) return renderLogin();
    try {
      var r = await API.get('/api/auth/me');
      S.user = r.user;
      API.setUser(r.user);
      await loadCamps();
      renderShell();
    } catch (e) {
      if (cached) { S.user = cached; }
      renderLogin(e.message);
    }
  }

  async function loadCamps() {
    var reqs = [
      API.get('/api/clinics'),
      API.get('/api/dentists'),
      API.get('/api/treatments')
    ];
    var out = await Promise.all(reqs);
    S.camps.clinics = out[0].items;
    S.camps.dentists = out[1].items;
    S.camps.treatments = out[2].items;
    if (['reception', 'manager', 'admin'].indexOf(S.user.role) >= 0) {
      try {
        S.camps.allergies = (await API.get('/api/allergies')).items;
        S.camps.qualifications = (await API.get('/api/qualifications')).items;
      } catch (e) { /* ignore */ }
    }
  }

  function renderLogin(msg) {
    document.getElementById('app').classList.add('hidden');
    var login = document.getElementById('login');
    login.classList.remove('hidden');
    login.innerHTML =
      '<div class="login-brand">' +
        '<div class="brand-mark">ADC</div>' +
        '<h1>安德鲁牙科连锁<br>管理系统</h1>' +
        '<div class="sub">Andrew’s Dental Chain · Management System</div>' +
        '<ul class="login-points">' +
          '<li>' + icon('check', 15) + '<span>四类角色统一入口，按岗授权，操作全程留痕</span></li>' +
          '<li>' + icon('check', 15) + '<span>患者过敏症全局警示，诊疗安全前置到预约环节</span></li>' +
          '<li>' + icon('check', 15) + '<span>结算单状态机驱动，开单、作废与重开环环相扣</span></li>' +
          '<li>' + icon('check', 15) + '<span>按资格证书匹配牙医，季度业绩与激励基金自动核算</span></li>' +
        '</ul>' +
      '</div>' +
      '<div class="login-panel"><div class="login-card">' +
        '<h2>选择登录身份</h2>' +
        '<p class="hint">' + (msg ? esc(msg) : '演示环境 · 密码统一为 123456') + '</p>' +
        '<div class="role-grid">' +
          (window.ADC_CONFIG.DEMO_ACCOUNTS || []).map(function (a, i) {
            return '<button class="role-card' + (i === 0 ? ' active' : '') + '" data-account="' + esc(a.account) + '">' +
              '<span class="role-ava">' + esc(a.label.slice(0, 1)) + '</span>' +
              '<span><b>' + esc(a.label) + '</b><span>' + esc(a.desc) + '</span></span></button>';
          }).join('') +
        '</div>' +
        '<form id="login-form">' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px;font-weight:500">账号</span>' +
            '<input class="input" id="login-account" value="reception" readonly></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px;font-weight:500">密码</span>' +
            '<input class="input" id="login-pwd" type="password" value="123456"></label>' +
          '<button class="btn primary block" type="submit" id="login-btn">登录系统</button>' +
          '<p class="hint" style="margin-top:10px;text-align:center">患者请使用微信小程序登录（账号为手机号）</p>' +
        '</form>' +
      '</div></div>';

    var accountInput = login.querySelector('#login-account');
    login.querySelectorAll('.role-card').forEach(function (b) {
      b.onclick = function () {
        login.querySelectorAll('.role-card').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        accountInput.value = b.dataset.account;
      };
    });

    login.querySelector('#login-form').onsubmit = async function (e) {
      e.preventDefault();
      var btn = login.querySelector('#login-btn');
      btn.disabled = true;
      btn.textContent = '正在登录…';
      try {
        var r = await API.post('/api/auth/login', {
          account: accountInput.value.trim(),
          password: login.querySelector('#login-pwd').value
        });
        API.setToken(r.token);
        API.setUser(r.user);
        S.user = r.user;
        await loadCamps();
        login.classList.add('hidden');
        login.innerHTML = '';
        renderShell();
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = '登录系统';
      }
    };
  }

  function logout() {
    API.setToken('');
    API.setUser(null);
    S.user = null;
    location.hash = '';
    renderLogin();
  }

  /* =====================================================================
   * 外壳与路由
   * ===================================================================== */
  function renderShell() {
    document.getElementById('login').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');

    var nav = can(S.user.role);
    var groups = [];
    nav.forEach(function (n) {
      if (groups.indexOf(n.group) < 0) groups.push(n.group);
    });

    document.getElementById('sidebar').innerHTML =
      '<div class="sb-brand"><div class="sb-logo">ADC</div>' +
        '<div><div class="sb-role">安德鲁牙科连锁</div><div class="sb-role" style="font-size:11px;opacity:.55">Management System</div></div></div>' +
      '<nav class="sb-nav">' +
        groups.map(function (g) {
          return '<div class="sb-group"><div class="sb-label">' + esc(g) + '</div>' +
            nav.filter(function (n) { return n.group === g; }).map(function (n) {
              return '<a class="nav-item" data-key="' + n.key + '" href="#/' + n.key + '">' +
                icon(n.icon, 16) + '<span>' + esc(n.label) + '</span></a>';
            }).join('') + '</div>';
        }).join('') +
      '</nav>' +
      '<div class="sb-foot">' +
        '<div class="sb-role">' + esc(S.user.name) + '</div>' +
        '<div class="sb-role" style="font-size:11px;opacity:.55">' + esc(ROLE_LABEL[S.user.role] || '') +
          (S.user.clinic ? ' · ' + esc(S.user.clinic.clinic_name) : '') + '</div>' +
        '<button class="btn ghost" style="margin-top:8px;width:100%;color:#a9bccb" id="btn-logout">' +
          icon('logout', 14) + ' 退出登录</button>' +
      '</div>';

    document.getElementById('btn-logout').onclick = logout;

    document.getElementById('topbar').innerHTML =
      '<div class="tb-left"><div class="tb-date" id="tb-title">工作台</div>' +
        '<div class="tb-sub" id="tb-sub" style="font-size:11.5px;color:var(--faint)"></div></div>' +
      '<div class="tb-right">' +
        '<div class="search" style="width:210px;display:none"></div>' +
        '<span class="pill grey" style="height:26px">' + esc(S.user.clinic ? S.user.clinic.clinic_name : '全部诊所') + '</span>' +
        '<div class="avatar" title="' + esc(S.user.name) + '">' + esc(S.user.name.slice(0, 1)) + '</div>' +
      '</div>';

    if (!location.hash) location.hash = '#/dashboard';
    route();
  }

  function currentKey() {
    var k = (location.hash || '#/dashboard').replace(/^#\/?/, '');
    if (!k) k = 'dashboard';
    var allowed = can(S.user.role).map(function (n) { return n.key; });
    return allowed.indexOf(k) >= 0 ? k : allowed[0];
  }

  async function route() {
    if (!S.user) return;
    var key = currentKey();
    var navItem = NAV.filter(function (n) { return n.key === key; })[0];

    document.querySelectorAll('.nav-item').forEach(function (a) {
      a.classList.toggle('on', a.dataset.key === key);
    });
    var t = document.getElementById('tb-title');
    if (t) t.textContent = navItem ? navItem.label : '工作台';
    var sub = document.getElementById('tb-sub');
    if (sub) sub.textContent = subTitle(key);

    var view = document.getElementById('view');
    view.innerHTML = UI.loading();
    try {
      var html = await VIEWS[key]();
      view.innerHTML = html;
      if (AFTER[key]) AFTER[key]();
    } catch (e) {
      view.innerHTML = '<div class="card"><div class="card-body" style="padding-top:24px">' +
        '<div class="alert">' + icon('alert', 16) + '<div><b>加载失败：</b>' + esc(e.message) + '</div></div>' +
        '<button class="btn" onclick="location.reload()">重新加载</button></div></div>';
    }
  }

  function subTitle(key) {
    var d = new Date();
    var day = d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
    return {
      dashboard: day + ' · 运营概览',
      appointments: '预约、到诊与治疗录入',
      invoices: '开单、作废与重新开单',
      patients: '患者档案与过敏症记录',
      dentists: '牙医信息与资格证书分配',
      treatments: '治疗项目与标准单位价格',
      clinics: '连锁诊所与主管信息',
      performance: '按自然季度核算收入、成本、净利润与激励基金'
    }[key] || '';
  }

  /* =====================================================================
   * 工具
   * ===================================================================== */
  function clinicOptions(selected, allLabel) {
    return (allLabel ? '<option value="">' + esc(allLabel) + '</option>' : '') +
      S.camps.clinics.map(function (c) {
        return '<option value="' + c.clinic_id + '"' + (String(selected) === String(c.clinic_id) ? ' selected' : '') + '>' +
          esc(c.clinic_name) + '</option>';
      }).join('');
  }

  function dentistOptions(selected) {
    return '<option value="">请选择牙医</option>' + S.camps.dentists.map(function (d) {
      return '<option value="' + d.dentist_id + '"' + (String(selected) === String(d.dentist_id) ? ' selected' : '') + '>' +
        esc(d.name) + (d.qualifications.length ? '（' + esc(d.qualifications.map(function (q) { return q.qualification_name; }).join('/')) + '）' : '') +
        '</option>';
    }).join('');
  }

  function treatmentOptions() {
    return S.camps.treatments.map(function (t) {
      return '<option value="' + t.treatment_id + '">' + esc(t.treatment_name) + ' · ' + money(t.standard_unit_price) + '</option>';
    }).join('');
  }

  function go(key) { location.hash = '#/' + key; }

  /* =====================================================================
   * 工作台
   * ===================================================================== */
  async function viewDashboard() {
    var clinicId = S.filters.dashboardClinic || '';
    var q = clinicId ? '?clinic_id=' + clinicId : '';
    var d = await API.get('/api/dashboard' + q);
    var k = d.kpi;

    var chartMax = Math.max.apply(null, d.trend.map(function (t) { return t.revenue; }).concat([1]));
    var chart = '<div class="chart">' + d.trend.map(function (t) {
      var h = Math.max(8, Math.round(t.revenue / chartMax * 128));
      return '<div class="col"><span class="val">' + (t.revenue ? (t.revenue / 10000).toFixed(1) + '万' : '0') + '</span>' +
        '<div class="bar" style="height:' + h + 'px" title="' + esc(t.month) + '：' + money(t.revenue) + ' / ' + t.visits + ' 人次"></div>' +
        '<span class="m">' + esc(t.month) + '</span></div>';
    }).join('') + '</div>';

    var maxClinic = Math.max.apply(null, d.clinic_revenue.map(function (c) { return c.revenue; }).concat([1]));
    var clinicRank = '<div class="rank">' + d.clinic_revenue.map(function (c) {
      var w = Math.round(c.revenue / maxClinic * 100);
      return '<div class="rank-row"><span>' + esc(c.clinic_name) + '</span><span>' + money(c.revenue) + '</span>' +
        '<div class="track"><div class="fill" style="width:' + w + '%"></div></div></div>';
    }).join('') + '</div>';

    var maxT = Math.max.apply(null, d.top_treatments.map(function (t) { return t.amount; }).concat([1]));
    var treatRank = d.top_treatments.length ? '<div class="rank">' + d.top_treatments.map(function (t) {
      var w = Math.round(t.amount / maxT * 100);
      return '<div class="rank-row"><span>' + esc(t.treatment_name) + '</span><span>' + money(t.amount) + '</span>' +
        '<div class="track"><div class="fill alt" style="width:' + w + '%"></div></div></div>';
    }).join('') + '</div>' : '<p class="mini-note">近 90 天暂无治疗数据</p>';

    var queue = d.today_queue.length ? d.today_queue.slice(0, 8).map(function (v) {
      var status = v.cancelled ? '已取消' : (v.attended ? '已到诊' : '候诊中');
      return '<div class="q-row"><div class="q-time">' + esc(v.visit_time) + '</div>' +
        '<div class="q-main"><b>' + esc(v.patient_name) + '</b>' +
          '<span>' + esc(v.dentist_name) + ' · ' + esc(v.clinic_name) + ' · ' + status + '</span></div>' +
        (v.allergy_count ? '<span class="q-flag">过敏 ' + v.allergy_count + '</span>' : '') +
        (v.cancelled ? '' : (v.attended
          ? '<span class="pill green">已到诊</span>'
          : '<button class="btn sm primary" data-attend="' + v.visit_id + '">到诊</button>')) +
        '</div>';
    }).join('') : '<p class="mini-note">今天暂无预约</p>';

    return '' +
      '<div class="toolbar">' +
        '<div class="tabs">' +
          '<button class="on">今日概览</button>' +
        '</div>' +
        '<div class="grow"></div>' +
        (S.user.role === 'admin'
          ? '<select class="control" id="dash-clinic">' + clinicOptions(clinicId, '全部诊所') + '</select>'
          : '<span class="pill grey">' + esc(S.user.clinic ? S.user.clinic.clinic_name : '') + '</span>') +
        '<button class="btn" data-refresh>' + icon('arrow', 14) + ' 刷新</button>' +
      '</div>' +

      '<div class="grid-4">' +
        '<div class="kpi"><div class="kpi-label">' + icon('calendar', 14) + ' 今日预约</div>' +
          '<div class="kpi-value">' + num(k.today_total) + '</div>' +
          '<div class="kpi-foot">已到诊 ' + num(k.today_attended) + ' · 候诊 ' + num(k.today_waiting) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">' + icon('receipt', 14) + ' 本月营收</div>' +
          '<div class="kpi-value">' + money(k.month_revenue) + '</div>' +
          '<div class="kpi-foot">本月已开结算单 ' + num(k.month_invoices) + ' 张</div></div>' +
        '<div class="kpi"><div class="kpi-label">' + icon('ban', 14) + ' 近 30 天取消率</div>' +
          '<div class="kpi-value">' + pct(k.cancel_rate) + '</div>' +
          '<div class="kpi-foot">' + num(k.cancelled_30d) + ' / ' + num(k.total_30d) + ' 人次（目标 ≤ 10%）</div></div>' +
        '<div class="kpi"><div class="kpi-label">' + icon('clock', 14) + ' 待开结算单</div>' +
          '<div class="kpi-value">' + num(k.pending_invoices) + '</div>' +
          '<div class="kpi-foot"><a href="#/invoices" style="color:var(--brand)">前往结算单处理 →</a></div></div>' +
      '</div>' +

      '<div class="grid-2" style="margin-top:14px">' +
        '<div class="card"><div class="card-head"><div><h2>近 6 个月营收趋势</h2><div class="sub">按已开结算单（状态为已开单）统计</div></div></div>' +
          '<div class="card-body">' + chart + '</div></div>' +
        '<div class="card"><div class="card-head"><div><h2>各诊所本月营收</h2><div class="sub">本月 1 日起至今</div></div></div>' +
          '<div class="card-body">' + clinicRank + '</div></div>' +
      '</div>' +

      '<div class="grid-2" style="margin-top:14px">' +
        '<div class="card"><div class="card-head"><div><h2>今日候诊队列</h2><div class="sub">按预约时间排序，可直接登记到诊</div></div>' +
          '<a class="btn sm" href="#/appointments">查看全部 ' + icon('arrow', 12) + '</a></div>' +
          '<div class="card-body">' + queue + '</div></div>' +
        '<div class="card"><div class="card-head"><div><h2>治疗项目收入 Top 6</h2><div class="sub">近 90 天，按明细金额</div></div></div>' +
          '<div class="card-body">' + treatRank + '</div></div>' +
      '</div>' +

      '<div class="card" style="margin-top:14px"><div class="card-head"><div><h2>牙医接诊量</h2><div class="sub">近 30 天，按已排期就诊数</div></div></div>' +
        '<div class="card-body"><div class="grid-3">' + d.dentist_load.slice(0, 6).map(function (x) {
          return '<div class="clinic-stats" style="grid-template-columns:1fr"><div><span>' + esc(x.name) + '</span><b>' + x.visits + ' 人次</b></div></div>';
        }).join('') + '</div></div></div>';
  }

  /* =====================================================================
   * 预约与就诊
   * ===================================================================== */
  async function viewAppointments() {
    var f = S.filters.appointments;
    var params = [];
    if (f.date) params.push('date=' + encodeURIComponent(f.date));
    if (f.status) params.push('status=' + f.status);
    if (f.q) params.push('q=' + encodeURIComponent(f.q));
    if (f.clinic_id) params.push('clinic_id=' + f.clinic_id);
    var data = await API.get('/api/visits?' + params.join('&'));

    var rows = data.items.map(function (v) {
      var actions = '<button class="btn sm" data-open-visit="' + v.visit_id + '">详情</button>';
      if (v.status === 'BOOKED') {
        actions += '<button class="btn sm primary" data-attend="' + v.visit_id + '">到诊</button>' +
          '<button class="btn sm danger" data-cancel="' + v.visit_id + '">取消</button>';
      }
      if (v.status === 'ATTENDED' && v.invoice_status !== 'ISSUED') {
        actions += '<button class="btn sm" data-open-visit="' + v.visit_id + '">开单</button>';
      }
      return '<tr>' +
        '<td class="nowrap"><b>' + esc(v.visit_time) + '</b><div class="mini-note">' + esc(v.visit_date) + '</div></td>' +
        '<td><b>' + esc(v.patient_name) + '</b>' + (v.has_allergy ? ' <span class="q-flag">过敏</span>' : '') +
          '<div class="mini-note">' + esc(v.patient_phone) + '</div></td>' +
        '<td>' + esc(v.dentist_name) + '<div class="mini-note">' + esc(v.clinic_name) + '</div></td>' +
        '<td>' + UI.visitPill(v.status) + '</td>' +
        '<td class="right">' + (v.total_amount ? money(v.total_amount) : '—') + '</td>' +
        '<td>' + UI.invoicePill(v.invoice_status) + '</td>' +
        '<td><div class="row-actions">' + actions + '</div></td>' +
        '</tr>';
    }).join('');

    return '' +
      '<div class="toolbar">' +
        '<input class="control" type="date" id="f-date" value="' + esc(f.date) + '">' +
        '<select class="control" id="f-status">' +
          '<option value="">全部状态</option>' +
          [['BOOKED', '已预约'], ['ATTENDED', '已到诊'], ['CANCELLED', '已取消'], ['NO_SHOW', '未到诊']].map(function (o) {
            return '<option value="' + o[0] + '"' + (f.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') +
        '</select>' +
        (S.user.role === 'admin'
          ? '<select class="control" id="f-clinic">' + clinicOptions(f.clinic_id, '全部诊所') + '</select>'
          : '') +
        '<div class="search">' + icon('search', 14) + '<input id="f-q" placeholder="患者姓名 / 手机号" value="' + esc(f.q) + '"></div>' +
        '<div class="grow"></div>' +
        '<button class="btn" id="f-today">今天</button>' +
        '<button class="btn" id="f-all">全部日期</button>' +
        (S.user.role === 'dentist' ? '' : '<button class="btn primary" id="btn-new-visit">' + icon('plus', 14) + ' 新建预约</button>') +
      '</div>' +

      '<div class="card"><div class="card-head"><div><h2>就诊记录</h2>' +
        '<div class="sub">共 ' + num(data.total) + ' 条 · 点击“详情”录入治疗项目并开单</div></div>' +
        '<span class="pill blue">' + esc(f.date || '全部日期') + '</span></div>' +
        '<div class="card-body"><div class="table-wrap"><table class="tbl"><thead><tr>' +
          '<th style="width:110px">时间</th><th>患者</th><th>牙医 / 诊所</th><th style="width:96px">状态</th>' +
          '<th class="right" style="width:100px">金额</th><th style="width:96px">结算单</th>' +
          '<th style="width:200px"></th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="7" class="empty">该条件下没有就诊记录</td></tr>') +
        '</tbody></table></div></div></div>';
  }

  function afterAppointments() {
    var f = S.filters.appointments;
    var dateEl = document.getElementById('f-date');
    if (dateEl) dateEl.onchange = function () { f.date = dateEl.value; route(); };
    var st = document.getElementById('f-status');
    if (st) st.onchange = function () { f.status = st.value; route(); };
    var cl = document.getElementById('f-clinic');
    if (cl) cl.onchange = function () { f.clinic_id = cl.value; route(); };
    var q = document.getElementById('f-q');
    if (q) q.onkeydown = function (e) { if (e.key === 'Enter') { f.q = q.value.trim(); route(); } };
    var todayBtn = document.getElementById('f-today');
    if (todayBtn) todayBtn.onclick = function () { f.date = UI.todayStr(); route(); };
    var allBtn = document.getElementById('f-all');
    if (allBtn) allBtn.onclick = function () { f.date = ''; route(); };
    var nb = document.getElementById('btn-new-visit');
    if (nb) nb.onclick = openNewVisit;

    /* 到诊 */
    document.querySelectorAll('[data-attend]').forEach(function (b) {
      b.onclick = async function () {
        try {
          await API.patch('/api/visits/' + b.dataset.attend, { action: 'attend' });
          toast('已登记到诊');
          route();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
    /* 取消 */
    document.querySelectorAll('[data-cancel]').forEach(function (b) {
      b.onclick = async function () {
        var reason = await UI.prompt({
          title: '取消预约', label: '取消原因（必填）', placeholder: '例如：患者临时出差',
          hint: '取消将计入患者取消率，请如实填写。'
        });
        if (!reason) return;
        try {
          await API.patch('/api/visits/' + b.dataset.cancel, { action: 'cancel', cancel_reason: reason });
          toast('预约已取消');
          route();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
    /* 详情 */
    document.querySelectorAll('[data-open-visit]').forEach(function (b) {
      b.onclick = function () { openVisit(b.dataset.openVisit); };
    });
  }

  /* ---------- 就诊详情弹窗 ---------- */
  async function openVisit(id) {
    var m = UI.modal({ title: '就诊详情', width: 760, body: UI.loading() });
    var v;
    try {
      v = await API.get('/api/visits/' + id);
    } catch (e) {
      m.setBody('<div class="alert">' + icon('alert', 16) + esc(e.message) + '</div>');
      return;
    }
    paint(v);

    function paint(v) {
      var locked = v.invoice && v.invoice.status === 'ISSUED';
      var allergyHtml = v.allergies.length
        ? '<div class="allergy-box">' + icon('alert', 16) + '<div><b>过敏警示：</b>' +
            esc(v.allergies.map(function (a) { return a.allergy_name; }).join('、')) + '　请确认用药与材料</div></div>'
        : '<div class="allergy-box ok">' + icon('check', 15) + '<div>未记录过敏症（初诊请再次口头确认）</div></div>';

      var lines = v.treatments.length ? v.treatments.map(function (t) {
        return '<tr><td>' + esc(t.treatment_name) + '</td>' +
          '<td class="right">' + t.units + '</td>' +
          '<td class="right">' + money(t.unit_price) + '</td>' +
          '<td class="right">' + money(t.subtotal) + '</td>' +
          '<td style="width:56px">' + (locked ? '' : '<button class="btn sm danger" data-del-line="' + t.detail_id + '">删除</button>') + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="empty">尚未录入治疗项目</td></tr>';

      m.setBody(
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">' +
          '<div class="avatar" style="width:38px;height:38px">' + esc(v.patient_name.slice(0, 1)) + '</div>' +
          '<div><b style="font-size:15px">' + esc(v.patient_name) + '</b> ' + UI.visitPill(v.status) +
            '<div class="mini-note">' + esc(v.patient_phone) + ' · 就诊号 ' + v.visit_id + '</div></div>' +
          '<div style="margin-left:auto;text-align:right"><div class="mini-note">就诊时间</div>' +
            '<b>' + esc(v.visit_date) + ' ' + esc(v.visit_time) + '</b></div>' +
        '</div>' +
        allergyHtml +
        '<dl class="dl" style="margin-bottom:14px">' +
          '<dt>接诊牙医</dt><dd>' + esc(v.dentist_name) + '</dd>' +
          '<dt>就诊诊所</dt><dd>' + esc(v.clinic_name) + '</dd>' +
          '<dt>特殊需求</dt><dd>' + esc(v.special_note || '—') + '</dd>' +
          '<dt>结算单</dt><dd>' + UI.invoicePill(v.invoice && v.invoice.status) +
            (v.invoice ? ' <span class="mini-note">' + esc(v.invoice.invoice_date) + ' · 单号 ' + v.invoice.invoice_id + '</span>' : '') + '</dd>' +
          (v.invoice && v.invoice.status === 'VOID'
            ? '<dt>作废原因</dt><dd style="color:var(--red)">' + esc(v.invoice.void_reason || '') + '</dd>' : '') +
        '</dl>' +
        '<div class="section-title">治疗明细</div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>治疗项目</th><th class="right">单位数</th>' +
          '<th class="right">单价（快照）</th><th class="right">小计</th><th></th></tr></thead><tbody>' + lines + '</tbody></table></div>' +
        '<div class="totals"><span class="muted">合计</span><b>' + money(v.total_amount) + '</b></div>' +
        (v.attended && !v.cancelled && !locked
          ? '<div class="section-title">录入治疗项目</div><div class="line-form">' +
              '<div class="field grow"><span style="display:block;font-size:12px;color:#3d4854;margin-bottom:5px">治疗项目</span>' +
                '<select class="control" id="line-treatment" style="width:100%">' + treatmentOptions() + '</select></div>' +
              '<div class="field" style="width:110px"><span style="display:block;font-size:12px;color:#3d4854;margin-bottom:5px">单位数</span>' +
                '<input class="control" id="line-units" type="number" min="1" max="20" value="1" style="width:100%"></div>' +
              '<button class="btn primary" id="btn-add-line">' + icon('plus', 14) + ' 添加</button>' +
            '</div><p class="mini-note" style="margin-top:6px">单价按录入时点的标准价格写入快照，之后调价不影响本单。</p>'
          : (locked ? '<p class="mini-note">结算单已生成，治疗明细已锁定；如需调整请先由主管作废结算单。</p>' : '')) +
        (v.cancelled ? '<div class="alert" style="margin-top:12px">' + icon('alert', 15) +
          '<div>该预约已取消：' + esc(v.cancel_reason || '未填写原因') + '</div></div>' : '')
      );

      var foot = '<button class="btn" data-close2>关闭</button>';
      if (v.status === 'BOOKED') {
        foot += '<button class="btn danger" id="m-cancel">取消预约</button>' +
          '<button class="btn primary" id="m-attend">登记到诊</button>';
      }
      if (v.attended && !v.cancelled && !locked && v.treatments.length) {
        foot += '<button class="btn primary" id="m-invoice">生成结算单（' + money(v.total_amount) + '）</button>';
      }
      if (v.invoice && v.invoice.status === 'ISSUED') {
        foot += '<button class="btn" id="m-view-inv">查看结算单</button>';
      }
      m.setFoot(foot);

      m.foot.querySelector('[data-close2]').onclick = m.close;
      var cancelBtn = m.foot.querySelector('#m-cancel');
      if (cancelBtn) cancelBtn.onclick = async function () {
        var reason = await UI.prompt({ title: '取消预约', label: '取消原因（必填）', placeholder: '例如：患者临时出差' });
        if (!reason) return;
        try {
          var r = await API.patch('/api/visits/' + v.visit_id, { action: 'cancel', cancel_reason: reason });
          paint(r);
          toast('预约已取消');
        } catch (e) { toast(e.message, 'err'); }
      };
      var attendBtn = m.foot.querySelector('#m-attend');
      if (attendBtn) attendBtn.onclick = async function () {
        try {
          var r = await API.patch('/api/visits/' + v.visit_id, { action: 'attend' });
          paint(r);
          toast('已登记到诊');
        } catch (e) { toast(e.message, 'err'); }
      };
      var invBtn = m.foot.querySelector('#m-invoice');
      if (invBtn) invBtn.onclick = async function () {
        try {
          var r = await API.post('/api/visits/' + v.visit_id + '/invoice', {});
          paint(await API.get('/api/visits/' + v.visit_id));
          toast('结算单已生成：' + money(r.invoice.total_price));
        } catch (e) { toast(e.message, 'err'); }
      };
      var viewInv = m.foot.querySelector('#m-view-inv');
      if (viewInv) viewInv.onclick = function () {
        m.close();
        openInvoice(v.invoice.invoice_id);
      };

      var addBtn = m.body.querySelector('#btn-add-line');
      if (addBtn) addBtn.onclick = async function () {
        var treatmentId = m.body.querySelector('#line-treatment').value;
        var units = Number(m.body.querySelector('#line-units').value);
        try {
          var r = await API.post('/api/visits/' + v.visit_id + '/treatments', {
            treatment_id: Number(treatmentId), units: units
          });
          paint(r.visit);
          toast('已添加治疗明细');
        } catch (e) { toast(e.message, 'err'); }
      };
      m.body.querySelectorAll('[data-del-line]').forEach(function (b) {
        b.onclick = async function () {
          var ok = await UI.confirm('确认删除这条治疗明细？删除后将重新计算合计。', { danger: true, okText: '删除' });
          if (!ok) return;
          try {
            var r = await API.del('/api/visits/' + v.visit_id + '/treatments/' + b.dataset.delLine);
            paint(r);
            toast('已删除明细');
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  }

  /* ---------- 新建预约 ---------- */
  async function openNewVisit() {
    var patients;
    try {
      patients = (await API.get('/api/patients?size=200')).items;
    } catch (e) {
      toast(e.message, 'err');
      return;
    }

    var m = UI.modal({
      title: '新建预约',
      subtitle: '就诊 = 患者 + 诊所 + 就诊日期 + 就诊时间 + 接诊牙医',
      width: 620,
      body:
        '<div class="form-grid">' +
          '<label class="field full"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">患者</span>' +
            '<select class="control" id="n-patient" style="width:100%">' +
              '<option value="">请选择患者</option>' +
              patients.map(function (p) {
                return '<option value="' + p.patient_id + '">' + esc(p.name) + ' · ' + esc(p.phone) +
                  (p.allergies.length ? '（过敏：' + esc(p.allergies.map(function (a) { return a.allergy_name; }).join('/')) + '）' : '') + '</option>';
              }).join('') +
            '</select></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">诊所</span>' +
            '<select class="control" id="n-clinic" style="width:100%">' +
              (S.user.role === 'admin' ? clinicOptions('') : clinicOptions(S.user.clinic_id)) + '</select></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">接诊牙医</span>' +
            '<select class="control" id="n-dentist" style="width:100%">' + dentistOptions('') + '</select></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">就诊日期</span>' +
            '<input class="control" id="n-date" type="date" value="' + UI.addDays(1) + '" style="width:100%"></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">就诊时间</span>' +
            '<select class="control" id="n-time" style="width:100%"><option value="">请先选择牙医与日期</option></select></label>' +
          '<label class="field full"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">特殊需求</span>' +
            '<input class="control" id="n-note" placeholder="例如：需家属陪同 / 对冷水敏感" style="width:100%"></label>' +
        '</div>' +
        '<p class="mini-note">同一牙医同一时段不可重复安排；预约时间限 09:00–18:00。</p>',
      footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>确认预约</button>'
    });

    var body = m.body;
    async function refreshSlots() {
      var dentistId = body.querySelector('#n-dentist').value;
      var date = body.querySelector('#n-date').value;
      var sel = body.querySelector('#n-time');
      if (!dentistId || !date) { sel.innerHTML = '<option value="">请先选择牙医与日期</option>'; return; }
      sel.innerHTML = '<option value="">加载中…</option>';
      try {
        var r = await API.get('/api/slots?dentist_id=' + dentistId + '&date=' + date);
        var free = r.slots.filter(function (s) { return s.available; });
        sel.innerHTML = free.length
          ? '<option value="">请选择时段</option>' + free.map(function (s) { return '<option value="' + s.time + '">' + s.time + '</option>'; }).join('')
          : '<option value="">该日已无可用时段</option>';
      } catch (e) { sel.innerHTML = '<option value="">时段加载失败</option>'; }
    }

    body.querySelector('#n-dentist').onchange = refreshSlots;
    body.querySelector('#n-date').onchange = refreshSlots;
    refreshSlots();

    m.foot.querySelector('[data-no]').onclick = m.close;
    m.foot.querySelector('[data-yes]').onclick = async function () {
      var payload = {
        patient_id: Number(body.querySelector('#n-patient').value),
        clinic_id: Number(body.querySelector('#n-clinic').value),
        dentist_id: Number(body.querySelector('#n-dentist').value),
        visit_date: body.querySelector('#n-date').value,
        visit_time: body.querySelector('#n-time').value,
        special_note: body.querySelector('#n-note').value.trim() || null
      };
      if (!payload.patient_id) return toast('请选择患者', 'err');
      if (!payload.clinic_id) return toast('请选择诊所', 'err');
      if (!payload.dentist_id) return toast('请选择牙医', 'err');
      if (!payload.visit_time) return toast('请选择可用时段', 'err');
      try {
        await API.post('/api/visits', payload);
        m.close();
        toast('预约已创建');
        S.filters.appointments.date = payload.visit_date;
        if (currentKey() === 'appointments') route(); else go('appointments');
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  /* =====================================================================
   * 结算单
   * ===================================================================== */
  async function viewInvoices() {
    var f = S.filters.invoices;
    var p = [];
    if (f.status) p.push('status=' + f.status);
    if (f.from) p.push('from=' + f.from);
    if (f.to) p.push('to=' + f.to);
    if (f.q) p.push('q=' + encodeURIComponent(f.q));
    var data = await API.get('/api/invoices?' + p.join('&'));

    var rows = data.items.map(function (i) {
      return '<tr>' +
        '<td class="nowrap"><b>#' + i.invoice_id + '</b><div class="mini-note">' + esc(i.invoice_date) + '</div></td>' +
        '<td><b>' + esc(i.patient_name) + '</b><div class="mini-note">' + esc(i.patient_phone) + '</div></td>' +
        '<td>' + esc(i.dentist_name) + '<div class="mini-note">' + esc(i.clinic_name) + '</div></td>' +
        '<td class="right"><b>' + money(i.total_price) + '</b></td>' +
        '<td>' + UI.invoicePill(i.status) + (i.status === 'VOID' ? '<div class="mini-note">' + esc(i.void_reason || '') + '</div>' : '') + '</td>' +
        '<td><div class="row-actions"><button class="btn sm" data-open-inv="' + i.invoice_id + '">查看 / 打印</button></div></td>' +
        '</tr>';
    }).join('');

    return '' +
      '<div class="toolbar">' +
        '<select class="control" id="i-status">' +
          '<option value="">全部状态</option>' +
          '<option value="ISSUED"' + (f.status === 'ISSUED' ? ' selected' : '') + '>已开单</option>' +
          '<option value="VOID"' + (f.status === 'VOID' ? ' selected' : '') + '>已作废</option>' +
        '</select>' +
        '<input class="control" type="date" id="i-from" value="' + esc(f.from) + '">' +
        '<span class="faint">至</span>' +
        '<input class="control" type="date" id="i-to" value="' + esc(f.to) + '">' +
        '<div class="search">' + icon('search', 14) + '<input id="i-q" placeholder="患者姓名 / 手机号 / 单号" value="' + esc(f.q) + '"></div>' +
        '<div class="grow"></div>' +
        '<span class="pill green">已开单 ' + num(data.total) + ' 张 · ' + money(data.amount) + '</span>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h2>结算单</h2>' +
        '<div class="sub">总价由服务端按治疗明细重算；作废须主管或总部授权并填写原因</div></div></div>' +
        '<div class="card-body"><div class="table-wrap"><table class="tbl"><thead><tr>' +
          '<th style="width:130px">单号 / 开单日期</th><th>患者</th><th>牙医 / 诊所</th>' +
          '<th class="right" style="width:110px">总价</th><th style="width:130px">状态</th><th style="width:120px"></th>' +
        '</tr></thead><tbody>' + (rows || '<tr><td colspan="6" class="empty">暂无结算单</td></tr>') +
        '</tbody></table></div></div></div>';
  }

  function afterInvoices() {
    var f = S.filters.invoices;
    var st = document.getElementById('i-status');
    if (st) st.onchange = function () { f.status = st.value; route(); };
    var from = document.getElementById('i-from');
    if (from) from.onchange = function () { f.from = from.value; route(); };
    var to = document.getElementById('i-to');
    if (to) to.onchange = function () { f.to = to.value; route(); };
    var q = document.getElementById('i-q');
    if (q) q.onkeydown = function (e) { if (e.key === 'Enter') { f.q = q.value.trim(); route(); } };
    document.querySelectorAll('[data-open-inv]').forEach(function (b) {
      b.onclick = function () { openInvoice(b.dataset.openInv); };
    });
  }

  async function openInvoice(id) {
    var m = UI.modal({ title: '结算单', width: 720, body: UI.loading() });
    var inv;
    try { inv = await API.get('/api/invoices/' + id); } catch (e) {
      m.setBody('<div class="alert">' + icon('alert', 16) + esc(e.message) + '</div>');
      return;
    }

    var lines = inv.lines.map(function (l) {
      return '<tr><td>' + esc(l.treatment_name) + '</td><td class="num">' + l.units + '</td>' +
        '<td class="num">' + money(l.unit_price) + '</td><td class="num">' + money(l.subtotal) + '</td></tr>';
    }).join('');

    m.setBody(
      (inv.status === 'VOID'
        ? '<div class="alert">' + icon('alert', 16) + '<div><b>该结算单已作废</b><br>原因：' +
          esc(inv.void_reason || '—') + '<br>作废时间：' + esc(inv.void_at || '—') + '</div></div>' : '') +
      '<div class="receipt">' +
        '<div class="receipt-head"><h4>' + esc(inv.clinic_name) + '</h4>' +
          '<p>' + esc(inv.clinic_address) + ' · ' + esc(inv.clinic_phone) + '</p>' +
          '<p style="margin-top:6px;letter-spacing:.2em">结 算 单</p></div>' +
        '<div class="receipt-meta">' +
          '<div><span>单号：</span>#' + inv.invoice_id + '</div>' +
          '<div><span>开单日期：</span>' + esc(inv.invoice_date) + '</div>' +
          '<div><span>患者：</span>' + esc(inv.patient_name) + '</div>' +
          '<div><span>电话：</span>' + esc(inv.patient_phone) + '</div>' +
          '<div><span>接诊牙医：</span>' + esc(inv.dentist_name) + '</div>' +
          '<div><span>就诊日期：</span>' + esc(inv.visit_date) + ' ' + esc(inv.visit_time) + '</div>' +
        '</div>' +
        '<table><thead><tr><th>项目</th><th class="num">单位数</th><th class="num">单价</th><th class="num">小计</th></tr></thead>' +
          '<tbody>' + lines + '</tbody></table>' +
        '<div class="receipt-total"><span>合计（' + inv.lines.length + ' 项）</span><b>' + money(inv.total_price) + '</b></div>' +
        '<p class="mini-note" style="text-align:center;margin-top:10px">单价为计价时点快照，历史单据不随调价变动。</p>' +
      '</div>'
    );

    var foot = '<button class="btn" data-no>关闭</button><button class="btn" id="inv-print">' + icon('printer', 14) + ' 打印</button>';
    if (inv.status === 'ISSUED' && ['manager', 'admin'].indexOf(S.user.role) >= 0) {
      foot += '<button class="btn danger" id="inv-void">作废</button>';
    }
    m.setFoot(foot);
    m.foot.querySelector('[data-no]').onclick = m.close;
    m.foot.querySelector('#inv-print').onclick = function () { window.print(); };

    var vb = m.foot.querySelector('#inv-void');
    if (vb) vb.onclick = async function () {
      var reason = await UI.prompt({
        title: '作废结算单', label: '作废原因（必填）',
        hint: '作废后该就诊可修改治疗明细并重新开单，作废记录永久留痕。'
      });
      if (!reason) return;
      try {
        await API.post('/api/invoices/' + inv.invoice_id + '/void', { reason: reason });
        m.close();
        toast('结算单已作废');
        route();
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  /* =====================================================================
   * 患者档案
   * ===================================================================== */
  async function viewPatients() {
    var q = S.filters.patients.q;
    var data = await API.get('/api/patients?size=100' + (q ? '&q=' + encodeURIComponent(q) : ''));

    var rows = data.items.map(function (p) {
      return '<tr>' +
        '<td><b>' + esc(p.name) + '</b><div class="mini-note">' + esc(p.patient_id) + '</div></td>' +
        '<td>' + esc(p.phone) + (p.email ? '<div class="mini-note">' + esc(p.email) + '</div>' : '') + '</td>' +
        '<td>' + (p.date_of_birth ? esc(p.date_of_birth) : '—') + '</td>' +
        '<td>' + (p.allergies.length
          ? p.allergies.map(function (a) { return '<span class="tag red" style="background:var(--red-soft);color:#7d1d14;border-radius:6px;padding:1px 6px;font-size:11px">' + esc(a.allergy_name) + '</span>'; }).join(' ')
          : '<span class="faint">无记录</span>') + '</td>' +
        '<td class="right">' + num(p.visit_count) + '</td>' +
        '<td>' + (p.last_visit_date ? esc(p.last_visit_date) : '—') + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="btn sm" data-open-patient="' + p.patient_id + '">档案</button>' +
          '<button class="btn sm" data-edit-patient="' + p.patient_id + '">编辑</button>' +
        '</div></td></tr>';
    }).join('');

    return '' +
      '<div class="toolbar">' +
        '<div class="search">' + icon('search', 14) + '<input id="p-q" placeholder="姓名 / 手机号 / 邮箱" value="' + esc(q) + '"></div>' +
        '<div class="grow"></div>' +
        '<span class="pill grey">共 ' + num(data.total) + ' 位患者</span>' +
        '<button class="btn primary" id="btn-new-patient">' + icon('plus', 14) + ' 新建患者</button>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h2>患者档案</h2>' +
        '<div class="sub">过敏症随档案全局共享，就诊时强制提示</div></div></div>' +
        '<div class="card-body"><div class="table-wrap"><table class="tbl"><thead><tr>' +
          '<th>姓名</th><th>联系方式</th><th>出生日期</th><th>过敏症</th>' +
          '<th class="right" style="width:80px">就诊次数</th><th style="width:120px">最近就诊</th><th style="width:130px"></th>' +
        '</tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="empty">没有匹配的患者</td></tr>') + '</tbody></table></div></div></div>';
  }

  function afterPatients() {
    var q = document.getElementById('p-q');
    if (q) q.onkeydown = function (e) {
      if (e.key === 'Enter') { S.filters.patients.q = q.value.trim(); route(); }
    };
    document.getElementById('btn-new-patient').onclick = openPatientForm;
    document.querySelectorAll('[data-open-patient]').forEach(function (b) {
      b.onclick = function () { openPatient(b.dataset.openPatient); };
    });
    document.querySelectorAll('[data-edit-patient]').forEach(function (b) {
      b.onclick = async function () {
        var r = await API.get('/api/patients/' + b.dataset.editPatient);
        openPatientForm(r.patient);
      };
    });
  }

  async function openPatientForm(p) {
    p = p || {};
    var isEdit = !!p.patient_id;
    var m = UI.modal({
      title: isEdit ? '编辑患者档案' : '新建患者档案',
      subtitle: isEdit ? '修改手机号将同步患者端登录账号' : '建档后自动开通小程序账号（账号为手机号）',
      width: 620,
      body:
        '<div class="form-grid">' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">姓名 *</span>' +
            '<input class="control" id="p-name" value="' + esc(p.name || '') + '" style="width:100%"></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">手机号 *</span>' +
            '<input class="control" id="p-phone" value="' + esc(p.phone || '') + '" style="width:100%"></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">出生日期</span>' +
            '<input class="control" id="p-dob" type="date" value="' + esc(p.date_of_birth || '') + '" style="width:100%"></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">电子邮箱</span>' +
            '<input class="control" id="p-email" value="' + esc(p.email || '') + '" style="width:100%"></label>' +
          '<label class="field full"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">账单地址</span>' +
            '<input class="control" id="p-addr" value="' + esc(p.billing_address || '') + '" style="width:100%"></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">紧急联系人 *</span>' +
            '<input class="control" id="p-ec" value="' + esc(p.emergency_contact_name || '') + '" style="width:100%"></label>' +
          '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">紧急联系人电话 *</span>' +
            '<input class="control" id="p-ecp" value="' + esc(p.emergency_contact_phone || '') + '" style="width:100%"></label>' +
        '</div>',
      footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>' + (isEdit ? '保存' : '创建档案') + '</button>'
    });
    m.foot.querySelector('[data-no]').onclick = m.close;
    m.foot.querySelector('[data-yes]').onclick = async function () {
      var body = {
        name: m.body.querySelector('#p-name').value.trim(),
        phone: m.body.querySelector('#p-phone').value.trim(),
        date_of_birth: m.body.querySelector('#p-dob').value || null,
        email: m.body.querySelector('#p-email').value.trim() || null,
        billing_address: m.body.querySelector('#p-addr').value.trim() || null,
        emergency_contact_name: m.body.querySelector('#p-ec').value.trim(),
        emergency_contact_phone: m.body.querySelector('#p-ecp').value.trim()
      };
      if (!body.name || !body.phone) return toast('姓名与手机号为必填项', 'err');
      if (!body.emergency_contact_name || !body.emergency_contact_phone) return toast('请填写紧急联系人', 'err');
      try {
        if (isEdit) await API.put('/api/patients/' + p.patient_id, body);
        else {
          var r = await API.post('/api/patients', body);
          if (r.login_account) toast('已创建档案，小程序账号：' + r.login_account);
          else toast('患者档案已创建');
        }
        m.close();
        route();
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  async function openPatient(id) {
    var m = UI.modal({ title: '患者档案', width: 700, body: UI.loading() });
    var r;
    try { r = await API.get('/api/patients/' + id); } catch (e) {
      m.setBody('<div class="alert">' + icon('alert', 16) + esc(e.message) + '</div>');
      return;
    }
    var p = r.patient;

    function paint() {
      var allergyTags = p.allergies.length
        ? p.allergies.map(function (a) {
          return '<span class="tag" style="background:var(--red-soft);color:#7d1d14;border-radius:6px;padding:2px 8px;font-size:11.5px;margin-right:6px">' +
            esc(a.allergy_name) + ' <b data-del-allergy="' + a.allergy_id + '" style="cursor:pointer;opacity:.6">×</b></span>';
        }).join('')
        : '<span class="faint">无过敏记录</span>';

      var visits = r.visits.map(function (v) {
        var status = v.cancelled ? '已取消' : v.attended ? '已到诊' : '未到诊';
        return '<tr><td class="nowrap">' + esc(v.visit_date) + ' ' + esc(v.visit_time) + '</td>' +
          '<td>' + esc(v.dentist_name) + '<div class="mini-note">' + esc(v.clinic_name) + '</div></td>' +
          '<td>' + status + '</td><td class="right">' + money(v.amount) + '</td></tr>';
      }).join('');

      m.setBody(
        '<div style="display:flex;gap:12px;align-items:center;margin-bottom:14px">' +
          '<div class="avatar" style="width:42px;height:42px">' + esc(p.name.slice(0, 1)) + '</div>' +
          '<div><b style="font-size:16px">' + esc(p.name) + '</b>' +
            '<div class="mini-note">' + esc(p.phone) + (p.email ? ' · ' + esc(p.email) : '') + '</div></div>' +
          '<div style="margin-left:auto"><button class="btn sm" id="pt-edit">编辑档案</button></div>' +
        '</div>' +
        '<dl class="dl" style="margin-bottom:14px">' +
          '<dt>出生日期</dt><dd>' + esc(p.date_of_birth || '—') + '</dd>' +
          '<dt>账单地址</dt><dd>' + esc(p.billing_address || '—') + '</dd>' +
          '<dt>紧急联系人</dt><dd>' + esc(p.emergency_contact_name) + ' · ' + esc(p.emergency_contact_phone) + '</dd>' +
        '</dl>' +
        '<div class="section-title">过敏症记录</div>' +
        '<div style="margin-bottom:10px">' + allergyTags + '</div>' +
        '<div class="line-form" style="margin-bottom:6px">' +
          '<div class="field grow"><span style="display:block;font-size:12px;color:#3d4854;margin-bottom:5px">新增过敏症</span>' +
            '<select class="control" id="al-select" style="width:100%">' +
              S.camps.allergies.map(function (a) { return '<option value="' + a.allergy_id + '">' + esc(a.allergy_name) + '</option>'; }).join('') +
            '</select></div>' +
          '<button class="btn" id="al-add">添加</button>' +
        '</div>' +
        '<div class="section-title">最近就诊</div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>时间</th><th>牙医 / 诊所</th><th>状态</th><th class="right">金额</th></tr></thead>' +
          '<tbody>' + (visits || '<tr><td colspan="4" class="empty">暂无就诊记录</td></tr>') + '</tbody></table></div>'
      );

      m.setFoot('<button class="btn" data-no2>关闭</button><button class="btn primary" id="pt-newvisit">为其预约</button>');
      m.foot.querySelector('[data-no2]').onclick = m.close;
      m.foot.querySelector('#pt-newvisit').onclick = function () { m.close(); openNewVisit(); };
      m.body.querySelector('#pt-edit').onclick = function () { m.close(); openPatientForm(p); };

      m.body.querySelector('#al-add').onclick = async function () {
        var aid = Number(m.body.querySelector('#al-select').value);
        try {
          await API.post('/api/patients/' + p.patient_id + '/allergies', { allergy_id: aid });
          var fresh = await API.get('/api/patients/' + p.patient_id);
          p = fresh.patient; r.visits = fresh.visits;
          paint();
          toast('已记录过敏症');
        } catch (e) { toast(e.message, 'err'); }
      };
      m.body.querySelectorAll('[data-del-allergy]').forEach(function (b) {
        b.onclick = async function () {
          try {
            await API.del('/api/patients/' + p.patient_id + '/allergies/' + b.dataset.delAllergy);
            var fresh = await API.get('/api/patients/' + p.patient_id);
            p = fresh.patient; r.visits = fresh.visits;
            paint();
            toast('已移除');
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }
    paint();
  }

  /* =====================================================================
   * 牙医与资格
   * ===================================================================== */
  async function viewDentists() {
    var isAdmin = S.user.role === 'admin';
    var rows = S.camps.dentists.map(function (d) {
      return '<tr>' +
        '<td><b>' + esc(d.name) + '</b>' + (d.is_partner ? ' <span class="pill amber">合伙人</span>' : '') +
          '<div class="mini-note">ID ' + d.dentist_id + '</div></td>' +
        '<td>' + esc(d.phone) + (d.email ? '<div class="mini-note">' + esc(d.email) + '</div>' : '') + '</td>' +
        '<td>' + (d.date_of_birth ? esc(d.date_of_birth) : '—') + '</td>' +
        '<td>' + (d.qualifications.length
          ? d.qualifications.map(function (q) {
            return '<span class="tag" style="background:var(--brand-soft);color:var(--brand-ink);border-radius:6px;padding:1px 7px;font-size:11px">' +
              esc(q.qualification_name) + '</span>';
          }).join(' ') : '<span class="faint">未分配</span>') + '</td>' +
        '<td class="right">' + num(d.visit_count) + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="btn sm" data-quals="' + d.dentist_id + '">资格证书</button>' +
          (isAdmin ? '<button class="btn sm" data-edit-dentist="' + d.dentist_id + '">编辑</button>' : '') +
        '</div></td></tr>';
    }).join('');

    return '' +
      '<div class="toolbar">' +
        '<span class="pill grey">' + S.camps.dentists.length + ' 位牙医 · ' + S.camps.qualifications.length + ' 类资格证书</span>' +
        '<div class="grow"></div>' +
        (isAdmin ? '<button class="btn primary" id="btn-new-dentist">' + icon('plus', 14) + ' 新增牙医</button>' : '') +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h2>牙医信息与资格证书</h2>' +
        '<div class="sub">一位牙医可持有多项资格，一项资格可由多位牙医共有（多对多）</div></div></div>' +
        '<div class="card-body"><div class="table-wrap"><table class="tbl"><thead><tr>' +
          '<th>姓名</th><th>联系方式</th><th>出生日期</th><th>资格证书</th>' +
          '<th class="right" style="width:90px">接诊量</th><th style="width:160px"></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div></div></div>' +
      '<p class="mini-note" style="margin-top:10px">资格证书用于预约时按资质匹配牙医；分配与解除仅总部管理员可操作。</p>';
  }

  function afterDentists() {
    if (S.user.role === 'admin') {
      var nb = document.getElementById('btn-new-dentist');
      if (nb) nb.onclick = function () { openDentistForm(); };
      document.querySelectorAll('[data-edit-dentist]').forEach(function (b) {
        b.onclick = function () {
          var d = S.camps.dentists.filter(function (x) { return String(x.dentist_id) === b.dataset.editDentist; })[0];
          openDentistForm(d);
        };
      });
    }
    document.querySelectorAll('[data-quals]').forEach(function (b) {
      b.onclick = function () { openQuals(Number(b.dataset.quals)); };
    });
  }

  function openDentistForm(d) {
    d = d || {};
    var isEdit = !!d.dentist_id;
    var m = UI.modal({
      title: isEdit ? '编辑牙医' : '新增牙医',
      width: 560,
      body: '<div class="form-grid">' +
        '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">姓名 *</span>' +
          '<input class="control" id="d-name" value="' + esc(d.name || '') + '" style="width:100%"></label>' +
        '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">电话 *</span>' +
          '<input class="control" id="d-phone" value="' + esc(d.phone || '') + '" style="width:100%"></label>' +
        '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">出生日期</span>' +
          '<input class="control" id="d-dob" type="date" value="' + esc(d.date_of_birth || '') + '" style="width:100%"></label>' +
        '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">电子邮箱</span>' +
          '<input class="control" id="d-email" value="' + esc(d.email || '') + '" style="width:100%"></label>' +
        '<label class="field full"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">家庭住址</span>' +
          '<input class="control" id="d-addr" value="' + esc(d.home_address || '') + '" style="width:100%"></label>' +
        '<label class="field full" style="display:flex;gap:8px;align-items:center">' +
          '<input type="checkbox" id="d-partner"' + (d.is_partner ? ' checked' : '') + '><span style="font-size:12.5px">合伙人（参与年度利润分配）</span></label>' +
      '</div>',
      footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>保存</button>'
    });
    m.foot.querySelector('[data-no]').onclick = m.close;
    m.foot.querySelector('[data-yes]').onclick = async function () {
      var body = {
        name: m.body.querySelector('#d-name').value.trim(),
        phone: m.body.querySelector('#d-phone').value.trim(),
        date_of_birth: m.body.querySelector('#d-dob').value || null,
        email: m.body.querySelector('#d-email').value.trim() || null,
        home_address: m.body.querySelector('#d-addr').value.trim() || null,
        is_partner: m.body.querySelector('#d-partner').checked
      };
      if (!body.name || !body.phone) return toast('姓名与电话为必填项', 'err');
      try {
        if (isEdit) await API.put('/api/dentists/' + d.dentist_id, body);
        else await API.post('/api/dentists', body);
        S.camps.dentists = (await API.get('/api/dentists')).items;
        m.close(); route(); toast('已保存');
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  async function openQuals(dentistId) {
    var d = S.camps.dentists.filter(function (x) { return x.dentist_id === dentistId; })[0];
    var quals;
    try { quals = (await API.get('/api/qualifications')).items; } catch (e) { toast(e.message, 'err'); return; }
    S.camps.qualifications = quals;

    var held = d.qualifications.map(function (q) { return q.qualification_id; });
    var free = quals.filter(function (q) { return held.indexOf(q.qualification_id) < 0; });
    var isAdmin = S.user.role === 'admin';

    var m = UI.modal({
      title: d.name + ' · 资格证书',
      subtitle: '分配后即可用于预约排班时的资质匹配',
      width: 560,
      body:
        '<div class="section-title">已持有</div>' +
        (d.qualifications.length ? d.qualifications.map(function (q) {
          return '<div class="q-row"><div class="q-main"><b>' + esc(q.qualification_name) + '</b>' +
            '<span>分配日期 ' + esc(q.assigned_date || '—') + '</span></div>' +
            (isAdmin ? '<button class="btn sm danger" data-unassign="' + q.qualification_id + '">解除</button>' : '') + '</div>';
        }).join('') : '<p class="mini-note">尚未分配任何资格证书</p>') +
        (isAdmin && free.length
          ? '<div class="section-title">可分配</div><div class="line-form">' +
              '<div class="field grow"><select class="control" id="q-select" style="width:100%">' +
                free.map(function (q) { return '<option value="' + q.qualification_id + '">' + esc(q.qualification_name) + '</option>'; }).join('') +
              '</select></div><button class="btn primary" id="q-add">分配</button></div>' : ''),
      footer: '<button class="btn" data-no>关闭</button>'
    });
    m.foot.querySelector('[data-no]').onclick = m.close;

    var add = m.body.querySelector('#q-add');
    if (add) add.onclick = async function () {
      try {
        await API.post('/api/dentists/' + dentistId + '/qualifications', {
          qualification_id: Number(m.body.querySelector('#q-select').value)
        });
        S.camps.dentists = (await API.get('/api/dentists')).items;
        m.close(); route(); toast('资格证书已分配');
      } catch (e) { toast(e.message, 'err'); }
    };
    m.body.querySelectorAll('[data-unassign]').forEach(function (b) {
      b.onclick = async function () {
        var ok = await UI.confirm('解除该资格证书？解除后该牙医不再具备此资质。', { danger: true, okText: '解除' });
        if (!ok) return;
        try {
          await API.del('/api/dentists/' + dentistId + '/qualifications/' + b.dataset.unassign);
          S.camps.dentists = (await API.get('/api/dentists')).items;
          m.close(); route(); toast('已解除');
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  }

  /* =====================================================================
   * 治疗项目
   * ===================================================================== */
  async function viewTreatments() {
    var isAdmin = S.user.role === 'admin';
    var rows = S.camps.treatments.map(function (t) {
      return '<tr><td><b>' + esc(t.treatment_name) + '</b></td>' +
        '<td class="right"><b>' + money(t.standard_unit_price) + '</b></td>' +
        '<td class="right">' + num(t.used_count) + '</td>' +
        '<td><div class="row-actions">' +
          (isAdmin ? '<button class="btn sm" data-edit-t="' + t.treatment_id + '">调价 / 改名</button>' : '') +
        '</div></td></tr>';
    }).join('');

    return '' +
      '<div class="toolbar">' +
        '<span class="pill grey">' + S.camps.treatments.length + ' 个项目</span>' +
        '<div class="grow"></div>' +
        (isAdmin ? '<button class="btn primary" id="btn-new-t">' + icon('plus', 14) + ' 新增项目</button>' : '') +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h2>治疗项目与标准单位价格</h2>' +
        '<div class="sub">调价只影响此后录入的明细，历史单据保留计价时点的单价快照</div></div></div>' +
        '<div class="card-body"><div class="table-wrap"><table class="tbl"><thead><tr>' +
          '<th>治疗项目</th><th class="right" style="width:140px">标准单位价格</th>' +
          '<th class="right" style="width:120px">已使用明细</th><th style="width:140px"></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div></div></div>';
  }

  function afterTreatments() {
    var nb = document.getElementById('btn-new-t');
    if (nb) nb.onclick = function () { openTreatmentForm(); };
    document.querySelectorAll('[data-edit-t]').forEach(function (b) {
      b.onclick = function () {
        var t = S.camps.treatments.filter(function (x) { return String(x.treatment_id) === b.dataset.editT; })[0];
        openTreatmentForm(t);
      };
    });
  }

  function openTreatmentForm(t) {
    t = t || {};
    var isEdit = !!t.treatment_id;
    var m = UI.modal({
      title: isEdit ? '调整治疗项目' : '新增治疗项目',
      width: 460,
      body: '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">项目名称 *</span>' +
          '<input class="control" id="t-name" value="' + esc(t.treatment_name || '') + '" style="width:100%"></label>' +
        '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">标准单位价格（元）*</span>' +
          '<input class="control" id="t-price" type="number" min="0" step="1" value="' + (t.standard_unit_price || '') + '" style="width:100%"></label>' +
        (isEdit ? '<p class="mini-note">已有 ' + num(t.used_count) + ' 条历史明细，其单价快照不受本次调价影响。</p>' : ''),
      footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>保存</button>'
    });
    m.foot.querySelector('[data-no]').onclick = m.close;
    m.foot.querySelector('[data-yes]').onclick = async function () {
      var body = {
        treatment_name: m.body.querySelector('#t-name').value.trim(),
        standard_unit_price: Number(m.body.querySelector('#t-price').value)
      };
      if (!body.treatment_name) return toast('请填写项目名称', 'err');
      if (!(body.standard_unit_price >= 0)) return toast('请输入有效价格', 'err');
      try {
        if (isEdit) await API.put('/api/treatments/' + t.treatment_id, body);
        else await API.post('/api/treatments', body);
        S.camps.treatments = (await API.get('/api/treatments')).items;
        m.close(); route(); toast('已保存');
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  /* =====================================================================
   * 诊所
   * ===================================================================== */
  async function viewClinics() {
    var isAdmin = S.user.role === 'admin';
    var data = await API.get('/api/clinics');
    var cards = data.items.map(function (c) {
      return '<div class="card"><div class="clinic-card">' +
        '<div class="top"><div><h3>' + esc(c.clinic_name) + '</h3>' +
          '<div class="addr">' + esc(c.postal_address) + '</div></div>' +
          (isAdmin ? '<button class="btn sm" data-edit-clinic="' + c.clinic_id + '">编辑</button>' : '') + '</div>' +
        '<div class="clinic-stats">' +
          '<div><span>主管</span><b style="font-size:13px">' + esc(c.supervisor_name) + '</b></div>' +
          '<div><span>面积</span><b>' + (c.area_m2 ? c.area_m2 + ' ㎡' : '—') + '</b></div>' +
          '<div><span>就诊量</span><b>' + num(c.visit_count) + '</b></div>' +
        '</div>' +
        '<div class="mini-note">' + icon('phone', 12) + ' ' + esc(c.phone) + (c.email ? ' · ' + esc(c.email) : '') + '</div>' +
      '</div></div>';
    }).join('');

    return '<div class="grid-2">' + cards + '</div>' +
      '<p class="mini-note" style="margin-top:10px">诊所信息由总部统一维护；更换主管后原主管账号的诊所范围需由总部同步调整。</p>';
  }

  function afterClinics() {
    document.querySelectorAll('[data-edit-clinic]').forEach(function (b) {
      b.onclick = function () {
        var c = S.camps.clinics.filter(function (x) { return String(x.clinic_id) === b.dataset.editClinic; })[0];
        var m = UI.modal({
          title: '编辑诊所',
          width: 560,
          body: '<div class="form-grid">' +
            '<label class="field full"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">诊所名称 *</span>' +
              '<input class="control" id="c-name" value="' + esc(c.clinic_name) + '" style="width:100%"></label>' +
            '<label class="field full"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">邮政地址 *</span>' +
              '<input class="control" id="c-addr" value="' + esc(c.postal_address) + '" style="width:100%"></label>' +
            '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">主管姓名 *</span>' +
              '<input class="control" id="c-sup" value="' + esc(c.supervisor_name) + '" style="width:100%"></label>' +
            '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">电话 *</span>' +
              '<input class="control" id="c-phone" value="' + esc(c.phone) + '" style="width:100%"></label>' +
            '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">邮箱</span>' +
              '<input class="control" id="c-email" value="' + esc(c.email || '') + '" style="width:100%"></label>' +
            '<label class="field"><span style="display:block;font-size:12.5px;color:#3d4854;margin-bottom:6px">办公面积（㎡）</span>' +
              '<input class="control" id="c-area" type="number" value="' + (c.area_m2 || '') + '" style="width:100%"></label>' +
          '</div>',
          footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>保存</button>'
        });
        m.foot.querySelector('[data-no]').onclick = m.close;
        m.foot.querySelector('[data-yes]').onclick = async function () {
          try {
            await API.put('/api/clinics/' + c.clinic_id, {
              clinic_name: m.body.querySelector('#c-name').value.trim(),
              postal_address: m.body.querySelector('#c-addr').value.trim(),
              supervisor_name: m.body.querySelector('#c-sup').value.trim(),
              phone: m.body.querySelector('#c-phone').value.trim(),
              email: m.body.querySelector('#c-email').value.trim() || null,
              area_m2: m.body.querySelector('#c-area').value
            });
            S.camps.clinics = (await API.get('/api/clinics')).items;
            m.close(); route(); toast('已保存');
          } catch (e) { toast(e.message, 'err'); }
        };
      };
    });
  }

  /* =====================================================================
   * 季度业绩
   * ===================================================================== */
  async function viewPerformance() {
    var quarters = (await API.get('/api/performance/quarters')).quarters;
    var quarter = S.filters.quarter && quarters.indexOf(S.filters.quarter) >= 0 ? S.filters.quarter : quarters[0];
    S.filters.quarter = quarter;

    var d = await API.get('/api/performance?quarter=' + quarter);
    var rows = d.rows;
    if (S.user.role === 'dentist') {
      rows = rows.filter(function (r) { return r.dentist_id === S.user.dentist_id; });
    }
    var archivedQuarter = d.archived.length > 0;

    var body = rows.map(function (r, i) {
      return '<tr><td>' + (i + 1) + '</td>' +
        '<td><b>' + esc(r.dentist_name) + '</b></td>' +
        '<td class="right">' + num(r.invoice_count) + '</td>' +
        '<td class="right"><b>' + money(r.revenue) + '</b></td>' +
        '<td class="right">' + money(r.cost) + '</td>' +
        '<td class="right">' + money(r.operating_expense) + '</td>' +
        '<td class="right"><b>' + money(r.net_profit) + '</b></td>' +
        '<td class="right" style="color:var(--brand);font-weight:600">' + money(r.incentive) + '</td></tr>';
    }).join('');

    var totals = S.user.role === 'dentist'
      ? rows.reduce(function (a, r) {
        ['revenue', 'cost', 'operating_expense', 'net_profit', 'incentive'].forEach(function (k) { a[k] += r[k]; });
        return a;
      }, { revenue: 0, cost: 0, operating_expense: 0, net_profit: 0, incentive: 0 })
      : d.totals;

    return '' +
      '<div class="toolbar">' +
        '<select class="control" id="pf-quarter">' + quarters.map(function (q) {
          return '<option value="' + q + '"' + (q === quarter ? ' selected' : '') + '>' + q + (q === quarters[0] ? '（当前季度）' : '') + '</option>';
        }).join('') + '</select>' +
        (archivedQuarter ? '<span class="pill green">已归档</span>' : '<span class="pill amber">未归档</span>') +
        '<div class="grow"></div>' +
        '<span class="mini-note">成本率 ' + pct(d.ratio.cost, 0) + ' · 运营费率 ' + pct(d.ratio.operating, 0) +
          ' · 激励比例 ' + pct(d.ratio.incentive, 0) + '</span>' +
        (S.user.role === 'admin' ? '<button class="btn primary" id="pf-close">核算并归档</button>' : '') +
      '</div>' +
      '<div class="grid-4" style="margin-bottom:14px">' +
        '<div class="kpi"><div class="kpi-label">季度收入</div><div class="kpi-value">' + money(totals.revenue) + '</div>' +
          '<div class="kpi-foot">' + esc(quarter) + ' · ' + esc(d.range.from) + ' 至 ' + esc(d.range.to) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">医疗用品成本</div><div class="kpi-value">' + money(totals.cost) + '</div>' +
          '<div class="kpi-foot">按收入 ' + pct(d.ratio.cost, 0) + ' 计提</div></div>' +
        '<div class="kpi"><div class="kpi-label">运营费用</div><div class="kpi-value">' + money(totals.operating_expense) + '</div>' +
          '<div class="kpi-foot">按收入 ' + pct(d.ratio.operating, 0) + ' 分摊</div></div>' +
        '<div class="kpi"><div class="kpi-label">激励基金</div><div class="kpi-value" style="color:var(--brand)">' + money(totals.incentive) + '</div>' +
          '<div class="kpi-foot">净利润 ' + money(totals.net_profit) + ' × ' + pct(d.ratio.incentive, 0) + '</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h2>' + esc(quarter) + ' 牙医业绩</h2>' +
        '<div class="sub">口径：收入取已开结算单；净利润 = 收入 − 医疗用品成本 − 运营费用</div></div></div>' +
        '<div class="card-body"><div class="table-wrap"><table class="tbl"><thead><tr>' +
          '<th style="width:50px">#</th><th>牙医</th><th class="right" style="width:80px">结算单</th>' +
          '<th class="right" style="width:120px">收入</th><th class="right" style="width:120px">医疗用品成本</th>' +
          '<th class="right" style="width:110px">运营费用</th><th class="right" style="width:120px">净利润</th>' +
          '<th class="right" style="width:120px">激励基金</th>' +
        '</tr></thead><tbody>' + (body || '<tr><td colspan="8" class="empty">该季度暂无数据</td></tr>') +
        '<tr style="background:#fafbfc"><td></td><td><b>合计</b></td><td class="right">—</td>' +
          '<td class="right"><b>' + money(totals.revenue) + '</b></td>' +
          '<td class="right">' + money(totals.cost) + '</td>' +
          '<td class="right">' + money(totals.operating_expense) + '</td>' +
          '<td class="right"><b>' + money(totals.net_profit) + '</b></td>' +
          '<td class="right" style="color:var(--brand)"><b>' + money(totals.incentive) + '</b></td></tr>' +
        '</tbody></table></div></div></div>' +
      (archivedQuarter
        ? '<p class="mini-note" style="margin-top:10px">该季度已于 ' + esc(d.archived[0].closed_at || '—') +
          ' 归档，归档记录保存在 performance 表；重复核算会覆盖同期归档值。</p>'
        : '<p class="mini-note" style="margin-top:10px">当前为实时试算结果，尚未写入 performance 表。</p>');
  }

  function afterPerformance() {
    var sel = document.getElementById('pf-quarter');
    if (sel) sel.onchange = function () { S.filters.quarter = sel.value; route(); };
    var btn = document.getElementById('pf-close');
    if (btn) btn.onclick = async function () {
      var ok = await UI.confirm(
        '将按当前口径核算 ' + S.filters.quarter + ' 全体牙医业绩并写入 performance 表，重复执行会覆盖同期归档值。',
        { okText: '核算并归档' }
      );
      if (!ok) return;
      try {
        var r = await API.post('/api/performance/close', { quarter: S.filters.quarter });
        toast('已归档：新增 ' + r.created + ' 条，更新 ' + r.updated + ' 条');
        route();
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  /* =====================================================================
   * 视图注册
   * ===================================================================== */
  var VIEWS = {
    dashboard: viewDashboard,
    appointments: viewAppointments,
    invoices: viewInvoices,
    patients: viewPatients,
    dentists: viewDentists,
    treatments: viewTreatments,
    clinics: viewClinics,
    performance: viewPerformance
  };
  var AFTER = {
    appointments: afterAppointments,
    invoices: afterInvoices,
    patients: afterPatients,
    dentists: afterDentists,
    treatments: afterTreatments,
    clinics: afterClinics,
    performance: afterPerformance,
    dashboard: function () {
      var sel = document.getElementById('dash-clinic');
      if (sel) sel.onchange = function () { S.filters.dashboardClinic = sel.value; route(); };
      var rf = document.querySelector('[data-refresh]');
      if (rf) rf.onclick = function () { route(); };
      document.querySelectorAll('[data-attend]').forEach(function (b) {
        b.onclick = async function () {
          try {
            await API.patch('/api/visits/' + b.dataset.attend, { action: 'attend' });
            toast('已登记到诊');
            route();
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };

  document.addEventListener('DOMContentLoaded', boot);
})();
