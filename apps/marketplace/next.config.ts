import type { NextConfig } from "next";

const apiInterna = process.env.API_URL_INTERNA ?? "http://localhost:3000/api";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Mismo origen, sin CORS: en producción lo hace Caddy; en desarrollo, esto.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiInterna}/:path*` }];
  },
};

export default nextConfig;
