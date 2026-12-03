import {
  EXPLORERS,
  ZERO_ADDRESS,
  chainBtcLabel,
  chainsSentence,
  directionLabel,
  tokenRouteRows,
  tryGetRouteData,
} from '@/lib/routes';
import { SupportedRoutesClient } from './supported-routes-client';

const truncate = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

function AddressCell({ chain, address }: { chain: string; address: string }) {
  const explorer = EXPLORERS[chain];
  if (!explorer || address.toLowerCase() === ZERO_ADDRESS) return <code>{truncate(address)}</code>;
  return (
    <a href={`${explorer}/address/${address}`} target="_blank" rel="noreferrer">
      <code>{truncate(address)}</code>
    </a>
  );
}

/**
 * Renders the live route list on the server (revalidated hourly), so the HTML
 * that crawlers and LLMs fetch contains every chain and token. If the server
 * can't reach the API, browsers fetch the list client-side instead.
 */
export async function SupportedRoutes() {
  const data = await tryGetRouteData();
  if (!data) return <SupportedRoutesClient />;
  const { routes, chains, btcRouteCount } = data;

  return (
    <div>
      <p>
        {chainsSentence(data)} {routes.length} routes in total ({btcRouteCount} involve native BTC),
        from <code>GET /v4/get-routes</code>. Updated hourly.
      </p>

      <h2>Chains</h2>
      <table>
        <thead>
          <tr>
            <th>Chain</th>
            <th>API id</th>
            <th>Native BTC swaps</th>
            <th>Tokens you can swap with native BTC</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Bitcoin</td>
            <td>
              <code>bitcoin</code>
            </td>
            <td>Source and destination</td>
            <td>BTC</td>
          </tr>
          {chains.map((c) => (
            <tr key={c.id}>
              <td>{c.label}</td>
              <td>
                <code>{c.id}</code>
              </td>
              <td>{chainBtcLabel(c)}</td>
              <td>{c.btcTokens.map((t) => t.symbol).join(', ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Native BTC routes</h2>
      <p>
        BTC → token is an onramp (buy the token with native BTC); token → BTC is an offramp (sell it
        for native BTC).
      </p>
      <table>
        <thead>
          <tr>
            <th>Chain</th>
            <th>Token</th>
            <th>Directions</th>
            <th>Token address</th>
          </tr>
        </thead>
        <tbody>
          {chains.flatMap((c) =>
            c.btcTokens.map((t) => (
              <tr key={`${c.id}:${t.address}`}>
                <td>{c.label}</td>
                <td>{t.symbol}</td>
                <td>{directionLabel(t)}</td>
                <td>
                  <AddressCell chain={c.id} address={t.address} />
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>

      <h2>Token-to-token routes (no BTC)</h2>
      {chains.map((c) => {
        const rows = tokenRouteRows(data, c.id);
        if (rows.length === 0) return null;
        return (
          <div key={c.id}>
            <h3>From {c.label}</h3>
            <table>
              <thead>
                <tr>
                  <th>Source token</th>
                  <th>Destination chain</th>
                  <th>Destination token</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.src}</td>
                    <td>{r.dst}</td>
                    <td>{r.dstToken}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
