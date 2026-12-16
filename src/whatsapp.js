import crypto from 'node:crypto';
import { config } from './config.js';

const graph = () => `https://graph.facebook.com/${config.whatsapp.graphVersion}`;
const authHeader = () => ({ Authorization: `Bearer ${config.whatsapp.token}` });

/** Check Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifySignature(rawBody, signatureHeader) {
  if (!config.whatsapp.appSecret) return true; // not configured (warned at startup)
  if (!rawBody || !signatureHeader?.startsWith('sha256=')) return false;
  const expected = crypto
    .createHmac('sha256', config.whatsapp.appSecret)
    .update(rawBody)
    .digest('hex');
  const given = signatureHeader.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** Download an image/document a user sent. Returns { buffer, mimeType, size }. */
export async function downloadMedia(mediaId) {
  const metaRes = await fetch(`${graph()}/${mediaId}`, { headers: authHeader() });
  if (!metaRes.ok) {
    throw new Error(`Media lookup failed (${metaRes.status}): ${await metaRes.text()}`);
  }
  const meta = await metaRes.json();

  const fileRes = await fetch(meta.url, { headers: authHeader() });
  if (!fileRes.ok) {
    throw new Error(`Media download failed (${fileRes.status})`);
  }
  const buffer = Buffer.from(await fileRes.arrayBuffer());
  return { buffer, mimeType: meta.mime_type, size: buffer.length };
}

/** Send a plain text reply. */
export async function sendText(to, body) {
  const res = await fetch(`${graph()}/${config.whatsapp.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { ...authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: body.slice(0, 4000), preview_url: false },
    }),
  });
  if (!res.ok) {
    console.error(`Failed to send WhatsApp reply (${res.status}): ${await res.text()}`);
  }
}

/** Mark the incoming message as read (blue ticks), so the sender knows it arrived. */
export async function markRead(messageId) {
  await fetch(`${graph()}/${config.whatsapp.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { ...authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
    }),
  }).catch(() => {});
}
