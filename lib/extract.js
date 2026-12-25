const { loadGrayRaw } = require("./preprocess");
const { normalizeOzText } = require("./units");

const CODE_RE = /^[A-Z]{1,5}[0-9O]{1,4}[A-Z0-9]{0,2}$/i;
const SIZE_RE =
  /(\d+(?:\.\d+)?\s?(?:oz|ml|l|g|kg|pcs|pc|pack|doz)\b)/i;
const FOOTER_RE =
  /(dec\s*20\d{2}|info@|camscanner|order form|must fill|a\/c\s*no|postcode|address:|beautystar)/i;

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function verticalScores(data, width, height, y0 = Math.floor(height * 0.1), y1 = Math.floor(height * 0.92)) {
  const scores = new Array(width).fill(0);
  const top = clamp(y0, 0, height - 1);
  const bottom = clamp(y1, top + 1, height);
  for (let y = top; y < bottom; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (data[row + x] < 140) scores[x] += 1;
    }
  }
  return { scores, span: Math.max(1, bottom - top) };
}

function findTableBand(data, width, height) {
  const scores = horizontalScores(data, width, height, width * 0.04, width * 0.96);
  const peaks = findHorizontalLines(scores, width * 0.55);
  if (peaks.length < 3) return null;
  return {
    y0: Math.max(0, peaks[0] - 4),
    y1: Math.min(height, peaks[peaks.length - 1] + 4),
  };
}

function findStrongVerticalLines(scores, span, width) {
  const minScore = span * 0.52;
  const peaks = [];
  for (let x = 2; x < width - 2; x += 1) {
    if (scores[x] < minScore) continue;
    if (scores[x] < scores[x - 1] || scores[x] < scores[x + 1]) continue;
    if (!peaks.length || x - peaks[peaks.length - 1] > 7) {
      peaks.push(x);
    } else if (scores[x] > scores[peaks[peaks.length - 1]]) {
      peaks[peaks.length - 1] = x;
    }
  }
  return peaks;
}

function horizontalScores(data, width, height, x0, x1) {
  const scores = new Array(height).fill(0);
  const left = clamp(Math.floor(x0), 0, width - 1);
  const right = clamp(Math.ceil(x1), 1, width);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let ink = 0;
    for (let x = left; x < right; x += 1) {
      if (data[row + x] < 140) ink += 1;
    }
    scores[y] = ink;
  }
  return scores;
}

