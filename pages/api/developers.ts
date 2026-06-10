import type { NextApiRequest, NextApiResponse } from 'next';
import { getDashboardData } from '@/lib/data';

export const dynamic = 'force-static';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const data = await getDashboardData();
  res.status(200).json({
    tab: 'developers',
    generatedAt: data.generatedAt,
    source: data.dataSource,
    tweets: data.tabs.developers,
    stats: {
      count: data.stats.developersCount,
    },
  });
}