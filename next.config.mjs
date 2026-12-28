const apiTarget = process.env.API_PROXY_TARGET || 'http://127.0.0.1:8080';

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Fotos e logos de public/: o navegador guarda por 1 dia em vez de perguntar a cada página
  async headers() {
    const cache = [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }];
    return ['/assets/:path*', '/logos/:path*', '/tryon/:path*', '/:file(hero-bg|black-bg).jpg', '/:file(hero-bg|black-bg).webp'].map((source) => ({ source, headers: cache }));
  },
  // Em `next dev` a API (Express) roda à parte; em produção o próprio server/index.js atende /api.
  async rewrites() {
    if (process.env.NODE_ENV === 'production') return [];
    return [{ source: '/api/:path*', destination: `${apiTarget}/api/:path*` }];
  },
};

export default nextConfig;
