const { App, ExpressReceiver } = require('@slack/bolt');
const axios = require('axios');

const receiver = new ExpressReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  processBeforeResponse: true,
  endpoints: ['/api/slack/events', '/slack/events'],
});

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  receiver,
});

// Map Feedback Type values to Canny board IDs (set via environment variables)
const BOARD_IDS = {
  customer_idea: process.env.CANNY_BOARD_CUSTOMER_IDEA,
  market_idea: process.env.CANNY_BOARD_MARKET_IDEA,
  ux_ui_inspo: process.env.CANNY_BOARD_UX_UI_INSPO,
};

// Friendly labels for confirmation messages
const BOARD_LABELS = {
  customer_idea: 'Customer Ideas',
  market_idea: 'Market Opportunities',
  ux_ui_inspo: 'UI/UX Inspiration',
};

// Shared modal view builder
function buildModal(responseUrl, channelId) {
  return {
    type: 'modal',
    callback_id: 'idea_modal',
    private_metadata: JSON.stringify({ responseUrl: responseUrl || '', channelId: channelId || '' }),
    title: { type: 'plain_text', text: 'Submit an Idea' },
    submit: { type: 'plain_text', text: 'Submit' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'input',
        block_id: 'feedback_type',
        label: { type: 'plain_text', text: 'Category' },
        element: {
          type: 'static_select',
          action_id: 'feedback_type_select',
          placeholder: { type: 'plain_text', text: 'Choose a Canny board' },
          options: [
            { text: { type: 'plain_text', text: 'Customer Ideas' }, value: 'customer_idea' },
            { text: { type: 'plain_text', text: 'Market Opportunities' }, value: 'market_idea' },
            { text: { type: 'plain_text', text: 'UI/UX Inspiration' }, value: 'ux_ui_inspo' },
          ],
        },
      },
      {
        type: 'input',
        block_id: 'idea_title',
        label: { type: 'plain_text', text: 'Title' },
        element: {
          type: 'plain_text_input',
          action_id: 'title_input',
          placeholder: { type: 'plain_text', text: 'Give your idea a short, clear name' },
          max_length: 200,
        },
      },
      {
        type: 'input',
        block_id: 'idea_description',
        label: { type: 'plain_text', text: 'Description' },
        element: {
          type: 'plain_text_input',
          action_id: 'description_input',
          multiline: true,
          placeholder: { type: 'plain_text', text: 'Describe your idea in detail' },
        },
      },
      {
        type: 'input',
        block_id: 'tier1_customer',
        label: { type: 'plain_text', text: 'Customer' },
        optional: true,
        element: {
          type: 'static_select',
          action_id: 'tier1_customer_select',
          placeholder: { type: 'plain_text', text: 'Select customer' },
          options: [
            { text: { type: 'plain_text', text: 'CEDEC' }, value: 'CEDEC' },
            { text: { type: 'plain_text', text: 'CT' }, value: 'CT' },
            { text: { type: 'plain_text', text: 'Colorado' }, value: 'Colorado' },
            { text: { type: 'plain_text', text: 'First Work' }, value: 'First Work' },
            { text: { type: 'plain_text', text: 'Keystone' }, value: 'Keystone' },
            { text: { type: 'plain_text', text: 'Massachusetts' }, value: 'Massachusetts' },
            { text: { type: 'plain_text', text: 'NJ' }, value: 'NJ' },
            { text: { type: 'plain_text', text: 'Ohio' }, value: 'Ohio' },
            { text: { type: 'plain_text', text: 'Opportunity Now' }, value: 'Opportunity Now' },
            { text: { type: 'plain_text', text: 'Palette' }, value: 'Palette' },
            { text: { type: 'plain_text', text: 'SBPSSM (Bruce)' }, value: 'SBPSSM (Bruce)' },
            { text: { type: 'plain_text', text: 'SEMI' }, value: 'SEMI' },
            { text: { type: 'plain_text', text: 'SRC' }, value: 'SRC' },
            { text: { type: 'plain_text', text: 'San Bernardino' }, value: 'San Bernardino' },
            { text: { type: 'plain_text', text: 'Snohomish' }, value: 'Snohomish' },
            { text: { type: 'plain_text', text: 'TalentFirst' }, value: 'TalentFirst' },
            { text: { type: 'plain_text', text: 'TechFluent' }, value: 'TechFluent' },
            { text: { type: 'plain_text', text: 'WCG' }, value: 'WCG' },
            { text: { type: 'plain_text', text: 'WSP' }, value: 'WSP' },
          ],
        },
      },
      {
        type: 'input',
        block_id: 'idea_attachment',
        label: { type: 'plain_text', text: 'Attachment URL' },
        optional: true,
        element: {
          type: 'url_text_input',
          action_id: 'attachment_input',
          placeholder: {
            type: 'plain_text',
            text: 'Link to anything helpful (slides, docs, recordings, etc.)',
          },
        },
      },
    ],
  };
}

// /ideas slash command
app.command('/ideas', async ({ ack, client, body, logger }) => {
  await ack();
  logger.info('SLASH CMD:', JSON.stringify({ channel_id: body.channel_id, thread_ts: body.thread_ts, response_url: body.response_url }));
  try {
    await client.views.open({
      trigger_id: body.trigger_id,
      view: buildModal(body.response_url, body.channel_id),
    });
  } catch (error) {
    logger.error('Error opening modal:', error);
  }
});

