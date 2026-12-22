import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Se leen del disco al vuelo: hay que incluirlos en el paquete que se publica.
  outputFileTracingIncludes: { "/api/**": ["./data/sights/**/*"] },
  outputFileTracingExcludes: { "/**": ["./.cache/**/*", "./infra/**/*", "./docs/**/*", "./tests/**/*", "./subir-a-github/**/*"] },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()" },
    ],
  }],
};
export default config;
