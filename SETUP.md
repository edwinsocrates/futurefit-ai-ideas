# idea — Slack App Setup Guide

A Slack app for the FutureFit AI workspace that lets anyone submit ideas directly to Canny via a `/idea` slash command.

---

## Architecture

```
/idea command
    └─→ Slack modal (Feedback Type + Title + Description)
            └─→ On submit → Canny API → correct board
```

- **Runtime:** Node.js (Bolt for JavaScript)
- **Hosting:** Vercel (serverless function at `/api/slack/events`)

---

## Step 1 — Get your Canny board IDs

You need the board ID for each of the four boards.

**Option A — from the Canny dashboard URL**
1. Log into your Canny admin at `https://futurefit.canny.io/admin`
2. Click into the board you want (e.g. "Customer Idea")
3. Look at the URL — it ends in the board ID:
   `https://futurefit.canny.io/admin/board/64abc123def456...`
4. Copy that ID. Repeat for all four boards.

**Option B — via the Canny API**
```bash
curl "https://canny.io/api/v1/boards/list" \
  -d apiKey=YOUR_CANNY_API_KEY
```
Each board object contains an `"id"` field.

---

## Step 2 — Get your Canny API key & author ID

1. Go to **Settings → API** in your Canny admin panel.
2. Copy the **API key**.
3. Find the Canny user ID to use as the post author (typically your admin account):
```bash
curl "https://canny.io/api/v1/users/list" \
  -d apiKey=YOUR_CANNY_API_KEY
```
Copy the `"id"` of the user you want posts attributed to (e.g. your admin account).

---

## Step 3 — Deploy to Vercel

```bash
# 1. Install dependencies
cd ideas
npm install

# 2. Install and log into Vercel CLI (if not already)
npm install -g vercel
vercel login

# 3. Deploy (first run — follow the prompts to link a project)
vercel

# 4. Copy the preview URL shown in the output, e.g.:
#    https://idea-slack-app.vercel.app
```

> Your slash command URL will be:
> `https://YOUR_VERCEL_URL.vercel.app/api/slack/events`

---

## Step 4 — Create the Slack app from the manifest

1. Go to [https://api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From an app manifest**
2. Select the **FutureFit AI** workspace → click **Next**
3. Paste the contents of `manifest.json` (switch the editor to **JSON** mode)
4. **Before pasting**, replace both instances of `YOUR_VERCEL_URL` with your real Vercel URL from Step 3
5. Click **Next** → **Create**

---

## Step 5 — Configure environment variables

### In Vercel (production)

```bash
vercel env add SLACK_BOT_TOKEN
vercel env add SLACK_SIGNING_SECRET
vercel env add CANNY_API_KEY
vercel env add CANNY_AUTHOR_ID
vercel env add CANNY_BOARD_CUSTOMER_IDEA
vercel env add CANNY_BOARD_GROWTH_IDEA
vercel env add CANNY_BOARD_MARKET_IDEA
vercel env add CANNY_BOARD_UX_UI_INSPO
```

Or set them in the Vercel dashboard: **Project → Settings → Environment Variables**

| Variable | Where to find it |
|---|---|
| `SLACK_BOT_TOKEN` | Slack app → **OAuth & Permissions** → Bot User OAuth Token (`xoxb-...`) |
| `SLACK_SIGNING_SECRET` | Slack app → **Basic Information** → App Credentials → Signing Secret |
| `CANNY_API_KEY` | Canny admin → **Settings → API** |
| `CANNY_AUTHOR_ID` | Canny user ID (see Step 2) |
| `CANNY_BOARD_CUSTOMER_IDEA` | Board ID from Step 1 |
| `CANNY_BOARD_GROWTH_IDEA` | Board ID from Step 1 |
| `CANNY_BOARD_MARKET_IDEA` | Board ID from Step 1 |
| `CANNY_BOARD_UX_UI_INSPO` | Board ID from Step 1 |

### For local development

```bash
cp .env.example .env
# Fill in .env with real values, then:
vercel dev
```

---

## Step 6 — Install the app to the workspace

1. In the Slack app settings → **OAuth & Permissions** → click **Install to FutureFit AI**
2. Authorize the requested scopes (`commands`, `chat:write`)
3. Copy the **Bot User OAuth Token** and set it as `SLACK_BOT_TOKEN` in Vercel

---

## Step 7 — Deploy to production

```bash
vercel --prod
```

---

## Step 8 — Update manifest URLs (if your domain changed)

If your Vercel URL changed after going to production, update both URLs in the Slack app:
- **Slash Commands** → `/idea` → edit the Request URL
- **Interactivity & Shortcuts** → Request URL

Or re-paste the updated `manifest.json` via **App Manifest** in the app settings.

---

## Testing

1. Open any channel in the FutureFit AI Slack workspace
2. Type `/idea` and press Enter
3. A modal should appear with the Feedback Type dropdown, Title, and Description fields
4. Fill in the form and submit
5. You should receive a DM confirmation with a link to the Canny post
6. Verify the post appears in the correct Canny board

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Modal doesn't open | Check `SLACK_SIGNING_SECRET` and that the request URL in the manifest matches your Vercel URL |
| "Configuration error: board not found" DM | A `CANNY_BOARD_*` env var is missing or empty |
| Canny post not created | Check `CANNY_API_KEY` and `CANNY_AUTHOR_ID`; view Vercel function logs for the error |
| 3-second timeout from Slack | Vercel cold starts can be slow; the `processBeforeResponse: true` setting on the receiver handles this |

View Vercel function logs:
```bash
vercel logs --follow
```
