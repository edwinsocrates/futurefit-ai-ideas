#!/usr/bin/env node

// Search all Clarify meeting summaries for a term and print matches with context.
// Usage: CLARIFY_API_KEY=... node search-meetings.js "Edwin"

const { fetchAllMeetings, extractText } = require('./lib/clarify-meetings');

const SEARCH_TERM = process.argv[2];

if (!SEARCH_TERM) {
  console.error('Usage: node search-meetings.js "search term"');
  process.exit(1);
}

async function main() {
  if (!process.env.CLARIFY_API_KEY) { console.error('Missing CLARIFY_API_KEY'); process.exit(1); }

  console.error(`Fetching meetings...`);
  const allMeetings = await fetchAllMeetings();
  console.error(`Searching ${allMeetings.length} meetings for "${SEARCH_TERM}"...\n`);

  const term = SEARCH_TERM.toLowerCase();
  let matchCount = 0;

  for (const meeting of allMeetings) {
    const attrs = meeting.attributes;
    const date = attrs.start ? attrs.start.slice(0, 10) : 'unknown';
    const title = attrs.title ?? 'Untitled';
    const text = extractText(attrs.summary?.text ?? []);
    if (!text) continue;

    const lines = text.split('\n');
    const matchingLines = lines.filter((l) => l.toLowerCase().includes(term));
    if (!matchingLines.length) continue;

    console.log(`--- ${date} | ${title} ---`);
    matchingLines.forEach((l) => console.log(`  ${l.trim()}`));
    console.log('');
    matchCount += matchingLines.length;
  }

  console.error(`Found ${matchCount} mention(s) of "${SEARCH_TERM}".`);
}

main().catch((err) => { console.error('Error:', err.message); process.exit(1); });
