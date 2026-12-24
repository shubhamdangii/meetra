const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../..");
const css = ["src/app/route-styles/workspaces.css","public/styles.css","public/mobile.css","src/app/member-ui.css","src/components/pages/admin-premium.css","src/components/admin/users.css"].map(p=>fs.readFileSync(path.join(root,p),"utf8")).join("\n");
const long = "very-long-account-identifier-".repeat(5)+"@example.test";
const select = '<select class="select"><option>Ahmedabad and Gandhinagar</option></select>';
const activity = '<section class="admin-activity"><p class="adm-note">Every action is recorded here.</p><div class="adm-bar activity-filters">'+select+'<input class="adm-search" placeholder="Search activity"><button class="btn btn-white btn-sm">Refresh</button></div><div class="act-list"><button class="act-item open"><span class="act-ic">✓</span><span class="act-main"><span class="act-top"><span class="act-pill">Updated</span><small>3:15 PM · '+long+'</small></span><b>Event details changed</b><div class="act-chg"><div><b>previous_meeting_instructions</b><span><s>'+long+'</s> → '+long+'</span></div><p>'+long+'</p></div></span></button></div><div class="pager"><button>Previous</button><span>Page 12 of 50</span><button>Next</button></div></section>';
const users = '<section class="admin-user-directory"><form class="adm-bar user-directory-filters"><input class="adm-search" placeholder="Search users"><button class="btn">Search</button>'+select+'<button class="btn">Refresh</button></form><div class="user-directory-table tbl-wrap"><table><thead><tr><th>Account</th><th>City</th><th>Roles</th><th>Joined</th><th>Details</th></tr></thead><tbody><tr><td data-label="Account"><div class="user-directory-identity"><b>Test Member</b><small>'+long+'</small></div></td><td data-label="City">Ahmedabad and Gandhinagar</td><td data-label="Roles"><span class="user-role-list"><span class="user-role">Sub-admin</span><span class="user-role">Host reapproval needed</span></span></td><td data-label="Joined">19 December 2026</td><td data-label="Details"><div class="user-row-actions"><button class="btn btn-sm">View</button><button class="btn btn-sm">Make host</button></div></td></tr></tbody></table></div><div class="user-directory-pager"><button class="btn">Previous</button><span>Page 1 of 50</span><button class="btn">Next</button></div></section>';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,390,430,700,768,1280]){
   await page.setViewportSize({width,height:820});
   await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main class="admin-v2 adm-root"><header class="admin-v2-header">Minglos admin</header><nav class="admin-v2-nav" aria-label="Admin sections"><div class="admin-v2-primary"><button>Dashboard</button><button>Activity</button></div></nav><div class="admin-v2-content">'+activity+users+'</div></main>');
   const problems=await page.evaluate(()=>[...document.querySelectorAll(".admin-activity,.activity-filters,.act-item,.act-main,.act-chg,.admin-user-directory,.user-directory-filters,.user-directory-table,.user-row-actions")].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left< -1||(innerWidth<=700||!e.classList.contains('user-directory-table'))&&e.scrollWidth>e.clientWidth+1}).map(e=>[e.className,e.clientWidth,e.scrollWidth]));
   assert.deepEqual(problems,[],width+"px overflow");
   if(width<=700){
    assert.equal(await page.locator(".act-chg>div").evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length),1);
    assert.equal(await page.locator(".user-directory-table tr").last().evaluate(e=>getComputedStyle(e).display),"grid");
    for(const box of await page.locator(".activity-filters button,.user-row-actions button,.user-directory-filters button").all()){assert.ok((await box.boundingBox()).height>=44);}
   }
   console.log("PASS admin activity/user management "+width+"px");
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
