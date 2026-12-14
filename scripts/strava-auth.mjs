#!/usr/bin/env node
// One-time helper: gets a Strava refresh token with read access to all your activities.
// Usage: STRAVA_CLIENT_ID=xxx STRAVA_CLIENT_SECRET=yyy npm run auth
import readline from 'node:readline/promises';

const id = process.env.STRAVA_CLIENT_ID, secret = process.env.STRAVA_CLIENT_SECRET;
if (!id || !secret) {
  console.error('Set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET (from https://www.strava.com/settings/api) first.');
  process.exit(1);
}
const url = `https://www.strava.com/oauth/authorize?client_id=${id}&response_type=code&redirect_uri=http://localhost/exchange_token&approval_prompt=force&scope=read,activity:read_all`;
console.log('\n1. Open this URL, log in and click Authorize:\n\n   ' + url);
console.log('\n2. Your browser will go to a "localhost" page that fails to load. That is expected.');
console.log('   Copy the full URL from the address bar (it contains "code=...").\n');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const pasted = await rl.question('Paste that URL (or just the code): ');
rl.close();
const code = pasted.includes('code=') ? new URL(pasted.trim()).searchParams.get('code') : pasted.trim();
const res = await fetch('https://www.strava.com/oauth/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: id, client_secret: secret, code, grant_type: 'authorization_code' }),
});
const tok = await res.json();
if (!res.ok) { console.error('Token exchange failed:', tok); process.exit(1); }
if (!String(tok.scope ?? '').includes('activity:read') && !pasted.includes('activity:read')) {
  console.warn('\nWarning: make sure you ticked "View data about your private activities" when authorizing.');
}
console.log(`\nAuthorized as ${tok.athlete?.firstname ?? ''} ${tok.athlete?.lastname ?? ''}.`);
console.log('\nAdd these as GitHub repository secrets (Settings → Secrets and variables → Actions):\n');
console.log(`  STRAVA_CLIENT_ID      = ${id}`);
console.log(`  STRAVA_CLIENT_SECRET  = (your client secret)`);
console.log(`  STRAVA_REFRESH_TOKEN  = ${tok.refresh_token}\n`);
