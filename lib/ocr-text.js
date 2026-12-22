const STOP = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "more",
  "free",
  "new",
  "knows",
  "beauty",
  "skin",
  "dry",
  "repair",
  "moisture",
  "original",
  "rough",
  "softens",
  "suitable",
]);

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[0-9]+/, "").trim())
    .filter((word) => word.length >= 3 && !STOP.has(word) && /[a-z]/.test(word));
}

function tokensClose(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 5 && longer.length - shorter.length <= 2 && longer.startsWith(shorter)) {
    return true;
  }
  return false;
}

function usefulOcrText(text) {
  const words = tokenize(text);
  return [...new Set(words)].join(" ");
}

function extractBarcodeDigits(text) {
  const matches = String(text || "").match(/\d[\d\s-]{6,18}\d/g) || [];
  return [
    ...new Set(
      matches
        .map((value) => value.replace(/\D/g, ""))
        .filter((value) => value.length >= 8 && value.length <= 14)
    ),
  ];
}

module.exports = { tokenize, tokensClose, usefulOcrText, extractBarcodeDigits };