// Global shortcut — opens from the lightning bolt / search menu
app.shortcut('idea_shortcut', async ({ ack, client, shortcut, logger }) => {
  await ack();
  try {
    await client.views.open({
      trigger_id: shortcut.trigger_id,
      view: buildModal('', ''),
    });
  } catch (error) {
    logger.error('Error opening modal from global shortcut:', error);
  }
});

// Modal submission handler — posts to Canny then confirms in channel
app.view('idea_modal', async ({ ack, view, client, body, logger }) => {
  await ack();

  const values = view.state.values;
  const feedbackType = values.feedback_type.feedback_type_select.selected_option.value;
  const title = values.idea_title.title_input.value;
  const description = values.idea_description.description_input.value;
  const attachmentUrl = values.idea_attachment?.attachment_input?.value || null;
  const tier1Customer = values.tier1_customer?.tier1_customer_select?.selected_option?.value || null;
  const slackUserId = body.user.id;
  const { responseUrl, channelId } = JSON.parse(view.private_metadata || '{}');

  const boardID = BOARD_IDS[feedbackType];

  if (!boardID) {
    logger.error(`No board ID configured for feedback type: ${feedbackType}`);
    await client.chat.postMessage({
      channel: slackUserId,
      text: 'Configuration error: board not found for the selected feedback type. Please contact an admin.',
    });
    return;
  }

  const slackUsername = body.user.name || slackUserId;

  try {
    const cannyParams = new URLSearchParams({
      apiKey: process.env.CANNY_API_KEY,
      boardID,
      authorID: process.env.CANNY_AUTHOR_ID,
      title,
      details: `Submitted by: @${slackUsername}${tier1Customer ? `\nCustomer: ${tier1Customer}` : ''}\n\n${description}${attachmentUrl ? `\n\nAttachment: ${attachmentUrl}` : ''}`,
    });
    if (tier1Customer && feedbackType === 'customer_idea') {
      cannyParams.set('customFieldValuesMap', JSON.stringify({ '6a036c6f71be4b65f43a7fb0': tier1Customer }));
    }
    const response = await axios.post(
      'https://canny.io/api/v1/posts/create',
      cannyParams.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const postUrl = response.data?.url || 'https://feedback.futurefit.ai';

    const sentences = description.match(/[^.!?]+[.!?]+/g) || [];
    const preview = sentences.slice(0, 2).join(' ').trim() || description.slice(0, 150);
    const descriptionPreview = sentences.length > 2 ? `${preview}...` : preview;

    const messageBlocks = [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Idea submitted by <@${slackUserId}>*\n*Category:* ${BOARD_LABELS[feedbackType]}\n*Title:* ${title}\n${descriptionPreview}`,
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'View on Canny' },
            url: postUrl,
            style: 'primary',
          },
        ],
      },
    ];

    if (responseUrl) {
      // Slash command path: response_url posts in the thread automatically
      try {
        await axios.post(responseUrl, {
          response_type: 'in_channel',
          text: `New idea submitted to Canny by <@${slackUserId}>!`,
          blocks: messageBlocks,
        });
      } catch (err) {
        logger.warn('response_url post failed, falling back to chat.postMessage:', err?.response?.data || err.message);
        if (channelId) {
          try {
            await client.chat.postMessage({
              channel: channelId,
              text: `New idea submitted to Canny by <@${slackUserId}>!`,
              blocks: messageBlocks,
            });
          } catch (fallbackErr) {
            logger.warn('Fallback chat.postMessage also failed:', fallbackErr?.data?.error || fallbackErr.message);
          }
        }
      }
    } else {
      // Shortcut path: DM the submitter directly
      try {
        await client.chat.postMessage({
          channel: slackUserId,
          text: `Your idea was submitted to Canny!`,
          blocks: messageBlocks,
        });
      } catch (channelErr) {
        logger.warn('Could not DM submitter:', channelErr?.data?.error || channelErr.message);
      }
    }

    // Notify the designated feedback channel, unless it's the same channel already posted to
    if (process.env.SLACK_NOTIFICATION_CHANNEL && process.env.SLACK_NOTIFICATION_CHANNEL !== channelId) {
      try {
        await client.chat.postMessage({
          channel: process.env.SLACK_NOTIFICATION_CHANNEL,
          text: `New idea submitted to Canny by <@${slackUserId}>!`,
          blocks: messageBlocks,
        });
      } catch (notifyErr) {
        logger.warn('Could not post to notification channel:', notifyErr?.data?.error || notifyErr.message);
      }
    }
  } catch (error) {
    logger.error('Error posting to Canny:', error?.response?.data || error.message);
    await client.chat.postMessage({
      channel: slackUserId,
      text: ':x: There was an error submitting your idea to Canny. Please try again or contact an admin.',
    });
  }
});

// Health check — used to keep the function warm
receiver.app.get(['/api/slack/events', '/slack/events'], (req, res) => {
  res.status(200).send('ok');
});

// Export the Express app for Vercel
module.exports = receiver.app;
