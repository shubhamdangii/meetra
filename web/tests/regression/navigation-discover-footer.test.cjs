const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const chrome = fs.readFileSync("src/components/Chrome.tsx", "utf8");
const css = fs.readFileSync("src/components/pages/SwipePage.module.css", "utf8");
const footer = fs.readFileSync("src/components/FooterNazar.module.css", "utf8");
const swipe = fs.readFileSync("src/components/pages/SwipePage.tsx", "utf8");
const source = chrome.slice(chrome.indexOf("function usePageStart("), chrome.indexOf("export function Header()"));
assert.ok(source.startsWith("function usePageStart("));
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const refs = [], effects = [], listeners = {}, timers = new Map(), frames = new Map();
let ri = 0, ei = 0, clock = 0, id = 0, height = 2500;
const location = { origin: "https://minglos.test", pathname: "/events/", search: "?when=weekend", hash: "", href: "https://minglos.test/events/?when=weekend" };
const window = {
  scrollY: 0, innerHeight: 700,
  scrollTo({top}) { this.scrollY = Math.max(0, Math.min(top, height - this.innerHeight)); },
  matchMedia: () => ({matches: false}),
  addEventListener: (n,f) => { listeners[n] = f; }, removeEventListener: n => { delete listeners[n]; }
};
const document = { get scrollingElement() { return {scrollHeight: height}; }, addEventListener: (n,f) => { listeners[n] = f; }, removeEventListener: n => { delete listeners[n]; } };
const useRef = initial => refs[ri++] ?? (refs[ri-1] = {current: initial});
const useLayoutEffect = (fn, deps) => { const n = ei++; if (!effects[n] || deps.some((d,i) => effects[n][i] !== d)) { effects[n] = deps; fn(); } };
const schedule = (map, fn) => { const token = ++id; map.set(token, fn); return token; };
const hook = new Function("useRef","useLayoutEffect","window","document","location","performance","setTimeout","clearTimeout","requestAnimationFrame","cancelAnimationFrame","Element","URL", compiled + "\nreturn usePageStart;")(
  useRef, useLayoutEffect, window, document, location, {now: () => clock},
  fn => schedule(timers, fn), token => timers.delete(token), fn => schedule(frames, fn), token => frames.delete(token), class {}, URL
);
function render(path) { ri = ei = 0; hook(path); }
function go(path, search = "", hash = "") {
  Object.assign(location, {pathname:path,search,hash,href:location.origin+path+search+hash});
}
function tick() { clock += 100; const tasks = [...timers.values()]; timers.clear(); for (const f of tasks) f(); }
render("/events/");
window.scrollY = 1250; listeners.scroll();
go("/e/bhilwara/example/");
render(location.pathname);
assert.equal(window.scrollY, 0, "fresh navigation begins at top");
window.scrollY = 400; listeners.scroll();
go("/events/", "?when=weekend"); listeners.popstate();
height = 850; window.scrollY = 0; render(location.pathname);
tick(); assert.equal(window.scrollY, 0, "wait until previous content is available");
height = 2500; tick(); tick(); tick(); tick();
assert.equal(window.scrollY, 1250, "restore original list scroll after delayed layout");
go("/e/bhilwara/example/"); listeners.popstate(); render(location.pathname);
tick(); tick(); tick();
assert.equal(window.scrollY, 400, "forward history restores event position");
go("/events/", "?when=weekend"); listeners.popstate();
height = 850; window.scrollY = 0; render(location.pathname);
listeners.wheel(); window.scrollY = 70; height = 2500; tick(); tick();
assert.equal(window.scrollY, 70, "user scrolling cancels pending restoration");
assert.match(css, /\.photo>img\{[^}]+object-fit:cover/);
assert.match(css, /height:var\(--discover-stage-height,clamp\(210px,calc\(100svh/);
assert.match(css, /height:var\(--discover-stage-height,clamp\(390px,calc\(100svh/);
assert.match(swipe, /window\.visualViewport\?\.height/);
assert.match(swipe, /nav\.offsetHeight/);
assert.match(swipe, /if \(!originalImage && "srcSet" in pictureSources\) setOriginalImage\(true\)/);
assert.match(chrome, /meetupCities\.find\(item => item\.slug === city\)/);
assert.doesNotMatch(chrome, /meetupCities\.map\(city => <Link/);
assert.match(chrome, /<CityPicker footer/);
assert.match(footer, /min-height: 28px; font-size: 14px/);
const landing = fs.readFileSync("src/app/landing-desktop.css", "utf8");
const wave = chrome.match(/<svg className="foot-wave"[\s\S]*?<\/svg>/)[0];
assert.equal((wave.match(/<path\b/g)||[]).length, 2, "two green wave layers");
assert.match(wave, /fill="#9DAA78"/);
assert.match(wave, /fill="var\(--olive\)"/);
assert.doesNotMatch(wave, /var\(--cream\)|fillOpacity/);
assert.match(footer, /background: linear-gradient\(to bottom, var\(--footer-surface, transparent\) var\(--footer-wave-overlap\), var\(--olive\) var\(--footer-wave-overlap\)\)/);
assert.match(footer, /--footer-wave-overlap: clamp\(32px, 4vw, 64px\)/);
console.log("Page history restoration, responsive photo display, fallback and compact city footer: PASS");

if (process.argv.includes("--browser")) {
  (async () => {
    const { chromium } = require("playwright");
    const browser = await chromium.launch({ headless: true, executablePath: process.env.HOST_CHROMIUM_PATH || undefined, args: process.env.HOST_CHROMIUM_PATH ? ["--no-sandbox"] : undefined });
    try {
      for (const viewport of [{width:320,height:568},{width:390,height:844},{width:1440,height:900}]) {
        const page = await browser.newPage({ viewport });
        const style = css + "\n" + footer.replace(/:global\(([^)]+)\)/g,"$1");
        await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
          <style>*{box-sizing:border-box}body{margin:0;font:16px Arial;--ink:#304404;--olive:#304404;--sage:#e8eed9;--bd:#d4d8c6;--neon:#f3ff25;--paper:white}button{font:inherit}h1,h2,p{margin:0}a{color:inherit}.wrap{margin:0 15px}.foot-grid{display:grid;gap:18px}.site-footer{position:relative;padding-top:100px}.foot-wave{position:absolute;left:0;width:100%;display:block;pointer-events:none}${style}</style>
          <main class="page swipePage"><div class="swipeLayout"><div><div class="stage hasCards"><div class="cardSlot"><article class="card"><div class="flipper"><div class="face"><div class="photo"><img alt="Test portrait"></div><div class="body"><div class="meta">Date to be announced</div><h2>Vision Board Party</h2><p class="summary">Bring people together for an experience.</p><p class="where"><span>Venue to be confirmed</span><span>Fee to be confirmed</span></p><div class="cardButtons"><button>The Plan</button><a>Create this</a></div></div></div></div></article></div></div></div><section class="ranking">Most wanted</section></div></main>
          <footer class="footer site-footer">${wave.replace("className=", "class=")}<div class="wrap"><div class="linkArea"><div class="foot-grid footLinks"><div>Minglos</div><div><h2 class="foot-heading">Explore</h2><a>This weekend</a><a>Meetups in Bhilwara</a><div class="cityPicker"><a class="cityLink">Other city meetups</a></div><a>Discover by swiping</a></div><div><h2 class="foot-heading">Help</h2><a>Contact support</a><a>Safety</a></div><div><h2 class="foot-heading">Games</h2><a>Browse all games</a></div><div><h2 class="foot-heading">Minglos</h2><a>Instagram</a></div></div></div></div></footer>`);
        const result = await page.evaluate(() => ({
          photo: document.querySelector(".photo").getBoundingClientRect().height,
          stage: document.querySelector(".stage").getBoundingClientRect().height,
          fit: getComputedStyle(document.querySelector(".photo img")).objectFit,
          scrollWidth: document.documentElement.scrollWidth,
          width: innerWidth,
          footerLink: document.querySelector(".cityLink").getBoundingClientRect().height,
          waveColors: [...document.querySelectorAll(".foot-wave path")].map(path => getComputedStyle(path).fill),
          footerGradient: getComputedStyle(document.querySelector(".site-footer")).backgroundImage
        }));
        assert.ok(result.stage >= 190 && result.stage <= viewport.height - 200, JSON.stringify(result));
        assert.ok(result.photo >= 80, JSON.stringify(result));
        assert.equal(result.fit, "cover");
        assert.ok(result.scrollWidth <= result.width + 1, JSON.stringify(result));
        assert.ok(result.footerLink <= 48, JSON.stringify(result));
        assert.deepEqual(result.waveColors, ["rgb(157, 170, 120)", "rgb(48, 68, 4)"], JSON.stringify(result));
        assert.match(result.footerGradient, /rgba\(0, 0, 0, 0\).*rgb\(48, 68, 4\)/);
        console.log("Responsive layout", viewport, result);
        await page.close();
      }
      // Reproduce the reported desktop landing seam with the actual landing CSS.
      const page = await browser.newPage({ viewport: {width:1440,height:900} });
      await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:0;background:white;--olive:#304404}.site-footer{position:relative;margin-top:28px;padding:100px 0 24px}.foot-wave{position:absolute;inset-inline:0;width:100%}${footer.replace(/:global\(([^)]+)\)/g,"$1")}${landing}</style>
      <main id="main"><div class="landing-below">Landing content</div></main><footer class="footer site-footer">${wave.replace("className=", "class=")}<div>Footer content</div></footer>`);
      const seam = await page.evaluate(() => {
        const landing = document.querySelector(".landing-below"), el = document.querySelector(".site-footer"), style = getComputedStyle(el);
        return { landing: getComputedStyle(landing).backgroundColor, border: style.borderTopColor, margin: style.marginTop, gradient: style.backgroundImage, gap: el.getBoundingClientRect().top - landing.getBoundingClientRect().bottom };
      });
      assert.equal(seam.landing, "rgb(251, 247, 238)");
      assert.equal(seam.border, seam.landing);
      assert.equal(seam.margin, "0px");
      assert.equal(seam.gap, 0);
      assert.match(seam.gradient, /rgb\(251, 247, 238\).*rgb\(48, 68, 4\)/);
      console.log("Desktop landing footer seamless cream-to-two-green transition:", seam);
      await page.close();
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
