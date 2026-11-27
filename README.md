# Hisobotchi AI — Mono Mebel reklama paneli

Meta (Facebook) reklama kabineti `24993853063580329` uchun jonli panel:
kompaniyalar, videolar, holati (yoqilgan / o'chiq / o'chirilgan), kunlik byudjet va xarajat.
Saytdan videoni **yoqish / o'chirish / butunlay o'chirish** mumkin. Har amal tasdiqlanadi va Facebookda darhol bajariladi, keyin hisobot yangilanadi.
O'chirilgan (DELETED) videolar statistikaga va jami summaga kirmaydi.

## Ishga tushirish
Node 20+ kerak, qo'shimcha paket yo'q.

    META_ACCESS_TOKEN=... SITE_PASSWORD=... npm start

| O'zgaruvchi | Vazifasi |
|---|---|
| `META_ACCESS_TOKEN` | Meta System User tokeni, `ads_read` + `ads_management` ruxsatlari bilan. Bo'lmasa sayt namuna rejimida ishlaydi |
| `SITE_PASSWORD` | Sayt paroli. Yoqish/o'chirish faqat parol o'rnatilganda ishlaydi |
| `SITE_USER` | Login (standart: `admin`) |
| `META_AD_ACCOUNT_ID` | Standart: `24993853063580329` |
| `TZ_NAME` | Standart: `Asia/Tashkent` |
