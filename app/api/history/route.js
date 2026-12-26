import { NextResponse } from "next/server";
import { readOrderHistory } from "@/lib/history-sync";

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
