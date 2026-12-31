import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // On the server, the PDF reader loads its worker from its own folder.
  serverExternalPackages: ["pdfjs-dist"],
  // Lets the development server send its scripts to pages opened through ngrok.
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app"],
};

export default nextConfig;
