import { loader } from 'fumadocs-core/source';
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons';
import { openapi } from './openapi';
import { STATIC_CHAINS_SENTENCE, routesMarkdown, tryGetRouteData } from './routes';
import { docsContentRoute, docsImageRoute, docsRoute } from './shared';
import { defineDocs } from 'fumadocs-mdx/macro';
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema';

const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    schema: pageSchema,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin(), openapi.loaderPlugin()],
});

export function getPageImageUrl(page: (typeof source)['$inferPage']) {
  const segments = [...page.slugs, 'image.png'];

  return {
    segments,
    url: '/' + [page.locale, ...docsImageRoute.split('/'), ...segments].filter(Boolean).join('/'),
  };
}

export function getPageMarkdownUrl(page: (typeof source)['$inferPage']) {
  const segments = [...page.slugs, 'content.md'];

  return {
    segments,
    url: '/' + [page.locale, ...docsContentRoute.split('/'), ...segments].filter(Boolean).join('/'),
  };
}

// Pages that embed a React component the Markdown outputs can't render get
// the component's content as Markdown instead.
const SUPPORTED_ROUTES_TAG = '<SupportedRoutes />';
const ROUTES_FALLBACK = `${STATIC_CHAINS_SENTENCE}

The full live list of routes and token addresses: \`GET https://gateway-api-mainnet.gobob.xyz/v4/get-routes\` (or \`getRoutes()\` in the SDK, \`get_routes\` in the MCP server).
`;

export async function getLLMText(page: (typeof source)['$inferPage']) {
  let processed = await page.data.getText('processed');
  if (processed.includes(SUPPORTED_ROUTES_TAG)) {
    const data = await tryGetRouteData();
    processed = processed.replace(SUPPORTED_ROUTES_TAG, data ? routesMarkdown(data) : ROUTES_FALLBACK);
  }

  return `# ${page.data.title} (${page.url})

${processed}`;
}
