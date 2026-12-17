// One-time, for bots set up before the Invoices spreadsheet existed: creates
// "WhatsApp Bot - Invoices" next to the Invoices folder and prints the line for .env.
import { google } from 'googleapis';
import { config } from '../src/config.js';
import { oauthClient } from '../src/google.js';
import { createInvoiceSpreadsheet } from './invoice-sheet.js';

if (!config.google.refreshToken) {
  console.error('Run "npm run google:auth" first and put GOOGLE_REFRESH_TOKEN in .env.');
  process.exit(1);
}
if (config.google.invoiceSpreadsheetId) {
  console.error(`INVOICE_SPREADSHEET_ID is already set in .env (${config.google.invoiceSpreadsheetId}).`);
  console.error('Remove it first if you really want a new, empty Invoices spreadsheet.');
  process.exit(1);
}

const auth = oauthClient();
const drive = google.drive({ version: 'v3', auth });
const sheets = google.sheets({ version: 'v4', auth });

// Put it in the "WhatsApp Bot" folder, which holds the Invoices folder.
let parentFolderId;
if (config.google.folders.invoice) {
  const meta = await drive.files.get({ fileId: config.google.folders.invoice, fields: 'parents' });
  parentFolderId = meta.data.parents?.[0];
}

const { spreadsheetId, url } = await createInvoiceSpreadsheet({ drive, sheets, parentFolderId });

console.log('Created "WhatsApp Bot - Invoices". Add this line to .env and restart the bot:\n');
console.log(`INVOICE_SPREADSHEET_ID=${spreadsheetId}`);
console.log(`\nSheet: ${url}`);
