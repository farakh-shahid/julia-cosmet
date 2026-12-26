const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");

let fontsRegistered = false;

function standardFontPath(fileName) {
  const candidates = [
    path.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts", fileName),
    path.join(__dirname, "..", "node_modules", "pdfjs-dist", "standard_fonts", fileName),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function registerPdfFonts() {
  if (fontsRegistered) return;
  const fonts = [
    ["LiberationSans-Regular.ttf", "Helvetica"],
    ["LiberationSans-Bold.ttf", "Helvetica-Bold"],
    ["LiberationSans-Italic.ttf", "Helvetica-Oblique"],
    ["LiberationSans-BoldItalic.ttf", "Helvetica-BoldOblique"],
    ["LiberationSans-Regular.ttf", "Times-Roman"],
    ["LiberationSans-Bold.ttf", "Times-Bold"],
    ["LiberationSans-Italic.ttf", "Times-Italic"],
    ["LiberationSans-BoldItalic.ttf", "Times-BoldItalic"],
    ["LiberationSans-Regular.ttf", "Courier"],
    ["LiberationSans-Bold.ttf", "Courier-Bold"],
  ];
  for (const [file, family] of fonts) {
    const fullPath = standardFontPath(file);
    if (!fs.existsSync(fullPath)) continue;
    try {
      GlobalFonts.registerFromPath(fullPath, family);
    } catch (error) {
      console.error("[pdf-render] font", family, error.message);
    }
  }
  fontsRegistered = true;
}

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const workerPath = path.join(
    process.cwd(),
    "node_modules",
    "pdfjs-dist",
    "legacy",
    "build",
    "pdf.worker.mjs"
  );
  if (fs.existsSync(workerPath)) {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
  }
  return pdfjs;
}

async function openPdf(filePath, disableFontFace = false) {
  registerPdfFonts();
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(fs.readFileSync(filePath));
  const loadingTask = pdfjs.getDocument({
    data,
    disableWorker: true,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace,
  });
  return loadingTask.promise;
}

function darkPixelCount(context, width, height) {
  const data = context.getImageData(0, 0, width, height).data;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 180 || data[i + 1] < 180 || data[i + 2] < 180) dark += 1;
  }
  return dark;
}

async function renderPageCanvas(page, scale) {
  const rotation = page.rotate || 0;
  const viewport = page.getViewport({ scale, rotation });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({
    canvasContext: context,
    viewport,
  }).promise;
  return {
    canvas,
    rotation,
    dark: darkPixelCount(context, canvas.width, canvas.height),
    pdfWidth: page.getViewport({ scale: 1, rotation }).width,
    pdfHeight: page.getViewport({ scale: 1, rotation }).height,
  };
}

async function countPdfPages(filePath) {
  const pdf = await openPdf(filePath, true);
  return pdf.numPages;
}

