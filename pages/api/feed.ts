import type { NextApiRequest, NextApiResponse } from 'next';
import { getDashboardData } from '@/lib/data';

export const dynamic = 'force-static';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const data = await getDashboardData();
  res.status(200).json({
    tab: 'feed',
    generatedAt: data.generatedAt,
    source: data.dataSource,
    tweets: data.feed,
    stats: {
      count: data.stats.feedCount,
    },
  });
}