const store = require("./store");

async function pdfStatus(id) {
  const pdf = await store.getPdf(id);
  if (!pdf) return null;
  if (pdf.status === "ready") await store.repairProducts(pdf.id);
  const pages = await store.listPages(id);
  return {
    id: pdf.id,
    name: pdf.original_name,
    status: pdf.status,
    pageCount: pdf.page_count,
    progressPage: pdf.progress_page,
    progressMessage: pdf.progress_message,
    productCount: pdf.product_count,
    error: pdf.error,
    pages,
  };
}

module.exports = { pdfStatus };
