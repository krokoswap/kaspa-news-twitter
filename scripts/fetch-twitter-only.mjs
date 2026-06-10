import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.join(import.meta.dirname, '..'));
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const NORMALIZED_DIR = path.join(ROOT, 'data', 'normalized');
const STATE_DIR = path.join(ROOT, 'data', 'state');
const STATE_PATH = path.join(STATE_DIR, 'fetch-state.json');
const EXPORT_PATH = path.join(NORMALIZED_DIR, 'export-latest.json');

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const env = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function boolValue(value, fallback = false) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'y'].includes(String(value).toLowerCase());
}

function intValue(value, fallback) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

function numberValue(value, fallback) {
  if (value == null || value === '') return fallback;
  const n = Number(String(value ?? ''));
  return Number.isFinite(n) ? n : fallback;
}

function csvValue(value, fallback = []) {
  if (value == null || value === '') return fallback;
  return String(value)
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function parseArgs(argv) {
  const flags = new Set();
  const values = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const [key, value] = arg.slice(2).split('=');
    if (value === undefined) {
      flags.add(key);
    } else {
      values[key] = value;
    }
  }
  return { flags, values };
}

const env = { ...loadEnv(path.join(ROOT, '.env')), ...process.env };
const args = parseArgs(process.argv.slice(2));
const explicitFeed = args.flags.has('feed');
const explicitTabs = args.flags.has('tabs');
const runFeed = explicitFeed || !explicitTabs;
const runTabs = explicitTabs || !explicitFeed;
const dryRun = args.flags.has('dry-run');
const forceFirstRun = args.flags.has('first-run');
const resetState = args.flags.has('reset-state');
const reprocessFeedRawPath = args.values['reprocess-feed-raw'];
const reprocessTabsRawPath = args.values['reprocess-tabs-raw'];

const CONFIG = {
  apiKey: env.TWITTERAPI_KEY,
  baseUrl: env.TWITTERAPI_BASE_URL || 'https://api.twitterapi.io',
  searchQuery: env.SEARCH_QUERY || 'kaspa OR "$KAS" OR vprogs',
  searchQueryType: env.SEARCH_QUERY_TYPE || 'Latest',
  firstRunWindowHours: numberValue(env.FETCH_WINDOW_FIRST_HOURS, 48),
  defaultWindowHours: numberValue(env.FETCH_WINDOW_DEFAULT_HOURS, 24),
  overrideWindowHours: numberValue(args.values['window-hours'] ?? env.FETCH_WINDOW_HOURS, null),
  outputRetentionHours: numberValue(env.OUTPUT_RETENTION_HOURS, null),
  feedTargetTweets: intValue(env.FEED_TARGET_TWEETS, 300),
  feedBackfillHours: numberValue(env.FEED_BACKFILL_HOURS, 48),
  feedRetentionHours: numberValue(env.FEED_RETENTION_HOURS, 48),
  feedBucketHours: numberValue(env.FEED_BUCKET_HOURS, 12),
  feedMinBucketHours: numberValue(env.FEED_MIN_BUCKET_HOURS, 1),
  feedEstimatedTweetsPerBucket: intValue(env.FEED_ESTIMATED_TWEETS_PER_BUCKET, 4),
  feedPagesPerBucket: intValue(env.FEED_PAGES_PER_BUCKET, 3),
  feedMinCoveragePages: intValue(env.FEED_MIN_COVERAGE_PAGES, 1),
  feedMaxRequests: intValue(env.FEED_MAX_REQUESTS, 160),
  feedStopAtTarget: boolValue(env.FEED_STOP_AT_TARGET, true),
  feedMaxBuckets: intValue(env.FEED_MAX_BUCKETS, 0),
  feedMaxTweets: intValue(env.FEED_MAX_TWEETS, 350),
  tabPagesPerAccount: intValue(env.TAB_PAGES_PER_ACCOUNT, 1),
  includeReplies: boolValue(env.INCLUDE_REPLIES, false),
  excludeReplies: boolValue(env.EXCLUDE_REPLIES, true),
  feedFilterLangs: csvValue(env.FEED_FILTER_LANGS, []),
  feedRequireKeyword: boolValue(env.FEED_REQUIRE_KEYWORD, true),
  feedRequiredKeywords: csvValue(env.FEED_REQUIRED_KEYWORDS, ['kaspa', '$kas', 'vprog', 'vprogs']),
  tabFilterLangs: csvValue(env.TAB_FILTER_LANGS ?? env.FILTER_LANGS, ['en']),
  dedupeText: boolValue(env.DEDUPE_TEXT, true),
  dedupeTextMinLength: intValue(env.DEDUPE_TEXT_MIN_LENGTH, 32),
  requestDelayMs: intValue(env.REQUEST_DELAY_MS, 400),
  requestRetries: intValue(env.REQUEST_RETRIES, 2),
  requestTimeoutMs: intValue(env.REQUEST_TIMEOUT_MS, 30000),
  stateSeenIdLimit: intValue(env.STATE_SEEN_ID_LIMIT, 5000),
};

if (!CONFIG.apiKey && !dryRun) {
  console.error('Missing TWITTERAPI_KEY in .env');
  process.exit(1);
}

fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(NORMALIZED_DIR, { recursive: true });
fs.mkdirSync(STATE_DIR, { recursive: true });

if (resetState && fs.existsSync(STATE_PATH)) {
  fs.rmSync(STATE_PATH);
}

