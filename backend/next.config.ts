import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  typedRoutes: false,
  // `npm run typecheck` is the authoritative TS gate. This avoids a Next 16.4
  // child-process `tsc --showConfig` parsing issue in this workspace layout.
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;
