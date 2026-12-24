#!/usr/bin/env bash
# First-time setup (and updates) on PythonAnywhere. Run in a PythonAnywhere Bash console:
#   bash ~/ElhawyRestaurant/deploy/pythonanywhere_setup.sh
set -euo pipefail

PA_USER="$(whoami)"
DOMAIN="${PA_DOMAIN:-$PA_USER.pythonanywhere.com}"
PYTHON="${PA_PYTHON:-python3.13}"
APP_DIR="$HOME/ElhawyRestaurant"
BACKEND="$APP_DIR/backend"
VENV="$HOME/.virtualenvs/elhawy"

cd "$APP_DIR"
git pull --ff-only || true

if [ ! -d "$VENV" ]; then
  "$PYTHON" -m venv "$VENV"
fi
"$VENV/bin/pip" install --upgrade pip
"$VENV/bin/pip" install -r "$BACKEND/requirements.txt"

if [ ! -f "$BACKEND/.env" ]; then
  SECRET="$("$VENV/bin/python" -c 'import secrets; print(secrets.token_urlsafe(50))')"
  cat > "$BACKEND/.env" <<ENV
SECRET_KEY=$SECRET
DEBUG=0
USE_SQLITE=1
ALLOWED_HOSTS=$DOMAIN
CORS_ALLOWED_ORIGINS=https://$DOMAIN
CSRF_TRUSTED_ORIGINS=https://$DOMAIN
CORS_ALLOW_ALL_ORIGINS=0
PUBLIC_SITE_URL=https://$DOMAIN
# PythonAnywhere handles HTTPS; turn on "Force HTTPS" in the Web tab.
SECURE_SSL_REDIRECT=0
SESSION_COOKIE_SECURE=1
CSRF_COOKIE_SECURE=1
SECURE_HSTS_SECONDS=0
USE_X_FORWARDED_PROTO=1
FRONTEND_BASE_URL=https://$DOMAIN
BACKEND_BASE_URL=https://$DOMAIN
WHATSAPP_ENABLED=0
ENV
  echo "Created $BACKEND/.env"
fi

cd "$BACKEND"
# Free browser notifications: create the key pair once (kept on later runs).
"$VENV/bin/python" manage.py generate_vapid_keys --env "$BACKEND/.env"
grep -q '^VAPID_SUBJECT=' "$BACKEND/.env" || echo "VAPID_SUBJECT=https://$DOMAIN" >> "$BACKEND/.env"
"$VENV/bin/python" manage.py migrate --noinput
"$VENV/bin/python" manage.py collectstatic --noinput
"$VENV/bin/python" manage.py seed_restaurant --if-empty
"$VENV/bin/python" manage.py fill_english

WSGI_FILE="/var/www/${DOMAIN//./_}_wsgi.py"
if [ -f "$WSGI_FILE" ]; then
  cat > "$WSGI_FILE" <<PY
import os
import sys

path = "$BACKEND"
if path not in sys.path:
    sys.path.insert(0, path)
os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"

from django.core.wsgi import get_wsgi_application
application = get_wsgi_application()
PY
  touch "$WSGI_FILE"
  echo "WSGI file updated and site reloaded: $WSGI_FILE"
else
  echo "No web app yet: create it in the Web tab, then run this script again."
fi
echo
echo "Done. Site: https://$DOMAIN"
