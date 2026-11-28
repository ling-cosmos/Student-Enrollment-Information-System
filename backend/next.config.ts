import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  typedRoutes: false,
  experimental: { useTypeScriptCli: false },
};

export default nextConfig;
