import { NextResponse } from "next/server";
import { handleUpload } from "@vercel/blob/client";
import { useBlob } from "@/lib/cloud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!useBlob()) {
    return NextResponse.json({ error: "File storage is not configured." }, { status: 400 });
  }
  const body = await request.json();
  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const allowed =
          pathname.startsWith("uploads/") || pathname.startsWith("photos/");
        if (!allowed) throw new Error("That upload path is not allowed.");
        return {
          allowedContentTypes: [
            "application/pdf",
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/heic",
            "image/heif",
          ],
          maximumSizeInBytes: 30 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (error) {
    return NextResponse.json({ error: error.message || "Could not start the upload." }, { status: 400 });
  }
}
