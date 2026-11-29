'use strict';
/* 重建演示数据：node server/seed-reset.js */
const db = require('./db');
const seed = require('./seed');

(async () => {
  await db.init();
  const r = await seed.seed({ force: true });
  console.log('演示数据已重建：', r);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
