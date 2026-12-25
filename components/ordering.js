"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  ImagePlus,
  LoaderCircle,
  Minus,
  Package,
  Pencil,
  Plus,
  ScanLine,
  Search,
  Table,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export const quantityFieldProps = {
  type: "text",
  inputMode: "numeric",
  pattern: "[0-9]*",
  autoComplete: "off",
  autoCorrect: "off",
  spellCheck: false,
  enterKeyHint: "done",
};

export function nextQuantityValue(current, next) {
  const raw = String(next || "");
  if (!raw) return { value: "", invalid: false };
  if (!/^\d+$/.test(raw)) return { value: current, invalid: true };
  return { value: raw.slice(0, 4), invalid: false };
}

export function formatDisplayQuantity(value) {
  const raw = String(value || "").trim();
  if (!raw || !/^\d+$/.test(raw)) return raw;
  const quantity = Number(raw);
  if (!Number.isInteger(quantity) || quantity < 1) return raw;
  return quantity < 10 ? String(quantity).padStart(2, "0") : String(quantity);
}

const HEADING_HEIGHT = 34;
const ROW_HEIGHT = 76;
const OVERSCAN = 8;

export function productMatchesQuery(product, query, heading) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  return [product.product_code, product.product_name, product.brand, heading, product.size_variant]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export function buildCatalogRows(products, headingById, query) {
  const groups = [];
  const byHeading = new Map();
  let matchCount = 0;
  for (const product of products) {
    const heading = String(headingById?.get(product.id) || product.brand || "Other products").trim() || "Other products";
    if (!productMatchesQuery(product, query, heading)) continue;
    matchCount += 1;
    if (!byHeading.has(heading)) {
      const group = { heading, products: [] };
      byHeading.set(heading, group);
      groups.push(group);
    }
    byHeading.get(heading).products.push(product);
  }
  const rows = [];
  for (const group of groups) {
    rows.push({ type: "heading", key: `heading-${group.heading}`, label: group.heading });
    for (const product of group.products) {
      rows.push({ type: "product", key: product.id, product, heading: group.heading });
    }
  }
  return { rows, matchCount };
}

export function QuantityStepper({ value, label, onChange, onCommit, disabled, compact = false, editable = true }) {
  const [focused, setFocused] = useState(false);
  const shown = !editable || !focused ? formatDisplayQuantity(value) : value || "";
  const current = Number(value) || 0;
  const atMax = current >= 9999;

  function apply(nextValue) {
    onChange(nextValue, false);
    onCommit?.(nextValue);
  }

  return (
    <div className={`qty-stepper${compact ? " is-compact" : ""}`}>
      <button
        type="button"
        aria-label={`Decrease quantity for ${label}`}
        disabled={disabled || current <= 0}
        onClick={() => apply(current <= 1 ? "" : String(current - 1))}
      >
        <Minus size={compact ? 14 : 18} aria-hidden="true" />
      </button>
      {editable ? (
        <input
          {...quantityFieldProps}
          value={shown}
          disabled={disabled}
          aria-label={`Quantity for ${label}`}
          placeholder=""
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onCommit?.(value || "");
          }}
          onChange={(event) => {
            const next = nextQuantityValue(value, event.target.value);
            onChange(next.value, next.invalid);
          }}
        />
      ) : (
        <span className="qty-stepper-value" aria-live="polite">
          {shown}
        </span>
      )}
      <button
        type="button"
        aria-label={`Increase quantity for ${label}`}
        disabled={disabled || atMax}
        onClick={() => apply(String(current + 1))}
      >
        <Plus size={compact ? 14 : 18} aria-hidden="true" />
      </button>
    </div>
  );
}

const ProductRow = memo(function ProductRow({ product, heading, value, onQuantityChange, onQuantityCommit }) {
  const label = product.product_code || product.product_name;
  return (
    <div className="product-row">
      <div className="product-copy">
        <p className="product-name">{product.product_name}</p>
        <p className="product-meta">
          {[product.product_code, product.size_variant, heading].filter(Boolean).join(" · ")}
        </p>
      </div>
      <QuantityStepper
        value={value || ""}
        label={label}
        onChange={(next, invalid) => onQuantityChange(product.id, next, invalid)}
        onCommit={() => onQuantityCommit(product.id)}
      />
    </div>
  );
});

