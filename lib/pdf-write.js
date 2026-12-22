const fs = require("fs");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

async function writeQuantitiesToPdf({ sourcePath, outputPath, items }) {
  const bytes = fs.readFileSync(sourcePath);
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages = pdf.getPages();

  for (const item of items) {
    if (
      item.qty_pdf_x == null ||
      item.qty_pdf_y == null ||
      item.qty_pdf_w == null ||
      item.qty_pdf_h == null
    ) {
      throw new Error(
        `Quantity box is missing for ${item.product_name}. Select the box manually before export.`
      );
    }
    if (item.box_status === "uncertain" && !item.manual_position) {
      throw new Error(
        `Quantity box for ${item.product_name} is uncertain. Confirm the position on the preview first.`
      );
    }

    const pageIndex = item.page_number - 1;
    const page = pages[pageIndex];
    if (!page) {
      throw new Error(`Page ${item.page_number} is missing from the PDF.`);
    }

    const text = item.formatted_quantity;
    const boxW = item.qty_pdf_w;
    const boxH = item.qty_pdf_h;
    const fontSize = Math.max(6, Math.min(11, boxH * 0.62, boxW * 0.55));
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const x = item.qty_pdf_x + Math.max(1, (boxW - textWidth) / 2);
    const y = item.qty_pdf_y + Math.max(1, (boxH - fontSize) / 2);

    console.log(
      "[pdf-write] page=%s product=%s qty=%s pdfBox=(%s,%s,%s,%s) textAt=(%s,%s) size=%s",
      item.page_number,
      item.product_code || item.product_name,
      text,
      item.qty_pdf_x.toFixed(2),
      item.qty_pdf_y.toFixed(2),
      boxW.toFixed(2),
      boxH.toFixed(2),
      x.toFixed(2),
      y.toFixed(2),
      fontSize.toFixed(2)
    );

    page.drawRectangle({
      x: item.qty_pdf_x + 0.6,
      y: item.qty_pdf_y + 0.6,
      width: Math.max(1, boxW - 1.2),
      height: Math.max(1, boxH - 1.2),
      color: rgb(1, 1, 1),
    });
    page.drawText(text, {
      x,
      y,
      size: fontSize,
      font,
      color: rgb(0.05, 0.05, 0.05),
    });
  }

  const out = await pdf.save();
  fs.writeFileSync(outputPath, out);
  return outputPath;
}

module.exports = { writeQuantitiesToPdf };