async function stampQuantitiesOnImage(imagePath, rendered, items) {
  registerPdfFonts();
  const { loadImage } = require("@napi-rs/canvas");
  const image = await loadImage(imagePath);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  const scaleX = rendered.renderWidth / rendered.pdfWidth;
  const scaleY = rendered.renderHeight / rendered.pdfHeight;

  for (const item of items || []) {
    const text = String(item.formatted_quantity || "").trim();
    if (!text || item.qty_pdf_x == null || item.qty_pdf_y == null || item.qty_pdf_w == null || item.qty_pdf_h == null) continue;
    const x = item.qty_pdf_x * scaleX;
    const width = item.qty_pdf_w * scaleX;
    const height = item.qty_pdf_h * scaleY;
    const y = (rendered.pdfHeight - item.qty_pdf_y - item.qty_pdf_h) * scaleY;
    context.fillStyle = "#ffffff";
    context.fillRect(x + 1, y + 1, Math.max(1, width - 2), Math.max(1, height - 2));
    const fontSize = Math.max(9, Math.min(height * 0.62, width * 0.48));
    context.fillStyle = "#111111";
    context.font = `700 ${fontSize}px "Helvetica-Bold", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, x + width / 2, y + height / 2 + 0.5);
  }

  fs.writeFileSync(imagePath, canvas.toBuffer("image/png"));
  return imagePath;
}

async function renderPdfPage(filePath, outputDir, pageNumber, scale = 3) {
  fs.mkdirSync(outputDir, { recursive: true });
  const facedPdf = await openPdf(filePath, false);
  const pathPdf = await openPdf(filePath, true);
  const faced = await renderPageCanvas(await facedPdf.getPage(pageNumber), scale);
  const paths = await renderPageCanvas(await pathPdf.getPage(pageNumber), scale);
  const chosen = paths.dark > faced.dark ? paths : faced;
  const canvas = chosen.canvas;
  const rotation = chosen.rotation;
  const imagePath = path.join(outputDir, `page-${String(pageNumber).padStart(2, "0")}.png`);
  fs.writeFileSync(imagePath, canvas.toBuffer("image/png"));
  console.log(
    "[pdf-render] page=%s render=%sx%s pdf=%sx%s rotation=%s mode=%s ink=%s/%s",
    pageNumber,
    canvas.width,
    canvas.height,
    chosen.pdfWidth,
    chosen.pdfHeight,
    rotation,
    chosen === paths ? "glyph-paths" : "font-face",
    faced.dark,
    paths.dark
  );
  return {
    pageNumber,
    imagePath,
    renderWidth: canvas.width,
    renderHeight: canvas.height,
    pdfWidth: chosen.pdfWidth,
    pdfHeight: chosen.pdfHeight,
    rotation,
  };
}

async function renderPdfPages(filePath, outputDir, scale = 3) {
  const pageCount = await countPdfPages(filePath);
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    pages.push(await renderPdfPage(filePath, outputDir, pageNumber, scale));
  }
  return { pageCount, pages };
}

function groupItemsIntoLines(items) {
  const sorted = [...items].sort((a, b) => a.baseline - b.baseline || a.x0 - b.x0);
  const groups = [];
  for (const item of sorted) {
    const group = groups.find((entry) => Math.abs(entry.baseline - item.baseline) <= Math.max(4, item.y1 - item.y0) * 0.45);
    if (group) {
      group.items.push(item);
      group.baseline = (group.baseline * (group.items.length - 1) + item.baseline) / group.items.length;
    } else {
      groups.push({ baseline: item.baseline, items: [item] });
    }
  }
  return groups.map((group) => lineFromItems(group.items)).filter((line) => line.text);
}

function groupDigitalLines(items, columns) {
  const buckets = (columns || []).map(() => []);
  const outside = [];
  for (const item of items || []) {
    const cx = (item.x0 + item.x1) / 2;
    const index = (columns || []).findIndex((col) => cx >= col.x0 - 8 && cx <= col.x1 + 8);
    if (index >= 0) buckets[index].push(item);
    else outside.push(item);
  }
  const lines = [];
  for (const bucket of [...buckets, outside]) {
    lines.push(...groupItemsIntoLines(bucket));
  }
  return lines.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

function lineFromItems(items) {
  const sorted = [...items].sort((a, b) => a.x0 - b.x0);
  const text = sorted
    .map((item) => item.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    text,
    words: sorted.map((item) => ({ text: item.text })),
    bbox: {
      x0: Math.min(...sorted.map((item) => item.x0)),
      y0: Math.min(...sorted.map((item) => item.y0)),
      x1: Math.max(...sorted.map((item) => item.x1)),
      y1: Math.max(...sorted.map((item) => item.y1)),
    },
  };
}

async function extractDigitalPage(filePath, pageNumber, scale = 3) {
  const pdfjs = await loadPdfJs();
  const pdf = await openPdf(filePath);
  const page = await pdf.getPage(pageNumber);
  const rotation = page.rotate || 0;
  const viewport = page.getViewport({ scale, rotation });
  const content = await page.getTextContent();
  const items = [];

  for (const item of content.items || []) {
    const text = String(item.str || "").trim();
    if (!text) continue;
    const tx = pdfjs.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]));
    const width = Math.max(fontHeight * 0.4, (item.width || 0) * scale);
    const x = tx[4];
    const baseline = tx[5];
    items.push({
      text,
      x0: x,
      y0: baseline - fontHeight,
      x1: x + width,
      y1: baseline + fontHeight * 0.25,
      baseline,
    });
  }

  const lines = groupItemsIntoLines(items);
  const text = lines.map((line) => line.text).join("\n");
  console.log("[pdf-text] page=%s chars=%s lines=%s items=%s", pageNumber, text.replace(/\s+/g, "").length, lines.length, items.length);
  return { text, lines, items };
}

function imageBoxToPdf(box, page) {
  const scaleX = page.pdfWidth / page.renderWidth;
  const scaleY = page.pdfHeight / page.renderHeight;
  const pdfW = box.w * scaleX;
  const pdfH = box.h * scaleY;
  const pdfX = box.x * scaleX;
  const pdfY = page.pdfHeight - (box.y + box.h) * scaleY;
  return { x: pdfX, y: pdfY, w: pdfW, h: pdfH };
}

module.exports = {
  renderPdfPages,
  renderPdfPage,
  stampQuantitiesOnImage,
  standardFontPath,
  countPdfPages,
  imageBoxToPdf,
  openPdf,
  extractDigitalPage,
  groupDigitalLines,
};
