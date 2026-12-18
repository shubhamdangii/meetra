import { readFileSync } from "node:fs";
export function memberSource(file:string) {
  return readFileSync("src/components/"+file+".tsx","utf8");
}

export function publicGallerySources() {
  return { gallery: memberSource("PastExperiences"), viewer: memberSource("Photos") };
}
