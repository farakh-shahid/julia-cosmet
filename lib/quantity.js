function parseQuantity(value) {
  if (value === null || value === undefined || value === "") {
    return { ok: false, error: "Enter a quantity." };
  }
  const raw = String(value).trim();
  if (!/^\d+$/.test(raw)) {
    return { ok: false, error: "Quantity must be a positive whole number." };
  }
  const quantity = Number(raw);
  if (!Number.isInteger(quantity) || quantity < 1) {
    return { ok: false, error: "Quantity must be a positive whole number." };
  }
  if (quantity > 9999) {
    return { ok: false, error: "Quantity is too large." };
  }
  return { ok: true, quantity, formatted: formatQuantity(quantity) };
}

function formatQuantity(quantity) {
  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error("Quantity must be a positive integer.");
  }
  return n < 10 ? String(n).padStart(2, "0") : String(n);
}

module.exports = { parseQuantity, formatQuantity };
