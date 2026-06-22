#!/usr/bin/env node

// Deep-dive analysis on a specific theme across Clarify meeting summaries.
// Usage:
//   node deep-dive.js                                    # default: agentic AI theme
//   node deep-dive.js "My Theme" "kw1,kw2,kw3"          # custom theme + comma-separated keywords

const Anthropic = require('@anthropic-ai/sdk');
const { fetchAllMeetings, extractText } = require('./lib/clarify-meetings');

const DEFAULT_THEME = 'Agentic AI and Staff Automation';
const DEFAULT_KEYWORDS = [
  'agentic', 'agent', 'AI coach', 'staff agent', 'automation',
  'employment counselor', 'engine design', 'WCG', 'spike', 'workflow',
  'copilot', 'autonomous', 'action', 'AI discovery',
];

const themeName = process.argv[2] || DEFAULT_THEME;
const keywords = process.argv[3]
  ? process.argv[3].split(',').map((k) => k.trim()).filter(Boolean)
  : DEFAULT_KEYWORDS;

async function main() {
  if (!process.env.CLARIFY_API_KEY) { console.error('Missing CLARIFY_API_KEY'); process.exit(1); }
  if (!process.env.ANTHROPIC_API_KEY) { console.error('Missing ANTHROPIC_API_KEY'); process.exit(1); }

  console.error(`Theme: "${themeName}"`);
  console.error(`Keywords: ${keywords.join(', ')}`);
  console.error('Fetching meetings from Clarify...');

  const allMeetings = await fetchAllMeetings();

  const relevant = allMeetings.filter((m) => {
    const text = extractText(m.attributes?.summary?.text ?? []).toLowerCase();
    return keywords.some((kw) => text.includes(kw.toLowerCase()));
  });

  console.error(`Found ${relevant.length} meetings relevant to "${themeName}".`);

  const corpus = relevant.map((m) => {
    const attrs = m.attributes;
    const date = attrs.start ? attrs.start.slice(0, 10) : 'unknown';
    const title = attrs.title ?? 'Untitled';
    const text = extractText(attrs.summary.text);
    return `=== ${date} | ${title} ===\n${text}`;
  }).join('\n\n');

  console.error('Sending to Claude for deep-dive analysis...');

  const client = new Anthropic();
  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 8000,
    messages: [
      {
        role: 'user',
        content: `You are analyzing ${relevant.length} meeting summaries from FutureFit AI (a workforce development platform) that relate to a specific emerging theme: **${themeName}**.

Produce a detailed report covering:

1. **What exactly is being built or explored** — specific features, pilots, or prototypes mentioned across meetings
2. **Who the key stakeholders are** — internal team members, customers, or partners driving or affected by this
3. **The evolution of the idea** — how has this theme developed over time? What was discussed early vs. recently?
4. **Customer and partner signals** — what are customers/partners saying about this theme? Enthusiasm, concerns, use cases?
5. **Blockers and open questions** — what's slowing this down or unresolved?
6. **Recommended next steps** — based on what's in these meetings, what should the product team prioritize?
7. **Key quotes** — 5–8 direct excerpts that best capture the thinking around this theme

Here are the relevant meeting summaries:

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
  process.exit(1);
});
