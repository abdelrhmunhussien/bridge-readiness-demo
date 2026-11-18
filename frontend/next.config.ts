import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permit the current proxied development origin without relaxing production.
  allowedDevOrigins: process.env.REPLIT_DEV_DOMAIN ? [process.env.REPLIT_DEV_DOMAIN] : [],
};

export default nextConfig;
