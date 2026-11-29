import type { NextConfig } from "next";

// Live: https://minglos.in/ (GitHub Pages, custom domain), built with NEXT_PUBLIC_BASE_PATH="" in deploy.yml.
// Locally the site stays at /meetra/ so the dev server and the test servers keep working.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/meetra";

const nextConfig: NextConfig = {
  output: "export",          // plain static files → free hosting on GitHub Pages, no server to attack
  basePath,
  trailingSlash: true,       // /events/ → events/index.html, which GitHub Pages serves directly
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
