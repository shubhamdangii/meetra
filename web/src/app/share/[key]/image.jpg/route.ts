import { shareSources } from "@/lib/content-seo.server";
import { shareImageResponse } from "@/lib/share-image.server";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  return [...(await shareSources()).keys()].map(key => ({ key }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return shareImageResponse((await shareSources()).get(key));
}
