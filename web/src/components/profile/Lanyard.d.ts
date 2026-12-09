import type { ComponentType } from "react";

declare const Lanyard: ComponentType<{
  frontImage: HTMLCanvasElement;
  backImage: HTMLCanvasElement;
  cardColor: string;
  strapColor: string;
  finish: "matte";
  size: number;
  strapLength: number;
  breeze: number;
  damping: number;
  intro: boolean;
  flipped: boolean;
  onFlip: (flipped: boolean) => void;
  onReadyChange: (ready: boolean) => void;
}>;

export default Lanyard;
