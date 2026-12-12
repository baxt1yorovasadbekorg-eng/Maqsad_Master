# Uyum Mebel — hisobot sayti: barcha ma'lumotlar

Uyum va Mono butunlay alohida: alohida kod tarmog'i, alohida Railway loyihasi, alohida tokenlar va alohida ma'lumot diski. Bir-birining ma'lumoti o'tmaydi.

## Manzillar
| Nima | Manzil |
|---|---|
| Mijoz sayti | https://web-production-8f49d13b.up.railway.app |
| Admin panel | https://admin-production-ea746d34.up.railway.app |
| Maxfiylik sahifasi (Meta ilovasi uchun) | https://web-production-8f49d13b.up.railway.app/privacy.html |
| Railway loyihasi | https://railway.com/project/7a0fa3a2-e686-4be2-9873-e0e199e01fc6 (uyum-hisobot) |
| Kod | GitHub: `Maqsad_Master`, tarmoq `uyum-tariflar` |

Mono alohida: Railway loyihasi `mono-hisobot`, kod tarmog'i `claude/nice-mccarthy-tmg6ep`.

## Railway: uyum-hisobot loyihasi
Ikkita servis, ikkalasi `uyum-tariflar` tarmog'idan ishlaydi:

**web** — mijoz sayti (doimiy disk: `/data`, tariflar, cheklar, raqobatchilar ro'yxati shu yerda)

| O'zgaruvchi | Qiymati / nima |
|---|---|
| `META_ACCESS_TOKEN` | Uyum Meta tokeni (o'zingiz qo'yasiz) |
| `META_AD_ACCOUNT_ID` | 27660535650302578 |
| `BRAND_NAME` | Uyum Mebel |
| `SITE_PASSWORD` | mijoz paroli |
| `ADMIN_PASSWORD` | admin paroli (o'zingiz qo'yasiz; admin servisdagi bilan bir xil) |
| `BILLING_ENABLED` / `BILLING_START` | 1 / 2026-12-01 |
| `TG_BOT_TOKEN` | Uyumning alohida boti (to'lov chekini tasdiqlash uchun) |
| `TG_ADMIN_USERNAME` | chek tasdiqlash xabari boradigan Telegram username (@ belgisisiz) |
| `PAY_CARD` / `PAY_CARD_NAME` | to'lov kartasi va egasi (admin paneldan ham qo'shsa bo'ladi) |
| `LAUNCH_ENABLED`, `LAUNCH_MAX_BUDGET`, `INSTAGRAM_PROFILE_URL` | target yoqish sozlamalari |
| `TZ_NAME` | Asia/Tashkent |
| `ADLIB_ACCESS_TOKEN` | raqobatchilar uchun shaxsiy Facebook tokeni (Ad Library API ruxsati bor akkauntdan) |

**admin** — admin panel (doimiy disk: `/data`)

| O'zgaruvchi | Qiymati |
|---|---|
| `APP_MODE` | admin |
| `ADMIN_PASSWORD` | admin paroli (o'zingiz qo'yasiz) |
| `ADMIN_SEED_PROJECTS` | `Uyum Mebel|https://web-production-8f49d13b.up.railway.app` |

## Tariflar (1-dekabrdan, 30 kunlik)
| Tarif | Narx | Nima ochiladi |
|---|---|---|
| Standard | 150 000 so'm | Hisobot, yoqilgan videolar ro'yxati (xarajat va natijalar yashirin) |
| Pro | 250 000 so'm | + natijalar (lid, perepiska, tashrif), kunlik va jami xarajat, har bir video natijasi va bahosi, Excel/PowerPoint/PDF, videoni to'xtatish |
| Max | 300 000 so'm | + videoni qayta yoqish va o'chirish, yangi target yoqish, AI tavsiyalar, sotuv voronkasi (TOF/MOF/BOF) va foyda kalkulyatori, raqobatchilar |

1-dekabrgacha hamma imkoniyat bepul ochiq. Admin parol bilan kirganda doim hammasi ochiq.

## To'lov qanday ishlaydi
1. Mijoz saytda tarifni tanlaydi, kartaga pul o'tkazadi va chek rasmini yuklaydi.
2. Uyum boti `TG_ADMIN_USERNAME` ga chekni yuboradi: "Tasdiqlash" yoki "Rad etish".
3. Tasdiqlansa tarif 30 kunga yoqiladi. Admin panelda ham qo'lda yoqish yoki o'chirish mumkin.
4. Bot ishlashi uchun admin botga bir marta `/start` yozishi kerak.

## Max imkoniyatlari
- **Sotuv voronkasi**: oylik byudjetni (standart $1000, saytda o'zgartiriladi) TOF 20% / MOF 30% / BOF 50% ga bo'ladi va oxirgi 30 kunlik haqiqiy narxlar bilan qamrov, tashrif va murojaatlarni prognoz qiladi. Foyda kalkulyatori: sotib olish foizi va foydani kiritsangiz, reklamadan keyingi sof foydani hisoblaydi.
- **Raqobatchilar analitikasi**: mebel sohasida O'zbekistonda hozir eng ko'p reklama berayotgan 10 ta kompaniya avtomatik chiqadi (Meta reklama kutubxonasidan). "Reklama analitikasi" tugmasi: faol reklamalar soni, shu hafta yangilari, qaysi mahsulotga reklama berayapti, platformalar, ko'p ishlatadigan so'zlari va reklamalarning o'zi. Istalgan raqobatchini nomi bo'yicha ham qidirsa bo'ladi. Byudjetni Meta tijorat reklamalari uchun hech kimga ko'rsatmaydi.

## Xavfsizlik
- Tokenlar faqat Railway Variables'da turadi, kodda ham, chatda ham yo'q.
- Parolni taxmin qilishga qarshi himoya: bitta manzildan 10 daqiqada 30 ta xato urinish bo'lsa, kirish yopiladi.
- Pul ma'lumoti tarifga kirmasa, serverning o'zida olib tashlanadi va brauzerga umuman yuborilmaydi.

## CRM → Meta CAPI (sotuvchi CRM ulanishi)

Endpointlar:
- `POST /api/crm/events` — `{ "events": [{ "type", "id", "date?", "phone?", "ig?", "seller?", "product?" }] }`. Sarlavha: `Authorization: Bearer <CRM_SECRET>`.
- `GET /api/crm/status` — jurnal bo'yicha sanoq (kalit kerak).
- `GET /api/crm/status`, `POST /api/crm/events` brauzerdan CORS bilan ishlaydi.

Bosqichlar (`type`): `inquiry`, `conversation`, `meeting`, `purchase`, `unqualified`. Har biri Meta'ga alohida hodisa.
Optimallashtirish: uchrashuv (`meeting`) asosiy, sotuv (`purchase`) ikkinchi. Bu Ads Manager'da sozlanadi.

Railway o'zgaruvchilari:
- `CRM_SECRET` — endpoint kaliti.
- `CRM_CAPI_LIVE` — `1` bo'lsa Meta'ga haqiqiy yuboradi. Standart: dry-run (faqat jurnal).
- `META_DATASET_ID`, `META_CAPI_TOKEN` — Dataset va CAPI tokeni.
- `CRM_TEST_EVENT_CODE` — ixtiyoriy, Events Manager test kodi.

## Instagram direct xabarlari

- `GET/POST /api/instagram/webhook` — Meta webhook (tasdiqlash va xabarlar).
- `GET /api/instagram/log` — so'nggi xabarlar (`CRM_SECRET` kerak).

Railway o'zgaruvchilari:
- `IG_VERIFY_TOKEN` — Meta webhook sozlamasidagi so'z.
- `IG_ACCESS_TOKEN` — xabar va username uchun token. Bo'lmasa `META_ACCESS_TOKEN` ishlatiladi. Hisobotning `META_ACCESS_TOKEN` ini o'zgartirmang.
- `IG_USER_ID` — Instagram akkauntning raqamli ID'si (avtomatik javob uchun).
- `META_APP_SECRET` — webhook imzosini tekshirish.
- `IG_AUTOREPLY` — `1` bo'lsa avtomatik javob yuboradi. Standart: o'chiq.
- `IG_AUTOREPLY_TEXT` — javob matni (ixtiyoriy).
