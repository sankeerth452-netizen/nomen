// Fixes from the Sportsgirl-user test on 29 Nov 2026: the buyer's own words win over a photo, notes don't ask for what
// was already given, and the small wording slips found on the way.
import { describe, expect, it } from "vitest";
import { alreadyGiven, clashesWithOwnWords, plainUnsure } from "@/lib/ownWords";
import { mergePhotoDetails, type ItemDetails } from "@/lib/batch/shared";
import { COPY } from "@/lib/copy";
import { buyerWording } from "@/lib/pipeline/facts";
import { anatomy } from "@/lib/nameParts";
import { googleMaterial } from "@/lib/sheet/catalog";
import { descriptionTerms } from "@/lib/keywords/retrieve";
import type { ProductFacts } from "@/lib/providers/types";

describe("the buyer's own words win over the photo", () => {
  it("keeps a written length or colour from being replaced by a different one", () => {
    expect(clashesWithOwnWords("length", "midi", "floral print maxi dress, short sleeve")).toBe(true);
    expect(clashesWithOwnWords("colour", "silver grey", "champagne satin midi slip skirt")).toBe(true);
    expect(clashesWithOwnWords("colour", "burgundy", "red top handle mini bag")).toBe(true);
  });
  it("lets the photo fill in when the description agrees or says nothing of that kind", () => {
    expect(clashesWithOwnWords("colour", "black & white", "black and white stripe crew neck tee")).toBe(false);
    expect(clashesWithOwnWords("colour", "cream", "floral print maxi dress")).toBe(false);
    expect(clashesWithOwnWords("length", "cropped", "oversized denim jacket")).toBe(false);
    // "denim" names a fabric here, not a colour
    expect(clashesWithOwnWords("colour", "mid blue", "cropped denim jacket")).toBe(false);
    expect(clashesWithOwnWords("material", "satin", "red top")).toBe(false);
  });

  const file = (fields: ItemDetails["fields"]): ItemDetails => ({ fields, fromPhoto: [], unsure: [], sheetRow: 3 });
  const photo = (fields: ItemDetails["fields"], unsure: string[] = []): ItemDetails => ({ fields, fromPhoto: Object.keys(fields) as ItemDetails["fromPhoto"], unsure });

  it("a line sheet's description keeps its own length and colour", () => {
    const dress = mergePhotoDetails(file({ productType: "Dress", freeText: "floral print maxi dress, short sleeve", material: "viscose" }), photo({ productType: "dress", length: "midi", colour: "cream", pattern: "floral" }, ["fabric", "neckline"]));
    expect(dress.fields.length).toBeUndefined();
    expect(dress.fields.colour).toBe("cream");
    expect(dress.fromPhoto).not.toContain("length");
    expect(dress.unsure).toEqual(["neckline"]); // the sheet already gave the fabric
    const skirt = mergePhotoDetails(file({ productType: "Skirt", freeText: "champagne satin midi slip skirt", material: "polyester satin" }), photo({ colour: "silver grey", fit: "slip" }));
    expect(skirt.fields.colour).toBeUndefined();
    expect(skirt.contradictions?.[0]).toBe("The photo looks silver grey, but the description says champagne.");
  });
});

describe("what the photo couldn't tell", () => {
  it("leaves out what's already given", () => {
    expect(alreadyGiven("fabric", { material: "100% cotton" })).toBe(true);
    expect(alreadyGiven("fabric", {}, "red cotton poplin dress")).toBe(true);
    expect(alreadyGiven("fabric", {}, "black and white stripe rib skivvy")).toBe(false);
    expect(alreadyGiven("length", {}, "floral maxi dress")).toBe(true);
    expect(alreadyGiven("neckline", {}, "stripe crew neck tee")).toBe(true);
    expect(alreadyGiven("closure", { feature: "top zip" })).toBe(true);
    expect(alreadyGiven("size", {}, "mini bag")).toBe(false);
  });
  it("keeps only short things a buyer can add, and says them in a whole sentence", () => {
    expect(plainUnsure(["Fabric", "whether skirt is part of set", "closure", "fabric"])).toEqual(["fabric", "closure"]);
    expect(COPY.photo.unsure(["fabric"])).toBe("We couldn't tell the fabric from the photo. Add it if you know.");
    expect(COPY.photo.unsure(["material", "closure", "size"])).toBe("We couldn't tell the material, the closure or the size from the photo. Add them if you know.");
  });
});

