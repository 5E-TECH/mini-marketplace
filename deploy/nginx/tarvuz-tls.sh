#!/bin/sh
# /etc/nginx/tls → Let's Encrypt sertifikati (/etc/letsencrypt/live/<CERT_NAME>) bor boʻlsa oʻsha,
# boʻlmasa vaqtinchalik self-signed (birinchi ishga tushirishda nginx baribir turishi va certbot HTTP-01
# tekshiruvidan oʻtishi uchun). Sertifikat olingach: deploy/certs.sh shu skriptni chaqirib nginx ni reload qiladi.
set -eu

name=${CERT_NAME:-${SITE_HOST:?}}
live="/etc/letsencrypt/live/$name"
self=/etc/nginx/selfsigned

if [ -s "$live/fullchain.pem" ] && [ -s "$live/privkey.pem" ]; then
  target=$live
else
  if [ ! -s "$self/fullchain.pem" ] || [ ! -s "$self/privkey.pem" ]; then
    mkdir -p "$self"
    san="DNS:$SITE_HOST,DNS:$ADMIN_HOST,DNS:$API_HOST${WWW_HOST:+,DNS:$WWW_HOST}"
    # Domenlar SAN da; CN qisqa va oʻzgarmas (CN 64 belgidan oshmasligi kerak — uzun domen bilan openssl yiqiladi)
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 30 \
      -subj "/CN=tarvuz-selfsigned" -addext "subjectAltName=$san" \
      -keyout "$self/privkey.pem" -out "$self/fullchain.pem" 2>/dev/null
    chmod 0600 "$self/privkey.pem"
  fi
  target=$self
  echo "tarvuz-tls: Let's Encrypt sertifikati hali yoʻq — vaqtinchalik self-signed (deploy/certs.sh issue bilan oling)" >&2
fi

ln -sfn "$target" /etc/nginx/tls
echo "tarvuz-tls: sertifikat — $target"
