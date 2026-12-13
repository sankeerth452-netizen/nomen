// The Shopify file: a range's products in Matrixify's import format (the "Products" sheet of Matrixify's own demo file,
// sent by Nitin, Dec 2026), with only the columns Nomen fills in. Matrixify changes only the columns a file has, and an
// empty cell in most columns empties that field in Shopify, so a column is here only when it is safe for every row:
//   - a product already in Shopify (found by its handle) is UPDATEd: its title, description, SEO title and description,
//     its main photo's alt text, its "Ideal for" occasions as tags (added, never removed), and the Google Shopping
//     fields Shopify's Google channel keeps for it (category, gender, age group, colour, material, sizes, custom
//     labels). UPDATE never creates a product, and prices, sizes, stock and collections are never in the file.
//   - a piece not in Shopify yet (named from photos or a line sheet) is added as a NEW Draft product for the team to
//     finish. NEW fails, rather than overwrites, when the handle is already taken.
// A Shopify product sold in several colours is one product there but one piece per colour here: one title can't name
// every colour, so it's left out.
import ExcelJS from "exceljs";
import { slugFor } from "../batch/shared";
import type { ProductSheet } from "../pipeline/sheet";
import { saleLabel } from "./export";
import { priceBand, type FeedRow } from "./shared";

export type ShopifyPiece = {
  name: string;
  page: { metaTitle: string | null; metaDescription: string | null; description: string | null } | null;
  sheet: ProductSheet | null;
  /** The brand's product-file rows (one per size), for a product-file piece. */
  rows: FeedRow[] | null;
  /** A line sheet's photo link. */
  photoLink: string | null;
};
export type ShopifyFile = { header: string[]; rows: string[][]; updated: number; created: number; leftOut: { name: string; reason: string }[] };

// Shopify's Google & YouTube channel keeps a product's Google Shopping fields as metafields in this namespace; Matrixify's
// Products documentation names each column this way (product-level, single line text), in this order.
const GOOGLE_KEYS = ["google_product_category", "age_group", "gender", "color", "material", "size_system", "size_type", "custom_label_0", "custom_label_1", "custom_label_2", "custom_label_3", "custom_label_4"] as const;
type GoogleKey = (typeof GOOGLE_KEYS)[number];
const google = <K extends GoogleKey>(k: K) => `Metafield: mm-google-shopping.${k} [single_line_text_field]` as const;
type GoogleColumn = ReturnType<typeof google<GoogleKey>>;
// The only values Matrixify lists for these (anything else is left as it is in Shopify).
const ALLOWED: Partial<Record<GoogleKey, string[]>> = {
  age_group: ["newborn", "infant", "toddler", "kids", "adult"], gender: ["male", "female", "unisex"],
  size_system: ["AU", "BR", "CN", "DE", "EU", "FR", "IT", "JP", "MEX", "UK", "US"], size_type: ["regular", "petite", "plus", "big and tall", "maternity"],
};

// Matrixify's column names, in the demo file's order, then the Google Shopping ones.
const COLUMNS = [
  "Handle", "Command", "Title", "Body HTML", "Vendor", "Type", "Tags", "Tags Command", "Status", "Image Src", "Image Command", "Image Alt Text",
  "Metafield: title_tag [string]", "Metafield: description_tag [string]", ...GOOGLE_KEYS.map(google),
] as const;
type Column = (typeof COLUMNS)[number] | GoogleColumn;
/** Matrixify keeps a metafield as it is when its cell says this (an empty cell would delete it). */
export const KEEP = "[IGNORE]";

/**
 * The Google Shopping fields, the same way the Google feed fills them: the brand's own value from its file first, then
 * Nomen's. A field with no value, or a value Matrixify doesn't list, keeps what Shopify has.
 */
export function googleFields(sheet: ProductSheet | null, a: FeedRow["attrs"]): Record<GoogleColumn, string> {
  const g = sheet?.google;
  const v: Record<GoogleKey, string | null | undefined> = {
    google_product_category: a.google_product_category ?? g?.category?.path,
    age_group: (a.age_group ?? g?.ageGroup)?.toLowerCase(),
    gender: (a.gender ?? g?.gender)?.toLowerCase(),
    color: a.color ?? g?.colour,
    material: a.material ?? g?.material,
    size_system: (a.size_system ?? g?.sizeSystem)?.toUpperCase(),
    size_type: (a.size_type ?? g?.sizeType)?.toLowerCase(),
    custom_label_0: a.custom_label_0 ?? g?.customLabels[0],
    custom_label_1: a.custom_label_1 ?? g?.customLabels[1],
    custom_label_2: a.custom_label_2 ?? priceBand(a.price),
    custom_label_3: a.custom_label_3,
    custom_label_4: saleLabel(a),
  };
  return Object.fromEntries(GOOGLE_KEYS.map((k) => {
    const s = (v[k] ?? "").replace(/[\t\r\n]+/g, " ").trim();
    return [google(k), s && (!ALLOWED[k] || ALLOWED[k]!.includes(s)) ? s : KEEP];
  })) as Record<GoogleColumn, string>;
}

