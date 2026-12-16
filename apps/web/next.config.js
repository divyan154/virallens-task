/** @type {import('next').NextConfig} */
const INTERNAL = process.env.API_INTERNAL_URL || "http://localhost:4000";

const nextConfig = {
  output: "standalone",
  transpilePackages: ["@virallens/shared"],
  async rewrites() {
    return [
      { source: "/auth/:path*", destination: `${INTERNAL}/auth/:path*` },
      { source: "/api/:path*", destination: `${INTERNAL}/api/:path*` },
    ];
  },
};

module.exports = nextConfig;
