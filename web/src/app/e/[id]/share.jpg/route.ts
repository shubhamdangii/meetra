import { shareImageResponse } from "@/lib/share-image.server";
import { getPublicEventSeo } from "@/lib/event-seo.server";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  const events = await getPublicEventSeo();
  return events.length ? [...new Set(events.flatMap(event => [event.segment, event.id]))].map(id => ({ id })) : [{ id: "_empty" }];
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = (await getPublicEventSeo()).find(row => row.id === id || row.segment === id);
  return shareImageResponse(event?.image);
}