export function VirtualCatalog({ rows, values, resetKey, emptyLabel, onQuantityChange, onQuantityCommit }) {
  const scrollerRef = useRef(null);
  const frameRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(520);
  const [rowHeights, setRowHeights] = useState({});

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const measure = () => setViewHeight(el.clientHeight || 520);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    setScrollTop(0);
    setRowHeights({});
  }, [resetKey]);

  const offsets = useMemo(() => {
    const next = new Array(rows.length + 1);
    next[0] = 0;
    for (let index = 0; index < rows.length; index += 1) {
      const fallback = rows[index].type === "heading" ? HEADING_HEIGHT : ROW_HEIGHT;
      next[index + 1] = next[index] + (rowHeights[rows[index].key] || fallback);
    }
    return next;
  }, [rows, rowHeights]);

  function rememberVisibleRowHeights() {
    const root = scrollerRef.current;
    if (!root) return;
    setRowHeights((current) => {
      let changed = false;
      const next = { ...current };
      root.querySelectorAll("[data-row-key]").forEach((node) => {
        const key = node.getAttribute("data-row-key");
        const height = Math.ceil(node.getBoundingClientRect().height);
        if (!key || !height || next[key] === height) return;
        next[key] = height;
        changed = true;
      });
      return changed ? next : current;
    });
  }

  useLayoutEffect(() => {
    rememberVisibleRowHeights();
  }, [rows, scrollTop, viewHeight]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return undefined;
    const observer = new ResizeObserver(() => rememberVisibleRowHeights());
    root.querySelectorAll("[data-row-key]").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [rows, scrollTop, viewHeight]);

  const totalHeight = offsets[rows.length] || 0;
  let start = 0;
  let end = rows.length;
  if (rows.length) {
    let low = 0;
    let high = rows.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (offsets[mid + 1] < scrollTop) low = mid + 1;
      else high = mid;
    }
    start = Math.max(0, low - OVERSCAN);
    const visibleBottom = scrollTop + viewHeight;
    end = low;
    while (end < rows.length && offsets[end] < visibleBottom) end += 1;
    end = Math.min(rows.length, end + OVERSCAN);
  }

  if (!rows.length) {
    return (
      <div className="catalog-empty" role="status">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div
      ref={scrollerRef}
      className="catalog-scroll"
      role="region"
      aria-label="Product catalogue"
      tabIndex={0}
      onScroll={(event) => {
        const top = event.currentTarget.scrollTop;
        if (frameRef.current) return;
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = 0;
          setScrollTop(top);
        });
      }}
    >
      <div className="catalog-spacer" style={{ height: totalHeight }}>
        {rows.slice(start, end).map((row, index) => {
          const rowIndex = start + index;
          const top = offsets[rowIndex];
          if (row.type === "heading") {
            return (
              <div
                key={row.key}
                className="brand-heading"
                data-row-key={row.key}
                style={{ transform: `translateY(${top}px)` }}
              >
                {row.label}
              </div>
            );
          }
          return (
            <div
              key={row.key}
              className="product-slot"
              data-row-key={row.key}
              style={{ transform: `translateY(${top}px)` }}
            >
              <ProductRow
                product={row.product}
                heading={row.heading}
                value={values[row.product.id] || ""}
                onQuantityChange={onQuantityChange}
                onQuantityCommit={onQuantityCommit}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BottomNav({ screen, orderCount, onChange }) {
  const items = [
    { id: "products", label: "Products", icon: Package },
    { id: "table", label: "Table", icon: Table },
    { id: "scan", label: "Scan", icon: ScanLine },
    { id: "order", label: "My Order", icon: ClipboardList },
    { id: "preview", label: "PDF Preview", icon: FileText },
  ];
  return (
    <div className="bottom-nav-shell">
      <nav className="bottom-nav" aria-label="Order sections">
        {items.map((item) => {
          const Icon = item.icon;
          const current = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={current ? "page" : undefined}
              onClick={() => onChange(item.id)}
            >
              <span className="nav-icon">
                <Icon size={20} aria-hidden="true" />
                {item.id === "order" && orderCount ? <span className="nav-badge">{orderCount > 99 ? "99+" : orderCount}</span> : null}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export function ScanCapture({
  ready,
  busy,
  photoPreview,
  photoPhase,
  ocrText,
  matches,
  searchResults,
  selected,
  quantity,
  error,
  photoInputRef,
  cameraInputRef,
  onPhoto,
  onSearchChange,
  searchValue,
  onSelect,
  onQuantityChange,
  onConfirm,
}) {
  const processing = photoPhase === "reading" || photoPhase === "finding";
  const searching = Boolean(searchValue.trim());
  const results = searching ? searchResults : matches;
  const best = searching ? null : matches[0] || null;
  const alternatives = searching ? searchResults : matches.slice(1);

  return (
    <section className="scan-screen">
      <div className="scan-actions">
        <label className={`scan-action ${!ready || processing ? "is-disabled" : ""}`}>
          <Camera size={22} aria-hidden="true" />
          <span>Take photo</span>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={!ready || processing}
            onChange={(event) => onPhoto(event.target.files?.[0])}
          />
        </label>
        <label className={`scan-action ${!ready || processing ? "is-disabled" : ""}`}>
          <ImagePlus size={22} aria-hidden="true" />
          <span>Upload image</span>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            disabled={!ready || processing}
            onChange={(event) => onPhoto(event.target.files?.[0])}
          />
        </label>
      </div>

      {photoPreview ? <img src={photoPreview} alt="Product to match" className="scan-preview" /> : null}

      {processing ? (
        <div className="status-panel" role="status" aria-live="polite">
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          <div>
            <p className="status-title">{photoPhase === "finding" ? "Finding the product…" : "Reading the product picture…"}</p>
            <p className="status-copy">OCR is matching this picture against the uploaded catalogue.</p>
          </div>
        </div>
      ) : null}

      {photoPhase === "found" && best ? (
        <div className="status-panel is-success" role="status">
          <Check size={20} aria-hidden="true" />
          <div>
            <p className="status-title">Best match</p>
            <p className="status-copy">
              {best.product_name}
              {best.product_code ? ` · ${best.product_code}` : ""}
            </p>
          </div>
        </div>
      ) : null}

      {photoPhase === "missing" ? (
        <div className="status-panel is-error" role="status">
          <p className="status-title">No product match</p>
          <p className="status-copy">{error || "Try another picture, or search by name, brand, or code."}</p>
        </div>
      ) : null}

      {ocrText ? <p className="ocr-text">Read from picture: {ocrText}</p> : null}

      <label className="search-field">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search name, brand, or code"
          aria-label="Search products by name, brand, or code"
          disabled={!ready}
        />
      </label>

      {results.length ? (
        <ul className="match-list">
          {best ? (
            <li>
              <MatchButton item={best} selected={selected?.id === best.id} featured onSelect={onSelect} />
            </li>
          ) : null}
          {(best ? alternatives : results).map((item) => (
            <li key={item.id}>
              <MatchButton
                item={item}
                selected={selected?.id === item.id}
                featured={false}
                searching={searching}
                onSelect={onSelect}
              />
            </li>
          ))}
        </ul>
      ) : searchValue.trim() ? (
        <p className="empty-copy">No products match that search.</p>
      ) : (
        <p className="empty-copy">Photograph a product, or search the catalogue to confirm a match.</p>
      )}

      {selected ? (
        <div className="confirm-panel">
          <p className="status-title">{selected.product_name}</p>
          <p className="status-copy">
            {[selected.product_code || "No code", selected.brand, `Page ${selected.page_number}`].filter(Boolean).join(" · ")}
          </p>
          <QuantityStepper
            value={quantity}
            label={selected.product_code || selected.product_name}
            onChange={(next, invalid) => onQuantityChange(next, invalid)}
          />
          <button type="button" className="primary-button" disabled={!quantity || busy} onClick={onConfirm}>
            Confirm product
          </button>
        </div>
      ) : null}
    </section>
  );
}

function MatchButton({ item, selected, featured, searching, onSelect }) {
  return (
    <button type="button" className={`match-button ${selected ? "is-selected" : ""}`} onClick={() => onSelect(item)}>
      {searching ? null : <span className="match-kicker">{featured ? "Best match" : "Alternative"}</span>}
      <span className="product-name">{item.product_name}</span>
      <span className="product-meta">
        {[item.product_code || "No code", item.brand, `Page ${item.page_number}`].filter(Boolean).join(" · ")}
      </span>
    </button>
  );
}

export function OrderSummary({
  order,
  editingId,
  editQty,
  onEditQty,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onRemove,
  onReviewPdf,
  onDownload,
  onGoTable,
  onGoScan,
  busy,
}) {
  const totalQuantity = order.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  return (
    <section className="order-screen">
      <div className="order-stats">
        <div>
          <p className="stat-value">{order.length}</p>
          <p className="stat-label">Selected products</p>
        </div>
        <div>
          <p className="stat-value">{totalQuantity}</p>
          <p className="stat-label">Total quantity</p>
        </div>
      </div>

      {order.length ? (
        <ul className="order-list">
          {order.map((item) => (
            <li key={item.id} className="order-line">
              <div className="product-copy">
                <p className="product-name">{item.product_name}</p>
                <p className="product-meta">
                  {[item.product_code || "No code", `Page ${item.page_number}`].join(" · ")}
                </p>
              </div>
              {editingId === item.id ? (
                <div className="order-edit">
                  <input
                    {...quantityFieldProps}
                    value={editQty}
                    aria-label={`Edit quantity for ${item.product_code || item.product_name}`}
                    onChange={(event) => onEditQty(event.target.value)}
                  />
                  <button type="button" className="text-button" onClick={() => onSaveEdit(item)}>
                    Save
                  </button>
                  <button type="button" className="text-button" onClick={onCancelEdit}>
                    Cancel
                  </button>
                </div>
              ) : (
                <p className="order-qty">{item.formatted_quantity}</p>
              )}
              <div className="order-actions">
                {editingId === item.id ? null : (
                  <button
                    type="button"
                    aria-label={`Edit quantity for ${item.product_code || item.product_name}`}
                    onClick={() => onStartEdit(item)}
                  >
                    <Pencil size={18} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${item.product_code || item.product_name}`}
                  onClick={() => onRemove(item)}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-order">
          <p className="empty-copy">No products in this order yet</p>
          <button type="button" className="primary-button" onClick={onGoTable}>Go to Table</button>
          <button type="button" className="secondary-button" onClick={onGoScan}>Scan</button>
        </div>
      )}

      {order.length ? (
        <div className="order-cta">
          <button type="button" className="secondary-button" disabled={busy} onClick={onReviewPdf}>
            <FileText size={18} aria-hidden="true" />
            Review PDF
          </button>
          <button type="button" className="primary-button" disabled={busy} onClick={onDownload}>
            <Download size={18} aria-hidden="true" />
            Download PDF
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function PreviewToolbar({ page, pageCount, zoom, onPrevious, onNext, onZoomIn, onZoomOut, showZoom = true }) {
  return (
    <div className="preview-toolbar">
      <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={onPrevious}>
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <p>
        Page {page} of {pageCount}
      </p>
      <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={onNext}>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
      {showZoom ? (
        <>
          <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={onZoomOut}>
            <ZoomOut size={20} aria-hidden="true" />
          </button>
          <p>{Math.round(zoom * 100)}%</p>
          <button type="button" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={onZoomIn}>
            <ZoomIn size={20} aria-hidden="true" />
          </button>
        </>
      ) : null}
    </div>
  );
}
