import { loader } from 'fumadocs-core/source';
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons';
import { openapi } from './openapi';
import { getRouteData, routesMarkdown } from './routes';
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
  url: (slugs) =>
    slugs.length === 2 && slugs[0] === 'gateway' && slugs[1] === 'overview'
      ? '/'
      : `${docsRoute}${slugs.join('/')}`,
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

export async function getLLMText(page: (typeof source)['$inferPage']) {
  let processed = await page.data.getText('processed');
  if (processed.includes(SUPPORTED_ROUTES_TAG)) {
    processed = processed.replace(SUPPORTED_ROUTES_TAG, routesMarkdown(await getRouteData()));
  }

  return `# ${page.data.title} (${page.url})

${processed}`;
}
