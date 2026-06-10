export type Author = {
  id?: string;
  username: string;
  name: string;
  profile_image_url?: string;
  followers_count?: number | null;
  following_count?: number | null;
  verified?: boolean | null;
  description?: string;
  location?: string;
  url?: string;
};

export type RetweetSource = {
  retweetId: string;
  retweetUrl: string;
  retweetedAt: string;
  retweetViewCount: number;
  retweetLikeCount?: number;
  retweetRetweetCount?: number;
  tab?: string | null;
  author: Author;
};

export type TweetItem = {
  id: string;
  tab?: string | null;
  source?: string;
  text: string;
  url: string;
  createdAt: string;
  activityAt?: string;
  lang?: string;
  category?: string | null;
  relevance_score?: number | null;
  viewCount: number;
  likeCount: number;
  retweetCount: number;
  replyCount: number;
  quoteCount: number;
  isReply?: boolean;
  isQuote?: boolean;
  quotedText?: string | null;
  quotedAuthor?: string | null;
  retweetSources?: RetweetSource[];
  trackedRetweetCount?: number;
  trackedRetweetViewCount?: number;
  author: Author;
  seedKind?: 'account' | 'tweet';
};

export type AccountItem = Author & {
  user_id?: string;
  follower_category?: string;
  x_url?: string;
};

export type DashboardData = {
  generatedAt: string;
  dataSource: string;
  feed: TweetItem[];
  tabs: {
    developers: TweetItem[];
    ecosystem: TweetItem[];
    focused: TweetItem[];
  };
  accounts: AccountItem[];
  stats: {
    feedCount: number;
    developersCount: number;
    ecosystemCount: number;
    focusedCount: number;
    allAccountsCount: number;
  };
};
