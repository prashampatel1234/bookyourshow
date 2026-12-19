import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel builds normally; the Docker image (self-hosting) needs a standalone server
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  images: {
    // TMDB and Google already serve sized images from their CDNs. Re-optimising
    // them through Next.js was slow (timeouts on large backdrops) and would burn
    // the Vercel free-tier image optimisation quota.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
      {
        // Google OAuth profile pictures
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
    // Allow quality 90 used in movie backdrop images
    qualities: [75, 90],
    // Standard responsive breakpoints
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },
};

export default nextConfig;
