@AGENTS.md

# Ish qoidalari

## Har bir o'zgarish GitHub'ga commit qilinadi

- Har bir tugallangan o'zgarish (kod, sozlama, hujjat) darhol alohida commit qilinadi va GitHub'ga push qilinadi. O'zgarish commit'siz qolib ketmasin.
- Ish `erp` branch'ida bo'ladi va faqat yopiq repoga push qilinadi:

  ```bash
  git push private erp:main
  ```

  `private` — github.com/Shaxzodbek2614/safo-kids-erp (PRIVATE).
- `origin` (github.com/Shaxzodbek2614/safo-kids) ochiq repo: unga `erp` branch'ini, mijoz ma'lumotlarini va server sozlamalarini hech qachon push qilmang.
- Commit qilinmaydigan fayllar: `docs/`, `Kids.xlsx`, `.env*`, `.dev-logins.txt`, `server-logins.txt`, `backup-passphrase.txt`, zaxira nusxalar.
- Commit muallifi GitHub'ning noreply manzili bo'lishi kerak (repo `git config user.email` da sozlangan). Shaxsiy email bilan qilingan commit'ni GitHub rad etadi.
- Commit xabari ingliz tilida, nima va nima uchun o'zgarganini aytadi.
- Serverga deploy qilingan har bir o'zgarish oldin commit qilingan bo'lishi kerak, shunda serverdagi kod har doim GitHub'dagi bilan bir xil bo'ladi.
