# Kaspa.News Reproduction Blueprint

Last observed: 2026-06-08  
Target: functionally reproduce the public behavior of `https://kaspa.news/`, not clone private code or private data.

## 1. Goal

Build a community news aggregator for a crypto ecosystem with:

- A multi-tab dashboard for X posts, YouTube videos, GitHub activity, Reddit posts, Medium articles, R&D articles, and generated reports.
- Server-side fetching, filtering, classification, scoring, caching, and storage.
- A fast public frontend with pre-rendered first screen data and client-side refresh.
- No user login for the public site.
- Local browser storage only for UI preferences, unless mobile push notifications are added later.

## 2. Publicly Observed Implementation

The current `kaspa.news` site appears to use:

- Next.js App Router with React Server Components.
- React client components for the interactive dashboard.
- Tailwind-style utility classes for styling.
- Netlify hosting and Netlify function/runtime behavior.
- API routes under `/api/...`.
- HTML pre-rendering with initial feed data serialized into the page.
- Browser-side `fetch()` calls after hydration for refresh, tab changes, detail modals, and expanded data.
- Netlify RUM and Google Analytics.
- Open Graph routes for social preview images.

Important limitation: source maps are not publicly available, so backend internals, database schema, exact prompts, Qdrant collections, and scheduled function code must be inferred.

## 3. High-Level Architecture

```mermaid
flowchart TD
  A["External sources"] --> B["Fetch jobs"]
  B --> C["Raw item store"]
  C --> D["Filtering and dedupe"]
  D --> E["AI classification"]
  E --> F["Quality scoring"]
  F --> G["Normalized database"]
  G --> H["Next.js API routes"]
  G --> I["Pre-rendered pages"]
  H --> J["Client dashboard"]
  I --> J

  A1["X API or provider"] --> A
  A2["YouTube Data API"] --> A
  A3["GitHub API"] --> A
  A4["Reddit JSON/RSS"] --> A
  A5["Medium RSS"] --> A
  A6["Telegram public channel"] --> A

  E1["OpenAI embeddings"] --> E
  E2["Qdrant vector DB"] --> E
  F1["Gemini Flash quality scorer"] --> F
```

## 4. Recommended Stack

### Frontend

- Next.js 15+ App Router
- TypeScript
- React
- Tailwind CSS
- Radix UI or shadcn/ui for dialogs, tabs, drawers, and tooltips
- `lucide-react` for generic icons

### Backend

- Next.js Route Handlers under `app/api/.../route.ts`
- Netlify Functions or Vercel Cron for scheduled jobs
- PostgreSQL through Supabase, Neon, or Railway
- Qdrant Cloud or self-hosted Qdrant
- Redis or Upstash for short-lived cache, optional

### Data Providers

- X posts: official X API if budget allows, otherwise a compliant third-party search provider.
- YouTube: YouTube Data API search endpoint.
- GitHub: GitHub REST or GraphQL API.
- Reddit: Reddit public JSON endpoints or API app.
- Medium: RSS feeds.
- Telegram R&D: public channel scraping/export or Telegram API.

### AI

- OpenAI embeddings for semantic category matching.
- Qdrant for category examples and vector similarity.
- Gemini Flash model for quality scoring.
- Optional LLM for weekly/daily report generation.

## 5. Public Routes To Reproduce

| Route | Purpose |
|---|---|
| `/` | Main dashboard with all tabs |
| `/videos` | YouTube-focused view |
| `/github` | GitHub activity view |
| `/developers` | X posts from developer accounts |
| `/ecosystem` | X posts from ecosystem projects |
| `/focused` | X posts from curated community/news accounts |
| `/reddit` | Reddit posts |
| `/medium` | Medium articles |
| `/rnd` | Core R&D articles |
| `/report` | Report archive and latest report |
| `/report/[slug]` | Generated report detail page |
| `/telegram/[slug]` | R&D article detail page |
| `/yearend2025` | Long-form annual review style page, optional |
| `/og` | Default social preview image |
| `/og/reports/[slug].png` | Report social preview image |

## 6. Public API Routes To Reproduce

These endpoint names match the observed public surface.

