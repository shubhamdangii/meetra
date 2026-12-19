import manifest from "./mobile-image-manifest.json";
const entries = manifest as Record<string, number[][]>;
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
/** Only use responsive derivatives that the build actually generated. Remote/user uploads keep their URL. */
export function responsiveImage(src: string, sizes = "(max-width: 600px) 48vw, 360px") {
  const prefix = base + "/images/";
  if (!src.startsWith(prefix)) return {};
  try {
    const relative = decodeURIComponent(src.slice(prefix.length));
    const variants = entries[relative];
    if (!variants?.length) return {};
    const path = relative.split("/").map(encodeURIComponent).join("/");
    const byWidth = new Map(variants.map(([requested, actual]) => [actual, `${requested ? `${base}/mobile-images/${requested}/${path}.webp` : prefix+path} ${actual}w`]));
    return {srcSet:[...byWidth.values()].join(", "),sizes};
  } catch { return {}; }
}

/** Preload and render the same source. High-density cards use at most the existing 480px asset. */
export function carouselImage(src: string, cardWidth: number) {
  const {srcSet} = responsiveImage(src);
  if (!srcSet) return {src};
  const choices = srcSet.split(", ").filter(item => Number.parseInt(item.slice(item.lastIndexOf(" ") + 1),10) <= 480);
  if (!choices.length) return {src};
  const fallback = choices[choices.length - 1];
  return {src: fallback.slice(0, fallback.lastIndexOf(" ")), srcSet: choices.join(", "), sizes: cardWidth + "px"};
}
