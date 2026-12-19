import type { ComponentType, Ref } from "react";

export type CarouselController = {
  focusIndex(index: number): void;
  stepBy(delta: number): void;
};

type CarouselItem = {
  src: string;
  srcSet?: string;
  sizes?: string;
  title: string;
  fallback?: string;
  subtitle?: string;
  badge?: string;
  tone?: "live" | "color" | "muted";
};

declare const CircularCarousel: ComponentType<{
  items: CarouselItem[];
  preset: "cylinder" | "orbit";
  intro: "none";
  cardWidth: number;
  minCardWidth?: number;
  aspectRatio: number;
  gap: number;
  curve: number;
  tilt: number;
  autoplay: "off";
  momentum: number;
  parallax: number;
  stretch: number;
  cornerRadius: number;
  preloadCards?: number;
  fadeColor: string;
  controllerRef: Ref<CarouselController>;
  ariaLabel: string;
  onChange(index: number): void;
  onItemClick(item: CarouselItem, index: number, centered: boolean): void;
}>;

export default CircularCarousel;
