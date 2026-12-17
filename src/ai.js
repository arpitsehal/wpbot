import { GoogleGenAI, Type } from '@google/genai';
import { config } from './config.js';
import { EXPENSE_CATEGORIES } from './invoice.js';

let client;
const gemini = () => (client ??= new GoogleGenAI({ apiKey: config.gemini.apiKey }));

// File types Gemini can read directly. Others (Word, Excel…) are classified from name + caption.
const READABLE = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|text\/(plain|csv))$/;
const MAX_INLINE_BYTES = 15 * 1024 * 1024; // Gemini inline request limit is ~20 MB
const MAX_TEXT_CHARS = 40_000;

const schema = {
  type: Type.OBJECT,
  properties: {
    category: {
      type: Type.STRING,
      enum: ['invoice', 'document', 'attendance', 'other'],
      description:
        'invoice = bill, receipt, payment proof/screenshot, UPI/bank transfer. ' +
        'attendance = check-in/check-out, leave, work-from-home, attendance sheet or selfie. ' +
        'document = any other work document (ID, contract, letter, report, certificate). ' +
        'other = greetings, questions, unrelated chat.',
    },
    summary: { type: Type.STRING, description: 'One short sentence describing the content.' },
    suggested_filename: {
      type: Type.STRING,
      description: 'Short descriptive file name without extension, e.g. "Amazon_invoice_INV1234".',
    },
    invoice: {
      type: Type.OBJECT,
      nullable: true,
      description: 'Fill only when category is invoice.',
      properties: {
        vendor: { type: Type.STRING, nullable: true, description: 'Seller / shop / payee name' },
        vendor_tax_id: { type: Type.STRING, nullable: true, description: 'Seller GSTIN, VAT or tax ID' },
        invoice_number: { type: Type.STRING, nullable: true, description: 'Invoice, bill, receipt or UPI transaction/UTR number' },
        invoice_date: { type: Type.STRING, nullable: true, description: 'YYYY-MM-DD' },
        due_date: { type: Type.STRING, nullable: true, description: 'YYYY-MM-DD' },
        bill_to: { type: Type.STRING, nullable: true, description: 'Buyer / customer name on the invoice' },
        items: {
          type: Type.STRING,
          nullable: true,
          description: 'Short list of what was bought, e.g. "2x Printer ink; 1x A4 paper ream". Max 200 characters.',
        },
        subtotal: { type: Type.NUMBER, nullable: true, description: 'Amount before tax' },
        tax: { type: Type.NUMBER, nullable: true, description: 'Total tax (GST/CGST+SGST/IGST/VAT)' },
        total: { type: Type.NUMBER, nullable: true, description: 'Final amount payable or paid' },
        currency: { type: Type.STRING, nullable: true, description: 'ISO code, e.g. INR' },
        payment_method: { type: Type.STRING, nullable: true, description: 'e.g. UPI, cash, card, bank transfer' },
        payment_status: { type: Type.STRING, nullable: true, enum: ['paid', 'unpaid', 'partially_paid'] },
        expense_category: { type: Type.STRING, nullable: true, enum: EXPENSE_CATEGORIES },
      },
    },
    attendance: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        event: { type: Type.STRING, enum: ['check_in', 'check_out', 'leave', 'wfh', 'other'] },
        date: { type: Type.STRING, nullable: true, description: 'YYYY-MM-DD, only if stated' },
        time: { type: Type.STRING, nullable: true, description: 'HH:MM 24h, only if stated' },
        employee_name: { type: Type.STRING, nullable: true, description: 'Only if stated' },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  required: ['category', 'summary'],
};

/**
 * Classify a WhatsApp message (text and/or file) and pull out the useful fields.
 * @param {{text?: string, caption?: string, filename?: string, buffer?: Buffer,
 *          mimeType?: string, fileText?: string, senderName: string, receivedAt: string}} input
 *   fileText: text already pulled out of a file Gemini can't read itself (Word, Excel).
 */
export async function classify(input) {
  const parts = [];
  const canRead = input.buffer && READABLE.test(input.mimeType ?? '') && input.buffer.length <= MAX_INLINE_BYTES;
  if (canRead) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.buffer.toString('base64') } });
  } else if (input.fileText) {
    parts.push({ text: `--- File content (text extracted from the file) ---\n${input.fileText.slice(0, MAX_TEXT_CHARS)}\n--- End of file content ---` });
  }
  const unreadable = Boolean(input.buffer) && !canRead && !input.fileText;
  parts.push({
    text: [
      'You sort messages that employees send to the company WhatsApp bot.',
      'Classify the message and extract fields. Use null for anything not present; never guess.',
      'For invoices, bills, receipts and payment screenshots, read the whole file carefully: amounts are plain numbers',
      'without currency symbols or commas, and dates are YYYY-MM-DD (Indian bills usually write dates as DD/MM/YYYY).',
      `Sender: ${input.senderName}`,
      `Received at (local time): ${input.receivedAt}`,
      input.filename ? `File name: ${input.filename}` : '',
      input.mimeType ? `File type: ${input.mimeType}${unreadable ? ' (content not attached)' : ''}` : '',
      input.caption ? `Caption: ${input.caption}` : '',
      input.text ? `Message: ${input.text}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await gemini().models.generateContent({
        model: config.gemini.model,
        contents: [{ role: 'user', parts }],
        config: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
      });
      return { ...JSON.parse(res.text), source: 'ai', unreadable };
    } catch (err) {
      const text = String(err?.message);
      const rateLimited = err?.status === 429 || /429|RESOURCE_EXHAUSTED/.test(text);
      // 500/503 "model overloaded" errors are usually gone within seconds.
      const busy = [500, 503].includes(err?.status) || /\b50[03]\b|UNAVAILABLE|INTERNAL/.test(text);
      console.error(`Gemini error (attempt ${attempt}):`, err?.message ?? err);
      if (attempt === MAX_ATTEMPTS || !(rateLimited || busy)) break;
      await new Promise((r) => setTimeout(r, rateLimited ? 15_000 : 4_000 * attempt)); // free tier is per-minute limited
    }
  }
  return { ...fallbackClassify(input), unreadable };
}

/** Keyword-based backup used when Gemini is down or out of free quota. */
export function fallbackClassify({ text = '', caption = '', filename = '' }) {
  const all = `${text} ${caption} ${filename}`.toLowerCase();
  let category = 'other';
  let attendance = null;
  if (/\b(invoice|bill|receipt|payment|paid|upi|txn|transaction)\b/.test(all)) {
    category = 'invoice';
  } else if (/\bcheck(ing)?[\s-]?out\b|\bout time\b|leaving office|\bpunch[\s-]?out\b/.test(all)) {
    category = 'attendance';
    attendance = { event: 'check_out' };
  } else if (/\bcheck(ing)?[\s-]?in\b|\bin time\b|reached office|\bpunch[\s-]?in\b/.test(all)) {
    category = 'attendance';
    attendance = { event: 'check_in' };
  } else if (/\b(leave|sick|absent)\b/.test(all)) {
    category = 'attendance';
    attendance = { event: 'leave' };
  } else if (filename || caption) {
    category = 'document';
  }
  return { category, summary: (caption || text || filename).slice(0, 100), attendance, invoice: null, source: 'keywords' };
}
