#!/usr/bin/env bash
# Publishes the page and its pictures on Vercel (close to the users). Saves, results and avatar PNGs
# are passed through to the app server, which keeps all the data.
# Usage: ORIGIN=https://<app server> VERCEL_TOKEN=... bash deploy/vercel.sh
# Needs .vercel/project.json (npx vercel link). Run deploy.sh first so both have the same version.
set -euo pipefail
: "${ORIGIN:?set ORIGIN, e.g. https://app.example.com}"
: "${VERCEL_TOKEN:?set VERCEL_TOKEN}"
cd "$(dirname "$0")/.."
npm run build
OUT=$(mktemp -d)
trap 'rm -rf "$OUT" 2>/dev/null || true' EXIT
mkdir -p "$OUT/public" "$OUT/.vercel"
cp -r dist/. "$OUT/public/"
find "$OUT/public/assets/layers" -name '*.png' -delete # only the server needs the originals
cp .vercel/project.json "$OUT/.vercel/"
cat > "$OUT/vercel.json" <<JSON
{
  "framework": null,
  "buildCommand": "",
  "installCommand": "",
  "outputDirectory": "public",
  "rewrites": [
    { "source": "/api/:path*", "destination": "$ORIGIN/api/:path*" },
    { "source": "/avatar/:path*", "destination": "$ORIGIN/avatar/:path*" }
  ],
  "headers": [
    { "source": "/assets/(layers|test)/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=86400" }] },
    { "source": "/assets/index-(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
    { "source": "/(.*)", "headers": [{ "key": "X-Content-Type-Options", "value": "nosniff" }, { "key": "X-Robots-Tag", "value": "noindex" }] }
  ]
}
JSON
(cd "$OUT" && npx --yes vercel deploy --prod --yes --token "$VERCEL_TOKEN")