describe("wording", () => {
  it("asks about the buyer's description, not 'the request'", () => {
    expect(buyerWording("The request says denim but the material field says cotton poplin. Which fabric is it?")).toBe("Your description says denim but the material field says cotton poplin. Which fabric is it?");
    expect(buyerWording("It can't be both cropped and midi. Which length is it?")).toBe("It can't be both cropped and midi. Which length is it?");
  });
  it("labels shade words as colours and the brand's word for the type as the product", () => {
    const parts = anatomy("Camel High-Rise Pleated Wide Leg Pants", ["camel", "high-rise", "pleated", "wide leg"], "trousers");
    expect(parts[0]).toEqual({ text: "Camel", kind: "colour" });
    expect(parts.at(-1)).toEqual({ text: "Pants", kind: "product" });
    const jacket = anatomy("Mid Blue Oversized Cropped Denim Jacket", ["mid blue", "oversized", "cropped", "denim"], "jacket");
    expect(jacket.find((p) => p.text === "Denim")?.kind).toBe("material");
  });
  it("doesn't send a knit or crochet with no fibre as Google's material", () => {
    expect(googleMaterial(["knit"])).toBeNull();
    expect(googleMaterial(["crochet"])).toBeNull();
    expect(googleMaterial(["chunky knit"])).toBeNull();
    expect(googleMaterial(["wool knit"])).toBe("Wool");
    expect(googleMaterial(["100% cotton crochet"])).toBe("Cotton");
  });
  it("never sends faux, vegan or PU leather to Google as leather (found 13 Dec in the Shopify file)", () => {
    expect(googleMaterial(["faux leather"])).toBe("Faux Leather");
    expect(googleMaterial(["vegan leather"])).toBe("Faux Leather");
    expect(googleMaterial(["PU leather"])).toBe("Faux Leather");
    expect(googleMaterial(["faux suede"])).toBe("Faux Suede");
    expect(googleMaterial(["faux leather", "polyurethane"])).toBe("Faux Leather/Polyurethane");
    expect(googleMaterial(["leather"])).toBe("Leather");
    expect(googleMaterial(["faux fur"])).toBe("Faux Fur");
  });
});

describe("the buyer's own words are looked up in the keyword list", () => {
  const facts = (f: Partial<ProductFacts>): ProductFacts => ({ product_type: "top", colour: [], material: [], pattern: [], fit_or_silhouette: [], length: [], features: [], occasion_or_style: [], audience: null, buyer_terms: [], unknowns: [], conflicts: [], ...f });
  it("includes words no field holds, like skivvy", () => {
    expect(descriptionTerms(facts({ colour: ["black & white"], pattern: ["stripe"], features: ["high neck", "long sleeve"], buyer_terms: ["black and white", "stripe", "rib", "skivvy"] }))).toEqual(["rib", "skivvy"]);
  });
  it("leaves out known detail words, shades and the type itself", () => {
    expect(descriptionTerms(facts({ buyer_terms: ["also comes in navy", "camel", "top", "cute"] }))).toEqual([]);
  });
});

describe("the buyer's own word gets a seat in the evidence", () => {
  it("keeps the best keyword for a description word even when it ranks below the cut", async () => {
    const { rankCandidates } = await import("@/lib/keywords/score");
    const facts: ProductFacts = { product_type: "top", colour: ["black"], material: [], pattern: [], fit_or_silhouette: [], length: [], features: [], occasion_or_style: [], audience: null, buyer_terms: ["black", "skivvy"], unknowns: [], conflicts: [] };
    const kw = (k: string, v: number) => ({ id: k, originalKeyword: k, normalizedKeyword: k, searchVolume: v, category: "Tops & Shirts", subcategory: null, source: "fts_single" as const });
    const many = Array.from({ length: 35 }, (_, i) => kw(`black top ${i + 1}`, 5000));
    const top = rankCandidates([...many, kw("skivvy top", 500)], facts, {}, undefined, 30);
    expect(top).toHaveLength(31);
    expect(top.at(-1)?.normalizedKeyword).toBe("skivvy top");
  });
});
