import { createPublicClient, createWalletClient, http, erc20Abi, isAddress, isAddressEqual, isHex, encodeFunctionData, type WalletClient, type PublicClient, type Hex, type Chain } from 'viem';
import { estimateL1Fee } from 'viem/op-stack';
import { privateKeyToAccount } from 'viem/accounts';
import { supportedChainsMapping, getChainConfig } from '@gobob/bob-sdk';
import tokenlistJson from '@gobob/tokenlist/tokenlist.json';
import { BTC_DECIMALS } from '../config.js';

// ─── Tokenlist index ─────────────────────────────────────────────────────────

/**
 * Build an in-memory index of token metadata from the tokenlist.
 * Groups tokens by address (case-insensitive) and tracks whether metadata
 * is uniform across all chains or varies by chain.
 */
type TokenEntry = {
  address: string;
  symbol: string;
  decimals: number;
  chainId: number;
  extensions?: { coingeckoId?: string };
};

interface AddressEntry {
  canonical: TokenEntry;
  uniform: boolean;
  byChainId: Map<number, TokenEntry>;
}

const tokenIndex = new Map<string, AddressEntry>();
for (const t of tokenlistJson.tokens as TokenEntry[]) {
  const key = t.address.toLowerCase();
  const existing = tokenIndex.get(key);
  if (existing) {
    existing.byChainId.set(t.chainId, t);
    if (existing.uniform && (t.symbol !== existing.canonical.symbol || t.decimals !== existing.canonical.decimals || t.extensions?.coingeckoId !== existing.canonical.extensions?.coingeckoId)) {
      existing.uniform = false;
    }
  } else {
    tokenIndex.set(key, {
      canonical: t,
      uniform: true,
      byChainId: new Map([[t.chainId, t]]),
    });
  }
}

/** Map of chain names to their numeric chain IDs (e.g., "ethereum" → 1). */
export const CHAIN_IDS: Record<string, number> = Object.fromEntries(
  Object.entries(supportedChainsMapping).map(([name, chain]) => [name, (chain as Chain).id]),
);

function unknownTokenMetadata(address: string, chain: string, throwOnUnknown = true) {
  if (throwOnUnknown === false) return { symbol: address.slice(0, 10), decimals: 18 };
  throw new Error(`Unknown token ${address} on chain "${chain}" — cannot determine decimals. Use a known token symbol or verify the address.`);
}

/** Resolve token metadata from the tokenlist. For BTC, returns { symbol: "BTC", decimals: 8 }.
 *  Throws on unknown tokens by default (safe for amount calculations).
 *  Pass { throwOnUnknown: false } for display paths where best-effort metadata is acceptable. */
export function getTokenMetadata(address: string, chain: string, opts?: { throwOnUnknown?: boolean }): { symbol: string; decimals: number; coingeckoId?: string } {
  if (chain === 'bitcoin' || address === 'BTC') {
    return { symbol: 'BTC', decimals: BTC_DECIMALS };
  }

  // Zero address represents the native token on EVM chains (ETH, BNB, etc.)
  if (isNativeToken(address)) {
    return NATIVE_TOKENS.get(chain) ?? unknownTokenMetadata(address, chain, opts?.throwOnUnknown);
  }

  const entry = tokenIndex.get(address.toLowerCase());
  if (!entry) return unknownTokenMetadata(address, chain, opts?.throwOnUnknown);

  // coingeckoId lives under `extensions` and identifies the underlying asset.
  const toMetadata = (t: TokenEntry) => ({ symbol: t.symbol, decimals: t.decimals, coingeckoId: t.extensions?.coingeckoId });

  if (entry.uniform) return toMetadata(entry.canonical);

  const chainId = CHAIN_IDS[chain];
  const token = chainId !== undefined ? entry.byChainId.get(chainId) : undefined;
  // Use the chain-specific entry as-is — never borrow another entry's coingeckoId,
  // so a price is only ever resolved against this exact token.
  if (token) return toMetadata(token);

  // No chain-specific entry: fall back to the canonical entry as a whole (self-consistent).
  return toMetadata(entry.canonical);
}

// ─── Native token metadata ───────────────────────────────────────────────────

/**
 * Map of chain names to their native token metadata (symbol and decimals).
 * Built from supportedChainsMapping to ensure consistency with viem chain configs.
 */
const NATIVE_TOKENS = new Map(
  Object.entries(supportedChainsMapping).map(([name, chain]) => [
    name,
    { symbol: chain.nativeCurrency.symbol, decimals: chain.nativeCurrency.decimals },
  ]),
);

