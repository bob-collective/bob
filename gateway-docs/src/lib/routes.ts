// Server-side route data for the docs: the Supported Routes page, llms.txt,
// llms-full.txt and the per-page Markdown all read from here, so crawlers and
// LLMs get the route list in the HTML and Markdown, not only in the browser.
//
// The live API blocks some hosting providers' servers (including Vercel's), so
// when it can't be reached the docs render `src/data/routes-snapshot.json`,
// labeled with its date. Refresh it with `pnpm routes:snapshot` and commit it.
import snapshot from '@/data/routes-snapshot.json';

const ROUTES_API = 'https://gateway-api-mainnet.gobob.xyz/v4/get-routes';
const TOKENLIST_URL =
  'https://raw.githubusercontent.com/bob-collective/tokenlist/main/tokenlist.json';
const REVALIDATE_SECONDS = 3600;
const ROUTES_TIMEOUT_MS = 10_000;
// Token symbols are display-only, so a slow token list must not hold up the routes.
const TOKENLIST_TIMEOUT_MS = 3_000;
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const CHAIN_IDS: Record<string, number> = {
  arbitrum: 42161,
  avalanche: 43114,
  base: 8453,
  bera: 80094,
  bob: 60808,
  bsc: 56,
  ethereum: 1,
  hyperevm: 999,
  plasma: 9745,
  polygon: 137,
  robinhood: 4663,
  sei: 1329,
  soneium: 1868,
  sonic: 146,
  tron: 728126428,
  unichain: 130,
};

export const EXPLORERS: Record<string, string> = {
  arbitrum: 'https://arbiscan.io',
  avalanche: 'https://snowscan.xyz',
  base: 'https://basescan.org',
  bera: 'https://berascan.com',
  bob: 'https://explorer.gobob.xyz',
  bsc: 'https://bscscan.com',
  ethereum: 'https://etherscan.io',
  hyperevm: 'https://hyperevmscan.io',
  plasma: 'https://plasmascan.to',
  polygon: 'https://polygonscan.com',
  robinhood: 'https://robinhoodchain.blockscout.com',
  sei: 'https://seitrace.com',
  soneium: 'https://soneium.blockscout.com',
  sonic: 'https://sonicscan.org',
  tron: 'https://tronscan.org',
  unichain: 'https://uniscan.xyz',
};

const CHAIN_LABELS: Record<string, string> = {
  bitcoin: 'Bitcoin',
  bob: 'BOB',
  bsc: 'BNB Chain',
  hyperevm: 'HyperEVM',
  robinhood: 'Robinhood Chain',
};

// Native assets the token list does not carry under the zero address.
const NATIVE_FALLBACK: Record<string, string> = { polygon: 'POL', tron: 'TRX' };

export interface Route {
  srcChain: string;
  srcToken: string;
  dstChain: string;
  dstToken: string;
}

interface TokenListEntry {
  address?: string;
  chainId: number;
  symbol: string;
}

export interface BtcToken {
  address: string;
  symbol: string;
  /** BTC → token route exists. */
  fromBtc: boolean;
  /** Token → BTC route exists. */
  toBtc: boolean;
}

export interface ChainSummary {
  id: string;
  label: string;
  /** Tokens on this chain that can be swapped with native BTC. */
  btcTokens: BtcToken[];
}

export interface RouteData {
  routes: Route[];
  /** Token-to-token routes: neither side is Bitcoin. */
  tokenRoutes: Route[];
  /** Every chain except Bitcoin: chains with BTC routes first, then by label. */
  chains: ChainSummary[];
  btcRouteCount: number;
  /** `live`: fetched from the API; `snapshot`: the committed snapshot, taken at `generatedAt`. */
  source: 'live' | 'snapshot';
  generatedAt: Date;
  symbol: (chain: string, address: string) => string;
}

export const chainLabel = (id: string) =>
  CHAIN_LABELS[id] ?? (id ? id[0].toUpperCase() + id.slice(1) : id);

const byText = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export const directionLabel = ({ fromBtc, toBtc }: Pick<BtcToken, 'fromBtc' | 'toBtc'>) =>
  fromBtc && toBtc ? 'Both directions' : fromBtc ? 'BTC → token only' : 'Token → BTC only';

/** Direction summary for a chain: "Yes, both directions" unless some token is one-way. */
export const chainBtcLabel = (chain: ChainSummary) => {
  if (chain.btcTokens.length === 0) return 'No (token-to-token swaps only)';
  return chain.btcTokens.every((t) => t.fromBtc && t.toBtc)
    ? 'Yes, both directions'
    : 'Yes (see directions per token)';
};

/**
 * "BOB Gateway supports 13 chains. Native BTC swaps go to and from 10 of them: …;
 * BOB and Plasma support token-to-token swaps."
 */
