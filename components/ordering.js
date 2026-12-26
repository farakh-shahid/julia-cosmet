"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Download,
  FileText,
  ImagePlus,
  LoaderCircle,
  Mail,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  History,
  Menu,
  ScanLine,
  Search,
  Share2,
  Table,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  groupHistoryByDay,
  groupHistoryItems,
  historyDayNumber,
  historyDaySummary,
  historyMonthShort,
  historyRelativeAge,
  historyWeekdayDate,
} from "../lib/order-history";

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

const HEADING_HEIGHT = 44;
const ROW_HEIGHT = 84;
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
  const removes = current <= 1;

  function apply(nextValue) {
    onChange(nextValue, false);
    onCommit?.(nextValue);
  }

  return (
    <div className={`qty-stepper${compact ? " is-compact" : ""}`}>
      <button
        type="button"
        className="is-trash"
        aria-label={removes ? `Remove ${label}` : `Reduce quantity for ${label}`}
        disabled={disabled || current <= 0}
        onClick={() => apply(removes ? "" : String(current - 1))}
      >
        <Trash2 size={compact ? 16 : 18} aria-hidden="true" />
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

function cardProductName(product) {
  let name = String(product.product_name || "");
  name = name.replace(/\(\s*bonus\s*\)/gi, " ").replace(/\bbonus\b/gi, " ").replace(/\s+/g, " ").trim();
  const size = String(product.size_variant || "").trim();
  if (size && name.toLowerCase().endsWith(size.toLowerCase())) name = name.slice(0, -size.length).trim();
  return name
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (_, prefix, letter) => `${prefix}${letter.toUpperCase()}`);
}

function productIsBonus(product) {
  return /\bbonus\b/i.test(`${product.product_name || ""} ${product.size_variant || ""}`);
}

const ProductRow = memo(function ProductRow({ product, value, onQuantityChange, onQuantityCommit }) {
  const label = product.product_code || product.product_name;
  const inOrder = Number(value) > 0;

  return (
    <div className={`product-row${inOrder ? " is-in-order" : ""}`}>
      <div className="product-copy">
        <p className="product-name">
          <span className="product-name-phone">{product.product_name}</span>
          <span className="product-name-card">{cardProductName(product)}</span>
        </p>
        <p className="product-meta">
          {inOrder ? (
            <span className="in-order-pill">
              <Check size={12} aria-hidden="true" />
              In order
            </span>
          ) : null}
          {productIsBonus(product) ? <span className="bonus-pill">Bonus</span> : null}
          {product.size_variant ? <span className="meta-pill">{product.size_variant}</span> : null}
          {product.page_number ? <span className="meta-pill">Page {product.page_number}</span> : null}
        </p>
      </div>
      <QuantityStepper
        compact
        value={value || ""}
        label={label}
        onChange={(next, invalid) => onQuantityChange(product.id, next, invalid)}
        onCommit={() => onQuantityCommit(product.id)}
      />
    </div>
  );
});

function catalogRange(scrollTop, viewHeight, offsets, count) {
  if (!count) return { start: 0, end: 0 };
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (offsets[mid + 1] < scrollTop) low = mid + 1;
    else high = mid;
  }
  const start = Math.max(0, low - OVERSCAN);
  const visibleBottom = scrollTop + viewHeight;
  let end = low;
  while (end < count && offsets[end] < visibleBottom) end += 1;
  end = Math.min(count, end + OVERSCAN);
  return { start, end };
}

