#!/bin/sh
# Issue the first Let's Encrypt certificate.
#
#   DOMAIN=zerothzm.com EMAIL=you@example.com ./scripts/init-letsencrypt.sh
#
# 1. Starts the stack; nginx comes up with a temporary self-signed certificate.
# 2. Asks Let's Encrypt for a certificate via the webroot challenge.
# 3. Restarts nginx so it switches to the real certificate.
# Renewals are then handled by the certbot service in docker-compose.yml.
set -eu

DOMAIN="${DOMAIN:-zerothzm.com}"
EMAIL="${EMAIL:?Set EMAIL to the address Let's Encrypt should use for expiry notices}"
STAGING="${STAGING:-0}"   # STAGING=1 to test against the staging CA first

cd "$(dirname "$0")/.."
mkdir -p certbot/conf certbot/www

export DOMAIN
docker compose up -d --build web

staging_arg=""
[ "$STAGING" = "1" ] && staging_arg="--staging"

docker compose run --rm --entrypoint certbot certbot certonly \
    --webroot -w /var/www/certbot \
    -d "$DOMAIN" --email "$EMAIL" --agree-tos --no-eff-email \
    $staging_arg

docker compose restart web
docker compose up -d certbot
echo "Done: https://$DOMAIN now uses the Let's Encrypt certificate."
