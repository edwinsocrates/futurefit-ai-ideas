const axios = require('axios');
const { CLARIFY_BASE: BASE_URL } = require('./clarify-meetings');

function headers() {
  return {
    Authorization: `api-key ${process.env.CLARIFY_API_KEY}`,
    'Content-Type': 'application/json',
  };
}

async function fetchNewProductFeedback() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const baseUrl = `${BASE_URL}/objects/c_product_feedback/resources?filter[_created_at][Is after]=${encodeURIComponent(since)}`;

  const records = [];
  let offset = 0;
  const limit = 50;

  while (true) {
    const url = `${baseUrl}&page[offset]=${offset}&page[limit]=${limit}`;
    const response = await axios.get(url, { headers: headers() });
    const raw = response.data;
    const page = raw?.data ?? raw?.results ?? (Array.isArray(raw) ? raw : []);
    records.push(...page);
    if (!raw?.links?.next) break;
    offset += limit;
  }

  return records.filter((r) => {
    const attrs = r.attributes ?? r;
    return !attrs.canny_synced;
  });
}

async function markSynced(recordId) {
  const url = `${BASE_URL}/objects/c_product_feedback/records/${recordId}`;
  await axios.patch(url, {
    data: { type: 'c_product_feedback', id: recordId, attributes: { canny_synced: true } },
  }, { headers: headers() });
}

module.exports = { fetchNewProductFeedback, markSynced };
