// Run the real carousel frame-advance function with a deterministic simulated clock.
const fs=require("node:fs");
const assert=require("node:assert/strict");
const path=require("node:path");
const source=fs.readFileSync(path.resolve(__dirname,"../../src/components/vendor/reactbits/CircularCarousel.jsx"),"utf8");
const start=source.indexOf("const advance = (s, dt, now) => {");
const end=source.indexOf("    const render = (s, now) => {",start);
assert.ok(start>=0 && end>start);
const state={introDone:true,intro:null,drag:false,hover:false,holdUntil:0,target:null,angle:0,velocity:0,dir:1,stepAt:0,pointer:{inside:false,x:0,y:0},yaw:0,pitch:0};
const step=30;
const advance=new Function("state","nearest","readyRef","SPRING","SETTLE_SPEED","INTRO_LENGTH",source.slice(start,end)+"\nreturn advance;")(state,a=>Math.round(a/step)*step,{current:true},118,9,{});
const settings={autoplay:"off",pauseOnHover:true,snap:true,momentum:.3,parallax:0,speed:0,step,layout:{fan:false},reduced:false};
assert.equal(advance(settings,1/60,100),false,"idle carousel must stop requesting frames");
state.target=-30;state.holdUntil=2900;
assert.equal(advance(settings,1/60,101),true,"a navigation request must wake the carousel");
let busy=true,frames=0;
while (busy && frames<240){busy=advance(settings,1/60,117+frames*16.67);frames++}
assert.ok(frames<240,"carousel must settle");assert.equal(state.angle,-30);assert.equal(state.target,null);
assert.equal(advance(settings,1/60,5000),false);
state.angle=-15;state.velocity=0;
assert.equal(advance(settings,1/60,5100),true,"partially positioned carousel must snap");
console.log("PASS idle, navigation, settling and partial-position snap");
// The staging fan honors reduced motion: it snaps immediately and schedules no extra frame.
state.angle=0;state.velocity=0;state.target=-60;
const reduced={...settings,layout:{fan:true},reduced:true};
assert.equal(advance(reduced,1/60,5200),false,"reduced-motion fan must settle without animation");
assert.equal(state.angle,-60);assert.equal(state.target,null);

// Full-bleed BollyTech artwork has its own title. Preserve its proportions and avoid duplicate labels.
assert.doesNotMatch(source,/paddingBottom:cardH\*0\.165/,'poster must not be padded into a letterboxed frame');
assert.match(source,/frontCardTitles && !hasPosterTitle &&/,'embedded-title artwork must not get an overlapping title');
console.log('PASS BollyTech full-bleed framing and no duplicate title');
