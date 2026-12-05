import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@holyfake/core", "@holyfake/client"],
  // The app moved under /app when the landing page took "/". Old links keep working.
  redirects: async () => [
    { source: "/markets/:path*", destination: "/app/markets/:path*", permanent: false },
    { source: "/positions", destination: "/app/positions", permanent: false },
  ],
};

export default config;
