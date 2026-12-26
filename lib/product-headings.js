function sheetColumns(products, pageWidth) {
  const threshold = Math.max(80, (pageWidth || 1000) * 0.08);
  const columns = [];
  const sorted = [...products].sort(
    (a, b) => (a.qty_x ?? a.text_x ?? 0) - (b.qty_x ?? b.text_x ?? 0) || (a.qty_y ?? a.text_y ?? 0) - (b.qty_y ?? b.text_y ?? 0)
  );
  for (const product of sorted) {
    const x = product.qty_x ?? product.text_x ?? 0;
    const column = columns.find((item) => Math.abs(item.x - x) <= threshold);
    if (column) column.products.push(product);
    else columns.push({ x, products: [product] });
  }
  for (const column of columns) {
    column.products.sort(
      (a, b) => (a.qty_y ?? a.text_y ?? 0) - (b.qty_y ?? b.text_y ?? 0) || String(a.product_name).localeCompare(String(b.product_name))
    );
  }
  return columns;
}

function productHeadings(products, pageWidth) {
  const headingById = new Map();
  const pageNumbers = [...new Set(products.map((product) => product.page_number))].sort((a, b) => a - b);
  let carry = "";
  for (const pageNumber of pageNumbers) {
    const columns = sheetColumns(
      products.filter((product) => product.page_number === pageNumber),
      pageWidth
    );
    for (const column of columns) {
      for (const product of column.products) {
        const brand = String(product.brand || "").trim();
        if (brand) carry = brand;
        headingById.set(product.id, brand || carry);
      }
    }
  }
  return headingById;
}

module.exports = { sheetColumns, productHeadings };
