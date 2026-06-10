import { getDashboardData } from '@/lib/data';

export const dynamic = 'force-static';

export async function GET() {
  const data = await getDashboardData();
  return Response.json({
    tab: 'ecosystem',
    generatedAt: data.generatedAt,
    source: data.dataSource,
    tweets: data.tabs.ecosystem,
    stats: {
      count: data.stats.ecosystemCount,
    },
  });
}