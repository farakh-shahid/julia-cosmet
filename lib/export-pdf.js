const { getPdf, listExportItems } = require("./store");
const { materialize, pdfWorkPath, exportWorkPath } = require("./files");
const { writeQuantitiesToPdf } = require("./pdf-write");

function exportError(message, status, extra) {
  const error = new Error(message);
  error.status = status;
  if (extra) error.extra = extra;
  return error;
}

async function prepareExportPdf(pdfId) {
  const pdf = await getPdf(pdfId);
  if (!pdf) throw exportError("PDF not found.", 404);

  const items = await listExportItems(pdfId);
  if (!items.length) throw exportError("Add at least one product quantity first.", 400);

  const blocked = items.filter(
    (item) => item.qty_pdf_x == null || item.box_status === "uncertain" || item.qty_pdf_w == null
  );
  if (blocked.length) {
    throw exportError("Some quantity boxes are uncertain. Set them on the PDF preview before download.", 409, {
      products: blocked.map((item) => ({
        id: item.id,
        name: item.product_name,
        page: item.page_number,
      })),
    });
  }

  const sourcePath = await materialize(pdf.file_path, pdfWorkPath(pdfId));
  const outputPath = exportWorkPath(pdfId);
  await writeQuantitiesToPdf({
    sourcePath,
    outputPath,
    items: items.map((item) => ({
      ...item,
      manual_position: item.box_status === "manual" || item.box_status === "detected" || item.box_status === "estimated",
    })),
  });

  return { pdf, items, outputPath };
}

module.exports = { prepareExportPdf };