/**
 * Get the native token metadata for a chain (e.g., ETH with 18 decimals for Ethereum).
 * @throws Error if chain is not in supportedChainsMapping
 */
export function getNativeToken(chain: string): { symbol: string; decimals: number } {
  const token = NATIVE_TOKENS.get(chain);
  if (!token) throw new Error(`unknown chain "${chain}" — cannot determine native token`);
  return token;
}

// ─── RPC client ──────────────────────────────────────────────────────────────

import { resolveRpcUrl } from '../util/rpc-resolver.js';

/**
 * Conservative gas buffer for estimating spendable native token balance.
 * Set to 900,000 gas units to cover complex transactions with safety margin.
 * Simple ETH transfers use ~21,000 gas; this buffer accounts for contract interactions
 * and gas price fluctuations during transaction execution.
 */
export const NATIVE_GAS_BUFFER = 900_000n;

/**
 * Create a public RPC client for the specified chain.
 * Resolves RPC URL from environment variable, chainlist probe, or viem defaults.
 */
async function getClient(chain: string): Promise<PublicClient> {
  const rpcUrl = await resolveRpcUrl(chain);
  return createPublicClient({ chain: getChainConfig(chain), transport: http(rpcUrl) }) as PublicClient;
}

// ─── Shared helper ──────────────────────────────────────────────────────────

/** Zero address constant for comparing against native token (no contract address). */
const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as `0x${string}`;

/**
 * Check if a token address represents the native token.
 * Native tokens have no contract address (represented by zero address or undefined).
 */
function isNativeToken(tokenAddress?: string): boolean {
  if (!tokenAddress) return true;
  // Non-EVM addresses (e.g. Tron base58 tokens from Tron routes) are never the
  // EVM native token. Guard here — isAddressEqual throws on non-EVM input, which
  // would otherwise abort the whole swap instead of skipping the foreign route.
  if (!isAddress(tokenAddress, { strict: false })) return false;
  return isAddressEqual(tokenAddress as `0x${string}`, ZERO_ADDR);
}

/**
 * Deduct a fee reserve from a balance if the token matches the fee token.
 * Used to calculate spendable balance when a token is reserved for gas payments.
 */
function applyFeeReserve(balance: bigint, tokenAddress: string, feeToken?: string, feeReserve?: string): bigint {
  if (!feeToken || !feeReserve) return balance;
  if (!isAddressEqual(tokenAddress as `0x${string}`, feeToken as `0x${string}`)) return balance;
  const reserved = BigInt(feeReserve);
  return balance > reserved ? balance - reserved : 0n;
}

// ─── EVM balances ───────────────────────────────────────────────────────────

/**
 * Balance data for a single chain.
 * Contains native token balance and/or ERC20 token balances in atomic units.
 * For Bitcoin chains, uses balance/allSpendable fields directly.
 */
export interface ChainBalance {
  address: string;
  /** Bitcoin total balance in satoshis (atomic units). */
  balance?: string;
  /** Bitcoin maximum spendable balance in satoshis (atomic units). */
  allSpendable?: string;
  /** EVM native token balance and spendable amount in atomic units (wei). */
  native?: { symbol: string; decimals: number; balance: string; allSpendable: string };
  /** EVM ERC20 token balances in atomic units. */
  tokens?: Array<{ symbol: string; address: string; decimals: number; balance: string; allSpendable: string }>;
  /** True if RPC call failed for this chain. */
  error?: boolean;
  /** Error message if RPC call failed. */
  errorMessage?: string;
}

/**
 * Fetch EVM native and ERC20 token balances for an address.
 * Deducts estimated gas costs from native spendable balance.
 * Applies fee reserve deduction for tokens used as gas payment.
 *
 * @param chain - Chain name (e.g., "ethereum", "base")
 * @param address - EVM address to query
 * @param tokens - Optional list of ERC20 tokens to query
 * @param opts - Options including fee token/reserve for gas payment calculations
 * @returns Balance data with native and/or token balances in atomic units
 */
