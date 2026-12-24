// Minglos owner-only local test. No remote listener, observers, OTP override or booking writes.
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
const smoke=process.argv.includes('--smoke');
const origin='http://127.0.0.1:7000', api='http://127.0.0.1:6100';
const vpa=smoke?'qaonly@invalid':readFileSync(new URL('./recipient.txt',import.meta.url),'utf8').trim();
if(!/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/.test(vpa))throw Error('Check recipient.txt');
const root=resolve('data',smoke?'minglos-smoke':'minglos-owner');
mkdirSync(root,{recursive:true});
function secret(key){
  const file=resolve(root,key);
  if(!existsSync(file))writeFileSync(file,randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'});
  return readFileSync(file,'utf8').trim();
}
Object.assign(process.env,{
 NODE_ENV:'development',YOUPI_MODE:'localhost',ALLOW_TEST_AUTOACTIVATE:'true',YOUPI_BIND_HOST:'127.0.0.1',
 BASE_PAYMENT_API_URL:api,PAYMENT_API_URL:api,BASE_CHECKOUT_URL:origin,CHECKOUT_PUBLIC_URL:origin,
 YOUPI_ALLOWED_ORIGINS:origin,YOUPI_ALLOWED_RETURN_ORIGINS:origin,
 DEFAULT_MERCHANT_NAME:'AKASH',DEFAULT_MERCHANT_SLUG:'minglos-test',DEFAULT_APP_NAME:'Minglos local test',
 DEFAULT_SUPPORT_EMAIL:'support.minglos@gmail.com',SQLITE_DB_PATH:resolve(root,'test.sqlite'),
 JWT_SECRET:secret('jwt'),ENCRYPTION_MASTER_KEY:secret('encryption'),COIN_STORE_WEBHOOK_SECRET:secret('merchant'),
 YOUPI_ALLOW_DEV_TOOLS:'false',YOUPI_EXPOSE_DEV_OTP:'false',YOUPI_ALLOW_PRIVATE_WEBHOOKS:'false',
 COIN_STORE_WEBHOOK_URL:'http://127.0.0.1:1/disabled'
});
async function run(){
 // The pinned upstream URI builder omits cu. Apply an INR-only patch to the
 // private local checkout before loading it, never to the upstream repository.
 const upiFile=resolve('packages/common/src/upi.js');
 const original=readFileSync(upiFile,'utf8');
 const anchor="params.set('am', amountStr);";
 const patched=original.replace(anchor,anchor+"\n  params.set('cu', 'INR');");
 if(patched===original)throw Error('Unexpected YouPI revision');
 writeFileSync(upiFile,patched);
 try { await import(pathToFileURL(upiFile).href); }
 finally { writeFileSync(upiFile,original); }
 const {startServer}=await import(pathToFileURL(resolve('apps/payment-api/src/index.js')).href);
 const {startCheckoutServer}=await import(pathToFileURL(resolve('apps/checkout-portal/src/index.js')).href);
 const service=await startServer(6100);
 const {accountRepo,defaultMerchant:merchant,merchantRepo}=service.app.context;
 const key=process.env.COIN_STORE_WEBHOOK_SECRET;
 if(!merchantRepo.verifyApiKey(merchant,key))throw Error('Local merchant key mismatch. No order created.');
 accountRepo.upsertActiveForMerchant(merchant.id,vpa,'AKASH',false);
 await startCheckoutServer(7000,{apiBaseUrl:api});
 if(!smoke){
   console.log('\nYouPI local server ready. Recipient: '+vpa+' / AKASH. Real INR 1.00 payment if approved in your app.');
   console.log('Check your bank before retrying. This test never issues a Minglos pass. No automated bank verification.');
   const input=createInterface({input:process.stdin,output:process.stdout});
   const answer=await input.question('Type QR to create one YouPI order, or press Enter to exit: ');
   input.close();if(answer.trim()!=='QR')process.exit(0);
 }
 const orderId='MSTG'+randomUUID().replaceAll('-','').slice(0,20);
 const response=await fetch(api+'/api/v1/payments',{method:'POST',redirect:'error',
 headers:{'Content-Type':'application/json','X-Merchant-Id':merchant.id,'X-Merchant-Key':key,'Idempotency-Key':orderId},
 body:JSON.stringify({orderId,amount:'1.00',currency:'INR',method:'MANUAL_UPI',autoActivate:true})});
 const order=await response.json();
 if(!response.ok)throw Error('Order rejected: '+(order.code||order.error||response.status));
 if(order.orderId!==orderId||order.currency!=='INR'||String(order.amountPaise)!=='100'||!/^[a-zA-Z0-9_-]+$/.test(order.paymentId))throw Error('Unexpected order details');
 const url=origin+'/checkout/'+order.paymentId;
 const state=await (await fetch(api+'/api/v1/checkout/'+order.paymentId+'/state')).json();
 if(state.payeeVpa!==vpa||String(state.amountPaise)!=='100')throw Error('Check failed: receiving account or amount mismatch');
 const page=await fetch(url);
 if(!page.ok||!(await page.text()).includes('<html'))throw Error('Checkout could not load');
 console.log('YouPI order created and recipient checked. '+url);
 if(state.currency!=='INR'||state.status!=='ACTIVE'||!state.upiUri)throw Error('No active QR. Wait for the previous test session to expire. Do not pay again if debited.');
 const intent=new URL(state.upiUri);
 if(intent.protocol!=='upi:'||intent.host!=='pay'||intent.searchParams.get('pa')!==vpa||
    Number(intent.searchParams.get('am'))!==1||intent.searchParams.get('cu')!=='INR')throw Error('Invalid YouPI payment details');
 const qr=await fetch(url+'/qr.svg',{redirect:'error'});
 const svg=await qr.text();
 if(!qr.ok||!svg.includes('<svg'))throw Error('Gateway QR unavailable');
 console.log('YouPI ACTIVE session and server QR verified.');
 if(smoke){console.log('QR format and expiry checked',Date.parse(state.expiresAt)>Date.now());process.exit(0)}
 const {createServer}=await import('node:http');
 createServer((req,res)=>{
   if(req.headers.host!=='127.0.0.1:8787'||req.method!=='GET'||req.url!=='/minglos'){
     res.writeHead(404);return res.end();
   }
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'"});
   const left=Math.min(300,Math.floor((Date.parse(state.expiresAt)-Date.now())/1000));
   if(!(left>0))return res.end("Test expired. Verify bank credit before retrying.");
   res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="${left}"><title>Minglos local YouPI</title>
   <body style="font:16px system-ui;color:#123d34;text-align:center;background:#edf4ec"><main style="max-width:400px;margin:5vh auto;background:white;padding:24px;border-radius:24px">
   <b>MINGLOS · YOUPI PG</b><h1>₹1.00 · Real transfer</h1><p>AKASH · ${vpa}</p>
   <img width="280" style="max-width:100%" alt="YouPI generated QR" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">
   <p>Owner test · Check the recipient on your phone before approving. Do not pay twice.</p>
   <p>Manual verification only. No booking or pass.</p><small>${orderId}</small></main>`);
 }).listen(8787,'127.0.0.1');
 console.log("Open http://127.0.0.1:8787/minglos");
 if(process.platform==='win32')spawn('explorer.exe',['http://127.0.0.1:8787/minglos'],{stdio:'ignore'}).unref();
 console.log('Keep this window open. Close it or use Ctrl+C to stop. Verify actual bank credit independently.');
}
run().catch(e=>{console.error(e.message);process.exit(1)});
