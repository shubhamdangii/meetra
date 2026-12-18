import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Static fixtures keep booking data out of the layout test.
const card=(status)=>`<article class="plan-row is-past"><a class="history-link"><span class="history-meta"><time>17 Dec 2026</time><span class="history-badge">${status}</span></span><div class="history-body"><div class="plan-thumb poster">🎲</div><span class="history-copy"><b>Board Games &amp; Chai with friends in the city</b><span>Connaught Place, Delhi</span><span>7:00 pm</span></span><span class="history-chevron">›</span></div></a>${status==='Attended'?'<div class="history-photos">'+'<button></button>'.repeat(4)+'</div><div class="rate-box"><div class="rate-stars">'+'<button>★</button>'.repeat(5)+'</div></div>':'<p class="paid-tag">Refund needs attention. Contact support.</p>'}</article>`;

const browser=await chromium.launch(process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {});
try {
  const page=await browser.newPage();
  await page.route("**/*", route=>route.abort());
  await page.setContent('<main class="wrap your-plans"><section class="yp-history"><div class="plan-list past">'+card('Attended')+card('Cancelled')+'</div></section></main>');
  for(const file of ['public/styles.css','public/your-plans.css','src/app/member-ui.css','src/components/pages/plan-history.css']){
    await page.addStyleTag({content:readFileSync(file,'utf8')});
  }
  for(const width of [320,375,430,768,1024,1440]){
    await page.setViewportSize({width,height:840});
    const results=await page.evaluate(()=>({
      columns:getComputedStyle(document.querySelector('.past')).gridTemplateColumns.split(' ').length,
      photo:document.querySelector('.history-photos button').offsetWidth,
      overflow:Array.from(document.querySelectorAll('article,.history-body,.rate-box,.history-photos,.history-copy,.history-meta')).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)
    }));
    console.log(width,results);
    assert.equal(results.columns,width>820?2:1);
    assert.ok(results.photo>=44);
    assert.deepEqual(results.overflow,[]);
  }
} finally {await browser.close();}
