const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();

function resolveDataDir() {
  const configured = process.env.JULIA_DATA_DIR;
  if (configured && configured.trim()) {
    return path.resolve(configured.trim());
  }
  if (process.env.VERCEL) return path.join("/tmp", "julia-cosmet");
  return path.join(ROOT, "data");
}

const DATA_DIR = resolveDataDir();
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const PAGE_DIR = path.join(DATA_DIR, "pages");
const PHOTO_DIR = path.join(DATA_DIR, "photos");
const EXPORT_DIR = path.join(DATA_DIR, "exports");
const DB_PATH = path.join(DATA_DIR, "orders.db");

function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOAD_DIR, PAGE_DIR, PHOTO_DIR, EXPORT_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

module.exports = {
  ROOT,
  DATA_DIR,
  UPLOAD_DIR,
  PAGE_DIR,
  PHOTO_DIR,
  EXPORT_DIR,
  DB_PATH,
  ensureDirs,
};