export async function getEvmBalances(
  chain: string,
  address: string,
  tokens?: Array<{ address: string; symbol: string; decimals: number }>,
  opts?: { feeToken?: string; feeReserve?: string; includeNative?: boolean },
): Promise<ChainBalance> {
  const client = await getClient(chain);

  // Filter out zero address from tokens — native is handled via includeNative
  const erc20s = (tokens ?? []).filter(t => !isNativeToken(t.address));

  const calls: Promise<any>[] = [];
  const hasNative = opts?.includeNative ?? false;
  const hasTokens = erc20s.length > 0;

  // Build a single Promise.all with only the needed RPC calls
  if (hasNative) {
    calls.push(
      client.getBalance({ address: address as `0x${string}` }),
      client.estimateFeesPerGas(),
    );
  }
  if (hasTokens) {
    calls.push(client.multicall({
      contracts: erc20s.map(t => ({
        address: t.address as `0x${string}`,
        abi: erc20Abi,
        functionName: 'balanceOf' as const,
        args: [address as `0x${string}`],
      })),
    }));
  }

  const results = await Promise.all(calls);

  // Unpack results based on what was requested
  let idx = 0;
  let native: ChainBalance["native"];
  if (hasNative) {
    const nativeBalance = results[idx++] as bigint;
    const feeData = results[idx++] as { maxFeePerGas?: bigint | null; gasPrice?: bigint | null };
    const gasCost = (feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n) * NATIVE_GAS_BUFFER;
    const nativeSpendable = nativeBalance > gasCost ? nativeBalance - gasCost : 0n;
    const nt = getNativeToken(chain);
    native = {
      symbol: nt.symbol,
      decimals: nt.decimals,
      balance: nativeBalance.toString(),
      allSpendable: nativeSpendable.toString(),
    };
  }

  let tokenBals: ChainBalance["tokens"];
  if (hasTokens) {
    const multicallResults = results[idx] as Array<{ status: 'success' | 'failure'; result?: bigint; error?: Error }>;
    tokenBals = erc20s.map((t, i) => {
      const entry = multicallResults[i];
      const bal = entry?.status === 'success' ? (entry.result as bigint) ?? 0n : 0n;
      if (entry?.status === 'failure') {
        console.warn(`Warning: balanceOf call failed for token ${t.symbol} (${t.address}): ${entry.error?.message ?? 'unknown error'}`);
      }
      return {
        symbol: t.symbol,
        address: t.address,
        decimals: t.decimals,
        balance: bal.toString(),
        allSpendable: applyFeeReserve(bal, t.address, opts?.feeToken, opts?.feeReserve).toString(),
      };
    });
  }

  return { address, native, tokens: tokenBals };
}

// ─── Signer ─────────────────────────────────────────────────────────────────

/**
 * Derive an EVM address from a private key.
 * Accepts hex string with or without 0x prefix.
 */
export function deriveEvmAddress(key: string): string {
  const account = privateKeyToAccount((isHex(key) ? key : `0x${key}`) as Hex);
  return account.address;
}

/**
 * Create an EVM signer (wallet client + public client) for a private key and chain.
 * @param key - Private key in hex format (with or without 0x prefix)
 * @param chainName - Chain name for RPC configuration
 * @returns Signer object with address, wallet client, and public client
 */
export async function resolveEvmSigner(
  key: string,
  chainName: string,
): Promise<{ address: string; walletClient: WalletClient; publicClient: PublicClient }> {
  const rpcUrl = await resolveRpcUrl(chainName);
  const viemChain = getChainConfig(chainName);
  const account = privateKeyToAccount((isHex(key) ? key : `0x${key}`) as Hex);
  const transport = http(rpcUrl);
  return {
    address: account.address,
    walletClient: createWalletClient({ account, chain: viemChain, transport }),
    publicClient: createPublicClient({ chain: viemChain, transport }),
  };
}

// ─── Send (direct transfer) ───────────────────────────────────────────────────

import type { ResolvedAsset } from '../util/input-resolver.js';
import type { EvmSigner } from './index.js';

/** Default gas units for a simple value/ERC20 transfer when sweeping native balance. */
const TRANSFER_GAS_LIMIT = 21_000n;

/**
 * Base-fee headroom for the fee cap that both sizes and prices a native sweep.
 * viem's own cap (1.2x base) leaves little room for the base fee to move before inclusion,
 * and a sweep is sized down to its exact gas cost, so it must carry headroom of its own.
 * 2x survives ~5 consecutive max (+12.5%) base-fee blocks; whatever the tx does not spend
 * stays in the wallet.
 */
const SWEEP_BASE_FEE_MULTIPLIER = 2n;

