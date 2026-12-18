import { test, expect } from "@playwright/test";
import { SEARCH_GUIDES, guidePath } from "../../src/lib/search-guides";
import { itemList, webPage, jsonLd, SITE_JSON_LD } from "../../src/lib/seo";
import { PUBLIC_PAGES } from "../../src/lib/public-pages";

test("guide paths are unique, readable and public", () => {
  expect(SEARCH_GUIDES.length).toBe(7);
  expect(new Set(SEARCH_GUIDES.map(g => g.slug)).size).toBe(SEARCH_GUIDES.length);
  expect(PUBLIC_PAGES.guides.path).toBe("/guides/");
  for (const guide of SEARCH_GUIDES) {
    expect(guidePath(guide.slug)).toMatch(/^\/guides\/[a-z-]+\/$/);
    expect(guide.sections.length).toBeGreaterThanOrEqual(3);
    for (const section of guide.sections) {
      expect(section.question.endsWith("?")).toBe(true);
      expect(section.answer.length).toBeGreaterThan(40);
    }
  }
});
test("list and page schema preserve canonical paths, names and order", () => {
  const items = SEARCH_GUIDES.map(g => ({ name: g.title, path: guidePath(g.slug) }));
  const schema = itemList("/guides/", items);
  expect(schema.numberOfItems).toBe(SEARCH_GUIDES.length);
  expect(schema.itemListElement.map(i => i.position)).toEqual(SEARCH_GUIDES.map((_, i) => i + 1));
  expect(schema.itemListElement[0].url).toMatch(/\/guides\/first-solo-meetup\/$/);
  const page = webPage({name: items[0].name, description: "Guide", path: items[0].path});
  expect(page.url).toBe(schema.itemListElement[0].url);
  expect(page.publisher["@id"]).toBe(SITE_JSON_LD["@graph"][0]["@id"]);
  expect(jsonLd({name:"</script>"})).not.toContain("</script>");
});
