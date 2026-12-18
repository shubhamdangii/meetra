/** Keep snippets readable; Google can choose its own snippet length. */
export function compactSearchDescription(text: string, maxLength = 158): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  const prefix = clean.slice(0, maxLength - 1);
  const words = prefix.replace(/\s+\S*$/, "").trim();
  return (words || prefix) + "…";
}
