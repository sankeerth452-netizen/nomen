// The Shopify (Matrixify) file: products already in Shopify are only updated, new pieces become drafts, and no column
// is there that could empty a field Nomen didn't fill.
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { bodyHtml, handleFromLink, KEEP, shopifyFile, shopifyWorkbook, type ShopifyPiece } from "@/lib/feed/shopify";
import type { ProductSheet } from "@/lib/pipeline/sheet";

const sheet = (o: Partial<ProductSheet> = {}): ProductSheet => ({
  google: { category: { id: 2271, path: "Apparel & Accessories > Clothing > Dresses" } as ProductSheet["google"]["category"], productType: null, colour: "Black", pattern: null, material: "Satin", gender: "female", ageGroup: "adult", sizeType: "regular", sizeSystem: "AU", customLabels: [] },
  highlights: [], details: [], shortDescription: "A black satin midi slip dress.", idealFor: { live: [], review: [], sentence: null }, season: null, care: null,
  imageAlt: "Woman wearing a black satin midi slip dress", searchQueries: [], checks: [], ...o,
});
const page = { metaTitle: "Black Satin Midi Slip Dress | Brand", metaDescription: "A black satin midi slip dress. Shop it now.", description: "First paragraph.\n\nSecond <para> & more." };
const fromFile = (attrs: Record<string, string>, o: Partial<ShopifyPiece> = {}): ShopifyPiece => ({ name: "Black Satin Midi Slip Dress", page, sheet: sheet(), rows: [{ row: 2, attrs }], photoLink: null, ...o });
const col = (f: ReturnType<typeof shopifyFile>, name: string, row = 0) => f.rows[row][f.header.indexOf(name)];

describe("products already in Shopify", () => {
  it("are updated by their handle with the name, description, SEO text and photo alt text", () => {
    const f = shopifyFile([fromFile({ item_group_id: "Satin-Slip-Dress", brand: "Sportsgirl", product_type: "Dresses", image_link: "https://cdn.shopify.com/s/files/1/0001/files/slip.jpg?v=1", description: "Old words" })], { brand: "Sportsgirl", fromShopify: true });
    expect(f.header).toEqual(["Handle", "Command", "Title", "Body HTML", "Image Src", "Image Command", "Image Alt Text", "Metafield: title_tag [string]", "Metafield: description_tag [string]"]);
    expect(f.rows[0]).toEqual(["satin-slip-dress", "UPDATE", "Black Satin Midi Slip Dress", "<p>First paragraph.</p>\n<p>Second &lt;para&gt; &amp; more.</p>", "https://cdn.shopify.com/s/files/1/0001/files/slip.jpg?v=1", "MERGE", "Woman wearing a black satin midi slip dress", page.metaTitle, page.metaDescription]);
    expect([f.updated, f.created]).toEqual([1, 0]);
  });
  it("find the handle in the product link when the file was a Google feed", () => {
    expect(handleFromLink("https://www.shop.com.au/products/black-dress?variant=12")).toBe("black-dress");
    expect(handleFromLink("https://www.shop.com.au/collections/dresses/products/Black%20Dress")).toBe("black dress");
    expect(handleFromLink("https://www.shop.com.au/black-dress.html")).toBeNull();
    const f = shopifyFile([fromFile({ link: "https://www.shop.com.au/products/black-dress?variant=12", image_link: "https://images.other.com/a.jpg" })], { brand: "Shop", fromShopify: false });
    expect(col(f, "Handle")).toBe("black-dress");
    expect(col(f, "Command")).toBe("UPDATE");
    expect(f.header).not.toContain("Image Src"); // a photo not already in Shopify would be added as a new one
  });
  it("keep their own description and SEO text where Nomen has none, so nothing is emptied", () => {
    const f = shopifyFile([
      fromFile({ item_group_id: "a", description: "Line one\nLine two" }, { page: null, sheet: null }),
      fromFile({ item_group_id: "b" }, { name: "Red Dress" }),
    ], { brand: "B", fromShopify: true });
    expect(col(f, "Body HTML", 0)).toBe("<p>Line one</p>\n<p>Line two</p>");
    expect(col(f, "Metafield: title_tag [string]", 0)).toBe(KEEP);
    expect(col(f, "Metafield: description_tag [string]", 0)).toBe(KEEP);
  });
  it("never get a Vendor, Type or Status column of their own", () => {
    const f = shopifyFile([fromFile({ item_group_id: "a", brand: "B", product_type: "Dresses" })], { brand: "B", fromShopify: true });
    expect(f.header).not.toContain("Vendor");
    expect(f.header).not.toContain("Type");
    expect(f.header).not.toContain("Status");
  });
  it("are left out when one Shopify product is several colours here", () => {
    const f = shopifyFile([
      fromFile({ item_group_id: "slip", color: "Black" }),
      fromFile({ item_group_id: "slip", color: "Red" }, { name: "Red Satin Midi Slip Dress" }),
      fromFile({ item_group_id: "tee" }, { name: "White Crew Neck Tee" }),
    ], { brand: "B", fromShopify: true });
    expect(f.rows.map((r) => r[0])).toEqual(["tee"]);
    expect(f.leftOut.map((l) => l.name)).toEqual(["Black Satin Midi Slip Dress", "Red Satin Midi Slip Dress"]);
  });
});

