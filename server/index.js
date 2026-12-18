'use strict';
/* =========================================================================
 * ADC 牙科连锁管理系统 · 服务入口
 * 启动：node server/index.js           （默认 sqlite，开箱即跑）
 *      npm run seed:reset             （重建演示数据）
 * ========================================================================= */
const path = require('path');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');
const seed = require('./seed');
const { createServer, on } = require('./http');

async function main() {
  const t0 = Date.now();
  const conn = await db.init();
  const result = await seed.seed();

  /* 路由注册（按模块拆分） */
  require('./routes/auth');
  require('./routes/master');
  require('./routes/patients');
  require('./routes/visits');
  require('./routes/invoices');
  require('./routes/analytics');
  require('./routes/portal');

  /* 公共元信息：小程序/前端可据此显示营业时段与核算口径 */
  on('GET', '/api/meta', async () => ({
    system: 'ADC 安德烈牙科连锁管理系统',
    version: '1.0.0',
    business_hours: {
      open: config.business.openHour,
      close: config.business.closeHour,
      slot_minutes: config.business.slotMinutes
    },
    ratios: {
      cost: config.business.costRatio,
      operating: config.business.operatingRatio,
      incentive: config.business.incentiveRatio
    },
    api_domain: config.server.apiDomain || '',
    public_base_url: config.server.publicBaseUrl || ''
  }));

  const server = createServer({
    webDir: path.join(config.root, 'web'),
    authenticate: auth.currentUser
  });

  server.listen(config.server.port, config.server.host, () => {
    const line = '─'.repeat(64);
    console.log(line);
    console.log('  ADC 牙科连锁管理系统 · 服务已启动');
    console.log(line);
    console.log(`  本地访问     http://127.0.0.1:${config.server.port}`);
    console.log(`  数据库       ${conn.driver}${conn.file ? '  ' + conn.file : ''}`);
    console.log(`  对外域名     ${config.server.publicBaseUrl || '(未配置，部署时在 .env 填写 PUBLIC_BASE_URL)'}`);
    console.log(`  API 域名     ${config.server.apiDomain || '(未配置，小程序上线前在 .env 填写 API_DOMAIN)'}`);
    if (result.seeded) {
      console.log(`  演示数据     诊所 ${result.clinics} / 牙医 ${result.dentists} / 患者 ${result.patients} / 就诊 ${result.visits} / 结算单 ${result.invoices}`);
      console.log(`  演示账号     admin · manager · reception · dentist（密码 ${config.auth.demoPassword}）`);
      console.log(`  患者账号     13810000000 起，密码 ${config.auth.demoPassword}`);
    } else {
      const d = result.demo || { pending: 0, future: 0 };
      console.log(`  演示数据     已存在，已校准今日待接诊 ${d.pending} 个 / 未来预约 ${d.future} 个（如需重建：npm run seed:reset）`);
    }
    console.log(`  启动耗时     ${Date.now() - t0} ms`);
    console.log(line);
  });

  const shutdown = () => {
    console.log('\n正在关闭服务…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('启动失败:', e);
  process.exit(1);
});
