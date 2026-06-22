const axios = require('axios');
const { fetchNewProductFeedback, markSynced } = require('../../lib/clarify-client');

const BOARD_IDS = {
  Customer: process.env.CANNY_BOARD_CUSTOMER_IDEA,
  Market: process.env.CANNY_BOARD_MARKET_IDEA,
};


module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Vercel cron sends Authorization: Bearer <CRON_SECRET> automatically
  const authHeader = req.headers.authorization;
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const results = { processed: 0, posted: 0, skipped: 0, errors: [] };

  try {
    const records = await fetchNewProductFeedback();
    results.processed = records.length;

    for (const record of records) {
      const attrs = record.attributes ?? record;
      const id = record.id ?? attrs._id ?? attrs.id;
      const ideaType = attrs.idea_type;
      const boardID = BOARD_IDS[ideaType];

      if (!boardID) {
        console.log(`Skipping record ${id}: idea_type "${ideaType}" has no mapped board`);
        results.skipped++;
        continue;
      }

      try {
        const cannyParams = new URLSearchParams({
          apiKey: process.env.CANNY_API_KEY,
          boardID,
          authorID: process.env.CANNY_AUTHOR_ID,
          title: attrs.name,
          details: `Submitted by: Clarify\n\n${attrs.description || ''}`,
        });

        await axios.post(
          'https://canny.io/api/v1/posts/create',
          cannyParams.toString(),
          { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
        );
        results.posted++;
      } catch (err) {
        results.errors.push({ id, step: 'canny', message: err.message, detail: err.response?.data ?? null });
        continue;
      }

      // Mark synced after a confirmed Canny post — logged separately so a
      // markSynced failure doesn't mask whether the post succeeded.
      try {
        await markSynced(id);
      } catch (err) {
        results.errors.push({ id, step: 'markSynced', message: err.message, detail: err.response?.data ?? null });
      }
    }

    return res.status(200).json(results);
  } catch (err) {
    return res.status(500).json({ error: err.message, ...results });
  }
};
