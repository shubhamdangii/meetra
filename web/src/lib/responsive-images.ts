import remoteManifest from "./public-image-variants.json";
const remoteEntries = remoteManifest as unknown as Record<string, [number,string][]>;
import manifest from "./mobile-image-manifest.json";
const entries = manifest as Record<string, number[][]>;
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
/** Only use responsive derivatives that the build actually generated. Remote/user uploads keep their URL. */
export function responsiveImage(src: string, sizes = "(max-width: 600px) 48vw, 360px") {
  const prefix = base + "/images/";
  if (!src.startsWith(prefix)) {
    const variants = Object.hasOwn(remoteEntries,src) ? remoteEntries[src] : undefined;
    if(!variants?.length) return {};
    return { srcSet: variants.map(([width,name]) => base+"/public-image-variants/"+name+" "+width+"w").join(", "), sizes };
  }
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
  if(!src.startsWith(prefix)) {
    const variants = Object.hasOwn(remoteEntries,src) ? remoteEntries[src] : undefined;
    const chosen = variants?.filter(([width])=>width<=480).at(-1) ?? variants?.[0];
    return chosen ? base+"/public-image-variants/"+chosen[1] : src;
  }
  try {
    const relative=decodeURIComponent(src.slice(prefix.length));
    const variant=entries[relative]?.find(([requested])=>requested===480);
    return variant ? base+"/mobile-images/480/"+relative.split("/").map(encodeURIComponent).join("/")+".webp" : src;
  } catch { return src; }
}