export function chainsSentence({ chains }: RouteData): string {
  const btc = chains.filter((c) => c.btcTokens.length > 0).map((c) => c.label);
  const tokenOnly = chains.filter((c) => c.btcTokens.length === 0).map((c) => c.label);
  const total = chains.length + 1; // + Bitcoin
  return `BOB Gateway supports ${total} chains. Native BTC swaps go to and from ${btc.length} of them: ${btc.join(', ')}${
    tokenOnly.length > 0 ? `; ${list(tokenOnly)} support${tokenOnly.length === 1 ? 's' : ''} token-to-token swaps` : ''
  }.`;
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

const isRoute = (r: unknown): r is Route =>
  typeof r === 'object' &&
  r !== null &&
  ['srcChain', 'srcToken', 'dstChain', 'dstToken'].every((f) => typeof (r as Record<string, unknown>)[f] === 'string');

const warn = (what: string, error: unknown) =>
  console.warn(`Gateway ${what} unavailable: ${error instanceof Error ? error.message : String(error)}`);

function buildRouteData(
  routes: Route[],
  tokens: TokenListEntry[],
  source: RouteData['source'],
  generatedAt: Date,
): RouteData {
  const symbols = new Map<string, string>();
  for (const token of tokens) {
    if (token.address) symbols.set(`${token.chainId}:${token.address.toLowerCase()}`, token.symbol);
  }

  const symbol = (chain: string, address: string) => {
    if (chain === 'bitcoin') return 'BTC';
    const known = symbols.get(`${CHAIN_IDS[chain]}:${address.toLowerCase()}`);
    if (known) return known;
    if (address.toLowerCase() === ZERO_ADDRESS && NATIVE_FALLBACK[chain]) return NATIVE_FALLBACK[chain];
    return address;
  };

  const btcTokens = new Map<string, Map<string, BtcToken>>();
  const chainIds = new Set<string>();
  const tokenRoutes: Route[] = [];
  let btcRouteCount = 0;
  for (const route of routes) {
    chainIds.add(route.srcChain);
    chainIds.add(route.dstChain);
    const fromBtc = route.srcChain === 'bitcoin';
    const toBtc = route.dstChain === 'bitcoin';
    if (!fromBtc && !toBtc) {
      tokenRoutes.push(route);
      continue;
    }
    const [chain, address] = fromBtc ? [route.dstChain, route.dstToken] : [route.srcChain, route.srcToken];
    if (chain === 'bitcoin') continue;
    btcRouteCount++;
    const chainTokens = btcTokens.get(chain) ?? new Map<string, BtcToken>();
    const key = address.toLowerCase();
    const token = chainTokens.get(key) ?? { address, symbol: symbol(chain, address), fromBtc: false, toBtc: false };
    token.fromBtc ||= fromBtc;
    token.toBtc ||= toBtc;
    chainTokens.set(key, token);
    btcTokens.set(chain, chainTokens);
  }

  const chains = [...chainIds]
    .filter((id) => id !== 'bitcoin')
    .map((id) => ({
      id,
      label: chainLabel(id),
      btcTokens: [...(btcTokens.get(id)?.values() ?? [])].sort((a, b) => byText(a.symbol, b.symbol)),
    }))
    .sort(
      (a, b) =>
        Number(b.btcTokens.length > 0) - Number(a.btcTokens.length > 0) || byText(a.label, b.label),
    );

  return { routes, tokenRoutes, chains, btcRouteCount, source, generatedAt, symbol };
}

/**
 * The live route list, or the committed snapshot when the API can't be reached.
 * Token symbols come from the token list when it answers in time, else from the
 * snapshot's copy; a token with no known symbol shows its address.
 */
export async function getRouteData(): Promise<RouteData> {
  const [routes, tokenList] = await Promise.allSettled([
    fetchJson(ROUTES_API, ROUTES_TIMEOUT_MS),
    fetchJson(TOKENLIST_URL, TOKENLIST_TIMEOUT_MS),
  ]);

  let tokens: TokenListEntry[] = snapshot.tokens;
  if (
    tokenList.status === 'fulfilled' &&
    tokenList.value &&
    typeof tokenList.value === 'object' &&
    'tokens' in tokenList.value &&
    Array.isArray(tokenList.value.tokens)
  ) {
    tokens = tokenList.value.tokens;
  } else if (tokenList.status === 'rejected') {
    warn('token list', tokenList.reason);
  }

  if (routes.status === 'fulfilled' && Array.isArray(routes.value) && routes.value.every(isRoute)) {
    return buildRouteData(routes.value, tokens, 'live', new Date());
  }
  warn('routes API', routes.status === 'rejected' ? routes.reason : `${ROUTES_API}: unexpected response`);
  return buildRouteData(snapshot.routes, tokens, 'snapshot', new Date(snapshot.generatedAt));
}

/** "Live data from `GET …`, generated 2026-12-07" or "Snapshot of `GET …` from 2026-12-07". */
export function dataLabel({ source, generatedAt }: RouteData): string {
  const date = generatedAt.toISOString().slice(0, 10);
  return source === 'live'
    ? `Live data from \`GET ${ROUTES_API}\`, generated ${date}.`
    : `Snapshot of \`GET ${ROUTES_API}\` from ${date}; the docs server couldn't reach the API just now.`;
}

/** Token-to-token routes leaving `chain`, as display rows sorted for reading. */
export function tokenRouteRows(data: RouteData, chain: string) {
  const { tokenRoutes, symbol } = data;
  return tokenRoutes
    .filter((r) => r.srcChain === chain)
    .map((r) => ({
      src: symbol(r.srcChain, r.srcToken),
      srcAddress: r.srcToken,
      dstChain: r.dstChain,
      dst: chainLabel(r.dstChain),
      dstToken: symbol(r.dstChain, r.dstToken),
      dstAddress: r.dstToken,
    }))
    .sort((a, b) => byText(a.dst, b.dst) || byText(a.src, b.src) || byText(a.dstToken, b.dstToken));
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