function stamp() {
  return new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function readJson(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  fs.renameSync(tmpPath, filePath);
}

function buildUrl(endpoint, params) {
  const url = new URL(endpoint, CONFIG.baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

async function apiGet(endpoint, params = {}) {
  const url = buildUrl(endpoint, params);
  let lastError = null;

  for (let attempt = 0; attempt <= CONFIG.requestRetries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CONFIG.requestTimeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          'X-API-Key': CONFIG.apiKey,
          Accept: 'application/json',
          'User-Agent': 'kaspa-news-twitter-only/0.2',
        },
        signal: controller.signal,
      });
      const text = await res.text();
      let json;
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        json = { parse_error: true, body: text };
      }
      if (res.ok) return json;

      const message = json?.message || json?.error || text || `${res.status}`;
      lastError = new Error(`${res.status} ${res.statusText}: ${message}`);
      if (![408, 429, 500, 502, 503, 504].includes(res.status)) break;
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }

    if (attempt < CONFIG.requestRetries) {
      await sleep(CONFIG.requestDelayMs * (attempt + 2));
    }
  }

  throw lastError || new Error('Unknown API error');
}

function normalizeAuthor(author = {}) {
  return {
    id: String(author.id || author.user_id || ''),
    username: author.userName || author.username || '',
    name: author.name || author.userName || author.username || '',
    profile_image_url: author.profilePicture || author.profile_image_url || '',
    followers_count: author.followers ?? author.followers_count ?? null,
    following_count: author.following ?? author.following_count ?? null,
    verified: author.isBlueVerified ?? author.verified ?? false,
    verified_type: author.verifiedType || '',
    description: author.description || '',
    location: author.location || '',
    url: author.url || '',
  };
}

function metric(tweet, ...keys) {
  for (const key of keys) {
    if (tweet[key] !== undefined && tweet[key] !== null) return Number(tweet[key] || 0);
  }
  return 0;
}

function parseTwitterDate(value) {
  const t = Date.parse(value || '');
  return Number.isFinite(t) ? t : 0;
}

function normalizeDate(value) {
  const t = parseTwitterDate(value);
  return t ? new Date(t).toISOString() : value || '';
}

function decodeHtmlEntities(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)));
}

function normalizeTweet(tweet, extra = {}, includeRetweetOf = true) {
  const author = normalizeAuthor(tweet.author || {});
  const id = String(tweet.id || tweet.tweet_id || '');
  const createdAt = normalizeDate(tweet.createdAt || tweet.created_at || '');
  const retweetOf = includeRetweetOf && tweet.retweeted_tweet
    ? normalizeTweet(tweet.retweeted_tweet, {
        ...extra,
        source: extra.source || 'retweeted_original',
        activityAt: normalizeDate(tweet.retweeted_tweet.createdAt || tweet.retweeted_tweet.created_at || ''),
      }, false)
    : null;

  return {
    id,
    tab: extra.tab || tweet.tab || null,
    source: extra.source || tweet.source || 'twitterapi.io',
    text: decodeHtmlEntities(tweet.text || tweet.full_text || ''),
    url: tweet.url || (author.username && id ? `https://x.com/${author.username}/status/${id}` : ''),
    createdAt,
    activityAt: extra.activityAt || createdAt,
    fetchedAt: extra.fetchedAt || new Date().toISOString(),
    lang: tweet.lang || '',
    category: tweet.category || extra.tab || null,
    relevance_score: tweet.relevance_score ?? null,
    viewCount: metric(tweet, 'viewCount', 'views', 'impression_count'),
    likeCount: metric(tweet, 'likeCount', 'favorite_count', 'like_count'),
    retweetCount: metric(tweet, 'retweetCount', 'retweet_count'),
    replyCount: metric(tweet, 'replyCount', 'reply_count'),
    quoteCount: metric(tweet, 'quoteCount', 'quote_count'),
    bookmarkCount: metric(tweet, 'bookmarkCount', 'bookmark_count'),
    isReply: Boolean(tweet.isReply ?? tweet.is_reply),
    isQuote: Boolean(tweet.isQuote ?? tweet.is_quote),
    inReplyToId: tweet.inReplyToId || tweet.in_reply_to_status_id || '',
    inReplyToUsername: tweet.inReplyToUsername || tweet.in_reply_to_screen_name || '',
    conversationId: tweet.conversationId || tweet.conversation_id || '',
    quotedText: tweet.quotedText || tweet.quoted_tweet?.text || null,
    quotedAuthor: tweet.quotedAuthor || tweet.quoted_tweet?.author?.userName || tweet.quoted_tweet?.author?.username || null,
    quoted_tweet_id: tweet.quoted_tweet?.id || tweet.quoted_tweet_id || null,
    retweeted_tweet_id: tweet.retweeted_tweet?.id || tweet.retweeted_tweet_id || null,
    retweetOf,
    retweetSources: [],
    author,
    entities: tweet.entities || null,
    seedKind: 'tweet',
    raw: tweet,
  };
}

function extractTweetArray(response) {
  if (Array.isArray(response?.tweets)) return response.tweets;
  if (Array.isArray(response?.data?.tweets)) return response.data.tweets;
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.data?.data)) return response.data.data;
  if (Array.isArray(response?.results)) return response.results;
  return [];
}

function getTweetActivityMs(tweet) {
  return parseTwitterDate(tweet.activityAt || tweet.createdAt);
}

function tweetSearchText(tweet) {
  return [
    tweet.text || '',
    tweet.url || '',
    tweet.author?.username || '',
    tweet.author?.name || '',
    JSON.stringify(tweet.entities || {}),
  ].join(' ').toLowerCase();
}

function matchesRequiredKeyword(tweet, keywords) {
  if (!keywords?.length) return true;
  const haystack = tweetSearchText(tweet);
  return keywords.some(keyword => haystack.includes(keyword.toLowerCase()));
}

function shouldKeepTweet(tweet, sinceMs, untilMs, options = {}) {
  const activityMs = getTweetActivityMs(tweet);
  if (!activityMs) return false;
  if (activityMs < sinceMs || activityMs > untilMs + 60_000) return false;
  if (CONFIG.excludeReplies && tweet.isReply) return false;
  const filterLangs = options.filterLangs ?? [];
  if (filterLangs.length > 0 && tweet.lang && !filterLangs.includes(tweet.lang)) return false;
  if (options.requireKeywords && !matchesRequiredKeyword(tweet, options.requiredKeywords || [])) return false;
  return true;
}

