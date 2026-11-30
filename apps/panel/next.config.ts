import type { NextConfig } from "next";
import { cargarConfigWeb } from "@regalos/config/web";

const apiInterna = cargarConfigWeb().apiUrlInterna;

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
