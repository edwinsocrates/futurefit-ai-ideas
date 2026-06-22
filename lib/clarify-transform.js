const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic();

async function transformToCanny(name, description, feedbackType) {
  const response = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 512,
    system: [
      {
        type: 'text',
        text: `You are formatting a product feedback item extracted from a customer call for a Canny product board.

Return a JSON object with exactly two keys:
- "title": a clear, concise product idea title (max 100 characters, no jargon, active voice)
- "details": 2–4 sentences summarizing the need, pain point, or opportunity for the product team

Respond with only valid JSON, no markdown fences.`,
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [
      {
        role: 'user',
        content: `Raw title: ${name}\nRaw description: ${description || '(none)'}\nFeedback type: ${feedbackType || 'unspecified'}`,
      },
    ],
  });

  const block = response.content?.[0];
  if (!block?.text) throw new Error('Unexpected Claude response: no text content');
  const cleaned = block.text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(`Claude returned non-JSON: ${cleaned.slice(0, 200)}`);
  }
  return { title: String(parsed.title), details: String(parsed.details) };
}

module.exports = { transformToCanny };
