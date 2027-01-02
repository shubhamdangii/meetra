import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
test('retired merchandise code and original assets are absent from website source', () => {
  for (const path of ['public/images/merch','src/app/merch','src/app/route-styles/merch.css','src/components/MerchArt.tsx','src/components/admin/Merch.tsx','src/components/admin/merch-admin.css','src/components/pages/MerchPage.tsx','src/lib/merch.ts'])
    assert.equal(existsSync(resolve(root,path)), false, path);
});
test('public navigation, metadata and admin desk do not expose merchandise', () => {
  for (const path of ['src/components/Chrome.tsx','src/components/pages/AdminPage.tsx','src/app/not-found.tsx','src/app/sitemap.ts','src/lib/public-pages.ts','src/lib/content-seo.server.ts','src/lib/ga4.ts'])
    assert.doesNotMatch(read(path), /\bmerch\b|\bMERCH\b|merchPath|merchSeo|AdminMerch/,path);
});
