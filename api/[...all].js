// Vercel serverless entry: every /api/* request lands here.
import { handle } from '../lib/router.js';

export default async function handler(req, res) {
  const done = await handle(req, res);
  if (done === false) {
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'not_found' }));
  }
}
