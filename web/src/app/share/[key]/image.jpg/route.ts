import { shareSources } from "@/lib/content-seo.server";
import { BRAND_PREVIEWS, type BrandPreview } from "@/lib/brand-share";
import { shareImageResponse, brandShareImageResponse } from "@/lib/share-image.server";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  return [...(await shareSources()).keys(), ...Object.keys(BRAND_PREVIEWS).map(k => "brand-"+k)].map(key => ({ key }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const preview = key.startsWith("brand-") ? key.slice(6) : "";
  if (Object.prototype.hasOwnProperty.call(BRAND_PREVIEWS,preview)) return brandShareImageResponse(BRAND_PREVIEWS[preview as BrandPreview]);
  return shareImageResponse((await shareSources()).get(key));
}