| API | Method | Purpose |
|---|---:|---|
| `/api/kaspa-tweets` | GET | Main feed, default sorted by views |
| `/api/kaspa-tweets?sort=mix` | GET | Mixed quality/diversity feed |
| `/api/kaspa-tweets?sort=mix&focused=true` | GET | Focused mixed feed |
| `/api/kaspa-tweets` | POST | Load more mixed tweets with excluded IDs |
| `/api/developer-tweets` | GET | Developer account tweets |
| `/api/builder-tweets` | GET | Ecosystem/builder account tweets |
| `/api/focused-tweets` | GET | Curated community/news account tweets |
| `/api/miners-tweets` | GET | Optional mining-related account tweets |
| `/api/kaspa-videos` | GET | YouTube videos |
| `/api/github-stats` | GET | Repository stats, commits, PRs, org activity |
| `/api/reddit-posts` | GET | Reddit posts |
| `/api/medium-articles` | GET | Medium RSS articles |
| `/api/rnd-articles?limit=20` | GET | R&D articles |
| `/api/tweet-detail?id=...` | GET | Tweet detail modal |
| `/api/tweet-threads` | GET | Curated or generated X thread summaries |
| `/api/tweet-threads?id=...` | GET | Single thread detail |
| `/api/kaspa-spaces` | GET | X Spaces list, optional |
| `/api/space-detail?id=...` | GET | X Space detail, optional |
| `/api/ask/site` | POST | Ask/RAG chat, optional |

Use project-specific names when adapting to another ecosystem. For a generic clone, replace `kaspa` with the target project key.

## 7. Database Schema

This schema is enough to reproduce the public behavior.

### `tweets`

```sql
create table tweets (
  id text primary key,
  text text not null,
  url text not null,
  created_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  source text not null default 'x',
  feed_source text not null, -- keyword, developers, ecosystem, focused, miners
  category text,
  relevance_score int,
  quality_score int,
  final_score numeric,
  language text,
  author_username text,
  author_name text,
  author_profile_image_url text,
  author_followers_count int,
  author_verified boolean,
  like_count int,
  retweet_count int,
  reply_count int,
  quote_count int,
  view_count int,
  impression_count int,
  is_reply boolean,
  in_reply_to_user text,
  reply_to_id text,
  conversation_id text,
  is_quote boolean,
  quoted_tweet_text text,
  quoted_tweet_author text,
  is_retweet boolean,
  retweeted_author text,
  entities jsonb,
  extended_entities jsonb,
  raw jsonb
);

create index tweets_created_at_idx on tweets (created_at desc);
create index tweets_feed_source_idx on tweets (feed_source);
create index tweets_category_idx on tweets (category);
create index tweets_view_count_idx on tweets (view_count desc);
create index tweets_final_score_idx on tweets (final_score desc);
```

### `curated_accounts`

```sql
create table curated_accounts (
  id bigserial primary key,
  platform text not null default 'x',
  username text not null,
  display_name text,
  list_type text not null, -- developers, ecosystem, focused, miners
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  unique(platform, username, list_type)
);
```

### `videos`

```sql
create table videos (
  id text primary key,
  title text not null,
  description text,
  thumbnail text,
  channel_title text,
  channel_id text,
  published_at timestamptz,
  view_count int,
  like_count int,
  comment_count int,
  fetched_at timestamptz not null default now(),
  raw jsonb
);
```

### `github_repos`

```sql
create table github_repos (
  full_name text primary key,
  name text not null,
  url text not null,
  description text,
  language text,
  stars int,
  forks int,
  watchers int,
  open_issues int,
  created_at timestamptz,
  updated_at timestamptz,
  fetched_at timestamptz not null default now(),
  raw jsonb
);
```

### `github_events`

```sql
create table github_events (
  id text primary key,
  repo_full_name text not null,
  event_type text not null,
  actor text,
  actor_avatar text,
  title text,
  url text,
  happened_at timestamptz,
  raw jsonb
);
```

### `articles`

```sql
create table articles (
  id text primary key,
  source text not null, -- medium, rnd, report, telegram
  title text not null,
  slug text unique,
  author text,
  content_md text,
  content_html text,
  summary text,
  thumbnail text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  metadata jsonb
);
```

### `reports`

