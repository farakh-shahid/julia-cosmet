const Fuse = require("fuse.js");
const { tokenize, tokensClose, usefulOcrText } = require("./ocr-text");
const { normalizeOzText } = require("./units");

function productHaystack(product) {
  return [product.product_code, product.product_name, product.brand, product.size_variant, product.search_text]
    .filter(Boolean)
    .join(" ");
}

function catalogVocabulary(products) {
  const vocab = new Set();
  for (const product of products) {
    for (const token of tokenize(productHaystack(product))) vocab.add(token);
  }
  return [...vocab];
}

function keepCatalogTokens(queryTokens, vocabulary) {
  return [...new Set(queryTokens.filter((query) => vocabulary.some((token) => tokensClose(query, token))))];
}

function documentFrequency(products, query) {
  let count = 0;
  for (const product of products) {
    const hay = tokenize(productHaystack(product));
    if (hay.some((token) => tokensClose(query, token))) count += 1;
  }
  return count;
}

function wantsJarOrCream(tokens) {
  return tokens.some((token) => token === "solid" || token === "jar" || tokensClose(token, "formula"));
}

function tokenScore(product, queryTokens, weights, intentTokens = queryTokens) {
  if (!queryTokens.length) return 0;
  const hay = tokenize(productHaystack(product));
  if (!hay.length) return 0;
  let score = 0;
  for (const query of queryTokens) {
    if (hay.some((token) => tokensClose(query, token))) {
      score += weights.get(query) || 1;
    }
  }
  const name = tokenize(product.product_name);
  if (wantsJarOrCream(intentTokens)) {
    if (name.includes("jar")) score += 6;
    else if (name.includes("cream")) score += 3;
    if (name.includes("lip") || name.includes("balm")) score -= 3;
    if (name.includes("lotion") || name.includes("oil") || name.includes("soap")) score -= 0.5;
  }
  if (queryTokens.includes("lotion") && name.includes("lotion")) score += 1.1;
  if (queryTokens.includes("soap") && name.includes("soap")) score += 1.1;
  return score;
}

function buildIndex(products) {
  return new Fuse(products, {
    includeScore: true,
    threshold: 0.5,
    ignoreLocation: true,
    minMatchCharLength: 2,
    keys: [
      { name: "product_code", weight: 0.3 },
      { name: "product_name", weight: 0.4 },
      { name: "brand", weight: 0.15 },
      { name: "size_variant", weight: 0.05 },
      { name: "search_text", weight: 0.2 },
    ],
  });
}

function searchProducts(products, query, limit = 8) {
  const raw = String(query || "").trim();
  if (!raw) return [];
  const cleaned = usefulOcrText(raw) || raw;
  const vocabulary = catalogVocabulary(products);
  const intentTokens = tokenize(cleaned);
  let queryTokens = keepCatalogTokens(intentTokens, vocabulary);
  const weights = new Map();
  for (const token of queryTokens) {
    const df = documentFrequency(products, token);
    weights.set(token, Math.log(1 + products.length / (1 + df)));
  }
  const searchQuery = queryTokens.join(" ") || cleaned;
  const fuse = buildIndex(products);
  const fuseHits = queryTokens.length ? fuse.search(searchQuery, { limit: Math.max(limit, 16) }) : [];
  const byId = new Map();
  const minHits = queryTokens.length >= 2 ? 2 : 1;

  function matchedTokenCount(product) {
    const hay = tokenize(productHaystack(product));
    return queryTokens.filter((query) => hay.some((token) => tokensClose(query, token))).length;
  }

  for (const item of fuseHits) {
    const overlap = tokenScore(item.item, queryTokens, weights, intentTokens);
    if (matchedTokenCount(item.item) < minHits) continue;
    byId.set(item.item.id, {
      ...item.item,
      score: item.score,
      tokenScore: overlap,
    });
  }

  for (const product of products) {
    const overlap = tokenScore(product, queryTokens, weights, intentTokens);
    if (matchedTokenCount(product) < minHits) continue;
    const existing = byId.get(product.id);
    if (existing) {
      existing.tokenScore = Math.max(existing.tokenScore || 0, overlap);
    } else {
      byId.set(product.id, {
        ...product,
        score: Math.max(0.05, 1 / (1 + overlap)),
        tokenScore: overlap,
      });
    }
  }

  const results = [...byId.values()]
    .sort((a, b) => (b.tokenScore || 0) - (a.tokenScore || 0) || (a.score || 1) - (b.score || 1))
    .slice(0, limit);

  console.log(
    "[match] query=%s cleaned=%s hits=%s",
    raw.slice(0, 120),
    cleaned.slice(0, 120),
    results.map((r) => `${r.product_code || ""} ${r.product_name} (${(r.tokenScore || 0).toFixed(2)})`).join(" | ")
  );
  return results;
}

function normalizeSearch(text) {
  return normalizeOzText(text)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9.]+/g, " ")
    .trim();
}

function queryHits(hay, query) {
  if (/^\d/.test(query)) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(hay);
  }
  return hay.includes(query);
}

function searchTokenHits(hay, token) {
  if (/^\d/.test(token)) return queryHits(hay, token);
  if (hay.includes(token)) return true;
  if (token.length < 5) return false;
  return hay.split(/\s+/).some((word) => tokensClose(token, word));
}

function searchManual(products, query, limit = 12) {
  const raw = String(query || "").trim();
  const q = normalizeSearch(raw);
  if (!q) return [];
  const compact = q.replace(/\s+/g, "");
  const tokens = q.split(/\s+/).filter((token) => token.length >= 2);
  const exactCodes = products.filter(
    (product) => normalizeSearch(product.product_code || "").replace(/\s+/g, "") === compact
  );
  if (exactCodes.length) {
    const results = exactCodes.slice(0, limit).map((product) => ({
      ...product,
      score: 0,
      manualScore: 100,
    }));
    console.log(
      "[search] exact code=%s hits=%s",
      raw,
      results.map((r) => `${r.product_code || ""} ${r.product_name}`).join(" | ")
    );
    return results;
  }
  const scored = [];

  for (const product of products) {
    const hay = normalizeSearch(productHaystack(product));
    const code = normalizeSearch(product.product_code || "").replace(/\s+/g, "");
    let score = 0;
    if (code && code === compact) score += 100;
    else if (code && compact.length >= 2 && code.startsWith(compact)) score += 70;
    if (queryHits(hay, q)) score += 40;
    let hits = 0;
    for (const token of tokens) {
      if (searchTokenHits(hay, token)) hits += 1;
    }
    if (tokens.length && hits === tokens.length) score += 20;
    else if (hits) score += hits * 6;
    if (score > 0) {
      scored.push({ ...product, score: 1 / (1 + score), manualScore: score });
    }
  }

  if (!scored.length) {
    const fuse = buildIndex(products);
    for (const item of fuse.search(raw, { limit })) {
      if ((item.score || 1) > 0.4) continue;
      scored.push({ ...item.item, score: item.score, manualScore: 1 - (item.score || 1) });
    }
  }

  const results = scored
    .sort((a, b) => (b.manualScore || 0) - (a.manualScore || 0) || (a.score || 1) - (b.score || 1))
    .slice(0, limit);

  console.log(
    "[search] query=%s hits=%s",
    raw.slice(0, 120),
    results.map((r) => `${r.product_code || ""} ${r.product_name}`).join(" | ")
  );
  return results;
}

module.exports = { searchProducts, searchManual };
