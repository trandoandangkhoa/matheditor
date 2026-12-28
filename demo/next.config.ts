import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// The trial site: plain files, no server. DEMO_BASE is where it lives on the host, such as "/ten-kho" on GitHub Pages.
const base = (process.env.DEMO_BASE ?? "").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "export",
  basePath: base,
  trailingSlash: true,
  env: { NEXT_PUBLIC_BASE: base },
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: join(dirname(fileURLToPath(import.meta.url)), "..") },
};

export default nextConfig;
