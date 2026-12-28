import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@voxforge/core", "opencc-js"],
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
