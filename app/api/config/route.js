import { NextResponse } from "next/server";
import { isHosted } from "@/lib/cloud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ hosted: isHosted() });
}
