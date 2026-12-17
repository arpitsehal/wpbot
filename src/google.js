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

/**
 * Append one row to a tab of the bot's spreadsheet (or another spreadsheet the bot created).
 * keepFormat: write into the empty rows below the table instead of inserting new ones, so
 * column formats (dates, amounts) set on those rows are kept.
 */
export async function appendRow(tab, values, { spreadsheetId = config.google.spreadsheetId, keepFormat = false } = {}) {
  const { sheets } = clients();
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${tab}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: keepFormat ? 'OVERWRITE' : 'INSERT_ROWS',
    requestBody: { values: [values] },
  });
}

const OFFICE_DOC = /^application\/(msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document|vnd\.oasis\.opendocument\.text|rtf)$|^text\/(rtf|html)$/;
const OFFICE_SHEET = /^application\/(vnd\.ms-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.oasis\.opendocument\.spreadsheet)$/;
const DOC_EXT = /\.(docx?|odt|rtf|html?)$/i;
const SHEET_EXT = /\.(xlsx?|ods)$/i;
const DOC_MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  odt: 'application/vnd.oasis.opendocument.text', rtf: 'application/rtf', html: 'text/html', htm: 'text/html',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

/** 'doc' or 'sheet' if Drive can convert the file to text for the AI, else null. */
export function convertibleKind(mimeType = '', filename = '') {
  if (OFFICE_DOC.test(mimeType) || DOC_EXT.test(filename)) return 'doc';
  if (OFFICE_SHEET.test(mimeType) || SHEET_EXT.test(filename)) return 'sheet';
  return null;
}

/**
 * Get the text of a Word / Excel / OpenDocument / RTF file by letting Drive convert it to a
 * Google Doc or Sheet, exporting it as text, then deleting the temporary copy.
 */
export async function extractTextViaDrive({ name, mimeType, buffer }) {
  const kind = convertibleKind(mimeType, name);
  if (!kind) return '';
  const { drive } = clients();
  const ext = name.split('.').pop().toLowerCase();
  // WhatsApp sometimes sends these as application/octet-stream; Drive needs the real type to convert.
  const sourceType = convertibleKind(mimeType) ? mimeType : DOC_MIME[ext] ?? mimeType;
  const temp = await drive.files.create({
    requestBody: {
      name: `wpbot-temp-${name}`,
      mimeType: kind === 'sheet' ? 'application/vnd.google-apps.spreadsheet' : 'application/vnd.google-apps.document',
    },
    media: { mimeType: sourceType, body: Readable.from(buffer) },
    fields: 'id',
  });
  try {
    const res = await drive.files.export(
      { fileId: temp.data.id, mimeType: kind === 'sheet' ? 'text/csv' : 'text/plain' },
      { responseType: 'text' },
    );
    return String(res.data ?? '').trim();
  } finally {
    await drive.files.delete({ fileId: temp.data.id }).catch((err) =>
      console.error('Could not delete temporary converted file:', err?.message ?? err));
  }
}

export const TABS = {
  Attendance: ['Logged At', 'Employee', 'WhatsApp Number', 'Event', 'Date', 'Time', 'Notes', 'Original Message'],
  Invoices: ['Logged At', 'Sent By', 'WhatsApp Number', 'Vendor', 'Invoice No.', 'Invoice Date', 'Amount', 'Currency', 'Payment Method', 'File Link'],
  Uploads: ['Logged At', 'Sent By', 'WhatsApp Number', 'Category', 'File Name', 'Summary', 'File Link', 'Classified By'],
};
