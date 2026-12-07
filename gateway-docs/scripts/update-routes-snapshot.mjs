// Refreshes src/data/routes-snapshot.json from the live Gateway API.
//
// The docs render routes from the live API when the server can reach it, and from
// this committed snapshot when it can't (the API blocks some hosting providers'
// servers). Run it from a machine that can reach the API, then commit the file:
//
//   pnpm routes:snapshot
//
// It refuses to write a snapshot that doesn't look like a real route list.
import { writeFile } from 'node:fs/promises';

const ROUTES_API = 'https://gateway-api-mainnet.gobob.xyz/v4/get-routes';
const TOKENLIST_URL = 'https://raw.githubusercontent.com/bob-collective/tokenlist/main/tokenlist.json';
const OUT = new URL('../src/data/routes-snapshot.json', import.meta.url);
const MIN_ROUTES = 100;
const MIN_BTC_CHAINS = 5;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

const [routes, tokenList] = await Promise.all([getJson(ROUTES_API), getJson(TOKENLIST_URL)]);

const fields = ['srcChain', 'srcToken', 'dstChain', 'dstToken'];
if (!Array.isArray(routes) || !routes.every((r) => fields.every((f) => typeof r?.[f] === 'string'))) {
  throw new Error(`${ROUTES_API}: expected an array of { ${fields.join(', ')} }`);
}
const btcChains = new Set(
  routes.flatMap((r) => (r.srcChain === 'bitcoin' ? [r.dstChain] : r.dstChain === 'bitcoin' ? [r.srcChain] : [])),
);
if (routes.length < MIN_ROUTES || btcChains.size < MIN_BTC_CHAINS) {
  throw new Error(`Refusing to write: ${routes.length} routes, ${btcChains.size} chains with BTC routes`);
}

// Keep only the token-list entries the routes use, so the snapshot stays small.
const used = new Set(routes.flatMap((r) => [r.srcToken.toLowerCase(), r.dstToken.toLowerCase()]));
const tokens = (tokenList?.tokens ?? [])
  .filter((t) => t.address && used.has(t.address.toLowerCase()))
  .map(({ chainId, address, symbol }) => ({ chainId, address, symbol }));

const rows = (items) => items.map((item) => `    ${JSON.stringify(item)}`).join(',\n');
const json = `{
  "generatedAt": ${JSON.stringify(new Date().toISOString())},
  "routes": [
${rows(routes.map((r) => Object.fromEntries(fields.map((f) => [f, r[f]]))))}
  ],
  "tokens": [
${rows(tokens)}
  ]
}
`;
JSON.parse(json);
await writeFile(OUT, json);
console.log(`Wrote ${routes.length} routes (${btcChains.size} chains with BTC routes) and ${tokens.length} tokens.`);