function findHorizontalLines(scores, colWidth) {
  const minScore = colWidth * 0.42;
  const peaks = [];
  for (let y = 1; y < scores.length - 1; y += 1) {
    if (scores[y] < minScore) continue;
    if (scores[y] < scores[y - 1] || scores[y] < scores[y + 1]) continue;
    if (!peaks.length || y - peaks[peaks.length - 1] > 6) peaks.push(y);
    else if (scores[y] > scores[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = y;
  }
  return peaks;
}

function isNarrowGap(gap, width) {
  const minQty = Math.max(10, Math.round(width * 0.018));
  const maxQty = Math.max(minQty + 4, Math.round(width * 0.12));
  return gap >= minQty && gap <= maxQty;
}

function columnRowFill(data, width, height, x0, x1) {
  const left = clamp(Math.floor(x0 + 4), 0, width - 1);
  const right = clamp(Math.ceil(x1 - 4), left + 1, width);
  const top = clamp(Math.floor(height * 0.12), 0, height - 1);
  const bottom = clamp(Math.ceil(height * 0.9), top + 1, height);
  let filledRows = 0;
  let rows = 0;
  for (let y = top; y < bottom; y += 2) {
    let ink = 0;
    let total = 0;
    const row = y * width;
    for (let x = left; x < right; x += 1) {
      total += 1;
      if (data[row + x] < 140) ink += 1;
    }
    rows += 1;
    if (total && ink / total > 0.02) filledRows += 1;
  }
  return rows ? filledRows / rows : 0;
}

function gapFillsFromImage(data, width, height, vLines) {
  const fills = [];
  for (let i = 0; i < vLines.length - 1; i += 1) {
    fills.push(columnRowFill(data, width, height, vLines[i], vLines[i + 1]));
  }
  return fills;
}

function isValueColumn(gap, width) {
  return gap >= width * 0.03;
}

function pickQtyPair(current, next, fills, width) {
  const currentGap = current.right - current.left;
  const nextGap = next ? next.right - next.left : 0;
  if (
    !next ||
    Math.abs(next.left - current.right) > 2 ||
    !isValueColumn(currentGap, width) ||
    !isValueColumn(nextGap, width)
  ) {
    return { qty: current, price: null, skipNext: false };
  }
  const currentFill = fills?.[current.index];
  const nextFill = fills?.[next.index];
  const useNext =
    currentFill == null || nextFill == null ? true : nextFill + 0.08 < currentFill;
  if (useNext) return { qty: next, price: current, skipNext: true };
  return { qty: current, price: next, skipNext: true };
}

function detectColumns(vLines, width, fills) {
  if (vLines.length < 2) {
    return [
      {
        x0: Math.floor(width * 0.04),
        x1: Math.floor(width * 0.96),
        lines: vLines,
        qty: { x: Math.floor(width * 0.86), w: Math.floor(width * 0.08) },
      },
    ];
  }

  const qtyPairs = [];
  for (let i = 0; i < vLines.length - 1; i += 1) {
    if (isNarrowGap(vLines[i + 1] - vLines[i], width)) {
      qtyPairs.push({ left: vLines[i], right: vLines[i + 1], index: i });
    }
  }

  const columns = [];
  if (qtyPairs.length) {
    let cursor = vLines[0];
    for (let i = 0; i < qtyPairs.length; i += 1) {
      const pair = qtyPairs[i];
      if (pair.left <= cursor + 8) continue;
      const chosen = pickQtyPair(pair, qtyPairs[i + 1], fills, width);
      if (chosen.skipNext) i += 1;
      const qtyPair = chosen.qty;
      const brandSplit = vLines.find(
        (x) => x >= cursor + width * 0.08 && x <= qtyPair.left - width * 0.12
      );
      const itemStart = brandSplit || cursor;
      if (brandSplit) {
        columns.push({
          x0: cursor,
          x1: brandSplit,
          role: "brand",
          lines: vLines.filter((x) => x >= cursor - 2 && x <= brandSplit + 2),
          qty: null,
        });
      }
      columns.push({
        x0: itemStart,
        x1: chosen.price ? chosen.price.left : qtyPair.right,
        role: "item",
        lines: vLines.filter((x) => x >= itemStart - 2 && x <= qtyPair.right + 2),
        qty: { x: qtyPair.left, w: Math.max(8, qtyPair.right - qtyPair.left) },
      });
      if (chosen.price) {
        columns.push({
          x0: chosen.price.left,
          x1: chosen.price.right,
          role: "price",
          lines: vLines.filter((x) => x >= chosen.price.left - 2 && x <= chosen.price.right + 2),
          qty: null,
        });
      }
      cursor = qtyPair.right;
    }
  }

  if (!columns.length) {
    const x0 = vLines[0];
    const x1 = vLines[vLines.length - 1];
    const w = Math.max(12, Math.round((x1 - x0) * 0.12));
    columns.push({
      x0,
      x1,
      lines: vLines,
      qty: { x: x1 - w, w },
    });
  }

  return columns.filter(
    (col) => col.role === "brand" || col.role === "price" || col.x1 - col.x0 > width * 0.12
  );
}

function rowBandsFromLines(hLines, y0, y1) {
  const bands = [];
  const filtered = hLines.filter((y) => y >= y0 && y <= y1);
  const heights = [];
  for (let i = 0; i < filtered.length - 1; i += 1) {
    heights.push(filtered[i + 1] - filtered[i]);
  }
  const typical = median(heights.filter((h) => h >= 10 && h <= 90)) || 22;
  for (let i = 0; i < filtered.length - 1; i += 1) {
    const top = filtered[i];
    const bottom = filtered[i + 1];
    const h = bottom - top;
    if (h >= typical * 0.55 && h <= typical * 1.8) {
      bands.push({ y0: top, y1: bottom });
    }
  }
  return bands;
}

function nearestBand(bands, y) {
  let best = null;
  let bestDist = Infinity;
  for (const band of bands) {
    if (y >= band.y0 - 3 && y <= band.y1 + 3) return band;
    const mid = (band.y0 + band.y1) / 2;
    const dist = Math.abs(mid - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = band;
    }
  }
  return bestDist < 20 ? best : null;
}

function normalizeToken(token) {
  return String(token || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
}

function looksLikeCode(token) {
  const t = normalizeToken(token);
  if (t.length < 4 || t.length > 8) return false;
  if (!/[0-9]/.test(t)) return false;
  return /^[A-Z]{2,5}[0-9O]{2,4}[A-Z]?$/.test(t);
}

function extractSize(name) {
  const match = String(name || "").match(SIZE_RE);
  return match ? match[0].trim() : null;
}

function isBrandHeader(text, code) {
  if (code) return false;
  const clean = text.replace(/[^A-Za-z0-9 &/'+-]/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length < 3 || clean.length > 46) return false;
  if (extractSize(clean)) return false;
  const letters = clean.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3) return false;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return upper / letters.length >= 0.72;
}

function isJunkLine(text) {
  const t = text.trim();
  if (!t) return true;
  if (FOOTER_RE.test(t)) return true;
  if (/^\d{1,2}$/.test(t)) return true;
  if (/^page\s*\d+$/i.test(t)) return true;
  if (
    /^(product|item|qty|pcs|price|qty\s*\/\s*pcs|quantity|quantity ordered|cost|total|amount|size|description|extension|line total|category|sku#?|case qty|number of cases|code\s*\/\s*product)$/i.test(
      t
    )
  ) {
    return true;
  }
  if (/\b(qty|quantity)\b/i.test(t) && /\b(price|cost|total|amount|product|item|code|description)\b/i.test(t) && t.length < 48) {
    return true;
  }
  if (/^(subtotal|grand total|shipping|sales tax|buyer'?s name|account number|number of cases)\b/i.test(t)) return true;
  if (/\bqty\b/i.test(t) && /\b(rrp|ean|category|sigma)\b/i.test(t)) return true;
  if (/discount applies|offer valid|order minimum|to place an order|tele\/fax|traditional skincare|customer\.service@/i.test(t)) return true;
  if (/^(phone|fax|email)\s*:/i.test(t)) return true;
  if (/^\d+(?:\.\d{2})$/.test(t)) return true;
  return false;
}

function stripTrailingPrice(name) {
  return String(name || "")
    .replace(/\s+\$?\d+(?:\.\d{2})\s*$/, "")
    .trim();
}

function headerText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/[:.]+$/g, "")
    .trim();
}

function isQtyHeaderText(text) {
  return /^(qty|quantity|qnty|qty\s*\/\s*pcs|qty\s*pcs|quantity\s*ordered|qty\s*ordered|order\s*qty)$/i.test(
    headerText(text)
  );
}

function isMoneyHeaderText(text) {
  return /^(price|cost|amount|total|extension|rrp|ws|wholesale|retail|suggested|salon|line total|suggested retail|retail price)$/i.test(
    headerText(text)
  );
}

function itemsFromSource(items, ocr) {
  if (items && items.length) {
    return items.filter((item) => item && item.text && item.x0 != null && item.x1 != null);
  }
  const out = [];
  for (const line of ocr?.lines || []) {
    const words = (line.words || []).filter((word) => word?.bbox && word.text);
    if (words.length) {
      for (const word of words) {
        out.push({
          text: word.text,
          x0: word.bbox.x0,
          x1: word.bbox.x1,
          y0: word.bbox.y0,
          y1: word.bbox.y1,
        });
      }
    } else if (line?.bbox && line.text) {
      out.push({
        text: line.text,
        x0: line.bbox.x0,
        x1: line.bbox.x1,
        y0: line.bbox.y0,
        y1: line.bbox.y1,
      });
    }
  }
  return out;
}

function sameHeaderRow(a, b) {
  const ay = (a.y0 + a.y1) / 2;
  const by = (b.y0 + b.y1) / 2;
  return Math.abs(ay - by) <= Math.max(10, ((a.y1 - a.y0) + (b.y1 - b.y0)) * 0.6);
}

function mergeHeaderItems(items) {
  const sorted = [...items].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const merged = [];
  for (const item of sorted) {
    const prev = merged[merged.length - 1];
    const gap = prev ? item.x0 - prev.x1 : Infinity;
    const combined = prev ? headerText(`${prev.text} ${item.text}`) : "";
    if (
      prev &&
      sameHeaderRow(prev, item) &&
      gap >= -2 &&
      gap <= Math.max(18, (prev.y1 - prev.y0) * 1.4) &&
      (isQtyHeaderText(combined) || isMoneyHeaderText(combined))
    ) {
      prev.text = combined;
      prev.x1 = Math.max(prev.x1, item.x1);
      prev.y0 = Math.min(prev.y0, item.y0);
      prev.y1 = Math.max(prev.y1, item.y1);
    } else {
      merged.push({
        text: headerText(item.text),
        x0: item.x0,
        x1: item.x1,
        y0: item.y0,
        y1: item.y1,
      });
    }
  }
  return merged;
}

function findQtyHeaders(items) {
  return mergeHeaderItems(items || [])
    .filter((item) => isQtyHeaderText(item.text))
    .map((item) => ({
      text: headerText(item.text),
      x0: item.x0,
      x1: item.x1,
      y0: item.y0,
      y1: item.y1,
      cx: (item.x0 + item.x1) / 2,
      cy: (item.y0 + item.y1) / 2,
    }));
}

function qtyBoxForHeader(header, items, layout) {
  const vLines = layout.vLines || [];
  for (let i = 0; i < vLines.length - 1; i += 1) {
    const left = vLines[i];
    const right = vLines[i + 1];
    if (header.cx >= left - 2 && header.cx <= right + 2 && right - left <= layout.width * 0.22) {
      return { x: left, w: Math.max(8, right - left) };
    }
  }
  const money = mergeHeaderItems(items || [])
    .filter((item) => sameHeaderRow(item, header) && item.x0 >= header.x1 - 4 && isMoneyHeaderText(item.text))
    .sort((a, b) => a.x0 - b.x0)[0];
  const x = Math.max(0, header.x0 - 10);
  const right = money ? money.x0 - 6 : header.x1 + Math.max(36, header.x1 - header.x0);
  return { x, w: Math.max(24, right - x) };
}

function headerForLine(headers, line, column) {
  if (!headers.length) return null;
  const usable = headers.filter((header) => header.cx >= column.x0 - 8);
  const pool = usable.length ? usable : headers;
  const above = pool.filter((header) => header.y0 <= line.bbox.y0 + 6);
  const ranked = above.length ? above : pool;
  const topY = above.length ? Math.max(...ranked.map((header) => header.y0)) : null;
  const row = topY == null ? ranked : ranked.filter((header) => Math.abs(header.y0 - topY) < 24);
  const targetX = column.qty ? column.qty.x + column.qty.w / 2 : column.x1;
  return [...row].sort((a, b) => Math.abs(a.cx - targetX) - Math.abs(b.cx - targetX))[0] || null;
}

function qtyBandForLine(column, line, headers, items, layout) {
  const header = headerForLine(headers, line, column);
  if (!header) return column.qty;
  if (
    column.qty &&
    (layout.vLines || []).length >= 2 &&
    header.cx >= column.qty.x - 6 &&
    header.cx <= column.qty.x + column.qty.w + 6
  ) {
    return column.qty;
  }
  return qtyBoxForHeader(header, items, layout);
}

function brandColumnOf(columns) {
  return (columns || []).find((column) => column.role === "brand") || null;
}

function lineInColumn(line, column) {
  const cx = (line.bbox.x0 + line.bbox.x1) / 2;
  return cx >= column.x0 - 10 && cx <= column.x1 + 10;
}

function brandRangesFromColumn(column, lines, pageHeight) {
  const hLines = [...(column.hLines || [])]
    .filter((y) => y >= 0 && y <= pageHeight)
    .sort((a, b) => a - b);
  const cells = [];
  for (let i = 0; i < hLines.length - 1; i += 1) {
    const y0 = hLines[i];
    const y1 = hLines[i + 1];
    if (y1 - y0 >= 8) cells.push({ y0, y1, brand: "" });
  }

  const brandLines = (lines || [])
    .filter((line) => line?.bbox && lineInColumn(line, column))
    .sort((a, b) => a.bbox.y0 - b.bbox.y0);

  for (const line of brandLines) {
    const text = String(line.text || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text || isJunkLine(text)) continue;
    if (!isBrandHeader(text, null) && text.length > 60) continue;
    const cy = (line.bbox.y0 + line.bbox.y1) / 2;
    const cell = cells.find((entry) => cy >= entry.y0 - 4 && cy <= entry.y1 + 4);
    if (cell) cell.brand = cell.brand ? `${cell.brand} ${text}` : text;
    else cells.push({ y0: line.bbox.y0, y1: line.bbox.y1, brand: text });
  }

  return cells.filter((cell) => cell.brand);
}

function brandAtY(ranges, y) {
  const hit = ranges.find((range) => y >= range.y0 - 4 && y <= range.y1 + 4);
  if (hit) return hit.brand;
  let best = null;
  let bestDist = Infinity;
  for (const range of ranges) {
    const dist = y < range.y0 ? range.y0 - y : y > range.y1 ? y - range.y1 : 0;
    if (dist < bestDist) {
      bestDist = dist;
      best = range.brand;
    }
  }
  return bestDist < 80 ? best : null;
}

function lineColumn(line, columns) {
  const cx = (line.bbox.x0 + line.bbox.x1) / 2;
  for (const col of columns) {
    if (cx >= col.x0 - 10 && cx <= col.x1 + 10) return col;
  }
  let best = columns[0];
  let bestDist = Infinity;
  for (const col of columns) {
    const mid = (col.x0 + col.x1) / 2;
    const dist = Math.abs(cx - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = col;
    }
  }
  return best;
}

function parseLine(line) {
  const text = (line.text || "").replace(/\s+/g, " ").trim();
  const words = (line.words || []).map((w) => w.text).filter(Boolean);
  const tokens = (words.length ? words : text.split(" ")).flatMap((token) => String(token).split(/\s+/)).filter(Boolean);
  let code = null;
  let name = text;
  for (let i = 0; i < Math.min(tokens.length, 2); i += 1) {
    if (looksLikeCode(tokens[i])) {
      code = normalizeToken(tokens[i]).replace(/O/g, "0");
      name = text.replace(tokens[i], "").replace(/^[\s\[\|]+/, "").trim();
      break;
    }
  }
  name = normalizeOzText(name || text);
  return { text: normalizeOzText(text), code, name };
}

function boxInkRatio(data, width, height, box) {
  let ink = 0;
  let total = 0;
  const x0 = clamp(Math.floor(box.x + 1), 0, width - 1);
  const y0 = clamp(Math.floor(box.y + 1), 0, height - 1);
  const x1 = clamp(Math.ceil(box.x + box.w - 1), 1, width);
  const y1 = clamp(Math.ceil(box.y + box.h - 1), 1, height);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      total += 1;
      if (data[y * width + x] < 120) ink += 1;
    }
  }
  return total ? ink / total : 1;
}

async function detectLayout(imagePath) {
  const { data, width, height } = await loadGrayRaw(imagePath);
  let { scores, span } = verticalScores(data, width, height);
  let vLines = findStrongVerticalLines(scores, span, width);
  if (vLines.length < 2) {
    const band = findTableBand(data, width, height);
    if (band) {
      ({ scores, span } = verticalScores(data, width, height, band.y0, band.y1));
      vLines = findStrongVerticalLines(scores, span, width);
    }
  }
  const fills = gapFillsFromImage(data, width, height, vLines);
  const columns = detectColumns(vLines, width, fills).map((column) => {
    const hScores = horizontalScores(data, width, height, column.x0, column.x1);
    const hLines = findHorizontalLines(hScores, column.x1 - column.x0);
    return { ...column, hLines };
  });

  console.log(
    "[layout] image=%sx%s vLines=%j columns=%s",
    width,
    height,
    vLines,
    columns.length
  );

  return { data, width, height, columns, vLines };
}

function extractProductsFromPage({ ocr, layout, pageNumber, items }) {
  const products = [];
  const brandByColumn = new Map();
  const lines = (ocr.lines || [])
    .filter((line) => line && line.bbox && (line.text || "").trim())
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const brandColumn = brandColumnOf(layout.columns);
  const brandRanges = brandColumn ? brandRangesFromColumn(brandColumn, lines, layout.height) : [];
  const sourceItems = itemsFromSource(items, ocr);
  const qtyHeaders = findQtyHeaders(sourceItems);
  const firstHeaderY = qtyHeaders.length ? Math.min(...qtyHeaders.map((header) => header.y0)) : null;
  const sizedYs = lines
    .filter((line) => extractSize(line.text) || parseLine(line).code)
    .map((line) => line.bbox.y1);
  const tableBottom = sizedYs.length ? Math.max(...sizedYs) + 40 : null;

  for (const line of lines) {
    const parsed = parseLine(line);
    parsed.name = stripTrailingPrice(parsed.name);
    parsed.text = stripTrailingPrice(parsed.text);
    if (isJunkLine(parsed.text)) continue;

    const column = lineColumn(line, layout.columns);
    if (!column?.qty || column.role === "brand" || column.role === "price") continue;
    const colKey = `${Math.round(column.x0)}-${Math.round(column.x1)}`;

    if (!brandColumn && isBrandHeader(parsed.text, parsed.code)) {
      brandByColumn.set(colKey, parsed.text.replace(/\s+/g, " ").trim());
      continue;
    }

    const size = extractSize(parsed.name);
    const nameLetters = parsed.name.replace(SIZE_RE, "").replace(/[^A-Za-z]/g, "");
    if (!parsed.code && nameLetters.length < 3) continue;
    const belowQtyHeader = firstHeaderY != null && line.bbox.y0 >= firstHeaderY - 2;
    const insideTable = tableBottom == null || line.bbox.y0 <= tableBottom;
    if (!brandColumn && !parsed.code && !size && !(belowQtyHeader && insideTable && nameLetters.length >= 6)) continue;
    if (!parsed.name || parsed.name.length < 3) continue;

    const cy = (line.bbox.y0 + line.bbox.y1) / 2;
    const bands = rowBandsFromLines(column.hLines || [], 0, layout.height);
    const band = nearestBand(bands, cy);
    const qtyBand = qtyBandForLine(column, line, qtyHeaders, sourceItems, layout);
    if (!qtyBand) continue;
    let box;
    let boxStatus = "detected";

    if (band) {
      box = {
        x: qtyBand.x,
        y: band.y0,
        w: qtyBand.w,
        h: Math.max(10, band.y1 - band.y0),
      };
    } else {
      const pad = Math.max(2, Math.round((line.bbox.y1 - line.bbox.y0) * 0.2));
      box = {
        x: qtyBand.x,
        y: Math.max(0, line.bbox.y0 - pad),
        w: qtyBand.w,
        h: Math.max(12, line.bbox.y1 - line.bbox.y0 + pad * 2),
      };
      boxStatus = column.lines.length >= 2 ? "estimated" : "uncertain";
    }

    if (box.x < 0 || box.x + box.w > layout.width + 2) boxStatus = "uncertain";

    const ink = boxInkRatio(layout.data, layout.width, layout.height, box);
    if (ink > 0.62) boxStatus = "uncertain";

    const cyBrand = (line.bbox.y0 + line.bbox.y1) / 2;
    const brand = brandColumn ? brandAtY(brandRanges, cyBrand) : brandByColumn.get(colKey) || null;
    products.push({
      productCode: parsed.code,
      productName: parsed.name,
      brand,
      sizeVariant: size || extractSize(parsed.name),
      pageNumber,
      textBox: {
        x: line.bbox.x0,
        y: line.bbox.y0,
        w: Math.max(1, line.bbox.x1 - line.bbox.x0),
        h: Math.max(1, line.bbox.y1 - line.bbox.y0),
      },
      quantityBox: box,
      boxStatus,
      currentQuantity: null,
      searchText: [parsed.code, parsed.name, brand, size].filter(Boolean).join(" "),
    });
  }

  const deduped = [];
  const seen = new Set();
  for (const product of products) {
    const key = [
      product.pageNumber,
      product.productCode || "",
      product.productName.slice(0, 24).toLowerCase(),
      Math.round(product.textBox.y / 8),
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(product);
  }

  console.log("[extract] page=%s products=%s", pageNumber, deduped.length);
  return deduped;
}

module.exports = {
  detectLayout,
  extractProductsFromPage,
  looksLikeCode,
  extractSize,
  detectColumns,
  columnRowFill,
  findQtyHeaders,
};
