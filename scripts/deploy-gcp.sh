#!/usr/bin/env bash
# 바우처로그 GCP VM 배포 스크립트 (usage: docs/deploy-gcp.md)
set -euo pipefail

PROJECT=voucherlog
ZONE=us-west1-a
INSTANCE=voucherlog-vm
TAR=/tmp/voucherlog-deploy.tar.gz
STEP=local

usage() {
  cat <<'USAGE'
사용법: scripts/deploy-gcp.sh [--dry-run] [--no-build] [--project P] [--zone Z]
  --dry-run     로컬 빌드·패키징까지만 수행하고 서버는 건드리지 않는다
  --no-build    이미 빌드된 .next 를 그대로 패키징한다
  --project     GCP 프로젝트 (기본 voucherlog)
  --zone        GCP 존 (기본 us-west1-a)
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --no-build) NO_BUILD=1 ;;
    --project) PROJECT=$2; shift ;;
    --zone) ZONE=$2; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "알 수 없는 옵션: $1"; usage; exit 2 ;;
  esac
  shift
done

log() { echo "[deploy] $*"; }
step() { STEP=$1; log "단계: $STEP"; }
trap 'echo "[deploy] 실패: 단계 \"$STEP\" 에서 오류 (exit $?)" >&2; exit 1' ERR

cd "$(dirname "$0")/.."

step "local-build"
if [ "${NO_BUILD:-0}" != 1 ]; then
  npm ci
  npm run typecheck
  npm run build
else
  log "--no-build: 기존 .next 를 사용"
  [ -d .next ] || { echo "오류: .next 가 없다. --no-build 없이 실행"; exit 1; }
fi

step "package"
rm -f "$TAR"
tar -czf "$TAR" \
  --exclude=./.git --exclude=./node_modules --exclude=./docs/screenshots \
  --exclude=./.env --exclude=./.env.local --exclude='*.log' \
  --exclude=./.next/cache --exclude=./.next/dev --exclude=./android --exclude=./storage --exclude=./storage \
  .
SIZE=$(du -h "$TAR" | cut -f1)
log "패키지 완료: $TAR ($SIZE)"

if [ "${DRY_RUN:-0}" = 1 ]; then
  log "--dry-run: 서버 작업 없이 종료"
  exit 0
fi

step "upload"
gcloud compute scp "$TAR" "$INSTANCE:/tmp/" --project "$PROJECT" --zone "$ZONE"

step "remote-install"
REMOTE=$(cat <<'REMOTE'
set -euo pipefail
step() { echo "[deploy-remote] 단계: $1"; }

step backup
if [ -d /opt/voucherlog ]; then
  sudo rm -rf /opt/voucherlog.prev
  sudo mv /opt/voucherlog /opt/voucherlog.prev
  echo "[deploy-remote] 직전 릴리스를 /opt/voucherlog.prev 로 보관"
fi

step extract
sudo mkdir -p /opt/voucherlog
sudo tar -xzf /tmp/voucherlog-deploy.tar.gz -C /opt/voucherlog
sudo find /opt/voucherlog -type d -exec chmod 755 {} +
sudo find /opt/voucherlog -type f -exec chmod 644 {} +
sudo chown -R voucherlog:voucherlog /opt/voucherlog

step turbopack-pg-symlink
PGH=$(grep -rho 'pg-[0-9a-f]\{16\}' /opt/voucherlog/.next/server/chunks/ssr/*.js | sort -u | head -1)
sudo mkdir -p /opt/voucherlog/.next/node_modules
sudo ln -sfn /opt/voucherlog/node_modules/pg "/opt/voucherlog/.next/node_modules/$PGH"
sudo chown -R voucherlog:voucherlog /opt/voucherlog/.next/node_modules

step npm-ci-omit-dev
sudo -u voucherlog bash -lc 'cd /opt/voucherlog && npm ci --omit=dev'

step db-migrations
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='khcenter_app'" | grep -qx 1 \
  || sudo -u postgres psql -c "CREATE ROLE khcenter_app NOLOGIN"
cd /opt/voucherlog
sudo -u postgres psql -v ON_ERROR_STOP=1 -q -d voucherlog -c \
  "CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
MIG_COL=$(sudo -u postgres psql -tAc \
  "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='schema_migrations' AND column_name IN ('filename','version') LIMIT 1" \
  -d voucherlog)
for f in db/migrations/*.sql; do
  fname=$(basename "$f")
  if sudo -u postgres psql -tAc "SELECT 1 FROM schema_migrations WHERE $MIG_COL = '$fname'" -d voucherlog | grep -qx 1; then
    echo "[deploy-remote] == $f (already applied, skip)"
    continue
  fi
  echo "[deploy-remote] == $f"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -d voucherlog -f "$f"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -d voucherlog -c \
    "INSERT INTO schema_migrations ($MIG_COL) VALUES ('$fname') ON CONFLICT DO NOTHING"
done
sudo -u postgres psql -d voucherlog -c "GRANT khcenter_app TO voucherlog"

step service-restart
sudo systemctl restart voucherlog

step health
CODE=000
for i in $(seq 1 30); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/login || true)
  [ "$CODE" = "200" ] && break
  sleep 2
done
if [ "$CODE" != "200" ]; then
  echo "[deploy-remote] 헬스 실패: /login HTTP $CODE" >&2
  sudo journalctl -u voucherlog -n 30 --no-pager >&2 || true
  exit 1
fi
echo "[deploy-remote] 헬스 통과: /login 200"
sudo rm -f /tmp/voucherlog-deploy.tar.gz
echo "[deploy-remote] 배포 완료"
REMOTE
)

gcloud compute ssh "$INSTANCE" --project "$PROJECT" --zone "$ZONE" \
  --command 'bash -s' < <(printf '%s\n' "$REMOTE")

log "배포 성공"
