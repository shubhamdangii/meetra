import { test, expect } from "@playwright/test";
import QRCode from "qrcode";
import sharp from "sharp";
import jsQR from "jsqr";
import { stagingBollytechUpiUri } from "../../src/lib/staging-bollytech-upi";
test("staging ₹1 code decodes to the exact authorized UPI target, booking and amount",async()=>{
  const uri=stagingBollytechUpiUri({vpa:"qa-test@bank",paise:100},17);
  expect(uri).not.toBeNull();
  const png=await QRCode.toBuffer(uri!,{width:280,margin:4,errorCorrectionLevel:"M"});
  const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const decoded=jsQR(new Uint8ClampedArray(data),info.width,info.height);
  expect(decoded?.data).toBe(uri);
  const u=new URL(decoded!.data);
  expect(u.protocol).toBe("upi:");
  expect(u.searchParams.get("pa")).toBe("qa-test@bank");
  expect(u.searchParams.get("am")).toBe("1.00");
  expect(u.searchParams.get("cu")).toBe("INR");
  expect(u.searchParams.get("tr")).toBe("STAGEBOLLY17");
});
test("staging QR rejects absent, wrong amount and malformed targets",()=>{
  expect(stagingBollytechUpiUri(null,17)).toBeNull();
  expect(stagingBollytechUpiUri({vpa:"qa-test@bank",paise:200},17)).toBeNull();
  expect(stagingBollytechUpiUri({vpa:"bad@bank.",paise:100},17)).toBeNull();
  expect(stagingBollytechUpiUri({vpa:"qa-test@bank",paise:100},0)).toBeNull();
});