```sql
create table reports (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  report_type text not null default 'pulse',
  content_md text not null,
  tweets_analyzed int,
  sentiment_bullish int,
  sentiment_neutral int,
  sentiment_bearish int,
  sentiment_trend text,
  top_topics jsonb,
  featured_updates jsonb,
  model_used text,
  date_range_start timestamptz,
  date_range_end timestamptz,
  og_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

## 8. Tweet Categories

Use the same public category taxonomy first:

```text
research
development
vprog
dagknight
node
kip_proposals
l2_builders
ecosystem
tools
education
mining
price_talk
exchange
community_culture
```

Recommended additions:

```text
security
governance
events
wallets
scam_or_spam
irrelevant
```

Only show Feed tab tweets where `category` is not null and not `irrelevant` or `scam_or_spam`.

## 9. Fetching Jobs

### Main Feed

Observed behavior:

- Keyword search.
- Manual fetch 2 to 3 times per day.
- Keywords include `kaspa`, `$KAS`, and `vprogs`.

Reproduction behavior:

1. Run a script manually or behind an admin-only endpoint.
2. Search X for configured keywords.
3. Normalize tweet fields.
4. Remove duplicates by ID and normalized text hash.
5. Filter language, spam accounts, scam keywords, and low signal posts.
6. Classify and score.
7. Store top results.

### Specialized X Tabs

Observed behavior:

- Developers, Ecosystem, and Focused tabs are curated account lists.
- Scheduled background fetching currently runs about every 2 hours.

Reproduction behavior:

1. Maintain `curated_accounts`.
2. Every 2 hours fetch latest posts for each active account.
3. Store as `feed_source = developers/ecosystem/focused`.
4. Do lighter filtering than keyword search because account lists are curated.

### YouTube

Observed behavior:

- Search keyword `Kaspa`.
- Refresh roughly hourly.

Reproduction behavior:

1. Search YouTube Data API for keyword.
2. Fetch video statistics.
3. Store top recent results.
4. Sort by published time or view count.

### GitHub

Reproduction behavior:

1. Track a configured list of repositories.
2. Fetch repo metadata, commits, PRs, reviews, and org events.
3. Store normalized events.
4. Return grouped data by repository.

### Reddit

Reproduction behavior:

1. Fetch `r/kaspa` or configured subreddits.
2. Store title, selftext, author, score, comments, permalink, thumbnail.
3. Sort by created time or score.

### Medium

Reproduction behavior:

1. Fetch Medium RSS by tag and selected authors.
2. Store title, author, link, snippet, published date.
3. Do not scrape full content unless allowed.

### R&D / Telegram

Reproduction behavior:

1. Fetch public Telegram channel messages or import manually.
2. Group messages by date range.
3. Generate a markdown article with public source links.
4. Store in `articles` with `source = rnd`.

## 10. AI Classification Pipeline

### Step 1: Semantic Classification

Purpose: remove irrelevant keyword-search noise and assign categories.

Process:

1. Prepare category examples.
2. Embed each example with OpenAI embeddings.
3. Store vectors in Qdrant with metadata:

```json
{
  "category": "development",
  "example_text": "Rusty Kaspa PR merged with consensus changes",
  "weight": 1.0
}
```

4. Embed each tweet.
5. Search Qdrant for nearest examples.
6. Assign:

```ts
category = bestMatch.category
relevance_score = similarityToScore(bestMatch.score)
```

Simple scoring:

```ts
function similarityToScore(similarity: number) {
  return Math.round(Math.max(0, Math.min(100, similarity * 100)));
}
```

### Step 2: Quality Scoring

Purpose: prioritize educational, technical, non-spam content.

Use Gemini Flash or another fast model.

Input fields:

- tweet text
- category
- author followers
- engagement metrics
- quote/reply status
- relevance score

Output JSON:

```json
{
  "quality_score": 82,
  "spam_risk": 12,
  "educational_value": 80,
  "technical_accuracy": 75,
  "reason": "Technical explanation with low spam indicators"
}
```

Final score:

```ts
final_score = 0.7 * quality_score + 0.3 * relevance_score;
```

### Suggested Quality Prompt

```text
You are scoring posts for a public cryptocurrency ecosystem news aggregator.

Return strict JSON only.

Evaluate this post for:
1. Technical accuracy
2. Educational value
3. Ecosystem relevance
4. Spam, scam, giveaway, engagement-bait, or price-hype risk
5. Whether the post should appear in a public news feed

Use scores from 0 to 100.

Post:
{{tweet_text}}

Category:
{{category}}

Public metrics:
{{metrics_json}}

