# Twitter-Only Reproduction Plan

## Requirements

User-selected scope:

- Twitter/X only.
- Manual or daily fetch frequency.
- Start with Devs, Ecosystem, and Focused tabs.
- Main Feed uses keyword search.
- Feed sorting is by views descending.
- No AI classification, no Qdrant, no Gemini, no custom weight scoring, no advanced dedupe for now.

## API Provider

Provider: `twitterapi.io`

Confirmed endpoints from OpenAPI:

- `GET https://api.twitterapi.io/twitter/tweet/advanced_search`
- `GET https://api.twitterapi.io/twitter/user/last_tweets`

Authentication:

```http
X-API-Key: <secret>
```

## Feed Fetch

Config:

```text
SEARCH_QUERY=kaspa OR "$KAS" OR vprogs
SEARCH_QUERY_TYPE=Latest
FEED_PAGES=5
```

Request:

```http
GET /twitter/tweet/advanced_search?query=...&queryType=Latest&cursor=...
```

Process:

1. Fetch N pages.
2. Flatten tweets.
3. Deduplicate only by tweet ID.
4. Sort by `viewCount` descending.
5. Save `data/normalized/feed-latest.json`.

## Tab Fetch

Source lists:

- `accounts/tab-account-snapshot.json`

Tabs:

- `developers` from `/api/developer-tweets` inferred authors.
- `ecosystem` from `/api/builder-tweets` inferred authors.
- `focused` from `/api/focused-tweets` inferred authors.

Request per account:

```http
GET /twitter/user/last_tweets?userName=<username>&includeReplies=false&cursor=...
```

Process:

1. For each account, fetch 1 page by default.
2. Attach `tab` field.
3. Deduplicate within tab by tweet ID.
4. Sort by created time descending.
5. Save `data/normalized/tabs-latest.json`.

## Future Database Tables

Minimal tables if this moves into a web app:

```sql
create table x_accounts (
  username text primary key,
  user_id text,
  name text,
  tab text,
  followers_count int,
  verified boolean,
  profile_image_url text,
  active boolean default true,
  updated_at timestamptz default now()
);

create table x_tweets (
  id text primary key,
  tab text,
  text text,
  url text,
  created_at timestamptz,
  lang text,
  view_count int,
  like_count int,
  retweet_count int,
  reply_count int,
  quote_count int,
  author_username text,
  author_name text,
  author_profile_image_url text,
  author_followers_count int,
  author_verified boolean,
  raw jsonb,
  fetched_at timestamptz default now()
);
```

