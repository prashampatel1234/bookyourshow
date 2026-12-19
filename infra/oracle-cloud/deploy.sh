#!/usr/bin/env bash
# Called by GitHub Actions over SSH (or by hand). Brings the VM to one exact
# commit: the compose file and the images come from the same DEPLOY_SHA.
#   GHCR token on stdin (optional), GHCR_USER, DEPLOY_SHA (default: origin/main)
set -euo pipefail

REPO_DIR="$HOME/bookyourshow"
APP_DIR="$REPO_DIR"
cd "$APP_DIR"
[ -f .env.prod ] || { echo "✖ $APP_DIR/.env.prod is missing (see docs/DEPLOYMENT.md)"; exit 1; }

# 1. Code: check out exactly the commit whose images were built
git -C "$REPO_DIR" fetch --quiet origin main
SHA="${DEPLOY_SHA:-$(git -C "$REPO_DIR" rev-parse origin/main)}"
git -C "$REPO_DIR" fetch --quiet origin "$SHA" 2>/dev/null || true
git -C "$REPO_DIR" checkout --quiet --detach "$SHA"
echo "▶ Deploying $(git -C "$REPO_DIR" log -1 --format='%h %s' "$SHA")"

# 2. Registry login (only if a token was piped in: private packages)
if [ ! -t 0 ]; then
  TOKEN="$(timeout 5 cat || true)"   # never hang when run by hand
  if [ -n "$TOKEN" ]; then
    printf '%s' "$TOKEN" | docker login ghcr.io -u "${GHCR_USER:?GHCR_USER required with a token}" --password-stdin >/dev/null
  fi
fi

# 3. Pull and restart only what changed; the API runs DB migrations on start
export IMAGE_TAG="$SHA"
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)
"${COMPOSE[@]}" pull --quiet
"${COMPOSE[@]}" up -d --remove-orphans --wait --wait-timeout 300

# 4. Remember what is running, clean old images, log out of the registry
echo "$SHA $(date -u +%FT%TZ)" >> "$HOME/deployments.log"
docker image prune -f --filter "until=168h" >/dev/null
docker logout ghcr.io >/dev/null 2>&1 || true
"${COMPOSE[@]}" ps --format 'table {{.Service}}\t{{.Status}}'
echo "✅ Deployed $SHA"
