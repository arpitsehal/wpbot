import express from 'express';
import { assertConfig, config } from './config.js';
import { handleMessage } from './processor.js';
import { markRead, sendText, verifySignature } from './whatsapp.js';

assertConfig();

const app = express();
// Keep the raw body so the Meta signature can be checked.
app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

app.get('/', (_req, res) => res.send('WhatsApp bot is running'));

// Meta calls this once when you register the webhook URL.
app.get('/webhook', (req, res) => {
  const ok =
    req.query['hub.mode'] === 'subscribe' &&
    req.query['hub.verify_token'] === config.whatsapp.verifyToken;
  if (ok) return res.status(200).send(req.query['hub.challenge']);
  return res.sendStatus(403);
});

// Meta retries a webhook it thinks failed, so remember recent message ids.
const seen = new Set();
function firstTime(id) {
  if (seen.has(id)) return false;
  seen.add(id);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return true;
}

app.post('/webhook', (req, res) => {
  if (!verifySignature(req.rawBody, req.get('x-hub-signature-256'))) {
    return res.sendStatus(401);
  }
  // Answer Meta at once; the AI + Drive work runs after.
  res.sendStatus(200);

  for (const entry of req.body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      for (const msg of value.messages ?? []) {
        if (!firstTime(msg.id)) continue;
        const contact = value.contacts?.find((c) => c.wa_id === msg.from) ?? value.contacts?.[0];

        if (config.whatsapp.allowedNumbers.length && !config.whatsapp.allowedNumbers.includes(msg.from)) {
          console.warn(`Ignored message from unlisted number ${msg.from}`);
          continue;
        }

        markRead(msg.id);
        handleMessage(msg, contact).catch(async (err) => {
          console.error(`Failed to process message ${msg.id}:`, err);
          await sendText(msg.from, '⚠️ Sorry, something went wrong saving that. Please try again in a minute.');
        });
      }
    }
  }
});

app.listen(config.port, () => {
  console.log(`WhatsApp bot listening on http://localhost:${config.port}`);
  console.log(`Webhook URL path: /webhook   AI model: ${config.gemini.model}`);
});
