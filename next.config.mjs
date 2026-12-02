const apiTarget = process.env.API_PROXY_TARGET || 'http://127.0.0.1:8080';

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Em `next dev` a API (Express) roda à parte; em produção o próprio server/index.js atende /api.
  async rewrites() {
    if (process.env.NODE_ENV === 'production') return [];
    return [{ source: '/api/:path*', destination: `${apiTarget}/api/:path*` }];
  },
};

export default nextConfig;
