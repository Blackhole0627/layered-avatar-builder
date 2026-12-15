#!/usr/bin/env bash
# One-time server setup for Ubuntu 24.04.
# Usage (as root): bash setup.sh <domain> [<domain2> ...]
# Installs Node 24, Caddy (automatic HTTPS), firewall, swap, daily DB backups and the systemd service.
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "usage: bash setup.sh <domain> [<domain2> ...]" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get -yq -o Dpkg::Options::=--force-confold upgrade
apt-get -yq install curl ca-certificates gnupg ufw sqlite3 unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https

# Node 24
if ! node --version 2>/dev/null | grep -q '^v24'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get -yq install nodejs
fi

# Caddy
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get -yq install caddy
fi

# swap (helps npm and image work on a 2 GB machine)
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 1G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# firewall: SSH and web only
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# app user and folders
id avatar >/dev/null 2>&1 || useradd --system --home /opt/avatar --shell /usr/sbin/nologin avatar
mkdir -p /opt/avatar/app /opt/avatar/content /var/lib/avatar/backups
chown -R avatar:avatar /var/lib/avatar
chmod 750 /var/lib/avatar

# service
cat > /etc/systemd/system/avatar.service <<'UNIT'
[Unit]
Description=Avatar builder and test
After=network.target

[Service]
User=avatar
Group=avatar
WorkingDirectory=/opt/avatar/app
EnvironmentFile=-/opt/avatar/avatar.env
Environment=NODE_ENV=production PORT=3000 HOST=127.0.0.1 DATA_DIR=/var/lib/avatar CONTENT_DIR=/opt/avatar/content
ExecStart=/usr/bin/node server/index.mjs
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/avatar

[Install]
WantedBy=multi-user.target
UNIT
[ -f /opt/avatar/avatar.env ] || printf '# ID_PARAM=id\n# FRAME_ANCESTORS=https://example.com\n' > /opt/avatar/avatar.env
systemctl daemon-reload
systemctl enable avatar

# Caddy: HTTPS certificates are requested and renewed automatically
# HTTP/1.1 with one connection per request: when a phone silently loses its connection, a retry
# always opens a new one instead of waiting on a dead one. "Alt-Svc: clear" makes browsers forget HTTP/3.
{
  printf '{\n\tservers {\n\t\tprotocols h1\n\t}\n}\n\n'
  printf '%s {\n' "$(echo "$@" | sed 's/ /, /g')"
  printf '\theader Alt-Svc clear\n'
  printf '\theader Connection close\n'
  printf '\tlog {\n\t\toutput file /var/log/caddy/access.log {\n\t\t\troll_size 20MiB\n\t\t\troll_keep 3\n\t\t\troll_keep_for 168h\n\t\t}\n\t}\n'
  printf '\tencode zstd gzip\n'
  printf '\treverse_proxy 127.0.0.1:3000\n'
  printf '}\n'
} > /etc/caddy/Caddyfile
systemctl reload caddy || systemctl restart caddy

# daily database backup, 14 days kept
cat > /etc/cron.daily/avatar-backup <<'CRON'
#!/bin/sh
sqlite3 /var/lib/avatar/avatar.db ".backup /var/lib/avatar/backups/avatar-$(date +%F).db" 2>/dev/null || true
find /var/lib/avatar/backups -name 'avatar-*.db' -mtime +14 -delete
CRON
chmod 755 /etc/cron.daily/avatar-backup

echo "setup done: node $(node --version), caddy $(caddy version | cut -d' ' -f1)"
