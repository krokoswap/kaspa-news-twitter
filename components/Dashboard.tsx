'use client';

import {
  ArrowUp,
  BarChart3,
  ExternalLink,
  Info,
  Repeat2,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AccountItem, DashboardData, TweetItem } from '@/lib/types';

type TabKey = 'feed' | 'developers' | 'ecosystem' | 'focused' | 'accounts';
type SortKey = 'views' | 'recent' | 'likes';

const tabs: Array<{ key: TabKey; label: string; shortLabel?: string }> = [
  { key: 'feed', label: 'Feed' },
  { key: 'developers', label: 'Devs' },
  { key: 'ecosystem', label: 'Ecosystem', shortLabel: 'Eco' },
  { key: 'focused', label: 'Focused' },
  { key: 'accounts', label: 'Accounts' },
];

function formatCount(value?: number | null) {
  const n = Number(value || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function parseDate(value: string) {
  const date = Date.parse(value);
  return Number.isFinite(date) ? date : 0;
}

function timeAgo(value: string) {
  const time = parseDate(value);
  if (!time) return 'snapshot';
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  const days = Math.floor(seconds / 86400);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

function sortTweets(tweets: TweetItem[], sort: SortKey) {
  return [...tweets].sort((a, b) => {
    if (sort === 'recent') return parseDate(b.activityAt || b.createdAt) - parseDate(a.activityAt || a.createdAt);
    if (sort === 'likes') return b.likeCount - a.likeCount;
    return b.viewCount - a.viewCount;
  });
}

function mixTweets(tweets: TweetItem[]) {
  const authorCounts = new Map<string, number>();
  const result: TweetItem[] = [];

  for (const tweet of tweets) {
    const username = tweet.author.username.toLowerCase();
    const count = authorCounts.get(username) || 0;
    if (count >= 2 && result.length < 80) continue;
    result.push(tweet);
    authorCounts.set(username, count + 1);
  }

  return result;
}

function isLongTweet(tweet: TweetItem) {
  return tweet.text.length > 420 || tweet.text.split('\n').length > 8;
}

function isLongQuote(text?: string | null) {
  const value = text || '';
  return value.length > 220 || value.split('\n').length > 4;
}

function retweetSummary(tweet: TweetItem) {
  const sources = tweet.retweetSources || [];
  if (sources.length === 0) return null;
  const names = sources.slice(0, 2).map((source) => `@${source.author.username}`).join(', ');
  const extra = sources.length > 2 ? ` +${sources.length - 2}` : '';
  return `${names}${extra}`;
}

function getTweetsForTab(data: DashboardData, activeTab: TabKey) {
  if (activeTab === 'developers') return data.tabs.developers;
  if (activeTab === 'ecosystem') return data.tabs.ecosystem;
  if (activeTab === 'focused') return data.tabs.focused;
  return data.feed;
}

function tabTitle(activeTab: TabKey) {
  if (activeTab === 'developers') return 'Developer accounts';
  if (activeTab === 'ecosystem') return 'Ecosystem builders';
  if (activeTab === 'focused') return 'Focused media';
  if (activeTab === 'accounts') return 'Account directory';
  return 'Keyword feed';
}

function dataSourceLabel(dataSource: string) {
  if (dataSource.includes('twitterapi')) return 'TwitterAPI fetch';
  return 'Local seed';
}

function getResponsiveColumnCount() {
  if (typeof window === 'undefined') return 1;
  if (window.matchMedia('(min-width: 1536px)').matches) return 4;
  if (window.matchMedia('(min-width: 1024px)').matches) return 3;
  if (window.matchMedia('(min-width: 640px)').matches) return 2;
  return 1;
}

function useResponsiveColumnCount() {
  const [columnCount, setColumnCount] = useState(1);

  useEffect(() => {
    function updateColumnCount() {
      setColumnCount(getResponsiveColumnCount());
    }

    updateColumnCount();
    window.addEventListener('resize', updateColumnCount);
    return () => window.removeEventListener('resize', updateColumnCount);
  }, []);

  return columnCount;
}

function StatPill({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-white/10 bg-white/[0.03] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase text-[#6B7280]">{label}</div>
      <div className="text-sm font-bold text-white">{value}</div>
    </div>
  );
}

function Avatar({ author }: { author: TweetItem['author'] }) {
  const initials = (author.name || author.username || 'KA').slice(0, 2).toUpperCase();

  return (
    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[#49E9B9]/35 bg-[#1A1B23]">
      {author.profile_image_url ? (
        <img
          src={author.profile_image_url}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#49E9B9] text-xs font-bold text-black">
          {initials}
        </div>
      )}
    </div>
  );
}

function TweetCard({
  tweet,
  expanded,
  quoteExpanded,
  onOpen,
  onToggleExpanded,
  onToggleQuoteExpanded,
}: {
  tweet: TweetItem;
  expanded: boolean;
  quoteExpanded: boolean;
  onOpen: (tweet: TweetItem) => void;
  onToggleExpanded: (tweetId: string) => void;
  onToggleQuoteExpanded: (tweetId: string) => void;
}) {
  const metricLabel = tweet.seedKind === 'account' ? 'followers' : 'views';
  const longTweet = isLongTweet(tweet);
  const longQuote = isLongQuote(tweet.quotedText);
  const summary = retweetSummary(tweet);

  return (
    <article
      className="group flex min-h-[246px] flex-col overflow-hidden rounded-lg border border-[#1E1F26] bg-[#13141A]/90 p-3 shadow-sm transition hover:border-[#49E9B9] hover:shadow-kaspa"
    >
      <div className="flex h-full flex-col text-left">
        <div className="mb-3 flex items-start gap-2">
          <Avatar author={tweet.author} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1">
              <p className="truncate text-sm font-semibold text-[#D1D5DB]">{tweet.author.name}</p>
              {tweet.author.verified ? (
                <span className="rounded-sm bg-[#1D9BF0]/20 px-1 text-[10px] font-bold text-[#66BDF7]">V</span>
              ) : null}
            </div>
            <p className="truncate text-xs text-[#6B7280]">@{tweet.author.username}</p>
          </div>
          <button
            type="button"
            onClick={() => onOpen(tweet)}
            className="mt-0.5 rounded-md p-1 text-white/35 transition hover:bg-white/10 hover:text-[#49E9B9]"
            aria-label="Open details"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        </div>

        {tweet.category ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            <span className="rounded border border-[#49E9B9]/30 bg-[#49E9B9]/10 px-1.5 py-0.5 text-[11px] font-medium text-[#49E9B9]">
              {tweet.category}
            </span>
            <span className="rounded border border-sky-400/25 bg-sky-400/10 px-1.5 py-0.5 text-[11px] font-medium text-sky-200">
              {tweet.source || 'x'}
            </span>
          </div>
        ) : null}

        {summary ? (
          <button
            type="button"
            onClick={() => onOpen(tweet)}
            className="mb-2 inline-flex w-fit max-w-full items-center gap-1 rounded border border-[#49E9B9]/25 bg-[#49E9B9]/10 px-2 py-1 text-left text-[11px] font-medium text-[#49E9B9]"
          >
            <Repeat2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Retweeted by {summary}</span>
            <span className="shrink-0 text-white/55">{tweet.trackedRetweetCount} RTs · {formatCount(tweet.trackedRetweetViewCount)} max views</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => onOpen(tweet)}
          className="flex-1 text-left"
        >
          <p className={`${expanded ? '' : 'tweet-text-clamp'} whitespace-pre-wrap text-[15px] leading-6 text-[#D1D5DB]`}>
            {tweet.text}
          </p>
        </button>

        {longTweet ? (
          <button
            type="button"
            onClick={() => onToggleExpanded(tweet.id)}
            className="mt-2 w-fit rounded-md px-0 py-1 text-xs font-semibold text-[#49E9B9] transition hover:text-white"
          >
            {expanded ? 'Collapse' : 'Show all'}
          </button>
        ) : null}

        {tweet.quotedText ? (
          <div className="mt-3 rounded-md border border-white/10 bg-black/20 p-2 text-xs leading-5 text-[#9CA3AF]">
            <p className={`${quoteExpanded ? '' : 'tweet-quote-clamp'} whitespace-pre-wrap`}>
              <span className="text-[#49E9B9]">@{tweet.quotedAuthor || 'quoted'}</span> {tweet.quotedText}
            </p>
            {longQuote ? (
              <button
                type="button"
                onClick={() => onToggleQuoteExpanded(tweet.id)}
                className="mt-1.5 w-fit rounded-md px-0 py-1 text-[11px] font-semibold text-[#49E9B9] transition hover:text-white"
                aria-expanded={quoteExpanded}
              >
                {quoteExpanded ? 'Collapse quote' : 'Show quote'}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 border-t border-[#1E1F26] pt-2 text-xs text-[#6B7280]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <span>{formatCount(tweet.likeCount)} likes</span>
              <span>{formatCount(tweet.retweetCount)} rt</span>
              <span>{formatCount(tweet.replyCount)} replies</span>
            </div>
            <div className="shrink-0 text-right">
              <span className="font-bold text-[#49E9B9]">{formatCount(tweet.viewCount)}</span>
              <span className="ml-1">{metricLabel}</span>
            </div>
          </div>
          <div className="mt-1 text-right text-[11px]">{timeAgo(tweet.activityAt || tweet.createdAt)}</div>
        </div>
      </div>
    </article>
  );
}

function AccountCard({ account }: { account: AccountItem }) {
  return (
    <a
      href={account.x_url || `https://x.com/${account.username}`}
      target="_blank"
      rel="noreferrer"
      className="group flex min-h-[184px] flex-col rounded-lg border border-[#1E1F26] bg-[#13141A]/90 p-3 transition hover:border-[#49E9B9] hover:shadow-kaspa"
    >
      <div className="mb-3 flex items-start gap-2">
        <Avatar
          author={{
            username: account.username,
            name: account.name,
            profile_image_url: account.profile_image_url,
            verified: account.verified,
          }}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{account.name || account.username}</p>
          <p className="truncate text-xs text-[#6B7280]">@{account.username}</p>
        </div>
        <ExternalLink className="h-4 w-4 text-white/35 group-hover:text-[#49E9B9]" />
      </div>
      <p className="account-text-clamp flex-1 text-sm leading-5 text-[#D1D5DB]">{account.description || 'Tracked Kaspa account.'}</p>
      <div className="mt-3 flex items-center justify-between border-t border-[#1E1F26] pt-2 text-xs">
        <span className="text-[#6B7280]">{account.follower_category || 'account'}</span>
        <span className="font-bold text-[#49E9B9]">{formatCount(account.followers_count)} followers</span>
      </div>
    </a>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-label="Close" />
      <div className="relative max-h-[88vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#1E1F26] bg-[#13141A] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#13141A] px-4 py-4">
          <h2 className="text-lg font-bold text-[#49E9B9]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 md:p-6">{children}</div>
      </div>
    </div>
  );
}

function DetailModal({ tweet, onClose }: { tweet: TweetItem; onClose: () => void }) {
  return (
    <Modal title="Post" onClose={onClose}>
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <Avatar author={tweet.author} />
          <div>
            <div className="font-semibold text-white">{tweet.author.name}</div>
            <a className="text-sm text-[#49E9B9] hover:underline" href={`https://x.com/${tweet.author.username}`} target="_blank" rel="noreferrer">
              @{tweet.author.username}
            </a>
          </div>
        </div>
        <p className="whitespace-pre-wrap text-base leading-7 text-[#D1D5DB]">{tweet.text}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatPill label="Views" value={formatCount(tweet.viewCount)} />
          <StatPill label="Likes" value={formatCount(tweet.likeCount)} />
          <StatPill label="Retweets" value={formatCount(tweet.retweetCount)} />
          <StatPill label="Replies" value={formatCount(tweet.replyCount)} />
        </div>

        {tweet.retweetSources?.length ? (
          <section className="rounded-lg border border-[#49E9B9]/20 bg-[#49E9B9]/5 p-3">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#49E9B9]">
                <Repeat2 className="h-4 w-4" />
                Tracked retweets
              </div>
              <div className="text-xs text-white/55">
                {tweet.trackedRetweetCount} tracked RTs · {formatCount(tweet.trackedRetweetViewCount)} max views
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {tweet.retweetSources.map((source) => (
                <a
                  key={source.retweetId || `${source.author.username}-${source.retweetedAt}`}
                  href={source.retweetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-md border border-white/10 bg-black/20 px-3 py-2 text-xs transition hover:border-[#49E9B9]/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-white">@{source.author.username}</span>
                    <span className="text-white/45">{timeAgo(source.retweetedAt)}</span>
                  </span>
                  <span className="shrink-0 text-right font-bold text-[#49E9B9]">
                    {formatCount(source.retweetViewCount)} views
                  </span>
                </a>
              ))}
            </div>
          </section>
        ) : null}

        <a
          href={tweet.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-md bg-[#49E9B9] px-4 py-2 text-sm font-bold text-black transition hover:bg-[#3ECFB0]"
        >
          Open on X
          <ExternalLink className="h-4 w-4" />
        </a>
      </div>
    </Modal>
  );
}

function AboutModal({ data, onClose }: { data: DashboardData; onClose: () => void }) {
  return (
    <Modal title="About Kaspa News Reproduction" onClose={onClose}>
      <div className="space-y-6 text-sm leading-6 text-white/75">
        <section>
          <p className="text-base text-white/85">
            This is a Twitter-only reproduction of the visible Kaspa News dashboard pattern. It uses a Next.js server component for the initial payload and a hydrated React client for tabs, sorting, details, and account browsing.
          </p>
        </section>
        <section className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
            <h3 className="mb-2 font-semibold text-[#49E9B9]">Main Feed</h3>
            <p>Configured for TwitterAPI advanced search using `kaspa OR "$KAS" OR vprogs`, then sorted by view count. Until a fetch is run, it uses the local account snapshot as seed content.</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
            <h3 className="mb-2 font-semibold text-[#49E9B9]">Specialized Tabs</h3>
            <p>Devs, Ecosystem, and Focused tabs are generated from inferred public account lists. A manual fetch can replace seed cards with live user timeline posts.</p>
          </div>
        </section>
        <section>
          <h3 className="mb-2 font-semibold text-white">Current Data</h3>
          <div className="grid gap-2 sm:grid-cols-5">
            <StatPill label="Feed" value={data.stats.feedCount} />
            <StatPill label="Devs" value={data.stats.developersCount} />
            <StatPill label="Eco" value={data.stats.ecosystemCount} />
            <StatPill label="Focused" value={data.stats.focusedCount} />
            <StatPill label="Accounts" value={data.stats.allAccountsCount} />
          </div>
        </section>
        <section className="border-t border-white/10 pt-4 text-xs text-white/55">
          <p>No user accounts are required. Local storage may be used for interface state in future versions. The local `.env` stores the TwitterAPI key and is ignored by git.</p>
        </section>
      </div>
    </Modal>
  );
}

function StatsPanel({ data }: { data: DashboardData }) {
  return (
    <div className="mb-4 grid gap-2 sm:grid-cols-5">
      <StatPill label="Feed" value={data.stats.feedCount} />
      <StatPill label="Devs" value={data.stats.developersCount} />
      <StatPill label="Eco" value={data.stats.ecosystemCount} />
      <StatPill label="Focused" value={data.stats.focusedCount} />
      <StatPill label="Accounts" value={formatCount(data.stats.allAccountsCount)} />
    </div>
  );
}

export function Dashboard({ initialData }: { initialData: DashboardData }) {
  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  const [sort, setSort] = useState<SortKey>('views');
  const [mixMode, setMixMode] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [selectedTweet, setSelectedTweet] = useState<TweetItem | null>(null);
  const [accountQuery, setAccountQuery] = useState('');
  const [expandedTweets, setExpandedTweets] = useState<Set<string>>(() => new Set());
  const [expandedQuotes, setExpandedQuotes] = useState<Set<string>>(() => new Set());
  const columnCount = useResponsiveColumnCount();
  const hasExpandedCards = expandedTweets.size > 0 || expandedQuotes.size > 0;

  const tweets = useMemo(() => {
    const base = sortTweets(getTweetsForTab(initialData, activeTab), sort);
    return mixMode ? mixTweets(base) : base;
  }, [activeTab, initialData, mixMode, sort]);

  const tweetColumns = useMemo(() => {
    const columns = Array.from({ length: columnCount }, () => [] as TweetItem[]);
    tweets.forEach((tweet, index) => {
      columns[index % columnCount].push(tweet);
    });
    return columns;
  }, [columnCount, tweets]);

  const accounts = useMemo(() => {
    const query = accountQuery.trim().toLowerCase();
    if (!query) return initialData.accounts;
    return initialData.accounts.filter((account) => {
      return (
        account.username.toLowerCase().includes(query) ||
        account.name.toLowerCase().includes(query) ||
        (account.description || '').toLowerCase().includes(query)
      );
    });
  }, [accountQuery, initialData.accounts]);

  function toggleExpandedTweet(tweetId: string) {
    setExpandedTweets((current) => {
      const next = new Set(current);
      if (next.has(tweetId)) {
        next.delete(tweetId);
      } else {
        next.add(tweetId);
      }
      return next;
    });
  }

  function toggleExpandedQuote(tweetId: string) {
    setExpandedQuotes((current) => {
      const next = new Set(current);
      if (next.has(tweetId)) {
        next.delete(tweetId);
      } else {
        next.add(tweetId);
      }
      return next;
    });
  }

  return (
    <div className="min-h-screen bg-[#0A0B0F] text-[#D1D5DB]">
      <div className="fixed left-0 top-0 z-50 h-1 w-full bg-[#1A1B23]">
        <div className="h-full w-2/3 bg-[#49E9B9]" />
      </div>

      <main className="mx-auto max-w-[1920px] px-2 py-4 sm:px-4 sm:py-6">
        <header className="relative mb-3 sm:mb-7">
          <div className="hidden lg:absolute lg:left-2 lg:top-1/2 lg:flex lg:-translate-y-1/2 lg:items-center lg:text-xl lg:font-bold">
            <span className="text-[#49E9B9]">KASPA</span>
            <span className="text-white">.NEWS</span>
          </div>
          <button
            type="button"
            onClick={() => setShowAbout(true)}
            className="hidden rounded-full bg-[#49E9B9] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-black transition hover:bg-[#3ECFB0] md:absolute md:right-2 md:top-1/2 md:flex md:-translate-y-1/2"
          >
            Ask
          </button>

          <nav className="flex gap-0 overflow-x-auto border-b border-[#1E1F26] lg:justify-center">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-tab={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex shrink-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold transition sm:flex-row sm:px-4 sm:py-2.5 lg:px-5 lg:text-base ${
                    active
                      ? 'border-[#49E9B9] text-[#49E9B9]'
                      : 'border-transparent text-[#6B7280] hover:text-[#D1D5DB]'
                  }`}
                >
                  {tab.key === 'accounts' ? <Users className="h-4 w-4 sm:h-5 sm:w-5" /> : <span className="text-base">X</span>}
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel || tab.label}</span>
                </button>
              );
            })}
          </nav>
        </header>

        <section className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase text-[#49E9B9]">{tabTitle(activeTab)}</div>
            <div className="text-[11px] text-[#6B7280]">
              {dataSourceLabel(initialData.dataSource)} · generated {timeAgo(initialData.generatedAt)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab !== 'accounts' ? (
              <>
                <button
                  type="button"
                  onClick={() => setSort(sort === 'views' ? 'recent' : sort === 'recent' ? 'likes' : 'views')}
                  className="inline-flex items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:border-[#49E9B9]/60 hover:text-white"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {sort}
                </button>
                <button
                  type="button"
                  onClick={() => setMixMode(!mixMode)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    mixMode
                      ? 'border-[#49E9B9] bg-[#49E9B9]/10 text-[#49E9B9]'
                      : 'border-white/20 text-white/70 hover:border-[#49E9B9]/60 hover:text-white'
                  }`}
                >
                  Mix
                </button>
              </>
            ) : (
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <input
                  value={accountQuery}
                  onChange={(event) => setAccountQuery(event.target.value)}
                  placeholder="Search accounts"
                  className="h-9 w-56 rounded-full border border-white/10 bg-white/[0.04] pl-9 pr-3 text-sm text-white outline-none transition placeholder:text-[#6B7280] focus:border-[#49E9B9]/70"
                />
              </label>
            )}

            <button
              type="button"
              onClick={() => setShowStats(!showStats)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                showStats
                  ? 'border-[#49E9B9] bg-[#49E9B9]/10 text-[#49E9B9]'
                  : 'border-white/20 text-white/70 hover:border-[#49E9B9]/60 hover:text-white'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Stats
            </button>
            <button
              type="button"
              onClick={() => setShowAbout(true)}
              className="inline-flex items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:border-[#49E9B9]/60 hover:text-white"
            >
              <Info className="h-3.5 w-3.5" />
              About
            </button>
          </div>
        </section>

        {showStats ? <StatsPanel data={initialData} /> : null}

        {activeTab === 'accounts' ? (
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {accounts.slice(0, 180).map((account) => (
              <AccountCard key={account.username} account={account} />
            ))}
          </section>
        ) : hasExpandedCards ? (
          <section className="tweet-masonry">
            {tweetColumns.map((column, columnIndex) => (
              <div key={columnIndex} className="tweet-masonry-column">
                {column.map((tweet) => (
                  <TweetCard
                    key={tweet.id}
                    tweet={tweet}
                    expanded={expandedTweets.has(tweet.id)}
                    quoteExpanded={expandedQuotes.has(tweet.id)}
                    onOpen={setSelectedTweet}
                    onToggleExpanded={toggleExpandedTweet}
                    onToggleQuoteExpanded={toggleExpandedQuote}
                  />
                ))}
              </div>
            ))}
          </section>
        ) : (
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {tweets.map((tweet) => (
              <TweetCard
                key={tweet.id}
                tweet={tweet}
                expanded={false}
                quoteExpanded={false}
                onOpen={setSelectedTweet}
                onToggleExpanded={toggleExpandedTweet}
                onToggleQuoteExpanded={toggleExpandedQuote}
              />
            ))}
          </section>
        )}
      </main>

      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        className="fixed bottom-5 right-5 z-40 rounded-full border border-[#49E9B9]/40 bg-[#0D0E12]/90 p-3 text-[#49E9B9] shadow-kaspa backdrop-blur transition hover:bg-[#49E9B9] hover:text-black"
        aria-label="Scroll to top"
      >
        <ArrowUp className="h-5 w-5" />
      </button>

      {selectedTweet ? <DetailModal tweet={selectedTweet} onClose={() => setSelectedTweet(null)} /> : null}
      {showAbout ? <AboutModal data={initialData} onClose={() => setShowAbout(false)} /> : null}
    </div>
  );
}
