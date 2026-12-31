// Sent with every page. The browser then refuses whatever Pulsar does not use
// itself, so that a slip somewhere else does less harm.

const development = process.env.NODE_ENV === "development";

/** Files are uploaded to Supabase and read from there. */
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";

const POLICY: Record<string, string> = {
  "default-src": "'self'",
  // Next.js starts its pages with small scripts inside the page. The PDF reader
  // uses WebAssembly. Only the development server needs eval.
  "script-src": `'self' 'unsafe-inline' 'wasm-unsafe-eval'${development ? " 'unsafe-eval'" : ""}`,
  "style-src": "'self' 'unsafe-inline'",
  // A note can show a picture that was pasted from another site.
  "img-src": "'self' data: blob: https:" + (supabase && ` ${supabase}`),
  "font-src": "'self' data: blob:",
  "media-src": "'self' blob:",
  "worker-src": "'self' blob:",
  "connect-src": `'self' ${supabase}`.trim(),
  "object-src": "'none'",
  "base-uri": "'self'",
  "form-action": "'self'",
  // No other site can put Pulsar in a frame and trick you into pressing things.
  "frame-ancestors": "'none'",
};

export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: Object.entries(POLICY).map((rule) => rule.join(" ")).join("; ") },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), microphone=(self)" },
];
