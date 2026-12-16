# Tarvuz market — kichik marketplace

Bitta sotuvchining onlayn do'koni va admin paneli. Asosiy trafik Instagram/Facebook reklamasidan keladi, shuning uchun har bir mahsulot sahifasi va buyurtma sahifasi reklamaga to'g'ridan-to'g'ri havola bo'la oladi.

Do'kon nomi — «Tarvuz market» (avval «Nafis»). Logo, favicon va ranglar: [docs/brand/tarvuz/](docs/brand/tarvuz/README.md). Ichki nomlar (`@nafis/*` paketlar, `nafis:` / `nafis-admin:` brauzer kalitlari, `nafis_admin` cookie, baza, `nafis-media` bucket, docker nomlari) ataylab o'zgarmagan: ular almashsa savat, qoralama va kirish sessiyalari yo'qoladi.

## Tuzilma

| Papka | Nima | Texnologiya |
| --- | --- | --- |
| `apps/api` | Backend API | NestJS, Prisma, PostgreSQL, Redis + BullMQ, MinIO |
| `apps/web` | Foydalanuvchi sayti | Next.js (SSR), Tailwind CSS |
| `apps/admin` | Admin panel | React + Vite, Ant Design, TipTap |
| `docs/` | TZ, dizayn, kartalar mezonlari | — |

Har bir qism o'z kartasi bilan quriladi; papka hali yo'q bo'lsa, u keyingi kartalarda qo'shiladi.

## Hujjatlar

- [docs/TZ.md](docs/TZ.md) — texnik topshiriq (doira, muddat, narx).
- [docs/design/](docs/design/) — UI dizayn manbalari (54 ta ekran).
- [docs/cards/](docs/cards/) — Trello kartalarining qabul mezonlari va test punktlari.
- [docs/database.md](docs/database.md) — ma'lumotlar bazasi: jadvallar, qoidalar, indekslar, seed.
- [docs/editor.md](docs/editor.md) — muharrir (TipTap) hujjati sxemasi: ruxsat etilgan bloklar, XSS tozalash, shablonlar.
- [docs/analytics.md](docs/analytics.md) — dashboard raqamlari qanday hisoblanadi, sayt yuboradigan hodisalar, reklama havolalari.
- [docs/search.md](docs/search.md) — qidiruv: lotin/kirill, xato yozilgan so'z, takliflar va mashhur so'rovlar.
- [docs/meta-catalog.md](docs/meta-catalog.md) — Meta katalog feed: maydonlar, `content_ids` qoidasi, Commerce Manager'ga ulash.
- [docs/meta-capi.md](docs/meta-capi.md) — Meta Conversions API: server hodisalari, event_id (dublikatsiz), hash, qayta urinish, Test Events.
- [docs/deploy.md](docs/deploy.md) — serverga chiqarish: server va DNS, birinchi oʻrnatish, yangilash va orqaga qaytarish, SSL, zaxira va tiklash, staging.
- [docs/meta-ads-qa.md](docs/meta-ads-qa.md) — buyurtma sahifasi bilan reklama (META-06): hodisalar kodda qayerda, test serverda Events Manager, Ads Manager va Instagram tekshiruvi.

## Branchlar

- `feature/*` → PR → `dev` — kundalik ish.
- `dev` → `test` — staging'ga chiqarish.
- `test` → `main` — production, faqat egasi qo'lda chiqaradi.

`dev`, `test` va `main` ga to'g'ridan-to'g'ri push qilinmaydi, hamma o'zgarish PR orqali kiradi.

## Ishga tushirish

Kerak: Node.js 24 (`.nvmrc`), Docker + Docker Compose (Mac'da Colima ham bo'ladi).

```bash
docker compose up -d --build
curl localhost:4000/health
```

API, PostgreSQL, Redis, MinIO, sayt va admin panel ko'tariladi. Batafsil va kundalik ish tartibi — [apps/api/README.md](apps/api/README.md).

Sayt — http://localhost:3000 ([apps/web/README.md](apps/web/README.md)), admin panel — http://localhost:5173
([apps/admin/README.md](apps/admin/README.md)). Sayt yoki admin panelni `npm run dev` bilan ishlatsangiz, avval
konteynerini to'xtating (port bir xil): `docker compose stop web admin`.
