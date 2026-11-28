# Nafis API

Do'kon sayti va admin panel uchun backend: NestJS 12, Prisma 7 (PostgreSQL), Redis + BullMQ, S3 (MinIO).

## Tez ishga tushirish (~10 daqiqa)

Kerak: Node.js 24 (`.nvmrc`), Docker + Docker Compose. Mac'da Docker Desktop o'rniga Colima ham bo'ladi:

```bash
brew install colima docker docker-compose && colima start --cpu 2 --memory 2
```

### 1-usul: hammasi Docker'da

Repo ildizida:

```bash
docker compose up -d --build
curl localhost:4000/health
```

Javob `{"status":"ok","checks":{"database":"ok","redis":"ok","storage":"ok"},...}` bo'lsa, hammasi ishlayapti. Swagger: <http://localhost:4000/docs>.

### 2-usul: API kompyuterda, xizmatlar Docker'da (kundalik ish uchun)

```bash
# repo ildizida
docker compose up -d postgres redis minio

# apps/api ichida
cp .env.example .env
npm install
npm run db:migrate
npm run db:seed      # sinov ma'lumotlari: kategoriyalar, 50 mahsulot, aksiyalar, buyurtmalar, 2 admin
npm run start:dev
```

API: <http://localhost:4000>, Swagger: <http://localhost:4000/docs>.

Portlar boshqa dastur bilan to'qnashsa, repo ildizidagi `.env` da o'zgartiring (`.env.example` ga qarang) va `apps/api/.env` dagi URL'larni moslang.

## Buyruqlar

| Buyruq | Nima qiladi |
| --- | --- |
| `npm run start:dev` | API'ni o'zgarishlarni kuzatib ishga tushiradi |
| `npm run build` | Prisma klientini yaratadi va `dist/` ga yig'adi |
| `npm run lint` | Kod tekshiruvi (oxlint, ogohlantirish ham xato hisoblanadi) |
| `npm run typecheck` | TypeScript tekshiruvi |
| `npm test` | Unit testlar (tashqi xizmatlarsiz) |
| `npm run test:e2e` | Haqiqiy baza, Redis va MinIO bilan testlar (avval `docker compose up -d postgres redis minio`). Alohida `nafis_test` bazasida — ish bazasiga tegmaydi |
| `npm run db:migrate` | Migratsiyalarni qo'llaydi (qayta ishga tushirilsa ham xavfsiz) |
| `npm run db:migrate:dev -- --name <nom>` | Sxema o'zgargach yangi migratsiya yaratadi |
| `npm run db:seed` | Sinov ma'lumotlari (baza bo'sh bo'lsa). `-- --reset` — tozalab qayta to'ldiradi |
| `npm run db:studio` | Bazani brauzerda ko'rish |

Ma'lumotlar modeli, qoidalar va indekslar: [docs/database.md](../../docs/database.md).

## Muhit o'zgaruvchilari

To'liq ro'yxat va izohlar — [.env.example](.env.example). Majburiy kalit yetishmasa yoki noto'g'ri bo'lsa, API ishga tushmaydi va qaysi kalit ekanini aytadi:

```text
Muhit o'zgaruvchilari noto'g'ri yoki yetishmaydi (.env.example ga qarang):
  - DATABASE_URL: majburiy, masalan: postgresql://nafis:nafis@localhost:5433/nafis
```

## Xato javoblari

Hamma xatolar bitta formatda qaytadi:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Ma'lumotlar noto'g'ri to'ldirilgan",
  "fields": [{ "field": "phone", "message": "Juda kichik: ..." }],
  "path": "/orders",
  "requestId": "b7331800-...",
  "timestamp": "2026-11-28T10:00:00.000Z"
}
```

- `code` — frontend shu bo'yicha o'z tilida xabar chiqaradi (`NOT_FOUND`, `VALIDATION_ERROR`, `UNAUTHORIZED`, ...).
- `fields` — faqat ma'lumot tekshiruvi xatolarida.
- `requestId` — javob sarlavhasida ham (`x-request-id`); logdan xatoni shu bo'yicha topasiz.
- Kutilmagan xatoda mijozga faqat umumiy xabar boradi, tafsilot va stack trace logga yoziladi.

O'z kodingiz bilan xato qaytarish: `throw new AppException(HttpStatus.CONFLICT, 'SLUG_TAKEN', 'Bu havola band')`.

## Tuzilma

```text
src/
  main.ts            ishga tushirish (avval muhit o'zgaruvchilari tekshiriladi)
  app.setup.ts       xavfsizlik sarlavhalari, CORS, validatsiya, xato filtri, Swagger
  config/env.ts      muhit o'zgaruvchilari sxemasi
  common/            xato formati, request ID, validatsiya, Toshkent vaqti, uz/ru, slug, parol hash
  prisma/            PrismaService (bitta ulanishlar havzasi); seed/ — sinov ma'lumotlari
  redis/             Redis klienti (kesh)
  storage/           S3/MinIO (bucket yo'q bo'lsa yaratiladi)
  queue/             BullMQ: umumiy sozlama va «system» navbati
  health/            GET /health, GET /health/live
  system/            sinov vazifasi (faqat development/staging; productionda 404)
prisma/
  schema.prisma      ma'lumotlar modeli (docs/database.md)
  migrations/        migratsiyalar
test/
  database/          ma'lumotlar modeli testlari (cheklovlar, 5,000 mahsulotda tezlik, seed)
```

## Holat tekshiruvi

- `GET /health` — baza, Redis va fayl xotirasi. Hammasi ishlasa 200, bittasi ishlamasa 503 va qaysi biri ekani.
- `GET /health/live` — faqat jarayon tirikligi (Docker healthcheck uchun; tashqi xizmatlarga tegmaydi).

Baza yoki Redis vaqtincha o'chsa API yiqilmaydi: `/health` xatoni ko'rsatadi, xizmat qaytgach o'zi tiklanadi.
