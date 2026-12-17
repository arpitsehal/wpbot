// One-time: creates the Drive folders and the tracking spreadsheet, then prints the IDs for .env.
import { google } from 'googleapis';
import { config } from '../src/config.js';
import { oauthClient, TABS } from '../src/google.js';
import { createInvoiceSpreadsheet } from './invoice-sheet.js';

if (!config.google.refreshToken) {
  console.error('Run "npm run google:auth" first and put GOOGLE_REFRESH_TOKEN in .env.');
  process.exit(1);
}

const auth = oauthClient();
const drive = google.drive({ version: 'v3', auth });
const sheets = google.sheets({ version: 'v4', auth });

async function folder(name, parent) {
  const res = await drive.files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parent ? { parents: [parent] } : {}),
    },
    fields: 'id',
  });
  return res.data.id;
}

const root = await folder('WhatsApp Bot');
const ids = {
  DRIVE_FOLDER_DOCUMENTS: await folder('Documents', root),
  DRIVE_FOLDER_INVOICES: await folder('Invoices', root),
  DRIVE_FOLDER_ATTENDANCE: await folder('Attendance', root),
  DRIVE_FOLDER_OTHER: await folder('Other', root),
};

// Invoices get their own spreadsheet (below); this one keeps Attendance and the Uploads log.
const tabs = Object.fromEntries(Object.entries(TABS).filter(([tab]) => tab !== 'Invoices'));

const sheet = await sheets.spreadsheets.create({
  requestBody: {
    properties: { title: 'WhatsApp Bot - Attendance', timeZone: config.timezone },
    sheets: Object.keys(tabs).map((title) => ({
      properties: { title, gridProperties: { frozenRowCount: 1 } },
    })),
  },
});
const spreadsheetId = sheet.data.spreadsheetId;

await sheets.spreadsheets.values.batchUpdate({
  spreadsheetId,
  requestBody: {
    valueInputOption: 'RAW',
    data: Object.entries(tabs).map(([tab, headers]) => ({ range: `${tab}!A1`, values: [headers] })),
  },
});

// Make the header rows bold.
await sheets.spreadsheets.batchUpdate({
  spreadsheetId,
  requestBody: {
    requests: sheet.data.sheets.map((s) => ({
      repeatCell: {
        range: { sheetId: s.properties.sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true } } },
        fields: 'userEnteredFormat.textFormat.bold',
      },
    })),
  },
});

// Move the spreadsheet into the "WhatsApp Bot" folder.
const meta = await drive.files.get({ fileId: spreadsheetId, fields: 'parents' });
await drive.files.update({
  fileId: spreadsheetId,
  addParents: root,
  removeParents: (meta.data.parents ?? []).join(','),
  fields: 'id',
});

const invoices = await createInvoiceSpreadsheet({ drive, sheets, parentFolderId: root });

console.log('Created folder "WhatsApp Bot" in your Google Drive. Add these lines to .env:\n');
for (const [k, v] of Object.entries(ids)) console.log(`${k}=${v}`);
console.log(`SPREADSHEET_ID=${spreadsheetId}`);
console.log(`INVOICE_SPREADSHEET_ID=${invoices.spreadsheetId}`);
console.log(`\nAttendance sheet: ${sheet.data.spreadsheetUrl}`);
console.log(`Invoices sheet:   ${invoices.url}`);
