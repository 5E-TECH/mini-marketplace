# Qidiruv va takliflar (BE-15)

Mijoz izlagan mahsulotini lotin yoki kirillda, apostrofni qanday yozmasin, so'zni oxirigacha yozmasa yoki xato yozsa ham topadi. Kod: `apps/api/src/search/`, qidiruv kaliti — `src/common/search.ts` va bazadagi `search_key()`.

## Qidiruv kaliti

Mahsulotning `search_text` ustuni = `search_key(artikul + nom (uz) + nom (ru) + brend + qidiruv so'zlari)` — trigger yozadi (faqat qidiruv so'zlari o'zgarganda ham). So'rov ham xuddi shu funksiyadan o'tadi (TypeScript'dagi `searchKey()` bazadagisi bilan aynan bir xil — e2e testda solishtiriladi):

| Qoida | Misol |
| --- | --- |
| Kichik harf | `FUTBOLKA` → `futbolka` |
| Kirill → lotin (rus va o'zbek kirill harflari) | `Футболка` → `futbolka`, `Ўзбек` → `ozbek`, `кроссовки` → `krossovki` |
| Apostroflar tashlanadi | `oʻ`, `o‘`, `o’`, `o'`, `` o` `` → `o` |
| Qolgan belgilar — bo'sh joy | `NF-1042` → `nf 1042`, `Paxta futbolka, oversize!` → `paxta futbolka oversize` |

## Qanday topiladi

1. So'rov so'zlarga bo'linadi (8 tagacha). **Har bir so'z** `search_text` ichida yoki mahsulot kategoriyasida (pastga qarang) bo'lishi kerak, tartibi muhim emas: «oq krossovka» = «krossovka oq». Chala so'z ham topiladi («futbolk»). `%`, `_`, `'`, `<script>` — oddiy matn.
2. Artikul tiresiz yozilsa ham topiladi («nf1042» → NF-1042).
3. Hech narsa topilmasa va har bir so'z kamida 3 harf bo'lsa — **xato yozilganga yaqinlari** (pg_trgm `word_similarity` ≥ 0.45): «futbilka» → futbolkalar. Javobda `fuzzy: true`.
4. Faqat saytda ko'rinadigan mahsulotlar: nashr etilgan va kategoriyasi (otasi ham) ko'rinadi. Qoralama va yashirilgan — yo'q.

**Kategoriya bo'yicha:** so'z kategoriya nomidagi (uz yoki ru) yoki uning qidiruv so'zlaridagi biror so'zning **boshi** bo'lsa — o'sha kategoriya (ota bo'lsa — bolalari bilan) mahsulotlari mos: «kiyim», «одежда», «kiy» → «Kiyim»; «духи», «dux», «aromat» → qidiruv so'zlari «духи, aromat» bo'lgan «Atirlar». So'z o'rtasi mos emas («uxi» — yo'q). Takliflardagi kategoriyalar ham shu qoida bilan (har bir so'z mos kelishi kerak). Ikkala joyda bitta yordamchi — `categoryWords()` (`src/common/search.ts`).

## Qidiruv so'zlari (sinonimlar)

Nomida yo'q, lekin xaridor yozishi mumkin bo'lgan so'zlar: «смазка», «lubrikant», «kattalar uchun», «духи», «hid». Admin panelda vergul bilan yoziladi, **saytda ko'rinmaydi** (ochiq API javobida yo'q), lotin yoki kirill — farqi yo'q (`search_key()`).

- **Mahsulot** (`products.search_keywords`, 500 belgigacha) — `search_text` ga qo'shiladi: so'z ichida ham topiladi (nomdek), xato yozilgan so'z ham (trigram).
- **Kategoriya** (`categories.search_keywords`, 500 belgigacha) — kategoriya nomidek ishlaydi: so'z boshi bo'yicha, kategoriyaning hamma mahsulotlari chiqadi, takliflarda kategoriya chiqadi. Xato yozilgan so'zda (fuzzy) kategoriya ishtirok etmaydi.
- Bo'sh satr — `null` (o'chirish); o'zgarishi jurnalga yoziladi («Qidiruv soʻzlari»); mahsulot nusxasiga o'tadi.

**Mosligi bo'yicha tartib:** artikul aynan mos — birinchi, artikul boshi mos — keyin; so'z nomda to'liq bor > so'z boshi mos > so'z ichida; nom shu so'z bilan boshlansa — biroz yuqori; teng bo'lsa — ko'proq buyurtma qilingan, keyin ko'proq ko'rilgan.

## API (ochiq)

| So'rov | Nima qaytadi |
| --- | --- |
| `GET /catalog/search?q=&lang=&category=&onSale=&sort=relevance\|cheap\|expensive\|new&page=&pageSize=` | Natijalar (mahsulot kartalari), `total`, `fuzzy`, tablar (`facets.categories` — filtrsiz natijalardagi kategoriyalar soni, `facets.onSale`), topilmasa — `popularQueries` |
| `GET /catalog/search/suggest?q=&lang=` | Takliflar: `queries` (mashhur so'rovlar), `categories` (ota nomi, mahsulotlar soni), `products` (6 tagacha: rasm `thumbnailUrl`, narx, artikul), `total` («Barcha natijalar (N)»), `query` |
| `GET /catalog/search/popular?lang=&limit=` | Mashhur so'rovlar |
| `POST /track/search` | Qidiruv bajarildi (mashhur so'rovlar hisobi uchun) |

Chekka holatlar: bo'sh so'rov — takliflarda faqat mashhur so'rovlar; 1 harf — mahsulotlarsiz (so'rov va kategoriya); 2000 belgigacha xato yo'q (uzun so'rov qisqartiriladi), undan uzuni — 400.

**Tezlik** (5 000 mahsulot, lokal): takliflar — eng og'ir holatda (deyarli hammasi mos) ~80 ms, xato yozilgan so'z ~55 ms, artikul ~8 ms. Talab — 200 ms dan kam.

## Sayt (FE-05) uchun

- Takliflarni yozish paytida so'rang (debounce ~150–200 ms). Javobdagi `query` hozirgi matn bilan bir xil bo'lmasa — eski javob, tashlab yuboring (tez yozilganda eski javob yangisini bosib ketmaydi). Takliflar 60 soniya keshlanadi (`Cache-Control`).
- Natijalar sahifasi brauzerda ochilganda `POST /track/search` yuboring: `{ sessionId, query, lang }` (`sessionId` — [analytics.md](analytics.md) dagi bilan bir xil). Yozish paytida yubormang.
- Mos qismni ajratib ko'rsatish (highlight) — saytda: so'rov va nom `searchKey` qoidasi bilan solishtiriladi.

## Mashhur so'rovlar

- So'nggi 30 kundagi qidiruvlar soni bo'yicha, **til bo'yicha alohida** (`search_query_stats`: kun, til, kalit → son).
- Bitta sessiyada bir kunda bir xil so'rov bir marta; botlar sanalmaydi; 2 harfdan qisqa — sanalmaydi.
- Natijalar sonini **server** hisoblaydi: natija bermagan so'rov (masalan, tasodifiy yoki yomon so'z) ro'yxatga chiqmaydi.
- Ko'rsatiladigan matn — mijoz yozgan ko'rinish (kichik harf, `<>"` olib tashlangan), masalan «koʻylak».
- Qidiruvlar hali kam bo'lsa — ro'yxat asosiy kategoriyalar nomi bilan to'ldiriladi (bo'sh qolmaydi).
