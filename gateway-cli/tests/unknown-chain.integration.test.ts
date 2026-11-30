import type { RouteInfo } from "@gobob/bob-sdk";
import { zeroAddress } from "viem";
import { describe, expect, it, vi } from "vitest";
import { handleRoutes } from "../src/commands/routes.js";
import { buildTokenIndex } from "../src/util/input-resolver.js";
import * as routeProvider from "../src/util/route-provider.js";
import { resolveSwapContext } from "../src/util/swap-context.js";

const usdt = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const routes: RouteInfo[] = [
  { srcChain: "bitcoin", srcToken: zeroAddress, dstChain: "future-chain", dstToken: zeroAddress },
  { srcChain: "future-chain", srcToken: zeroAddress, dstChain: "ethereum", dstToken: usdt },
  { srcChain: "bitcoin", srcToken: zeroAddress, dstChain: "ethereum", dstToken: usdt },
];

describe("routes with an unrecognized native token", () => {
  it("displays the address placeholder on either end of a route", async () => {
    vi.spyOn(routeProvider, "getRoutes").mockResolvedValueOnce(routes);
    await expect(handleRoutes({})).resolves.toEqual({
      type: "routes",
      data: [
        { ...routes[0], srcSymbol: "BTC", dstSymbol: "0x00000000" },
        { ...routes[1], srcSymbol: "0x00000000", dstSymbol: "USDT" },
        { ...routes[2], srcSymbol: "BTC", dstSymbol: "USDT" },
      ],
    });
  });

  it("resolves BTC to Ethereum USDT through the shared quote and swap path", async () => {
    const context = await resolveSwapContext(
      {
        src: "BTC", dst: "USDT:ethereum", amount: "0.00000001BTC",
        recipient: "0x1111111111111111111111111111111111111111",
      },
      routes,
      {},
      { signing: false, senderAddress: false },
    );
    expect(context.dstAsset).toMatchObject({ symbol: "USDT", decimals: 6 });
    expect(context.quoteParams).toMatchObject({
      fromChain: "bitcoin", fromToken: zeroAddress, toChain: "ethereum", toToken: usdt, amount: "1",
    });
  });

  it("omits the unknown native token from amount resolution and per-chain token lists", async () => {
    const index = buildTokenIndex(routes);
    expect(index.byChainAndAddress.has(`future-chain:${zeroAddress}`)).toBe(false);
    expect([...index.byChainAndSymbol.values()].map(token => token.chain)).not.toContain("future-chain");
    expect(await routeProvider.getTokensForChain("future-chain", routes)).toEqual([]);
  });
});
