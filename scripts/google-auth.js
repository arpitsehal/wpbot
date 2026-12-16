// One-time: sign in with the Google account whose Drive should hold the files,
// then copy the printed GOOGLE_REFRESH_TOKEN into .env.
import http from 'node:http';
import { google } from 'googleapis';
import { config } from '../src/config.js';
import { SCOPES } from '../src/google.js';

if (!config.google.clientId || !config.google.clientSecret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first.');
  process.exit(1);
}

const PORT = 53682;
const redirectUri = `http://localhost:${PORT}/oauth2callback`;
const auth = new google.auth.OAuth2(config.google.clientId, config.google.clientSecret, redirectUri);

const url = auth.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: SCOPES });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, redirectUri);
  if (u.pathname !== '/oauth2callback') return res.end();
  const code = u.searchParams.get('code');
  if (!code) {
    res.end(`Sign-in failed: ${u.searchParams.get('error') ?? 'no code'}`);
    return server.close();
  }
  try {
    const { tokens } = await auth.getToken(code);
    res.end('Done! You can close this tab and go back to the terminal.');
    if (!tokens.refresh_token) {
      console.error('\nNo refresh token returned. Remove the app at https://myaccount.google.com/permissions and run again.');
    } else {
      console.log('\nAdd this line to your .env:\n');
      console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}\n`);
    }
  } catch (err) {
    res.end('Sign-in failed, see terminal.');
    console.error(err.message);
  }
  server.close();
});

server.listen(PORT, () => {
  console.log('Open this link in your browser and sign in:\n');
  console.log(url);
});
