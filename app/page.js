"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { uploadPresigned } from "@vercel/blob/client";
import { ArrowLeftRight, Download, File as FileIcon, FileText, Search, Upload, X } from "lucide-react";
import {
  BottomNav,
  OrderRail,
  HistoryScreen,
  OrderSummary,
  PhoneMenuButton,
  PhoneNavDrawer,
  SideNav,
  PageSwitcher,
  PreviewToolbar,
  QuantityStepper,
  ScanCapture,
  VirtualCatalog,
  buildCatalogRows,
  categoryTone,
  nextQuantityValue,
  orderCategory,
  productMatchesQuery,
  quantityFieldProps,
} from "../components/ordering";
import { filenameFromContentDisposition, orderPdfDownloadFilename } from "../lib/download-filename";
import { readSavedScreen, saveScreen } from "../lib/screen-state";
import { MAX_PDF_LABEL, pdfLimitError } from "../lib/pdf-limit";
import { forgetRecentSheet, readRecentSheets, recentSheetAge, rememberRecentSheet } from "../lib/recent-sheets";
import { filterHistory, readHistoryIds, rememberHistoryId } from "../lib/order-history";
import { productHeadings, sheetColumns } from "../lib/product-headings";
import { WelcomeUsama } from "../components/welcome";

async function hostedMode() {
  const res = await fetch("/api/config");
  const data = await res.json();
  return Boolean(data.hosted);
}

function uploadPercent(loaded, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((loaded / total) * 100)));
}

function postPdfUpload(form, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/pdf/upload");
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      onProgress(uploadPercent(event.loaded, event.total));
    };
    xhr.onload = () => {
      const data = xhr.response && typeof xhr.response === "object"
        ? xhr.response
        : (() => {
            try {
              return JSON.parse(xhr.responseText || "{}");
            } catch {
              return {};
            }
          })();
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error("Could not upload the PDF."));
    xhr.send(form);
  });
}

