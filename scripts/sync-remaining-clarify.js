#!/usr/bin/env node
// One-off script: fetch ALL Clarify product feedback, skip anything already in Canny
// (cross-referenced against exported CSVs), post the rest.
// Usage: node scripts/sync-remaining-clarify.js [--dry-run]

const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const DRY_RUN = process.argv.includes('--dry-run');

// Minimum meaningful words in common between Clarify original name and a Canny title
// to consider the record already imported.
const OVERLAP_THRESHOLD = 2;

const STOP_WORDS = new Set([
  'a','an','the','and','or','of','to','for','in','on','at','by','as','is',
  'are','be','with','from','that','this','it','its','not','but','via','per',
  'add','use','create','update','enable','allow','show','fix','build','get',
  'make','give','set','run','put','new','all','any','no','if','vs','both',
]);

const CLARIFY_BASE = 'https://api.clarify.ai/v1/workspaces/futurefitai';
const CLARIFY_API_KEY = process.env.CLARIFY_API_KEY;
const CANNY_API_KEY = process.env.CANNY_API_KEY;
const CANNY_AUTHOR_ID = process.env.CANNY_AUTHOR_ID;

const BOARD_IDS = {
  Customer: process.env.CANNY_BOARD_CUSTOMER_IDEA,
  Market: process.env.CANNY_BOARD_MARKET_IDEA,
};

const TAG_IDS = {
  Customer: process.env.CANNY_TAG_CLARIFY_SOURCE_CUSTOMER,
  Market: process.env.CANNY_TAG_CLARIFY_SOURCE_MARKET,
};

// Load existing Canny titles from both CSVs
function loadExistingTitles() {
  const csvDir = path.join(process.env.HOME, 'Downloads');
  const files = fs.readdirSync(csvDir).filter(f =>
    f.startsWith('Canny - Exported feedback - 2026-06-10') && f.endsWith('.csv')
  );

  const titles = new Set();
  for (const file of files) {
    const content = fs.readFileSync(path.join(csvDir, file), 'utf-8');
    const rows = parse(content, { columns: true, bom: true });
    for (const row of rows) {
      if (row.title) titles.add(normalize(row.title));
    }
  }
  console.error(`Loaded ${titles.size} existing Canny titles from ${files.length} CSV(s)`);
  return titles;
}

function normalize(str) {
  return str.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}

function keywords(str) {
  return normalize(str).split(' ').filter(w => w.length > 2 && !STOP_WORDS.has(w));
}

function overlapScore(clarifyName, cannyTitle) {
  const a = new Set(keywords(clarifyName));
  const b = new Set(keywords(cannyTitle));
  let common = 0;
  for (const w of a) { if (b.has(w)) common++; }
  return common;
}

function alreadyInCanny(clarifyName, cannyTitles) {
  for (const title of cannyTitles) {
    if (normalize(title) === normalize(clarifyName)) return true;
    if (overlapScore(clarifyName, title) >= OVERLAP_THRESHOLD) return true;
  }
  return false;
}

async function fetchCannyTitles() {
  const boards = [
    { id: BOARD_IDS.Customer, name: 'Customer' },
    { id: BOARD_IDS.Market, name: 'Market' },
  ];
  const titles = [];
  for (const board of boards) {
    let skip = 0;
    while (true) {
      const params = new URLSearchParams({ apiKey: CANNY_API_KEY, boardID: board.id, limit: '100', skip: String(skip), sort: 'newest' });
      const r = await axios.post('https://canny.io/api/v1/posts/list', params.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      const posts = r.data.posts || [];
      for (const post of posts) titles.push(post.title);
      if (!r.data.hasMore) break;
      skip += posts.length;
    }
  }
  console.error(`Fetched ${titles.length} existing Canny titles from API`);
  return titles;
}

async function fetchAllClarifyRecords() {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  const baseUrl = `${CLARIFY_BASE}/objects/c_product_feedback/resources?filter[_created_at][Is after]=${encodeURIComponent(since)}`;
  const hdrs = { Authorization: `api-key ${CLARIFY_API_KEY}`, 'Content-Type': 'application/json' };

  const records = [];
  let offset = 0;
  const limit = 50;

  while (true) {
    const url = `${baseUrl}&page[offset]=${offset}&page[limit]=${limit}`;
    const response = await axios.get(url, { headers: hdrs });
    const raw = response.data;
    const page = raw?.data ?? raw?.results ?? (Array.isArray(raw) ? raw : []);
    records.push(...page);
    if (!raw?.links?.next) break;
    offset += limit;
  }

  console.error(`Fetched ${records.length} Clarify records`);
  return records;
}

async function postToCanny(boardID, tagID, title, details) {
  const params = new URLSearchParams({
    apiKey: CANNY_API_KEY,
    boardID,
    authorID: CANNY_AUTHOR_ID,
    title,
    details,
  });

  const response = await axios.post(
    'https://canny.io/api/v1/posts/create',
    params.toString(),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );

  const postID = response.data?.id;
  if (postID && tagID) {
    await axios.post(
      'https://canny.io/api/v1/tags/add',
      new URLSearchParams({ apiKey: CANNY_API_KEY, postID, tagID }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
  }

  return response.data;
}

async function main() {
  for (const key of ['CLARIFY_API_KEY', 'CANNY_API_KEY', 'CANNY_AUTHOR_ID',
                     'CANNY_BOARD_CUSTOMER_IDEA', 'CANNY_BOARD_MARKET_IDEA']) {
    if (!process.env[key]) { console.error(`Missing env var: ${key}`); process.exit(1); }
  }

  loadExistingTitles(); // just logs count for reference
  const cannyTitles = await fetchCannyTitles();
  const records = await fetchAllClarifyRecords();

  let posted = 0, skipped = 0, errors = [];

  for (const record of records) {
    const attrs = record.attributes ?? record;
    const id = record.id ?? attrs._id ?? attrs.id;
    const ideaType = attrs.idea_type;
    const boardID = BOARD_IDS[ideaType];

    if (attrs.canny_synced) {
      console.error(`  SKIP "${attrs.name}" — canny_synced=true`);
      skipped++;
      continue;
    }

    if (!boardID) {
      console.error(`  SKIP ${id}: idea_type "${ideaType}" has no board mapping`);
      skipped++;
      continue;
    }

    if (alreadyInCanny(attrs.name, cannyTitles)) {
      console.error(`  SKIP "${attrs.name}" — matched existing Canny post`);
      skipped++;
      continue;
    }

    const title = attrs.name;
    const details = `Submitted by: Clarify\n\n${attrs.description || ''}`;

    console.error(`  ${DRY_RUN ? '[DRY RUN] ' : ''}POST "${title}" → ${ideaType} board`);

    if (!DRY_RUN) {
      try {
        await postToCanny(boardID, TAG_IDS[ideaType], title, details);
        posted++;
        await new Promise(r => setTimeout(r, 300)); // gentle rate limit
      } catch (err) {
        console.error(`  ERROR posting ${id}: ${err.response?.data?.error || err.message}`);
        errors.push({ id, step: 'canny', message: err.message });
      }
    } else {
      posted++;
    }
  }

  console.log(JSON.stringify({ posted, skipped, errors }, null, 2));
}

main().catch(err => { console.error(err.message); process.exit(1); });
