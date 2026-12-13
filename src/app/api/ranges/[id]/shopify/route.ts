import { errorResponse, HttpError, requireUser } from "@/lib/auth/guards";
import { loadRangeFor, shopifyPieces } from "@/lib/batch/ranges";
import { db } from "@/lib/db";
import { shopifyFile, shopifyWorkbook } from "@/lib/feed/shopify";
import { brandSettings, requireCapability } from "@/lib/review/guard";

// The range for Shopify, as a Matrixify import file: products already in Shopify get their new name, description and SEO
// text; pieces not in Shopify yet become Draft products. Made fresh from the latest names and review changes each time.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("buyer");
    const b = await loadRangeFor(user, (await params).id);
    await requireCapability(user, "export", b.brandId);
    const approvalRequired = (await brandSettings(b.brandId))?.approvalRequired ?? false;
    const pieces = await shopifyPieces(b.id, approvalRequired);
    if (!pieces.length) throw new HttpError(409, approvalRequired ? "Nothing is approved yet. Approve pieces in Review first: your brand exports approved products only." : "Nothing is named yet. Name some pieces first.");
    const brand = await db.brand.findUnique({ where: { id: b.brandId }, select: { name: true } });
    const fromShopify = (b.fileCheck as { format?: string } | null)?.format === "Shopify export";
    const f = shopifyFile(pieces, { brand: brand?.name ?? "", fromShopify });
    if (!f.rows.length) throw new HttpError(409, "Every product here is sold in several colours in Shopify, and one title can't name them all, so there's nothing to send to Shopify.");
    const file = `${b.title.replace(/[^\w ·-]+/g, "").replace(/\s+/g, " ").trim() || "range"} for Shopify (Matrixify).xlsx`;
    return new Response(new Uint8Array(await shopifyWorkbook(f)), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${file.replace(/[^\x20-\x7e]+/g, "-").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(file)}`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
