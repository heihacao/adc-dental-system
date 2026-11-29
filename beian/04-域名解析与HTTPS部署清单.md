# 域名解析与 HTTPS 部署清单（备案通过后执行）

> 域名：`huanghuacaihub.cn`
> 服务器实例：`b0922dce065445a1b53eeefbefe16337`
> （阿里云 ECS · Alibaba Cloud Linux 4 · 公网 IP `47.92.72.69` · 私有 `172.19.32.222`）
> 前置：备案号已下发；替换 `web/index.html` 页脚的备案号占位。

---

## 一、域名解析

在域名注册商控制台添加解析（记录值填服务器公网 IP）：

| 主机记录 | 记录类型 | 记录值 | TTL |
|---|---|---|---|
| `@` | A | `47.92.72.69` | 600 |
| `www` | A | `47.92.72.69` | 600 |

验证：`ping huanghuacaihub.cn` 返回 `47.92.72.69` 即生效（新记录几分钟内生效）。

## 二、服务器部署（阿里云 ECS · Alibaba Cloud Linux 4）

> 端口现状（2026-11-19 实测）：22（SSH）开放；80/443 未开放——需在
> 阿里云控制台 → 实例 → **安全组** 中添加入方向规则放行 80、443。
> 备案期间可暂不放行（管局要求域名不对外服务）。

### 推荐方式：一键部署（部署包 + setup.sh）

1. 本地上传部署包（Git Bash / PowerShell）：

```bash
scp dist/adc-deploy.tar.gz root@47.92.72.69:/root/
ssh root@47.92.72.69
```

2. 服务器上执行（自动完成：dnf 装 nginx → Node 22 二进制安装（国内镜像）→
   systemd 服务 `adc-api` 并开机自启 → Nginx 配置 → healthz 探活）：

```bash
mkdir -p /srv/adc
tar -xzf /root/adc-deploy.tar.gz -C /srv/adc --strip-components=1
bash /srv/adc/deploy/setup.sh
```

### 手工方式（备用）

```bash
dnf install -y nginx tar xz     # Alibaba Cloud Linux 4 用 dnf，非 apt
# Node 22：npmmirror.com/mirrors/node/v22.22.2/node-v22.22.2-linux-x64.tar.xz
# 其余（.env、systemd、Nginx）与 deploy/setup.sh 中内容一致
```

生产建议切换 MySQL：`server/.env` 中 `DB_DRIVER=mysql` 并填连接信息，
执行 `sql/schema.mysql.sql` 建库后再启动。

## 三、HTTPS 证书

**推荐：阿里云免费 DV 证书**（证书与域名同厂商，审核快，自动 DNS 验证）

1. 控制台 → SSL 证书 → 申请免费证书 → 域名填 `huanghuacaihub.cn`（可用自动 DNS 验证）。
2. 签发后下载 **Nginx** 格式证书包，上传到服务器，如：
   - `/etc/nginx/certs/huanghuacaihub.cn.pem`
   - `/etc/nginx/certs/huanghuacaihub.cn.key`

**备选：Let's Encrypt（certbot）**

```bash
dnf install -y certbot python3-certbot-nginx   # Alibaba Cloud Linux 4
certbot --nginx -d huanghuacaihub.cn -d www.huanghuacaihub.cn
```

## 四、Nginx 配置

```bash
# setup.sh 已写入 /etc/nginx/conf.d/adc.conf（含域名），
# 证书签发后只需替换占位并重载：
sed -i 's#__CERT_PATH__#/etc/nginx/certs/huanghuacaihub.cn.pem#;
        s#__CERT_KEY__#/etc/nginx/certs/huanghuacaihub.cn.key#' /etc/nginx/conf.d/adc.conf
nginx -t && systemctl reload nginx
```

## 五、上线验收

| 检查项 | 命令/操作 | 预期 |
|---|---|---|
| HTTPS 首页 | 浏览器打开 `https://huanghuacaihub.cn` | 管理端登录页，地址栏有锁标 |
| HTTP 跳转 | `curl -I http://huanghuacaihub.cn` | `301` → https |
| API 探活 | `curl https://huanghuacaihub.cn/healthz` | `{"ok":true,...}` |
| 备案号悬挂 | 页面底部 | 显示真实备案号并链到工信部 |
| 登录接口 | 管理端用演示账号登录 | 各角色页面正常 |
| 小程序联调 | 开发者工具 BASE_URL=正式域名，关闭「不校验合法域名」 | 小程序可登录、预约 |
| 安全口令 | 修改 `.env` 中 `DEMO_PASSWORD` 并重启，或为各账号改强密码 | 演示口令不暴露公网 |

## 六、上线后日常运维

- 日志：`journalctl -u adc-api -f`；Nginx 日志 `/var/log/nginx/access.log`。
- 重启服务：`systemctl restart adc-api`。
- 更新代码：重新上传部署包解压后 `systemctl restart adc-api`。
- 数据备份：每日备份 `data/adc.db`（或 mysqldump），如 `crontab` 加一行：
  `10 3 * * * sqlite3 /srv/adc/data/adc.db ".backup /srv/adc/backup/adc-$(date +\%F).db"`
- 证书续期：阿里云免费证书 1 年有效期，到期前 30 天重新申请并替换；certbot 自动续期则无需处理。
