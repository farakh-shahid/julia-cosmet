const fs = require("fs");
const path = require("path");
const os = require("os");
const { useBlob } = require("./cloud");
const { UPLOAD_DIR, PAGE_DIR, PHOTO_DIR, EXPORT_DIR, ensureDirs } = require("./paths");

function workRoot() {
  if (process.env.VERCEL) return path.join(os.tmpdir(), "julia-cosmet");
  ensureDirs();
  return null;
}

function localPath(...parts) {
  const root = workRoot();
  if (root) {
    const full = path.join(root, ...parts);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    return full;
  }
  return path.join(...parts);
}

function isRemote(stored) {
  return /^https?:\/\//i.test(String(stored || ""));
}

async function blobApi() {
  return import("@vercel/blob");
}

async function saveBytes(key, bytes, contentType) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (!useBlob()) {
    const full = localPath(
      key.startsWith("uploads/")
        ? UPLOAD_DIR
        : key.startsWith("pages/")
          ? PAGE_DIR
          : key.startsWith("photos/")
            ? PHOTO_DIR
            : EXPORT_DIR,
      key.split("/").slice(1).join("/")
    );
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buffer);
    return full;
  }
  const { put } = await blobApi();
  const blob = await put(key, buffer, {
    access: "private",
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  return blob.url;
}

async function readBytes(stored) {
  if (!stored) throw new Error("File is missing.");
  if (!isRemote(stored)) return fs.readFileSync(stored);
  const { get } = await blobApi();
  const result = await get(stored, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error("Stored file was not found.");
  }
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

async function materialize(stored, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  if (!isRemote(stored)) {
    if (stored !== destPath) fs.copyFileSync(stored, destPath);
    return destPath;
  }
  const bytes = await readBytes(stored);
  fs.writeFileSync(destPath, bytes);
  return destPath;
}

async function removeStored(stored) {
  if (!stored) return;
  if (!isRemote(stored)) {
    if (fs.existsSync(stored)) fs.unlinkSync(stored);
    return;
  }
  const { del } = await blobApi();
  await del(stored);
}

function pdfWorkPath(pdfId) {
  if (!useBlob()) return path.join(UPLOAD_DIR, `${pdfId}.pdf`);
  return localPath("uploads", `${pdfId}.pdf`);
}

function pageWorkDir(pdfId) {
  if (!useBlob()) return path.join(PAGE_DIR, pdfId);
  return localPath("pages", pdfId);
}

function photoWorkPath(name) {
  if (!useBlob()) {
    ensureDirs();
    return path.join(PHOTO_DIR, name);
  }
  return localPath("photos", name);
}

function exportWorkPath(pdfId) {
  if (!useBlob()) return path.join(EXPORT_DIR, `${pdfId}-updated.pdf`);
  return localPath("exports", `${pdfId}-updated.pdf`);
}

module.exports = {
  isRemote,
  saveBytes,
  readBytes,
  materialize,
  removeStored,
  pdfWorkPath,
  pageWorkDir,
  photoWorkPath,
  exportWorkPath,
};
