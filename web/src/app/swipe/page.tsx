import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import SwipePage from "@/components/pages/SwipePage";

export const metadata: Metadata = sectionMetadata("discover");

export default function Page() { return <SwipePage />; }
