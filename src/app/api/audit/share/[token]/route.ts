import { NextResponse, type NextRequest } from "next/server";
import { lookupAuditShareLink } from "@/lib/audit-package";

// AU-10: Read-only inspector link API. Expired or revoked tokens strictly return 403.
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) {
  const { token } = await ctx.params;
  const format = request.nextUrl.searchParams.get("format");
  const accept = request.headers.get("accept") ?? "";
  const wantsHtml = format !== "json" && accept.includes("text/html");

  if (wantsHtml && token) {
    return new Response(null, {
      status: 307,
      headers: {
        Location: `/audit-share/${encodeURIComponent(token)}`,
      },
    });
  }

  if (!token || token.length < 16 || token.length > 128) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const result = await lookupAuditShareLink(token);
  if (result.linkStatus === "not_found") {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (result.linkStatus === "expired" || result.linkStatus === "revoked") {
    return NextResponse.json(
      {
        error: result.linkStatus === "expired" ? "link expired" : "link revoked",
        status: result.linkStatus,
        expiresAt: result.expiresAt,
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      status: "active",
      label: result.label,
      packageTitle: result.packageTitle,
      periodStart: result.periodStart,
      periodEnd: result.periodEnd,
      missingCount: result.missingCount,
      generatedAt: result.generatedAt,
      expiresAt: result.expiresAt,
      accessCount: result.accessCount,
      summarySnapshot: result.summarySnapshot,
      manifest: result.manifest,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
