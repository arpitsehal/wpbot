import { GoogleGenAI, Type } from '@google/genai';
import { config } from './config.js';

let client;
const gemini = () => (client ??= new GoogleGenAI({ apiKey: config.gemini.apiKey }));

// File types Gemini can read directly. Others (Word, Excel…) are classified from name + caption.
const READABLE = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|text\/(plain|csv))$/;
const MAX_INLINE_BYTES = 15 * 1024 * 1024; // Gemini inline request limit is ~20 MB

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
      properties: {
        vendor: { type: Type.STRING, nullable: true },
        invoice_number: { type: Type.STRING, nullable: true },
        invoice_date: { type: Type.STRING, nullable: true, description: 'YYYY-MM-DD' },
        amount: { type: Type.NUMBER, nullable: true, description: 'Total amount paid' },
        currency: { type: Type.STRING, nullable: true, description: 'ISO code, e.g. INR' },
        payment_method: { type: Type.STRING, nullable: true },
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
 *          mimeType?: string, senderName: string, receivedAt: string}} input
 */
export async function classify(input) {
  const parts = [];
  const canRead = input.buffer && READABLE.test(input.mimeType ?? '') && input.buffer.length <= MAX_INLINE_BYTES;
  if (canRead) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.buffer.toString('base64') } });
  }
  parts.push({
    text: [
      'You sort messages that employees send to the company WhatsApp bot.',
      'Classify the message and extract fields. Use null for anything not present; never guess.',
      `Sender: ${input.senderName}`,
      `Received at (local time): ${input.receivedAt}`,
      input.filename ? `File name: ${input.filename}` : '',
      input.mimeType ? `File type: ${input.mimeType}${canRead ? '' : ' (content not attached)'}` : '',
      input.caption ? `Caption: ${input.caption}` : '',
      input.text ? `Message: ${input.text}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await gemini().models.generateContent({
        model: config.gemini.model,
        contents: [{ role: 'user', parts }],
        config: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
      });
      return { ...JSON.parse(res.text), source: 'ai' };
    } catch (err) {
      const rateLimited = err?.status === 429 || /429|RESOURCE_EXHAUSTED/.test(String(err?.message));
      console.error(`Gemini error (attempt ${attempt}):`, err?.message ?? err);
      if (rateLimited && attempt === 1) {
        await new Promise((r) => setTimeout(r, 15_000)); // free tier is per-minute limited
        continue;
      }
      break;
    }
  }
  return fallbackClassify(input);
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