export function VirtualCatalog({ rows, statRows, values, resetKey, emptyLabel, onQuantityChange, onQuantityCommit }) {
  const scrollerRef = useRef(null);
  const frameRef = useRef(0);
  const offsetsRef = useRef([0]);
  const viewHeightRef = useRef(520);
  const [viewHeight, setViewHeight] = useState(520);
  const [rowHeights, setRowHeights] = useState({});
  const [range, setRange] = useState({ start: 0, end: 24 });
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [columns, setColumns] = useState(1);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const measure = () => {
      setViewHeight(el.clientHeight || 520);
      const pairAt = window.matchMedia("(min-width: 768px)").matches ? 520 : 640;
      setColumns(el.clientWidth >= pairAt ? 2 : 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    setRowHeights({});
    setRange({ start: 0, end: 24 });
  }, [resetKey, columns]);

  const visibleRows = useMemo(() => {
    const openRows = collapsed.size
      ? rows.filter((row) => row.type === "heading" || !collapsed.has(row.heading))
      : rows;
    if (columns < 2) return openRows;
    const paired = [];
    let pending = [];
    const flush = () => {
      for (let index = 0; index < pending.length; index += 2) {
        const left = pending[index];
        const right = pending[index + 1] || null;
        paired.push({
          type: "pair",
          key: `pair-${left.key}`,
          heading: left.heading,
          left,
          right,
        });
      }
      pending = [];
    };
    for (const row of openRows) {
      if (row.type === "heading") {
        flush();
        paired.push(row);
      } else {
        pending.push(row);
      }
    }
    flush();
    return paired;
  }, [rows, collapsed, columns]);

  const groupStats = useMemo(() => {
    const stats = new Map();
    for (const row of statRows || rows) {
      if (row.type !== "product") continue;
      const current = stats.get(row.heading) || { total: 0, inOrder: 0 };
      current.total += 1;
      if (Number(values?.[row.product.id]) > 0) current.inOrder += 1;
      stats.set(row.heading, current);
    }
    return stats;
  }, [rows, statRows, values]);

  const offsets = useMemo(() => {
    const next = new Array(visibleRows.length + 1);
    next[0] = 0;
    for (let index = 0; index < visibleRows.length; index += 1) {
      const fallback = visibleRows[index].type === "heading" ? HEADING_HEIGHT : ROW_HEIGHT;
      next[index + 1] = next[index] + (rowHeights[visibleRows[index].key] || fallback);
    }
    return next;
  }, [visibleRows, rowHeights]);
  offsetsRef.current = offsets;
  viewHeightRef.current = viewHeight;

  function syncRange(top = scrollerRef.current?.scrollTop || 0) {
    const next = catalogRange(top, viewHeightRef.current, offsetsRef.current, visibleRows.length);
    setRange((current) => (current.start === next.start && current.end === next.end ? current : next));
  }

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
    syncRange();
  }, [visibleRows, viewHeight, rowHeights]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return undefined;
    const observer = new ResizeObserver(() => rememberVisibleRowHeights());
    root.querySelectorAll("[data-row-key]").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [visibleRows, viewHeight, range.start, range.end]);

  const totalHeight = offsets[visibleRows.length] || 0;
  const start = Math.min(range.start, visibleRows.length);
  const end = Math.min(Math.max(range.end, start), visibleRows.length);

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
          syncRange(top);
        });
      }}
    >
      <div className="catalog-spacer" style={{ height: totalHeight }}>
        {visibleRows.slice(start, end).map((row, index) => {
          const rowIndex = start + index;
          const top = offsets[rowIndex];
          const tone = categoryTone(row.type === "heading" ? row.label : row.heading);
          if (row.type === "heading") {
            const stats = groupStats.get(row.label) || { total: 0, inOrder: 0 };
            const isCollapsed = collapsed.has(row.label);
            return (
              <button
                key={row.key}
                type="button"
                className="brand-heading"
                data-row-key={row.key}
                aria-expanded={!isCollapsed}
                style={{ transform: `translateY(${top}px)` }}
                onClick={() => {
                  setCollapsed((current) => {
                    const next = new Set(current);
                    if (next.has(row.label)) next.delete(row.label);
                    else next.add(row.label);
                    return next;
                  });
                }}
              >
                <span className="brand-dot" style={{ background: tone.mark }} />
                <span className="brand-name">{row.label}</span>
                <span className="brand-count">
                  {stats.inOrder} of {stats.total} in order
                </span>
                <ChevronDown size={18} aria-hidden="true" className={isCollapsed ? "is-collapsed" : ""} />
              </button>
            );
          }
          const previous = visibleRows[rowIndex - 1];
          const next = visibleRows[rowIndex + 1];
          const first = !previous || previous.type === "heading";
          const last = !next || next.type === "heading";
          if (row.type !== "pair") {
            return (
              <div
                key={row.key}
                className={`product-slot${first ? " is-first" : ""}${last ? " is-last" : ""}`}
                data-row-key={row.key}
                style={{
                  transform: `translateY(${top}px)`,
                  "--brand": tone.mark,
                  "--brand-bg": tone.bg,
                }}
              >
                <ProductRow
                  product={row.product}
                  value={values[row.product.id] || ""}
                  onQuantityChange={onQuantityChange}
                  onQuantityCommit={onQuantityCommit}
                />
              </div>
            );
          }
          return (
            <div
              key={row.key}
              className={`product-pair${first ? " is-first" : ""}${last ? " is-last" : ""}`}
              data-row-key={row.key}
              style={{
                transform: `translateY(${top}px)`,
                "--brand": tone.mark,
                "--brand-bg": tone.bg,
              }}
            >
              {[row.left, row.right].filter(Boolean).map((cell) => (
                <div key={cell.key} className={`product-slot is-paired${first ? " is-first" : ""}${last ? " is-last" : ""}`}>
                  <ProductRow
                    product={cell.product}
                    value={values[cell.product.id] || ""}
                    onQuantityChange={onQuantityChange}
                    onQuantityCommit={onQuantityCommit}
                  />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const NAV_ITEMS = [
  { id: "products", label: "Products", railLabel: "Products", icon: Package },
  { id: "table", label: "Table", railLabel: "Table", icon: Table },
  { id: "scan", label: "Scan", railLabel: "Scan", icon: ScanLine },
  { id: "order", label: "My Order", railLabel: "My order", icon: ClipboardList },
  { id: "preview", label: "PDF Preview", phoneLabel: "PDF", railLabel: "PDF preview", icon: FileText },
  { id: "history", label: "History", railLabel: "History", icon: History },
];

const PHONE_BOTTOM_NAV_ITEMS = NAV_ITEMS.filter((item) => item.id !== "scan" && item.id !== "history");
const PHONE_DRAWER_NAV_ITEMS = NAV_ITEMS.filter((item) => item.id === "scan" || item.id === "history");

export function BottomNav({ screen, orderCount, onChange }) {
  const previousCount = useRef(orderCount);
  const [badgeBounce, setBadgeBounce] = useState(false);

  useEffect(() => {
    if (orderCount < previousCount.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setBadgeBounce(true);
      const timer = window.setTimeout(() => setBadgeBounce(false), 320);
      previousCount.current = orderCount;
      return () => window.clearTimeout(timer);
    }
    previousCount.current = orderCount;
    return undefined;
  }, [orderCount]);

  const items = PHONE_BOTTOM_NAV_ITEMS;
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
                {item.id === "order" && orderCount ? <span className={`nav-badge${badgeBounce ? " is-bounce" : ""}`}>{orderCount > 99 ? "99+" : orderCount}</span> : null}
              </span>
              <span>{item.phoneLabel || item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export function PhoneMenuButton({ open, onClick }) {
  return (
    <button
      type="button"
      className="header-icon phone-menu-toggle"
      aria-label={open ? "Close menu" : "Open menu"}
      aria-expanded={open}
      aria-controls="phone-nav-drawer"
      onClick={onClick}
    >
      <Menu size={20} aria-hidden="true" />
    </button>
  );
}

const PHONE_DRAWER_COPY = {
  scan: "Find a product with the camera",
  history: "Past orders by date",
};

export function PhoneNavDrawer({ open, screen, locked = false, pdf = null, catalogCount = 0, onChange, onClose }) {
  const dialogRef = useRef(null);
  const sheetRef = useRef(null);
  const closeTimerRef = useRef(0);
  const pickTimerRef = useRef(0);
  const dragRef = useRef({ active: false, startX: 0, dx: 0, startT: 0 });
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    window.clearTimeout(closeTimerRef.current);

    if (open) {
      setClosing(false);
      if (!dialog.open) dialog.showModal();
      document.body.classList.remove("menu-closing");
      if (prefersReducedMotion()) {
        setEntered(true);
        document.body.classList.add("menu-open");
      } else {
        const frame = window.requestAnimationFrame(() => {
          setEntered(true);
          document.body.classList.add("menu-open");
        });
        return () => window.cancelAnimationFrame(frame);
      }
      return undefined;
    }

    document.body.classList.remove("menu-open");

    if (!dialog.open) {
      setEntered(false);
      setClosing(false);
      document.body.classList.remove("menu-closing");
      return undefined;
    }

    if (prefersReducedMotion()) {
      dialog.close();
      setEntered(false);
      setClosing(false);
      document.body.classList.remove("menu-closing");
      return undefined;
    }

    setClosing(true);
    document.body.classList.add("menu-closing");
    closeTimerRef.current = window.setTimeout(() => {
      if (dialog.open) dialog.close();
      setEntered(false);
      setClosing(false);
      document.body.classList.remove("menu-closing");
    }, 300);

    return () => window.clearTimeout(closeTimerRef.current);
  }, [open]);

  useEffect(() => () => {
    window.clearTimeout(closeTimerRef.current);
    window.clearTimeout(pickTimerRef.current);
    document.body.classList.remove("menu-open", "menu-closing", "dragging");
  }, []);

  useEffect(() => {
    if (!open || !entered) return undefined;
    const sheet = sheetRef.current;
    const current = sheet?.querySelector('[aria-current="page"]');
    const closeBtn = sheet?.querySelector(".phone-nav-close");
    const timer = window.setTimeout(() => (current || closeBtn)?.focus(), prefersReducedMotion() ? 0 : 80);
    return () => window.clearTimeout(timer);
  }, [open, entered]);

  function resetDragStyles() {
    const sheet = sheetRef.current;
    if (sheet) sheet.style.transform = "";
    const dialog = dialogRef.current;
    if (dialog) dialog.style.removeProperty("--scrim-opacity");
    document.body.classList.remove("dragging");
    setDragging(false);
  }

  function onSheetPointerDown(event) {
    if (event.pointerType === "mouse" || !open) return;
    dragRef.current = { active: true, startX: event.clientX, dx: 0, startT: Date.now() };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onSheetPointerMove(event) {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.dx = Math.min(0, event.clientX - drag.startX);
    if (drag.dx >= -6) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    setDragging(true);
    document.body.classList.add("dragging");
    sheet.style.transform = `translateX(${drag.dx}px)`;
    const progress = Math.min(1, -drag.dx / sheet.offsetWidth);
    dialogRef.current?.style.setProperty("--scrim-opacity", String(1 - progress));
  }

  function onSheetPointerUp() {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;
    const sheet = sheetRef.current;
    const width = sheet?.offsetWidth || 1;
    const elapsed = Math.max(1, Date.now() - drag.startT);
    const fast = drag.dx / elapsed < -0.5;
    const shouldClose = drag.dx < -width * 0.3 || fast;
    resetDragStyles();
    if (shouldClose) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      id="phone-nav-drawer"
      className={`phone-nav-drawer${entered ? " is-entered" : ""}${closing ? " is-closing" : ""}${dragging ? " is-dragging" : ""}`}
      aria-label="More pages"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="phone-nav-sheet"
        onPointerDown={onSheetPointerDown}
        onPointerMove={onSheetPointerMove}
        onPointerUp={onSheetPointerUp}
        onPointerCancel={onSheetPointerUp}
      >
        <div className="phone-nav-head">
          <span className="phone-nav-logo" aria-hidden="true">MU</span>
          <div className="phone-nav-title">
            <strong>Julia Cosmet</strong>
            <span>Order sheet</span>
          </div>
          <button type="button" className="phone-nav-close" aria-label="Close menu" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="phone-nav-label">More</p>
        <nav className="phone-nav-links" aria-label="More order sections">
          {PHONE_DRAWER_NAV_ITEMS.map((item, index) => {
            const Icon = item.icon;
            const current = screen === item.id;
            const disabled = locked && item.id !== "history";
            return (
              <button
                key={item.id}
                type="button"
                className="phone-nav-item"
                style={{ "--d": `${0.1 + index * 0.06}s` }}
                aria-current={current ? "page" : undefined}
                disabled={disabled}
                onClick={() => {
                  onChange(item.id);
                  window.clearTimeout(pickTimerRef.current);
                  pickTimerRef.current = window.setTimeout(onClose, prefersReducedMotion() ? 0 : 160);
                }}
              >
                <span className="phone-nav-ico">
                  <Icon size={21} aria-hidden="true" />
                </span>
                <span>
                  <b>{item.label}</b>
                  <small>{PHONE_DRAWER_COPY[item.id]}</small>
                </span>
              </button>
            );
          })}
        </nav>
        <div className="phone-nav-foot">
          {pdf ? (
            <div className="phone-nav-file">
              <FileText size={22} aria-hidden="true" />
              <div>
                <b>{pdf.name}</b>
                <span>
                  {pdf.pageCount} {pdf.pageCount === 1 ? "page" : "pages"}
                  {catalogCount ? ` · ${catalogCount} products` : ""}
                </span>
              </div>
            </div>
          ) : null}
          <p className="phone-nav-credit">Designed by Muhammad Usama</p>
        </div>
      </div>
    </dialog>
  );
}

export function SideNav({
  screen,
  orderCount,
  onChange,
  collapsed,
  onToggle,
  layout,
  pdf,
  catalogCount,
  onViewPdf,
  onChangeCatalogue,
  onChoosePdf,
  locked = false,
}) {
  const items = NAV_ITEMS;
  return (
    <aside className={`side-nav${collapsed ? " is-collapsed" : ""}${locked ? " is-locked" : ""}`} aria-label="Order sections">
      <div className="side-nav-top">
        <div className="side-nav-brand">
          <span className="side-nav-mark" aria-hidden="true">MU</span>
          <div className="side-nav-brand-copy">
            <strong>Julia Cosmet</strong>
            <span>Order sheet</span>
          </div>
        </div>
        <button
          type="button"
          className="side-nav-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          onClick={onToggle}
        >
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
        </button>
      </div>
      <nav className="side-nav-links">
        {items.map((item) => {
          const Icon = item.icon;
          const current = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={current && (!locked || item.id === "history") ? "page" : undefined}
              aria-label={item.railLabel}
              disabled={locked && item.id !== "history"}
              onClick={() => onChange(item.id)}
            >
              <span className="nav-icon">
                <Icon size={20} aria-hidden="true" />
                {item.id === "order" && orderCount ? <span className="nav-badge">{orderCount > 99 ? "99+" : orderCount}</span> : null}
              </span>
              <span>{item.railLabel}</span>
            </button>
          );
        })}
      </nav>
      {pdf ? (
        <div className="side-nav-file">
          <p>{pdf.name}</p>
          <span>
            {pdf.pageCount} {pdf.pageCount === 1 ? "page" : "pages"}
            {catalogCount ? ` · ${catalogCount} products` : ""}
          </span>
          <div>
            <button type="button" onClick={onViewPdf}>View PDF</button>
            <button type="button" onClick={onChangeCatalogue}>Change</button>
          </div>
        </div>
      ) : (
        <div className="side-nav-file side-nav-empty">
          <p>No order sheet yet</p>
          <span>Upload a PDF to unlock the pages above.</span>
          <button type="button" className="side-nav-choose" onClick={onChoosePdf}>Choose PDF</button>
        </div>
      )}
    </aside>
  );
}

export function OrderRail({
  screen,
  pdf,
  previewPage,
  order,
  headingById,
  quantities,
  busy,
  downloadPhase = "idle",
  onQuantityChange,
  onQuantityCommit,
  onReviewPdf,
  onDownload,
  onEmail,
  onWhatsApp,
  onOpenPreview,
}) {
  const [shareOpen, setShareOpen] = useState(false);
  if (!pdf) return null;
  if (screen === "order") {
    return (
      <aside className="order-rail" aria-label="PDF preview">
        <div className="order-rail-head">
          <h2>PDF preview</h2>
          <span className="order-rail-live">Live</span>
        </div>
        <button type="button" className="order-rail-preview" onClick={onOpenPreview}>
          <img src={`/api/pdf/${pdf.id}/review-page/${previewPage || 1}`} alt={`Order sheet page ${previewPage || 1}`} />
        </button>
        <div className="order-rail-actions">
          <button type="button" className="btn btn-ghost" disabled={busy || !order.length} onClick={() => setShareOpen(true)}>
            <Share2 size={16} aria-hidden="true" />
            Share
          </button>
          <DownloadPdfButton
            className="btn btn-primary"
            disabled={busy || !order.length}
            phase={downloadPhase}
            onClick={onDownload}
            label="Download"
          />
        </div>
        {shareOpen ? (
          <div className="order-rail-share">
            <button type="button" onClick={() => { setShareOpen(false); onWhatsApp(); }}>WhatsApp</button>
            <button type="button" onClick={() => { setShareOpen(false); onEmail(); }}>Email</button>
          </div>
        ) : null}
      </aside>
    );
  }

  const units = order.reduce((sum, item) => sum + (Number(quantities?.[item.id] ?? item.quantity) || 0), 0);
  return (
    <aside className="order-rail" aria-label="Current order">
      <div className="order-rail-head">
        <h2>Current order</h2>
        <span>{order.length} {order.length === 1 ? "product" : "products"}</span>
      </div>
      <div className="order-rail-list">
        {order.length ? order.map((item) => {
          const brand = orderCategory(item, headingById);
          return (
            <div key={item.id} className="order-rail-item">
              <div>
                <p>{item.product_name}</p>
                <span>{[item.size_variant, brand].filter(Boolean).join(" · ")}</span>
              </div>
              <QuantityStepper
                compact
                disabled={busy}
                value={quantities?.[item.id] ?? String(item.quantity || "")}
                label={item.product_code || item.product_name}
                onChange={(next, invalid) => {
                  if (!invalid && !String(next || "").trim()) return;
                  onQuantityChange(item.id, next, invalid);
                }}
                onCommit={(next) => onQuantityCommit(item.id, next)}
              />
            </div>
          );
        }) : <p className="helper-copy">No products in this order yet.</p>}
      </div>
      <div className="order-rail-total">
        <span>Total units</span>
        <strong>{units}</strong>
      </div>
      <DownloadPdfButton
        className="btn btn-primary order-rail-download"
        disabled={busy || !order.length}
        phase={downloadPhase}
        onClick={onDownload}
      />
      <div className="order-rail-actions">
        <button type="button" className="btn btn-ghost" disabled={busy || !order.length} onClick={onReviewPdf}>
          Review
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy || !order.length} onClick={() => setShareOpen(true)}>
          <Share2 size={16} aria-hidden="true" />
          Share
        </button>
      </div>
      {shareOpen ? (
        <div className="order-rail-share">
          <button type="button" onClick={() => { setShareOpen(false); onWhatsApp(); }}>WhatsApp</button>
          <button type="button" onClick={() => { setShareOpen(false); onEmail(); }}>Email</button>
        </div>
      ) : null}
    </aside>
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

const CATEGORY_TONES = [
  { bg: "#e7edff", ink: "#243e9a" },
  { bg: "#e5f4f1", ink: "#0f5f58" },
  { bg: "#fff1df", ink: "#8a4b08" },
  { bg: "#fde8ee", ink: "#9f1239" },
  { bg: "#f1e9ff", ink: "#5b21b6" },
  { bg: "#e8f6df", ink: "#3f6212" },
];

export function orderCategory(item, headingById) {
  return String(headingById?.get(item.id) || item.brand || "Other products").trim() || "Other products";
}

const BRAND_MARKS = {
  "CREAM OF NATURE": "#6D4AE0",
  "BEAUTIFUL TEXTURES": "#D6336C",
  "SHEA MOISTURE": "#D98A0B",
  "STYLIN' DREDZ": "#0E9488",
};

export function categoryTone(name) {
  const mark = BRAND_MARKS[String(name || "").trim().toUpperCase()];
  if (mark) return { bg: `${mark}18`, ink: mark, mark };
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const tone = CATEGORY_TONES[hash % CATEGORY_TONES.length];
  return { ...tone, mark: tone.ink };
}

function jumpToOrderCategory(index) {
  const main = document.querySelector(".app-main");
  const target = document.getElementById(`order-category-${index}`);
  const bar = document.querySelector(".order-stats-bar");
  if (!main || !target || !bar) return;
  const top =
    target.getBoundingClientRect().top -
    main.getBoundingClientRect().top +
    main.scrollTop -
    bar.getBoundingClientRect().height -
    8;
  main.scrollTop = Math.max(0, top);
}

function categoryIndexInView(count) {
  const main = document.querySelector(".app-main");
  const bar = document.querySelector(".order-stats-bar");
  const marker = (bar?.getBoundingClientRect().bottom ?? 0) + 12;
  let next = 0;
  for (let index = 0; index < count; index += 1) {
    const section = document.getElementById(`order-category-${index}`);
    if (section && section.getBoundingClientRect().top <= marker) next = index;
  }
  const last = document.getElementById(`order-category-${count - 1}`);
  if (
    main &&
    last &&
    main.scrollTop + main.clientHeight >= main.scrollHeight - 2 &&
    last.getBoundingClientRect().top < main.getBoundingClientRect().bottom
  ) {
    next = count - 1;
  }
  return next;
}

function groupOrderByCategory(order, headingById) {
  const groups = [];
  const byName = new Map();
  for (const item of order) {
    const name = orderCategory(item, headingById);
    if (!byName.has(name)) {
      const group = { name, items: [] };
      byName.set(name, group);
      groups.push(group);
    }
    byName.get(name).items.push(item);
  }
  return groups;
}

function OrderSwipeRow({ leaving, swipeLeaving, disabled, onDelete, className, children }) {
  const rowRef = useRef(null);
  const gesture = useRef(null);
  const offsetRef = useRef(0);
  const [offset, setOffset] = useState(0);
  const [swiping, setSwiping] = useState(false);

  function setSwipe(value) {
    offsetRef.current = value;
    setOffset(value);
  }

  function endGesture() {
    gesture.current = null;
    setSwiping(false);
  }

  return (
    <li
      ref={rowRef}
      className={`${className}${swiping ? " is-swiping" : ""}${swipeLeaving ? " is-swipe-delete" : ""}`}
      style={{ "--swipe": `${offset}px` }}
      onPointerDown={(event) => {
        if (disabled || leaving) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        if (event.target.closest("button, input, a, label")) return;
        gesture.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          axis: null,
        };
      }}
      onPointerMove={(event) => {
        const current = gesture.current;
        if (!current || current.id !== event.pointerId) return;
        const dx = event.clientX - current.x;
        const dy = event.clientY - current.y;
        if (!current.axis) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          current.axis = dx > 8 && Math.abs(dx) > Math.abs(dy) ? "x" : "y";
          if (current.axis === "x") {
            setSwiping(true);
            rowRef.current?.setPointerCapture?.(event.pointerId);
          }
        }
        if (current.axis !== "x") return;
        event.preventDefault();
        const width = rowRef.current?.offsetWidth || 1;
        setSwipe(Math.max(0, Math.min(width, dx)));
      }}
      onPointerUp={(event) => {
        const current = gesture.current;
        if (!current || current.id !== event.pointerId) return;
        const width = rowRef.current?.offsetWidth || 1;
        const commit = current.axis === "x" && offsetRef.current >= Math.max(88, width * 0.42);
        endGesture();
        if (commit) {
          setSwipe(width);
          onDelete();
          return;
        }
        setSwipe(0);
      }}
      onPointerCancel={() => {
        endGesture();
        setSwipe(0);
      }}
    >
      <span className="order-swipe-fill" aria-hidden="true">
        <Trash2 size={18} />
        <span>Delete</span>
      </span>
      <div className="order-swipe-body">{children}</div>
    </li>
  );
}

export function OrderSummary({
  order,
  headingById,
  quantities,
  onQuantityChange,
  onQuantityCommit,
  onReviewPdf,
  onDownload,
  onEmail,
  onWhatsApp,
  onGoProducts,
  busy,
  downloadPhase = "idle",
}) {
  const groups = useMemo(() => groupOrderByCategory(order, headingById), [order, headingById]);
  const [activeCategory, setActiveCategory] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(true);
  const [leaving, setLeaving] = useState({});
  const [swipeLeaving, setSwipeLeaving] = useState({});
  const leavingTimers = useRef({});
  const units = order.reduce((sum, item) => sum + (Number(quantities?.[item.id] ?? item.quantity) || 0), 0);

  useEffect(() => () => {
    Object.values(leavingTimers.current).forEach((timer) => window.clearTimeout(timer));
  }, []);

  function removeAfterMotion(item, fromSwipe = false) {
    if (leavingTimers.current[item.id]) return;
    if (fromSwipe) setSwipeLeaving((current) => ({ ...current, [item.id]: true }));
    setLeaving((current) => ({ ...current, [item.id]: true }));
    const wait = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420;
    leavingTimers.current[item.id] = window.setTimeout(() => {
      delete leavingTimers.current[item.id];
      onQuantityChange(item.id, "", false);
      onQuantityCommit(item.id, "");
      setLeaving((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      setSwipeLeaving((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
    }, wait);
  }

  useEffect(() => {
    const selected = document.querySelector(".order-category-chip.is-selected");
    const row = selected?.closest(".order-category-chips");
    if (!selected || !row) return;
    const pad = 8;
    const left = selected.offsetLeft - pad;
    const right = selected.offsetLeft + selected.offsetWidth + pad;
    if (left < row.scrollLeft) row.scrollLeft = Math.max(0, left);
    else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
  }, [activeCategory]);

  useEffect(() => {
    const main = document.querySelector(".app-main");
    if (!main || !groups.length) return undefined;
    const update = () => {
      const next = categoryIndexInView(groups.length);
      setActiveCategory((current) => (current === next ? current : next));
    };
    update();
    const timer = window.setInterval(update, 120);
    main.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.clearInterval(timer);
      main.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [groups]);

  return (
    <section className="order-screen">
      {order.length ? (
        <div className="order-stat-cards">
          <div><strong>{order.length}</strong><span>Products</span></div>
          <div><strong>{units}</strong><span>Units</span></div>
          <div><strong>{groups.length}</strong><span>Brands</span></div>
        </div>
      ) : null}

      {order.length ? (
        <div className="order-stats-bar">
          <p className="order-count-badge" aria-live="polite">
            {order.length} {order.length === 1 ? "product" : "products"} · {groups.length} {groups.length === 1 ? "brand" : "brands"}
          </p>
          <div className="order-category-chips" role="navigation" aria-label="Order categories">
            {groups.map((group, index) => {
              const tone = categoryTone(group.name);
              const selected = index === activeCategory;
              return (
                <button
                  key={group.name}
                  type="button"
                  className={`order-category-chip${selected ? " is-selected" : ""}`}
                  aria-current={selected ? "true" : undefined}
                  onClick={() => {
                    setActiveCategory(index);
                    jumpToOrderCategory(index);
                  }}
                >
                  <span className="chip-dot" style={{ background: tone.mark }} />
                  {group.name}
                  <span className="chip-count">{group.items.length}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {order.length ? (
        <div className="order-groups">
          {groups.map((group, index) => {
            const tone = categoryTone(group.name);
            const groupUnits = group.items.reduce((sum, item) => sum + (Number(quantities?.[item.id] ?? item.quantity) || 0), 0);
            const groupLeaving = group.items.length > 0 && group.items.every((item) => leaving[item.id]);
            return (
              <section key={group.name} id={`order-category-${index}`} className={`order-group${groupLeaving ? " is-leaving" : ""}`} aria-label={group.name}>
                <header className="order-group-head">
                  <span className="brand-mark" style={{ background: tone.mark }} />
                  <p className="order-group-name">{group.name}</p>
                  <p>
                    {group.items.length} {group.items.length === 1 ? "product" : "products"} · {groupUnits} units
                  </p>
                </header>
                <ul className="order-list" style={{ "--brand": tone.mark }}>
                  {group.items.map((item) => {
                    const label = item.product_code || item.product_name;
                    const rowLeaving = Boolean(leaving[item.id]) && !groupLeaving;
                    return (
                      <OrderSwipeRow
                        key={item.id}
                        className={`order-line${rowLeaving ? " is-leaving" : ""}`}
                        leaving={Boolean(leaving[item.id])}
                        swipeLeaving={Boolean(swipeLeaving[item.id])}
                        disabled={busy}
                        onDelete={() => removeAfterMotion(item, true)}
                      >
                        <div className="product-copy">
                          <p className="product-name">{item.product_name}</p>
                          <p className="product-meta">
                            <span className="category-chip" style={{ background: tone.bg, color: tone.ink }}>
                              {group.name}
                            </span>
                            {item.size_variant ? <span className="tag">{item.size_variant}</span> : null}
                            <span className="tag muted">Page {item.page_number}</span>
                            {item.product_code ? <span className="tag muted">{item.product_code}</span> : null}
                          </p>
                        </div>
                        <div className="order-controls">
                          <QuantityStepper
                            compact
                            disabled={busy || Boolean(leaving[item.id])}
                            value={quantities?.[item.id] ?? String(item.quantity || "")}
                            label={label}
                            onChange={(next, invalid) => {
                              if (!invalid && !String(next || "").trim()) return;
                              onQuantityChange(item.id, next, invalid);
                            }}
                            onCommit={(next) => {
                              if (!String(next || "").trim()) {
                                removeAfterMotion(item);
                                return;
                              }
                              onQuantityCommit(item.id, next);
                            }}
                          />
                        </div>
                      </OrderSwipeRow>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="empty-order">
          <div className="empty-order-ico" aria-hidden="true">
            <ClipboardList size={22} />
          </div>
          <h2>Your order is empty</h2>
          <p>Add products from the catalogue, table or scanner.</p>
          <button type="button" className="primary-button" onClick={onGoProducts}>Browse products</button>
        </div>
      )}

      {order.length ? (
        <nav className={`actionbar${actionsOpen ? "" : " is-collapsed"}`} aria-label="Order actions">
          <button
            type="button"
            className="actionbar-toggle"
            aria-expanded={actionsOpen}
            aria-controls="order-action-buttons"
            aria-label={actionsOpen ? "Collapse order actions" : "Expand order actions"}
            onClick={() => setActionsOpen((open) => !open)}
          >
            {actionsOpen ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronUp size={18} aria-hidden="true" />}
          </button>
          {actionsOpen ? (
            <div className="actions" id="order-action-buttons">
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={onReviewPdf} aria-label="Review PDF">
                <FileText size={16} aria-hidden="true" />
                Review
              </button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setShareOpen(true)} aria-label="Share order">
                <Share2 size={16} aria-hidden="true" />
                Share
              </button>
              <DownloadPdfButton
                className="btn btn-primary"
                disabled={busy}
                phase={downloadPhase}
                onClick={onDownload}
              />
            </div>
          ) : null}
        </nav>
      ) : null}

      {shareOpen ? (
        <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="share-menu-title">
          <div className="dialog-card share-sheet">
            <div className="dialog-body">
              <h2 id="share-menu-title">Send order</h2>
              <p className="helper-copy">Send the final PDF from your phone.</p>
              <button
                type="button"
                className="share-opt"
                onClick={() => {
                  setShareOpen(false);
                  onWhatsApp();
                }}
              >
                <span className="share-ico share-ico-wa" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3z" />
                  </svg>
                </span>
                <span><b>WhatsApp</b><span>Open WhatsApp with the PDF</span></span>
              </button>
              <button
                type="button"
                className="share-opt"
                onClick={() => {
                  setShareOpen(false);
                  onEmail();
                }}
              >
                <span className="share-ico" aria-hidden="true">
                  <Mail size={22} />
                </span>
                <span><b>Email</b><span>Open your mail app with the PDF</span></span>
              </button>
            </div>
            <div className="dialog-actions">
              <button type="button" className="ghost-button" onClick={() => setShareOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

    </section>
  );
}

export function PageSwitcher({ page, pageCount, onPage, label = "Catalogue pages", zoom = null }) {
  return (
    <nav className={`page-switcher${zoom ? " has-zoom" : ""}`} aria-label={label}>
      <div className="page-switcher-row">
        <button
          type="button"
          className="pager-btn"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <div className="pager-mid">
          <p className="pager-label" aria-live="polite">
            Page {page} of {pageCount}
          </p>
          <div className="pager-dots">
            {Array.from({ length: pageCount }, (_, index) => {
              const pageNumber = index + 1;
              return (
                <button
                  key={pageNumber}
                  type="button"
                  className="pager-dot"
                  aria-label={`Page ${pageNumber}`}
                  aria-current={page === pageNumber ? "true" : undefined}
                  onClick={() => onPage(pageNumber)}
                />
              );
            })}
          </div>
        </div>
        <button
          type="button"
          className="pager-btn"
          aria-label="Next page"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      {zoom}
    </nav>
  );
}

export function PreviewToolbar({ page, pageCount, zoom, onPage, onZoomIn, onZoomOut, showZoom = true }) {
  return (
    <div className="preview-toolbar">
      <PageSwitcher
        page={page}
        pageCount={pageCount}
        onPage={onPage}
        zoom={
          showZoom ? (
            <div className="preview-zoom">
              <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={onZoomOut}>
                <ZoomOut size={18} aria-hidden="true" />
              </button>
              <p>{Math.round(zoom * 100)}%</p>
              <button type="button" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={onZoomIn}>
                <ZoomIn size={18} aria-hidden="true" />
              </button>
            </div>
          ) : null
        }
      />
    </div>
  );
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function flyDownloadPdf(button) {
  if (!button || prefersReducedMotion()) return;
  const rect = button.getBoundingClientRect();
  const node = document.createElement("div");
  node.className = "fly-pdf";
  node.innerHTML = "<b>PDF</b>";
  node.style.left = `${rect.left + rect.width / 2 - 18}px`;
  node.style.top = `${rect.top - 6}px`;
  document.body.appendChild(node);
  const animation = node.animate(
    [
      { transform: "translateY(0) scale(.5)", opacity: 0 },
      { transform: "translateY(-46px) scale(1.08) rotate(-8deg)", opacity: 1, offset: 0.35 },
      { transform: "translateY(-78px) scale(.95) rotate(5deg)", opacity: 1, offset: 0.7 },
      { transform: "translateY(-120px) scale(.55)", opacity: 0 },
    ],
    { duration: 1100, easing: "cubic-bezier(.3,.7,.4,1)" }
  );
  animation.onfinish = () => node.remove();
}

export function DownloadPdfButton({
  className = "",
  disabled = false,
  phase = "idle",
  onClick,
  label = "Download PDF",
}) {
  const buttonRef = useRef(null);
  const widthRef = useRef("");
  const busy = phase === "busy";
  const done = phase === "done";

  useLayoutEffect(() => {
    const button = buttonRef.current;
    if (!button) return;
    if (busy || done) {
      if (widthRef.current) button.style.width = widthRef.current;
    } else {
      button.style.width = "";
      widthRef.current = `${Math.ceil(button.getBoundingClientRect().width)}px`;
    }
  }, [busy, done, label]);

  useEffect(() => {
    if (!done) return undefined;
    const button = buttonRef.current;
    if (!button) return undefined;
    const visibleButtons = [...document.querySelectorAll(".dl-btn.is-done")].filter(
      (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden"
    );
    if (visibleButtons[0] === button) flyDownloadPdf(button);
    return undefined;
  }, [done]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`dl-btn ${className}${busy ? " is-busy" : ""}${done ? " is-done" : ""}`}
      disabled={disabled && phase === "idle"}
      aria-busy={busy || undefined}
      aria-live="polite"
      onClick={(event) => {
        if (busy || done) return;
        onClick?.(event);
      }}
    >
      {busy ? (
        <>
          <span className="dl-fill" aria-hidden="true" />
          <span className="dl-label">
            <span className="dl-doc" aria-hidden="true">
              <FileText size={16} />
            </span>
            Preparing…
          </span>
        </>
      ) : done ? (
        <span className="dl-label">
          <svg
            className="dl-check"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path pathLength="1" d="M5 12.5l4.5 4.5L19 7" />
          </svg>
          Downloaded
        </span>
      ) : (
        <>
          <Download size={16} aria-hidden="true" />
          {label}
        </>
      )}
    </button>
  );
}

function HistoryDay({ day, timeZone }) {
  const detailsRef = useRef(null);
  const now = new Date();
  useEffect(() => {
    if (detailsRef.current) detailsRef.current.open = true;
  }, [day.key]);
  return (
    <details ref={detailsRef} className="history-day">
      <summary className="history-day-head">
        <span className="history-day-chip" aria-hidden="true">
          <b>{historyDayNumber(day.orderedAt, timeZone)}</b>
          <span>{historyMonthShort(day.orderedAt, timeZone)}</span>
        </span>
        <span className="history-day-copy">
          <strong>
            {historyWeekdayDate(day.orderedAt, timeZone)}
            <span className="history-day-age"> · {historyRelativeAge(day.orderedAt, now, timeZone)}</span>
          </strong>
          <span>{historyDaySummary(day)}</span>
        </span>
        <ChevronUp className="history-day-chevron" size={18} aria-hidden="true" />
      </summary>
      {day.orders.map((order) => {
        const groups = groupHistoryItems(order.items);
        return (
          <article key={order.pdfId} className="history-sheet">
            <header className="history-order-meta">
              <strong>{order.pdfName}</strong>
              <span>
                {order.productCount} {order.productCount === 1 ? "product" : "products"}
              </span>
            </header>
            {groups.map((group) => {
              const tone = categoryTone(group.brand);
              return (
                <section key={group.brand} className="history-group" aria-label={group.brand}>
                  <div
                    className="history-brand"
                    style={{
                      "--brand": tone.mark,
                      "--brand-bg": tone.bg,
                      color: tone.ink,
                    }}
                  >
                    <span className="sheet-table-brand-dot" style={{ background: tone.mark }} />
                    <p>{group.brand}</p>
                    <span>
                      {group.items.length} {group.items.length === 1 ? "product" : "products"}
                    </span>
                  </div>
                  <ul className="history-rows" style={{ "--brand": tone.mark }}>
                    {group.items.map((item) => (
                      <li key={item.productId} className="history-row">
                        <div>
                          <p className="product-name">{item.productName}</p>
                          <p className="product-meta">
                            <span className="category-chip" style={{ background: tone.bg, color: tone.ink }}>
                              {group.brand}
                            </span>
                            {item.size ? <span className="tag">{item.size}</span> : null}
                          </p>
                        </div>
                        <span className="history-qty">{item.quantity}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </article>
        );
      })}
    </details>
  );
}

export function HistoryScreen({ orders, week, date, loading, error, onWeek, onDate }) {
  const timeZone = typeof Intl === "undefined" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const days = useMemo(() => groupHistoryByDay(orders, timeZone), [orders, timeZone]);
  return (
    <section className="history-screen">
      <div className="history-filters">
        <div className="history-weeks" role="group" aria-label="Week">
          {[
            ["all", "All"],
            ["this", "This week"],
            ["last", "Last week"],
            ["older", "2 weeks ago"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`history-chip${week === id && !date ? " is-selected" : ""}`}
              aria-pressed={week === id && !date}
              onClick={() => onWeek(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="history-date" htmlFor="history-date">
          Date
          <input id="history-date" type="date" value={date} onChange={(event) => onDate(event.target.value)} />
        </label>
      </div>

      {loading ? <p className="empty-copy" role="status">Loading order history…</p> : null}
      {error ? <div className="banner banner-error" role="alert">{error}</div> : null}
      {!loading && !error && !orders.length ? (
        <p className="empty-copy">No orders in this week or date. Choose another week or date.</p>
      ) : null}

      <div className="history-list">
        {days.map((day) => (
          <HistoryDay key={day.key} day={day} timeZone={timeZone} />
        ))}
      </div>
    </section>
  );
}
