const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const sharp = require("sharp");
const store = require("./store");
const { useBlob } = require("./cloud");
const { materialize, pageWorkDir, pdfWorkPath, saveBytes } = require("./files");
const { renderPdfPage, countPdfPages, extractDigitalPage, groupDigitalLines } = require("./pdf-render");
const { preprocessPage } = require("./preprocess");
const { recognizeImage } = require("./ocr");
const { detectLayout, extractProductsFromPage } = require("./extract");
const { imageBoxToPdf } = require("./coords");

async function ocrColumns(imagePath, layout, pageDir, pageNumber) {
  const lines = [];
  let text = "";
  for (let i = 0; i < layout.columns.length; i += 1) {
    const col = layout.columns[i];
    const left = Math.max(0, Math.floor(col.x0 - 3));
    const width = Math.min(layout.width - left, Math.ceil(col.x1 - col.x0 + 6));
    const cropPath = path.join(
      pageDir,
      `page-${String(pageNumber).padStart(2, "0")}-col-${i + 1}.png`
    );
    await sharp(imagePath)
      .extract({ left, top: 0, width: Math.max(8, width), height: layout.height })
      .png()
      .toFile(cropPath);
    const ocr = await recognizeImage(cropPath, { psm: 4 });
    text += `${ocr.text || ""}\n`;
    for (const line of ocr.lines || []) {
      if (!line?.bbox) continue;
      lines.push({
        ...line,
        bbox: {
          x0: line.bbox.x0 + left,
          y0: line.bbox.y0,
          x1: line.bbox.x1 + left,
          y1: line.bbox.y1,
        },
      });
    }
  }
  return { text, lines };
}

const running = new Set();

async function localPdfPath(pdf) {
  const dest = pdfWorkPath(pdf.id);
  if (!useBlob() && pdf.file_path && fs.existsSync(pdf.file_path)) return pdf.file_path;
  return materialize(pdf.file_path, dest);
}

