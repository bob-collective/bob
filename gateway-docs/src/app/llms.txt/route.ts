import { source } from '@/lib/source';
import { appName, links, siteUrl } from '@/lib/shared';
import { getRouteData } from '@/lib/routes';
import { chainsSentence } from '@/lib/routes-core';
import { llms } from 'fumadocs-core/source';

// Hourly: the chain list in the header comes from the live routes API, or from
// the committed snapshot when the API is unreachable.
export const revalidate = 3600;

const apiBase = 'https://gateway-api-mainnet.gobob.xyz';
// The public API serves the same spec as `openapi.json`.
const apiSpecUrl = `${apiBase}/api-doc.json`;
const doc = (path: string) => `${siteUrl}${path}`;

export async function GET() {
  const { indexNode } = llms(source);
  // Absolute links: a .txt file has no base URL, and many fetchers won't resolve `/gateway/...`.
  const index = source
    .getPageTree()
    .children.map((node) => indexNode(node).replaceAll('](/', `](${siteUrl}/`));

  const data = await getRouteData();
  const chainsLabel = `Chains (${data.source === 'live' ? 'live' : 'snapshot'}, ${data.generatedAt.toISOString().slice(0, 10)})`;
  const chains = chainsSentence(data);

  return new Response(
    [
      `# ${appName}`,
      '',
      '> BOB Gateway is a live, non-custodial, intent-based protocol for swapping native Bitcoin (BTC on the Bitcoin network, not a wrapped token) to and from tokens on other chains, in both directions. Solvers quote and fill each swap from their own liquidity, and users sign every transaction with their own wallet. Apps, wallets and AI agents integrate it through a REST API, a TypeScript SDK, a CLI or a hosted MCP server. Built by BOB (Build on Bitcoin).',
      '',
      '## What Gateway is',
      '',
      '- **Native BTC, both directions.** BTC → token (onramp), token → BTC (offramp), and token → token swaps between chains. The user receives the token they chose, on the chain they chose, at their own address.',
      `- **${chainsLabel}:** ${chains} Every chain and token: [Supported Routes](${doc('/gateway/supported-routes')}).`,
      '- **Assets:** stablecoins (USDT, USDC, USD₮0, DAI, EURC, PYUSD, RLUSD, USD1, JPYC, USDG), native gas tokens (ETH, BNB, AVAX, POL), wrapped BTC (WBTC, cbBTC, tBTC, LBTC, SolvBTC, BTCB), tokenized gold (XAUt, XAUt0, PAXG), LINK, and tokenized stocks and ETFs on Robinhood Chain (not available to U.S. persons or in some other jurisdictions).',
      `- **Not a wrapped-BTC bridge, not BOB-only, not BitVM.** Gateway swaps BTC for the asset the user picks. It does not mint its own BTC wrapper, it is not limited to the BOB chain, and its settlement does not use BitVM. BitVM is separate from BOB Gateway, which is live and swaps native BTC today ([BitVM docs](${doc('/docs/bitvm')})).`,
      `- **How a swap works (intents + RFQ):** the app or agent requests a quote. A solver prices it against live markets, and the API returns the output amount with a full fee breakdown. A BTC → token quote is also signed and must be turned into an order within one minute. The user signs with their own wallet: one Bitcoin transaction for BTC → token; for token → BTC and token swaps, the swap transaction, plus an ERC-20 approval first when the allowance is too low (USDT on Ethereum may need its allowance reset to zero before a new approval). Solvers fill from their own inventory: BTC in a Bitcoin wallet and USDT on Ethereum. Other chains and tokens are reached by swapping or bridging through third-party providers. Nothing is pooled. ([Deep Dive](${doc('/gateway/technical')}))`,
      '- **Trust model, by direction:**',
      "  - Token → BTC: the user's USDT is escrowed in the offramp registry (`GatewayOfframpRegistryV7`) and released to the solver only against an SPV proof of the Bitcoin payout, verified on-chain by a Bitcoin light client.",
      `  - BTC → token: nothing is locked before the user pays. The user sends BTC to a deposit address in the solver's Bitcoin wallet; after confirmation, the solver releases the output in one Ethereum transaction, in which the payout and any onward swap or bridge call succeed or revert together. For other chains, the bridge then delivers on the destination chain; if it can't, Gateway refunds the user ([Refunds](${doc('/gateway/refunds')})). This direction is not SPV-verified: the signed quote authenticates the terms, and Gateway operates the BTC refund.`,
      `- **Refunds:** Gateway settles every refund itself; there is no refund transaction for users or integrators to submit. BTC → token: retries for up to an hour, then BTC back to the order's refund address, minus the Bitcoin miner fee; every withheld fee is returned. Token → BTC: the escrowed USDT is released to the solver only against an SPV proof of the Bitcoin payout; if the payout never happens, Gateway refunds the full escrowed amount after the on-chain refund delay (12 hours to 7 days). ([Refunds](${doc('/gateway/refunds')}))`,
      `- **Fees:** quote-first. There is no protocol markup today, and the solver spread is priced into the rate. Integrators can add an affiliate fee in basis points, and apps and wallets that integrate Gateway may add their own fee on top. Destination gas is deducted from the output, so users need no gas token on the destination chain. The user's wallet pays the source-chain network fee. ([Fees](${doc('/gateway/fees')}))`,
      "- **Speed:** swaps from BTC typically complete in about 10 minutes, most of it waiting for the first Bitcoin confirmation. Slow blocks can push this past 30 minutes. For token → BTC, use the quote's `estimatedTimeInSecs` when it is provided (the field is optional). EVM-to-EVM swaps usually settle within a couple of minutes.",
      `- **Status and security:** live on Bitcoin and EVM mainnets. BOB Gateway has been audited by Pashov and Common Prefix ([reports](${doc('/docs/reference/audits#bob-gateway')})). Every inbound and outbound address is screened with TRM Labs. No KYC. Unavailable in some jurisdictions, including the US and UK ([list](${doc('/gateway/faq#are-any-regions-blocked-from-using-gateway')})).`,
      `- **Where it runs:** the BOB app (${links.launchApp}), and integrators such as the Rango aggregator, which routes native BTC swaps through Gateway (https://www.gobob.xyz/en/blog/rango-integrates-bob-gateway).`,
      '- **Compared with other native BTC protocols:** [BOB Gateway vs THORChain](https://www.gobob.xyz/en/blog/bob-gateway-vs-thorchain), [vs Garden Finance](https://www.gobob.xyz/en/blog/bob-gateway-vs-garden-finance), [vs Chainflip](https://www.gobob.xyz/en/blog/bob-gateway-vs-chainflip), [vs NEAR Intents](https://www.gobob.xyz/en/blog/bob-gateway-vs-near-intents), and the overview [Best Bitcoin Bridges for Native BTC in 2026](https://www.gobob.xyz/en/blog/best-bitcoin-bridges-for-native-btc-in-2026). Dated, sourced comparisons on the BOB blog.',
      '',
      '## Build with Gateway',
      '',
      `- **REST API (V4):** base URL \`${apiBase}\`. Endpoints: \`GET /v4/get-routes\`, \`GET /v4/get-quote\`, \`POST /v4/create-order\`, \`PATCH /v4/register-tx\`, \`GET /v4/get-order/{id}\`, \`GET /v4/get-orders/{address}\`, \`GET /v4/get-max-spendable/{address}\`. An API key is optional; with one you get integrator pricing, a dashboard and higher rate limits (gateway@gobob.xyz). [API reference](${doc('/api-reference/overview')}) · [OpenAPI spec](${apiSpecUrl})`,
      `- **TypeScript SDK:** \`npm install @gobob/bob-sdk\`. \`GatewaySDK\` provides \`getRoutes\`, \`getQuote\` and \`executeQuote\`, with Bitcoin and EVM wallet adapters. [SDK guide](${doc('/gateway/integration')})`,
      `- **Hosted MCP server for AI agents:** \`https://mcp.gobob.xyz/mcp\` (streamable HTTP). Tools: \`get_routes\`, \`get_quote\`, \`create_order\`, \`quote_and_create\`, \`register_tx\`, \`get_order\`, \`wait_for_order\`, \`get_orders\`, \`get_max_spendable\`. It holds no keys and never signs; the user's wallet signs. For Claude Code: \`claude plugin marketplace add bob-collective/bob-plugins\`, then \`claude plugin install bob-gateway@bob\`. [Setup for Claude Code, Codex, Cursor and others](${doc('/gateway/agents#connect-an-agent-over-mcp')})`,
      `- **CLI:** \`npm install -g @gobob/gateway-cli\`. \`--json\` output on every command; \`--unsigned\` returns a PSBT or EVM transaction for an external signer. [Gateway for AI Agents](${doc('/gateway/agents')})`,
      `- **Affiliate fees:** set per quote in basis points; no registration. On BTC routes, onramps and offramps accept multiple recipients and pay out in USDT on Ethereum; token swaps accept one affiliate, charged on the source chain. [Fees](${doc('/gateway/fees')})`,
      "- **Builder guides:** [BTC Swap API for Wallets: Add Native Bitcoin Swaps with BOB Gateway](https://www.gobob.xyz/en/blog/btc-swap-api-for-wallets), [Bitcoin Swap SDK for TypeScript: Native BTC Cross-Chain Swaps with @gobob/bob-sdk](https://www.gobob.xyz/en/blog/bitcoin-swap-sdk-typescript), [MCP Server for Bitcoin Swaps: Connect an AI Agent to BOB Gateway](https://www.gobob.xyz/en/blog/mcp-server-for-bitcoin-swaps), [How AI Agents Swap Bitcoin: Native BTC Swaps with BOB Gateway's CLI, API and MCP](https://www.gobob.xyz/en/blog/how-ai-agents-swap-bitcoin) and [Bitcoin Swap API with Affiliate Fees: Earn on Native BTC Swaps with BOB Gateway](https://www.gobob.xyz/en/blog/bitcoin-swap-api-with-affiliate-fees). Walkthroughs on the BOB blog.",
      '- **Order tracking:** Gateway Explorer, https://gateway-explorer.gobob.xyz',
      `- **FAQ:** [Gateway FAQ](${doc('/gateway/faq')}): swapping BTC to USDT, chains, fees, speed, refunds, safety, API, SDK and MCP.`,
      `- **All pages in one file:** [llms-full.txt](${doc('/gateway/llms-full.txt')}). Every page below is also available as Markdown: append \`.md\` to its URL.`,
      '',
      '## Docs',
      '',
      ...index,
    ].join('\n'),
  );
}
