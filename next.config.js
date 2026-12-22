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
  },
};

module.exports = nextConfig;
