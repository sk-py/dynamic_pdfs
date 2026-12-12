#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PDF_VERSION=${1:?Usage: sh deploy.sh v1.0.0}
compose() { docker compose -f compose.prod.yml "$@"; }
compose pull
compose run --rm migrate
compose up -d --wait --wait-timeout 180
compose exec -T web wget -q -O - http://127.0.0.1:8080/api/health
printf '\nDeployed %s\n' "$PDF_VERSION"
