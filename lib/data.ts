import fs from 'node:fs/promises';
import path from 'node:path';
import type { AccountItem, DashboardData, TweetItem } from './types';

const ROOT = process.cwd();

type AnyRecord = Record<string, any>;

async function readJson<T>(relativePath: string): Promise<T | null> {
  try {
    const filePath = path.join(ROOT, relativePath);
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function getAuthorFromTweet(tweet: AnyRecord): TweetItem['author'] {
  const author = tweet.author || {};
  return {
    id: author.id || author.user_id || '',
    username: author.username || author.userName || '',
    name: author.name || author.username || author.userName || 'Unknown',
    profile_image_url: author.profile_image_url || author.profilePicture || '',
    followers_count: author.followers_count ?? author.followers ?? null,
    following_count: author.following_count ?? author.following ?? null,
    verified: author.verified ?? author.isBlueVerified ?? false,
    description: author.description || '',
    location: author.location || '',
    url: author.url || '',
  };
}

function normalizeTweet(tweet: AnyRecord, tab?: string): TweetItem {
  const author = getAuthorFromTweet(tweet);
  const publicMetrics = tweet.public_metrics || {};

  return {
    id: String(tweet.id || `${tab || 'feed'}-${author.username}-${tweet.createdAt || tweet.created_at || ''}`),
    tab: tab || tweet.tab || null,
    source: tweet.source || 'local',
    text: tweet.text || author.description || 'Tracked Kaspa ecosystem account.',
    url: tweet.url || (author.username ? `https://x.com/${author.username}` : '#'),
    createdAt: tweet.createdAt || tweet.created_at || tweet.latest_tweet_created_at || '',
    lang: tweet.lang || '',
    category: tweet.category || tweet.follower_category || null,
    relevance_score: tweet.relevance_score ?? null,
    viewCount: Number(tweet.viewCount ?? publicMetrics.view_count ?? publicMetrics.impression_count ?? 0),
    likeCount: Number(tweet.likeCount ?? publicMetrics.like_count ?? 0),
    retweetCount: Number(tweet.retweetCount ?? publicMetrics.retweet_count ?? 0),
    replyCount: Number(tweet.replyCount ?? publicMetrics.reply_count ?? 0),
    quoteCount: Number(tweet.quoteCount ?? publicMetrics.quote_count ?? 0),
    isReply: Boolean(tweet.isReply ?? tweet.is_reply),
    isQuote: Boolean(tweet.isQuote ?? tweet.is_quote),
    quotedText: tweet.quotedText || tweet.quoted_tweet_text || tweet.quoted_tweet?.text || null,
    quotedAuthor: tweet.quotedAuthor || tweet.quoted_tweet_author || tweet.quoted_tweet?.author?.username || null,
    author,
    seedKind: tweet.seedKind || 'tweet',
  };
}

function toAccountTweet(account: AnyRecord, index: number, tab?: string): TweetItem {
  const username = account.username || account.userName || 'unknown';
  const followers = Number(account.followers_count ?? account.followers ?? 0);
  const createdAt = account.latest_tweet_created_at || account.updated_at || account.created_at || new Date(0).toISOString();

  return {
    id: `${tab || 'account'}-${username}-${index}`,
    tab: tab || null,
    source: 'account_snapshot',
    text: account.description || `${account.name || username} is tracked in the Kaspa public account snapshot.`,
    url: account.latest_tweet_url || account.x_url || `https://x.com/${username}`,
    createdAt,
    lang: '',
    category: account.follower_category || tab || null,
    relevance_score: null,
    viewCount: followers,
    likeCount: Math.max(0, Math.round(followers * 0.015)),
    retweetCount: Math.max(0, Math.round(followers * 0.002)),
    replyCount: Math.max(0, Math.round(followers * 0.001)),
    quoteCount: 0,
    isReply: false,
    isQuote: false,
    quotedText: null,
    quotedAuthor: null,
    seedKind: 'account',
    author: {
      id: account.user_id || account.id || '',
      username,
      name: account.name || username,
      profile_image_url: account.profile_image_url || account.profilePicture || '',
      followers_count: followers,
      following_count: account.following_count ?? account.following ?? null,
      verified: account.verified ?? account.isBlueVerified ?? false,
      description: account.description || '',
      location: account.location || '',
      url: account.url || account.x_url || '',
    },
  };
}

function dedupe(tweets: TweetItem[]): TweetItem[] {
  const seen = new Map<string, TweetItem>();
  for (const tweet of tweets) {
    if (!seen.has(tweet.id)) seen.set(tweet.id, tweet);
  }
  return Array.from(seen.values());
}

function sortByViews(tweets: TweetItem[]): TweetItem[] {
  return [...tweets].sort((a, b) => {
    const viewDiff = b.viewCount - a.viewCount;
    if (viewDiff !== 0) return viewDiff;
    return b.likeCount - a.likeCount;
  });
}

function sortByDate(tweets: TweetItem[]): TweetItem[] {
  return [...tweets].sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
}

async function getFetchedData(): Promise<DashboardData | null> {
  const fetched = await readJson<AnyRecord>('data/normalized/export-latest.json');
  if (!fetched) return null;

  const feed = dedupe((fetched.feed?.tweets || []).map((tweet: AnyRecord) => normalizeTweet(tweet)));
  const developers = dedupe((fetched.tabs?.tabs?.developers?.tweets || []).map((tweet: AnyRecord) => normalizeTweet(tweet, 'developers')));
  const ecosystem = dedupe((fetched.tabs?.tabs?.ecosystem?.tweets || []).map((tweet: AnyRecord) => normalizeTweet(tweet, 'ecosystem')));
  const focused = dedupe((fetched.tabs?.tabs?.focused?.tweets || []).map((tweet: AnyRecord) => normalizeTweet(tweet, 'focused')));
  const accounts = await getAccounts();

  if (feed.length === 0 && developers.length === 0 && ecosystem.length === 0 && focused.length === 0) {
    return null;
  }

  return {
    generatedAt: fetched.fetched_at || new Date().toISOString(),
    dataSource: 'twitterapi.io local fetch',
    feed: sortByViews(feed),
    tabs: {
      developers: sortByDate(developers),
      ecosystem: sortByDate(ecosystem),
      focused: sortByDate(focused),
    },
    accounts,
    stats: {
      feedCount: feed.length,
      developersCount: developers.length,
      ecosystemCount: ecosystem.length,
      focusedCount: focused.length,
      allAccountsCount: accounts.length,
    },
  };
}

async function getAccounts(): Promise<AccountItem[]> {
  const allAccounts = await readJson<AnyRecord>('accounts/all-accounts.json');
  return (allAccounts?.accounts || []).map((account: AnyRecord) => ({
    user_id: account.user_id || '',
    username: account.username || '',
    name: account.name || account.username || '',
    description: account.description || '',
    followers_count: account.followers_count ?? null,
    following_count: account.following_count ?? null,
    verified: account.verified ?? false,
    profile_image_url: account.profile_image_url || '',
    location: account.location || '',
    url: account.url || '',
    follower_category: account.follower_category || '',
    x_url: account.x_url || (account.username ? `https://x.com/${account.username}` : ''),
  }));
}

async function getSeedData(): Promise<DashboardData> {
  const accounts = await getAccounts();
  const snapshot = await readJson<AnyRecord>('accounts/tab-account-snapshot.json');
  const tabAccounts = snapshot?.tabs || {};

  const developers = (tabAccounts.developers?.accounts || []).map((account: AnyRecord, index: number) => toAccountTweet(account, index, 'developers'));
  const ecosystem = (tabAccounts.ecosystem?.accounts || []).map((account: AnyRecord, index: number) => toAccountTweet(account, index, 'ecosystem'));
  const focused = (tabAccounts.focused?.accounts || []).map((account: AnyRecord, index: number) => toAccountTweet(account, index, 'focused'));
  const feed = accounts.slice(0, 120).map((account, index) => toAccountTweet(account, index, 'feed'));

  return {
    generatedAt: snapshot?.observed_at || new Date().toISOString(),
    dataSource: 'local account snapshot seed',
    feed: sortByViews(feed),
    tabs: {
      developers: sortByViews(developers),
      ecosystem: sortByViews(ecosystem),
      focused: sortByViews(focused),
    },
    accounts,
    stats: {
      feedCount: feed.length,
      developersCount: developers.length,
      ecosystemCount: ecosystem.length,
      focusedCount: focused.length,
      allAccountsCount: accounts.length,
    },
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  return (await getFetchedData()) || (await getSeedData());
}
