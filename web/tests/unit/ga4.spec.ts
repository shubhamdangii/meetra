import { test,expect } from "@playwright/test";
import { gaRoute,gaCity,gaSource,gaPrivacyAllowed,gaPageCity,gaPublicPath,configureGa,queueGaSignup } from "../../src/lib/ga4";
test("analytics only uses allowlisted coarse public routes",()=>{
  for(const path of ["/admin/","/host/","/login/","/auth/","/ticket/","/saved/","/profile/","/play/","/santa/","/chat/","/constructor/"])expect(gaRoute(path)).toBeNull();
  expect(gaRoute("/events/private-slug/")).toBe("event");
  expect(gaRoute("/games/word-scramble/")).toBe("game");
  expect(gaRoute("/meetups/jaipur/friends/")).toBe("explore");
});
test("city and source do not pass arbitrary user-controlled data",()=>{
  expect(gaCity("jaipur")).toBe("jaipur");
  expect(gaCity("gandhinagar")).toBe("ahmedabad");
  expect(gaCity("ahmedabad-gandhinagar")).toBe("ahmedabad");
  expect(gaCity("coming-soon")).toBe("unknown");
  expect(gaCity("person@example.com")).toBe("unknown");
  expect(gaSource("https://www.instagram.com/a-private-page","")).toBe("instagram");
  expect(gaSource("https://www.google.com/search?q=secret","")).toBe("google");
  expect(gaSource("","secret@example.com")).toBe("direct_unknown");
  expect(gaPrivacyAllowed({doNotTrack:"1"})).toBe(false);
  expect(gaPrivacyAllowed({doNotTrack:null,globalPrivacyControl:true})).toBe(false);
});

test("city SEO landing page attribution takes priority over the browse city",()=>{
  expect(gaPageCity("/meetups/delhi/strangers/", "ahmedabad")).toBe("delhi");
  expect(gaPageCity("/meetups/ahmedabad/", "mumbai")).toBe("ahmedabad");
  expect(gaPageCity("/meetups/not-live/", "mumbai")).toBe("mumbai");
  expect(gaPageCity("/games/", "bhilwara")).toBe("bhilwara");
});

test("GA landing URLs retain only allowlisted city and topic paths",()=>{
  expect(gaPublicPath("/meetups/delhi/strangers/")).toBe("/meetups/delhi/strangers/");
  expect(gaPublicPath("/meetups/mumbai")).toBe("/meetups/mumbai/");
  expect(gaPublicPath("/meetups/jaipur/weekend/")).toBe("/meetups/jaipur/weekend/");
  expect(gaPublicPath("/meetups/bengaluru/")).toBe("/explore/");
  expect(gaPublicPath("/meetups/delhi/private-user/")).toBe("/explore/");
  expect(gaPublicPath("/meetups/delhi/strangers/?token=secret")).toBe("/explore/");
  expect(gaPublicPath("/e/booking-reference-123/")).toBe("/event/");
  expect(gaPublicPath("/saved/")).toBeNull();
  expect(gaPublicPath("/admin/")).toBeNull();
  expect(gaPublicPath("/")).toBe("/");
});

test("all public meetup category landings retain their canonical path, but unknown paths do not",()=>{
  for(const category of ["food","games","sports","night","outing","music","workshop","trips","art","chai","fitness","film","dance","comedy","books","tech","networking","bhakti","volunteer","other"]){
    expect(gaPublicPath("/meetups/ahmedabad/"+category+"/")).toBe("/meetups/ahmedabad/"+category+"/");
  }
  expect(gaPublicPath("/meetups/ahmedabad/private-id/")).toBe("/explore/");
});

test("signup is counted once when the same new account opens a second tab",async()=>{
  const makeStorage=()=>{const values=new Map<string,string>();return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)},removeItem:(key:string)=>{values.delete(key)}}};
  const win={dataLayer:[] as unknown[]};
  const storage=makeStorage();
  storage.setItem("mg-ga4-consent-v1","allow");
  const globals:Record<string,unknown>={window:win,localStorage:storage,sessionStorage:makeStorage(),location:{hostname:"minglos.in",pathname:"/",search:""},navigator:{doNotTrack:null},document:{visibilityState:"visible",referrer:"",createElement:()=>({}),head:{appendChild:()=>{}}}};
  const before=new Map(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const previousEnv=process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED;
  try{
    process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED="true";
    for(const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    expect(configureGa("home","ahmedabad")).toBe(true);
    const createdAt=Date.now()-1000;
    const signup=queueGaSignup;
    await signup(createdAt);
    Object.defineProperty(globalThis,"sessionStorage",{configurable:true,writable:true,value:makeStorage()});
    await signup(createdAt);
    const signups=win.dataLayer.filter(item=>Array.from(item as IArguments)[0]==="event" && Array.from(item as IArguments)[1]==="sign_up");
    expect(signups).toHaveLength(1);
    await signup(createdAt-1);
    await signup(createdAt-31*60_000);
    await signup(Number.NaN);
    storage.setItem("mg-ga4-consent-v1","decline");
    await signup(createdAt-2);
    const events=win.dataLayer.filter(item=>Array.from(item as IArguments)[0]==="event" && Array.from(item as IArguments)[1]==="sign_up");
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain(String(createdAt));
    expect(JSON.parse(storage.getItem("mg-ga4-signup-seen-v2")!)).toEqual([createdAt,createdAt-1]);
  }finally{
    for(const [key,descriptor] of before) {if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key)}
    if(previousEnv===undefined)delete process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED;else process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED=previousEnv;
  }
});
