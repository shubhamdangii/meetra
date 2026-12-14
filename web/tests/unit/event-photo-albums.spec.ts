import { test, expect } from "@playwright/test";
import { normalizeDriveFolder, validPhotoRef, eventPhotoPath } from "../../src/lib/event-photo-albums";
test("normalizes Google Drive folders and preserves resource key",()=>{
 expect(normalizeDriveFolder(" https://drive.google.com/drive/u/2/folders/ABCdef123_-?usp=sharing&resourcekey=0-abc ")).toBe("https://drive.google.com/drive/folders/ABCdef123_-?resourcekey=0-abc");
 expect(normalizeDriveFolder("https://drive.google.com/drive/folders/ABCdef123_-/")).toBe("https://drive.google.com/drive/folders/ABCdef123_-");
});
test("rejects non-folder and spoofed Drive URLs",()=>{
 for(const url of ["http://drive.google.com/drive/folders/ABCdef123","https://drive.google.com.evil.invalid/drive/folders/ABCdef123","https://drive.google.com@evil.invalid/drive/folders/ABCdef123","javascript:alert(1)","https://drive.google.com/file/d/ABCdef123/view","https://drive.google.com/drive/folders/abc","https://drive.google.com/drive/folders/ABCdef123?x=https://evil.invalid"]) expect(normalizeDriveFolder(url)).toBeNull();
});
test("secure event link carries just a reference",()=>{
 expect(validPhotoRef("c123")).toBe(true);
 expect(validPhotoRef("c123&redirect=evil")).toBe(false);
 expect(eventPhotoPath("c123")).toBe("/event-photos/?id=c123");
});
