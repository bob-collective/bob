'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  ROUTES_API,
  TOKENLIST_URL,
  buildRouteData,
  isRouteList,
  tokenListEntries,
  type RouteData,
  type TokenListEntry,
} from '@/lib/routes-core';
import { RoutesTables } from './routes-tables';

/**
 * Shown when the server rendered the route snapshot (it couldn't reach the API).
 * Keeps the snapshot tables (`children`) for crawlers and first paint, then
 * fetches the live list in the browser, which the API allows, and swaps it in.
 * If the browser can't reach the API either, the snapshot stays.
 */
export function LiveRoutes({ children, fallbackTokens }: { children: ReactNode; fallbackTokens: TokenListEntry[] }) {
  const [live, setLive] = useState<RouteData | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const getJson = (url: string) =>
      fetch(url, { signal: controller.signal }).then((res) => (res.ok ? res.json() : Promise.reject(res.status)));

    Promise.allSettled([getJson(ROUTES_API), getJson(TOKENLIST_URL)]).then(([routes, tokenList]) => {
      if (routes.status !== 'fulfilled' || !isRouteList(routes.value)) return;
      const tokens = (tokenList.status === 'fulfilled' && tokenListEntries(tokenList.value)) || fallbackTokens;
      setLive(buildRouteData(routes.value, tokens, 'live', new Date()));
    });
    return () => controller.abort();
  }, [fallbackTokens]);

  return live ? <RoutesTables data={live} /> : children;
}