Return:
{
  "quality_score": number,
  "spam_risk": number,
  "educational_value": number,
  "technical_accuracy": number,
  "include": boolean,
  "reason": string
}
```

## 11. Filtering Rules

Apply before AI:

- Block known spam accounts.
- Block scam keywords such as `airdrop`, `claim now`, `giveaway`, `double your`, suspicious wallet links, and impersonation patterns.
- Remove non-English posts if the product is English-first.
- Remove duplicate normalized text.
- Remove retweets unless the tab explicitly includes them.
- Optionally remove replies in default feed.

Apply after AI:

- Hide `include = false`.
- Hide `spam_risk > 60`.
- Hide `quality_score < 35`, except for high-view posts if you want market chatter visibility.
- Hide `category in ('irrelevant', 'scam_or_spam')`.

## 12. Sorting Logic

### Default Feed

Observed behavior:

- Last 24 hours.
- Sorted by view count descending.

Implementation:

```sql
select *
from tweets
where feed_source = 'keyword'
  and created_at >= now() - interval '24 hours'
  and category is not null
  and category not in ('irrelevant', 'scam_or_spam')
order by view_count desc nulls last
limit 500;
```

### Mix Mode

Purpose: diversity and quality.

Implementation:

1. Start from recent classified tweets.
2. Sort by `final_score`.
3. Keep category diversity.
4. Prefer longer posts with useful content.
5. Limit repeated authors.

Pseudo-code:

```ts
function buildMixFeed(tweets) {
  const sorted = tweets
    .filter(t => t.final_score >= 50)
    .sort((a, b) => b.final_score - a.final_score);

  const authorSeen = new Map();
  const categorySeen = new Map();
  const result = [];

  for (const tweet of sorted) {
    const authorCount = authorSeen.get(tweet.author_username) ?? 0;
    const categoryCount = categorySeen.get(tweet.category) ?? 0;

    if (authorCount >= 2) continue;
    if (categoryCount >= 8 && result.length < 80) continue;

    result.push(tweet);
    authorSeen.set(tweet.author_username, authorCount + 1);
    categorySeen.set(tweet.category, categoryCount + 1);

    if (result.length >= 500) break;
  }

  return result;
}
```

## 13. Frontend Layout

### Visual Direction

- Dark background: near `#0A0B0F`.
- Primary accent: Kaspa green around `#49E9B9`.
- Card background: `#13141A`.
- Border: `#1E1F26`.
- Muted text: `#6B7280`.
- Main text: `#D1D5DB`.

### App Shell

Desktop:

- Top progress bar, optional.
- Logo left: `KASPA.NEWS`.
- Center horizontal tabs.
- Right `ASK` button.
- Secondary controls: reports, mix, media, stats, about.

Mobile:

- Horizontally scrollable tab bar.
- Collapsible secondary action row.
- Cards in one column.

### Tabs

Required tabs:

- Feed
- Devs
- Ecosystem
- Focused
- Latest
- GitHub
- Medium
- R&D
- Reddit

Optional:

- Spaces
- Miners
- Discord

### Components

```text
app/
  page.tsx
  videos/page.tsx
  github/page.tsx
  developers/page.tsx
  ecosystem/page.tsx
  focused/page.tsx
  reddit/page.tsx
  medium/page.tsx
  rnd/page.tsx
  report/page.tsx
  report/[slug]/page.tsx
  telegram/[slug]/page.tsx
  api/
components/
  DashboardContent.tsx
  TabBar.tsx
  SecondaryActions.tsx
  TweetCard.tsx
  TweetDetailModal.tsx
  VideoCard.tsx
  GithubPanel.tsx
  RedditCard.tsx
  MediumCard.tsx
  RndArticleCard.tsx
  ReportCard.tsx
  AboutModal.tsx
  AskModal.tsx
  LoadingSkeleton.tsx
lib/
  db.ts
  fetchers/
  scoring/
  filters/
  format.ts
  cache.ts
jobs/
  fetch-main-feed.ts
  fetch-curated-x.ts
  fetch-youtube.ts
  fetch-github.ts
  fetch-reddit.ts
  fetch-medium.ts
  generate-rnd-article.ts
  generate-report.ts
```

## 14. About Modal Content

The About modal should explain:

- What the aggregator does.
- How each data source is fetched.
- Which parts are manual vs scheduled.
- How classification and scoring work.
- What each tab means.
- Sorting and filtering rules.
- Privacy and disclaimer.
- Contact link for account suggestions.

Important privacy note: if Google Analytics, Netlify RUM, or any analytics is enabled, do not claim "no tracking" without qualification. Say something like:

