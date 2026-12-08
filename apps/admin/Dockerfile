# syntax=docker/dockerfile:1

# --- bog'liqliklar ---------------------------------------------------------
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- build -------------------------------------------------------------------
FROM deps AS build
# VITE_* qiymatlari build paytida kodga yoziladi — har bir muhit (staging/production) o'z qiymati bilan yig'iladi
ARG VITE_API_URL=http://localhost:4000
ARG VITE_SITE_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL \
    VITE_SITE_URL=$VITE_SITE_URL
COPY . .
RUN npm run build

# --- tarqatish ---------------------------------------------------------------
# Statik fayllar (dist) nginx orqali; noma'lum yo'l → index.html (marshrutlarni brauzer hal qiladi)
FROM nginx:stable-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Sozlamadagi xato build paytida chiqsin, ishga tushirishda emas
RUN nginx -t
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
