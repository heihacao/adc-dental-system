#!/bin/bash
# =============================================================================
# ADC 牙科连锁管理系统 · 服务器一键部署脚本
# 目标环境：阿里云 ECS · Alibaba Cloud Linux 4 · 公网 IP 47.92.72.69
# 域名：huanghuacaihub.cn
#
# 使用方法（在服务器上，安装包已上传到 /root 后执行）：
#   cd /root && mkdir -p /srv/adc && tar -xzf adc-deploy.tar.gz -C /srv/adc --strip-components=1
#   bash /srv/adc/deploy/setup.sh
# =============================================================================
set -euo pipefail

APP_DIR="/srv/adc"
API_DIR="$APP_DIR"
NODE_VER="22.22.2"
NODE_DIR="/usr/local/node-v$NODE_VER"
DOMAIN="huanghuacaihub.cn"

echo "==> [1/6] 安装系统依赖（nginx、tar 等）"
dnf install -y nginx tar xz || yum install -y nginx tar xz

echo "==> [2/6] 安装 Node.js v$NODE_VER（官方二进制包，国内镜像）"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  curl -fsSL "https://npmmirror.com/mirrors/node/v$NODE_VER/node-v$NODE_VER-linux-x64.tar.xz" \
    -o "/tmp/node.tar.xz"
  mkdir -p "$NODE_DIR"
  tar -xJf /tmp/node.tar.xz -C "$NODE_DIR" --strip-components=1
fi
ln -sf "$NODE_DIR/bin/node" /usr/local/bin/node
ln -sf "$NODE_DIR/bin/npm"  /usr/local/bin/npm
node -v

echo "==> [3/6] 配置环境与数据目录"
cd "$API_DIR"
# 服务器 .env：域名已预填；生产建议切换 MySQL（编辑 DB_DRIVER 等）
grep -q '^API_DOMAIN=huanghuacaihub.cn' server/.env || cp server/.env.example server/.env
node server/seed.js || true   # 数据不存在时播种演示数据

echo "==> [4/6] 注册 systemd 服务（开机自启）"
cat > /etc/systemd/system/adc-api.service <<UNIT
[Unit]
Description=ADC Dental API Server
After=network.target

[Service]
WorkingDirectory=$API_DIR
ExecStart=/usr/local/bin/node server/index.js
Environment=PORT=3700
Restart=always
RestartSec=3
User=root

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now adc-api
sleep 1
curl -fsS http://127.0.0.1:3700/healthz && echo " <- API 探活成功"

echo "==> [5/6] 安装 Nginx 配置"
# 证书占位未替换时先只启用 80 端口（备案期间不允许对外服务，此步仅本机自检用）
sed -e "s#__CERT_PATH__#/etc/nginx/certs/$DOMAIN.pem#" \
    -e "s#__CERT_KEY__#/etc/nginx/certs/$DOMAIN.key#" \
    deploy/nginx.conf.production > /etc/nginx/conf.d/adc.conf
nginx -t && systemctl enable --now nginx && systemctl reload nginx || true

echo "==> [6/6] 完成"
cat <<TIP

部署完成！后续手工步骤：
1. 阿里云控制台 → 安全组：放行 80/443 端口（当前 22 已通，80/443 未放行）
2. 备案通过后：
   - 域名解析添加 A 记录：@ 和 www -> 47.92.72.69
   - 申请 SSL 证书并上传 /etc/nginx/certs/$DOMAIN.pem/.key
   - systemctl reload nginx
3. 页脚备案号：编辑 /srv/adc/web/index.html 替换占位号
4. 日志查看：journalctl -u adc-api -f
TIP
