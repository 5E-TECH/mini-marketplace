# Nafis — kichik marketplace

Bitta sotuvchining onlayn do'koni va admin paneli. Asosiy trafik Instagram/Facebook reklamasidan keladi, shuning uchun har bir mahsulot sahifasi va buyurtma sahifasi reklamaga to'g'ridan-to'g'ri havola bo'la oladi.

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

## Branchlar

- `feature/*` → PR → `dev` — kundalik ish.
- `dev` → `test` — staging'ga chiqarish.
- `test` → `main` — production, faqat egasi qo'lda chiqaradi.

`dev`, `test` va `main` ga to'g'ridan-to'g'ri push qilinmaydi, hamma o'zgarish PR orqali kiradi.

## Talablar

- Node.js 24 (`.nvmrc`), npm 11
- Docker + Docker Compose (Mac'da Colima)
