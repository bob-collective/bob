// Server-side route data for the docs: the Supported Routes page, llms.txt,
// llms-full.txt and the per-page Markdown all read from here, so crawlers and
// LLMs get the route list in the HTML and Markdown, not only in the browser.
//
// The live API blocks some hosting providers' servers (including Vercel's), so
// when it can't be reached the docs render `src/data/routes-snapshot.json`,
// labeled with its date. Refresh it with `pnpm routes:snapshot` and commit it.
import snapshot from '@/data/routes-snapshot.json';
import {
  ROUTES_API,
  TOKENLIST_URL,
  buildRouteData,
  chainBtcLabel,
  chainsSentence,
  directionLabel,
  isRouteList,
  tokenListEntries,
  tokenRouteRows,
  type RouteData,
} from './routes-core';

const REVALIDATE_SECONDS = 3600;
const ROUTES_TIMEOUT_MS = 10_000;
// Token symbols are display-only, so a slow token list must not hold up the routes.
const TOKENLIST_TIMEOUT_MS = 3_000;

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

const warn = (what: string, error: unknown) =>
  console.warn(`Gateway ${what} unavailable: ${error instanceof Error ? error.message : String(error)}`);

/**
 * The live route list, or the committed snapshot when the API can't be reached
 * or returns no routes. Token symbols come from the token list when it answers
 * in time, else from the snapshot's copy; a token with no known symbol shows its address.
 */
export async function getRouteData(): Promise<RouteData> {
  const [routes, tokenList] = await Promise.allSettled([
    fetchJson(ROUTES_API, ROUTES_TIMEOUT_MS),
    fetchJson(TOKENLIST_URL, TOKENLIST_TIMEOUT_MS),
  ]);

  const liveTokens = tokenList.status === 'fulfilled' ? tokenListEntries(tokenList.value) : null;
  if (!liveTokens) warn('token list', tokenList.status === 'rejected' ? tokenList.reason : 'unexpected response');
  const tokens = liveTokens ?? snapshot.tokens;

  if (routes.status === 'fulfilled' && isRouteList(routes.value)) {
    return buildRouteData(routes.value, tokens, 'live', new Date());
  }
  warn('routes API', routes.status === 'rejected' ? routes.reason : `${ROUTES_API}: empty or unexpected response`);
  return buildRouteData(snapshot.routes, tokens, 'snapshot', new Date(snapshot.generatedAt));
}

/** "Live data from `GET …`, generated 2026-12-07" or "Snapshot of `GET …` from 2026-12-07". */
export function dataLabel({ source, generatedAt }: RouteData): string {
  const date = generatedAt.toISOString().slice(0, 10);
  return source === 'live'
    ? `Live data from \`GET ${ROUTES_API}\`, generated ${date}.`
    : `Snapshot of \`GET ${ROUTES_API}\` from ${date}; the docs server couldn't reach the API just now.`;
}

/** The route list as Markdown, for llms-full.txt and the page's `.md` copy. */
export function routesMarkdown(data: RouteData): string {
  const { routes, tokenRoutes, chains, btcRouteCount } = data;
  const lines: string[] = [];

  lines.push(
    `_${dataLabel(data)} ${chainsSentence(data)} ${routes.length} routes in total (${btcRouteCount} involve native BTC). Call the endpoint, \`getRoutes()\` in the SDK or the MCP \`get_routes\` tool for the current list._`,
    '',
    '## Chains',
    '',
    '| Chain | API id | Native BTC swaps | Tokens you can swap with native BTC |',
    '|---|---|---|---|',
    '| Bitcoin | `bitcoin` | Source and destination | BTC |',
  );
  for (const chain of chains) {
    const tokens = chain.btcTokens.map((t) => t.symbol).join(', ') || '—';
    lines.push(`| ${chain.label} | \`${chain.id}\` | ${chainBtcLabel(chain)} | ${tokens} |`);
  }

  lines.push(
    '',
    '## Native BTC routes',
    '',
    'BTC → token is an onramp (buy the token with native BTC); token → BTC is an offramp (sell it for native BTC).',
    '',
    '| Chain | Token | Directions | Token address |',
    '|---|---|---|---|',
  );
  for (const chain of chains) {
    for (const token of chain.btcTokens) {
      lines.push(`| ${chain.label} | ${token.symbol} | ${directionLabel(token)} | \`${token.address}\` |`);
    }
  }

  lines.push(
    '',
    '## Token-to-token routes (no BTC)',
    '',
    `${tokenRoutes.length} routes swap or bridge tokens between chains, or within one chain, without touching Bitcoin.`,
  );
  for (const chain of chains) {
    const rows = tokenRouteRows(data, chain.id);
    if (rows.length === 0) continue;
    lines.push(
      '',
      `### From ${chain.label}`,
      '',
      '| Source token | Source address | Destination chain | Destination token | Destination address |',
      '|---|---|---|---|---|',
    );
    for (const row of rows) {
      lines.push(`| ${row.src} | \`${row.srcAddress}\` | ${row.dst} | ${row.dstToken} | \`${row.dstAddress}\` |`);
    }
  }

  return `${lines.join('\n')}\n`;
}
