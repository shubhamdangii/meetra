// Read-only checks imported by the staging UI audit; no account or booking mutation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Source-level guard: one top-level media block and no unscoped selector.
function assertSourceIsolation() {
  const css = fs.readFileSync(path.join(__dirname, '../../src/app/mobile-modern.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').trim();
  assert.match(css, /^@media\s*\(max-width:\s*767px\)\s*\{/);
  let depth = 0;
  for (let i = css.indexOf('{'); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') depth--;
    assert.ok(depth >= 0);
    if (depth === 0) assert.equal(css.slice(i + 1).trim(), '', 'Found unscoped CSS after the mobile media block');
  }
  assert.equal(depth, 0);
}

async function assertViewportIsolation(page, width) {
  const state = await page.evaluate(() => ({
    marker: getComputedStyle(document.documentElement).getPropertyValue('--mg-mobile-modern').trim(),
    matches: matchMedia('(max-width: 767px)').matches,
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
    loaded: [...document.styleSheets].some(sheet => {
      try { return [...sheet.cssRules].some(rule => rule.cssText.includes('--mg-mobile-modern')); }
      catch { return false; }
    })
  }));
  assert.equal(state.matches, width <= 767);
  assert.equal(state.loaded, true, 'Mobile design stylesheet missing from exported app');
  assert.equal(state.marker, width <= 767 ? '1' : '', 'Mobile-only styles leaked or failed to load');
  assert.equal(state.overflow, false, 'Document overflows at ' + width + 'px');
}

async function assertCustomerTheme(page, width) {
  const state = await page.evaluate(() => {
    const main = document.querySelector('#main'), header = document.querySelector('header.site-header'), footer = document.querySelector('footer.site-footer');
    return { customer: header?.hasAttribute('data-customer-ui'), home: !!main?.querySelector('.plan-sheet'),
      mainInk: main ? getComputedStyle(main).getPropertyValue('--olive').trim() : '',
      headerFill: header ? getComputedStyle(header).backgroundImage : '',
      footerFill: footer ? getComputedStyle(footer).backgroundColor : '' };
  });
  assert.equal(state.customer, true, 'Customer route is missing the scoped design marker');
  if (width < 768) {
    assert.match(state.headerFill, /linear-gradient/, 'Customer phone header still uses the old surface');
    if (!state.home) {
      assert.equal(state.mainInk, '#234a85', 'Customer content still uses old olive palette');
      assert.equal(state.footerFill, 'rgb(237, 245, 252)', 'Customer phone footer still uses old surface');
    }
  }
}
async function assertReferenceEventLayout(page, width) {
  const state = await page.evaluate(() => {
    const main = document.querySelector('#main'), cover = main?.querySelector('.ev-hero'), title = main?.querySelector('.ev-head h1'), book = main?.querySelector('#book');
    const y = el => el?.getBoundingClientRect().top ?? -1;
    return {cover: y(cover), title: y(title), book: y(book), phone: !!main?.querySelector('[data-mobile-event-detail]'),
      books: main?.querySelectorAll('#book').length, overflow: document.documentElement.scrollWidth > innerWidth + 1};
  });
  assert.equal(state.books, 1, 'Exactly one active booking form');
  assert.equal(state.overflow, false, 'Event detail has horizontal overflow');
  if (width < 768) {
    assert.ok(state.cover >= 0 && state.cover < state.title && state.title < state.book, 'Event cover and key facts must precede the booking form');
    assert.equal(state.phone, true, 'Missing reference-inspired phone event detail');
  } else assert.equal(state.phone, false, 'Phone event layout leaked onto protected widths');
}
module.exports = { assertSourceIsolation, assertViewportIsolation, assertCustomerTheme, assertReferenceEventLayout };
if (require.main === module) {
  assertSourceIsolation();
  console.log('PASS mobile design stylesheet restricted to <=767px');
}
