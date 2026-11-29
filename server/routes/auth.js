'use strict';
const { on, HttpError } = require('../http');
const db = require('../db');
const auth = require('../auth');

async function buildProfile(user) {
  const profile = {
    user_id: user.user_id,
    account: user.account,
    name: user.display_name,
    role: user.role,
    clinic_id: user.clinic_id,
    dentist_id: user.dentist_id,
    patient_id: user.patient_id
  };
  if (user.clinic_id) {
    profile.clinic = await db.get('SELECT clinic_id, clinic_name FROM clinic WHERE clinic_id = ?', [user.clinic_id]);
  }
  if (user.dentist_id) {
    profile.qualifications = await db.query(
      `SELECT q.qualification_id, q.qualification_name
         FROM dentist_qualification dq JOIN qualification q ON q.qualification_id = dq.qualification_id
        WHERE dq.dentist_id = ?`,
      [user.dentist_id]
    );
  }
  if (user.patient_id) {
    profile.patient = await db.get('SELECT * FROM patient WHERE patient_id = ?', [user.patient_id]);
  }
  return profile;
}

on('POST', '/api/auth/login', async (ctx) => {
  const account = String(ctx.body.account || '').trim();
  const password = String(ctx.body.password || '');
  if (!account || !password) throw new HttpError(400, '请输入账号与密码', 'INVALID_INPUT');

  const user = await db.get('SELECT * FROM sys_user WHERE account = ?', [account]);
  // 统一提示，避免暴露账号是否存在
  if (!user || !auth.verifyPassword(password, user.password_hash)) {
    throw new HttpError(401, '账号或密码不正确', 'BAD_CREDENTIALS');
  }
  if (!user.active) throw new HttpError(403, '该账号已停用，请联系管理员', 'DISABLED');

  return {
    token: auth.issueToken(user),
    user: await buildProfile(user)
  };
});

on('GET', '/api/auth/me', async (ctx) => {
  const user = auth.requireAuth(ctx);
  return { user: await buildProfile(user) };
});

on('POST', '/api/auth/password', async (ctx) => {
  const user = auth.requireAuth(ctx);
  const { old_password, new_password } = ctx.body;
  if (!new_password || String(new_password).length < 6) {
    throw new HttpError(400, '新密码至少 6 位', 'WEAK_PASSWORD');
  }
  const row = await db.get('SELECT password_hash FROM sys_user WHERE user_id = ?', [user.user_id]);
  if (!auth.verifyPassword(old_password || '', row.password_hash)) {
    throw new HttpError(400, '原密码不正确', 'BAD_CREDENTIALS');
  }
  await db.update('sys_user', 'user_id', user.user_id, { password_hash: auth.hashPassword(new_password) });
  return { ok: true };
});

module.exports = { buildProfile };
