/* =========================================================================
 * API 客户端：统一令牌、错误处理与 401 回登录
 * ========================================================================= */
(function () {
  'use strict';

  var BASE = (window.ADC_CONFIG && window.ADC_CONFIG.API_BASE) || '';
  var KEY = 'adc_token';
  var USER_KEY = 'adc_user';

  function getToken() { return localStorage.getItem(KEY) || ''; }
  function setToken(t) {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  }
  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; }
  }
  function setUser(u) {
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_KEY);
  }

  async function request(method, path, body) {
    var headers = { 'Content-Type': 'application/json' };
    var token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    var res;
    try {
      res = await fetch(BASE + path, {
        method: method,
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) {
      throw new Error('无法连接服务器，请确认服务已启动');
    }

    var data = null;
    try { data = await res.json(); } catch (e) { /* empty */ }

    if (res.status === 401 && path !== '/api/auth/login') {
      setToken('');
      setUser(null);
      window.dispatchEvent(new CustomEvent('adc:unauthorized'));
      throw new Error((data && data.message) || '登录已失效，请重新登录');
    }
    if (!res.ok) {
      var err = new Error((data && data.message) || ('请求失败（' + res.status + '）'));
      err.code = data && data.error;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  window.API = {
    get: function (p) { return request('GET', p); },
    post: function (p, b) { return request('POST', p, b); },
    put: function (p, b) { return request('PUT', p, b); },
    patch: function (p, b) { return request('PATCH', p, b); },
    del: function (p) { return request('DELETE', p); },
    getToken: getToken,
    setToken: setToken,
    setUser: setUser,
    getUser: getUser,
    base: BASE
  };
})();
