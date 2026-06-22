#!/usr/bin/env node
// Backfill the clarify-source tag onto all existing Canny posts that came from Clarify.
// Fetches all posts from both boards, matches by title against Clarify records, applies tag.
// Usage: node scripts/backfill-clarify-tag.js [--dry-run]

const axios = require('axios');
const DRY_RUN = process.argv.includes('--dry-run');

const CANNY_API_KEY = process.env.CANNY_API_KEY;

const BOARDS = [
  {
    id: process.env.CANNY_BOARD_CUSTOMER_IDEA,
    name: 'Customer',
    tagID: process.env.CANNY_TAG_CLARIFY_SOURCE_CUSTOMER,
  },
  {
    id: process.env.CANNY_BOARD_MARKET_IDEA,
    name: 'Market',
    tagID: process.env.CANNY_TAG_CLARIFY_SOURCE_MARKET,
  },
];

const CLARIFY_BASE = 'https://api.clarify.ai/v1/workspaces/futurefitai';
const CLARIFY_API_KEY = process.env.CLARIFY_API_KEY;

function normalize(str) {
  return str.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}

async function fetchAllCannyPosts(boardID) {
  const posts = [];
  let skip = 0;
  while (true) {
    const params = new URLSearchParams({
      apiKey: CANNY_API_KEY,
      boardID,
      limit: '100',
      skip: String(skip),
      sort: 'newest',
    });
    const r = await axios.post(
      'https://canny.io/api/v1/posts/list',
      params.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    const batch = r.data.posts || [];
    posts.push(...batch);
    if (!r.data.hasMore) break;
    skip += batch.length;
  }
  return posts;
}

async function fetchAllClarifyRecords() {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  const url = `${CLARIFY_BASE}/objects/c_product_feedback/resources?filter[_created_at][Is after]=${encodeURIComponent(since)}`;
  const r = await axios.get(url, {
    headers: { Authorization: `api-key ${CLARIFY_API_KEY}`, 'Content-Type': 'application/json' },
  });
  const raw = r.data;
  return raw?.data ?? raw?.results ?? (Array.isArray(raw) ? raw : []);
}

async function main() {
  for (const key of ['CANNY_API_KEY', 'CANNY_BOARD_CUSTOMER_IDEA', 'CANNY_BOARD_MARKET_IDEA',
                     'CANNY_TAG_CLARIFY_SOURCE_CUSTOMER', 'CANNY_TAG_CLARIFY_SOURCE_MARKET', 'CLARIFY_API_KEY']) {
    if (!process.env[key]) { console.error(`Missing env var: ${key}`); process.exit(1); }
  }

  const clarifyRecords = await fetchAllClarifyRecords();
  const clarifyNames = new Set(clarifyRecords.map(r => normalize((r.attributes ?? r).name || '')));
  console.error(`Loaded ${clarifyRecords.length} Clarify records (${clarifyNames.size} unique names)`);

  let tagged = 0, skipped = 0, errors = [];

  for (const board of BOARDS) {
    console.error(`\nFetching posts from ${board.name} board...`);
    const posts = await fetchAllCannyPosts(board.id);
    console.error(`  ${posts.length} posts found`);

    for (const post of posts) {
      const normTitle = normalize(post.title || '');
      if (!clarifyNames.has(normTitle)) {
        skipped++;
        continue;
      }

      // Check if tag already applied
      const existingTags = post.tags || [];
      if (existingTags.some(t => t.id === board.tagID)) {
        console.error(`  SKIP "${post.title}" — tag already present`);
        skipped++;
        continue;
      }

      console.error(`  ${DRY_RUN ? '[DRY RUN] ' : ''}TAG "${post.title}"`);
      if (!DRY_RUN) {
        try {
          await axios.post(
            'https://canny.io/api/v1/tags/add',
            new URLSearchParams({ apiKey: CANNY_API_KEY, postID: post.id, tagID: board.tagID }).toString(),
            { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
          );
          tagged++;
          await new Promise(r => setTimeout(r, 200));
        } catch (err) {
          console.error(`  ERROR tagging ${post.id}: ${err.response?.data?.error || err.message}`);
          if (err.response?.data) console.error('  Response data:', JSON.stringify(err.response.data));
          errors.push({ id: post.id, title: post.title, message: err.message });
        }
      } else {
        tagged++;
      }
    }
  }

  console.log(JSON.stringify({ tagged, skipped, errors }, null, 2));
}

main().catch(err => { console.error(err.message); process.exit(1); });
