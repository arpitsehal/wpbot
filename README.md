# WhatsApp AI bot: sorts documents, invoices and attendance into Google Drive

Employees send messages to your company WhatsApp number:

| They send | The bot |
|---|---|
| Invoice, bill, receipt or UPI payment screenshot, as a **photo, PDF, Word or Excel file** | Saves the file to **Drive › WhatsApp Bot › Invoices**. The AI reads it and adds a row to the **Invoices spreadsheet**: vendor, GSTIN, invoice no., dates, items, subtotal, tax, total, payment method and status, expense category, and the file link |
| Any other document (ID, contract, letter, report…) | Saves it to **Drive › WhatsApp Bot › Documents** |
| "check in", "checking out", "on leave today", "WFH" | Adds a row to the **Attendance** tab: name, number, event, date, time |
| Photo of an attendance sheet or a check-in selfie | Saves it to **Attendance** and logs the row |
| A file it can't place | Saves it to **Other**, so nothing is lost |

Every file is also listed in the **Uploads** tab with its link. The bot replies on WhatsApp to confirm.

There's no n8n or Zapier. It's a small Node.js server that uses three APIs:

| Job | API | Cost |
|---|---|---|
| Receive and reply to messages | **WhatsApp Cloud API** (Meta, official) | Free for replies to messages that users send you (service conversations) |
| Read the file and decide the category | **Google Gemini API** (`gemini-2.5-flash`) | Free tier through Google AI Studio, no credit card |
| Store files, attendance and invoices (and convert Word/Excel files to text for the AI) | **Google Drive API + Google Sheets API** | Free |

If Gemini is down or you hit the free limit, the bot sorts by keywords instead, so nothing gets lost.

---

## Setup (about 30–45 minutes, one time)

You need Node.js 20 or newer. In this folder run:

```bash
npm install
cp .env.example .env      # on Windows: copy .env.example .env
```

Keep `.env` open in an editor. You'll fill it in as you go. It holds your keys and is never committed to git.

### 1. Gemini API key (free)
1. Go to https://aistudio.google.com/apikey and click **Create API key**.
2. Put it in `.env` as `GEMINI_API_KEY`.

### 2. Google Drive + Sheets
1. Open https://console.cloud.google.com and create a project, for example `wpbot`.
2. Under **APIs & Services › Library**, enable **Google Drive API** and **Google Sheets API**.
3. Open **Google Auth Platform**. This used to be called "OAuth consent screen", and its sections are in the left menu:
   - **Branding:** app name, support email and developer email. Click **Save**.
   - **Audience:** choose how the sign-in should last:

     | Your situation | What to do |
     |---|---|
     | Company Google Workspace account | Set **User type** to **Internal**. Nothing else is needed, and the sign-in never expires. |
     | You have a website | Under **Branding**, add the home page, privacy policy link and authorised domain. Then, under **Audience**, click **Publish app**. |
     | Just testing | Leave it on **Testing** and add your Gmail under **Test users**. The sign-in expires after 7 days; run `npm run google:auth` again to renew it. |

   - Google doesn't need to verify the app. Click through the "unverified app" warning when you sign in.
4. Under **Clients**, click **Create client › Desktop app**.
   Put the ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
5. Run `npm run google:auth` and open the link it prints. Sign in with the Google account that should own the files, then choose **Advanced › Go to wpbot** and **Continue**.
   When the browser says "Done!", copy the `GOOGLE_REFRESH_TOKEN=...` line **from the terminal** into `.env`.
   - If it says "No refresh token returned", remove the app at https://myaccount.google.com/permissions and run `npm run google:auth` again.
6. Run `npm run google:setup`. This creates the **WhatsApp Bot** folder (with Documents, Invoices, Attendance and Other inside it), the **Attendance** spreadsheet and the **Invoices** spreadsheet.
   Paste the 6 printed lines into `.env`.
   - **Already set up before the Invoices spreadsheet existed?** Run `npm run google:invoices` instead. It only creates the Invoices spreadsheet. Paste the printed `INVOICE_SPREADSHEET_ID=` line into `.env` and restart the bot. Old invoice rows stay in the Invoices tab of your first spreadsheet.

The bot only asks for the `drive.file` permission, so it can only see the folders and the sheet it created. It can't see the rest of your Drive.

