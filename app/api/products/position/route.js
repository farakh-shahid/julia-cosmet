import { NextResponse } from "next/server";
import { getProduct, getPage, updateProductBox } from "@/lib/store";
import { imageBoxToPdf } from "@/lib/coords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.json();
  const { pdfId, productId, x, y, w, h } = body || {};
  if (!pdfId || !productId) {
    return NextResponse.json({ error: "Select a product first." }, { status: 400 });
  }
  const box = {
    x: Number(x),
    y: Number(y),
    w: Number(w),
    h: Number(h),
  };
  if (![box.x, box.y, box.w, box.h].every((n) => Number.isFinite(n)) || box.w < 4 || box.h < 4) {
    return NextResponse.json({ error: "Click a valid quantity box on the preview." }, { status: 400 });
  }

  const product = await getProduct(pdfId, productId);
  if (!product) return NextResponse.json({ error: "Product not found." }, { status: 404 });
  const page = await getPage(pdfId, product.page_number);
  if (!page) return NextResponse.json({ error: "Page preview is not ready." }, { status: 400 });

  const pdfBox = imageBoxToPdf(box, {
    renderWidth: page.render_width,
    renderHeight: page.render_height,
    pdfWidth: page.pdf_width,
    pdfHeight: page.pdf_height,
  });

  await updateProductBox(productId, box, pdfBox);
  return NextResponse.json({ ok: true, box, pdfBox });
}
