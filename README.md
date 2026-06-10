# Kaspa.News Twitter-Only Reproduction

This folder contains the Twitter/X-only reproduction setup for the public behavior observed on `kaspa.news`.

Scope:

- Reproduce `Feed` from keyword search.
- Reproduce `Devs`, `Ecosystem`, and `Focused` from inferred account lists.
- Sort `Feed` by `viewCount` descending.
- Run manually or once per day.
- No AI classification, no Qdrant, no Gemini, no custom quality weighting for now.
- Visible web frontend is implemented with Next.js App Router, React, and Tailwind.
- Initial dashboard data is read server-side and passed into a hydrated client component.

## Files

- `.env`: local API config. Contains the TwitterAPI key and should not be committed.
- `.env.example`: placeholder config.
- `scripts/fetch-twitter-only.mjs`: fetch script.
- `app/`, `components/`, `lib/`: Next.js frontend.
- `accounts/all-accounts.json`: full public account pool from `kaspa.news`.
- `accounts/tab-account-snapshot.json`: inferred Devs/Ecosystem/Focused lists from public tab APIs.
- `data/raw/`: raw twitterapi.io responses.
- `data/normalized/`: normalized JSON ready for a frontend or database import.
- `docs/conversation-summary.md`: summary of this planning session.
- `docs/twitter-only-plan.md`: implementation notes.
- `docs/original-full-blueprint.md`: earlier full-site reproduction blueprint.

## Frontend

Install dependencies:

```bash
cd /Users/shiyinjie/Desktop/kaspa-news-twitter-only
npm install
```

If local npm cache permissions fail, use a project-local cache:

```bash
npm install --ignore-scripts --cache .npm-cache
```

Run the local web app:

```bash
npm run dev -- --port 3000
```

Build for production:

```bash
npm run build
```

The frontend first looks for `data/normalized/export-latest.json`. If it does not exist yet, it uses the local account snapshots so the page is still populated.

## Deploy

Recommended production setup is Netlify connected to GitHub.

Netlify build command:

```bash
npm run fetch && npm run build
```

Netlify publish directory:

```text
.next
```

Required Netlify environment variable:

```text
TWITTERAPI_KEY=<twitterapi.io key>
```

Optional fetch environment variables are documented in `.env.example`.

Daily refresh is handled by `.github/workflows/refresh-deploy.yml`, which triggers a Netlify Build Hook at 02:00 UTC and also supports manual runs. Add this GitHub repository secret:

```text
NETLIFY_BUILD_HOOK_URL=<Netlify build hook URL>
```

## Manual Run

```bash
cd /Users/shiyinjie/Desktop/kaspa-news-twitter-only
npm run fetch
```

Only fetch feed:

```bash
npm run fetch:feed
```

Only fetch Devs/Ecosystem/Focused:

```bash
npm run fetch:tabs
```

Dry-run without calling the API:

```bash
node scripts/fetch-twitter-only.mjs --dry-run
```

Force a specific window:

```bash
node scripts/fetch-twitter-only.mjs --window-hours=48
```

Reset first-run state:

```bash
node scripts/fetch-twitter-only.mjs --reset-state
```

Reprocess an existing raw tabs file without calling the API again:

```bash
node scripts/fetch-twitter-only.mjs --tabs --window-hours=48 --reprocess-tabs-raw=data/raw/tabs-YYYY-MM-DDTHH-mm-ss.json
```

Reprocess existing raw feed and tabs files together:

```bash
node scripts/fetch-twitter-only.mjs --feed --tabs --window-hours=48 \
  --reprocess-feed-raw=data/raw/feed-YYYY-MM-DDTHH-mm-ss.json \
  --reprocess-tabs-raw=data/raw/tabs-YYYY-MM-DDTHH-mm-ss.json
```

## Fetch Policy

- First successful run uses a 48-hour window.
- Later runs use a 24-hour window.
- Feed keeps a 24-48 hour rolling pool by default: target `300` tweets, retain `48` hours, cap output at `350`.
- If the current Feed output is below target, the script backfills only up to `FEED_BACKFILL_HOURS` rather than expanding to older weeks.
- Feed candidates must pass a local keyword check by default: `kaspa`, `$KAS`, `vprog`, or `vprogs`.
- Feed search uses `since_time` / `until_time` buckets instead of cursor pagination.
- Feed bucket size is automatically reduced from `FEED_BUCKET_HOURS` toward `FEED_MIN_BUCKET_HOURS` based on `FEED_TARGET_TWEETS`.
- Feed can paginate inside each time bucket via `FEED_PAGES_PER_BUCKET`; default is 3 pages per bucket with a global request cap.
- Devs, Ecosystem, and Focused fetch one page per tracked account.
- Existing latest files are merged with new results and deduped by tweet id.
- Retweets with a `retweeted_tweet` object are folded into the original tweet card.
- Retweet cards from older normalized output are dropped if the original tweet is available.
- Optional text-level dedupe removes repeated copied content inside the same output.
- Old rows outside the relevant retention window are dropped from `*-latest.json`.
- Per-account failures are recorded but do not stop the whole run.

## Output

Each run writes:

- `data/raw/feed-YYYY-MM-DDTHH-mm-ss.json`
- `data/raw/tabs-YYYY-MM-DDTHH-mm-ss.json`
- `data/normalized/feed-latest.json`
- `data/normalized/tabs-latest.json`
- `data/normalized/export-latest.json`
- `data/state/fetch-state.json`

## Data Model

Normalized tweet shape:

```json
{
  "id": "tweet id",
  "text": "tweet text",
  "url": "https://x.com/user/status/id",
  "createdAt": "raw provider timestamp",
  "lang": "en",
  "viewCount": 123,
  "likeCount": 10,
  "retweetCount": 2,
  "replyCount": 1,
  "quoteCount": 0,
  "isReply": false,
  "author": {
    "id": "user id",
    "username": "screenName",
    "name": "display name",
    "profile_image_url": "avatar",
    "followers_count": 1000,
    "verified": true
  },
  "raw": {}
}
```

## Notes

- `Feed` uses `/twitter/tweet/advanced_search`.
- `Devs`, `Ecosystem`, and `Focused` use `/twitter/user/last_tweets`.
- twitterapi.io returns up to 20 tweets per page.
- For once-a-day/manual usage, polling account lists is acceptable.
- The inferred tab lists are not guaranteed to include dormant private curated accounts that did not appear in recent public API results.