```text
No user accounts are required. Local storage is used for interface preferences. Basic anonymous analytics/performance monitoring may be used to operate the site.
```

## 15. Report Generation

Reports should be generated offline or in a protected scheduled job.

Input:

- Last N hours or days of tweets.
- Top tweets by view count.
- Top tweets by final score.
- GitHub events.
- R&D articles.
- YouTube highlights.

Output:

```json
{
  "title": "Daily ecosystem report title",
  "slug": "daily-ecosystem-report-title",
  "tweets_analyzed": 2253,
  "sentiment_bullish": 56,
  "sentiment_neutral": 36,
  "sentiment_bearish": 8,
  "top_topics": [
    { "topic": "Toccata activation", "mentions": 92 }
  ],
  "content_md": "...",
  "model_used": "..."
}
```

Suggested report prompt:

```text
Write a factual ecosystem report from the provided source items.

Rules:
- Do not give financial advice.
- Do not invent facts.
- Use dated context where needed.
- Mention uncertainty when sources conflict.
- Group related updates into clear sections.
- Prefer protocol, development, infrastructure, ecosystem, and market-context sections.
- Include source IDs in brackets so the UI can link back to original posts.

Source items:
{{source_items_json}}
```

## 16. Ask / RAG Feature

Optional but visible on the observed site.

Frontend:

- Floating or top-right `ASK` button.
- Chat modal.
- Local session ID stored in localStorage.
- Suggested example prompts from `/ask/examples.json`.

Backend:

- `/api/ask/site`
- Retrieve from reports, R&D articles, GitHub summaries, and selected tweets.
- Return answer with source references.

Data:

- Use embeddings over article/report chunks.
- Store chunks in Qdrant or Postgres with pgvector.

## 17. Caching Strategy

Observed behavior:

- Main dynamic APIs usually return `cache-control: no-cache`.
- R&D article API can be publicly cached.
- HTML pages are pre-rendered and served through Netlify/Next cache.

Recommended:

| Data | Cache |
|---|---|
| Main tweets | no-cache or 30 to 120 seconds |
| Curated X tabs | 5 to 15 minutes |
| YouTube | 15 to 60 minutes |
| GitHub | 10 to 30 minutes |
| Reddit | 10 to 30 minutes |
| Medium | 1 to 6 hours |
| R&D articles | 5 minutes to 1 hour |
| Reports | public cache until updated |
| Static chunks | immutable |

## 18. Environment Variables

```bash
DATABASE_URL=
NEXT_PUBLIC_SITE_URL=

X_API_KEY=
X_API_SECRET=
X_BEARER_TOKEN=

YOUTUBE_API_KEY=
GITHUB_TOKEN=
REDDIT_CLIENT_ID=
REDDIT_CLIENT_SECRET=

OPENAI_API_KEY=
OPENAI_EMBEDDING_MODEL=text-embedding-3-small

QDRANT_URL=
QDRANT_API_KEY=
QDRANT_COLLECTION=tweet_categories

GEMINI_API_KEY=
GEMINI_SCORING_MODEL=gemini-3-flash-preview

CRON_SECRET=
ADMIN_FETCH_SECRET=

GOOGLE_ANALYTICS_ID=
NETLIFY_RUM_ENABLED=false
```

## 19. Minimal MVP Build Plan

### Phase 1: Static Frontend

- Build dashboard shell.
- Build tab bar.
- Build tweet/video/GitHub/reddit/medium cards.
- Hardcode sample data.
- Add About modal.

Exit criteria:

- UI matches the public behavior closely.
- Mobile and desktop layouts work.

### Phase 2: Database and API

- Add PostgreSQL.
- Add `tweets`, `videos`, `github_repos`, `github_events`, `articles`, `reports`.
- Implement API routes with mocked or seeded data.
- Add server-side page fetch for initial data.

Exit criteria:

- `/` renders with database data.
- API routes return expected JSON shape.

### Phase 3: Fetchers

- Implement YouTube fetcher.
- Implement GitHub fetcher.
- Implement Reddit fetcher.
- Implement Medium fetcher.
- Implement curated X account fetcher.
- Add manual keyword X fetch command.

Exit criteria:

- Data refreshes without editing the database manually.

### Phase 4: Filtering and Scoring

- Add duplicate removal.
- Add language and spam filters.
- Add OpenAI embeddings.
- Add Qdrant category matching.
- Add Gemini quality scoring.
- Add default and mix sort logic.