export default function HomePage() {
  const [pdf, setPdf] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [photoPhase, setPhotoPhase] = useState("");
  const [matches, setMatches] = useState([]);
  const [selected, setSelected] = useState(null);
  const [quantity, setQuantity] = useState("");
  const [order, setOrder] = useState([]);
  const [scanQuery, setScanQuery] = useState("");
  const [scanQueryDebounced, setScanQueryDebounced] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState("");
  const [leavingReview, setLeavingReview] = useState({});
  const leavingReviewTimers = useRef({});
  const [screen, setScreen] = useState("table");
  const [catalog, setCatalog] = useState([]);
  const [sheetQty, setSheetQty] = useState({});
  const [sheetDirty, setSheetDirty] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState("all");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogQueryDebounced, setCatalogQueryDebounced] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [tableSearchDebounced, setTableSearchDebounced] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [historyPromptOpen, setHistoryPromptOpen] = useState(false);
  const [downloadPhase, setDownloadPhase] = useState("idle");
  const [downloadToast, setDownloadToast] = useState("");
  const downloadResetRef = useRef(null);
  const downloadToastRef = useRef(null);
  const historyDialogRef = useRef(null);
  const [pdfReviewOpen, setPdfReviewOpen] = useState(false);
  const [pdfReviewPage, setPdfReviewPage] = useState(1);
  const [pdfReviewZoom, setPdfReviewZoom] = useState(1);
  const [pdfReviewStamp, setPdfReviewStamp] = useState(0);
  const [pdfReviewFailed, setPdfReviewFailed] = useState(false);
  const [shareKind, setShareKind] = useState("");
  const [shareEmail, setShareEmail] = useState("");
  const [shareReady, setShareReady] = useState(false);
  const shareFileRef = useRef(null);
  const [uploadOpen, setUploadOpen] = useState(true);
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const [headerSearchOpen, setHeaderSearchOpen] = useState(false);
  const [phoneLayout, setPhoneLayout] = useState(false);
  const [layout, setLayout] = useState("phone");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarMotion, setSidebarMotion] = useState("");
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [restoring, setRestoring] = useState(true);
  const [recentSheets, setRecentSheets] = useState([]);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [historyWeek, setHistoryWeek] = useState("all");
  const [historyDate, setHistoryDate] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [dropActive, setDropActive] = useState(false);
  const pollRef = useRef(null);
  const photoInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const pdfIdRef = useRef(null);
  const catalogRef = useRef([]);
  const orderRef = useRef([]);
  const sheetSaveTimers = useRef({});
  const sheetPending = useRef({});
  const reviewSave = useRef(Promise.resolve(true));
  const pdfInputRef = useRef(null);
  const orderTableScrollRef = useRef(null);
  const headerSearchRef = useRef(null);
  pdfIdRef.current = pdf?.id || null;
  catalogRef.current = catalog;
  orderRef.current = order;

  const ready = pdf?.status === "ready";
  const processing = Boolean(pdf && pdf.status !== "ready" && pdf.status !== "error");
  const headingById = useMemo(
    () => productHeadings(catalog, pdf?.pages?.[0]?.render_width),
    [catalog, pdf]
  );
  const catalogView = useMemo(
    () => buildCatalogRows(catalog, headingById, catalogQueryDebounced),
    [catalog, headingById, catalogQueryDebounced]
  );
  const catalogFilters = useMemo(() => {
    const brands = [];
    const seen = new Set();
    let inOrder = 0;
    for (const product of catalog) {
      if (Number(sheetQty[product.id]) > 0) inOrder += 1;
      const brand = String(headingById.get(product.id) || product.brand || "Other products").trim() || "Other products";
      if (!seen.has(brand)) {
        seen.add(brand);
        brands.push({ name: brand, count: 0 });
      }
      brands.find((item) => item.name === brand).count += 1;
    }
    return { total: catalog.length, inOrder, brands };
  }, [catalog, headingById, sheetQty]);
  const filteredCatalogRows = useMemo(() => {
    if (catalogFilter === "all") return catalogView.rows;
    const rows = catalogView.rows.filter((row) => {
      if (catalogFilter === "order") {
        return row.type === "heading" || Number(sheetQty[row.product.id]) > 0;
      }
      return row.type === "heading" ? row.label === catalogFilter : row.heading === catalogFilter;
    });
    return rows.filter((row, index) => row.type !== "heading" || rows[index + 1]?.type === "product");
  }, [catalogFilter, catalogView.rows, sheetQty]);
  const scanResults = useMemo(() => {
    const query = scanQueryDebounced.trim();
    if (!query) return [];
    return catalog.filter((product) => productMatchesQuery(product, query, headingById.get(product.id))).slice(0, 20);
  }, [catalog, headingById, scanQueryDebounced]);
  const tableProducts = useMemo(() => {
    const query = tableSearchDebounced.trim();
    if (query) {
      return catalog.filter((product) => productMatchesQuery(product, query, headingById.get(product.id)));
    }
    return catalog.filter((product) => product.page_number === previewPage);
  }, [catalog, headingById, previewPage, tableSearchDebounced]);

  async function refreshPdf(id) {
    const res = await fetch(`/api/pdf/${id}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not read PDF status.");
    setPdf(data);
    if (data.status === "ready") {
      setRecentSheets(rememberRecentSheet(window.localStorage, {
        id: data.id,
        name: data.name,
        pageCount: data.pageCount,
        productCount: data.productCount,
      }));
    }
    return data;
  }

  async function refreshOrder(id) {
    const res = await fetch(`/api/order?pdfId=${id}`);
    const data = await res.json();
    if (res.ok) {
      const items = data.items || [];
      setOrder(items);
      if (!sheetDirty) {
        const next = {};
        for (const item of items) next[item.id] = item.formatted_quantity;
        setSheetQty(next);
      }
    }
  }

  async function loadHistory() {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const ids = [];
      const add = (id) => {
        if (id && !ids.includes(id)) ids.push(id);
      };
      add(window.localStorage.getItem("julia-cosmet-pdf-id"));
      for (const id of readHistoryIds(window.localStorage)) add(id);
      for (const sheet of readRecentSheets(window.localStorage)) add(sheet.id);
      const res = await fetch(`/api/history?ids=${encodeURIComponent(ids.join(","))}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load order history.");
      const orders = data.orders || [];
      for (const order of orders) rememberHistoryId(window.localStorage, order.pdfId);
      setHistoryOrders(orders);
    } catch (err) {
      setHistoryError(err.message || "Could not load order history.");
    } finally {
      setHistoryLoading(false);
    }
  }

  async function refreshCatalog(id) {
    const res = await fetch(`/api/products?pdfId=${id}`);
    const data = await res.json();
    if (res.ok) setCatalog(data.products || []);
  }

  async function watchPdf(id) {
    if (pollRef.current) clearInterval(pollRef.current);
    try {
      if (await hostedMode()) {
        while (true) {
          const res = await fetch(`/api/pdf/${id}/step`, { method: "POST" });
          const next = await res.json();
          if (!res.ok) throw new Error(next.error || "OCR processing failure.");
          setPdf(next);
          if (next.status === "ready" || next.status === "error") {
            setBusy("");
            if (next.status === "ready") {
              await refreshOrder(id);
              await refreshCatalog(id);
              setPreviewPage(1);
              setCatalogQuery("");
              setCatalogQueryDebounced("");
              setTableSearch("");
              setTableSearchDebounced("");
              setScreen(readSavedScreen(window.localStorage));
              setUploadOpen(false);
            }
            if (next.status === "error") setError(next.error || "OCR processing failure.");
            return;
          }
        }
      }
    } catch (err) {
      setBusy("");
      setError(err.message);
      return;
    }
    pollRef.current = setInterval(async () => {
      try {
        const next = await refreshPdf(id);
        if (next.status === "ready" || next.status === "error") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy("");
          if (next.status === "ready") {
            await refreshOrder(id);
            await refreshCatalog(id);
            setPreviewPage(1);
            setCatalogQuery("");
            setCatalogQueryDebounced("");
            setTableSearch("");
            setTableSearchDebounced("");
            setScreen(readSavedScreen(window.localStorage));
            setUploadOpen(false);
          }
          if (next.status === "error") setError(next.error || "OCR processing failure.");
        }
      } catch (err) {
        setError(err.message);
      }
    }, 1200);
  }

  useEffect(() => {
    const root = document.documentElement;
    const syncViewport = () => {
      const viewport = window.visualViewport;
      const height = Math.round(viewport?.height || window.innerHeight);
      const offsetTop = Math.round(viewport?.offsetTop || 0);
      const bottomInset = Math.max(0, Math.round(window.innerHeight - height - offsetTop));
      root.style.setProperty("--app-height", `${height}px`);
      root.style.setProperty("--browser-bottom", `${bottomInset}px`);
    };
    syncViewport();
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    return () => {
      window.visualViewport?.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
    };
  }, []);

  useEffect(() => {
    if (restoring || (!ready && screen !== "history")) return undefined;
    saveScreen(window.localStorage, screen);
    return undefined;
  }, [ready, restoring, screen]);

  useEffect(() => {
    setRecentSheets(readRecentSheets(window.localStorage));
    const savedId = window.localStorage.getItem("julia-cosmet-pdf-id");
    if (!savedId) {
      setRestoring(false);
      return;
    }
    (async () => {
      try {
        const status = await refreshPdf(savedId);
        if (status.status === "ready") {
          await refreshOrder(savedId);
          await refreshCatalog(savedId);
          setScreen(readSavedScreen(window.localStorage));
          setUploadOpen(false);
        }
        if (status.status !== "ready" && status.status !== "error") {
          setBusy("Processing the saved PDF…");
          setUploadOpen(false);
          watchPdf(savedId);
        }
      } catch (err) {
        window.localStorage.removeItem("julia-cosmet-pdf-id");
        setPdf(null);
        setError(err.message || "The saved PDF is no longer available. Upload it again.");
      } finally {
        setRestoring(false);
      }
    })();
  }, []);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  useEffect(() => {
    const timer = setTimeout(() => setCatalogQueryDebounced(catalogQuery), 180);
    return () => clearTimeout(timer);
  }, [catalogQuery]);

  useEffect(() => {
    const timer = setTimeout(() => setScanQueryDebounced(scanQuery), 180);
    return () => clearTimeout(timer);
  }, [scanQuery]);

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)");
    const desktop = window.matchMedia("(min-width: 1100px)");
    const update = () => {
      setPhoneLayout(phone.matches);
      setLayout(desktop.matches ? "desktop" : phone.matches ? "phone" : "tablet");
    };
    update();
    phone.addEventListener("change", update);
    desktop.addEventListener("change", update);
    setSidebarCollapsed(window.localStorage.getItem("julia-cosmet-sidebar") === "collapsed");
    return () => {
      phone.removeEventListener("change", update);
      desktop.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (layout !== "phone") setPhoneMenuOpen(false);
  }, [layout]);

  useEffect(() => {
    if (!sidebarMotion) return undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setSidebarMotion(""), reduced ? 0 : sidebarMotion === "collapsing" ? 280 : 420);
    return () => window.clearTimeout(timer);
  }, [sidebarMotion]);

  useEffect(() => {
    if (screen !== "products" && screen !== "table") setHeaderSearchOpen(false);
  }, [screen]);

  useEffect(() => {
    if (screen !== "history" || restoring) return undefined;
    loadHistory();
    return undefined;
  }, [screen, restoring]);

  useEffect(() => {
    const dialog = historyDialogRef.current;
    if (!dialog) return undefined;
    if (historyPromptOpen && !dialog.open) dialog.showModal();
    if (!historyPromptOpen && dialog.open) dialog.close();
    return undefined;
  }, [historyPromptOpen]);

  useEffect(() => () => {
    window.clearTimeout(downloadResetRef.current);
    window.clearTimeout(downloadToastRef.current);
  }, []);

  useEffect(() => {
    if (headerSearchOpen) headerSearchRef.current?.focus();
  }, [headerSearchOpen]);

  useEffect(() => {
    if (!catalogueOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setCatalogueOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [catalogueOpen]);

  useEffect(() => {
    if (!pdfReviewOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setPdfReviewOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pdfReviewOpen]);

  useEffect(() => {
    const timer = setTimeout(() => setTableSearchDebounced(tableSearch), 180);
    return () => clearTimeout(timer);
  }, [tableSearch]);

  useEffect(() => {
    if (orderTableScrollRef.current) orderTableScrollRef.current.scrollTop = 0;
  }, [previewPage, tableSearchDebounced, screen]);

  async function uploadPdfFile(file) {
    const limitError = pdfLimitError(file);
    if (limitError) {
      setError(limitError);
      setUploadOpen(true);
      return;
    }
    setError("");
    setBusy("Uploading PDF…");
    setUploadPct(0);
    setSelected(null);
    setMatches([]);
    setOrder([]);
    setUploadOpen(false);
    try {
      let data;
      if (await hostedMode()) {
        const blob = await uploadPresigned(`uploads/${file.name || "order.pdf"}`, file, {
          access: "private",
          handleUploadUrl: "/api/blob/upload",
          contentType: file.type || "application/pdf",
          onUploadProgress: ({ loaded, total, percentage }) => {
            setUploadPct(typeof percentage === "number" ? Math.round(percentage) : uploadPercent(loaded, total));
          },
        });
        setUploadPct(100);
        const res = await fetch("/api/pdf/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: file.name || "order.pdf", blobUrl: blob.url }),
        });
        data = await res.json();
        if (!res.ok) throw new Error(data.error || "Invalid PDF file.");
      } else {
        const form = new FormData();
        form.append("file", file);
        const uploaded = await postPdfUpload(form, setUploadPct);
        data = uploaded.data;
        if (!uploaded.ok) throw new Error(data.error || "Invalid PDF file.");
        setUploadPct(100);
      }
      window.localStorage.setItem("julia-cosmet-pdf-id", data.id);
      const status = await refreshPdf(data.id);
      setPdf(status);
      watchPdf(data.id);
    } catch (err) {
      setBusy("");
      setUploadPct(0);
      setError(err.message);
      setUploadOpen(true);
    }
  }

  async function onUploadPdf(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    await uploadPdfFile(file);
  }

  async function openRecentSheet(id) {
    setError("");
    setBusy("");
    setRestoring(true);
    try {
      const status = await refreshPdf(id);
      if (status.status !== "ready") throw new Error("That order sheet is not ready yet.");
      window.localStorage.setItem("julia-cosmet-pdf-id", id);
      await refreshOrder(id);
      await refreshCatalog(id);
      setScreen(readSavedScreen(window.localStorage));
      setUploadOpen(false);
    } catch (err) {
      setRecentSheets(forgetRecentSheet(window.localStorage, id));
      setPdf(null);
      setError(err.message || "That order sheet is no longer available.");
    } finally {
      setRestoring(false);
    }
  }

  async function onPhoto(file) {
    if (!file || !pdf?.id) return;
    setError("");
    setBusy("");
    setPhotoPhase("reading");
    setOcrText("");
    setMatches([]);
    setSelected(null);
    setQuantity("");
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
    try {
      let res;
      if (await hostedMode()) {
        const blob = await uploadPresigned(`photos/${file.name || "product.jpg"}`, file, {
          access: "private",
          handleUploadUrl: "/api/blob/upload",
          contentType: file.type || "image/jpeg",
        });
        res = await fetch("/api/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pdfId: pdf.id, blobUrl: blob.url }),
        });
      } else {
        const form = new FormData();
        form.append("pdfId", pdf.id);
        form.append("file", file);
        res = await fetch("/api/match", { method: "POST", body: form });
      }
      const data = await res.json().catch(() => ({}));
      setOcrText(data.ocrText || "");
      if (!res.ok) {
        throw new Error(
          data.error || (res.status === 504 ? "Reading that picture took too long. Try again." : "OCR processing failure.")
        );
      }
      if (!data.matches?.length) {
        setPhotoPhase("missing");
        setError(data.error || "Product not found.");
        setMatches([]);
      } else {
        setMatches(data.matches);
        setPhotoPhase("found");
        setSelected(null);
        setPreviewPage(data.best?.page_number || data.matches[0]?.page_number || 1);
        if (data.multipleSimilar || data.matches.length > 1) {
          setError("Multiple similar products found. Confirm the correct match.");
        }
      }
    } catch (err) {
      setPhotoPhase("missing");
      setError(err.message === "Failed to fetch" ? "Could not read that picture. Try again." : err.message);
    }
  }

  function selectProduct(item) {
    setSelected(item);
    setPreviewPage(item.page_number || 1);
    setError("");
    const saved = sheetQty[item.id] || "";
    setQuantity(saved ? String(Number(saved)) : "");
  }

  async function addToOrder() {
    if (!selected || !pdf?.id) return;
    if (!String(quantity || "").trim()) {
      setError("Enter a quantity.");
      return;
    }
    setError("");
    setBusy("Saving quantity…");
    setNotice("");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id, productId: selected.id, quantity }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid quantity.");
      setSheetDirty(false);
      await refreshOrder(pdf.id);
      setNotice(`Added ${data.formatted} × ${selected.product_name}.`);
      setPreviewPage(selected.page_number || 1);
      setSelected(null);
      setMatches([]);
      setScanQuery("");
      setScanQueryDebounced("");
      setQuantity("");
      setOcrText("");
      setPhotoPhase("");
      setPlacing(false);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoPreview("");
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      setScreen("products");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function deletePdf() {
    if (!pdf?.id) return;
    if (!window.confirm("Remove this PDF and clear the current order?")) return;
    setError("");
    setBusy("Deleting the current PDF…");
    try {
      const res = await fetch(`/api/pdf/${pdf.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete the PDF.");
      window.localStorage.removeItem("julia-cosmet-pdf-id");
      setRecentSheets(forgetRecentSheet(window.localStorage, pdf.id));
      for (const timer of Object.values(sheetSaveTimers.current)) clearTimeout(timer);
      sheetSaveTimers.current = {};
      sheetPending.current = {};
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPdf(null);
      setOrder([]);
      setCatalog([]);
      setSheetQty({});
      setSheetDirty(false);
      setCatalogQuery("");
      setCatalogQueryDebounced("");
      setTableSearch("");
      setTableSearchDebounced("");
      setEditingId(null);
      setEditQty("");
      setReviewOpen(false);
      setScreen("products");
      setSelected(null);
      setMatches([]);
      setScanQuery("");
      setScanQueryDebounced("");
      setQuantity("");
      setOcrText("");
      setPhotoPhase("");
      setPhotoPreview("");
      setNotice("");
      setPreviewPage(1);
      setPreviewZoom(1);
      setPlacing(false);
      setUploadOpen(true);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function localFormattedQuantity(value) {
    const raw = String(value || "").trim();
    if (!/^\d+$/.test(raw)) return raw;
    const quantity = Number(raw);
    if (!Number.isInteger(quantity) || quantity < 1) return raw;
    return quantity < 10 ? String(quantity).padStart(2, "0") : String(quantity);
  }

  function rememberScroll() {
    return {
      main: document.querySelector(".app-main")?.scrollTop || 0,
      table: orderTableScrollRef.current?.scrollTop || 0,
    };
  }

  function restoreScroll(saved) {
    requestAnimationFrame(() => {
      const main = document.querySelector(".app-main");
      if (main) main.scrollTop = saved.main;
      if (orderTableScrollRef.current) orderTableScrollRef.current.scrollTop = saved.table;
    });
  }

  function applyLocalQuantity(productId, typed, syncSheet = true) {
    const formatted = typed ? localFormattedQuantity(typed) : "";
    if (syncSheet) {
      setSheetQty((current) => {
        if ((current[productId] || "") === formatted) return current;
        const next = { ...current };
        if (formatted) next[productId] = formatted;
        else delete next[productId];
        return next;
      });
    }
    setOrder((current) => {
      if (!formatted) return current.some((item) => item.id === productId) ? current.filter((item) => item.id !== productId) : current;
      const existing = current.find((item) => item.id === productId);
      if (existing) {
        if (existing.formatted_quantity === formatted && String(existing.quantity) === String(Number(typed))) return current;
        return current.map((item) => (item.id === productId ? { ...item, quantity: Number(typed), formatted_quantity: formatted } : item));
      }
      const product = catalogRef.current.find((item) => item.id === productId);
      if (!product) return current;
      return [...current, { ...product, quantity: Number(typed), formatted_quantity: formatted }].sort(
        (a, b) => a.page_number - b.page_number || String(a.product_name).localeCompare(String(b.product_name))
      );
    });
  }

  function mergeSavedQuantities(items, productId, typed) {
    setSheetQty((current) => {
      const next = { ...current };
      for (const item of items) next[item.id] = item.formatted_quantity;
      if (productId && !typed) delete next[productId];
      return next;
    });
  }

  async function reloadOrderList(id) {
    const res = await fetch(`/api/order?pdfId=${id}`);
    const data = await res.json();
    if (!res.ok) return [];
    const items = data.items || [];
    const saved = rememberScroll();
    setOrder(items);
    restoreScroll(saved);
    return items;
  }

  async function persistSheetQuantity(productId) {
    const pdfId = pdfIdRef.current;
    if (!pdfId || !(productId in sheetPending.current)) return true;
    const typed = String(sheetPending.current[productId] || "").trim();
    delete sheetPending.current[productId];
    clearTimeout(sheetSaveTimers.current[productId]);
    delete sheetSaveTimers.current[productId];
    if (typed && (!/^\d+$/.test(typed) || Number(typed) < 1)) {
      setError("Quantity must be a positive whole number.");
      return false;
    }
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId, items: [{ productId, quantity: typed }] }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!(productId in sheetPending.current)) sheetPending.current[productId] = typed;
        setError(data.error || "Could not save the quantity typed on the PDF.");
        return false;
      }
      setError("");
      const wasOrdered = orderRef.current.some((item) => item.id === productId);
      applyLocalQuantity(productId, typed);
      const items = await reloadOrderList(pdfId);
      if (!Object.keys(sheetPending.current).length) {
        mergeSavedQuantities(items, productId, typed);
        setSheetDirty(false);
      }
      return true;
    } catch (err) {
      if (!(productId in sheetPending.current)) sheetPending.current[productId] = typed;
      setError(err.message || "Could not save the quantity typed on the PDF.");
      return false;
    }
  }

  function scheduleSheetSave(productId, value) {
    sheetPending.current[productId] = value;
    clearTimeout(sheetSaveTimers.current[productId]);
    sheetSaveTimers.current[productId] = setTimeout(() => {
      persistSheetQuantity(productId);
    }, 400);
  }

  function changeSheetQuantity(productId, value, invalid) {
    if (invalid) {
      setError("Quantity must be a positive whole number.");
      return;
    }
    setError("");
    setSheetDirty(true);
    setSheetQty((current) => ({ ...current, [productId]: value }));
    applyLocalQuantity(productId, String(value || "").trim(), false);
    scheduleSheetSave(productId, value);
  }

  async function saveSheetQuantities() {
    const pendingIds = Object.keys(sheetPending.current);
    for (const productId of pendingIds) {
      const ok = await persistSheetQuantity(productId);
      if (!ok) return false;
    }
    if (!pdf?.id) return false;
    const saved = new Map(order.map((item) => [item.id, item.formatted_quantity]));
    const items = [];
    const ids = new Set([...Object.keys(sheetQty), ...saved.keys()]);
    for (const productId of ids) {
      const typed = String(sheetQty[productId] || "").trim();
      const previous = saved.get(productId) || "";
      if (typed === previous) continue;
      items.push({ productId, quantity: typed });
    }
    if (!items.length) {
      setSheetDirty(false);
      return true;
    }
    const res = await fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pdfId: pdf.id, items }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not save the quantities typed on the PDF.");
      return false;
    }
    setSheetDirty(false);
    const removed = items.some((item) => !item.quantity && saved.has(item.productId));
    await refreshOrder(pdf.id);
    return true;
  }

  function changeReviewQuantity(productId, value, invalid) {
    if (invalid) {
      setError("Quantity must be a positive whole number.");
      return;
    }
    setError("");
    setSheetQty((current) => ({ ...current, [productId]: value }));
  }

  function removeMotionMs() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420;
  }

  function commitReviewQuantity(productId, value) {
    const typed = String(value ?? "").trim();
    applyLocalQuantity(productId, typed);
    reviewSave.current = reviewSave.current.then(() => persistReviewQuantity(productId, typed));
    return reviewSave.current;
  }

  function commitDownloadReviewQuantity(productId, value) {
    const typed = String(value ?? "").trim();
    if (typed) {
      changeReviewQuantity(productId, typed, false);
      commitReviewQuantity(productId, typed);
      return;
    }
    if (leavingReviewTimers.current[productId]) return;
    setLeavingReview((current) => ({ ...current, [productId]: true }));
    leavingReviewTimers.current[productId] = window.setTimeout(() => {
      delete leavingReviewTimers.current[productId];
      changeReviewQuantity(productId, "", false);
      commitReviewQuantity(productId, "");
      setLeavingReview((current) => {
        const next = { ...current };
        delete next[productId];
        return next;
      });
    }, removeMotionMs());
  }

  async function persistReviewQuantity(productId, typed) {
    const pdfId = pdfIdRef.current;
    if (!pdfId) return false;
    if (typed && (!/^\d+$/.test(typed) || Number(typed) < 1)) {
      setError("Quantity must be a positive whole number.");
      return false;
    }
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId, items: [{ productId, quantity: typed }] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save that quantity.");
      setError("");
      applyLocalQuantity(productId, typed);
      const items = await reloadOrderList(pdfId);
      mergeSavedQuantities(items, productId, typed);
      setSheetDirty(false);
      return true;
    } catch (err) {
      setError(err.message || "Could not save that quantity.");
      return false;
    }
  }

  async function openDownloadReview() {
    if (!pdf?.id) return;
    setError("");
    setBusy("Saving quantities…");
    try {
      const ok = await saveSheetQuantities();
      if (!ok) {
        setBusy("");
        return;
      }
    } catch (err) {
      setBusy("");
      setError(err.message);
      return;
    }
    setBusy("");
    const res = await fetch(`/api/order?pdfId=${pdf.id}`);
    const data = await res.json();
    const items = res.ok ? data.items || [] : [];
    if (res.ok) setOrder(items);
    if (!items.length) {
      setError("Add at least one product quantity first.");
      return;
    }
    setReviewOpen(true);
  }

  async function reviewPdf() {
    if (!pdf?.id) return;
    setError("");
    setBusy("Preparing PDF…");
    try {
      const ok = await saveSheetQuantities();
      if (!ok) return;
      const res = await fetch("/api/pdf/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Could not prepare the PDF.");
      }
      await res.blob();
      const first = order[0];
      setPdfReviewPage(first?.page_number || 1);
      setPdfReviewZoom(1);
      setPdfReviewStamp(Date.now());
      setPdfReviewFailed(false);
      setPdfReviewOpen(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function prepareSharePdf() {
    setShareReady(false);
    shareFileRef.current = null;
    setError("");
    setBusy("Preparing PDF…");
    try {
      const ok = await saveSheetQuantities();
      if (!ok) return;
      const res = await fetch("/api/pdf/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Could not prepare the PDF.");
      }
      const blob = await res.blob();
      const filename =
        filenameFromContentDisposition(res.headers.get("Content-Disposition")) || orderPdfDownloadFilename();
      shareFileRef.current = new File([blob], filename, { type: "application/pdf" });
      setShareReady(true);
    } catch (err) {
      setError(err.message);
      setShareKind("");
    } finally {
      setBusy("");
    }
  }

  function openShare(kind) {
    if (!pdf?.id) return;
    setShareKind(kind);
    setShareEmail("");
    prepareSharePdf();
  }

  function downloadShareFile(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function confirmShare() {
    const file = shareFileRef.current;
    if (!file) return;
    const email = shareEmail.trim();
    if (shareKind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }
    setError("");
    const shareData = {
      files: [file],
      title: "Order PDF",
      text: shareKind === "email" ? `Order PDF for ${email}` : "Order PDF",
    };
    try {
      if (navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
        setShareKind("");
        return;
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
    downloadShareFile(file);
    if (shareKind === "email") {
      window.location.href = `mailto:${email}?subject=${encodeURIComponent("Order PDF")}`;
    } else {
      window.open("https://wa.me/", "_blank", "noopener");
    }
    setNotice(
      shareKind === "email"
        ? "PDF downloaded. Attach it in the email that opened."
        : "PDF downloaded. Attach it in WhatsApp."
    );
    setShareKind("");
  }

  async function downloadPdf() {
    if (!pdf?.id) return;
    setError("");
    const saved = await reviewSave.current;
    if (saved === false) return;
    setReviewOpen(false);
    setHistoryPromptOpen(true);
  }

  async function finishDownload(includeHistory) {
    if (!pdf?.id) return;
    setHistoryPromptOpen(false);
    setError("");
    if (includeHistory) {
      try {
        const historyRes = await fetch("/api/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pdfId: pdf.id }),
        });
        const historyData = await historyRes.json();
        if (!historyRes.ok) throw new Error(historyData.error || "Could not save this order to History.");
        rememberHistoryId(window.localStorage, pdf.id);
      } catch (err) {
        setError(err.message || "Could not save this order to History.");
        return;
      }
    }
    setBusy("Writing quantities into the original PDF…");
    setDownloadPhase("busy");
    try {
      const res = await fetch("/api/pdf/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Could not update the PDF.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        filenameFromContentDisposition(res.headers.get("Content-Disposition")) || orderPdfDownloadFilename();
      a.click();
      URL.revokeObjectURL(url);
      setDownloadPhase("done");
      setDownloadToast("Order PDF saved");
      window.clearTimeout(downloadToastRef.current);
      downloadToastRef.current = window.setTimeout(() => setDownloadToast(""), 3500);
      window.clearTimeout(downloadResetRef.current);
      downloadResetRef.current = window.setTimeout(() => setDownloadPhase("idle"), 2200);
    } catch (err) {
      setDownloadPhase("idle");
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function onPreviewClick(event) {
    if (!placing || !selected || !pdf?.id) return;
    const img = event.currentTarget;
    const rect = img.getBoundingClientRect();
    const scaleX = img.naturalWidth / rect.width;
    const scaleY = img.naturalHeight / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;
    const w = selected.qty_w || 28;
    const h = selected.qty_h || 16;
    const res = await fetch("/api/products/position", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pdfId: pdf.id,
        productId: selected.id,
        x: x - w / 2,
        y: y - h / 2,
        w,
        h,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not save the manual position.");
      return;
    }
    setSelected({ ...selected, qty_x: data.box.x, qty_y: data.box.y, qty_w: data.box.w, qty_h: data.box.h, box_status: "manual" });
    setCatalog((current) =>
      current.map((product) =>
        product.id === selected.id
          ? { ...product, qty_x: data.box.x, qty_y: data.box.y, qty_w: data.box.w, qty_h: data.box.h, box_status: "manual" }
          : product
      )
    );
    setPlacing(true);
    setNotice("Quantity box saved. Tap again if you want a different spot.");
  }

  const progressPct = useMemo(() => {
    if (!pdf?.pageCount) return pdf?.status === "ready" ? 100 : 8;
    return Math.round(((pdf.progressPage || 0) / pdf.pageCount) * 100);
  }, [pdf]);

  const showUpload = !restoring && !processing && (!ready || uploadOpen) && screen !== "history";
  const visibleHistory = useMemo(
    () => filterHistory(historyOrders, { week: historyWeek, date: historyDate, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    [historyOrders, historyWeek, historyDate]
  );

  return (
    <div className={`app-shell ${ready || screen === "history" ? "has-nav" : ""} ${ready && screen === "table" ? "is-table-screen" : ""} ${ready && screen === "order" && order.length ? "is-order-screen" : ""} ${layout !== "phone" ? `is-${layout}` : ""} ${layout !== "phone" ? "has-sidebar" : ""} ${ready && layout === "desktop" && screen !== "history" ? "has-rail" : ""} ${showUpload && !pdf ? "is-empty-sheet" : ""} ${sidebarMotion ? `is-sidebar-${sidebarMotion}` : ""}`}>
      <WelcomeUsama />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={onUploadPdf}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
      {layout !== "phone" ? (
        <SideNav
          screen={screen}
          orderCount={order.length}
          onChange={setScreen}
          collapsed={sidebarCollapsed}
          layout={layout}
          pdf={ready ? pdf : null}
          catalogCount={catalog.length}
          locked={!ready}
          onChoosePdf={() => pdfInputRef.current?.click()}
          onViewPdf={() => setScreen("preview")}
          onChangeCatalogue={() => setCatalogueOpen(true)}
          onToggle={() => {
            setSidebarCollapsed((current) => {
              const next = !current;
              window.localStorage.setItem("julia-cosmet-sidebar", next ? "collapsed" : "open");
              setSidebarMotion(next ? "collapsing" : "expanding");
              return next;
            });
          }}
        />
      ) : null}
      <div className="app-workspace">
      <header className={`app-header ${ready ? "is-compact" : ""} ${headerSearchOpen ? "is-searching" : ""} ${showUpload && !pdf && layout === "phone" ? "is-empty-phone" : ""}`}>
        <div className="header-sheet">
          {layout === "phone" && !headerSearchOpen ? (
            <PhoneMenuButton open={phoneMenuOpen} onClick={() => setPhoneMenuOpen((current) => !current)} />
          ) : null}
          {headerSearchOpen ? (
            <label className="header-search">
              <span className="sr-only">Search products by name, brand, or code</span>
              <input
                ref={headerSearchRef}
                type="search"
                value={screen === "table" ? tableSearch : catalogQuery}
                onChange={(event) => {
                  if (screen === "table") setTableSearch(event.target.value);
                  else setCatalogQuery(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setHeaderSearchOpen(false);
                }}
                placeholder="Search products"
                autoComplete="off"
              />
            </label>
          ) : (
            <div className="sheet-copy">
              <p className="eyebrow">{layout === "phone" ? "Order sheet" : !pdf ? "No order sheet yet" : pdf.name}</p>
              <h1 className="title">{layout === "phone" ? "Julia Cosmet" : screen === "history" ? "History" : !pdf ? "Upload order sheet" : ({ products: "Products", table: "Catalogue table", scan: "Scan", order: "My order", preview: "PDF preview", history: "History" }[screen] || "Julia Cosmet")}</h1>
            </div>
          )}
          <div className="header-actions">
            {ready && (screen === "products" || screen === "table") && !headerSearchOpen ? (
              <button
                type="button"
                className="header-icon"
                aria-label="Search name, brand, or code"
                onClick={() => setHeaderSearchOpen(true)}
              >
                <Search size={18} aria-hidden="true" />
              </button>
            ) : null}
            {headerSearchOpen ? (
              <button
                type="button"
                className="header-icon"
                aria-label="Close search"
                onClick={() => setHeaderSearchOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {ready && !showUpload ? (
        <section className="source" aria-label="Source catalogue">
          <div className="file-ico" aria-hidden="true">
            <FileText size={20} />
          </div>
          <div className="source-meta">
            <div className="source-name">{pdf.name}</div>
            <div className="source-sub">
              {pdf.pageCount} {pdf.pageCount === 1 ? "page" : "pages"}
            </div>
          </div>
          <button type="button" className="link-btn" disabled={Boolean(busy)} onClick={() => setScreen("preview")}>
            View
          </button>
          <button
            type="button"
            className="link-btn"
            disabled={Boolean(busy)}
            onClick={() => setCatalogueOpen(true)}
          >
            Change
          </button>
        </section>
      ) : null}

      <main className={`app-main ${ready && (screen === "products" || screen === "table") ? "is-catalog" : ""} ${ready && screen === "table" ? "is-table" : ""} ${ready && screen === "order" ? "is-order" : ""} ${ready && screen === "preview" ? "is-preview" : ""}`}>
        {restoring ? <p className="empty-copy" role="status">Loading your order sheet…</p> : null}
        {error ? <div className="banner banner-error" role="alert">{error}</div> : null}
        {notice ? <div className="banner banner-ok" role="status">{notice}</div> : null}
        {busy && !/^(Preparing PDF|Saving quantities|Writing quantities)/.test(busy) ? (
          /^Uploading PDF/.test(busy) ? (
            <div className="banner banner-busy banner-upload" role="status" aria-live="polite">
              <progress className="banner-upload-progress" max={100} value={uploadPct} aria-label="PDF upload progress" />
              <span className="banner-upload-fill" style={{ width: `${uploadPct}%` }} aria-hidden="true" />
              <span className="banner-upload-label">{busy}</span>
            </div>
          ) : (
            <div className="banner banner-busy" role="status">{busy}</div>
          )
        ) : null}

        {processing ? (
          <div className="progress-block" role="status" aria-live="polite">
            <div className="progress-track" aria-hidden="true">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="helper-copy">{pdf?.progressMessage || "Processing the uploaded PDF…"}</p>
          </div>
        ) : null}

        {showUpload ? (
          <div className="upload-home">
            <section
              className={`upload-drop${dropActive ? " is-drop" : ""}`}
              onDragEnter={(event) => {
                event.preventDefault();
                setDropActive(true);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget)) return;
                setDropActive(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDropActive(false);
                uploadPdfFile(event.dataTransfer.files?.[0]);
              }}
            >
              <div className="upload-hero" aria-hidden="true">
                <FileText size={42} />
                <span className="upload-hero-pdf">PDF</span>
                <span className="upload-hero-up"><Upload size={16} /></span>
              </div>
              <h2>{pdf ? "Change this order sheet" : "Upload this week's order sheet"}</h2>
              <p className="upload-copy">
                {pdf
                  ? "Choose a new supplier PDF, or remove the current file."
                  : "Add the PDF from your supplier. We'll read every product from it so you can start choosing quantities."}
              </p>
              <button type="button" className="primary-button upload-choose" onClick={() => pdfInputRef.current?.click()}>
                <Upload size={16} aria-hidden="true" />
                Choose PDF
              </button>
              <p className="upload-drop-copy">or drag and drop the file here</p>
              <button type="button" className="ghost-button upload-history" onClick={() => setScreen("history")}>
                View history
              </button>
              <div className="upload-chips">
                <span>PDF only</span>
                <span>One file</span>
                <span>Up to {MAX_PDF_LABEL}</span>
              </div>
              {pdf ? (
                <div className="upload-change-actions">
                  <button type="button" className="ghost-button" onClick={() => ready && setUploadOpen(false)}>
                    Close
                  </button>
                  <button type="button" className="ghost-button" onClick={deletePdf}>
                    Remove PDF
                  </button>
                </div>
              ) : null}
            </section>
            <div className="upload-side">
              <section className="upload-help">
                <h2>How it works</h2>
                <ol>
                  <li>
                    <b>1</b>
                    <div>
                      <strong>Upload the PDF</strong>
                      <span>The weekly order sheet from your supplier.</span>
                    </div>
                  </li>
                  <li>
                    <b>2</b>
                    <div>
                      <strong>Choose quantities</strong>
                      <span>Use Products, Table or Scan to build the order.</span>
                    </div>
                  </li>
                  <li>
                    <b>3</b>
                    <div>
                      <strong>Send it</strong>
                      <span>Download the PDF or send it on WhatsApp or email.</span>
                    </div>
                  </li>
                </ol>
              </section>
              {recentSheets.length ? (
                <section className="upload-recent">
                  <h2>Recent order sheets</h2>
                  <ul>
                    {recentSheets.map((sheet) => (
                      <li key={sheet.id}>
                        <span className="recent-pdf" aria-hidden="true">PDF</span>
                        <div>
                          <strong>{sheet.name}</strong>
                          <span>
                            {[recentSheetAge(sheet.savedAt), sheet.pageCount ? `${sheet.pageCount} ${sheet.pageCount === 1 ? "page" : "pages"}` : "", sheet.productCount ? `${sheet.productCount} products` : ""].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                        <button type="button" className="ghost-button" onClick={() => openRecentSheet(sheet.id)}>Use</button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
        ) : null}

        {ready && screen === "products" ? (
          <>
            <div className="catalog-filters" role="navigation" aria-label="Product filters">
              <button type="button" aria-pressed={catalogFilter === "all"} className={catalogFilter === "all" ? "is-selected" : ""} onClick={() => setCatalogFilter("all")}>
                All <span>{catalogFilters.total}</span>
              </button>
              <button type="button" aria-pressed={catalogFilter === "order"} className={catalogFilter === "order" ? "is-selected" : ""} onClick={() => setCatalogFilter("order")}>
                In order <span>{catalogFilters.inOrder}</span>
              </button>
              {catalogFilters.brands.map((brand) => {
                const tone = categoryTone(brand.name);
                return (
                  <button
                    key={brand.name}
                    type="button"
                    aria-pressed={catalogFilter === brand.name}
                    className={catalogFilter === brand.name ? "is-selected" : ""}
                    onClick={() => setCatalogFilter(brand.name)}
                  >
                    <i style={{ background: tone.mark }} />
                    {brand.name.toLowerCase().replace(/(^|[\s/-])([a-z])/g, (_, prefix, letter) => `${prefix}${letter.toUpperCase()}`).replace(/\b(Of|And)\b/g, (word) => word.toLowerCase())}
                    <span>{brand.count}</span>
                  </button>
                );
              })}
            </div>
            {catalogQueryDebounced.trim() ? (
              <p className="helper-copy">
                {catalogView.matchCount} matching product{catalogView.matchCount === 1 ? "" : "s"}
              </p>
            ) : null}
            {!catalog.length ? (
              <p className="empty-copy" role="status">Loading products…</p>
            ) : (
              <VirtualCatalog
                rows={filteredCatalogRows}
                statRows={catalogView.rows}
                values={sheetQty}
                resetKey={`${catalogQueryDebounced}|${catalogFilter}`}
                emptyLabel="No products match"
                onQuantityChange={changeSheetQuantity}
                onQuantityCommit={(productId) => {
                  if (productId in sheetPending.current) persistSheetQuantity(productId);
                }}
              />
            )}
          </>
        ) : null}

        {ready && screen === "table" ? (
          <section className="table-sheet" aria-label="Order table">
            <div className="table-sheet-head">
              {tableSearchDebounced.trim() ? (
                <p className="helper-copy">
                  {tableProducts.length} matching product{tableProducts.length === 1 ? "" : "s"}
                </p>
              ) : (
                <PageSwitcher
                  page={previewPage}
                  pageCount={pdf.pageCount}
                  onPage={(page) => setPreviewPage(Math.min(pdf.pageCount, Math.max(1, page)))}
                />
              )}
            </div>
            <div ref={orderTableScrollRef} className="order-table-scroll" role="region" aria-label="Order table products">
              <OrderSheetTable
                page={pdf.pages?.find((page) => page.page_number === previewPage) || pdf.pages?.[0]}
                products={tableProducts}
                headingById={headingById}
                showPage={Boolean(tableSearchDebounced.trim())}
                singleColumn={phoneLayout}
                values={sheetQty}
                onChange={changeSheetQuantity}
                onCommit={(productId) => {
                  if (productId in sheetPending.current) persistSheetQuantity(productId);
                }}
              />
            </div>
          </section>
        ) : null}

        {ready && screen === "scan" ? (
          <ScanCapture
            ready={ready}
            busy={Boolean(busy)}
            photoPreview={photoPreview}
            photoPhase={photoPhase}
            ocrText={ocrText}
            matches={matches}
            searchResults={scanResults}
            selected={selected}
            quantity={quantity}
            error={error}
            photoInputRef={photoInputRef}
            cameraInputRef={cameraInputRef}
            onPhoto={onPhoto}
            searchValue={scanQuery}
            onSearchChange={(value) => {
              setScanQuery(value);
              setPhotoPhase((current) => (current === "missing" ? current : current));
            }}
            onSelect={selectProduct}
            onQuantityChange={(next, invalid) => {
              const checked = nextQuantityValue(quantity, next);
              setQuantity(invalid ? quantity : checked.value);
              setError(invalid || checked.invalid ? "Quantity must be a positive whole number." : "");
            }}
            onConfirm={addToOrder}
          />
        ) : null}

        {ready && screen === "order" ? (
          <OrderSummary
            order={order}
            headingById={headingById}
            quantities={sheetQty}
            busy={Boolean(busy) || downloadPhase !== "idle"}
            downloadPhase={downloadPhase}
            onQuantityChange={changeReviewQuantity}
            onQuantityCommit={commitReviewQuantity}
            onReviewPdf={reviewPdf}
            onDownload={openDownloadReview}
            onEmail={() => openShare("email")}
            onWhatsApp={() => openShare("whatsapp")}
            onGoProducts={() => setScreen("products")}
          />
        ) : null}

        {screen === "history" ? (
          <HistoryScreen
            orders={visibleHistory}
            week={historyWeek}
            date={historyDate}
            loading={historyLoading}
            error={historyError}
            onWeek={(next) => {
              setHistoryDate("");
              setHistoryWeek(next);
            }}
            onDate={(next) => setHistoryDate(next)}
          />
        ) : null}

        {ready && screen === "preview" ? (
          <section className="preview-screen">
            <div className="preview-controls">
              <PreviewToolbar
                page={previewPage}
                pageCount={pdf.pageCount}
                zoom={previewZoom}
                onPage={(page) => {
                  setPreviewPage(Math.min(pdf.pageCount, Math.max(1, page)));
                  setPlacing(false);
                }}
                onZoomIn={() => setPreviewZoom((zoom) => Math.min(2.5, Number((zoom + 0.25).toFixed(2))))}
                onZoomOut={() => setPreviewZoom((zoom) => Math.max(1, Number((zoom - 0.25).toFixed(2))))}
              />
            </div>
            <div className="preview-stage">
              <div className={`preview-canvas${placing ? " is-placing" : ""}`} style={{ width: `${previewZoom * 100}%` }}>
                <img
                  src={`/api/pdf/${pdf.id}/page/${previewPage}`}
                  alt={`PDF page ${previewPage}`}
                  onClick={onPreviewClick}
                  className={placing ? "cursor-crosshair" : ""}
                />
                <SheetQuantityInputs
                  page={pdf.pages?.find((page) => page.page_number === previewPage)}
                  products={catalog.filter((product) => product.page_number === previewPage)}
                  values={sheetQty}
                  onChange={changeSheetQuantity}
                  onCommit={(productId) => {
                    if (productId in sheetPending.current) persistSheetQuantity(productId);
                  }}
                />
                <PreviewMarkers
                  page={pdf.pages?.find((page) => page.page_number === previewPage)}
                  orderItems={order.filter((item) => item.page_number === previewPage)}
                  selected={selected?.page_number === previewPage ? selected : null}
                />
              </div>
            </div>
            <button
              type="button"
              className="preview-download"
              disabled={Boolean(busy) || (!order.length && !sheetDirty)}
              onClick={openDownloadReview}
              aria-label="Download PDF"
            >
              <Download size={22} aria-hidden="true" />
            </button>
          </section>
        ) : null}
      </main>
      </div>

      {ready && layout === "desktop" && screen !== "history" ? (
        <OrderRail
          screen={screen}
          pdf={pdf}
          previewPage={previewPage}
          order={order}
          headingById={headingById}
          quantities={sheetQty}
          busy={Boolean(busy) || downloadPhase !== "idle"}
          downloadPhase={downloadPhase}
          onQuantityChange={changeReviewQuantity}
          onQuantityCommit={commitReviewQuantity}
          onReviewPdf={reviewPdf}
          onDownload={openDownloadReview}
          onEmail={() => openShare("email")}
          onWhatsApp={() => openShare("whatsapp")}
          onOpenPreview={() => setScreen("preview")}
        />
      ) : null}

      {layout === "phone" ? (
        <PhoneNavDrawer
          open={phoneMenuOpen}
          screen={screen}
          locked={!ready}
          pdf={pdf}
          catalogCount={catalog.length}
          onChange={setScreen}
          onClose={() => setPhoneMenuOpen(false)}
        />
      ) : null}

      {ready || screen === "history" ? <BottomNav screen={screen} orderCount={order.length} onChange={setScreen} /> : null}

      {catalogueOpen && pdf ? (
        <div
          className="dialog-backdrop catalogue-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="catalogue-sheet-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setCatalogueOpen(false);
          }}
        >
          <div className="catalogue-sheet">
            <div className="catalogue-handle" aria-hidden="true" />
            <h2 id="catalogue-sheet-title">Catalogue</h2>
            <p className="catalogue-meta">
              {pdf.name} · {pdf.pageCount} {pdf.pageCount === 1 ? "page" : "pages"}
              {catalog.length ? ` · ${catalog.length} products` : ""}
            </p>
            <button
              type="button"
              className="catalogue-option is-primary"
              onClick={() => {
                setCatalogueOpen(false);
                setScreen("preview");
              }}
            >
              <span className="catalogue-ico" aria-hidden="true">
                <FileIcon size={22} />
              </span>
              <span>
                <b>View catalogue PDF</b>
                <span>Open the original supplier sheet</span>
              </span>
            </button>
            <button
              type="button"
              className="catalogue-option"
              onClick={() => {
                setCatalogueOpen(false);
                pdfInputRef.current?.click();
              }}
            >
              <span className="catalogue-ico is-muted" aria-hidden="true">
                <ArrowLeftRight size={22} />
              </span>
              <span>
                <b>Change catalogue</b>
                <span>Upload a newer order sheet PDF</span>
              </span>
            </button>
            <button
              type="button"
              className="catalogue-remove"
              onClick={() => {
                setCatalogueOpen(false);
                deletePdf();
              }}
            >
              Remove PDF
            </button>
          </div>
        </div>
      ) : null}

      {pdfReviewOpen ? (
        <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="pdf-review-title">
          <div className="dialog-card pdf-review-card">
            <div className="dialog-body">
              <div className="pdf-review-head">
                <h2 id="pdf-review-title">Review PDF</h2>
                <button type="button" className="ghost-button" onClick={() => setPdfReviewOpen(false)}>
                  Close
                </button>
              </div>
              <PreviewToolbar
                page={pdfReviewPage}
                pageCount={pdf.pageCount}
                zoom={pdfReviewZoom}
                onPage={(page) => {
                  setPdfReviewFailed(false);
                  setPdfReviewPage(Math.min(pdf.pageCount, Math.max(1, page)));
                }}
                onZoomIn={() => setPdfReviewZoom((zoom) => Math.min(2.5, Number((zoom + 0.25).toFixed(2))))}
                onZoomOut={() => setPdfReviewZoom((zoom) => Math.max(1, Number((zoom - 0.25).toFixed(2))))}
              />
              <div className="pdf-review-stage">
                <div className="pdf-review-canvas" style={{ width: `${pdfReviewZoom * 100}%` }}>
                  {pdfReviewFailed ? (
                    <p className="helper-copy">Could not open the review PDF.</p>
                  ) : (
                    <img
                      src={`/api/pdf/${pdf.id}/review-page/${pdfReviewPage}?v=${pdfReviewStamp}`}
                      alt={`Reviewed PDF page ${pdfReviewPage}`}
                      onError={() => setPdfReviewFailed(true)}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {shareKind ? (
        <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="share-order-title">
          <div className="dialog-card">
            <div className="dialog-body">
              <h2 id="share-order-title">{shareKind === "email" ? "Email PDF" : "WhatsApp PDF"}</h2>
              <p className="helper-copy">
                {shareKind === "email"
                  ? "Enter the email address. On a phone, choose Gmail or your mail app and the PDF will be attached."
                  : "On a phone, choose WhatsApp and the PDF will be attached."}
              </p>
              {shareKind === "email" ? (
                <label className="share-email">
                  Send to
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={shareEmail}
                    onChange={(event) => setShareEmail(event.target.value)}
                    placeholder="name@example.com"
                  />
                </label>
              ) : null}
              <p className="helper-copy share-status">{shareReady ? "PDF is ready." : "Preparing the PDF…"}</p>
            </div>
            <div className="dialog-actions">
              <button type="button" className="primary-button" disabled={!shareReady || Boolean(busy)} onClick={confirmShare}>
                {shareKind === "email" ? "Open email" : "Open WhatsApp"}
              </button>
              <button type="button" className="ghost-button" onClick={() => setShareKind("")}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {historyPromptOpen ? (
        <dialog
          ref={historyDialogRef}
          className="history-dialog"
          aria-labelledby="history-prompt-title"
          onCancel={(event) => {
            event.preventDefault();
            setHistoryPromptOpen(false);
            setReviewOpen(true);
          }}
        >
          <h2 id="history-prompt-title">Add this order to History?</h2>
          <p>Save the PDF name, products, brands, and quantities from this download.</p>
          <div className="dialog-actions">
            <button type="button" className="primary-button" onClick={() => finishDownload(true)}>
              Yes, add to History
            </button>
            <button type="button" className="ghost-button" onClick={() => finishDownload(false)}>
              No, just download
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                setHistoryPromptOpen(false);
                setReviewOpen(true);
              }}
            >
              Cancel
            </button>
          </div>
        </dialog>
      ) : null}

      {reviewOpen ? (
        <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="download-review-title">
          <div className="dialog-card">
            <div className="dialog-body">
              <h2 id="download-review-title">Review order before download</h2>
              <p className="helper-copy">Check every product, category, and quantity. Use plus to add, or trash to reduce. At 1, trash removes the product.</p>
              {order.length ? (
                order.map((item) => {
                  const category = orderCategory(item, headingById);
                  const tone = categoryTone(category);
                  const label = item.product_code || item.product_name;
                  return (
                    <div key={item.id} className={`review-line${leavingReview[item.id] ? " is-leaving" : ""}`}>
                      <div className="review-copy">
                        <p className="product-name">{item.product_name}</p>
                        <p className="product-meta">
                          {item.product_code || "No code"} · page {item.page_number}
                        </p>
                        <span className="category-chip" style={{ background: tone.bg, color: tone.ink }}>
                          {category}
                        </span>
                      </div>
                      <div className="review-controls">
                        <QuantityStepper
                          compact
                          disabled={Boolean(leavingReview[item.id])}
                          value={sheetQty[item.id] ?? String(item.quantity || "")}
                          label={label}
                          onChange={(next, invalid) => {
                            if (!invalid && !String(next || "").trim()) return;
                            changeReviewQuantity(item.id, next, invalid);
                          }}
                          onCommit={(next) => commitDownloadReviewQuantity(item.id, next)}
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="empty-copy">No products left in the order.</p>
              )}
            </div>
            <div className="dialog-actions">
              <button type="button" className="primary-button" onClick={downloadPdf} disabled={!order.length}>
                Confirm and download
              </button>
              <button type="button" className="ghost-button" onClick={() => setReviewOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className={`dl-toast${downloadToast ? " show" : ""}`} role="status" aria-live="polite">
        {downloadToast}
      </div>
    </div>
  );
}

function tableColumns(products, pageWidth) {
  const columns = sheetColumns(products, pageWidth);
  if (columns.length <= 2) return columns;
  const ordered = columns.flatMap((column) => column.products);
  const splitAt = Math.ceil(ordered.length / 2);
  return [
    { x: 0, products: ordered.slice(0, splitAt) },
    { x: 1, products: ordered.slice(splitAt) },
  ];
}

function OrderSheetTable({ page, products, headingById, values, onChange, onCommit, showPage, singleColumn }) {
  if (!products.length) {
    return <p className="empty-copy">{showPage ? "No products match" : "No products were read on this page."}</p>;
  }
  const pageNumbers = [...new Set(products.map((product) => product.page_number))].sort((a, b) => a - b);
  return (
    <div className="sheet-table">
      {pageNumbers.map((pageNumber) => {
        const pageProducts = products.filter((product) => product.page_number === pageNumber);
        const columns = singleColumn
          ? [{ x: 0, products: tableColumns(pageProducts, page?.render_width).flatMap((column) => column.products) }]
          : tableColumns(pageProducts, page?.render_width);
        return (
          <div key={pageNumber} className="sheet-table-page">
            {showPage ? <h3>Page {pageNumber}</h3> : null}
            <div className="sheet-table-headrow" aria-hidden="true">
              <span>Product</span>
              <span>Size</span>
              <span>Page</span>
              <span>Qty</span>
            </div>
            <div
              className={`sheet-table-columns ${columns.length > 1 ? "is-split" : ""}`}
              style={{ "--sheet-cols": columns.length }}
            >
              {columns.map((column) => {
                let lastBrand = "";
                return (
                  <div key={`${pageNumber}-${column.x}`} className="sheet-table-column">
                    <ul>
                      {column.products.map((product) => {
                        const brand = String(headingById?.get(product.id) || product.brand || "").trim();
                        const heading = brand && brand !== lastBrand ? brand : "";
                        if (brand) lastBrand = brand;
                        const value = values[product.id] || "";
                        return (
                          <Fragment key={product.id}>
                            {heading ? (
                              <li
                                className="sheet-table-brand"
                                style={{
                                  "--brand": categoryTone(heading).mark,
                                  "--brand-bg": categoryTone(heading).bg,
                                  color: categoryTone(heading).ink,
                                }}
                              >
                                <span className="sheet-table-brand-dot" style={{ background: categoryTone(heading).mark }} />
                                {heading}
                              </li>
                            ) : null}
                            <li className="sheet-table-row">
                              <div className="sheet-table-copy">
                                <p className="sheet-table-name">{product.product_name}</p>
                                <p className="sheet-table-meta">
                                  {[product.product_code, product.size_variant, brand, showPage ? `Page ${product.page_number}` : ""]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                              <span className="sheet-table-size">{product.size_variant || "—"}</span>
                              <span className="sheet-table-page-no">{showPage || product.page_number ? product.page_number : ""}</span>
                              <QuantityStepper
                                compact
                                value={value}
                                label={product.product_code || product.product_name}
                                onChange={(next, invalid) => onChange(product.id, next, invalid)}
                                onCommit={() => onCommit?.(product.id)}
                              />
                            </li>
                          </Fragment>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SheetQuantityInputs({ page, products, values, onChange, onCommit }) {
  if (!page?.render_width || !page?.render_height) return null;
  return (
    <>
      {products.map((product) => {
        if (product.qty_x == null || product.qty_w == null) return null;
        const left = `${(product.qty_x / page.render_width) * 100}%`;
        const top = `${(product.qty_y / page.render_height) * 100}%`;
        const width = `${(product.qty_w / page.render_width) * 100}%`;
        const height = `${(product.qty_h / page.render_height) * 100}%`;
        const value = values[product.id] || "";
        return (
          <Fragment key={product.id}>
            <input
              value={value}
              {...quantityFieldProps}
              onChange={(event) => {
                const next = nextQuantityValue(value, event.target.value);
                onChange(product.id, next.value, next.invalid);
              }}
              onBlur={() => onCommit?.(product.id)}
              aria-label={`Quantity for ${product.product_code || product.product_name}`}
              title={`${product.product_code || ""} ${product.product_name}`.trim()}
              className="qty-overlay absolute rounded-sm bg-white/80 px-0 text-transparent caret-stone-900 outline-none focus:bg-white"
              style={{ left, top, width, height }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute z-10 flex items-center justify-center overflow-hidden font-normal text-stone-900"
              style={{
                left,
                top,
                width,
                height,
                containerType: "size",
              }}
            >
              <span style={{ fontSize: "78cqh", lineHeight: 1, fontWeight: 400 }}>{value}</span>
            </span>
          </Fragment>
        );
      })}
    </>
  );
}

function PreviewMarkers({ page, orderItems, selected }) {
  if (!page?.render_width || !page?.render_height) return null;
  const boxStyle = (item) => ({
    left: `${(item.qty_x / page.render_width) * 100}%`,
    top: `${(item.qty_y / page.render_height) * 100}%`,
    width: `${(item.qty_w / page.render_width) * 100}%`,
    height: `${(item.qty_h / page.render_height) * 100}%`,
  });
  return (
    <>
      {selected?.qty_x != null && !orderItems.some((item) => item.id === selected.id) ? (
        <div
          className="qty-marker pointer-events-none absolute rounded-sm"
          style={boxStyle(selected)}
        />
      ) : null}
    </>
  );
}
