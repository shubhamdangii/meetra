import { createHash } from "node:crypto";
import { writeFileSync,copyFileSync } from "node:fs";
if(process.env.NEXT_PUBLIC_APP_ENV==="staging"){
  // Fetch the upstream distributable at an immutable revision and verify its Git blob before serving.
  const url="https://raw.githubusercontent.com/youpi-pg/YouPI-PG/405327c27d78ae9d0dccdb1e2d2426cefc359477/packages/merchant-sdk/src/youpi-checkout.js";
  const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error("YouPI SDK unavailable "+res.status);
  const data=Buffer.from(await res.arrayBuffer());
  if(createHash("sha1").update("blob "+data.length+"\0").update(data).digest("hex")!=="b61edfa29f1858db38237a01606ea2d8bbc59305")throw Error("Unexpected SDK revision");
  writeFileSync("public/youpi-checkout.js",data);
  copyFileSync("scripts/youpi-frame.html","public/youpi-frame.html");
}