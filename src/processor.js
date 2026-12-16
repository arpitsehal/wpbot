import { config } from './config.js';
import { classify } from './ai.js';
import { appendRow, uploadFile } from './google.js';
import { downloadMedia, sendText } from './whatsapp.js';
import { localDate, localDateTime, localTime } from './time.js';

const HELP =
  'Hi! Send me:\n' +
  '• a photo/PDF of an *invoice or payment receipt* → saved to Invoices\n' +
  '• any *document* → saved to Documents\n' +
  '• "check in" / "check out" / "on leave today" → recorded in the Attendance sheet';

const FOLDER_LABEL = { invoice: 'Invoices', document: 'Documents', attendance: 'Attendance', other: 'Other' };

const EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
  'text/plain': 'txt', 'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/msword': 'doc', 'application/vnd.ms-excel': 'xls',
};

/** Stop text like "=IMPORTXML(...)" from being run as a formula in Sheets. */
const cell = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return v;
  const s = String(v);
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
};

const safeName = (s) =>
  String(s ?? '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, '_').slice(0, 80);

/**
 * Handle one incoming WhatsApp message.
 * @param {object} msg     value.messages[i] from the webhook
 * @param {object} contact value.contacts[i] (has profile.name)
 */
export async function handleMessage(msg, contact) {
  const from = msg.from;
  const senderName = contact?.profile?.name || from;
  const sentAt = new Date(Number(msg.timestamp) * 1000);
  const loggedAt = localDateTime(new Date());

  if (msg.type === 'text') {
    const text = msg.text?.body ?? '';
    const result = await classify({ text, senderName, receivedAt: localDateTime(sentAt) });
    if (result.category === 'attendance' && result.attendance) {
      return recordAttendance({ result, from, senderName, sentAt, loggedAt, original: text });
    }
    return sendText(from, HELP);
  }

  if (msg.type !== 'image' && msg.type !== 'document') {
    return sendText(from, `Sorry, I can't process ${msg.type} messages yet.\n\n${HELP}`);
  }

  const media = msg[msg.type];
  const caption = media.caption ?? '';
  const filename = media.filename ?? '';
  const file = await downloadMedia(media.id);
  const mimeType = media.mime_type || file.mimeType;

  const result = await classify({
    buffer: file.buffer, mimeType, filename, caption, senderName, receivedAt: localDateTime(sentAt),
  });
  const category = FOLDER_LABEL[result.category] ? result.category : 'other';

  const ext = filename.includes('.') ? filename.split('.').pop() : EXT[mimeType] ?? 'bin';
  const baseName = safeName(result.suggested_filename || filename.replace(/\.[^.]+$/, '') || msg.type);
  const name = `${localDate(sentAt)}_${safeName(senderName)}_${baseName}.${ext}`;

  const uploaded = await uploadFile({
    folderId: config.google.folders[category],
    name, mimeType, buffer: file.buffer,
  });

  await appendRow('Uploads', [
    loggedAt, senderName, from, category, name, result.summary, uploaded.webViewLink, result.source,
  ].map(cell));

  let extra = '';
  if (category === 'invoice') {
    const inv = result.invoice ?? {};
    await appendRow('Invoices', [
      loggedAt, senderName, from, inv.vendor, inv.invoice_number, inv.invoice_date,
      inv.amount, inv.currency, inv.payment_method, uploaded.webViewLink,
    ].map(cell));
    if (inv.amount != null) extra = `\nAmount: ${inv.currency ?? ''} ${inv.amount}${inv.vendor ? ` (${inv.vendor})` : ''}`;
  }

  if (category === 'attendance' && result.attendance) {
    await recordAttendance({ result, from, senderName, sentAt, loggedAt, original: caption || name, silent: true });
  }

  return sendText(
    from,
    `✅ Saved to *${FOLDER_LABEL[category]}* as ${name}${extra}\n${result.summary ?? ''}`.trim(),
  );
}

async function recordAttendance({ result, from, senderName, sentAt, loggedAt, original, silent }) {
  const a = result.attendance;
  const event = a.event ?? 'other';
  // Use the time the employee wrote; otherwise the time WhatsApp says the message was sent.
  const date = a.date || localDate(sentAt);
  const time = a.time || (event === 'check_in' || event === 'check_out' ? localTime(sentAt) : '');
  const employee = a.employee_name || senderName;

  await appendRow('Attendance', [loggedAt, employee, from, event, date, time, a.notes, original].map(cell));

  if (silent) return;
  const label = { check_in: 'Check-in', check_out: 'Check-out', leave: 'Leave', wfh: 'Work from home' }[event] ?? 'Attendance';
  return sendText(from, `🕘 ${label} recorded for ${employee}: ${date}${time ? ` ${time}` : ''}`);
}
