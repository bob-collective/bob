import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  turbopack: {
    // This app sits inside the bob monorepo, which has its own lockfile at the
    // repo root. Without this, Next infers the wrong workspace root.
    root: import.meta.dirname,
  },
  // The home page renders the Gateway overview. The public domain also
  // redirects /gateway/overview to /, but this deployment must still serve
  // that path as the target of docs/vercel.json's home rewrite.
  async redirects() {
    return [
      { source: '/gateway', destination: '/', permanent: true },
      { source: '/api-reference', destination: '/api-reference/overview', permanent: false },
      // /gateway/strategies was published under Mintlify and has been removed;
      // send existing links and bookmarks to the integration guide.
      { source: '/gateway/strategies', destination: '/gateway/integration', permanent: true },
    ];
  },
};

export default withMDX(config);
