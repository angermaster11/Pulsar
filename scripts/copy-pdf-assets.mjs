// Puts the parts of PDF.js that the browser loads on demand where Next.js
// serves them. Runs after npm install, so they always match the package.
import { cpSync, rmSync } from "node:fs";

const from = "node_modules/pdfjs-dist";
const to = "public/pdfjs";
rmSync(to, { recursive: true, force: true });
cpSync(`${from}/legacy/build/pdf.worker.min.mjs`, `${to}/pdf.worker.min.mjs`);
for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(`${from}/${folder}`, `${to}/${folder}`, { recursive: true });
}
