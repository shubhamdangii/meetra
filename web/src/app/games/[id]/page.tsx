import "@/app/route-styles/game-player.css";
import Link from "next/link";
import { CONFIG } from "@/lib/config";
import { notFound } from "next/navigation";
import GamePage from "@/components/pages/GamePage";
import { gameThumbnail } from "@/lib/game-covers";
import { GAME_SEARCH_COPY } from "@/lib/game-search-copy";
import { gamePages, gameSeo } from "@/lib/content-seo.server";
import { breadcrumbs, jsonLd, pageMeta, webPage } from "@/lib/seo";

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
  const copy = GAME_SEARCH_COPY[id];
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([
      { name: "Party games", path: "/games/" }, { name: game.name, path: gameSeo(game).path },
    ])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...webPage({ name: game.name, description: gameSeo(game).description, path: gameSeo(game).path }), primaryImageOfPage: { "@type": "ImageObject", contentUrl: CONFIG.siteUrl + `/images/games/${id}.webp` } }) }} />
    <GamePage gameId={id} />
    {copy && <section className="wrap" style={{paddingBlock: 16}} aria-label={`Playing ${game.name}`}><h2>How to play {game.name} with friends</h2><p>{copy.how}</p><p>{copy.online}</p></section>}
    <div className="wrap" style={{paddingBlock: 16, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16}}><img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/games/${id}.webp`} alt={`${game.name} game cover illustration`} srcSet={`${gameThumbnail(id, 144)} 144w, ${gameThumbnail(id, 360)} 360w`} sizes="120px" width={120} height={150} loading="lazy" decoding="async" style={{objectFit: "contain", borderRadius: 12}} /><nav aria-label="More things to do"><p><Link href="/games/">All games</Link> · <Link href="/guides/board-game-meetups/">Board game meetup guide</Link> · <Link href="/events/">Find a meetup</Link></p><p><Link href="/guides/christmas-new-year-meetup-ideas/">Festive meetup &amp; game ideas</Link></p></nav></div>
  </>;
}
