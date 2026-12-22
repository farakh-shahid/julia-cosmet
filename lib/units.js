const COLLAPSED_FRACTIONAL_OZ = {
  35: "3.5",
  48: "4.8",
  55: "5.5",
  75: "7.5",
  85: "8.5",
  105: "10.5",
  125: "12.5",
  135: "13.5",
  175: "1.75",
  225: "2.25",
  338: "3.38",
};

const SIZE_TOKEN_END = "(?![A-Za-z0-9])";

function restoreCollapsedOz(text) {
  const collapsed = Object.keys(COLLAPSED_FRACTIONAL_OZ).join("|");
  return text.replace(new RegExp(`(?<![\\d.])(${collapsed})oz${SIZE_TOKEN_END}`, "gi"), (match, digits) => {
    const restored = COLLAPSED_FRACTIONAL_OZ[digits];
    return restored ? `${restored}oz` : match;
  });
}

function normalizeOzText(text) {
  let next = String(text || "");
  next = next.replace(/(\d)\.7\.5oz/gi, "$1.75oz");
  next = next.replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:[oO]0|0)[zZ]${SIZE_TOKEN_END}`, "gi"), "$1oz");
  next = next.replace(new RegExp(`(^|[^A-Za-z0-9])[tTlI]202${SIZE_TOKEN_END}`, "g"), "$112oz");
  next = next.replace(new RegExp(`(^|[^A-Za-z0-9])(\\d+(?:\\.\\d+)?)02${SIZE_TOKEN_END}`, "g"), "$1$2oz");
  next = next.replace(new RegExp(`(^|[^A-Za-z0-9])So0z${SIZE_TOKEN_END}`, "gi"), "$15oz");
  next = next.replace(new RegExp(`(^|[^A-Za-z0-9])4\\s+0oz${SIZE_TOKEN_END}`, "gi"), "$110oz");
  return restoreCollapsedOz(next);
}

function sizeFromName(name) {
  const match = String(name || "").match(/(\d+(?:\.\d+)?\s?(?:oz|ml|l|g|kg))(?![A-Za-z0-9])/i);
  return match ? match[0].replace(/\s+/g, "") : null;
}

function normalizeProductFields(product) {
  const product_name = normalizeOzText(product.product_name);
  const repairedSize = product.size_variant ? normalizeOzText(product.size_variant) : product.size_variant;
  const extracted = sizeFromName(product_name);
  const size_variant =
    extracted && (!repairedSize || /oz$/i.test(repairedSize) || /(?:0z|02|0oz)$/i.test(String(product.size_variant || "")))
      ? extracted
      : repairedSize;
  const search_text = normalizeOzText(product.search_text || "");
  return {
    ...product,
    product_name,
    size_variant,
    search_text,
  };
}

module.exports = { normalizeOzText, normalizeProductFields, sizeFromName };
