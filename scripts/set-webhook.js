// Points Meta's WhatsApp webhook at your server, so you don't have to find the setting in Meta's dashboard.
// Usage: npm run whatsapp:webhook https://your-address.trycloudflare.com
import { config } from '../src/config.js';

const { token, appSecret, verifyToken, graphVersion } = config.whatsapp;
const graph = `https://graph.facebook.com/${graphVersion}`;

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: npm run whatsapp:webhook https://your-public-address');
  process.exit(1);
}
if (!token || !appSecret || !verifyToken) {
  console.error('Fill WHATSAPP_TOKEN, WHATSAPP_APP_SECRET and WHATSAPP_VERIFY_TOKEN in .env first.');
  process.exit(1);
}

const base = arg.replace(/\/+$/, '').replace(/\/webhook$/, '');
if (!base.startsWith('https://')) {
  console.error('The address must start with https:// (Meta only calls HTTPS webhooks).');
  process.exit(1);
}
const callbackUrl = `${base}/webhook`;

async function call(url, options) {
  const res = await fetch(url, options);
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body;
}

try {
  // The app ID is read from the access token, so it doesn't need its own .env setting.
  const debug = await call(`${graph}/debug_token?input_token=${token}&access_token=${token}`);
  const appId = debug.data.app_id;
  const appToken = `${appId}|${appSecret}`;

  // Meta calls the URL with the verify token before saving it, so the bot must already be running.
  await call(`${graph}/${appId}/subscriptions`, {
    method: 'POST',
    body: new URLSearchParams({
      object: 'whatsapp_business_account',
      callback_url: callbackUrl,
      verify_token: verifyToken,
      fields: 'messages',
      access_token: appToken,
    }),
  });

  const current = await call(`${graph}/${appId}/subscriptions?access_token=${encodeURIComponent(appToken)}`);
  const wa = current.data.find((s) => s.object === 'whatsapp_business_account');
  console.log(`Webhook set: ${wa.callback_url}`);
  console.log(`Listening for: ${wa.fields.map((f) => f.name).join(', ')}`);
} catch (err) {
  console.error(`Meta refused the webhook: ${err.message}`);
  console.error('Check that "npm start" is running and the address opens "WhatsApp bot is running" in a browser.');
  process.exit(1);
}
