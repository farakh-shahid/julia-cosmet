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
        "./node_modules/tesseract.js/**/*",
        "./node_modules/tesseract.js-core/**/*",
      ],
      "/api/pdf/[id]/review-page/[page]": [
        "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
        "./node_modules/pdfjs-dist/standard_fonts/**/*",
      ],
      "/api/match": [
        "./node_modules/tesseract.js/**/*",
        "./node_modules/tesseract.js-core/**/*",
      ],
    },
  },
};

module.exports = nextConfig;
