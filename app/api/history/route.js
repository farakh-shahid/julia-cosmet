import { NextResponse } from "next/server";
import { readOrderHistory, syncOrderHistory } from "@/lib/history-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const ids = String(searchParams.get("ids") || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 40);
  if (!ids.length) return NextResponse.json({ orders: [] });

  const orders = [];
  for (const id of ids) {
    const order = await readOrderHistory(id);
    if (order?.items?.length) orders.push(order);
  }
  orders.sort((a, b) => String(b.orderedAt).localeCompare(String(a.orderedAt)));
  return NextResponse.json({ orders });
}

export async function POST(request) {
  const body = await request.json();
  const pdfId = body?.pdfId;
  if (!pdfId) return NextResponse.json({ error: "pdfId is required." }, { status: 400 });
  const order = await syncOrderHistory(pdfId);
  if (!order?.items?.length) {
    return NextResponse.json({ error: "Add at least one product quantity first." }, { status: 400 });
  }
  return NextResponse.json({ order });
}
