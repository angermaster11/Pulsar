import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security-headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
  // On the server, the PDF reader loads its worker from its own folder.
  serverExternalPackages: ["pdfjs-dist"],
  // The search model runs on this library, which Next.js leaves out of what it
  // sends to Vercel. Only the files for its servers: all of it is over the limit.
  outputFileTracingIncludes: {
    "/api/agent/**": [
      "./node_modules/onnxruntime-common/package.json",
      "./node_modules/onnxruntime-common/dist/cjs/*.{js,json}",
      "./node_modules/onnxruntime-node/package.json",
      "./node_modules/onnxruntime-node/dist/*.js",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/{onnxruntime_binding.node,libonnxruntime.so.1}",
    ],
  },
  // The model itself is downloaded there on first use.
  outputFileTracingExcludes: { "/*": ["./.models/**/*"] },
  // Lets the development server send its scripts to pages opened through ngrok.
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app"],
};

export default nextConfig;
