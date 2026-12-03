# Split It Pal

**Trip ka hisaab, sorted.** A free, no-sign-up app for splitting trip expenses with friends in rupees and settling up over UPI.

**Live app:** https://omkardbz123.github.io/slept-it-pal/

Made for group trips and events, like the Goa animal march. It works on any phone, tablet or laptop, installs to your home screen, and keeps working offline.

## Features

- **Trips and people.** Several trips at once, each with its own group. Store everyone's UPI ID and WhatsApp number.
- **Four ways to split.** Equally, by exact amounts, by percentage, or by shares (a couple counts as 2, someone who skipped dinner as 0).
- **Several payers.** When two people paid for one bill, enter how much each paid.
- **Amounts in ₹ with a calculator.** Type `450+320` or `1200/3` in any amount box. Paise are handled exactly, so splits always add up.
- **Automatic categories.** Typing "scooty", "zostel" or "placards" picks Bike rental, Stay or March supplies for you.
- **Settle up with the fewest payments.** Debts are simplified so the group needs the fewest transfers. Turn it off to see exactly who owes whom.
- **UPI payments.** One tap opens GPay, PhonePe, Paytm or any UPI app with the amount filled in, or scan the QR from another phone. Then record the payment.
- **WhatsApp.** Send a full trip summary to the group, or a polite reminder to one person.
- **Share and sync without an account.** Share the trip as a link or QR code. Friends open it, add expenses, and send their link back. Opening it merges everything; deletes and edits sync too.
- **Stats.** Where the money went by category, what each person paid versus their fair share, and spend per day.
- **Export.** Download a CSV for Excel or Google Sheets, or a JSON backup you can restore on any device.
- **Search and filter** expenses by name, person or category.
- **Undo** after deleting an expense or payment.
- **Light and dark mode**, following your phone or set by hand.
- **Installable app (PWA)** with offline support.

## Google sign-in, admins and activity log

- **Sign-in is required** once `googleClientId` is set in `config.js`. Only name, email and profile photo are used.
- **Admins:** emails in `adminEmails` (omkardbz123@gmail.com) are admins of every trip. Whoever creates a trip is its admin too. Admins can make other people admins from the Group tab.
- **Permissions:** everyone can add expenses and edit their own. Only admins can edit or delete other people's entries, change someone else's UPI ID, remove people or rename the trip.
- **Activity tab:** who joined, plus every add, edit, delete, payment, UPI change and admin change, with name, Google email and time. Each expense also shows its own history.

Sign-in tokens and admin rules are checked by the API server (Cloudflare Worker), and trips are stored in Cloudflare D1.

## Backend (Cloudflare Worker + D1)

- Code: `api/` (Worker in `api/src/worker.js`, tables in `api/schema.sql`).
- Live at https://splititpal-api.omkardbz123.workers.dev
- Deploys automatically on every push that changes `api/`, via `.github/workflows/deploy-api.yml`. It needs repo secrets `CLOUDFLARE_API_TOKEN` (Workers + D1 edit) and `CLOUDFLARE_ACCOUNT_ID`.
- Changes sync live between phones (checked every ~12 seconds). Each phone also keeps an offline copy.

## How sharing works

There is no server. Each phone keeps its own copy of the trip in the browser.

1. One person creates the trip and taps **Share** to send the link on WhatsApp (or lets friends scan the QR).
2. Friends open the link and tap **Add trip**, choosing which name is theirs.
3. Anyone can add expenses. To sync, share your link again. When someone opens it, new and changed entries merge in. Nothing is lost, because every entry has its own ID and the newest edit wins.

Tip: pick one person as the "treasurer" who collects everyone's links and shares the final version.

## Privacy

Data stays in your browser's local storage. Nothing is sent anywhere, except when you choose to share a link. The link itself contains the trip, so share it only with your group. Download a backup now and then, since clearing browser data deletes it.

## Run it locally

It's plain HTML, CSS and JavaScript with no build step.

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Files

| File | What it does |
|---|---|
| `index.html` | Page shell |
| `styles.css` | All styling, light and dark themes |
| `app.js` | App logic: splits, balances, sharing, UPI, exports |
| `sw.js` | Service worker for offline use (bump `VERSION` on each release) |
| `manifest.webmanifest` | Install settings and icons |
| `vendor/qrcode.min.js` | QR code generator by Kazuhiko Arase (MIT) |

## License

MIT
