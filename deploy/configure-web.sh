#!/bin/sh
set -eu

# Accept comma-separated HTTPS origins. Restrict characters before inserting them into HTML and Nginx.
origins=${HOST_ORIGINS:?Set HOST_ORIGINS to the permitted parent origins}
if ! printf '%s\n' "$origins" | awk '
    BEGIN { origin = "^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]+)?$" }
    NR != 1 { exit 1 }
    { n = split($0, parts, ","); for (i = 1; i <= n; i++) if (parts[i] !~ origin) exit 1 }
'; then
    echo 'HOST_ORIGINS must contain exact lowercase HTTPS origins separated by commas' >&2
    exit 1
fi
parents=$(printf '%s' "$origins" | tr ',' ' ')
printf 'add_header Content-Security-Policy "frame-ancestors %s" always;\n' "$parents" > /etc/nginx/pdf-frame-policy.conf
sed -i "s|name=\"pdf-host-origins\" content=\"[^\"]*\"|name=\"pdf-host-origins\" content=\"$origins\"|" /usr/share/nginx/html/index.html
