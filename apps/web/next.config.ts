import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@stypeless/core", "opencc-js"],
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
