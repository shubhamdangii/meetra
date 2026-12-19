/** Keep snippets readable; Google can choose its own snippet length. */
export function compactSearchDescription(text: string, maxLength = 158): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  const prefix = clean.slice(0, maxLength - 1);
  const words = prefix.replace(/\s+\S*$/, "").trim();
  return (words || prefix) + "…";
}

/** Leave room for the site brand suffix; prefer a whole title with the actual city. */
export function memorySearchTitle(name: string, city: string, id?: string): string {
  if (id === "x1132-delhi-20261213") return "Jibhi, Shoja & Raghupur Fort trip recap";
  const suffix = ` · ${city} recap`;
  return compactSearchDescription(name, Math.max(10, 50 - suffix.length)) + suffix;
}
