'use strict';
/* =========================================================================
 * 极简 HTTP 框架（零依赖）：路由、JSON 解析、静态文件、统一错误处理
 * ========================================================================= */
const http = require('http');
const fs = require('fs');
const path = require('path');

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'ERROR';
  }
}

const routes = [];

/* 把 /api/visits/:id 编译为正则 */
function compile(pattern) {
  const keys = [];
  const source = pattern.replace(/:[A-Za-z_][A-Za-z0-9_]*/g, (m) => {
    keys.push(m.slice(1));
    return '([^/]+)';
  });
  return { re: new RegExp('^' + source + '/?$'), keys };
}

function on(method, pattern, handler) {
  const { re, keys } = compile(pattern);
  routes.push({ method, re, keys, handler });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8'
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 2 * 1024 * 1024) {
        reject(new HttpError(413, '请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new HttpError(400, '请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store'
  });
  res.end(buf);
}

function serveStatic(req, res, rootDir, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  let file = path.join(rootDir, rel);
  if (!file.startsWith(rootDir)) {
    res.writeHead(403); res.end('Forbidden'); return true;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA 回退
    file = path.join(rootDir, 'index.html');
    if (!fs.existsSync(file)) return false;
  }
  const ext = path.extname(file).toLowerCase();
  const buf = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': buf.length,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
  });
  res.end(buf);
  return true;
}

function createServer({ webDir, authenticate }) {
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const pathname = u.pathname;

    /* 健康检查（部署探活用） */
    if (pathname === '/healthz') {
      sendJson(res, 200, { ok: true, uptime: Math.round(process.uptime()), time: new Date().toISOString() });
      return;
    }

    if (!pathname.startsWith('/api/')) {
      if (serveStatic(req, res, webDir, pathname)) return;
      sendJson(res, 404, { error: 'NOT_FOUND', message: '资源不存在' });
      return;
    }

    const route = routes.find((r) => r.method === req.method && r.re.test(pathname));
    if (!route) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: `接口不存在：${req.method} ${pathname}` });
      return;
    }

    const m = route.re.exec(pathname);
    const params = {};
    route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });

    const query = {};
    u.searchParams.forEach((v, k) => { query[k] = v; });

    try {
      const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) ? await readBody(req) : {};
      const ctx = { req, res, params, query, body, user: null };
      if (authenticate) {
        try { ctx.user = await authenticate(req); } catch (e) { ctx.user = null; }
      }
      const data = await route.handler(ctx);
      if (res.writableEnded) return;
      sendJson(res, 200, data === undefined ? { ok: true } : data);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) console.error('[api error]', req.method, pathname, e);
      sendJson(res, status, {
        error: e.code || (status >= 500 ? 'INTERNAL' : 'BAD_REQUEST'),
        message: e.message || '服务器内部错误'
      });
    }
  });
}

module.exports = { createServer, on, HttpError, sendJson };
