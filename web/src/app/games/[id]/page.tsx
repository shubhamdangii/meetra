import { notFound } from "next/navigation";
import GamePage from "@/components/pages/GamePage";
import { gamePages, gameSeo } from "@/lib/content-seo.server";
import { breadcrumbs, jsonLd, pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => gamePages.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const game = gamePages.find(row => row.id === id);
  return game ? pageMeta(gameSeo(game)) : { title: "Game unavailable", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const game = gamePages.find(row => row.id === id);
  if (!game) notFound();
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([
      { name: "Party games", path: "/games/" }, { name: game.name, path: gameSeo(game).path },
    ])) }} />
    <GamePage gameId={id} />
  </>;
}