/**
 * Gas-limit headroom over the node's estimate. A recipient's gas can depend on the value it
 * receives, and the estimate is taken before the swept amount is final, so pin a limit above it.
 * Unused gas is refunded, so this costs nothing.
 */
const SWEEP_GAS_LIMIT_BUFFER_PERCENT = 20n;

/**
 * L1 data-fee headroom on OP-stack chains: the GasPriceOracle quotes at the current L1 gas
 * price, which can move before inclusion.
 */
const SWEEP_L1_FEE_MULTIPLIER = 2n;

/** Gas ceiling used to top up the sender in the estimate's state override, never charged. */
const TRANSACTION_GAS_CEILING = 1_000_000n;

/** Spendable native amount for a sweep: balance minus the exact gas cost of one transfer. */
export function nativeSweepAmount(balance: bigint, maxFeePerGas: bigint, gasLimit: bigint = TRANSFER_GAS_LIMIT): bigint {
  const cost = gasLimit * maxFeePerGas;
  return balance > cost ? balance - cost : 0n;
}

/** Gas limit to pin: the node's estimate plus headroom. */
function withGasBuffer(gas: bigint): bigint {
  return gas + (gas * SWEEP_GAS_LIMIT_BUFFER_PERCENT) / 100n;
}

/** Fees pinned on a native sweep, so the broadcast cannot re-price above the sized amount. */
export type NativeSweepFees =
  | { gas: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas?: bigint }
  | { gas: bigint; gasPrice: bigint };

export interface NativeSweep {
  amount: bigint;
  fees: NativeSweepFees;
}

/**
 * L1 data fee reserved out of an OP-stack sweep, with headroom. Zero on chains without a
 * GasPriceOracle predeploy, which is every chain where the L1 fee is not charged separately.
 */
async function estimateSweepL1Fee(
  publicClient: EvmSigner['publicClient'],
  chain: NonNullable<EvmSigner['walletClient']['chain']>,
  account: `0x${string}`,
  to: `0x${string}`,
): Promise<bigint> {
  // viem keeps the predeploy flat on the chain's contracts map (`contracts.gasPriceOracle.address`),
  // not keyed by chain id — mirror `getChainContractAddress` rather than indexing by chain.id.
  const oracle = (chain.contracts as Record<string, { address?: `0x${string}` } | undefined> | undefined)?.gasPriceOracle;
  if (!oracle?.address) return 0n;
  // The CLI's chain objects are the SDK's augmented configs; structurally they are viem chains.
  const fee = await estimateL1Fee(publicClient, { account, to, chain: chain as Chain, gasPriceOracleAddress: oracle.address });
  return fee * SWEEP_L1_FEE_MULTIPLIER;
}

/**
 * Gas for the transfer, probed at the whole balance with the sender's balance overridden so the
 * node's allowance check passes. Simulating a realistic nonzero value means a recipient that
 * rejects zero-value or below-minimum deposits still estimates, and it sizes the worst case.
 * RPCs without state overrides fall back to a zero-value probe; the estimate at the amount
 * actually sent (below) is authoritative either way.
 */
async function probeSweepGas(
  publicClient: EvmSigner['publicClient'],
  account: `0x${string}`,
  to: `0x${string}`,
  balance: bigint,
  feePerGas: bigint,
): Promise<bigint> {
  try {
    return await publicClient.estimateGas({
      account,
      to,
      value: balance,
      stateOverride: [{ address: account, balance: balance + TRANSACTION_GAS_CEILING * feePerGas }],
    });
  } catch {
    // RPC without state overrides: a node that does not attach the fee cap to the estimate
    // accepts the real value, one that does not accepts neither.
    return publicClient.estimateGas({ account, to, value: balance }).catch(() => publicClient.estimateGas({ account, to, value: 0n }));
  }
}

/**
 * Size and price a native sweep from a single balance/fee/gas read.
 * The same fee cap and gas limit are pinned on the send (see `sendEvm`), otherwise viem
 * re-estimates fees at broadcast time and a base-fee tick rejects the sweep for
 * insufficient funds before it is even signed.
 */
