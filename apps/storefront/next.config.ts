import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Storefront SEO: render <title>/<meta> in <head> for every client, not only known crawlers
  // (Next 15.2+ otherwise streams metadata into the body for browsers and tools like Lighthouse).
  htmlLimitedBots: /.*/,
  transpilePackages: ['@commerceos/blocks', '@commerceos/commerce'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ];
  },
};
export default config;
