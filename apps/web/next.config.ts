// Same gotcha as apps/api/src/main.ts: `pnpm --filter @aetherintel/web dev`
// runs with cwd = apps/web, but the shared .env lives at the repo root.
// Next's own env loader only checks cwd, so NEXT_PUBLIC_* vars would
// otherwise silently stay undefined in local dev (docker-compose's
// per-service env_file: .env doesn't have this problem).
import { config } from "dotenv";
import path from "node:path";
config({ path: path.resolve(import.meta.dirname, "../../.env") });

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true
};

export default nextConfig;
