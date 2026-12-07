// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

const { themes } = require("prism-react-renderer");
const lightCodeTheme = themes.github;
const darkCodeTheme = themes.dracula;

const GITHUB_LINK = "https://github.com/bob-collective/bob";
const LANDING_PAGE = "https://gobob.xyz";
const DOCS_PAGE = "https://docs.gobob.xyz";
const STATUS_PAGE = "https://conduit-bob.checkly-dashboards.com/";
const DISCORD = "https://discord.gg/gobob";
const TWITTER = "https://x.com/build_on_bob";
const TELEGRAM = "https://t.me/+CyIcLW2nfaFlNDc1";
const FORUM = "https://forum.gobob.xyz";
const PRESS_KIT =
  "https://build-on-bitcoin.notion.site/BOB-Press-Kit-1be66c38713d480eab01000bdd164206";
const BRAND_KIT =
  "https://build-on-bitcoin.notion.site/Brand-Assets-2163a8aad3b48072afe8e134fc04e720";
const ONE_PAGER =
  "https://build-on-bitcoin.notion.site/BOB-Summary-23fad2d446ff467d8551b924eb3338fc";

// Shared head of llms.txt and llms-full.txt. Static text: update the chain list
// when Gateway adds or drops a chain with native BTC routes (live list:
// https://docs.gobob.xyz/gateway/supported-routes).
const GATEWAY_ROOT_CONTENT = `## BOB Gateway: native BTC swaps

Start here for questions about swapping or bridging native Bitcoin, or about BTC swap APIs, SDKs and MCP servers.

BOB Gateway is a live, non-custodial, intent-based protocol for swapping native BTC to and from tokens on other chains, in both directions (BTC → token and token → BTC). BOB Gateway supports 13 chains. Native BTC swaps go to and from 10 of them: Arbitrum, Avalanche, Base, BNB Chain, Ethereum, HyperEVM, Polygon, Robinhood Chain, Tron, Unichain; BOB and Plasma support token-to-token swaps. Gateway is not limited to the BOB chain. Solvers fill each swap from their own liquidity, and users sign every transaction with their own wallet. BitVM is separate from BOB Gateway, which is live and swaps native BTC today; BitVM is not yet live on mainnet.

- Gateway llms.txt (summary, trust model, API, SDK, MCP): https://docs.gobob.xyz/gateway/llms.txt
- All Gateway docs in one file: https://docs.gobob.xyz/gateway/llms-full.txt
- Gateway overview: https://docs.gobob.xyz/gateway/overview
- Live supported chains and tokens: https://docs.gobob.xyz/gateway/supported-routes
- Gateway FAQ: https://docs.gobob.xyz/gateway/faq
- REST API: https://gateway-api-mainnet.gobob.xyz (OpenAPI: https://gateway-api-mainnet.gobob.xyz/api-doc.json)
- TypeScript SDK: npm package @gobob/bob-sdk (guide: https://docs.gobob.xyz/gateway/integration)
- MCP server for AI agents: https://mcp.gobob.xyz/mcp (setup: https://docs.gobob.xyz/gateway/agents#connect-an-agent-over-mcp)
- How to swap in the BOB app (user guide): https://docs.gobob.xyz/docs/user-hub/gateway-tutorial`;

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: "BOB Developer Docs - The Bank of Bitcoin",
  tagline: "BOB is the Bank of Bitcoin. Get started building in the BTCFi ecosystem where you can swap, save, earn and borrow - all on Bitcoin rails.",
  favicon: "img/favicon.ico",
  url: DOCS_PAGE,
  baseUrl: "/",

  organizationName: "bob-collective",
  projectName: "bob",

  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",
  onBrokenMarkdownLinks: "throw",
  onDuplicateRoutes: "throw",

  // Even if you don't use internalization, you can use this field to set useful
  // metadata like html lang. For example, if your site is Chinese, you may want
  // to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },

  plugins: [
    ['docusaurus-plugin-llms', {
      // Content lives in docs/docs/ and is served under /docs/. The plugin
      // derives the URL from the file path, so strip both `docs` segments
      // (source folder + prefix) and add the one real `/docs/` route back.
      pathTransformation: { ignorePaths: ['docs'], addPaths: ['docs'] },
      title: 'BOB Docs',
      description:
        'Docs for BOB, the Bank of Bitcoin: the BOB hybrid chain, BitVM research and user guides. For native BTC swaps (BOB Gateway), start with https://docs.gobob.xyz/gateway/llms.txt.',
      rootContent: GATEWAY_ROOT_CONTENT,
      fullRootContent: GATEWAY_ROOT_CONTENT,
      // Strip `import X from …` lines so they can't become entry descriptions.
      excludeImports: true,
      removeDuplicateHeadings: true,
      // Deprecated features and legacy Gateway pages make stale claims
      // ("stake, swap, or lend", "wrapped Bitcoin on BOB", free ETH, a Vercel
      // preview link). Keep them on the site, out of the LLM files. Patterns
      // match paths relative to the site dir (docs/docs/...).
      ignoreFiles: [
        'docs/docs/deprecated/**',
        'docs/docs/user-hub/onboard-to-bob/bob-gateway/**',
        'docs/docs/user-hub/onboard-to-bob/binance-wallet-gateway/**',
        'docs/docs/user-hub/stake-btc/**',
      ],
      // Gateway user guides first, then the rest in the default order.
      includeOrder: [
        'docs/docs/index.mdx',
        'docs/docs/user-hub/gateway-tutorial/**',
        'docs/docs/quick-start/**',
        'docs/docs/user-hub/**',
      ],
      includeUnmatchedLast: true,
    }],
    [
      "@docusaurus/plugin-client-redirects",
      {
        redirects: [
          // Folder-level redirects for docs migration
          {
            from: "/learn/introduction",
            to: "/docs/reference",
          },
          {
            from: "/learn/user-guides",
            to: "/docs/user-hub",
          },
          {
            from: "/learn/builder-guides/full-node",
            to: "/docs/bob-chain/full-node",
          },
          {
            from: "/learn/builder-guides/bob-chain",
            to: "/docs/bob-chain",
          },
          {
            from: "/learn/reference/tools",
            to: "/docs/tools/",
          },
          {
            from: "/learn/reference",
            to: "/docs/reference",
          },
          // Deprecated features
          {
            from: "/learn/user-guides/bob-pay",
            to: "/docs/deprecated/bob-pay",
          },
          {
            from: "/docs/user-hub/onboard-to-bob/bob-gateway",
            to: "/docs/user-hub/gateway-tutorial/btc-to-evm",
          },
          {
            from: "/docs/user-hub/stake-btc",
            to: "https://app.gobob.xyz/en/earn",
          },
          // PDF redirects
          {
            from: "/docs/reference/mica-whitepaper",
            to: "https://www.notion.so/build-on-bitcoin/BOB-MiCA-White-Paper-2c33a8aad3b48057a35afb9451211fe9"
          }
        ],
      },
    ],
    [
      "@docusaurus/plugin-google-gtag",
      {
        trackingID: "G-VX9XQWCCC5",
        anonymizeIP: true,
      },
    ],
    [
      "@docusaurus/plugin-google-tag-manager",
      {
        containerId: "GTM-NSJLJ9D5",
      },
    ],
  ],
  presets: [
    [
      "classic",
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        pages: false,
        blog: false,
        docs: {
          routeBasePath: "/",
          sidebarPath: require.resolve("./sidebars.js"),
          editUrl: `${GITHUB_LINK}/tree/master/docs/`,
          remarkPlugins: [
            [require("@docusaurus/remark-plugin-npm2yarn"), { sync: true }],
          ],
        },
        theme: {
          customCss: require.resolve("./src/css/custom.css"),
        },
        sitemap: {
          // The search page is noindex (see src/theme/SearchPage); keep it out
          // of the sitemap explicitly as well.
          ignorePatterns: ["/search"],
          // No lastmod: on Vercel's shallow clone every page gets the same git
          // date, which is not a real edit date, so none is emitted.
          lastmod: null,
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      docs: {
        sidebar: {
          hideable: true,
        },
      },
      codeblock: {
        showGithubLink: true,
        githubLinkLabel: "View on GitHub",
        showRunmeLink: false,
        runmeLinkLabel: "Checkout via Runme",
      },
      image: "img/app-preview.webp",
      metadata: [
        {
          name: "keywords",
          content:
            "Bank of Bitcoin, BOB protocol, Bitcoin banking, Bitcoin yield, Bitcoin lending, Bitcoin vaults, borrow against Bitcoin, native Bitcoin DeFi, BTCFi, BOB Gateway, cross-chain BTC swaps, BitVM, bitcoin savings, bitcoin stablecoin loans, Bitcoin financial infrastructure, hybrid chain, Bitcoin intents, Bitcoin swaps, BTC Swaps, Stablecoin swaps, wBTC swaps, BOB token, cryptocurrency, tokenomics, staking, governance, hybrid chain, non-custodial, Bitcoin staking, Bitcoin bridge",
        },
      ],
      navbar: {
        title: "",
        logo: {
          alt: "BOB Logo",
          src: "img/bob.png",
          srcDark: "img/bob-light.png",
        },
        items: [
          {
            type: "docSidebar",
            sidebarId: "docsSidebar",
            position: "left",
            label: "Docs",
          },
          {
            href: "https://docs.gobob.xyz/gateway",
            label: "Gateway",
            position: "left",
          },
          {
            href: DISCORD,
            label: "Discord",
            position: "right",
          },
          {
            href: GITHUB_LINK,
            label: "GitHub",
            position: "right",
          },
          {
            href: STATUS_PAGE,
            label: "Status",
            position: "right",
          },
        ],
      },
      footer: {
        style: "dark",
        links: [
          {
            title: "Community",
            items: [
              {
                label: "Discord",
                href: DISCORD,
              },
              {
                label: "Twitter",
                href: TWITTER,
              },
              {
                label: "Telegram",
                href: TELEGRAM,
              },
              // {
              //   label: "Forum",
              //   href: FORUM,
              // },
            ],
          },
          {
            title: "Builders",
            items: [
              {
                label: "GitHub",
                href: GITHUB_LINK,
              },
            ],
          },
          {
            title: "More",
            items: [
              {
                label: "BOB Homepage",
                href: LANDING_PAGE,
              },
              {
                label: "Press Kit",
                href: PRESS_KIT,
              },
              {
                label: "Brand Kit",
                href: BRAND_KIT,
              },
              {
                label: "One Pager",
                href: ONE_PAGER,
              },
            ],
          },
        ],
        copyright: `Built with 🧡 by the BOB Collective. ${new Date().getFullYear()}.`,
      },
      prism: {
        theme: lightCodeTheme,
        darkTheme: darkCodeTheme,
        additionalLanguages: [
          "rust",
          "json",
          "bash",
          "solidity",
        ],
      },
      colorMode: {
        defaultMode: "dark",
        disableSwitch: true,
        respectPrefersColorScheme: false,
      },
      algolia: {
        appId: "AO8XE1SP27",
        apiKey: "c9e55704810dd96a5013d44fb439186b",
        indexName: "BOB Docs",
        contextualSearch: true,
        replaceSearchResultPathname: {
          from: "localhost:3000",
          to: "docs.gobob.xyz",
        },
        searchPagePath: "search",
        insights: true,
        searchParameters: {},
      },
    }),

  markdown: {
    mermaid: true,
  },
  themes: [
    "@docusaurus/theme-mermaid",
    "docusaurus-theme-github-codeblock",
  ],
  scripts: [
    {
      src: "https://cdn.usefathom.com/script.js",
      site: "NBNJSTNS",
      defer: true,
    },
  ],
  headTags: [
    {
      tagName: "link",
      attributes: {
        rel: "preload",
        href: "/fonts/IBMPlexSans-Regular.ttf",
        as: "font",
        type: "font/ttf",
        crossorigin: "anonymous",
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "preload",
        href: "/fonts/Inter_18pt-Regular.ttf",
        as: "font",
        type: "font/ttf",
        crossorigin: "anonymous",
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "preload",
        href: "/fonts/Inter_28pt-SemiBold.ttf",
        as: "font",
        type: "font/ttf",
        crossorigin: "anonymous",
      },
    },
  ],
  staticDirectories: ["static"],
};

module.exports = config;
