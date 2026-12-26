const { getOrderHistory, getPdf, listOrderItems, listPages, listProducts, replaceOrderHistory } = require("./store");
const { productHeadings } = require("./product-headings");
const { isConfirmedHistory } = require("./order-history");

function presentHistory(record) {
  if (!record) return null;
  return {
    pdfId: record.header.pdf_id,
    pdfName: record.header.pdf_name,
    orderedAt: record.header.ordered_at,
    productCount: record.header.product_count,
    confirmed: Number(record.header.confirmed) || 0,
    items: record.items.map((item) => ({
      productId: item.product_id,
      productName: item.product_name,
      brand: item.brand || "Other products",
      size: item.size_variant || "",
      quantity: item.formatted_quantity,
      pageNumber: item.page_number,
    })),
  };
}

async function syncOrderHistory(pdfId) {
  const pdf = await getPdf(pdfId);
  if (!pdf) return presentHistory(await getOrderHistory(pdfId));
  const items = await listOrderItems(pdfId);
  if (!items.length) return presentHistory(await getOrderHistory(pdfId));

  const products = await listProducts(pdfId);
  const pages = await listPages(pdfId);
  const pageWidth = pages[0]?.pdf_width || pages[0]?.render_width;
  const headings = productHeadings(products, pageWidth);
  const orderedAt = items.reduce((latest, item) => (item.updated_at > latest ? item.updated_at : latest), items[0].updated_at);

  await replaceOrderHistory({
    pdfId,
    pdfName: pdf.original_name,
    orderedAt,
    items: items.map((item) => ({
      productId: item.id,
      productName: item.product_name,
      brand: headings.get(item.id) || item.brand || "Other products",
      size: item.size_variant || "",
      quantity: item.quantity,
      formattedQuantity: item.formatted_quantity,
      pageNumber: item.page_number,
    })),
  });
  return presentHistory(await getOrderHistory(pdfId));
}

async function readOrderHistory(pdfId) {
  const saved = presentHistory(await getOrderHistory(pdfId));
  return isConfirmedHistory(saved) ? saved : null;
}

module.exports = { syncOrderHistory, readOrderHistory };