function retweetSourceFromWrapper(tweet) {
  return {
    retweetId: tweet.id,
    retweetUrl: tweet.url,
    retweetedAt: tweet.createdAt,
    retweetViewCount: tweet.viewCount || 0,
    retweetLikeCount: tweet.likeCount || 0,
    retweetRetweetCount: tweet.retweetCount || 0,
    tab: tweet.tab || null,
    author: tweet.author,
  };
}

function mergeRetweetSources(...sourceLists) {
  const map = new Map();
  for (const list of sourceLists) {
    for (const source of list || []) {
      const key = source.retweetId || `${source.author?.username || ''}-${source.retweetedAt || ''}`;
      if (!key) continue;
      const existing = map.get(key);
      if (!existing || (source.retweetViewCount || 0) > (existing.retweetViewCount || 0)) {
        map.set(key, source);
      }
    }
  }
  return [...map.values()].sort((a, b) => parseTwitterDate(b.retweetedAt) - parseTwitterDate(a.retweetedAt));
}

function applyRetweetSummary(tweet) {
  const retweetSources = mergeRetweetSources(tweet.retweetSources || []);
  return {
    ...tweet,
    retweetSources,
    trackedRetweetCount: retweetSources.length,
    trackedRetweetViewCount: Math.max(0, ...retweetSources.map(source => Number(source.retweetViewCount || 0))),
  };
}

function mergeTweetAggregates(current, next) {
  if (!current) return applyRetweetSummary(next);
  if (!next) return applyRetweetSummary(current);

  const preferred = betterTweet(current, next);
  const fallback = preferred === current ? next : current;
  const activityAt = parseTwitterDate(next.activityAt) > parseTwitterDate(current.activityAt)
    ? next.activityAt
    : current.activityAt;

  return applyRetweetSummary({
    ...fallback,
    ...preferred,
    tab: preferred.tab || fallback.tab,
    category: preferred.category || fallback.category,
    source: preferred.source || fallback.source,
    activityAt,
    retweetSources: mergeRetweetSources(current.retweetSources || [], next.retweetSources || []),
  });
}

function aggregateRetweets(tweets) {
  const map = new Map();
  let retweetsAggregated = 0;

  for (const tweet of tweets) {
    const mainTweet = tweet.retweetOf && tweet.retweeted_tweet_id
      ? {
          ...tweet.retweetOf,
          tab: tweet.tab || tweet.retweetOf.tab,
          category: tweet.category || tweet.retweetOf.category,
          source: tweet.source,
          activityAt: tweet.createdAt,
          fetchedAt: tweet.fetchedAt,
          retweetSources: [retweetSourceFromWrapper(tweet)],
        }
      : tweet;

    if (tweet.retweetOf && tweet.retweeted_tweet_id) retweetsAggregated += 1;
    if (!mainTweet.id) continue;
    map.set(mainTweet.id, mergeTweetAggregates(map.get(mainTweet.id), mainTweet));
  }

  return {
    tweets: [...map.values()].map(applyRetweetSummary),
    retweetsAggregated,
  };
}

function isStandaloneRetweetWrapper(tweet) {
  return Boolean(
    tweet.retweeted_tweet_id &&
    !tweet.retweetOf &&
    (!tweet.retweetSources || tweet.retweetSources.length === 0)
  );
}

