#!/usr/bin/env node

// Fetches all Clarify meeting summaries and runs a cross-meeting theme analysis via Claude.
// Usage: node analyze-themes.js
// Requires: CLARIFY_API_KEY and ANTHROPIC_API_KEY env vars

const Anthropic = require('@anthropic-ai/sdk');
const { fetchAllMeetings, extractText } = require('./lib/clarify-meetings');

async function main() {
  if (!process.env.CLARIFY_API_KEY) {
    console.error('Missing CLARIFY_API_KEY');
    process.exit(1);
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Missing ANTHROPIC_API_KEY');
    process.exit(1);
  }

  console.error('Fetching meetings from Clarify...');
  const allMeetings = await fetchAllMeetings();
  const withSummaries = allMeetings.filter((m) => m.attributes?.summary?.text?.length);
  console.error(`Found ${allMeetings.length} meetings, ${withSummaries.length} with summaries.`);

  const summaryBlocks = withSummaries.map((m) => {
    const attrs = m.attributes;
    const date = attrs.start ? attrs.start.slice(0, 10) : 'unknown date';
    const title = attrs.title ?? 'Untitled';
    const text = extractText(attrs.summary.text);
    return `=== ${date} | ${title} ===\n${text}`;
  });

  const corpus = summaryBlocks.join('\n\n');
  const approxTokens = Math.round(corpus.length / 4);
  console.error(`Corpus: ~${approxTokens.toLocaleString()} tokens (${corpus.length.toLocaleString()} chars). Sending to Claude...`);

  if (approxTokens > 150000) {
    console.error('Warning: corpus is very large and may exceed context limits. Consider filtering to a date range.');
  }

  const client = new Anthropic();
  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 8000,
    messages: [
      {
        role: 'user',
        content: `You are analyzing a corpus of ${withSummaries.length} meeting summaries from FutureFit AI, a workforce development platform. Your goal is to surface themes, patterns, and signals across all meetings.

Produce a structured report with the following sections:

1. **Top Recurring Themes** (8–12 themes) — what topics come up most consistently across meetings, with a brief description and approximate frequency
2. **What Customers and Partners Are Thinking** — the clearest signals about customer needs, concerns, objections, and expectations
3. **Internal Patterns** — recurring internal challenges, decisions, or focus areas
4. **Emerging Signals** — topics that appear to be growing in frequency or urgency
5. **Notable Quotes** — 5–8 direct excerpts from the summaries that best illustrate the most important themes

Here are all the meeting summaries:

${corpus}`,
      },
    ],
  });

  const report = message.content?.[0]?.text;
  if (!report) throw new Error('Unexpected Claude response: no text content');
  console.log(report);
}

main().catch((err) => {
  console.error('Error:', err.message);
  if (err.response) console.error('Response:', err.response.status, JSON.stringify(err.response.data));
  if (err.cause) console.error('Cause:', err.cause);
  process.exit(1);
});
