// The buyer's own words win over a photo. A colour or length written in the description (or a spreadsheet's
// description column) is the buyer's, even when the colour or length field is empty: the photo mustn't fill that field
// with a different one ("maxi" written, "midi" read). Found in a Sportsgirl-user test on 29 Nov 2026, where a written
// "red" bag was named "Burgundy" from its photo.
import { isShadeWord } from "./sheet/catalog";
import { MATERIALS } from "./vocab/fashion";

const tokens = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];

// Shade names that are usually something else in a description ("denim jacket", "natural fibres", "stone wash").
const NOT_A_COLOUR_HERE = new Set(["denim", "natural", "royal", "sky", "powder", "forest", "milk", "ink", "burnt", "clear", "optic", "snow", "ash", "stone", "sand", "rose", "butter", "oat", "petrol", "coffee", "brights"]);
const colourWords = (s: string) => tokens(s).filter((w) => isShadeWord(w) && !NOT_A_COLOUR_HERE.has(w));
/** The colour words in a description ("champagne satin midi slip skirt" -> champagne). */
export const ownColourWords = (s: string) => [...new Set(colourWords(s))];

const LENGTH = /\b(mini|midi|maxi|cropped|longline|ankle|knee|floor|full[- ]length|7\/8)\b/g;
const lengthWords = (s: string) => [...s.toLowerCase().matchAll(LENGTH)].map((m) => m[1].replace(" ", "-"));

/**
 * True when the photo's value for a field would contradict what the buyer wrote in their own description: they named a
 * colour (or length) there, and the photo's is a different one. The photo then leaves that field to the buyer.
 */
export function clashesWithOwnWords(field: string, photoValue: string, ownText: string): boolean {
  if (!ownText.trim() || !photoValue.trim()) return false;
  const words = field === "colour" ? colourWords : field === "length" ? lengthWords : null;
  if (!words) return false;
  const own = words(ownText), seen = words(photoValue);
  return own.length > 0 && seen.some((w) => !own.includes(w));
}

const NOT_A_FABRIC = new Set(["beaded", "glitter", "quilted", "ribbed", "woven", "faux", "pearl", "macrame"]);
const FIBRE = new RegExp(`\\b(${[...MATERIALS.filter((m) => !NOT_A_FABRIC.has(m)),"polyurethane", "pu", "elastane", "spandex", "acrylic", "rayon", "modal", "lyocell", "cashmere", "poplin", "crepe", "leather", "suede"].join("|")})\\b`, "i");

/**
 * Whether something the photo couldn't tell ("fabric", "length", "colour") has already been given, in its field or in
 * the buyer's own description, so "add it if you know it" would only nag.
 */
export function alreadyGiven(thing: string, fields: Record<string, string | undefined>, ownText = ""): boolean {
  const t = thing.toLowerCase();
  const has = (k: string) => !!fields[k]?.trim();
  if (/fabric|material|fibre|fiber|composition/.test(t)) return has("material") || FIBRE.test(ownText);
  if (/length/.test(t)) return has("length") || lengthWords(ownText).length > 0;
  if (/colou?r/.test(t)) return has("colour") || colourWords(ownText).length > 0;
  if (/pattern|print/.test(t)) return has("pattern");
  if (/\bfit\b|silhouette|shape/.test(t)) return has("fit");
  if (/neck/.test(t)) return /neck/i.test(`${fields.feature ?? ""} ${ownText}`);
  if (/closure|fastening/.test(t)) return /\b(zip|zipper|button|clasp|snap|press stud|magnetic|drawstring|tie)\b/i.test(`${fields.feature ?? ""} ${fields.extra ?? ""} ${ownText}`);
  return false;
}

/**
 * What the photo couldn't tell, as short things a buyer can fill in ("fabric", "length"). A question or a sentence
 * ("whether skirt is part of set") isn't a detail to add, and reads badly in "We couldn't tell the ...".
 */
export function plainUnsure(things: string[]): string[] {
  return [...new Set(things.map((u) => u.trim().toLowerCase()).filter((u) => u && u.split(/\s+/).length <= 3 && !/^(whether|if|how|what|which|who|is|are|does|do)\b/.test(u)))];
}
