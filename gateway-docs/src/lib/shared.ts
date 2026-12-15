export const appName = 'BOB Gateway';

// The public Gateway home is /; guides and API pages retain their /gateway/*
// and /api-reference/* URLs. docs.gobob.xyz proxies these routes here (see
// docs/vercel.json).
export const docsRoute = '/';
export const docsImageRoute = '/og';
export const docsContentRoute = '/llms.mdx';

export const gitConfig = {
  user: 'bob-collective',
  repo: 'bob',
  branch: 'master',
  // this app lives in a subdirectory of the monorepo
  contentPath: 'gateway-docs/content/docs',
};

export const siteUrl = 'https://docs.gobob.xyz';

export const links = {
  chainDocs: 'https://docs.gobob.xyz/chain',
  launchApp: 'https://app.gobob.xyz/swap',
  discord: 'https://discord.gg/gobob',
  github: 'https://github.com/bob-collective',
  x: 'https://x.com/build_on_bob',
};
