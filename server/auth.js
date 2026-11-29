'use strict';
/* =========================================================================
 * 认证与授权
 * - 口令：scrypt + 随机盐（不保存明文，不用可逆加密）
 * - 令牌：HMAC-SHA256 签名的自包含令牌，无需引入 JWT 库
 * - 权限：五种角色（reception/dentist/manager/admin/patient），按诊所与本人范围收敛
 * ========================================================================= */
const crypto = require('crypto');
const config = require('./config');
const db = require('./db');
const { HttpError } = require('./http');

const ROLES = ['reception', 'dentist', 'manager', 'admin', 'patient'];

function hashPassword(pwd) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pwd), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(pwd, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, salt, hash] = stored.split('$');
  const calc = crypto.scryptSync(String(pwd), salt, 64);
  const target = Buffer.from(hash, 'hex');
  if (calc.length !== target.length) return false;
  return crypto.timingSafeEqual(calc, target);
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sign(input) {
  return b64url(crypto.createHmac('sha256', config.auth.secret).update(input).digest());
}

function issueToken(user) {
  const payload = {
    sub: user.user_id,
    role: user.role,
    name: user.display_name,
    exp: Date.now() + config.auth.ttlHours * 3600 * 1000
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

function parseToken(token) {
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const expect = sign(body);
  if (sig.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch (e) {
    return null;
  }
  if (!payload.exp || payload.exp < Date.now()) return null;
  return payload;
}

function tokenFrom(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return '';
}

/* 解析当前用户；每次请求回库校验，保证禁用/改角色立即生效 */
async function currentUser(req) {
  const token = tokenFrom(req);
  if (!token) return null;
  const payload = parseToken(token);
  if (!payload) return null;
  const user = await db.get(
    `SELECT user_id, account, display_name, role, clinic_id, dentist_id, patient_id, active
       FROM sys_user WHERE user_id = ?`,
    [payload.sub]
  );
  if (!user || !user.active) return null;
  return user;
}

function requireAuth(ctx) {
  if (!ctx.user) throw new HttpError(401, '请先登录', 'UNAUTHORIZED');
  return ctx.user;
}

function requireRole(ctx, roles) {
  const user = requireAuth(ctx);
  if (!roles.includes(user.role)) {
    throw new HttpError(403, '当前角色无权执行该操作', 'FORBIDDEN');
  }
  return user;
}

/* 数据范围：总部管理员看全部；主管/前台看本诊所；牙医看本人；患者看本人 */
function clinicScope(user, requested) {
  if (user.role === 'admin') return requested ? Number(requested) : null;
  if (user.role === 'patient' || user.role === 'dentist') return requested ? Number(requested) : null;
  return user.clinic_id ? Number(user.clinic_id) : null;
}

function assertClinic(user, clinicId) {
  if (user.role === 'admin') return;
  if (user.clinic_id && Number(clinicId) !== Number(user.clinic_id)) {
    throw new HttpError(403, '只能操作本诊所的数据', 'OUT_OF_SCOPE');
  }
}

module.exports = {
  ROLES, hashPassword, verifyPassword, issueToken, parseToken,
  currentUser, requireAuth, requireRole, clinicScope, assertClinic
};
