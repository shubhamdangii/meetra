// Exercise the exact generator without any production storage or credentials.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process'),sharp=require('sharp');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'minglos-media-'));
 const fixture=await sharp('public/images/recaps/gouransh-live-bhilwara/1.webp').resize(1400,1050,{fit:'cover'}).jpeg({quality:96}).toBuffer();
 let origin;const hits=[];
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,origin).pathname;hits.push(p);
  const url=origin+'/storage/v1/object/public/event-media/';
  const rows={
    '/rest/v1/event_type_images':[{url:url+'fixture.jpg'},{url:url+'signed.jpg?token=private'},{url:'https://example.invalid/storage/v1/object/public/event-media/foreign.jpg'}],
    '/rest/v1/cities':[], '/rest/v1/custom_plans':[],
    '/rest/v1/rpc/photo_diaries':[{plan_ref:'public',cover:url+'fixture.jpg'}],
    '/rest/v1/event_photos':[{plan_ref:'public',url:url+'fixture.jpg'},{plan_ref:'private',url:url+'private.jpg'}]
  };
  if(p in rows){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(rows[p]));}
  if(p===new URL(url+'fixture.jpg').pathname){res.setHeader('Content-Type','image/jpeg');return res.end(fixture);}
  res.writeHead(404).end();
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 try{
  await fs.mkdir(path.join(dir,'src/lib'),{recursive:true});await fs.writeFile(path.join(dir,'src/lib/config.ts'),'');
  await fs.mkdir(path.join(dir,'public/public-image-variants'),{recursive:true});await fs.writeFile(path.join(dir,'public/public-image-variants/stale.webp'),'stale');
  const script=path.resolve('scripts/public-image-variants.mjs');
  await new Promise((resolve,reject)=>{const p=spawn(process.execPath,[script],{cwd:dir,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:origin,NEXT_PUBLIC_SUPABASE_ANON_KEY:'fixture-only'},stdio:'inherit'});p.on('error',reject);p.on('exit',code=>code?reject(Error('Generator exit '+code)):resolve());});
  const manifest=JSON.parse(await fs.readFile(path.join(dir,'src/lib/public-image-variants.json'),'utf8'));
  assert.deepEqual(Object.keys(manifest),[origin+'/storage/v1/object/public/event-media/fixture.jpg']);
  let max=0;for(const [w,name] of Object.values(manifest)[0]){
   const f=path.join(dir,'public/public-image-variants',name),buf=await fs.readFile(f);assert.ok(buf.length<fixture.length);assert.equal((await sharp(buf).metadata()).width,w);max=Math.max(max,w);
   const a=await sharp(fixture).autoOrient().resize({width:w,withoutEnlargement:true}).flatten({background:'#fff'}).removeAlpha().raw().toBuffer();
   const b=await sharp(buf).flatten({background:'#fff'}).removeAlpha().raw().toBuffer();
   assert.equal(a.length,b.length);let error=0;for(let i=0;i<a.length;i++)error+=(a[i]-b[i])**2;
   assert.ok(!error||10*Math.log10(255**2*a.length/error)>=30,'Preview quality floor preserved');
  }
  assert.ok(max>=480);assert.ok(Object.values(manifest)[0].some(([w])=>w===560||w===640),"Intermediate high-DPI mobile preview available");assert.ok(!hits.some(p=>p.endsWith('private.jpg')||p.endsWith('signed.jpg')));
  await assert.rejects(fs.stat(path.join(dir,'public/public-image-variants/stale.webp')));
  console.log('PASS representative public image fixture, responsive outputs, private/signed exclusions and stale derivative cleanup');
 }finally{await new Promise(r=>server.close(r));await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
