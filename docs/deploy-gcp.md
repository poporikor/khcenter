# GCP VM 배포 (운영)

대상: project `voucherlog`, zone `us-west1-a`, instance `voucherlog-vm`.
현재 상태: **운영 공개 중** — `https://app.voucherlog.work` (Let's Encrypt 인증서, Cloudflare 프록시 OFF, 인증서 자동 갱신), nginx가 `voucherlog` systemd 유닛(127.0.0.1:3100)으로 리버스 프록시한다.

## 스크립트 (권장)

```sh
scripts/deploy-gcp.sh                # 전체 배포: 빌드 → 업로드 → 설치 → 마이그레이션 → 재시작 → 헬스
scripts/deploy-gcp.sh --dry-run      # 로컬 빌드·패키징까지만, 서버 변경 없음
scripts/deploy-gcp.sh --no-build     # 기존 .next 를 재사용 (빌드 생략)
scripts/deploy-gcp.sh --project P --zone Z
```

스크립트가 아래 순서를 자동으로 수행한다. 수동 배포는 다음 절 참고.

## 1. 로컬 빌드

```sh
npm ci
npm run typecheck
npm run build
```

## 2. 패키징

`.git`, `node_modules`, `docs/screenshots`, `.env*`, 로그, `.next/cache`, `.next/dev`, `android`, `storage`(로컬 업로드 파일) 는 제외한다.

```sh
tar -czf /tmp/voucherlog-deploy.tar.gz \
  --exclude=./.git --exclude=./node_modules --exclude=./docs/screenshots \
  --exclude=./.env --exclude=./.env.local --exclude='*.log' \
  --exclude=./.next/cache --exclude=./.next/dev --exclude=./android --exclude=./storage .
```

## 3. 업로드와 설치

```sh
gcloud compute scp /tmp/voucherlog-deploy.tar.gz voucherlog-vm:/tmp/ --project voucherlog --zone us-west1-a
```

서버에서 기존 `/opt/voucherlog` 를 `/opt/voucherlog.prev` 로 옮겨 보관(롤백용)한 뒤 새 릴리스로 교체한다. 파일은 그대로 올라가므로 소유·권한을 다시 정리한다.

```sh
sudo rm -rf /opt/voucherlog.prev && sudo mv /opt/voucherlog /opt/voucherlog.prev
sudo mkdir -p /opt/voucherlog
sudo tar -xzf /tmp/voucherlog-deploy.tar.gz -C /opt/voucherlog
sudo find /opt/voucherlog -type d -exec chmod 755 {} +
sudo find /opt/voucherlog -type f -exec chmod 644 {} +
sudo chown -R voucherlog:voucherlog /opt/voucherlog
```

로컬(Windows)에서 빌드한 `.next`를 올리면 Turbopack 외부 pg 모듈 별칭이 빠진다. VM에서 심볼릭 링크를 만든다.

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

마이그레이션은 `khcenter_app` 에 GRANT한다. role이 없으면 만든다. env 파일(`/etc/voucherlog/voucherlog.env`, root 600)은 직접 출력하지 않는다.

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

## 5. 서비스 재시작 · 헬스

```sh
sudo systemctl restart voucherlog
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3100/login   # 200
```

## 업로드 파일 저장 위치

배포가 `/opt/voucherlog` 를 통째로 교체하므로 업로드 파일은 앱 폴더 밖에 둔다. env 에 두 변수가 없으면 `/opt/voucherlog/storage` 에 저장되어 다음다음 배포에서 삭제된다.

새 VM 에서는 처음 한 번 설정한다(운영 VM 은 설정 완료). env 는 수정 전에 백업하고, 기존 값은 바꾸지 않는다.

```sh
sudo install -d -o voucherlog -g voucherlog -m 700 /var/lib/voucherlog /var/lib/voucherlog/audio /var/lib/voucherlog/audit-exports
sudo cp -p /etc/voucherlog/voucherlog.env /etc/voucherlog/voucherlog.env.bak-$(date +%Y%m%d%H%M%S)
printf 'AUDIO_DIR=/var/lib/voucherlog/audio\nAUDIT_EXPORT_DIR=/var/lib/voucherlog/audit-exports\n' | sudo tee -a /etc/voucherlog/voucherlog.env >/dev/null
sudo systemctl restart voucherlog
```

`npm run audio:purge` 를 서버에서 직접 실행할 때도 같은 `AUDIO_DIR` 를 넘겨야 한다. 이 폴더는 자동 백업되지 않는다.

## 롤백

직전 릴리스는 `/opt/voucherlog.prev` 에 보관되어 있다.

```sh
sudo rm -rf /opt/voucherlog.next
sudo mv /opt/voucherlog /opt/voucherlog.next
sudo mv /opt/voucherlog.prev /opt/voucherlog
sudo chown -R voucherlog:voucherlog /opt/voucherlog
sudo systemctl restart voucherlog
```

DB 되돌리기(`dropdb voucherlog` 후 재배포)는 **파괴적**이며 운영 데이터를 지운다. 공개 전에는 예외 없이도 위험하므로, 운영 중에는 원칙적으로 하지 않고 되돌릴 수 없는 마이그레이션은 이전 스키마를 유지하는 방향으로 수정한다.

## 기타

- Android APK 빌드: 워크스페이스 경로에 한글이 있어 `android.overridePathCheck=true`를 gradle.properties에 넣고 필요시 `subst R: <경로>` 로 드라이브 매핑 후 빌드했다 (C:\Android\gradle-8.9).
- Cloudflare 프록시는 OFF — 인증서는 Let's Encrypt가 VM에서 직접 검증·갱신한다.
