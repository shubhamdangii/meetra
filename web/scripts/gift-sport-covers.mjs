// Generate seven editorial vector-derived WebP alternatives for each of the eight existing sport illustrations.
// Original WebP artwork remains unchanged; this script is deterministic and runs before the static export.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
const art = {
  "basketball": "<g stroke=\"#f8f2d5\" stroke-width=\"9\" fill=\"none\"><path d=\"M220 150h760v470H220zM600 150v470\"/><circle cx=\"600\" cy=\"385\" r=\"100\"/><path d=\"M220 270h165v230H220M980 270H815v230h165\"/></g><circle cx=\"600\" cy=\"385\" r=\"185\" fill=\"#ee8d4b\" stroke=\"#263d1a\" stroke-width=\"16\"/><g stroke=\"#263d1a\" fill=\"none\" stroke-width=\"12\"><path d=\"M415 385h370M600 200v370M475 250q200 135 0 270M725 250q-200 135 0 270\"/></g>",
  "turf-football": "<g stroke=\"#e6efb5\" fill=\"none\" stroke-width=\"8\"><rect x=\"210\" y=\"150\" width=\"780\" height=\"470\"/><path d=\"M600 150v470M210 245h145v280H210M990 245H845v280h145\"/><circle cx=\"600\" cy=\"385\" r=\"100\"/></g><circle cx=\"600\" cy=\"385\" r=\"180\" fill=\"#f9f6df\" stroke=\"#263d1a\" stroke-width=\"14\"/><g fill=\"#263d1a\"><path d=\"M600 315l70 50-26 83h-88l-26-83zM600 205l55 36-22 60h-66l-22-60zM762 330l-63 25-17-60 45-39zM761 455l-63-12-42 53 20 42zM439 455l63-12 42 53-20 42zM438 330l63 25 17-60-45-39z\"/></g><g stroke=\"#263d1a\" stroke-width=\"6\"><path d=\"M600 315v-75M670 365l32-14M644 448l24 50M556 448l-24 50M530 365l-32-14\"/></g>",
  "table-tennis": "<path d=\"M255 330h690l90 225H165z\" fill=\"#527c7c\" stroke=\"#263d1a\" stroke-width=\"14\"/><path d=\"M600 332v220M220 438h760\" stroke=\"#fff7dc\" stroke-width=\"8\"/><path d=\"M600 331v-130\" stroke=\"#263d1a\" stroke-width=\"8\"/><g transform=\"rotate(-27 490 340)\"><rect x=\"460\" y=\"340\" width=\"62\" height=\"190\" rx=\"20\" fill=\"#f4d09d\" stroke=\"#263d1a\" stroke-width=\"10\"/><circle cx=\"490\" cy=\"270\" r=\"135\" fill=\"#ef7466\" stroke=\"#263d1a\" stroke-width=\"15\"/></g><circle cx=\"800\" cy=\"250\" r=\"38\" fill=\"#fff7dd\" stroke=\"#263d1a\" stroke-width=\"7\"/>",
  "tennis": "<g transform=\"rotate(-30 530 390)\" stroke=\"#263d1a\" fill=\"none\"><ellipse cx=\"530\" cy=\"250\" rx=\"158\" ry=\"190\" fill=\"#f3f7ad\" stroke-width=\"17\"/><path d=\"M400 160h260M380 220h300M380 280h300M410 340h240M440 100v300M500 65v370M560 65v370M620 100v300\" stroke-width=\"6\"/><path d=\"M530 440v195\" stroke-width=\"35\" stroke-linecap=\"round\"/></g><circle cx=\"850\" cy=\"400\" r=\"80\" fill=\"#efff36\" stroke=\"#263d1a\" stroke-width=\"10\"/><path d=\"M790 350q100 25 120 95M805 465q20-70 90-115\" stroke=\"#fff\" stroke-width=\"8\" fill=\"none\"/>",
  "padel": "<g stroke=\"#d8eee7\" stroke-width=\"9\" fill=\"none\"><path d=\"M240 160h720v460H240zM240 390h720M600 390v230M420 160v230M780 160v230\"/><path d=\"M240 160l60-65h600l60 65M300 95v65M900 95v65\"/></g><g transform=\"rotate(-27 600 390)\"><rect x=\"570\" y=\"395\" width=\"60\" height=\"230\" rx=\"22\" fill=\"#263d1a\"/><path d=\"M600 135c-180 0-200 160-150 240q65 80 150 80t150-80c50-80 30-240-150-240z\" fill=\"#f1b7af\" stroke=\"#263d1a\" stroke-width=\"16\"/><g fill=\"#263d1a\"><circle cx=\"537\" cy=\"205\" r=\"10\"/><circle cx=\"600\" cy=\"205\" r=\"10\"/><circle cx=\"663\" cy=\"205\" r=\"10\"/><circle cx=\"537\" cy=\"251\" r=\"10\"/><circle cx=\"600\" cy=\"251\" r=\"10\"/><circle cx=\"663\" cy=\"251\" r=\"10\"/><circle cx=\"537\" cy=\"297\" r=\"10\"/><circle cx=\"600\" cy=\"297\" r=\"10\"/><circle cx=\"663\" cy=\"297\" r=\"10\"/><circle cx=\"537\" cy=\"343\" r=\"10\"/><circle cx=\"600\" cy=\"343\" r=\"10\"/><circle cx=\"663\" cy=\"343\" r=\"10\"/></g></g><circle cx=\"860\" cy=\"470\" r=\"48\" fill=\"#f3fc54\" stroke=\"#263d1a\" stroke-width=\"8\"/>",
  "badminton": "<g transform=\"rotate(-30 510 370)\" fill=\"none\" stroke=\"#263d1a\"><ellipse cx=\"510\" cy=\"250\" rx=\"145\" ry=\"190\" fill=\"#d8f1c2\" stroke-width=\"14\"/><path d=\"M390 180h240M370 235h280M390 290h240M430 125v250M480 75v350M535 75v350M590 125v250\" stroke-width=\"5\"/><path d=\"M510 440V590\" stroke-width=\"13\"/><path d=\"M510 560V660\" stroke-width=\"40\" stroke-linecap=\"round\"/></g><g transform=\"rotate(27 835 410)\" stroke=\"#263d1a\" stroke-width=\"8\"><path d=\"M750 280L800 470h70l50-190z\" fill=\"#fff5d6\"/><path d=\"M792 280l30 190M877 280l-30 190M834 280v190\" fill=\"none\"/><path d=\"M800 470h70v23a35 35 0 0 1-70 0z\" fill=\"#f6b960\"/></g>",
  "turf-cricket": "<g transform=\"rotate(25 570 390)\"><rect x=\"548\" y=\"105\" width=\"44\" height=\"185\" rx=\"18\" fill=\"#263d1a\"/><rect x=\"500\" y=\"260\" width=\"140\" height=\"350\" rx=\"20\" fill=\"#f4d299\" stroke=\"#263d1a\" stroke-width=\"12\"/><path d=\"M530 290V570M610 290V570\" stroke=\"#bd8e53\" stroke-width=\"7\"/></g><g stroke=\"#f4f3d7\" stroke-width=\"17\" stroke-linecap=\"round\"><path d=\"M790 330V580M845 330V580M900 330V580M785 320h120\"/></g><circle cx=\"700\" cy=\"550\" r=\"45\" fill=\"#d74b45\" stroke=\"#263d1a\" stroke-width=\"8\"/><path d=\"M680 515Q715 550 710 590\" stroke=\"#fff4d5\" fill=\"none\" stroke-width=\"4\"/>",
  "pickleball": "<g transform=\"rotate(-25 600 390)\"><rect x=\"560\" y=\"400\" width=\"80\" height=\"230\" rx=\"30\" fill=\"#263d1a\"/><rect x=\"425\" y=\"130\" width=\"350\" height=\"335\" rx=\"100\" fill=\"#ecfa75\" stroke=\"#273c1b\" stroke-width=\"18\"/></g><circle cx=\"860\" cy=\"340\" r=\"75\" fill=\"#f4ff34\" stroke=\"#263d1a\" stroke-width=\"12\"/><g fill=\"#263d1a\"><circle cx=\"838\" cy=\"314\" r=\"10\"/><circle cx=\"877\" cy=\"331\" r=\"10\"/><circle cx=\"852\" cy=\"366\" r=\"10\"/><circle cx=\"890\" cy=\"368\" r=\"10\"/></g>"
};
const themes = [
  ["#e8e8ba","#355c40","#ddea93","#faff36"],
  ["#f4dcaf","#a7533d","#f9ecce","#df9e50"],
  ["#d5e8df","#3a7377","#ecf9f0","#b6d9ac"],
  ["#e7d9ef","#72608f","#f4e6fa","#e4ac71"],
  ["#f4bba7","#b95d57","#fde8cb","#263d1a"],
  ["#d6e4f4","#45658b","#edf2fc","#f4d47d"],
  ["#dbe8c4","#738851","#f4f2cb","#f4ff36"],
];
const court = (key,stroke) => {
 const prefix = '<g fill="none" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round" opacity=".75">';
 let p;
 if(key==="turf-cricket")p='<ellipse cx="600" cy="400" rx="440" ry="285"/><rect x="530" y="235" width="140" height="330"/><path d="M515 280h170M515 520h170M530 400h140"/>';
 else if(key==="turf-football")p='<rect x="180" y="140" width="840" height="520"/><path d="M600 140v520M180 265h145v270H180M1020 265H875v270h145"/><circle cx="600" cy="400" r="100"/>';
 else if(key==="basketball")p='<rect x="180" y="140" width="840" height="520"/><path d="M600 140v520M180 285h155v230H180M1020 285H865v230h155M335 190a210 210 0 0 1 0 420M865 190a210 210 0 0 0 0 420"/><circle cx="600" cy="400" r="90"/>';
 else if(key==="table-tennis")p='<rect x="300" y="155" width="600" height="490" rx="15"/><path d="M300 400h600M600 155v490"/>';
 else p='<rect x="240" y="140" width="720" height="520"/><path d="M240 400h720M600 140v520M240 255h720M240 545h720M330 140v520M870 140v520"/>';
 return prefix+p+'</g>';
};
function illustration(key,i){
 const [bg,field,line,accent]=themes[i];
 const motif=art[key];
 const group=(t)=>'<g transform="'+t+'">'+motif+'</g>';
 const bgRect='<rect width="1200" height="800" fill="'+bg+'"/>';
 const frame='<rect x="55" y="55" width="1090" height="690" rx="65" fill="'+field+'"/>';
 const accentCircle=(x,y,r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+accent+'"/>';
 const courts=court(key,line);
 const dots=Array.from({length:12},(_,j)=>'<circle cx="'+(93+j*92)+'" cy="755" r="4" fill="'+line+'"/>').join("");
 const designs=[
   frame+courts+'<circle cx="600" cy="400" r="275" fill="'+bg+'" opacity=".95"/>'+group("translate(80 20) scale(.87)")+dots,
   '<path d="M0 0H1200V470L0 800Z" fill="'+field+'"/>'+accentCircle(235,210,155)+accentCircle(1000,660,170)+group("translate(105 15) scale(.83) rotate(9 600 400)"),
   frame+'<rect x="140" y="120" width="450" height="560" rx="225" fill="'+bg+'"/><rect x="625" y="120" width="435" height="560" rx="215" fill="'+accent+'" opacity=".8"/>'+group("translate(-105 195) scale(.62)")+group("translate(465 30) scale(.62)"),
   '<rect width="1200" height="800" fill="'+field+'"/>'+courts+group("translate(30 -100) scale(1.12) rotate(-7 600 400)")+accentCircle(1040,110,55),
   '<rect x="0" width="600" height="800" fill="'+field+'"/><g transform="translate(-35 115) scale(.55)">'+courts+'</g><circle cx="870" cy="400" r="282" fill="'+accent+'"/>'+group("translate(445 130) scale(.69)")+'<path d="M600 0V800" stroke="'+line+'" stroke-width="8"/>',
   frame+'<g transform="rotate(-12 600 400)">'+courts+'</g><path d="M95 650Q280 420 400 650T700 650T1105 650" fill="none" stroke="'+accent+'" stroke-width="25" opacity=".9"/>'+group("translate(28 80) scale(.94)"),
   '<rect width="1200" height="800" fill="'+field+'"/><circle cx="600" cy="400" r="350" fill="'+bg+'"/><circle cx="600" cy="400" r="320" stroke="'+accent+'" stroke-width="14" fill="none"/>'+group("translate(90 54) scale(.85)")+'<g fill="'+line+'">'+Array.from({length:8},(_,j)=>'<circle cx="'+(100+j*143)+'" cy="100" r="8"/>').join("")+'</g>'
 ];
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">'+bgRect+designs[i]+'</svg>';
}
const dir=path.resolve("public/images/gift-sports");
await fs.mkdir(dir,{recursive:true});
for(const key of Object.keys(art)){
 for(let i=0;i<themes.length;i++){
  const dest=path.join(dir,key+"-"+(i+2)+".webp");
  await sharp(Buffer.from(illustration(key,i))).webp({quality:85}).toFile(dest);
 }
}
console.log("Generated 56 additional sport cover illustrations");
