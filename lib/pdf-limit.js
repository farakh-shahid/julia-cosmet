const MAX_PDF_BYTES = 30 * 1024 * 1024;
const MAX_PDF_LABEL = "30 MB";

function pdfLimitError(file) {
  const name = String(file?.name || "");
  const type = String(file?.type || "");
  if (!name.toLowerCase().endsWith(".pdf") && type !== "application/pdf") {
    return "Choose a PDF file.";
  }
  if (Number(file?.size) > MAX_PDF_BYTES) {
    return `PDF must be ${MAX_PDF_LABEL} or smaller.`;
  }
  return "";
}

module.exports = { MAX_PDF_BYTES, MAX_PDF_LABEL, pdfLimitError };
