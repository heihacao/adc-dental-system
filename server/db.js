'use strict';
/* =========================================================================
 * 数据访问层（数据映射器的落地实现）
 * - 默认 sqlite：零依赖、开箱即跑，便于验收演示
 * - 可切换 mysql：生产环境用，连接信息全部由 .env 注入（当前留空）
 * 上层只依赖 query/get/run/insert/tx 五个方法，切换数据库不影响业务代码。
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const config = require('./config');

let driver = null;   // 'sqlite' | 'mysql'
let sqlite = null;
let pool = null;

/* SQLite 不支持布尔类型，统一转 0/1 */
function normalize(params) {
  return (params || []).map((v) => {
    if (v === true) return 1;
    if (v === false) return 0;
    if (v === undefined) return null;
    return v;
  });
}

async function init() {
  if (config.db.driver === 'mysql') {
    let mysql;
    try {
      mysql = require('mysql2/promise');
    } catch (e) {
      throw new Error('已选择 mysql 驱动，但未安装依赖：请在 adc-full 目录执行 npm install mysql2');
    }
    pool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      waitForConnections: true,
      connectionLimit: config.db.connectionLimit,
      charset: 'utf8mb4',
      dateStrings: true
    });
    await pool.query('SELECT 1');
    driver = 'mysql';
    await ensureSchema();
    return { driver, file: `${config.db.host}/${config.db.database}` };
  }

  const { DatabaseSync } = require('node:sqlite');
  sqlite = new DatabaseSync(config.db.sqliteFile);
  sqlite.exec('PRAGMA journal_mode = WAL');
  sqlite.exec('PRAGMA foreign_keys = ON');
  driver = 'sqlite';
  await ensureSchema();
  return { driver, file: config.db.sqliteFile };
}

async function ensureSchema() {
  const file = path.join(config.root, 'sql', driver === 'mysql' ? 'schema.mysql.sql' : 'schema.sqlite.sql');
  const sql = fs.readFileSync(file, 'utf8');
  const statements = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.replace(/^\s*(--[^\n]*\n)+/gm, '').trim())
    .filter(Boolean);
  for (const st of statements) {
    if (driver === 'sqlite') sqlite.exec(st);
    else await pool.query(st);
  }
}

async function query(sql, params) {
  if (driver === 'sqlite') {
    const st = sqlite.prepare(sql);
    return st.all(...normalize(params));
  }
  const [rows] = await pool.query(sql, normalize(params));
  return rows;
}

async function get(sql, params) {
  const rows = await query(sql, params);
  return rows && rows.length ? rows[0] : null;
}

async function run(sql, params) {
  if (driver === 'sqlite') {
    const st = sqlite.prepare(sql);
    const r = st.run(...normalize(params));
    return { changes: Number(r.changes || 0), lastId: Number(r.lastInsertRowid || 0) };
  }
  const [r] = await pool.query(sql, normalize(params));
  return { changes: r.affectedRows || 0, lastId: r.insertId || 0 };
}

/* 按对象插入，自动过滤 undefined；返回自增主键 */
async function insert(table, obj) {
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined);
  const cols = keys.join(', ');
  const marks = keys.map(() => '?').join(', ');
  const r = await run(`INSERT INTO ${table} (${cols}) VALUES (${marks})`, keys.map((k) => obj[k]));
  return r.lastId;
}

async function update(table, idField, id, obj) {
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined);
  if (!keys.length) return 0;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  const r = await run(`UPDATE ${table} SET ${sets} WHERE ${idField} = ?`, [...keys.map((k) => obj[k]), id]);
  return r.changes;
}

/* 事务：fn 内部使用同一连接 */
async function tx(fn) {
  if (driver === 'sqlite') {
    sqlite.exec('BEGIN');
    try {
      const out = await fn();
      sqlite.exec('COMMIT');
      return out;
    } catch (e) {
      try { sqlite.exec('ROLLBACK'); } catch (_) { /* ignore */ }
      throw e;
    }
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn();
    await conn.commit();
    return out;
  } catch (e) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    throw e;
  } finally {
    conn.release();
  }
}

function isUniqueError(e) {
  return e && (e.code === 'ER_DUP_ENTRY' || /UNIQUE constraint failed/i.test(e.message || ''));
}

module.exports = { init, query, get, run, insert, update, tx, isUniqueError, get driver() { return driver; } };
