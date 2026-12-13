import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
const base=new URL("../../",import.meta.url);
const css=(await Promise.all(["styles","mobile","spacing-explore","mobile-discovery","your-plans","customer-ux","typography","free-booking","responsive-wrap"].map(f=>readFile(new URL("public/"+f+".css",base),"utf8")))).join("\n");
const img='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="440" height="440"><rect width="440" height="440" fill="#acb77b"/></svg>');
const html=(live)=>'<meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><section class="swap-hero ux-v3-hero"><div class="wrap swap-grid"><div class=swap-text><h1 class=swap-h1>Come solo. Meet your people.</h1><p class=hero-sub>Find small group meetups near you.</p></div><div class=swap-art aria-label="Featured meetup cards">'+Array.from({length:4},(_,i)=>'<figure class="pol pol-'+i+(i>=live?' pol-soon':'')+'">'+(i<live?'<a class=pol-event-link href="/event/?id=test"><img src="'+img+'" width=440 height=440 alt=""></a>':'<div class=pol-preview-media><img src="'+img+'" width=440 height=440 alt=""><span class=pol-soon-label>Coming soon</span></div>')+'<figcaption>'+["Boards & Chai","Acoustic Jam","Pottery & Chai","Run & Coffee"][i]+'</figcaption></figure>').join("")+'<span class=swap-sticker>Hosted meetups</span></div></div></section><div class="wrap explore"><div class=x-quick-dates><button class="x-quick-date on" aria-pressed=true>All dates</button><button class=x-quick-date aria-pressed=false>Today</button><button class=x-quick-date aria-pressed=false>Tomorrow</button><button class=x-quick-date aria-pressed=false>This weekend</button></div><div class="x-quick-dates x-category-quick"><button class="x-quick-date on" aria-pressed=true>All plans</button><button class="x-quick-date free-quick-filter" aria-pressed=false>Free booking</button><button class=x-quick-date aria-pressed=false>Sports</button></div></div>';
try{
 const page=await browser.newPage({reducedMotion:"reduce"});
 for(const width of [320,390,600,768,1024,1366,1858]){
   await page.setViewportSize({width,height:900});
   for(const live of [0,1,4]){
    await page.setContent(html(live));
    assert.equal(await page.locator(".swap-art .pol").count(),4);
    assert.equal(await page.locator(".swap-art .pol-event-link").count(),live);
    assert.equal(await page.locator(".swap-art .pol-soon-label").count(),4-live);
    const cards=await page.locator(".swap-art .pol").evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}}));
    assert.ok(cards.every(r=>r.width>50&&r.height>40&&r.left>=-2&&r.right<=width+2),JSON.stringify({width,cards}));
    const badges=await page.locator(".pol-soon-label").evaluateAll(els=>els.map(el=>({width:el.clientWidth,scroll:el.scrollWidth,display:getComputedStyle(el).display})));
    assert.ok(badges.every(b=>b.display!=="none"&&b.scroll<=b.width+1),JSON.stringify({width,badges}));
    const props=await page.locator(".explore .x-quick-date").evaluateAll(els=>els.map(el=>{const s=getComputedStyle(el);return {radius:s.borderTopLeftRadius,background:s.backgroundColor,border:s.borderTopColor,selected:el.getAttribute("aria-pressed")}}));
    assert.ok(props.every(p=>p.radius==="999px"),JSON.stringify(props));
    const on=props.filter(p=>p.selected==="true"),off=props.filter(p=>p.selected==="false");
    assert.ok(on.every(p=>p.background===on[0].background));
    assert.ok(off.every(p=>p.background===off[0].background&&p.border===off[0].border));
    assert.notEqual(on[0].background,off[0].background);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   }
   console.log("PASS hero four visible cards and consistent filter pills at",width);
 }
}finally{await browser.close()}
