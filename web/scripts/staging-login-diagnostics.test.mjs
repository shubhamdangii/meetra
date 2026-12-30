// Synthetic Chromium/browser scenarios. No external requests or actual credentials.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from '@playwright/test';
import {attachLoginDiagnostics, authErrorCode, formCategory} from './staging-login-diagnostics.mjs';
const origin='https://auth.synthetic.invalid',site='https://site.synthetic.invalid';
const store='sb-synthetic-auth-token';
const sentinel='NEVER-LOG-THIS-SYNTHETIC-TOKEN';
const cases=[
 {name:'401 invalid credentials',status:401,body:{error_code:'invalid_credentials',message:sentinel},msg:'Wrong email or password.',expected:{status:401,code:'invalid_credentials'},form:'invalid_credentials'},
 {name:'400 unknown server detail is suppressed',status:400,body:{code:sentinel,message:sentinel},msg:sentinel,expected:{status:400,code:'unclassified'},form:'unclassified'},
 {name:'200 session',status:200,body:{access_token:sentinel},msg:'',expected:{status:200},form:'none',session:'present'},
 {name:'no submitted auth request',noRequest:true,msg:'',form:'none'},
 {name:'network abort',abort:true,msg:'Network problem. Try again.',form:'network_error'}
];
test('safe classification refuses unrecognized or arbitrary data',()=>{
 assert.equal(authErrorCode({code:sentinel}),'unclassified');
 assert.equal(authErrorCode({error_code:'email_not_confirmed'}),'email_not_confirmed');
 assert.equal(formCategory(sentinel),'unclassified');
});
for(const c of cases)test(c.name,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.AUDIT_TEST_CHROMIUM?{executablePath:process.env.AUDIT_TEST_CHROMIUM}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.route('**/*', async route=>{
   const u=new URL(route.request().url());
   if(u.origin===site)return route.fulfill({contentType:'text/html',body:'<form class="email-box"><input id="em" value="synthetic@example.invalid"><input id="pw" value="synthetic-password"><button type="submit">Log in</button><p class="form-msg"></p></form>'});
   if(u.origin===origin){
    if(c.abort)return route.abort('failed');
    return route.fulfill({status:c.status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(c.body)});
   }
   return route.abort();
  });
  await page.goto(site+'/login/');
  const report=attachLoginDiagnostics(page,origin,store);
  await page.evaluate(async({origin,store,c})=>{
   if(!c.noRequest){
    try{
     const r=await fetch(origin+'/auth/v1/token?grant_type=password',{method:'POST'});
     if(r.ok)localStorage.setItem(store,JSON.stringify(await r.json()));
    }catch{}
   }
   document.querySelector('.form-msg').textContent=c.msg;
  },{origin,store,c});
  const value=await report('session_wait');
  assert.ok(!value.includes(sentinel));
  assert.ok(!value.includes('synthetic-password'));
  assert.ok(!value.includes('synthetic@example.invalid'));
  const r=JSON.parse(value);
  assert.equal(r.phase,'session_wait');
  assert.equal(r.tokenRequests,c.noRequest?0:1);
  assert.equal(r.formMessage,c.form);
  assert.equal(r.session,c.session||'absent');
  assert.deepEqual(r.tokenResponses,c.expected?[c.expected]:[]);
  assert.equal(r.tokenFailures.length,c.abort?1:0);
 }finally{await browser.close();}
});

test('mocked event observer redacts raw request data, token, and unknown error code',async()=>{
 const {EventEmitter}=await import('node:events');
 const p=new EventEmitter();
 p.evaluate=async()=>({session:'absent',message:sentinel,formPresent:true,emailFilled:true,passwordFilled:true,submitDisabled:false,page:'login'});
 const report=attachLoginDiagnostics(p,origin,store);
 const request={url:()=>origin+'/auth/v1/token?grant_type=password',method:()=> 'POST',postData:()=>{throw Error('must not read request body')}};
 const other={url:()=>site+'/auth/v1/token?grant_type=password',method:()=> 'POST'};
 p.emit('request',request);p.emit('request',other);
 p.emit('response',{request:()=>request,status:()=>400,json:async()=>({error_code:sentinel,message:sentinel})});
 p.emit('response',{request:()=>other,status:()=>400,json:async()=>{throw Error('must ignore another origin')}});
 p.emit('pageerror',new Error(sentinel));
 const value=await report('session_wait');
 assert.ok(!value.includes(sentinel));
 assert.deepEqual(JSON.parse(value),{phase:'session_wait',tokenRequests:1,tokenResponses:[{status:400,code:'unclassified'}],tokenFailures:[],pageErrors:1,session:'absent',formPresent:true,emailFilled:true,passwordFilled:true,submitDisabled:false,page:'login',formMessage:'unclassified'});
});
test('mocked successful response never reads a token body',async()=>{
 const {EventEmitter}=await import('node:events');
 const p=new EventEmitter();
 p.evaluate=async()=>({session:'present',message:''});
 const report=attachLoginDiagnostics(p,origin,store);
 const request={url:()=>origin+'/auth/v1/token?grant_type=password',method:()=> 'POST'};
 p.emit('request',request);
 p.emit('response',{status:()=>200,request:()=>request,json:()=>{throw Error('must not read success response')}});
 assert.deepEqual(JSON.parse(await report('authenticated')).tokenResponses,[{status:200}]);
});
