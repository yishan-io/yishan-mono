import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  // A static export has no image server; the screenshots in public/screens are sized and compressed already.
  images: { unoptimized: true },
};

export default nextConfig;
