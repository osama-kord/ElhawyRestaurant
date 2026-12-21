#!/usr/bin/env bash
# Run the whole site on this computer (macOS or Linux) and give it a temporary
# public HTTPS link through a Cloudflare Quick Tunnel.
#
#   bash deploy/share_local.sh
#   bash deploy/share_local.sh owner@gmail.com     # only this person can open the link
#
# The first run sets up what is missing, prepares the database with demo data
# and asks you for a dashboard password. Ctrl+C stops the site and the link.
set -euo pipefail

PORT="${PORT:-8000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"
LOGS="$BACKEND/.share_local"
mkdir -p "$LOGS"

step() { printf '\n\033[33m>> %s\033[0m\n' "$1"; }
fail() { printf '\033[31m%s\033[0m\n' "$1" >&2; exit 1; }

# 1. Tools ---------------------------------------------------------------
step 'بتأكد من Python و cloudflared'
PYTHON="$(command -v python3 || true)"
[ -n "$PYTHON" ] || fail 'Python 3 مش متثبت. على الماك: brew install python  — على لينكس: sudo apt install python3 python3-venv'
CLOUDFLARED="$(command -v cloudflared || true)"
if [ -z "$CLOUDFLARED" ]; then
  if command -v brew >/dev/null 2>&1; then
    brew install cloudflared
  else
    case "$(uname -m)" in x86_64) ARCH=amd64 ;; aarch64|arm64) ARCH=arm64 ;; *) ARCH=386 ;; esac
    curl -fsSL -o "$LOGS/cloudflared" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$ARCH"
    chmod +x "$LOGS/cloudflared"
  fi
  CLOUDFLARED="$(command -v cloudflared || echo "$LOGS/cloudflared")"
fi

# 2. Packages ------------------------------------------------------------
cd "$BACKEND"
if [ ! -x .venv/bin/python ]; then
  step 'بعمل بيئة Python للموقع (أول مرة بس)'
  "$PYTHON" -m venv .venv
fi
REQ_HASH="$(cksum requirements.txt | cut -d' ' -f1)"
if [ "$(cat "$LOGS/requirements.sha" 2>/dev/null)" != "$REQ_HASH" ]; then
  step 'بنزّل مكتبات الموقع'
  .venv/bin/python -m pip install -q --upgrade pip
  .venv/bin/python -m pip install -q -r requirements.txt
  echo "$REQ_HASH" > "$LOGS/requirements.sha"
fi

# 3. Settings and database -----------------------------------------------
[ -f .env ] || { step 'بعمل ملف الإعدادات .env'; cp .env.example .env; }
.venv/bin/python manage.py generate_vapid_keys --env .env >/dev/null
step 'بجهّز قاعدة البيانات'
.venv/bin/python manage.py migrate --noinput >/dev/null
read -r HAS_MENU HAS_OWNER < <(.venv/bin/python manage.py shell -c "from restaurant.models import Product; from django.contrib.auth import get_user_model as U; print(Product.objects.exists(), U().objects.filter(is_superuser=True).exists())" | tail -n1)
if [ "$HAS_MENU" != True ]; then step 'بحط منيو وطلبات تجريبية للعرض'; .venv/bin/python manage.py prepare_demo; fi
if [ "$HAS_OWNER" != True ]; then
  step 'اعمل حساب صاحب المطعم للوحة التحكم'
  .venv/bin/python manage.py createsuperuser
fi

# 4. Site + tunnel -------------------------------------------------------
# Accept the tunnel's address and trust its HTTPS header, for this run only.
export ALLOWED_HOSTS="localhost,127.0.0.1,[::1],.trycloudflare.com"
export CSRF_TRUSTED_ORIGINS="https://*.trycloudflare.com,http://localhost:$PORT,http://127.0.0.1:$PORT"
export USE_X_FORWARDED_PROTO=1

SERVER_PID=""; TUNNEL_PID=""
cleanup() {
  [ -n "$TUNNEL_PID" ] && kill "$TUNNEL_PID" 2>/dev/null || true
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null || true
  printf '\n\033[33mاتقفل. اللينك مبقاش شغال.\033[0m\n'
}
trap cleanup EXIT

step 'بشغّل الموقع'
.venv/bin/python manage.py runserver "127.0.0.1:$PORT" --noreload >"$LOGS/server.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 60); do
  sleep 0.5
  kill -0 "$SERVER_PID" 2>/dev/null || fail "الموقع وقف. شوف التفاصيل في $LOGS/server.log"
  curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/settings/" && break
done
curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/settings/" || fail "الموقع مردّش. شوف التفاصيل في $LOGS/server.log"
echo "الموقع شغال على http://localhost:$PORT"

step 'بطلّع لينك للموقع من كلاودفلير'
TUNNEL_ARGS=(tunnel --no-autoupdate --url "http://127.0.0.1:$PORT")
for MAIL in "$@"; do TUNNEL_ARGS+=(--allowed-mail "$MAIL"); done
"$CLOUDFLARED" "${TUNNEL_ARGS[@]}" >"$LOGS/tunnel.log" 2>&1 &
TUNNEL_PID=$!
URL=""
for _ in $(seq 90); do
  sleep 0.5
  kill -0 "$TUNNEL_PID" 2>/dev/null || break
  URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOGS/tunnel.log" | head -n1 || true)"
  [ -n "$URL" ] && break
done
[ -n "$URL" ] || fail "اللينك مطلعش. شوف التفاصيل في $LOGS/tunnel.log"

command -v pbcopy >/dev/null 2>&1 && printf '%s' "$URL" | pbcopy || true
printf '\n\033[32m==============================================================\n'
printf '  اللينك: %s\n  لوحة التحكم: %s/dashboard\n  شاشة المطبخ: %s/dashboard/kitchen\n' "$URL" "$URL" "$URL"
[ $# -gt 0 ] && printf '  مسموح بس لـ: %s\n' "$*"
printf '==============================================================\033[0m\n'
echo 'سيب الترمينال ده مفتوح طول العرض. Ctrl+C يقفل كل حاجة.'
wait "$TUNNEL_PID"
