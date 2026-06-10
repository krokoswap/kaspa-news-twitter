# Conversation Summary

Date: 2026-06-08

## What We Investigated

- Inspected `https://kaspa.news/`.
- Confirmed it is a Next.js site hosted on Netlify.
- Confirmed the public site pre-renders initial feed data into HTML.
- Found public API routes for tweets, videos, GitHub, Reddit, Medium, R&D articles, reports, and account lists.
- Confirmed the About modal says the X feed uses keyword search and the specialized tabs use scheduled background functions.

## Files Created Earlier

- `kaspa-news-reproduction-blueprint.md`: full-site reproduction blueprint.
- `kaspa-news-public-account-snapshot.md/json/csv`: inferred Devs/Ecosystem/Focused account lists from public tab APIs.
- `kaspa-news-all-accounts.md/json/csv`: full public account pool from `kaspa.news`, 1092 accounts.

## Current Scope Change

The user narrowed the scope to Twitter/X only:

- Fetch once per day or manually.
- Reproduce Devs, Ecosystem, and Focused first.
- Main Feed should use keywords and sort by views.
- No AI classification, no Qdrant, no Gemini, no complex dedupe or scoring at this stage.

## TwitterAPI.io Assessment

The API is sufficient for the current Twitter-only scope:

- `advanced_search` covers keyword feed.
- `last_tweets` covers curated account tabs.
- Response schema includes tweet metrics such as `viewCount`, `likeCount`, `replyCount`, `retweetCount`, `quoteCount`.
- Response schema includes author metadata such as username, display name, avatar, follower count, and verified status.

## New Folder

Created:

```text
/Users/shiyinjie/Desktop/kaspa-news-twitter-only
```

Purpose:

- Keep the Twitter-only reproduction files separate from the existing workspace.
- Store account snapshots, docs, config, and fetch scripts for the next implementation step.

