import snapshot from '@/data/routes-snapshot.json';
import { getRouteData } from '@/lib/routes';
import { LiveRoutes } from './live-routes';
import { RoutesTables } from './routes-tables';

/**
 * Renders the route list on the server (revalidated hourly), so the HTML that
 * crawlers and LLMs fetch contains every chain and token: live from the API, or
 * the committed snapshot when the server can't reach it. In the snapshot case
 * the browser then fetches the live list and replaces the tables.
 */
export async function SupportedRoutes() {
  const data = await getRouteData();
  const tables = <RoutesTables data={data} />;
  if (data.source === 'live') return tables;
  return <LiveRoutes fallbackTokens={snapshot.tokens}>{tables}</LiveRoutes>;
}
