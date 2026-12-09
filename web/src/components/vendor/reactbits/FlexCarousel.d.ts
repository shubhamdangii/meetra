import type { ComponentType, RefObject } from "react";

export type FlexCarouselItem = {
  src: string;
  alt: string;
  title: string;
  subtitle?: string;
};

export type FlexController = {
  stepBy(delta: number): void;
  sync(position: number, focused: number | null): void;
};

declare const FlexCarousel: ComponentType<{
  items: FlexCarouselItem[];
  preset: "liquid";
  intro: "rise" | "none";
  fit: "landscape";
  cardHeight: number;
  gap: number;
  radius: number;
  captions: boolean;
  focusOnClick: boolean;
  captureWheel: boolean;
  ariaLabel: string;
  nativeScroll?: boolean;
  controllerRef: RefObject<FlexController | null>;
  onChange?: (index: number) => void;
  onReadyChange: (ready: boolean) => void;
}>;

export default FlexCarousel;