describe("pieces not in Shopify yet", () => {
  const photo = (name: string, o: Partial<ShopifyPiece> = {}): ShopifyPiece => ({ name, page, sheet: sheet(), rows: null, photoLink: null, ...o });
  it("become Draft products with a handle from the name, the brand as vendor and the category as type", () => {
    const f = shopifyFile([photo("Black Satin Midi Slip Dress", { photoLink: "https://images.pexels.com/p.jpg" })], { brand: "Sportsgirl", fromShopify: false });
    const row = Object.fromEntries(f.header.map((h, i) => [h, f.rows[0][i]]));
    expect(row).toMatchObject({ Handle: "black-satin-midi-slip-dress", Command: "NEW", Vendor: "Sportsgirl", Type: "Dresses", Status: "Draft", "Image Src": "https://images.pexels.com/p.jpg", "Image Alt Text": "Woman wearing a black satin midi slip dress" });
    expect(f.created).toBe(1);
  });
  it("never share a handle (the same handle would make them one product)", () => {
    const f = shopifyFile([photo("Black Dress"), photo("Black Dress"), photo("Black Dress")], { brand: "B", fromShopify: false });
    expect(f.rows.map((r) => r[0])).toEqual(["black-dress", "black-dress-2", "black-dress-3"]);
  });
  it("sit with products being updated without changing those products' status, vendor or type", () => {
    const f = shopifyFile([fromFile({ item_group_id: "a" }), photo("Red Dress")], { brand: "B", fromShopify: true });
    expect(col(f, "Status", 0)).toBe(""); // Matrixify ignores an empty status
    expect(col(f, "Status", 1)).toBe("Draft");
    expect(f.header).not.toContain("Vendor"); // the product being updated has none to keep
  });
});

describe("the description", () => {
  it("is Shopify HTML, one paragraph per blank-line block", () => {
    expect(bodyHtml("A dress.\nWith a split.\n\nWear it out.")).toBe("<p>A dress. With a split.</p>\n<p>Wear it out.</p>");
  });
  it("is left out when Nomen wrote none for any piece", () => {
    const f = shopifyFile([fromFile({ item_group_id: "a", description: "Theirs" }, { page: null, sheet: null })], { brand: "B", fromShopify: true });
    expect(f.header).toEqual(["Handle", "Command", "Title"]);
  });
});

describe("the workbook", () => {
  it("has the one sheet Matrixify looks for, called Products", async () => {
    const f = shopifyFile([fromFile({ item_group_id: "a" })], { brand: "B", fromShopify: true });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await shopifyWorkbook(f)) as unknown as Parameters<typeof wb.xlsx.load>[0]);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Products"]);
    expect(wb.worksheets[0].getRow(1).getCell(1).value).toBe("Handle");
    expect(wb.worksheets[0].getRow(2).getCell(3).value).toBe("Black Satin Midi Slip Dress");
  });
});
