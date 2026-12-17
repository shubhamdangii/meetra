import { readFileSync } from "node:fs";
export function memberSource(file:string) {
  return readFileSync("src/components/"+file+".tsx","utf8");
}