Exit criteria:

- Feed tab only shows categorized items.
- Mix mode returns diverse higher-quality posts.

### Phase 5: Reports and R&D

- Add report generation job.
- Add `/report` and `/report/[slug]`.
- Add R&D article ingestion or generation.
- Add Open Graph image routes.

Exit criteria:

- Reports are generated from real source items.
- Report pages are shareable.

### Phase 6: Ask Feature

- Add article/report chunking.
- Add RAG retrieval.
- Add `/api/ask/site`.
- Add Ask modal.

Exit criteria:

- Users can ask questions and receive sourced answers.

## 20. Suggested API Response Shapes

### Tweets

```json
{
  "success": true,
  "source": "database",
  "sort_by": "views",
  "count": 720,
  "tweets": [
    {
      "id": "2063512503535972828",
      "text": "...",
      "url": "https://x.com/user/status/id",
      "createdAt": "2026-06-07T06:44:53+00:00",
      "category": "price_talk",
      "relevance_score": 68,
      "quality_score": 70,
      "final_score": 69.4,
      "author": {
        "username": "InvestorJordan",
        "name": "Investor Jordan",
        "profile_image_url": "https://pbs.twimg.com/...",
        "followers_count": 27859,
        "verified": true
      },
      "public_metrics": {
        "like_count": 322,
        "retweet_count": 44,
        "reply_count": 100,
        "quote_count": 9,
        "view_count": 17536
      },
      "is_reply": false,
      "is_quote": false,
      "quoted_tweet_text": null,
      "quoted_tweet_author": null,
      "is_retweet": false
    }
  ]
}
```

### Videos

```json
{
  "success": true,
  "source": "database",
  "count": 20,
  "videos": [
    {
      "id": "youtubeVideoId",
      "title": "...",
      "description": "...",
      "thumbnail": "https://i.ytimg.com/...",
      "channelTitle": "...",
      "channelId": "...",
      "publishedAt": "2026-06-07T22:51:35+00:00",
      "viewCount": 82,
      "likeCount": 20,
      "commentCount": 0
    }
  ]
}
```

### GitHub

```json
{
  "success": true,
  "source": "database",
  "data": {
    "kaspanet/rusty-kaspa": {
      "repo": {
        "url": "https://github.com/kaspanet/rusty-kaspa",
        "name": "rusty-kaspa",
        "fullName": "kaspanet/rusty-kaspa",
        "language": "Rust",
        "stars": 0,
        "forks": 0,
        "openIssues": 0,
        "updatedAt": "..."
      },
      "commits": 22,
      "contributors": [],
      "recentCommits": [],
      "pullRequests": [],
      "fetchedAt": "..."
    }
  },
  "orgEvents": []
}
```

## 21. Implementation Notes

- Do not fetch external APIs from the browser. Fetch on the server, store, and serve normalized data.
- Keep raw provider responses in `raw jsonb` for debugging.
- Use unique constraints to make fetch jobs idempotent.
- Put provider rate limits in the job layer, not in UI code.
- Keep the first screen pre-rendered for SEO and speed.
- Use client-side refresh only after hydration.
- Avoid exposing API keys through `NEXT_PUBLIC_*`.
- Add admin-only manual refresh routes only if protected by `ADMIN_FETCH_SECRET`.
- Use source links for every generated article/report.
- Keep financial-disclaimer text visible in About and reports.

## 22. Known Public Sources Used For This Blueprint

- Main site: https://kaspa.news/
- Sitemap: https://kaspa.news/sitemap.xml
- Report page: https://kaspa.news/report
- Main feed API: https://kaspa.news/api/kaspa-tweets
- Mix feed API: https://kaspa.news/api/kaspa-tweets?sort=mix
- Developer tweets API: https://kaspa.news/api/developer-tweets
- Builder tweets API: https://kaspa.news/api/builder-tweets
- Focused tweets API: https://kaspa.news/api/focused-tweets
- YouTube API surface: https://kaspa.news/api/kaspa-videos
- GitHub API surface: https://kaspa.news/api/github-stats
- Reddit API surface: https://kaspa.news/api/reddit-posts
- Medium API surface: https://kaspa.news/api/medium-articles
- R&D articles API surface: https://kaspa.news/api/rnd-articles?limit=3
- Tweet threads API surface: https://kaspa.news/api/tweet-threads

