import type { NextConfig } from "next";

// Keep this small. Beginners will open it.
const nextConfig: NextConfig = {
  devIndicators: false, // no floating dev badge in the corner
  poweredByHeader: false,
  reactStrictMode: true,
  webpack: (config, { dev }) => {
    if (dev) {
      // the app saves to data/store.json constantly: don't recompile when it does
      config.watchOptions = { ...config.watchOptions, ignored: ["**/node_modules/**", "**/.git/**", "**/data/**", "**/dist/**", "**/docs/screenshots/**"] };
    }
    return config;
  },
};

export default nextConfig;
