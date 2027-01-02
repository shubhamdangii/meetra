// Tests the actual config in separate processes so environment flags cannot leak.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const source=pathToFileURL(path.resolve(__dirname,"../../src/lib/config.ts")).href;
function run(overrides){
  const env={...process.env};
  for(const key of ["NEXT_PUBLIC_APP_ENV","NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN","NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN","NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_ANON_KEY","NEXT_PUBLIC_SITE_URL"])delete env[key];
  const proc=spawnSync(process.execPath,["--input-type=module","-e",`import {CONFIG} from ${JSON.stringify(source)}; console.log(JSON.stringify([CONFIG.loginWithWhatsApp,CONFIG.mobileVerification,CONFIG.loginWithGoogle]));`],{env:{...env,...overrides},encoding:"utf8"});
  assert.equal(proc.status,0,proc.stderr);
  return JSON.parse(proc.stdout.trim());
}
test("production OTP flag defaults OFF; explicit enable targets only production",()=>{
  assert.deepEqual(run({}),[false,false,true]);
  assert.deepEqual(run({NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN:"true"}),[false,false,true]);
  assert.deepEqual(run({NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN:"TRUE"}),[false,false,true]);
  assert.deepEqual(run({NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN:"true",NEXT_PUBLIC_SUPABASE_URL:"https://xzpujadspyhrtassekkd.supabase.co"}),[false,false,true]);
  assert.deepEqual(run({NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN:"true"}),[true,true,true]);
});
test("staging only uses the staging flag and never production flag",()=>{
  const stage={NEXT_PUBLIC_APP_ENV:"staging",NEXT_PUBLIC_SUPABASE_URL:"https://xzpujadspyhrtassekkd.supabase.co",NEXT_PUBLIC_SUPABASE_ANON_KEY:"sb_publishable_synthetic",NEXT_PUBLIC_SITE_URL:"https://stage.example.invalid"};
  assert.deepEqual(run({...stage,NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN:"true"}),[false,false,false]);
  assert.deepEqual(run({...stage,NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN:"true"}),[true,true,false]);
});
