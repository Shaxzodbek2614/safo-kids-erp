import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["jspdf", "jspdf-autotable"],
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
    // A page visited in the last 30 s opens from the browser's memory.
    // Saving anything calls router.refresh(), which drops this cache.
    staleTimes: { dynamic: 30 },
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
