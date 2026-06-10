import { Dashboard } from '@/components/Dashboard';
import { getDashboardData } from '@/lib/data';

export const dynamic = 'force-static';

export default async function Home() {
  const data = await getDashboardData();

  return (
    <main>
      <h1 className="sr-only">Kaspa News Twitter Feed Reproduction</h1>
      <Dashboard initialData={data} />
    </main>
  );
}
