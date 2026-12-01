import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@commerceos/ui', '@commerceos/auth', '@commerceos/db', '@commerceos/ai', '@commerceos/commerce'],
  serverExternalPackages: ['sharp'],
  experimental: { serverActions: { bodySizeLimit: '25mb' } }, // product image uploads
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default config;