function textKey(tweet) {
  const text = String(tweet.text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length >= CONFIG.dedupeTextMinLength ? text : '';
}

function betterTweet(current, next) {
  if (!current) return next;
  if (!next) return current;

  const currentFetched = parseTwitterDate(current.fetchedAt);
  const nextFetched = parseTwitterDate(next.fetchedAt);
  if (nextFetched > currentFetched) return next;

  const currentScore = (current.viewCount || 0) + (current.likeCount || 0) * 50 + (current.retweetCount || 0) * 100;
  const nextScore = (next.viewCount || 0) + (next.likeCount || 0) * 50 + (next.retweetCount || 0) * 100;
  return nextScore >= currentScore ? next : current;
}

function dedupeTweets(tweets) {
  const byId = new Map();
  let duplicateIds = 0;
  for (const tweet of tweets) {
    if (!tweet.id) continue;
    if (byId.has(tweet.id)) duplicateIds += 1;
    byId.set(tweet.id, mergeTweetAggregates(byId.get(tweet.id), tweet));
  }

  const idDeduped = [...byId.values()];
  if (!CONFIG.dedupeText) {
    return { tweets: idDeduped, duplicateIds, duplicateTexts: 0 };
  }

  const byText = new Map();
  const withoutTextKey = [];
  let duplicateTexts = 0;
  for (const tweet of idDeduped) {
    const key = textKey(tweet);
    if (!key) {
      withoutTextKey.push(tweet);
      continue;
    }
    if (byText.has(key)) duplicateTexts += 1;
    byText.set(key, mergeTweetAggregates(byText.get(key), tweet));
  }

  return {
    tweets: [...withoutTextKey, ...byText.values()],
    duplicateIds,
    duplicateTexts,
  };
}

function sortByViews(tweets) {
  return [...tweets].sort((a, b) => {
    const viewDiff = (b.viewCount || 0) - (a.viewCount || 0);
    if (viewDiff !== 0) return viewDiff;
    const likeDiff = (b.likeCount || 0) - (a.likeCount || 0);
    if (likeDiff !== 0) return likeDiff;
    return getTweetActivityMs(b) - getTweetActivityMs(a);
  });
}

function sortByCreatedAtDesc(tweets) {
  return [...tweets].sort((a, b) => getTweetActivityMs(b) - getTweetActivityMs(a));
}

function readTabAccounts() {
  const snapshotPath = path.join(ROOT, 'accounts', 'tab-account-snapshot.json');
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  const tabs = {};
  for (const [tab, value] of Object.entries(snapshot.tabs || {})) {
    tabs[tab] = (value.accounts || [])
      .map(account => ({
        username: account.username || '',
        name: account.name || '',
        profile_image_url: account.profile_image_url || '',
        followers_count: account.followers_count ?? null,
        verified: account.verified ?? null,
      }))
      .filter(account => account.username);
  }
  return tabs;
}

function getState() {
  return readJson(STATE_PATH, {
    version: 1,
    firstRunDone: false,
    lastRunAt: null,
    runs: [],
    feed: { seenTweetIds: [] },
    tabs: {},
  });
}

function getWindow(state) {
  const isFirstRun = forceFirstRun || !state.firstRunDone;
  const hours = CONFIG.overrideWindowHours || (isFirstRun ? CONFIG.firstRunWindowHours : CONFIG.defaultWindowHours);
  const untilMs = Date.now();
  const sinceMs = untilMs - hours * 60 * 60 * 1000;
  const retentionHours = CONFIG.outputRetentionHours || hours;
  const retentionSinceMs = untilMs - retentionHours * 60 * 60 * 1000;
  return {
    isFirstRun,
    hours,
    retentionHours,
    sinceMs,
    untilMs,
    retentionSinceMs,
    sinceIso: new Date(sinceMs).toISOString(),
    untilIso: new Date(untilMs).toISOString(),
    retentionSinceIso: new Date(retentionSinceMs).toISOString(),
  };
}

function makeWindowFromHours(baseWindow, hours, retentionHours) {
  const untilMs = baseWindow.untilMs;
  const sinceMs = untilMs - hours * 60 * 60 * 1000;
  const retentionSinceMs = untilMs - retentionHours * 60 * 60 * 1000;
  return {
    ...baseWindow,
    hours,
    retentionHours,
    sinceMs,
    retentionSinceMs,
    sinceIso: new Date(sinceMs).toISOString(),
    retentionSinceIso: new Date(retentionSinceMs).toISOString(),
  };
}

function getFeedWindow(baseWindow, existingExport) {
  const existingTweets = existingExport?.feed?.tweets || [];
  const existingCount = existingTweets.filter(tweet => shouldKeepTweet(tweet, baseWindow.sinceMs, baseWindow.untilMs, {
    filterLangs: CONFIG.feedFilterLangs,
    requireKeywords: CONFIG.feedRequireKeyword,
    requiredKeywords: CONFIG.feedRequiredKeywords,
  })).length;
  const needsBackfill = CONFIG.feedTargetTweets > 0 && existingCount < CONFIG.feedTargetTweets && !CONFIG.overrideWindowHours;
  const hours = needsBackfill
    ? Math.max(baseWindow.hours, CONFIG.feedBackfillHours)
    : baseWindow.hours;
  const retentionHours = Math.max(hours, CONFIG.feedRetentionHours || hours);
  return {
    ...makeWindowFromHours(baseWindow, hours, retentionHours),
    needsBackfill,
    existingCount,
  };
}

function makeTimeBuckets(windowInfo, options = {}) {
  const windowHours = Math.max(1, (windowInfo.untilMs - windowInfo.sinceMs) / 60 / 60 / 1000);
  let bucketHours = Math.max(CONFIG.feedMinBucketHours, CONFIG.feedBucketHours);
  const targetTweets = options.targetTweets ?? 0;
  if (targetTweets > 0) {
    const estimatedPerBucket = Math.max(1, CONFIG.feedEstimatedTweetsPerBucket);
    const desiredBuckets = Math.max(1, Math.ceil(targetTweets / estimatedPerBucket));
    bucketHours = Math.min(
      bucketHours,
      Math.max(CONFIG.feedMinBucketHours, windowHours / desiredBuckets)
    );
  }

  const bucketMs = Math.max(60_000, Math.floor(bucketHours * 60 * 60 * 1000));
  const buckets = [];
  let endMs = windowInfo.untilMs;
  while (endMs - windowInfo.sinceMs > 1000) {
    const startMs = Math.max(windowInfo.sinceMs, endMs - bucketMs);
    if (startMs >= endMs) break;
    buckets.push({ startMs, endMs });
    endMs = startMs;
  }
  return {
    bucketHours,
    buckets: CONFIG.feedMaxBuckets > 0 ? buckets.slice(0, CONFIG.feedMaxBuckets) : buckets,
  };
}

function withSearchWindow(query, bucket) {
  const since = Math.floor(bucket.startMs / 1000);
  const until = Math.floor(bucket.endMs / 1000);
  return `(${query}) since_time:${since} until_time:${until}`;
}

function compactTweetsForState(tweets) {
  return tweets
    .map(tweet => tweet.id)
    .filter(Boolean)
    .slice(0, CONFIG.stateSeenIdLimit);
}

function mergeAndFilterTweets(existingTweets, fetchedTweets, windowInfo, sorter, options = {}) {
  const existingInWindow = (existingTweets || []).filter(tweet =>
    !isStandaloneRetweetWrapper(tweet) &&
    shouldKeepTweet(tweet, windowInfo.retentionSinceMs, windowInfo.untilMs, options)
  );
  const fetchedInWindow = (fetchedTweets || []).filter(tweet =>
    !isStandaloneRetweetWrapper(tweet) &&
    shouldKeepTweet(tweet, windowInfo.retentionSinceMs, windowInfo.untilMs, options)
  );
  const aggregated = aggregateRetweets([...existingInWindow, ...fetchedInWindow]);
  const deduped = dedupeTweets(aggregated.tweets);
  return {
    ...deduped,
    retweetsAggregated: aggregated.retweetsAggregated,
    tweets: sorter(deduped.tweets).slice(0, CONFIG.feedMaxTweets),
    existingKept: existingInWindow.length,
    fetchedKept: fetchedInWindow.length,
  };
}

function summarizeFeedTweets(tweets, windowInfo) {
  const filtered = tweets.filter(tweet => shouldKeepTweet(tweet, windowInfo.sinceMs, windowInfo.untilMs, {
    filterLangs: CONFIG.feedFilterLangs,
    requireKeywords: CONFIG.feedRequireKeyword,
    requiredKeywords: CONFIG.feedRequiredKeywords,
  }));
  const aggregated = aggregateRetweets(filtered);
  const deduped = dedupeTweets(aggregated.tweets);
  return {
    filtered,
    aggregated,
    deduped,
    tweets: sortByViews(deduped.tweets).slice(0, CONFIG.feedMaxTweets),
  };
}

async function fetchAdvancedSearch(windowInfo) {
  const { buckets, bucketHours } = makeTimeBuckets(windowInfo, { targetTweets: CONFIG.feedTargetTweets });
  const rawBuckets = [];
  const normalized = [];
  const fetchedAt = new Date().toISOString();
  const bucketStates = buckets.map((bucket, index) => ({
    bucket,
    cursor: '',
    done: false,
    index,
    pagesFetched: 0,
  }));
  let requests = 0;

  for (let page = 1; page <= CONFIG.feedPagesPerBucket; page += 1) {
    for (const state of bucketStates) {
      if (state.done || requests >= CONFIG.feedMaxRequests) continue;
      const query = withSearchWindow(CONFIG.searchQuery, state.bucket);
      console.log(`[feed] bucket ${state.index + 1}/${buckets.length} page ${page}/${CONFIG.feedPagesPerBucket} ${new Date(state.bucket.startMs).toISOString()} -> ${new Date(state.bucket.endMs).toISOString()}`);
      if (dryRun) {
        rawBuckets.push({ bucket: state.index + 1, page, query, dry_run: true });
        state.done = true;
        continue;
      }

      const data = await apiGet('/twitter/tweet/advanced_search', {
        query,
        queryType: CONFIG.searchQueryType,
        cursor: state.cursor,
      });
      requests += 1;
      state.pagesFetched += 1;
      rawBuckets.push({
        bucket: state.index + 1,
        page,
        cursor: state.cursor,
        start: new Date(state.bucket.startMs).toISOString(),
        end: new Date(state.bucket.endMs).toISOString(),
        query,
        response: data,
      });
      for (const tweet of extractTweetArray(data)) {
        normalized.push(normalizeTweet(tweet, { source: 'advanced_search', fetchedAt }));
      }
      if (!data.has_next_page || !data.next_cursor) {
        state.done = true;
      } else {
        state.cursor = data.next_cursor;
      }
      await sleep(CONFIG.requestDelayMs);
    }

    if (!dryRun && CONFIG.feedStopAtTarget && page >= CONFIG.feedMinCoveragePages) {
      const current = summarizeFeedTweets(normalized, windowInfo);
      console.log(`[feed] after page pass ${page}: ${current.deduped.tweets.length} matching tweets`);
      if (current.deduped.tweets.length >= CONFIG.feedTargetTweets) {
        break;
      }
    }

    if (requests >= CONFIG.feedMaxRequests || bucketStates.every(state => state.done)) {
      break;
    }
  }

  const summarized = summarizeFeedTweets(normalized, windowInfo);
  return {
    fetched_at: fetchedAt,
    query: CONFIG.searchQuery,
    queryType: CONFIG.searchQueryType,
    window_start: windowInfo.sinceIso,
    window_end: windowInfo.untilIso,
    bucket_hours: bucketHours,
    buckets_requested: buckets.length,
    pages_per_bucket: CONFIG.feedPagesPerBucket,
    requests_made: requests,
    raw_buckets: rawBuckets,
    tweets: summarized.tweets,
    stats: {
      raw_count: normalized.length,
      filtered_count: summarized.filtered.length,
      retweets_aggregated: summarized.aggregated.retweetsAggregated,
      duplicate_ids: summarized.deduped.duplicateIds,
      duplicate_texts: summarized.deduped.duplicateTexts,
      requests_made: requests,
    },
  };
}

function reprocessFeedFromRaw(rawFilePath, windowInfo) {
  const absolutePath = path.isAbsolute(rawFilePath) ? rawFilePath : path.join(ROOT, rawFilePath);
  const raw = readJson(absolutePath);
  const rawBuckets = Array.isArray(raw) ? raw : raw?.buckets;
  if (!Array.isArray(rawBuckets)) {
    throw new Error(`Cannot reprocess feed raw file: ${rawFilePath}`);
  }

  const fetchedAt = new Date().toISOString();
  const normalized = [];
  for (const bucket of rawBuckets) {
    for (const tweet of extractTweetArray(bucket.response)) {
      normalized.push(normalizeTweet(tweet, { source: 'advanced_search', fetchedAt }));
    }
  }
  const summarized = summarizeFeedTweets(normalized, windowInfo);

  return {
    fetched_at: fetchedAt,
    reprocessed_from: path.relative(ROOT, absolutePath),
    query: CONFIG.searchQuery,
    queryType: CONFIG.searchQueryType,
    window_start: windowInfo.sinceIso,
    window_end: windowInfo.untilIso,
    bucket_hours: raw.bucket_hours || CONFIG.feedBucketHours,
    buckets_requested: rawBuckets.length,
    pages_per_bucket: raw.pages_per_bucket || null,
    requests_made: rawBuckets.length,
    raw_buckets: rawBuckets,
    tweets: summarized.tweets,
    stats: {
      raw_count: normalized.length,
      filtered_count: summarized.filtered.length,
      retweets_aggregated: summarized.aggregated.retweetsAggregated,
      duplicate_ids: summarized.deduped.duplicateIds,
      duplicate_texts: summarized.deduped.duplicateTexts,
      requests_made: rawBuckets.length,
    },
  };
}

async function fetchUserTweetsForAccount(account, fetchedAt) {
  const rawPages = [];
  const normalized = [];
  let cursor = '';

  for (let page = 1; page <= CONFIG.tabPagesPerAccount; page += 1) {
    if (dryRun) {
      rawPages.push({ page, userName: account.username, dry_run: true });
      break;
    }
    const data = await apiGet('/twitter/user/last_tweets', {
      userName: account.username,
      cursor,
      includeReplies: CONFIG.includeReplies,
    });
    rawPages.push({ page, cursor, response: data });
    for (const tweet of extractTweetArray(data)) {
      normalized.push(normalizeTweet(tweet, { source: 'user_last_tweets', fetchedAt }));
    }
    if (!data.has_next_page || !data.next_cursor) break;
    cursor = data.next_cursor;
    await sleep(CONFIG.requestDelayMs);
  }

  return {
    account,
    raw_pages: rawPages,
    tweets: normalized,
  };
}

async function fetchTabs(windowInfo, state) {
  const tabs = readTabAccounts();
  const fetchedAt = new Date().toISOString();
  const accountFetchCache = new Map();
  const result = {
    fetched_at: fetchedAt,
    includeReplies: CONFIG.includeReplies,
    excludeReplies: CONFIG.excludeReplies,
    pages_per_account: CONFIG.tabPagesPerAccount,
    window_start: windowInfo.sinceIso,
    window_end: windowInfo.untilIso,
    tabs: {},
  };

  for (const [tab, accounts] of Object.entries(tabs)) {
    console.log(`[${tab}] ${accounts.length} accounts`);
    const accountResults = [];
    let tweets = [];
    state.tabs[tab] ||= { seenTweetIds: [], accounts: {} };

    for (const account of accounts) {
      const cacheKey = account.username.toLowerCase();
      console.log(`[${tab}] @${account.username}`);
      try {
        let accountResult = accountFetchCache.get(cacheKey);
        if (!accountResult) {
          accountResult = await fetchUserTweetsForAccount(account, fetchedAt);
          accountFetchCache.set(cacheKey, accountResult);
          await sleep(CONFIG.requestDelayMs);
        }
        const tabTweets = accountResult.tweets.map(tweet => ({ ...tweet, tab, category: tab }));
        const filteredTweets = tabTweets.filter(tweet => shouldKeepTweet(tweet, windowInfo.sinceMs, windowInfo.untilMs, {
          filterLangs: CONFIG.tabFilterLangs,
        }));
        accountResults.push({
          account,
          raw_pages: accountResult.raw_pages,
          fetched_count: accountResult.tweets.length,
          kept_count: filteredTweets.length,
          tweets: filteredTweets,
        });
        tweets = tweets.concat(filteredTweets);
        state.tabs[tab].accounts[account.username] = {
          lastFetchedAt: fetchedAt,
          status: 'ok',
          fetchedCount: accountResult.tweets.length,
          keptCount: filteredTweets.length,
          error: null,
        };
      } catch (error) {
        const message = error?.message || String(error);
        accountResults.push({ account, error: message, raw_pages: [], tweets: [] });
        state.tabs[tab].accounts[account.username] = {
          lastFetchedAt: fetchedAt,
          status: 'error',
          fetchedCount: 0,
          keptCount: 0,
          error: message,
        };
        console.error(`[${tab}] @${account.username}: ${message}`);
      }
    }

    const aggregated = aggregateRetweets(tweets);
    const deduped = dedupeTweets(aggregated.tweets);
    result.tabs[tab] = {
      account_count: accounts.length,
      tweet_count: deduped.tweets.length,
      retweets_aggregated: aggregated.retweetsAggregated,
      duplicate_ids: deduped.duplicateIds,
      duplicate_texts: deduped.duplicateTexts,
      account_results: accountResults,
      tweets: sortByCreatedAtDesc(deduped.tweets),
    };
  }

  return result;
}

function reprocessTabsFromRaw(rawFilePath, windowInfo, state) {
  const absolutePath = path.isAbsolute(rawFilePath) ? rawFilePath : path.join(ROOT, rawFilePath);
  const raw = readJson(absolutePath);
  if (!raw?.tabs) {
    throw new Error(`Cannot reprocess tabs raw file: ${rawFilePath}`);
  }

  const fetchedAt = new Date().toISOString();
  const result = {
    fetched_at: fetchedAt,
    reprocessed_from: path.relative(ROOT, absolutePath),
    includeReplies: raw.includeReplies ?? CONFIG.includeReplies,
    excludeReplies: CONFIG.excludeReplies,
    pages_per_account: raw.pages_per_account ?? CONFIG.tabPagesPerAccount,
    window_start: windowInfo.sinceIso,
    window_end: windowInfo.untilIso,
    tabs: {},
  };

  for (const [tab, value] of Object.entries(raw.tabs)) {
    const accountResults = [];
    let tweets = [];
    state.tabs[tab] ||= { seenTweetIds: [], accounts: {} };

    for (const accountResult of value.account_results || []) {
      const account = accountResult.account || {};
      const normalized = [];
      for (const page of accountResult.raw_pages || []) {
        for (const tweet of extractTweetArray(page.response)) {
          normalized.push(normalizeTweet(tweet, { source: 'user_last_tweets', fetchedAt, tab }));
        }
      }
      const filteredTweets = normalized.filter(tweet => shouldKeepTweet(tweet, windowInfo.sinceMs, windowInfo.untilMs, {
        filterLangs: CONFIG.tabFilterLangs,
      }));
      accountResults.push({
        account,
        raw_pages: accountResult.raw_pages || [],
        fetched_count: normalized.length,
        kept_count: filteredTweets.length,
        tweets: filteredTweets,
      });
      tweets = tweets.concat(filteredTweets);
      if (account.username) {
        state.tabs[tab].accounts[account.username] = {
          lastFetchedAt: fetchedAt,
          status: 'reprocessed',
          fetchedCount: normalized.length,
          keptCount: filteredTweets.length,
          error: null,
        };
      }
    }

    const aggregated = aggregateRetweets(tweets);
    const deduped = dedupeTweets(aggregated.tweets);
    result.tabs[tab] = {
      account_count: value.account_count ?? accountResults.length,
      tweet_count: deduped.tweets.length,
      retweets_aggregated: aggregated.retweetsAggregated,
      duplicate_ids: deduped.duplicateIds,
      duplicate_texts: deduped.duplicateTexts,
      account_results: accountResults,
      tweets: sortByCreatedAtDesc(deduped.tweets),
    };
  }

  return result;
}

function buildExport(existingExport, runId, windowInfo, feedWindowInfo, feedResult, tabsResult) {
  const existingFeedTweets = existingExport?.feed?.tweets || [];
  const feedMerge = feedResult
    ? mergeAndFilterTweets(existingFeedTweets, feedResult.tweets, feedWindowInfo, sortByViews, {
        filterLangs: CONFIG.feedFilterLangs,
        requireKeywords: CONFIG.feedRequireKeyword,
        requiredKeywords: CONFIG.feedRequiredKeywords,
      })
    : null;

  const outputTabs = tabsResult
    ? {}
    : existingExport?.tabs?.tabs || null;

  const tabMergeStats = {};
  if (tabsResult) {
    for (const [tab, value] of Object.entries(tabsResult.tabs)) {
      const existingTabTweets = existingExport?.tabs?.tabs?.[tab]?.tweets || [];
      const merged = mergeAndFilterTweets(existingTabTweets, value.tweets, windowInfo, sortByCreatedAtDesc, {
        filterLangs: CONFIG.tabFilterLangs,
      });
      outputTabs[tab] = {
        account_count: value.account_count,
        tweet_count: merged.tweets.length,
        retweets_aggregated: merged.retweetsAggregated,
        duplicate_ids: merged.duplicateIds,
        duplicate_texts: merged.duplicateTexts,
        existing_kept: merged.existingKept,
        fetched_kept: merged.fetchedKept,
        tweets: merged.tweets,
      };
      tabMergeStats[tab] = {
        existing_kept: merged.existingKept,
        fetched_kept: merged.fetchedKept,
        output_count: merged.tweets.length,
        retweets_aggregated: merged.retweetsAggregated,
        duplicate_ids: merged.duplicateIds,
        duplicate_texts: merged.duplicateTexts,
      };
    }
  }

  return {
    exportData: {
      run_id: runId,
      fetched_at: new Date().toISOString(),
      config: {
        searchQuery: CONFIG.searchQuery,
        searchQueryType: CONFIG.searchQueryType,
        firstRunWindowHours: CONFIG.firstRunWindowHours,
        defaultWindowHours: CONFIG.defaultWindowHours,
        windowHours: windowInfo.hours,
        outputRetentionHours: windowInfo.retentionHours,
        feedTargetTweets: CONFIG.feedTargetTweets,
        feedBackfillHours: CONFIG.feedBackfillHours,
        feedRetentionHours: CONFIG.feedRetentionHours,
        feedBucketHours: CONFIG.feedBucketHours,
        feedMinBucketHours: CONFIG.feedMinBucketHours,
        feedEstimatedTweetsPerBucket: CONFIG.feedEstimatedTweetsPerBucket,
        feedPagesPerBucket: CONFIG.feedPagesPerBucket,
        feedMinCoveragePages: CONFIG.feedMinCoveragePages,
        feedMaxRequests: CONFIG.feedMaxRequests,
        feedStopAtTarget: CONFIG.feedStopAtTarget,
        feedMaxBuckets: CONFIG.feedMaxBuckets,
        feedMaxTweets: CONFIG.feedMaxTweets,
        feedRequireKeyword: CONFIG.feedRequireKeyword,
        feedRequiredKeywords: CONFIG.feedRequiredKeywords,
        tabPagesPerAccount: CONFIG.tabPagesPerAccount,
        includeReplies: CONFIG.includeReplies,
        excludeReplies: CONFIG.excludeReplies,
        feedFilterLangs: CONFIG.feedFilterLangs,
        tabFilterLangs: CONFIG.tabFilterLangs,
        dedupeText: CONFIG.dedupeText,
      },
      window: {
        first_run: windowInfo.isFirstRun,
        start: windowInfo.sinceIso,
        end: windowInfo.untilIso,
        retention_start: windowInfo.retentionSinceIso,
      },
      feed_window: {
        backfill: Boolean(feedWindowInfo.needsBackfill),
        existing_count_before_fetch: feedWindowInfo.existingCount,
        start: feedWindowInfo.sinceIso,
        end: feedWindowInfo.untilIso,
        retention_start: feedWindowInfo.retentionSinceIso,
        hours: feedWindowInfo.hours,
        retention_hours: feedWindowInfo.retentionHours,
      },
      feed: feedResult
        ? {
            fetched_at: feedResult.fetched_at,
            query: feedResult.query,
            queryType: feedResult.queryType,
            window_start: feedResult.window_start,
            window_end: feedResult.window_end,
            bucket_hours: feedResult.bucket_hours,
            buckets_requested: feedResult.buckets_requested,
            pages_per_bucket: feedResult.pages_per_bucket,
            requests_made: feedResult.requests_made,
            count: feedMerge.tweets.length,
            existing_kept: feedMerge.existingKept,
            fetched_kept: feedMerge.fetchedKept,
            retweets_aggregated: feedMerge.retweetsAggregated,
            duplicate_ids: feedMerge.duplicateIds,
            duplicate_texts: feedMerge.duplicateTexts,
            fetch_stats: feedResult.stats,
            tweets: feedMerge.tweets,
          }
        : existingExport?.feed || null,
      tabs: tabsResult
        ? {
            fetched_at: tabsResult.fetched_at,
            includeReplies: tabsResult.includeReplies,
            excludeReplies: tabsResult.excludeReplies,
            pages_per_account: tabsResult.pages_per_account,
            window_start: tabsResult.window_start,
            window_end: tabsResult.window_end,
            tabs: outputTabs,
          }
        : existingExport?.tabs || null,
    },
    mergeStats: {
      feed: feedMerge
        ? {
            existing_kept: feedMerge.existingKept,
            fetched_kept: feedMerge.fetchedKept,
            output_count: feedMerge.tweets.length,
            retweets_aggregated: feedMerge.retweetsAggregated,
            duplicate_ids: feedMerge.duplicateIds,
            duplicate_texts: feedMerge.duplicateTexts,
          }
        : null,
      tabs: tabMergeStats,
    },
  };
}

function updateState(state, exportData, summary) {
  state.version = 1;
  state.firstRunDone = true;
  state.lastRunAt = exportData.fetched_at;
  state.lastWindowHours = exportData.config.windowHours;
  state.feed ||= { seenTweetIds: [] };
  state.feed.seenTweetIds = compactTweetsForState(exportData.feed?.tweets || []);

  for (const [tab, value] of Object.entries(exportData.tabs?.tabs || {})) {
    state.tabs[tab] ||= { seenTweetIds: [], accounts: {} };
    state.tabs[tab].seenTweetIds = compactTweetsForState(value.tweets || []);
  }

  state.runs = [
    ...(state.runs || []),
    {
      run_id: exportData.run_id,
      fetched_at: exportData.fetched_at,
      window_hours: exportData.config.windowHours,
      feed_count: exportData.feed?.count ?? null,
      tab_counts: exportData.tabs
        ? Object.fromEntries(Object.entries(exportData.tabs.tabs).map(([tab, value]) => [tab, value.tweet_count]))
        : null,
      summary,
    },
  ].slice(-20);
  return state;
}

const runId = stamp();
const existingExport = readJson(EXPORT_PATH, {});
const state = getState();
const windowInfo = getWindow(state);
const feedWindowInfo = getFeedWindow(windowInfo, existingExport);

console.log(JSON.stringify({
  mode: dryRun ? 'dry-run' : 'fetch',
  run_feed: runFeed,
  run_tabs: runTabs,
  first_run_window: windowInfo.isFirstRun,
  window_hours: windowInfo.hours,
  window_start: windowInfo.sinceIso,
  window_end: windowInfo.untilIso,
  retention_hours: windowInfo.retentionHours,
  feed_window_hours: feedWindowInfo.hours,
  feed_backfill: feedWindowInfo.needsBackfill,
  feed_existing_count: feedWindowInfo.existingCount,
  feed_target_tweets: CONFIG.feedTargetTweets,
  feed_bucket_hours: CONFIG.feedBucketHours,
  feed_min_bucket_hours: CONFIG.feedMinBucketHours,
  feed_pages_per_bucket: CONFIG.feedPagesPerBucket,
  feed_max_requests: CONFIG.feedMaxRequests,
}, null, 2));

let feedResult = null;
let tabsResult = null;

if (runFeed) {
  feedResult = reprocessFeedRawPath
    ? reprocessFeedFromRaw(reprocessFeedRawPath, feedWindowInfo)
    : await fetchAdvancedSearch(feedWindowInfo);
  if (!dryRun) {
    writeJsonAtomic(path.join(RAW_DIR, `feed-${runId}.json`), {
      fetched_at: feedResult.fetched_at,
      window_start: feedResult.window_start,
      window_end: feedResult.window_end,
      bucket_hours: feedResult.bucket_hours,
      pages_per_bucket: feedResult.pages_per_bucket,
      requests_made: feedResult.requests_made,
      buckets: feedResult.raw_buckets,
    });
  }
}

if (runTabs) {
  tabsResult = reprocessTabsRawPath
    ? reprocessTabsFromRaw(reprocessTabsRawPath, windowInfo, state)
    : await fetchTabs(windowInfo, state);
  if (!dryRun) {
    writeJsonAtomic(path.join(RAW_DIR, `tabs-${runId}.json`), tabsResult);
  }
}

const { exportData, mergeStats } = buildExport(existingExport, runId, windowInfo, feedWindowInfo, feedResult, tabsResult);

if (!dryRun) {
  if (exportData.feed) writeJsonAtomic(path.join(NORMALIZED_DIR, 'feed-latest.json'), exportData.feed);
  if (exportData.tabs) writeJsonAtomic(path.join(NORMALIZED_DIR, 'tabs-latest.json'), exportData.tabs);
  writeJsonAtomic(EXPORT_PATH, exportData);
  writeJsonAtomic(STATE_PATH, updateState(state, exportData, mergeStats));
}

console.log(JSON.stringify({
  run_id: runId,
  dry_run: dryRun,
  window_hours: windowInfo.hours,
  feed_count: exportData.feed?.count ?? null,
  feed_fetch_stats: exportData.feed?.fetch_stats ?? null,
  tab_counts: exportData.tabs
    ? Object.fromEntries(Object.entries(exportData.tabs.tabs).map(([tab, value]) => [tab, value.tweet_count]))
    : null,
  merge_stats: mergeStats,
  output: {
    feed: exportData.feed ? 'data/normalized/feed-latest.json' : null,
    tabs: exportData.tabs ? 'data/normalized/tabs-latest.json' : null,
    export: 'data/normalized/export-latest.json',
    state: 'data/state/fetch-state.json',
  },
}, null, 2));
