import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@twiggy/shared"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
