# ADC 安德鲁牙科连锁管理系统（系统 + 微信小程序）

依据《ADC 牙科连锁管理系统分析与设计》报告实现的全栈工程：

- **服务端**：Node.js 零依赖（内置 `node:sqlite`），可选切换 MySQL
- **Web 管理端**：前台预约员 / 牙医 / 诊所主管 / 总部管理员四类角色
- **微信小程序**：患者端（登录、预约挂号、我的就诊、结算单、个人档案）
- **域名**：`huanghuacaihub.cn`（备案已通过、已解析、已启用 HTTPS，正式上线）；**服务器实例**：`b0922dce065445a1b53eeefbefe16337`
- **HTTPS 证书**：Let's Encrypt 免费证书，由服务器 acme.sh 自动签发与续期（webroot 模式，每天检查，到期自动续）
- **备案材料**：见 `beian/` 目录（总览、预填表、责任书、小程序备案步骤、HTTPS 部署清单）

## 在线地址

| 入口 | 地址 |
|---|---|
| Web 管理端 | **https://huanghuacaihub.cn**（已上线，HTTP 自动跳 HTTPS，主域名与 www 均可访问） |
| 健康检查 | https://huanghuacaihub.cn/healthz |
| 小程序 | 微信搜索「皓齿预约助手」（发布后） |
| 小程序体验版 | 微信扫码 `docs/小程序体验版二维码.png`（以微信公众平台当前体验版为准） |

> 线上 Web 管理端与小程序体验版共用同一套后端：正式版走 `https://huanghuacaihub.cn`，体验版走云服务器调试口 `http://47.92.72.69:3700`。演示账号密码统一为 `123456`（患者 `13810000000`；员工 `manager` / `dentist` / `reception` / `admin`）。

设计文档（系统分析与设计平时作业）见 `docs/` 目录。

---

## 一、目录结构

```
adc-full/
├─ server/               服务端（Node.js，零依赖）
│  ├─ index.js           入口：建库、播种、注册路由、启动 HTTP
│  ├─ config.js          配置加载（读取 .env；域名 huanghuacaihub.cn 已填入）
│  ├─ db.js              数据访问层（sqlite / mysql 双驱动，数据映射器模式）
│  ├─ http.js            极简 HTTP 框架（路由、静态文件、错误处理）
│  ├─ auth.js            认证授权（scrypt 口令 + HMAC 令牌 + 角色数据范围）
│  ├─ seed.js            演示数据播种 / 季度业绩核算
│  ├─ seed-reset.js      重建演示数据脚本
│  ├─ .env.example       环境变量模板（域名已填入，数据库按部署环境填写）
│  ├─ .env               实际环境变量（本地与服务器各一份）
│  └─ routes/            业务路由
│     ├─ auth.js         登录 / 当前用户 / 修改密码
│     ├─ master.js       诊所、牙医与资格证书、治疗项目、过敏症字典
│     ├─ patients.js     患者档案与过敏症
│     ├─ visits.js       预约、到诊、取消、治疗明细、可预约时段
│     ├─ invoices.js     结算单（开单 / 列表 / 详情 / 作废）
│     ├─ analytics.js    工作台看板、季度业绩核算与归档
│     └─ portal.js       患者端（小程序）专用接口
├─ sql/
│  ├─ schema.sqlite.sql  SQLite 结构（12 张业务表 + sys_user）
│  └─ schema.mysql.sql   MySQL 8 结构（与 SQLite 一一对应）
├─ web/                  Web 管理端（原生 HTML/CSS/JS，无构建）
│  ├─ index.html
│  └─ assets/            config.js、api.js、ui.js、app.js、app.css（页脚含备案号位）
├─ miniprogram/          微信小程序患者端
│  ├─ app.js / app.json / app.wxss
│  ├─ config.js          BASE_URL=https://huanghuacaihub.cn
│  ├─ project.config.json（appid 在开发者工具导入前填入）
│  └─ pages/             login · home · book · visits · profile
│                        visit-detail · invoices · invoice-detail
├─ test/                 api / portal / roles / flow 四套接口测试
├─ beian/                备案准备材料（总览 / 预填表 / 责任书 / 小程序步骤 / HTTPS 部署）
├─ deploy/nginx.conf.production  生产 Nginx 配置（域名已填，证书路径待替换）
├─ preview/miniprogram-visual.html  小程序视觉稿
└─ data/                 SQLite 数据文件（自动生成）
```

## 二、快速启动（本地，零配置）

要求：Node.js ≥ 22.5（使用内置 SQLite，无需安装任何依赖）。

```bash
cd adc-full
node server/index.js        # 或 npm start
```

启动后输出：

- Web 管理端：<http://127.0.0.1:3700>
- 数据库文件：`data/adc.db`（首次启动自动建库并播种演示数据）
- 接口冒烟测试：`npm test`（52 项断言，覆盖全部业务规则与越权拦截）

**演示账号**（密码统一 `123456`）