/** The "Ideal for" occasions that went live, as Shopify tags ("Cocktail, Date night"). */
export const occasionTags = (s: ProductSheet | null) => [...new Set((s?.idealFor.live ?? []).map((t) => t.label.replace(/,/g, " ").trim()).filter(Boolean))].join(", ");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Plain paragraphs (a blank line between them) as Shopify's HTML. `lines`: every line is its own paragraph. */
export function bodyHtml(text: string, lines = false): string {
  return text.split(lines ? /\n+/ : /\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("\n");
}

/** A Shopify product page link's handle ("https://shop.com/products/black-dress?variant=1" -> "black-dress"). */
export function handleFromLink(link: string | undefined): string | null {
  const m = (link ?? "").match(/\/products\/([^/?#]+)/i);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).toLowerCase();
  } catch {
    return m[1].toLowerCase();
  }
}

const isShopifyImage = (u: string) => /^https:\/\/cdn\.shopify\.com\//i.test(u);
const isLink = (u: string | null | undefined): u is string => !!u && /^https?:\/\//i.test(u);
/** Shopify's product type for a new product: the Google category's last step ("Dresses", "Shirts & Tops"). */
const typeFor = (s: ProductSheet | null) => s?.google.category?.path.split(">").pop()?.trim() || null;

/**
 * The file's rows. `fromShopify`: the range started from a Shopify (or Matrixify) export, whose Handle column Nomen keeps
 * as each product's group ID. Otherwise a product page link on the store (/products/...) gives the handle.
 */
export function shopifyFile(pieces: ShopifyPiece[], o: { brand: string; fromShopify: boolean }): ShopifyFile {
  const handleOf = (p: ShopifyPiece): string | null => {
    if (!p.rows?.length) return null;
    if (o.fromShopify) return p.rows[0].attrs.item_group_id?.trim().toLowerCase() || null;
    return handleFromLink(p.rows.find((r) => r.attrs.link)?.attrs.link);
  };
  const byHandle = new Map<string, number>();
  for (const p of pieces) {
    const h = handleOf(p);
    if (h) byHandle.set(h, (byHandle.get(h) ?? 0) + 1);
  }

  const leftOut: ShopifyFile["leftOut"] = [];
  const taken = new Set(byHandle.keys());
  const out: Partial<Record<Column, string>>[] = [];
  let updated = 0, created = 0;
  for (const p of pieces) {
    const a = p.rows?.[0]?.attrs ?? {};
    const own = p.page?.description?.trim() || p.sheet?.shortDescription?.trim() || "";
    const alt = p.sheet?.imageAlt?.trim() || "";
    // Tags are only ever added (MERGE), so a row with none changes nothing; missing metafields say [IGNORE].
    const seo = {
      Tags: occasionTags(p.sheet), "Tags Command": "MERGE",
      "Metafield: title_tag [string]": p.page?.metaTitle?.trim() || KEEP, "Metafield: description_tag [string]": p.page?.metaDescription?.trim() || KEEP,
      ...googleFields(p.sheet, a),
    };
    const existing = handleOf(p);
    if (existing) {
      if ((byHandle.get(existing) ?? 0) > 1) {
        leftOut.push({ name: p.name, reason: "This Shopify product comes in several colours, and one title can't name them all." });
        continue;
      }
      // The brand's own description stands in when Nomen has none, so the import never empties one.
      const body = own ? bodyHtml(own) : a.description ? bodyHtml(a.description, true) : "";
      const image = a.image_link && isShopifyImage(a.image_link) && alt ? { "Image Src": a.image_link, "Image Command": "MERGE", "Image Alt Text": alt } : {};
      out.push({ Handle: existing, Command: "UPDATE", Title: p.name, "Body HTML": body, Vendor: a.brand?.trim() || undefined, Type: o.fromShopify ? a.product_type?.trim() || undefined : undefined, Status: "", ...image, ...seo });
      updated++;
    } else {
      let handle = slugFor(p.name) || "product", n = 2;
      while (taken.has(handle)) handle = `${slugFor(p.name) || "product"}-${n++}`;
      taken.add(handle);
      const photo = [a.image_link, p.photoLink].find(isLink);
      out.push({ Handle: handle, Command: "NEW", Title: p.name, "Body HTML": own ? bodyHtml(own) : "", Vendor: a.brand?.trim() || o.brand, Type: typeFor(p.sheet) ?? undefined, Status: "Draft", ...(photo ? { "Image Src": photo, "Image Command": "MERGE", "Image Alt Text": alt } : {}), ...seo });
      created++;
    }
  }

  // A column is in the file only when it can't wipe anything: Vendor and Type only for new products, and only when every
  // row has one (an empty Vendor or Type would change a product already in Shopify).
  const has = (c: Column) => out.some((r) => r[c]);
  const every = (c: Column) => out.every((r) => r[c]);
  const nomenWrote = pieces.some((p) => p.page?.description?.trim() || p.sheet?.shortDescription?.trim());
  const header = COLUMNS.filter((c) => {
    if (c === "Handle" || c === "Command" || c === "Title") return true;
    if (c === "Body HTML") return nomenWrote;
    if (c === "Vendor" || c === "Type") return created > 0 && every(c);
    if (c === "Status") return created > 0;
    if (c === "Image Src" || c === "Image Command" || c === "Image Alt Text") return has("Image Src");
    if (c === "Tags" || c === "Tags Command") return has("Tags");
    return out.some((r) => r[c] && r[c] !== KEEP);
  });
  return { header: [...header], rows: out.map((r) => header.map((c) => r[c] ?? "")), updated, created, leftOut };
}

/** The file Matrixify reads: an Excel workbook whose sheet is called "Products" (that's how it knows what's inside). */
export async function shopifyWorkbook(f: ShopifyFile): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Products", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(f.header).font = { bold: true };
  for (const r of f.rows) ws.addRow(r);
  ws.columns.forEach((c, i) => {
    c.width = f.header[i] === "Body HTML" ? 60 : f.header[i] === "Title" || f.header[i]?.startsWith("Metafield") || f.header[i] === "Image Alt Text" ? 40 : 18;
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