async function processNextPage(pdfId) {
  const pdf = await store.getPdf(pdfId);
  if (!pdf) throw new Error("PDF not found.");
  if (pdf.status === "ready" || pdf.status === "error") return pdf;
  if (running.has(pdfId)) return pdf;

  running.add(pdfId);
  try {
    const filePath = await localPdfPath(pdf);
    const pageDir = pageWorkDir(pdfId);
    fs.mkdirSync(pageDir, { recursive: true });

    let pageCount = Number(pdf.page_count) || 0;
    if (!pageCount) {
      await store.updatePdf(pdfId, {
        status: "processing",
        progress_message: "Rendering PDF pages…",
        error: null,
      });
      pageCount = await countPdfPages(filePath);
      await store.updatePdf(pdfId, { page_count: pageCount });
    }

    const pageNumber = (Number(pdf.progress_page) || 0) + 1;
    if (pageNumber > pageCount) {
      const products = await store.listProducts(pdfId);
      if (!products.length) throw new Error("No products were detected on this PDF.");
      await store.repairProducts(pdfId);
      await store.updatePdf(pdfId, {
        status: "ready",
        progress_page: pageCount,
        progress_message: `Finished. Extracted ${products.length} products.`,
        product_count: products.length,
      });
      return store.getPdf(pdfId);
    }

    await store.updatePdf(pdfId, {
      status: "processing",
      progress_page: pageNumber - 1,
      progress_message: `OCR page ${pageNumber} of ${pageCount}…`,
      error: null,
    });

    const page = await renderPdfPage(filePath, pageDir, pageNumber, 3);
    const imageBytes = fs.readFileSync(page.imagePath);
    const storedImage = await saveBytes(`pages/${pdfId}/page-${String(pageNumber).padStart(2, "0")}.png`, imageBytes, "image/png");

    await store.replacePage({
      pdf_id: pdfId,
      page_number: page.pageNumber,
      image_path: storedImage,
      render_width: page.renderWidth,
      render_height: page.renderHeight,
      pdf_width: page.pdfWidth,
      pdf_height: page.pdfHeight,
      rotation: page.rotation,
    });

    const preprocessed = path.join(pageDir, `page-${String(pageNumber).padStart(2, "0")}-ocr.png`);
    await preprocessPage(page.imagePath, preprocessed);
    const layout = await detectLayout(preprocessed);
    const digital = await extractDigitalPage(filePath, pageNumber, 3);
    const digitalLines = groupDigitalLines(digital.items, layout.columns);
    const digitalText = digitalLines.map((line) => line.text).join("\n");
    const ocr =
      digital.text.replace(/\s+/g, "").length >= 40
        ? { text: digitalText, lines: digitalLines }
        : await ocrColumns(preprocessed, layout, pageDir, pageNumber);
    if (!ocr.text || ocr.text.trim().length < 20) {
      throw new Error(`Page ${pageNumber} looks unreadable after OCR.`);
    }

    const digitalRich = digital.text.replace(/\s+/g, "").length >= 40;
    const extracted = extractProductsFromPage({
      ocr,
      layout,
      pageNumber,
      items: digitalRich ? digital.items : undefined,
    });

    const pageMeta = {
      renderWidth: page.renderWidth,
      renderHeight: page.renderHeight,
      pdfWidth: page.pdfWidth,
      pdfHeight: page.pdfHeight,
    };

    await store.deleteProductsForPage(pdfId, pageNumber);
    const rows = extracted.map((product) => {
      const pdfBox = imageBoxToPdf(product.quantityBox, pageMeta);
      return {
        id: crypto.randomUUID(),
        pdf_id: pdfId,
        product_code: product.productCode,
        product_name: product.productName,
        brand: product.brand,
        size_variant: product.sizeVariant,
        page_number: product.pageNumber,
        text_x: product.textBox.x,
        text_y: product.textBox.y,
        text_w: product.textBox.w,
        text_h: product.textBox.h,
        qty_x: product.quantityBox.x,
        qty_y: product.quantityBox.y,
        qty_w: product.quantityBox.w,
        qty_h: product.quantityBox.h,
        qty_pdf_x: pdfBox.x,
        qty_pdf_y: pdfBox.y,
        qty_pdf_w: pdfBox.w,
        qty_pdf_h: pdfBox.h,
        box_status: product.boxStatus,
        current_quantity: product.currentQuantity,
        search_text: product.searchText,
      };
    });
    await store.insertProducts(rows);

    const products = await store.listProducts(pdfId);
    const finished = pageNumber >= pageCount;
    if (finished && !products.length) throw new Error("No products were detected on this PDF.");
    if (finished) await store.repairProducts(pdfId);
    await store.updatePdf(pdfId, {
      status: finished ? "ready" : "processing",
      progress_page: pageNumber,
      progress_message: finished
        ? `Finished. Extracted ${products.length} products.`
        : `Finished page ${pageNumber} of ${pageCount}.`,
      product_count: products.length,
      error: null,
    });
    return store.getPdf(pdfId);
  } catch (error) {
    console.error("[process-pdf]", error);
    await store.updatePdf(pdfId, {
      status: "error",
      error: error.message || "OCR processing failed.",
      progress_message: error.message || "OCR processing failed.",
    });
    return store.getPdf(pdfId);
  } finally {
    running.delete(pdfId);
  }
}

async function processPdf(pdfId) {
  let pdf = await store.getPdf(pdfId);
  while (pdf && pdf.status !== "ready" && pdf.status !== "error") {
    pdf = await processNextPage(pdfId);
  }
  return pdf;
}

function startProcessing(pdfId) {
  setImmediate(() => {
    processPdf(pdfId).catch((error) => {
      console.error("[process-pdf] background", error);
    });
  });
}

module.exports = { processPdf, processNextPage, startProcessing };