| 账号 | 角色 | 说明 |
|---|---|---|
| admin | 总部管理员 | Andrew Chen，全局数据与主数据维护、业绩归档 |
| manager | 诊所主管 | 许静，静安旗舰诊所，结算单作废授权 |
| reception | 前台预约员 | 王琳，静安旗舰诊所 |
| dentist | 牙医 | 陈志远，接诊与治疗录入 |
| 13810000000 起 | 患者 | 小程序端账号，账号即建档手机号 |

## 三、域名与服务器配置

域名 `huanghuacaihub.cn` 已写入以下配置（本地开发不受影响，`.env` 可随需改回）：

| 位置 | 当前值 |
|---|---|
| `server/.env` 与 `.env.example` | `PUBLIC_BASE_URL=https://huanghuacaihub.cn`、`API_DOMAIN=huanghuacaihub.cn` |
| `miniprogram/config.js` | `BASE_URL=https://huanghuacaihub.cn` |
| `deploy/nginx.conf.production` | `server_name huanghuacaihub.cn`（仅证书路径占位待替换） |

### 3.1 服务端

```bash
cp server/.env.example server/.env   # 域名已预填，本地调试可改回留空
```

按部署环境补填：

| 变量 | 说明 |
|---|---|
| `DB_DRIVER` | `sqlite`（默认）或 `mysql` |
| `DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME` | MySQL 连接信息 |
| `JWT_SECRET` | 令牌密钥（留空则自动生成到 `data/.secret`） |

### 3.2 Web 端

`web/assets/config.js` 中 `API_BASE` 留空 = 与页面同源（推荐 Nginx 反代 `/api`）；跨域部署时填完整域名。
网站页脚已悬挂真实 ICP 备案号 **湘ICP备2026059103号-1**（`web/index.html` 的 `.beian-footer`），并链接至工信部备案网站，符合管局要求。

### 3.3 微信小程序

`miniprogram/config.js` 中：

- `BASE_URL`：已填 `https://huanghuacaihub.cn`（**必须 https**，并在小程序管理后台
  「开发管理 → 开发设置 → 服务器域名 → request 合法域名」登记该域名）；
- `project.config.json` 中 `appid`：在微信开发者工具导入前填入小程序 AppID；
- 体验版 / 开发版当前走云服务器调试口 `http://47.92.72.69:3700`（安全组已放行）；
  开发者工具内自动走 `http://127.0.0.1:3700`；正式版走生产域名。
- 备案与开发者工具完整步骤见 `beian/03-小程序备案与微信开发者工具步骤.md`。

### 3.4 Nginx（生产）

- `deploy/nginx.conf.production`：域名已填，证书申请后替换 `__CERT_PATH__ / __CERT_KEY__`
  两个占位即可；反代规则为 `/api` → Node 服务，其余 → `web/` 静态目录。
- `deploy/nginx.conf.example` 为通用模板（占位符版）。
- 完整部署与验收清单见 `beian/04-域名解析与HTTPS部署清单.md`。

### 3.5 小程序功能（患者端 + 门店端）

同一套小程序按登录角色分流，四个 tab 的语义随角色变化（患者 / 员工）：

| Tab | 患者视角 | 员工视角 |
| --- | --- | --- |
| 首页 | 下次就诊倒计时、复诊提醒、6 个月支出柱状、支出构成、最近就诊 | 门店经营看板：今日/本月营收、到诊率、14 天营收趋势、收入结构、牙医排行 |
| 预约 | 诊所 → 牙医 → 日期时段三步预约，可选拟诊项目并预估费用 | 今日接诊：日期切换、患者过敏提示、登记到诊、记治疗、开结算单 |
| 流水 | 消费流水：累计/本月支出、按月分组结算单 | 收入流水：7/30/90 天区间、日小计、逐笔流水、患者搜索 |
| 我的 | 个人档案、过敏记录、账单与就诊入口 | 任职信息、门店与执业资格、接诊与流水入口 |

**数据持续更新**：客户端每 12–20 秒请求 `GET /api/portal/version`（只返回
`visit_count / invoice_count / detail_count` 三个计数，几十字节），计数变化才真正
拉取业务数据，避免整页轮询的流量与卡顿；页面同时支持下拉刷新，并展示
「更新于 hh:mm:ss」。在桌面端开单或在小程序门店端登记到诊、记治疗、开单后，
患者端与门店端会在一个轮询周期内自动刷新。

**数据可视化**（不依赖任何图表库，全部自绘）：

- `components/trend-chart`：Canvas 2D 折线 + 渐变面积，可点击/滑动查看某日金额；
- `components/mini-bars`：竖向柱状（CSS + 过渡动画），点击查看数值；
- `components/bar-list`：横向占比条，用于收入结构与牙医排行。

**主色调**：淡紫 `#6C4BE8` / `#9B7BF7`，浅底 `#F5F2FF`，卡片圆角 28rpx +
柔和阴影；状态色为薄荷绿（收入/成功）、玫红（作废/警示）、琥珀（提醒）。

**演示账号**（密码统一 `123456`）：

