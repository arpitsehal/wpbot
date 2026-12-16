import { Readable } from 'node:stream';
import { google } from 'googleapis';
import { config } from './config.js';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

export function oauthClient() {
  const auth = new google.auth.OAuth2(config.google.clientId, config.google.clientSecret);
  if (config.google.refreshToken) {
    auth.setCredentials({ refresh_token: config.google.refreshToken });
  }
  return auth;
}

let drive;
let sheets;
function clients() {
  if (!drive) {
    const auth = oauthClient();
    drive = google.drive({ version: 'v3', auth });
    sheets = google.sheets({ version: 'v4', auth });
  }
  return { drive, sheets };
}

/** Upload a file into a Drive folder. Returns { id, webViewLink }. */
export async function uploadFile({ folderId, name, mimeType, buffer }) {
  const { drive } = clients();
  const res = await drive.files.create({
    requestBody: { name, parents: [folderId] },
    media: { mimeType, body: Readable.from(buffer) },
    fields: 'id, webViewLink',
  });
  return res.data;
}

/** Append one row to a tab of the bot's spreadsheet. */
export async function appendRow(tab, values) {
  const { sheets } = clients();
  await sheets.spreadsheets.values.append({
    spreadsheetId: config.google.spreadsheetId,
    range: `${tab}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [values] },
  });
}

export const TABS = {
  Attendance: ['Logged At', 'Employee', 'WhatsApp Number', 'Event', 'Date', 'Time', 'Notes', 'Original Message'],
  Invoices: ['Logged At', 'Sent By', 'WhatsApp Number', 'Vendor', 'Invoice No.', 'Invoice Date', 'Amount', 'Currency', 'Payment Method', 'File Link'],
  Uploads: ['Logged At', 'Sent By', 'WhatsApp Number', 'Category', 'File Name', 'Summary', 'File Link', 'Classified By'],
};
