import { NextResponse } from "next/server";
import { listProducts, repairProducts } from "@/lib/store";
import { searchManual } from "@/lib/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const pdfId = searchParams.get("pdfId");
  const q = searchParams.get("q") || "";
  if (!pdfId) return NextResponse.json({ error: "pdfId is required." }, { status: 400 });

  await repairProducts(pdfId);
  const products = await listProducts(pdfId);
  if (!q.trim()) {
    return NextResponse.json({ products, count: products.length });
  }
  const matches = searchManual(products, q, 12);
  return NextResponse.json({ products: matches, count: matches.length });
}