| 角色 | 账号 | 说明 |
| --- | --- | --- |
| 患者 | `13810006165` | 魏思远，38 次就诊、有下一次预约 |
| 门店主管 | `manager` | 许静，看静安旗舰诊所全量 |
| 前台 | `reception` | 王琳，可登记到诊、记治疗、开结算单 |
| 牙医 | `dentist` | 陈志远，仅看本人接诊与业绩 |
| 总部管理员 | `admin` | 四家门店汇总 |

> 每个门店在今天下午预留 2 个「待接诊」预约，便于完整演示
> 登记到诊 → 记治疗 → 开结算单 → 看板与流水同步变化。

## 四、与设计文档的对应关系

- **12 张业务表**与报告表 3-1 ~ 3-12 完全一致（patient、allergy、patient_allergy、
  dentist、qualification、dentist_qualification、clinic、visit、treatment、
  visit_treatment、invoice、performance），全部使用代理主键，外键关系一致。
- **实现层补充**（报告状态机图的落库需要，已在 SQL 注释中标注）：
  - `sys_user`：登录认证（角色 reception/dentist/manager/admin/patient）；
  - `visit.cancelled / cancel_reason / cancelled_at`：就诊「已取消」状态跟踪；
  - `invoice.status / void_reason / void_by / void_at`：结算单
    「未生成 → 已生成 → 已作废 → 重新开单」状态机与授权留痕；
  - `dentist_qualification.assigned_date`：用例规约 UC-05 的“分配日期”字段。
- **业务规则**与报告用例规约逐条对应：
  - UC-01 安排预约：同牙医同时段冲突校验、患者重复预约校验、营业时段 09:00–18:00；
  - UC-02 录入治疗项目：到诊后才能录入、`unit_price` 计价时点快照、已开单锁定明细；
  - UC-03 生成结算单：无明细不能开单、总价服务端按明细重算、作废须主管授权、
    作废后可重新开单（同一 visit 仅一张结算单，UNIQUE 约束）；
  - UC-04 季度业绩：净利润 = 收入 − 医疗用品成本(32%) − 运营费用(12%)，
    激励基金 = 净利润 × 10%，实时试算 + 归档写回 performance 表；
  - UC-05 分配资格证书：字典校验、重复分配拦截、多对多关联。

## 五、API 清单（摘要）

认证：`POST /api/auth/login`、`GET /api/auth/me`、`POST /api/auth/password`
主数据：`GET|POST /api/clinics`、`PUT /api/clinics/:id`、`GET|POST /api/dentists`、
`PUT /api/dentists/:id`、`GET|POST /api/qualifications`、
`POST|DELETE /api/dentists/:id/qualifications(/:qid)`、
`GET|POST /api/treatments`、`PUT /api/treatments/:id`、`GET|POST /api/allergies`
患者：`GET /api/patients`、`GET|POST|PUT /api/patients/:id`、
`POST|DELETE /api/patients/:id/allergies(/:aid)`
就诊：`GET /api/visits`（日期/状态/诊所/关键词/角色范围）、`GET|PATCH /api/visits/:id`、
`POST /api/visits`、`POST|PATCH|DELETE /api/visits/:id/treatments(/:detailId)`、
`GET /api/slots`
结算单：`POST /api/visits/:id/invoice`（开单/重开）、`GET /api/invoices`、
`GET /api/invoices/:id`、`POST /api/invoices/:id/void`
看板与业绩：`GET /api/dashboard`、`GET /api/performance`、
`POST /api/performance/close`、`GET /api/performance/quarters`
患者端：`GET /api/portal/home|profile|clinics|dentists|slots|visits(/:id)|invoices(/:id)`、
`GET /api/portal/treatments|ledger`、`PUT /api/portal/profile`
门店端（小程序）：`GET /api/portal/staff/dashboard|schedule|ledger|profile`
公共：`GET /api/portal/version`（增量轮询用版本号）
其他：`GET /api/meta`（营业时段与核算口径）、`GET /healthz`（探活）

门店端复用桌面端接口完成业务动作：`PATCH /api/visits/:id`（登记到诊）、
`POST /api/visits/:id/treatments`（记治疗）、`POST /api/visits/:id/invoice`（开单）。

角色权限：admin 全量；manager/reception 限本诊所；dentist 限本人接诊；
patient 限本人数据（服务端强制，前端仅作展示控制）。

## 六、演示数据规模

4 家诊所、7 位牙医（3 位合伙人，2-3 项资格证书）、6 类证书、8 个治疗项目、
8 种过敏症、48 位患者（约 45% 有过敏记录）、近 180 天约 1300 条就诊
（约 82% 到诊、9% 取消、9% 未到诊）、900+ 张结算单、近三个季度业绩归档；
每个门店今天另留 2 个待接诊预约用于门店端演示。

重建演示数据：`npm run seed:reset`

## 七、接口测试

```bash
node test/api.test.js       # 桌面端 52 项断言
node test/portal.test.js    # 小程序接口（患者 / 门店 / 权限隔离）
node test/flow.test.js      # 门店闭环：到诊 → 记治疗 → 开单 → 看板与流水变化
node test/roles.test.js     # 五种角色的数据范围
```

测试会写入少量真实数据（例如闭环测试会开一张结算单），需要干净数据时执行
`npm run seed:reset` 重建。
