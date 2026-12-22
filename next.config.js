/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: [
      "better-sqlite3",
      "sharp",
      "tesseract.js",
      "pdfjs-dist",
      "@napi-rs/canvas",
      "@neondatabase/serverless",
      "@vercel/blob",
    ],
    outputFileTracingIncludes: {
      "/api/pdf/[id]/step": [
        "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
        "./node_modules/pdfjs-dist/standard_fonts/**/*",
      ],
    },
  },
};

module.exports = nextConfig;
