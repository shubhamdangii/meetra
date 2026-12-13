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

/** Carousel tiles share one image URL for preloading and rendering. 480px is enough for its cards. */
export function carouselImage(src:string) {
  const prefix=base+"/images/";
  if(!src.startsWith(prefix)) return src;
  try {
    const relative=decodeURIComponent(src.slice(prefix.length));
    const variant=entries[relative]?.find(([requested])=>requested===480);
    return variant ? base+"/mobile-images/480/"+relative.split("/").map(encodeURIComponent).join("/")+".webp" : src;
  } catch { return src; }
}
