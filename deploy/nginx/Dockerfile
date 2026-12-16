# Tashqi proksi (nginx): HTTPS, domenlar, xavfsizlik sarlavhalari, rasmlar (MinIO) va Let's Encrypt.
# Sozlama image ichiga yoziladi: tegi deploy/nginx papkasining git hashʼi (deploy/lib.sh), shuning uchun
# sozlama oʻzgarmagan yangilashda proksi qayta yaratilmaydi, orqaga qaytarishda esa eski sozlama ham qaytadi.
FROM nginx:1.30-alpine

# openssl — sertifikat hali yoʻq paytdagi vaqtinchalik (self-signed) sertifikat va staging paroli (SHA-512) uchun
RUN apk add --no-cache openssl \
  && rm -f /etc/nginx/conf.d/default.conf \
  && mkdir -p /var/cache/nginx/static /var/cache/nginx/media /var/www/acme \
  && echo ok > /etc/nginx/proxy-health.txt

COPY nginx.conf /etc/nginx/nginx.conf
COPY snippets/ /etc/nginx/snippets/
COPY templates/ /etc/nginx/tarvuz-templates/
COPY tarvuz-tls.sh /usr/local/bin/tarvuz-tls
COPY 40-tarvuz-config.sh /docker-entrypoint.d/40-tarvuz-config.sh
RUN chmod 0755 /usr/local/bin/tarvuz-tls /docker-entrypoint.d/40-tarvuz-config.sh

# Sogʻliq tekshiruvi faqat konteyner ichidan (127.0.0.1) ochiq
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/proxy-health || exit 1
