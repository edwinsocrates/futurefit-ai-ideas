const https = require('https');

const CLARIFY_BASE = 'https://api.clarify.ai/v1/workspaces/futurefitai';

function httpsGet(urlStr, depth = 0) {
  if (depth > 5) return Promise.reject(new Error('Too many redirects'));
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const options = {
      hostname: u.hostname,
      port: 443,
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        Authorization: `api-key ${process.env.CLARIFY_API_KEY}`,
        'User-Agent': 'curl/7.88.1',
      },
    };
    const req = https.request(options, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = new URL(res.headers.location, urlStr);
        next.protocol = 'https:';
        res.resume();
        return resolve(httpsGet(next.toString(), depth + 1));
      }
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch (e) { reject(new Error(`JSON parse failed (${res.statusCode}): ${raw.slice(0, 200)}`)); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function extractText(blocks) {
  if (!blocks || !Array.isArray(blocks)) return '';
  const lines = [];
  for (const block of blocks) {
    const text = (block.content ?? [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('');
    if (!text.trim()) continue;
    if (block.type === 'heading') {
      lines.push(`\n## ${text}`);
    } else {
      lines.push(`- ${text}`);
    }
    if (block.children?.length) {
      lines.push(extractText(block.children));
    }
  }
  return lines.join('\n');
}

async function fetchAllMeetings() {
  const meetings = [];
  let url = `${CLARIFY_BASE}/objects/meeting/resources`;
  while (url) {
    const data = await httpsGet(url);
    meetings.push(...(data.data ?? []));
    url = data.links?.next ?? null;
  }
  return meetings;
}

module.exports = { CLARIFY_BASE, httpsGet, extractText, fetchAllMeetings };
