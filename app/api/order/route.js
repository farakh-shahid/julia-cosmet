import { NextResponse } from "next/server";
import { getProduct, listOrderItems, clearOrderItem, saveOrderItem } from "@/lib/store";
import { parseQuantity } from "@/lib/quantity";
import { syncOrderHistory } from "@/lib/history-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const pdfId = searchParams.get("pdfId");
  if (!pdfId) return NextResponse.json({ error: "pdfId is required." }, { status: 400 });
  const items = await listOrderItems(pdfId);
  return NextResponse.json({ items });
}

async function saveQuantity(pdfId, productId, quantity) {
  const product = await getProduct(pdfId, productId);
  if (!product) return { error: "Product not found.", status: 404 };

  const raw = quantity === null || quantity === undefined ? "" : String(quantity).trim();
  if (!raw) {
    await clearOrderItem(pdfId, productId);
    return { ok: true, cleared: true, product };
  }

  const parsed = parseQuantity(raw);
  if (!parsed.ok) return { error: parsed.error, status: 400 };
  await saveOrderItem(pdfId, productId, parsed.quantity, parsed.formatted);
  return { ok: true, quantity: parsed.quantity, formatted: parsed.formatted, product };
}

export async function POST(request) {
  const body = await request.json();
  const { pdfId } = body || {};
  if (!pdfId) {
    return NextResponse.json({ error: "pdfId is required." }, { status: 400 });
  }

  if (Array.isArray(body.items)) {
    for (const item of body.items) {
      if (!item?.productId) {
        return NextResponse.json({ error: "Each quantity needs a product." }, { status: 400 });
      }
      const raw = item.quantity === null || item.quantity === undefined ? "" : String(item.quantity).trim();
      if (raw) {
        const parsed = parseQuantity(raw);
        if (!parsed.ok) {
          return NextResponse.json({ error: parsed.error }, { status: 400 });
        }
      }
    }
    const saved = [];
    try {
      for (const item of body.items) {
        const result = await saveQuantity(pdfId, item.productId, item.quantity);
        if (result.error) {
          return NextResponse.json({ error: result.error }, { status: result.status || 500 });
        }
        saved.push({
          productId: item.productId,
          cleared: Boolean(result.cleared),
          formatted: result.formatted || null,
        });
      }
    } catch (error) {
      return NextResponse.json({ error: error.message || "Could not save quantities." }, { status: 500 });
    }
    await syncOrderHistory(pdfId);
    return NextResponse.json({ ok: true, saved });
  }

  const { productId, quantity } = body || {};
  if (!productId) {
    return NextResponse.json({ error: "Select a product first." }, { status: 400 });
  }
  const parsed = parseQuantity(quantity);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = await saveQuantity(pdfId, productId, quantity);
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status || 400 });
  await syncOrderHistory(pdfId);
  return NextResponse.json({
    ok: true,
    quantity: result.quantity,
    formatted: result.formatted,
    product: result.product,
  });
}
