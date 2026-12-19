const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const {chromium} = require('playwright');
const transpile = p => ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const remote = 'https://example.test/storage/v1/object/public/event-media/example.jpg';
const module1 = {exports:{}};
new Function('require','module','exports',transpile('src/lib/responsive-images.ts'))(p=>p.includes('public-image-variants')?{[remote]:[[160,'a.webp'],[320,'b.webp'],[480,'c.webp'],[960,'d.webp']]}:{},module1,module1.exports);
const {responsiveImage,carouselImage}=module1.exports;
assert.match(responsiveImage(remote).srcSet,/\/public-image-variants\/c.webp 480w/);
assert.equal(carouselImage(remote),'/public-image-variants/c.webp');
assert.deepEqual(responsiveImage(remote+'?token=private'),{});
assert.equal(carouselImage('https://example.test/private.jpg'),'https://example.test/private.jpg');
console.log('PASS responsive public derivatives and unknown/private URL fallback');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try {
  const page=await browser.newPage();
  const sharp=require('sharp');
  const raw=await sharp('public/images/recaps/gouransh-live-bhilwara/1.webp').resize(2400,1800,{fit:'cover'}).jpeg({quality:96}).toBuffer();
  const result=await page.evaluate(async({code,data})=>{
    const mod={exports:{}};
    new Function('module','exports',code)(mod,mod.exports);
    const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'test.jpg',{type:'image/jpeg'});
    const results=[];
    for(const kind of ['event','gallery','host','avatar']){
      const r=await mod.exports.compressImage(file,kind);
      const decoded=await createImageBitmap(r.blob);
      results.push({kind,before:file.size,after:r.blob.size,width:r.width,height:r.height,decodedWidth:decoded.width,decodedHeight:decoded.height,type:r.type,blobType:r.blob.type});
      decoded.close();
    }
    return results;
  },{code:transpile('src/lib/imageCompress.ts'),data:raw.toString('base64')});
  for(const [i,r] of result.entries()){
    assert.ok(r.after<r.before);
    assert.ok(Math.max(r.width,r.height)<=[1280,1200,640,448][i]);
    assert.ok(r.after<=[120,130,65,35][i]*1024);
    assert.equal(r.width,r.decodedWidth);assert.equal(r.height,r.decodedHeight);
    assert.equal(r.type,r.blobType);
    if(i===3)assert.equal(r.width,r.height);else assert.ok(Math.abs(r.width/r.height-4/3)<0.005);
    console.log('PASS browser compression',JSON.stringify(r));
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
