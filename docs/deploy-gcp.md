# GCP VM 배포 (공개 전)

대상: project `voucherlog`, zone `us-west1-a`, instance `voucherlog-vm` (OS Login).
공개 전 절차다. systemd `voucherlog` 기동, nginx/인증서 변경, 3100 포트 공개는 하지 않는다.
검증용 서버는 3101에 `127.0.0.1`로만 띄우고 끝나면 반드시 종료한다.

## 1. 로컬 빌드

```sh
npm ci
npm run build
npm run typecheck
```

## 2. 패키징

`.git`, `node_modules`, `docs/screenshots`, `.env*`, 로컬 로그, `.next/cache`, `.next/dev`는 제외한다.

```sh
tar -czf /tmp/voucherlog-deploy.tar.gz \
  --exclude=./.git --exclude=./node_modules --exclude=./docs/screenshots \
  --exclude=./.env --exclude=./.env.local --exclude='*.log' \
  --exclude=./.next/cache --exclude=./.next/dev .
```

## 3. 업로드와 설치

```sh
gcloud compute scp /tmp/voucherlog-deploy.tar.gz voucherlog-vm:/tmp/ --project voucherlog --zone us-west1-a

gcloud compute ssh voucherlog-vm --project voucherlog --zone us-west1-a --command '
  sudo find /opt/voucherlog -mindepth 1 -delete &&
  sudo tar -xzf /tmp/voucherlog-deploy.tar.gz -C /opt/voucherlog &&
  sudo find /opt/voucherlog -type d -exec chmod 755 {} + &&
  sudo find /opt/voucherlog -type f -exec chmod 644 {} + &&
  sudo chown -R voucherlog:voucherlog /opt/voucherlog'
```

로컬(Windows)에서 빌드한 `.next`를 올리면 Turbopack 외부 모듈 별칭이 빠진다. VM에서 한 번 만들어 준다.

```sh
PGH=$(grep -rho 'pg-[0-9a-f]\{16\}' /opt/voucherlog/.next/server/chunks/ssr/*.js | sort -u | head -1)
sudo mkdir -p /opt/voucherlog/.next/node_modules
sudo ln -sfn /opt/voucherlog/node_modules/pg "/opt/voucherlog/.next/node_modules/$PGH"
sudo chown -R voucherlog:voucherlog /opt/voucherlog/.next/node_modules
```

런타임 의존성만 설치한다.

```sh
sudo -u voucherlog bash -lc 'cd /opt/voucherlog && npm ci --omit=dev'
```

## 4. DB 마이그레이션

`/etc/voucherlog/voucherlog.env`는 `root` 600이고 systemd가 root 권한으로 읽는다. 수동 작업에서는 파일을 직접 출력하지 말고 필요한 값만 환경변수로 넘긴다.

마이그레이션은 `khcenter_app`에 GRANT한다. DB/role은 `voucherlog`이므로 `khcenter_app`을 만들고 `voucherlog`에 role 멤버십을 준다(테이블은 FORCE RLS, `voucherlog`는 non-superuser라 RLS는 그대로 적용된다).

```sh
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='khcenter_app'" | grep -qx 1 \
  || sudo -u postgres psql -c "CREATE ROLE khcenter_app NOLOGIN"

cd /opt/voucherlog
for f in db/migrations/*.sql; do
  echo "== $f"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -d voucherlog -f "$f" || exit 1
done

sudo -u postgres psql -d voucherlog -c "GRANT khcenter_app TO voucherlog"
```

RLS 확인(앱 role로 접속, 테넌트/사용자 컨텍스트 없이는 0건이어야 한다):

```sh
DBURL=$(sudo bash -c 'set -a; . /etc/voucherlog/voucherlog.env; set +a; printf %s "$DATABASE_URL"')
psql "$DBURL" -tAc "select count(*) from tenants; select count(*) from clients;"
```

## 5. 시드 (가짜 데이터만)

`scripts/seed.mjs`는 관리자 연결이 필요하다. `postgres` role에는 TCP 비밀번호가 없으므로 unix socket peer로 실행하고, DB 이름은 `APP_DB`로 넘긴다.

```sh
sudo -u postgres env PGHOST=/var/run/postgresql \
  ADMIN_DATABASE_URL='postgres://postgres@localhost/voucherlog?host=/var/run/postgresql' \
  APP_DB=voucherlog bash -lc 'cd /opt/voucherlog && node scripts/seed.mjs'
```

실데이터는 넣지 않는다.

## 6. 3101 검증 (공개 금지)

```sh
sudo bash -s <<'ROOT'
set -a; . /etc/voucherlog/voucherlog.env; set +a
cd /opt/voucherlog
export HOME=/opt/voucherlog
PORT=3101 setsid runuser -u voucherlog --preserve-environment -- \
  node_modules/.bin/next start -H 127.0.0.1 -p 3101 >/tmp/voucherlog-3101.log 2>&1 &
echo $! >/tmp/voucherlog-3101.pid
ROOT

curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3101/login   # 200
```

로그인은 서버 액션 폼 POST로 확인한다. `/login` HTML의 `$ACTION_ID_...` hidden 필드를 그대로 보내고, 응답의 `Set-Cookie` 세션으로 `/`와 `/clients`를 연다.

```sh
curl -s http://127.0.0.1:3101/login -o /tmp/login.html
AID=$(grep -o 'name="\$ACTION_ID_[^"]*"' /tmp/login.html | head -1 | sed 's/name="//; s/"$//')
curl -s -o /dev/null -D /tmp/hdr -X POST http://127.0.0.1:3101/login \
  -F "$AID=" -F 'email=owner@khcenter.test' -F 'password=Owner1234!'   # 303 + Set-Cookie
COOKIE=$(grep -i '^set-cookie:' /tmp/hdr | head -1 | sed 's/^[Ss]et-[Cc]ookie: //; s/;.*//')
curl -s -o /dev/null -w '%{http_code}\n' --cookie "$COOKIE" http://127.0.0.1:3101/          # 200
curl -s -o /dev/null -w '%{http_code}\n' --cookie "$COOKIE" http://127.0.0.1:3101/clients   # 200
```

검증 후 반드시 종료하고 3100·systemd·nginx를 그대로 둔다.

```sh
sudo fuser -k 3101/tcp
sudo systemctl is-active voucherlog   # inactive
sudo systemctl is-enabled voucherlog  # disabled
sudo systemctl is-active nginx        # active
```

## 롤백

공개 전이므로 되돌릴 외부 설정이 없다. 검증 서버만 내리고 필요하면 코드를 비운다.

```sh
sudo fuser -k 3101/tcp
sudo find /opt/voucherlog -mindepth 1 -delete   # 배포 산출물 제거(선택)
```

DB를 되돌려야 할 때만 `sudo -u postgres dropdb voucherlog` 후 재배포한다(파괴적, 공개 전에만).