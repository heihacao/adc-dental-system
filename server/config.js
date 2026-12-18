'use strict';
/* =========================================================================
 * ADC 牙科连锁管理系统 · 服务端配置
 * 部署相关信息（域名、服务器、数据库地址）由 .env 注入，仓库内已预填正式域名。
 * 未填写时使用本地开发默认值，保证开箱即跑。
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');

/* 极简 .env 解析（不引入 dotenv 依赖） */
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  text.split(/\r?\n/).forEach((line) => {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) return;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  });
}
loadEnv(path.join(__dirname, '.env'));

const env = process.env;

/* 数据目录 */
const DATA_DIR = path.resolve(ROOT, env.DATA_DIR || 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

/* JWT 密钥：留空时自动生成并落盘，避免每次重启令牌失效 */
function resolveSecret() {
  if (env.JWT_SECRET && env.JWT_SECRET.trim()) return env.JWT_SECRET.trim();
  const f = path.join(DATA_DIR, '.secret');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
}

const config = {
  root: ROOT,
  dataDir: DATA_DIR,

  server: {
    host: env.HOST || '0.0.0.0',
    port: Number(env.PORT || 3700),
    // 对外域名：由 .env 注入（仓库模板已预填 https://huanghuacaihub.cn）
    publicBaseUrl: env.PUBLIC_BASE_URL || '',
    // 小程序 / 前端调用的 API 域名：由 .env 注入（仓库模板已预填 huanghuacaihub.cn）
    apiDomain: env.API_DOMAIN || '',
    corsOrigin: env.CORS_ORIGIN || '*'
  },

  db: {
    // sqlite | mysql
    driver: (env.DB_DRIVER || 'sqlite').toLowerCase(),
    sqliteFile: path.resolve(DATA_DIR, env.SQLITE_FILE || 'adc.db'),
    // 以下四项由 .env 注入；默认 sqlite 时无需填写，切换 MySQL 时填写
    host: env.DB_HOST || '',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || '',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || '',
    connectionLimit: Number(env.DB_POOL || 10)
  },

  auth: {
    secret: resolveSecret(),
    ttlHours: Number(env.TOKEN_TTL_HOURS || 12),
    // 演示口令；正式上线请改为强口令并在首次登录后强制修改
    demoPassword: env.DEMO_PASSWORD || '123456'
  },

  business: {
    // 业绩核算口径（对应报告表 1-8 业务规则）
    costRatio: Number(env.COST_RATIO || 0.32),        // 医疗用品成本 = 收入 × 32%
    operatingRatio: Number(env.OPERATING_RATIO || 0.12), // 运营费用 = 收入 × 12%
    incentiveRatio: Number(env.INCENTIVE_RATIO || 0.10), // 激励基金 = 净利润 × 10%
    openHour: 9,
    closeHour: 18,
    slotMinutes: 30
  }
};

module.exports = config;
