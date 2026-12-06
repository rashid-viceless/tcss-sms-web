
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  // Allow the development host used by your browser.
  allowedDevOrigins: ["172.23.224.1"],

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "yrdubvllxbleuwnsfnsp.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
