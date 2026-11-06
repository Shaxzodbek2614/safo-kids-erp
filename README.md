# Safo Kids boshqaruv tizimi

Next.js 16, PostgreSQL 17, Drizzle. To'liq talablar: `../docs/TZ.md`.

## Kompyuterda ishga tushirish

```bash
colima start
npm run db:up
npm run dev
```

Brauzerda `http://localhost:3000`. Sinov loginlari `.dev-logins.txt` faylida (GitHub'ga yuklanmaydi).

## Foydali buyruqlar

```bash
npm run import -- /path/to/Kids.xlsx        # bazani Exceldan to'liq qayta yuklaydi
npm run set-password -- email-yoki-telefon parol
npm run db:generate && npm run db:migrate   # sxema o'zgargandan keyin
```

`npm run import` barcha jadvallarni, shu jumladan parollarni tozalaydi.

## Tuzilishi

- `src/db/schema.ts`: baza sxemasi. `drizzle/`: migratsiyalar
- `src/app/actions.ts`: barcha yozish amallari va ularning ruxsat tekshiruvi
- `src/lib/server/load.ts`: sahifalar uchun ma'lumot, rol va filial bo'yicha cheklangan
- `src/lib/server/session.ts`: login va sessiyalar
- `src/lib/data/permissions.ts`: rollar qoidalari
- `src/lib/data/calc.ts`: hisob-kitob qoidalari
- `src/app/(app)/*/page.tsx`: server qismi, `client.tsx`: interfeys
- `scripts/worker.ts`: fon vazifalari (oylik hisoblanma)
- `Dockerfile`, `docker-compose.yml`, `docker/`: server. Yo'riqnoma: `../docs/SERVER.md`
