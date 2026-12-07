// Route types and pure helpers shared by the server (src/lib/routes.ts) and the
// browser refresh (src/components/live-routes.tsx). No snapshot import here, so
// the browser bundle doesn't carry the route snapshot.

export const ROUTES_API = 'https://gateway-api-mainnet.gobob.xyz/v4/get-routes';
export const TOKENLIST_URL =
  'https://raw.githubusercontent.com/bob-collective/tokenlist/main/tokenlist.json';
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

export interface TokenListEntry {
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

const isRoute = (r: unknown): r is Route =>
  typeof r === 'object' &&
  r !== null &&
  ['srcChain', 'srcToken', 'dstChain', 'dstToken'].every((f) => typeof (r as Record<string, unknown>)[f] === 'string');

/** A usable `/v4/get-routes` response: a non-empty array of routes. `200 []` doesn't count. */
export const isRouteList = (value: unknown): value is Route[] =>
  Array.isArray(value) && value.length > 0 && value.every(isRoute);

/** The `tokens` array of a token list response, or `null` if the response isn't one. */
export function tokenListEntries(value: unknown): TokenListEntry[] | null {
  return value && typeof value === 'object' && 'tokens' in value && Array.isArray(value.tokens) ? value.tokens : null;
}

export function buildRouteData(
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

