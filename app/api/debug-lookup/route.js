import { NextResponse } from "next/server";
import { debugExportLookup, listExportItems, listOrderItems } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const pdfId = new URL(request.url).searchParams.get("pdfId");
  if (!pdfId) return NextResponse.json({ error: "pdfId is required." }, { status: 400 });
  const [exportItems, orderItems, lookup] = await Promise.all([
    listExportItems(pdfId),
    listOrderItems(pdfId),
    debugExportLookup(pdfId),
  ]);
  return NextResponse.json({
    exportCount: exportItems.length,
    orderCount: orderItems.length,
    lookup,
  });
}
