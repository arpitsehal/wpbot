# WhatsApp AI bot: sorts documents, invoices and attendance into Google Drive

Employees send messages to your company WhatsApp number:

| They send | The bot |
|---|---|
| Photo or PDF of an invoice, bill, receipt or UPI payment screenshot | Saves it to **Drive › WhatsApp Bot › Invoices** and adds vendor, amount and date to the **Invoices** tab |
| Any other document (ID, contract, letter, report…) | Saves it to **Drive › WhatsApp Bot › Documents** |
| "check in", "checking out", "on leave today", "WFH" | Adds a row to the **Attendance** tab: name, number, event, date, time |
| Photo of an attendance sheet or a check-in selfie | Saves it to **Attendance** and logs the row |

Every file is also listed in the **Uploads** tab with its link. The bot replies on WhatsApp to confirm.

There's no n8n or Zapier. It's a small Node.js server that uses three APIs:

| Job | API | Cost |
|---|---|---|
| Receive and reply to messages | **WhatsApp Cloud API** (Meta, official) | Free for replies to messages that users send you (service conversations) |
| Read the file and decide the category | **Google Gemini API** (`gemini-2.5-flash`) | Free tier through Google AI Studio, no credit card |
| Store files and attendance | **Google Drive API + Google Sheets API** | Free |

If Gemini is down or you hit the free limit, the bot sorts by keywords instead, so nothing gets lost.

---

## Setup (about 30 minutes, one time)

You need Node.js 20 or newer. In this folder run:

```bash
npm install
cp .env.example .env      # on Windows: copy .env.example .env
```

### 1. Gemini API key (free)
1. Go to https://aistudio.google.com/apikey and click **Create API key**.
2. Put it in `.env` as `GEMINI_API_KEY`.

### 2. Google Drive + Sheets
1. Open https://console.cloud.google.com and create a project.
2. Under **APIs & Services › Library**, enable **Google Drive API** and **Google Sheets API**.
3. Under **APIs & Services › OAuth consent screen**: choose **External**, fill in the app name and your email, and add yourself as a test user.
   Then click **Publish app**. If the app stays in "Testing", Google expires the sign-in after 7 days and the bot stops saving.
   You don't need Google to verify the app. Just click through the "unverified app" warning when you sign in.
4. Under **APIs & Services › Credentials**, choose **Create credentials › OAuth client ID › Desktop app**.
   Put the ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
5. Run `npm run google:auth`, open the link it prints, and sign in with the Google account that should own the files.
   Paste the `GOOGLE_REFRESH_TOKEN=...` line it prints into `.env`.
6. Run `npm run google:setup`. This creates the **WhatsApp Bot** folder (with Documents, Invoices, Attendance and Other inside it) and the spreadsheet.
   Paste the printed IDs into `.env`.

The bot only asks for the `drive.file` permission, so it can only see the folders and the sheet it created. It can't see the rest of your Drive.

### 3. WhatsApp Cloud API
1. Go to https://developers.facebook.com, choose **My Apps › Create App › Business**, and add the **WhatsApp** product.
2. On **WhatsApp › API Setup**, copy the **Phone number ID** into `WHATSAPP_PHONE_NUMBER_ID`.
3. Create a permanent token: **Business Settings › System users › Add** (Admin), then **Generate token** with the `whatsapp_business_messaging` and `whatsapp_business_management` permissions.
   Put it in `WHATSAPP_TOKEN`. The temporary token on the API Setup page expires after 24 hours.
4. Under **App Settings › Basic**, copy the **App secret** into `WHATSAPP_APP_SECRET`.
5. Choose any random string for `WHATSAPP_VERIFY_TOKEN`.
6. Optional: to only accept messages from staff, list their numbers in `ALLOWED_NUMBERS`, for example `919876543210,919812345678`.

### 4. Run it and connect the webhook
```bash
npm start
```
Meta has to reach your server over public HTTPS:
- **For testing:** run `npx cloudflared tunnel --url http://localhost:3000` (free, no account) and use the `https://….trycloudflare.com` address it prints.
- **To keep it running:** host it on a free server, such as Render, Railway or a free VM from Oracle Cloud or Google Cloud, and put the same `.env` values there.

In Meta, go to **WhatsApp › Configuration › Webhook**:
- Callback URL: `https://YOUR-URL/webhook`
- Verify token: the same value as `WHATSAPP_VERIFY_TOKEN`
- Click **Verify and save**, then under **Webhook fields** subscribe to **messages**.

Send "check in" to the bot's number. A row should appear in the Attendance tab.

---

## Good to know
- **Data privacy:** On Gemini's free tier, Google may use what you send to improve its products. Invoices and employee data are sensitive.
  If that's a problem, turn on billing for the Gemini key. The paid tier doesn't use your data, and at this volume it costs very little.
- **Free-tier limits:** Gemini Flash allows a limited number of requests per minute and per day. That's plenty for a small or medium team.
  Check the current numbers at https://ai.google.dev/gemini-api/docs/rate-limits. If you go over, the bot falls back to keyword sorting.
- **Groups:** The WhatsApp Cloud API can't read normal WhatsApp groups. Each employee messages the bot's number directly.
- **Supported messages:** text, photos and documents (PDF, Word, Excel and others). Gemini reads images, PDFs and text files directly.
  For Word and Excel files it decides from the file name and caption.
- **Changing the AI model:** Set `GEMINI_MODEL` in `.env`. Any newer Flash model works.

## Files
```
src/index.js       webhook server (verification, signature check, duplicate filtering)
src/processor.js   decides where each message goes and writes to Drive and Sheets
src/ai.js          Gemini classification and extraction, plus the keyword fallback
src/google.js      Drive upload and Sheets append
src/whatsapp.js    download media, send replies
scripts/           one-time Google sign-in and folder/sheet creation
```
