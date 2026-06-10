import { getDashboardData } from '@/lib/data';

export const dynamic = 'force-static';

export async function GET() {
  const data = await getDashboardData();
  return Response.json({
    tab: 'feed',
    generatedAt: data.generatedAt,
    source: data.dataSource,
    tweets: data.feed,
    stats: {
      count: data.stats.feedCount,
    },
  });
}