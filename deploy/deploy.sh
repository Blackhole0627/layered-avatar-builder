#!/usr/bin/env bash
# Builds locally and ships the app to the server.
# Usage: DEPLOY_HOST=root@<ip> [SSH_KEY=~/.ssh/key] bash deploy/deploy.sh
# Sends: dist (with artwork), server code, package files, and content/test.json.
set -euo pipefail

: "${DEPLOY_HOST:?set DEPLOY_HOST, e.g. root@1.2.3.4}"
SSH_OPTS=()
[ -n "${SSH_KEY:-}" ] && SSH_OPTS=(-i "$SSH_KEY")

cd "$(dirname "$0")/.."
[ -f content/test.json ] || { echo "content/test.json is missing" >&2; exit 1; }
[ -f client/public/assets/manifest.json ] || { echo "run npm run import and npm run manifest first" >&2; exit 1; }

npm run build

tar -czf /tmp/avatar-release.tgz dist server package.json package-lock.json content/test.json
scp "${SSH_OPTS[@]}" -q /tmp/avatar-release.tgz "$DEPLOY_HOST:/tmp/avatar-release.tgz"
rm -f /tmp/avatar-release.tgz

ssh "${SSH_OPTS[@]}" "$DEPLOY_HOST" bash -s <<'REMOTE'
set -euo pipefail
rm -rf /opt/avatar/app.new && mkdir -p /opt/avatar/app.new
tar -xzf /tmp/avatar-release.tgz -C /opt/avatar/app.new
rm -f /tmp/avatar-release.tgz
cd /opt/avatar/app.new
npm ci --omit=dev --no-audit --no-fund --loglevel=error
install -m 640 -o root -g avatar content/test.json /opt/avatar/content/test.json
rm -rf content
rm -rf /opt/avatar/app.old
[ -d /opt/avatar/app ] && mv /opt/avatar/app /opt/avatar/app.old
mv /opt/avatar/app.new /opt/avatar/app
systemctl restart avatar
sleep 2
curl -fsS http://127.0.0.1:3000/api/health && echo " deployed"
REMOTE
