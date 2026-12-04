import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Allows the sandbox HTTPS preview host (https://<port>-<sandbox>.e2b.app)
  // to load the dev server's HMR/RSC assets, so you can test on a phone.
  allowedDevOrigins: ['*.e2b.app'],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/actions.json',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, OPTIONS' },
          {
            key: 'Access-Control-Allow-Headers',
            value:
              'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
          },
          { key: 'Content-Type', value: 'application/json; charset=utf-8' },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    return config;
  },
};

export default nextConfig;
