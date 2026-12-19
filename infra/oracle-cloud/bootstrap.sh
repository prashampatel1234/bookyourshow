#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# One-time setup of a fresh Oracle Cloud "Always Free" VM
# (Ubuntu 24.04, VM.Standard.A1.Flex, arm64). Run as the default `ubuntu` user:
#
#   curl -fsSL https://raw.githubusercontent.com/DevGami/bookyourshow/main/infra/oracle-cloud/bootstrap.sh | bash
#
# Idempotent: safe to run again. It installs Docker, opens ports 80/443 in the
# VM's own firewall, adds swap, enables unattended security updates, clones the
# app and installs the nightly backup. It does NOT create
# .env.prod: you fill that in by hand (see docs/DEPLOYMENT.md).
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/DevGami/bookyourshow.git}"
REPO_DIR="$HOME/bookyourshow"

log() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }

log "System packages and automatic security updates"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl git unattended-upgrades iptables-persistent
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

log "Docker Engine + compose plugin"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"
sudo systemctl enable --now docker
# Rotate container logs host-wide as well (compose also caps them per service)
DAEMON_JSON='{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}'
if [ "$(cat /etc/docker/daemon.json 2>/dev/null)" != "$DAEMON_JSON" ]; then
  echo "$DAEMON_JSON" | sudo tee /etc/docker/daemon.json >/dev/null
  sudo systemctl restart docker
fi

log "Firewall: Oracle's Ubuntu images block everything but SSH in iptables"
# Insert above their final REJECT rule; other clouds (Azure) have no rules, so just append
if sudo iptables -S INPUT | grep -q REJECT; then RULE=(-I INPUT 6); else RULE=(-A INPUT); fi
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null \
    || sudo iptables "${RULE[@]}" -p tcp --dport "$port" -j ACCEPT
done
sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null \
  || sudo iptables "${RULE[@]}" -p udp --dport 443 -j ACCEPT      # HTTP/3
sudo netfilter-persistent save

log "4 GB swap (headroom for the JVM and the embedding model)"
if ! grep -q /swapfile < <(swapon --show); then
  sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
  sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

log "App code"
if [ ! -d "$REPO_DIR/.git" ]; then
  git clone "$REPO_URL" "$REPO_DIR"
fi
APP_DIR="$REPO_DIR"
chmod +x "$APP_DIR"/infra/oracle-cloud/*.sh

log "Nightly database backup at 03:15"
mkdir -p "$HOME/backups"
CRON="15 3 * * * $APP_DIR/infra/oracle-cloud/backup.sh >> $HOME/backups/backup.log 2>&1"
( crontab -l 2>/dev/null | grep -v 'oracle-cloud/backup.sh' || true; echo "$CRON" ) | crontab -

cat <<MSG

✅ VM ready. Next:
  1. Log out and back in (docker group).
  2. cp $APP_DIR/.env.prod.example $APP_DIR/.env.prod && nano $APP_DIR/.env.prod
  3. Push to main (GitHub Actions deploys), or deploy by hand:
       cd $APP_DIR && docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
MSG
