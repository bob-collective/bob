# BOB Gateway Docs

The Gateway developer docs — the home page, `/gateway/*` guides and
`/api-reference/*` sections of docs.gobob.xyz. Built with
[Fumadocs](https://fumadocs.dev) on Next.js.

The BOB chain docs live at docs.gobob.xyz/chain, with existing `/docs/*` links
unchanged. The Gateway overview is docs.gobob.xyz/; `/gateway` and
`/gateway/overview` permanently redirect there.

## Develop

```shell
pnpm install
pnpm dev          # http://localhost:3000
```

`dev` and `build` both regenerate the API reference from the OpenAPI spec first.

## Layout

| Path | Purpose |
|------|---------|
| `content/docs/gateway/` | The hand-written guides |
| `content/docs/api-reference/` | `overview.mdx`, plus `v3/` `v4/` generated from the spec |
| `openapi.json` | The Gateway API spec |
| `src/components/` | MDX component overrides and the live routes table |
| `src/lib/source.ts` | Content source and page tree |

Sidebar order and grouping come from the `meta.json` files. The sidebar and
sitemap target V4. V3 is built and reachable by URL for existing integrations.
V1 and V2 have been removed from the spec and no longer generate pages.

`content/docs/gateway/supported-routes.mdx` renders the route table on the
server, so the HTML, `/gateway/llms-full.txt` and the page's `.md` copy all
contain every route; the component behind it is
`src/components/supported-routes.tsx` and the data comes from `src/lib/routes.ts`.
It uses the live `GET /v4/get-routes` (revalidated hourly) and falls back to the
committed `src/data/routes-snapshot.json` when the API can't be reached; the
API blocks some hosting providers' servers, including Vercel's. The pages say
which source and date they show. Refresh the snapshot from a machine that can
reach the API, and commit it:

```shell
pnpm routes:snapshot
```

## API reference

Generated from `openapi.json`, which is owned by the backend — refresh it with
`make openapi` from the repo root rather than editing it by hand. Changes to it
on master trigger the `openapi-docs-sync` workflow.

```shell
pnpm openapi      # regenerate the reference pages; runs automatically on dev/build
```

The generated `v3/` `v4/` directories are gitignored, and are cleared
before each run so a renamed or removed operation cannot leave a stale page
behind.

## Deployment

Deployed as its own Vercel project with the root directory set to
`gateway-docs`. The home page and both prefixes are proxied from the Docusaurus
project's `docs/vercel.json`, along with `/_next/*` and `/api/search` — without
those two the site would 404 on its own assets and search.