### 3. WhatsApp Cloud API
1. Go to https://developers.facebook.com, choose **My Apps › Create App**, and pick the **Connect with customers through WhatsApp** use case. On older screens this is **Other › Business**, then add **WhatsApp**.
   Choose or create a Business portfolio.
2. On the app dashboard, open **Customize the Connect with customers through WhatsApp use case › Set up and send messages**. On older screens this is **WhatsApp › API Setup**.
   - Click **Generate** next to the API token and put the token in `WHATSAPP_TOKEN`. It expires after about 24 hours; see [Going live](#going-live) for a permanent one.
   - Copy the **Phone number ID** shown under "Send from" (not the phone number) into `WHATSAPP_PHONE_NUMBER_ID`.
   - Click **Manage recipients** and add each phone you'll test from. WhatsApp sends each one a code to verify.
3. In the left icon bar, open **App settings › Basic** and click **Show** next to **App secret**. Put it in `WHATSAPP_APP_SECRET`.
4. Choose any random word for `WHATSAPP_VERIFY_TOKEN`.
5. Optional: `ALLOWED_NUMBERS` controls who the bot answers.
   - Leave it empty to answer everyone.
   - Or list numbers with the country code and no `+` or spaces: `919876543210,919812345678`. Messages from other numbers are ignored silently.

**The bot doesn't read your personal WhatsApp.** It only sees messages sent to the bot's own number (Meta's test number, or the business number you add later).

### 4. Run it and connect the webhook
You need two terminals, and both must stay open.

**Terminal 1: the bot**
```bash
npm start
```

**Terminal 2: a free public HTTPS link to your PC**
Meta can only reach your bot over public HTTPS. Install cloudflared once (Windows: `winget install --id Cloudflare.cloudflared`; Mac: `brew install cloudflared`), open a **new** terminal, and run:
```bash
cloudflared tunnel --url http://localhost:3000
```
Copy the `https://….trycloudflare.com` address it prints. A brand-new address can take a minute to start working. Opening it in a browser should show **"WhatsApp bot is running"**.
`npx cloudflared …` also works, but its download often hangs, so installing it is more reliable.

**Connect Meta to the link** (with the bot running):
```bash
npm run whatsapp:webhook https://your-address.trycloudflare.com
```
This sets the callback URL and verify token in Meta and subscribes to **messages**, so you don't have to find the webhook page in Meta's dashboard.
The cloudflare address **changes every time you restart cloudflared**. Run this command again whenever it does.

<details>
<summary>Doing it by hand in Meta instead</summary>

Open the WhatsApp use case and find **Configuration › Webhook › Edit**. On older screens this is **WhatsApp › Configuration**.
- Callback URL: `https://YOUR-URL/webhook`
- Verify token: the same value as `WHATSAPP_VERIFY_TOKEN`
- Click **Verify and save**, then under **Webhook fields** subscribe to **messages**.
</details>

### 5. Test it
From a phone you added under **Manage recipients**, message the bot's number on WhatsApp:
- `checking in` adds a row to the Attendance tab, and you get a "Check-in recorded" reply.
- A photo, PDF or Word file of a bill goes to the Invoices folder and adds a row to the Invoices spreadsheet. The reply shows the vendor, invoice number, date and total.
- A PDF goes to the Documents folder.

---

## Where your data is
Everything goes to the Google Drive of the account you signed in with during `npm run google:auth`:
- **Folders:** [drive.google.com](https://drive.google.com) › **My Drive** › **WhatsApp Bot** › Documents, Invoices, Attendance and Other.
- **Attendance spreadsheet:** **WhatsApp Bot - Attendance**, in the same folder, with the tabs **Attendance** and **Uploads** (a log of every file). Older setups call it *WhatsApp Bot - Attendance & Invoices* and also have an Invoices tab.
- **Invoices spreadsheet:** **WhatsApp Bot - Invoices**, in the same folder.
  - **Invoices tab:** one row per invoice, with a link to the original file. Rows the AI couldn't read fully (no total, vendor or date, or the AI was unavailable) say *Yes* under **Needs Review** and are highlighted yellow. The WhatsApp reply also asks the sender to check them.
  - **Summary tab:** invoice count, total amount, and totals by vendor, by expense category and by month. These update on their own.
  - Files the AI can read: photos (JPG, PNG, WEBP, HEIC), PDFs, and Word, Excel, OpenDocument and RTF files. Drive briefly converts Word and Excel files to text, then deletes the temporary copy.
- Text check-ins only go to the sheet. The Attendance *folder* only gets photos and files, such as selfies or register photos.
- To give HR or accounts access, open the folder or sheet and click **Share › Viewer**.

## Testing vs. going live

| | Test number (free, instant) | Production |
|---|---|---|
| Bot's number | Meta's +1 555 test number | Your own business number |
| Who can use it | Up to **5 numbers** added under **Manage recipients**. Meta blocks replies to anyone else. | Anyone |
| Token | Temporary, about 24 hours | Permanent (system user) |
| Where the bot runs | Your PC and a quick tunnel | A server that stays on |

### Going live
1. **Business number:** under **Production number**, add a real number. Use a spare SIM or business number, **not your personal WhatsApp**, because a number connected to the Cloud API stops working in the normal WhatsApp app.
2. **Permanent token:** in **Business Settings › Users › System users**, click **Add**, choose the Admin role and add your app as an asset. Then click **Generate token** with `whatsapp_business_messaging` and `whatsapp_business_management`, and put it in `WHATSAPP_TOKEN`.
3. **Payment method:** add one in Meta Business settings. Meta asks for it for production numbers, even though replies to messages people send you are free.
4. **Always-on hosting:** run the bot on a server instead of your PC, such as Render, Railway or a free VM from Oracle Cloud or Google Cloud. Put the same `.env` values there and run `npm run whatsapp:webhook https://your-server` once.
5. **Google sign-in:** make sure the Google app is **Internal** or **Published** (step 2.3). If it's still in Testing, the bot stops saving after 7 days.

## Troubleshooting

| Problem | Fix |
|---|---|
| No reply on WhatsApp | Check that both terminals are running and that the cloudflare link opens in a browser. Then run `npm run whatsapp:webhook <link>` again. |
| Reply works for you but not a colleague | On the test number, add them under **Manage recipients**, and check `ALLOWED_NUMBERS`. |
| The bot suddenly stops replying after a day | The temporary WhatsApp token expired. Generate a new one and paste it into `.env`, or create a permanent one. |
| Files stop saving after a week | Google sign-in expired because the app is in Testing. Run `npm run google:auth` again and publish the app or set it to Internal. |
| `.env` changes have no effect | Restart the bot: press **Ctrl+C** in terminal 1, then run `npm start`. |
| `npx cloudflared` seems stuck | Install cloudflared with winget or brew (see step 4). |

## Good to know
- **Data privacy:** On Gemini's free tier, Google may use what you send to improve its products. Invoices and employee data are sensitive.
  If that's a problem, turn on billing for the Gemini key. The paid tier doesn't use your data, and at this volume it costs very little.
- **Free-tier limits:** Gemini Flash allows a limited number of requests per minute and per day. That's plenty for a small or medium team.
  Check the current numbers at https://ai.google.dev/gemini-api/docs/rate-limits. If you go over, the bot falls back to keyword sorting.
- **Groups:** The WhatsApp Cloud API can't read normal WhatsApp groups. Each employee messages the bot's number directly.
- **Supported messages:** text, photos and documents (PDF, Word, Excel and others). Gemini reads images, PDFs and text files directly.
  For Word and Excel files it decides from the file name and caption.
- **Changing the AI model:** Set `GEMINI_MODEL` in `.env`. Any newer Flash model works.

## Commands
| Command | What it does |
|---|---|
| `npm start` | Runs the bot on `PORT` (default 3000) |
| `npm run google:auth` | One-time Google sign-in; prints `GOOGLE_REFRESH_TOKEN` |
| `npm run google:setup` | Creates the Drive folders and the spreadsheet; prints their IDs |
| `npm run whatsapp:webhook <url>` | Points Meta's webhook at `<url>/webhook` |
| `npm test` | Runs the keyword-fallback tests |

## Files
```
src/index.js            webhook server (verification, signature check, duplicate filtering)
src/processor.js        decides where each message goes and writes to Drive and Sheets
src/ai.js               Gemini classification and extraction, plus the keyword fallback
src/google.js           Drive upload and Sheets append
src/whatsapp.js         download media, send replies
src/config.js           reads .env
src/time.js             dates and times in TIMEZONE
scripts/google-auth.js  one-time Google sign-in
scripts/setup-drive.js  creates the folders and spreadsheet
scripts/set-webhook.js  sets Meta's webhook URL through the Graph API
```