export async function prepareNativeSweep(signer: EvmSigner, to: string): Promise<NativeSweep> {
  const { publicClient, walletClient } = signer;
  const account = walletClient.account!;
  const chain = walletClient.chain!;
  const recipient = to as `0x${string}`;

  const [balance, feeData, block] = await Promise.all([
    publicClient.getBalance({ address: account.address }),
    publicClient.estimateFeesPerGas({ chain }),
    publicClient.getBlock({ blockTag: 'latest' }),
  ]);

  // EIP-1559 chains price off maxFeePerGas, rebuilt from the block's base fee so the cap
  // carries headroom; legacy chains only expose gasPrice and take viem's estimate as-is.
  const maxPriorityFeePerGas = feeData.maxPriorityFeePerGas ?? 0n;
  const baseFee = block.baseFeePerGas;
  const feePerGas = baseFee != null ? baseFee * SWEEP_BASE_FEE_MULTIPLIER + maxPriorityFeePerGas : feeData.gasPrice ?? 0n;

  // Probe the worst-case transfer first: the amount to send is not known until gas is.
  const probe = await probeSweepGas(publicClient, account.address, recipient, balance, feePerGas);
  const l1Fee = await estimateSweepL1Fee(publicClient, chain, account.address, recipient);

  const spendable = (gas: bigint) => {
    const l2Spendable = nativeSweepAmount(balance, feePerGas, gas);
    return l2Spendable > l1Fee ? l2Spendable - l1Fee : 0n;
  };

  // Second estimate at the amount that will actually be sent: a recipient whose gas depends on
  // the value received is then simulated for the real transfer rather than the whole balance.
  // Pass the address, not the account: a local account makes viem prepare the request, which
  // fills gas and fees from reads of its own — the re-pricing this sweep exists to avoid.
  const estimated = await publicClient.estimateGas({ account: account.address, to: recipient, value: spendable(withGasBuffer(probe)) });
  const gas = withGasBuffer(estimated > probe ? estimated : probe);
  const fees: NativeSweepFees = baseFee != null
    ? { gas, maxFeePerGas: feePerGas, maxPriorityFeePerGas }
    : { gas, gasPrice: feePerGas };

  return { amount: spendable(gas), fees };
}

/** Fees as decimal strings, so an external signer can pin exactly what the sweep was sized against. */
function serializedFees(fees?: NativeSweepFees) {
  if (!fees) return {};
  if ("maxFeePerGas" in fees) {
    return {
      gas: fees.gas.toString(),
      maxFeePerGas: fees.maxFeePerGas.toString(),
      ...(fees.maxPriorityFeePerGas === undefined ? {} : { maxPriorityFeePerGas: fees.maxPriorityFeePerGas.toString() }),
    };
  }
  return { gas: fees.gas.toString(), gasPrice: fees.gasPrice.toString() };
}

/**
 * Build unsigned EVM tx params for native or ERC20 transfer (for --unsigned output).
 * `sweepFees` is emitted with a swept amount so the external signer cannot re-price it away.
 */
export function buildUnsignedEvmTx(
  asset: ResolvedAsset,
  to: string,
  amount: bigint,
  from: string,
  chainId: number,
  sweepFees?: NativeSweepFees,
) {
  if (isNativeToken(asset.address)) {
    return { from, to, value: amount.toString(), data: "0x", chainId, ...serializedFees(sweepFees) };
  }
  const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as `0x${string}`, amount] });
  return { from, to: asset.address, value: "0", data, chainId };
}

/**
 * Execute a direct EVM transfer (native or ERC20). Returns the tx hash.
 * A native sweep passes the fees it was sized against, so viem leaves them alone.
 */
export async function sendEvm(
  signer: EvmSigner,
  asset: ResolvedAsset,
  to: string,
  amount: bigint,
  sweepFees?: NativeSweepFees,
): Promise<Hex> {
  const { walletClient } = signer;
  const account = walletClient.account!;
  const chain = walletClient.chain!;
  if (isNativeToken(asset.address)) {
    const tx = { account, chain, to: to as `0x${string}`, value: amount };
    if (!sweepFees) return walletClient.sendTransaction(tx);
    if ("maxFeePerGas" in sweepFees) {
      return walletClient.sendTransaction({
        ...tx,
        gas: sweepFees.gas,
        maxFeePerGas: sweepFees.maxFeePerGas,
        ...(sweepFees.maxPriorityFeePerGas === undefined ? {} : { maxPriorityFeePerGas: sweepFees.maxPriorityFeePerGas }),
      });
    }
    return walletClient.sendTransaction({ ...tx, gas: sweepFees.gas, gasPrice: sweepFees.gasPrice });
  }
  return walletClient.writeContract({
    account,
    chain,
    address: asset.address as `0x${string}`,
    abi: erc20Abi,
    functionName: "transfer",
    args: [to as `0x${string}`, amount],
  });
}
