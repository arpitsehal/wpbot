import 'dotenv/config';

function env(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value.trim();
}

export const config = {
  port: Number(env('PORT', 3000)),
  timezone: env('TIMEZONE', 'Asia/Kolkata'),

  whatsapp: {
    token: env('WHATSAPP_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    verifyToken: env('WHATSAPP_VERIFY_TOKEN'),
    appSecret: env('WHATSAPP_APP_SECRET'),
    graphVersion: env('GRAPH_API_VERSION', 'v23.0'),
    allowedNumbers: env('ALLOWED_NUMBERS', '')
      .split(',')
      .map((n) => n.replace(/\D/g, ''))
      .filter(Boolean),
  },

  gemini: {
    apiKey: env('GEMINI_API_KEY'),
    model: env('GEMINI_MODEL', 'gemini-2.5-flash'),
  },

  google: {
    clientId: env('GOOGLE_CLIENT_ID'),
    clientSecret: env('GOOGLE_CLIENT_SECRET'),
    refreshToken: env('GOOGLE_REFRESH_TOKEN'),
    folders: {
      document: env('DRIVE_FOLDER_DOCUMENTS'),
      invoice: env('DRIVE_FOLDER_INVOICES'),
      attendance: env('DRIVE_FOLDER_ATTENDANCE'),
      other: env('DRIVE_FOLDER_OTHER'),
    },
    spreadsheetId: env('SPREADSHEET_ID'),
    // Separate "WhatsApp Bot - Invoices" spreadsheet. If empty, invoices go to the Invoices tab above.
    invoiceSpreadsheetId: env('INVOICE_SPREADSHEET_ID'),
  },
};

export function assertConfig() {
  const required = {
    WHATSAPP_TOKEN: config.whatsapp.token,
    WHATSAPP_PHONE_NUMBER_ID: config.whatsapp.phoneNumberId,
    WHATSAPP_VERIFY_TOKEN: config.whatsapp.verifyToken,
    GEMINI_API_KEY: config.gemini.apiKey,
    GOOGLE_CLIENT_ID: config.google.clientId,
    GOOGLE_CLIENT_SECRET: config.google.clientSecret,
    GOOGLE_REFRESH_TOKEN: config.google.refreshToken,
    DRIVE_FOLDER_DOCUMENTS: config.google.folders.document,
    DRIVE_FOLDER_INVOICES: config.google.folders.invoice,
    DRIVE_FOLDER_ATTENDANCE: config.google.folders.attendance,
    DRIVE_FOLDER_OTHER: config.google.folders.other,
    SPREADSHEET_ID: config.google.spreadsheetId,
  };
  const missing = Object.entries(required)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    console.error(`Missing settings in .env: ${missing.join(', ')}`);
    console.error('See README.md for setup steps.');
    process.exit(1);
  }
  if (!config.google.invoiceSpreadsheetId) {
    console.warn('INVOICE_SPREADSHEET_ID is empty: invoices go to the Invoices tab of the main sheet with fewer details. Run "npm run google:invoices" to create the Invoices spreadsheet.');
  }
  if (!config.whatsapp.appSecret) {
    console.warn('WARNING: WHATSAPP_APP_SECRET is empty, so webhook signatures are NOT verified.');
  }
}
