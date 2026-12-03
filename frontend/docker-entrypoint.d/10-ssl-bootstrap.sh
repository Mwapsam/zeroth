#!/bin/sh
# Renders the nginx config. Uses the Let's Encrypt certificate when it exists,
# otherwise a temporary self-signed one, so nginx can start before the first
# certificate is issued (scripts/init-letsencrypt.sh then restarts the web
# container to switch to the real certificate).
set -eu

DOMAIN="${DOMAIN:-zerothzm.com}"
LIVE="/etc/letsencrypt/live/$DOMAIN"
TEMPLATE="/etc/nginx/zbs/default.conf.template"
OUT="/etc/nginx/conf.d/default.conf"

if [ -s "$LIVE/fullchain.pem" ] && [ -s "$LIVE/privkey.pem" ]; then
    CERT="$LIVE/fullchain.pem"
    KEY="$LIVE/privkey.pem"
    echo "ssl-bootstrap: using Let's Encrypt certificate for $DOMAIN"
else
    mkdir -p /etc/nginx/ssl
    CERT=/etc/nginx/ssl/selfsigned.crt
    KEY=/etc/nginx/ssl/selfsigned.key
    if [ ! -s "$CERT" ]; then
        openssl req -x509 -nodes -newkey rsa:2048 -days 30 \
            -subj "/CN=$DOMAIN" -keyout "$KEY" -out "$CERT" >/dev/null 2>&1
    fi
    echo "ssl-bootstrap: no certificate for $DOMAIN yet, using a temporary self-signed one"
fi

sed -e "s#__DOMAIN__#$DOMAIN#g" -e "s#__SSL_CERT__#$CERT#g" -e "s#__SSL_KEY__#$KEY#g" \
    "$TEMPLATE" > "$OUT"
