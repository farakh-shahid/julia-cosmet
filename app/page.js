"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { uploadPresigned } from "@vercel/blob/client";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import {
  BottomNav,
  OrderSummary,
  PreviewToolbar,
  QuantityStepper,
  ScanCapture,
  VirtualCatalog,
  buildCatalogRows,
  nextQuantityValue,
  productMatchesQuery,
  quantityFieldProps,
} from "../components/ordering";
import { filenameFromContentDisposition, orderPdfDownloadFilename } from "../lib/download-filename";

async function hostedMode() {
  const res = await fetch("/api/config");
  const data = await res.json();
  return Boolean(data.hosted);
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
  const [screen, setScreen] = useState("table");
  const [catalog, setCatalog] = useState([]);
  const [sheetQty, setSheetQty] = useState({});
  const [sheetDirty, setSheetDirty] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogQueryDebounced, setCatalogQueryDebounced] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [tableSearchDebounced, setTableSearchDebounced] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editQty, setEditQty] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(true);
  const [productsSearchOpen, setProductsSearchOpen] = useState(false);
  const [phoneLayout, setPhoneLayout] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const pollRef = useRef(null);
  const photoInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const pdfIdRef = useRef(null);
  const sheetSaveTimers = useRef({});
  const sheetPending = useRef({});
  const pdfInputRef = useRef(null);
  const orderTableScrollRef = useRef(null);
  const productsSearchRef = useRef(null);
  pdfIdRef.current = pdf?.id || null;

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
              setScreen("table");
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
            setScreen("table");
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
          setScreen("table");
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
    const media = window.matchMedia("(max-width: 719px)");
    const update = () => setPhoneLayout(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (screen !== "products") setProductsSearchOpen(false);
  }, [screen]);

  useEffect(() => {
    if (productsSearchOpen) productsSearchRef.current?.focus();
  }, [productsSearchOpen]);

  useEffect(() => {
    const timer = setTimeout(() => setTableSearchDebounced(tableSearch), 180);
    return () => clearTimeout(timer);
  }, [tableSearch]);

  useEffect(() => {
    if (orderTableScrollRef.current) orderTableScrollRef.current.scrollTop = 0;
  }, [previewPage, tableSearchDebounced, screen]);

  async function onUploadPdf(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setBusy("Uploading PDF…");
    setSelected(null);
    setMatches([]);
    setOrder([]);
    setUploadOpen(false);
    try {
      let res;
      if (await hostedMode()) {
        const blob = await uploadPresigned(`uploads/${file.name || "order.pdf"}`, file, {
          access: "private",
          handleUploadUrl: "/api/blob/upload",
          contentType: file.type || "application/pdf",
        });
        res = await fetch("/api/pdf/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: file.name || "order.pdf", blobUrl: blob.url }),
        });
      } else {
        const form = new FormData();
        form.append("file", file);
        res = await fetch("/api/pdf/upload", { method: "POST", body: form });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid PDF file.");
      window.localStorage.setItem("julia-cosmet-pdf-id", data.id);
      const status = await refreshPdf(data.id);
      setPdf(status);
      watchPdf(data.id);
    } catch (err) {
      setBusy("");
      setError(err.message);
      setUploadOpen(true);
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

  async function reloadOrderList(id) {
    const res = await fetch(`/api/order?pdfId=${id}`);
    const data = await res.json();
    if (!res.ok) return [];
    const items = data.items || [];
    setOrder(items);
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
      const items = await reloadOrderList(pdfId);
      if (!Object.keys(sheetPending.current).length) {
        const next = {};
        for (const item of items) next[item.id] = item.formatted_quantity;
        setSheetQty(next);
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
    await refreshOrder(pdf.id);
    return true;
  }

  async function saveEditedQuantity(item) {
    if (!pdf?.id || !item) return;
    setError("");
    setNotice("");
    setBusy("Saving quantity…");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id, productId: item.id, quantity: editQty }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid quantity.");
      await refreshOrder(pdf.id);
      setSheetQty((current) => ({ ...current, [item.id]: data.formatted }));
      setEditingId(null);
      setEditQty("");
      setPreviewPage(item.page_number || 1);
      setNotice(`Updated ${item.product_name} to ${data.formatted}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function removeOrderLine(item) {
    if (!pdf?.id || !item) return;
    setError("");
    setNotice("");
    setBusy("Removing product…");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id, items: [{ productId: item.id, quantity: "" }] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove that product.");
      await refreshOrder(pdf.id);
      setSheetQty((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      if (editingId === item.id) {
        setEditingId(null);
        setEditQty("");
      }
      setNotice(`Removed ${item.product_name} from the order.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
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
    setBusy("Saving quantities…");
    try {
      const ok = await saveSheetQuantities();
      if (!ok) return;
      const first = order[0];
      if (first?.page_number) setPreviewPage(first.page_number);
      setScreen("preview");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function downloadPdf() {
    if (!pdf?.id) return;
    setError("");
    setReviewOpen(false);
    setBusy("Writing quantities into the original PDF…");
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
      setNotice("Updated PDF downloaded.");
    } catch (err) {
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
    setPlacing(false);
    setNotice("Quantity box saved.");
  }

  const progressPct = useMemo(() => {
    if (!pdf?.pageCount) return pdf?.status === "ready" ? 100 : 8;
    return Math.round(((pdf.progressPage || 0) / pdf.pageCount) * 100);
  }, [pdf]);

  const showUpload = !restoring && !processing && (!ready || uploadOpen);

  return (
    <div className={`app-shell ${ready ? "has-nav" : ""} ${ready && screen === "table" ? "is-table-screen" : ""}`}>
      <header className={`app-header ${ready ? "is-compact" : ""} ${productsSearchOpen ? "is-searching" : ""}`}>
        <h1 className="sr-only">Julia Cosmet</h1>
        <div className="header-sheet">
          {productsSearchOpen ? (
            <label className="header-search">
              <span className="sr-only">Search products by name, brand, or code</span>
              <input
                ref={productsSearchRef}
                type="search"
                value={catalogQuery}
                onChange={(event) => setCatalogQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setProductsSearchOpen(false);
                }}
                placeholder="Search name, brand, or code"
                autoComplete="off"
              />
            </label>
          ) : (
            <div className="sheet-copy">
              <p className="pdf-name">{pdf ? pdf.name : "Upload an order sheet"}</p>
            </div>
          )}
          <div className="header-actions">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={onUploadPdf}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            {ready && screen === "products" && !productsSearchOpen ? (
              <button
                type="button"
                className="header-icon"
                aria-label="Search name, brand, or code"
                onClick={() => setProductsSearchOpen(true)}
              >
                <Search size={16} aria-hidden="true" />
              </button>
            ) : null}
            {ready ? (
              <>
                <button
                  type="button"
                  className="header-change header-view-pdf"
                  disabled={Boolean(busy)}
                  onClick={() => setScreen("preview")}
                >
                  View PDF
                </button>
                <button
                  type="button"
                  className="header-change"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setUploadOpen(true);
                    pdfInputRef.current?.click();
                  }}
                >
                  Change
                </button>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main className={`app-main ${ready && (screen === "products" || screen === "table") ? "is-catalog" : ""} ${ready && screen === "table" ? "is-table" : ""}`}>
        {restoring ? <p className="empty-copy" role="status">Loading your order sheet…</p> : null}
        {error ? <div className="banner banner-error" role="alert">{error}</div> : null}
        {notice ? <div className="banner banner-ok" role="status">{notice}</div> : null}
        {busy ? <div className="banner banner-busy" role="status">{busy}</div> : null}

        {processing ? (
          <div className="progress-block" role="status" aria-live="polite">
            <div className="progress-track" aria-hidden="true">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="helper-copy">{pdf?.progressMessage || "Processing the uploaded PDF…"}</p>
          </div>
        ) : null}

        {showUpload ? (
          <section className="upload-panel">
            <h2>{pdf ? "Change order PDF" : "Upload order PDF"}</h2>
            <p className="upload-copy">
              {pdf
                ? "Choose a new supplier PDF, or remove the current file."
                : "Upload the weekly supplier PDF to start ordering."}
            </p>
            <button type="button" className="primary-button choose-pdf" onClick={() => pdfInputRef.current?.click()}>
              Choose PDF
            </button>
            <p className="helper-copy">PDF from the supplier, one file.</p>
            {pdf ? (
              <div className="header-actions" style={{ marginTop: "0.7rem" }}>
                <button type="button" className="ghost-button" onClick={() => ready && setUploadOpen(false)}>
                  Close
                </button>
                <button type="button" className="ghost-button" onClick={deletePdf}>
                  Remove PDF
                </button>
              </div>
            ) : null}
          </section>
        ) : null}

        {ready && screen === "products" ? (
          <>
            {catalogQueryDebounced.trim() ? (
              <p className="helper-copy">
                {catalogView.matchCount} matching product{catalogView.matchCount === 1 ? "" : "s"}
              </p>
            ) : null}
            {!catalog.length ? (
              <p className="empty-copy" role="status">Loading products…</p>
            ) : (
              <VirtualCatalog
                rows={catalogView.rows}
                values={sheetQty}
                resetKey={catalogQueryDebounced}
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
                <nav className="table-page-nav" aria-label="PDF pages">
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={previewPage <= 1}
                    onClick={() => setPreviewPage((page) => Math.max(1, page - 1))}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <p>
                    Page {previewPage} of {pdf.pageCount}
                  </p>
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={previewPage >= pdf.pageCount}
                    onClick={() => setPreviewPage((page) => Math.min(pdf.pageCount, page + 1))}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>
            <label className="search-label" htmlFor="table-search">Search name, brand, or code</label>
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input
                id="table-search"
                type="search"
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder="Example: custard"
                autoComplete="off"
              />
            </label>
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
            editingId={editingId}
            editQty={editQty}
            busy={Boolean(busy)}
            onEditQty={(value) => {
              const next = nextQuantityValue(editQty, value);
              setEditQty(next.value);
              setError(next.invalid ? "Quantity must be a positive whole number." : "");
            }}
            onStartEdit={(item) => {
              setEditingId(item.id);
              setEditQty(String(item.quantity || ""));
              setError("");
            }}
            onCancelEdit={() => {
              setEditingId(null);
              setEditQty("");
              setError("");
            }}
            onSaveEdit={saveEditedQuantity}
            onRemove={removeOrderLine}
            onReviewPdf={reviewPdf}
            onDownload={openDownloadReview}
            onGoTable={() => setScreen("table")}
            onGoScan={() => setScreen("scan")}
          />
        ) : null}

        {ready && screen === "preview" ? (
          <section className="preview-screen">
            <PreviewToolbar
              page={previewPage}
              pageCount={pdf.pageCount}
              zoom={previewZoom}
              onPrevious={() => setPreviewPage((page) => Math.max(1, page - 1))}
              onNext={() => setPreviewPage((page) => Math.min(pdf.pageCount, page + 1))}
              onZoomIn={() => setPreviewZoom((zoom) => Math.min(2.5, Number((zoom + 0.25).toFixed(2))))}
              onZoomOut={() => setPreviewZoom((zoom) => Math.max(1, Number((zoom - 0.25).toFixed(2))))}
            />
            <button
              type="button"
              className="ghost-button place-button"
              onClick={() => setPlacing((value) => !value)}
              disabled={!selected}
            >
              {placing ? "Tap the quantity box" : "Set quantity box manually"}
            </button>
            <div className="preview-stage">
              <div className="preview-canvas" style={{ width: `${previewZoom * 100}%` }}>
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
            <p className="helper-copy">
              Check the quantities on this page before downloading. Empty a box to remove that product. Use zoom to inspect the sheet.
            </p>
            <button type="button" className="primary-button" disabled={!order.length && !sheetDirty} onClick={openDownloadReview}>
              Download PDF
            </button>
          </section>
        ) : null}
      </main>

      {ready ? <BottomNav screen={screen} orderCount={order.length} onChange={setScreen} /> : null}

      {reviewOpen ? (
        <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="download-review-title">
          <div className="dialog-card">
            <h2 id="download-review-title">Review order before download</h2>
            <p className="helper-copy">Check every product and quantity. Remove a line if it should not be written on the PDF.</p>
            {order.length ? (
              order.map((item) => (
                <div key={item.id} className="review-line">
                  <div>
                    <p className="product-name">{item.product_name}</p>
                    <p className="product-meta">
                      {item.product_code || "No code"} · page {item.page_number} · qty {item.formatted_quantity}
                    </p>
                  </div>
                  <button type="button" className="ghost-button" onClick={() => removeOrderLine(item)}>
                    Remove
                  </button>
                </div>
              ))
            ) : (
              <p className="empty-copy">No products left in the order.</p>
            )}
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
    </div>
  );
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

function sheetColumns(products, pageWidth) {
  const threshold = Math.max(80, (pageWidth || 1000) * 0.08);
  const columns = [];
  const sorted = [...products].sort((a, b) => (a.qty_x ?? a.text_x ?? 0) - (b.qty_x ?? b.text_x ?? 0) || (a.qty_y ?? a.text_y ?? 0) - (b.qty_y ?? b.text_y ?? 0));
  for (const product of sorted) {
    const x = product.qty_x ?? product.text_x ?? 0;
    const column = columns.find((item) => Math.abs(item.x - x) <= threshold);
    if (column) column.products.push(product);
    else columns.push({ x, products: [product] });
  }
  for (const column of columns) {
    column.products.sort((a, b) => (a.qty_y ?? a.text_y ?? 0) - (b.qty_y ?? b.text_y ?? 0) || String(a.product_name).localeCompare(String(b.product_name)));
  }
  return columns;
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
                            {heading ? <li className="sheet-table-brand">{heading}</li> : null}
                            <li className="sheet-table-row">
                              <div className="sheet-table-copy">
                                <p className="sheet-table-name">{product.product_name}</p>
                                <p className="sheet-table-meta">
                                  {[product.product_code, product.size_variant, brand, showPage ? `Page ${product.page_number}` : ""]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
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
              className="absolute rounded-sm border border-sky-500 bg-white/80 px-0 text-transparent caret-stone-900 outline-none focus:border-orange-500 focus:bg-white"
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
          className="pointer-events-none absolute rounded-sm border-2 border-sky-500"
          style={boxStyle(selected)}
        />
      ) : null}
      {orderItems.map((item) =>
        item.qty_x == null ? null : (
          <div
            key={item.id}
            className="pointer-events-none absolute flex items-center justify-center rounded-sm border-2 border-yellow-500 bg-yellow-300/80 text-[10px] font-bold text-stone-900"
            style={boxStyle(item)}
            title={`${item.product_name} · ${item.formatted_quantity}`}
          >
            {item.formatted_quantity}
          </div>
        )
      )}
    </>
  );
}
