/** Local receipt screening only. OCR cannot establish that money reached a bank. */
import type { Worker } from "tesseract.js";

export async function screenPaymentProof(encoded: string, qr: string, paise: number): Promise<void> {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const directory = new URL((process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/payment-ocr/", location.origin).href;
  let worker: Worker | undefined;
  let timedOut = false;
  let timer: number | undefined;
  const recognize = async () => {
    worker = await createWorker("eng", OEM.LSTM_ONLY, {
      workerBlobURL: false, workerPath: directory + "worker.min.js",
      corePath: directory + "tesseract-core-lstm.wasm.js", langPath: directory,
      errorHandler: () => {},
    });
    if (timedOut) { await worker.terminate(); throw new Error("Screenshot scan timed out. Try again."); }
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data } = await worker.recognize("data:image/jpeg;base64," + encoded);
    return data.text;
  };
  let raw: string;
  try {
    raw = await Promise.race([recognize(), new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {timedOut = true; reject(new Error("Screenshot scan timed out. Try again."));}, 60000);
    })]);
  } catch {
    throw new Error("Couldn’t scan the screenshot. Try a clear screenshot in English, or contact support.");
  } finally {
    window.clearTimeout(timer);
    if(worker) void worker.terminate().catch(() => {});
  }
  const receipt = raw.toLowerCase().replace(/\s+/g, " ").trim();
  if (/\b(?:payment|transaction|transfer)\s+(?:is\s+)?(?:failed|pending|declined|unsuccessful|processing)\b|\bnot\s+(?:paid|successful)\b/.test(receipt) ||
    !/\b(?:success(?:ful|fully)?|completed|paid\s+to|payment\s+done|money\s+sent|sent\s+to|debited|paid\s+successfully)\b/.test(receipt)) {
    throw new Error("Please upload a successful UPI payment receipt, not a QR, pending payment or unrelated image.");
  }
  const amounts = receipt.matchAll(/(?:₹|rs\.?|inr|amount\s*[:=]?|paid\s*[:=]?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![\d.,])/gi);
  if (![...amounts].some(m => Math.round(Number(m[1].replace(/,/g, "")) * 100) === paise)) {
    throw new Error("The receipt amount does not match your selected pass. Upload the correct receipt.");
  }
  const hasRef = /\b(?:utr|rrn|(?:upi\s+)?(?:transaction|reference|ref)\s*(?:id|no\.?|number)?)[\s:#.-]*[a-z0-9][a-z0-9 -]{8,32}/i.test(receipt);
  if (!hasRef) throw new Error("Upload a complete receipt that includes the transaction reference.");
  // Read the recipient from the actual QR, never from guest-entered text.
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = qr;
  });
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to check payment recipient. Refresh and retry.");
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { default: jsQR } = await import("jsqr");
  const value = jsQR(pixels.data, pixels.width, pixels.height)?.data;
  if (!value?.startsWith("upi://pay?")) throw new Error("Unable to check payment recipient. Refresh and retry.");
  const params = new URLSearchParams(value.split("?")[1]);
  const normalize = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normalizedText = normalize(receipt);
  const payee = normalize(params.get("pn") ?? "");
  const upi = normalize(params.get("pa") ?? "");
  if (!(payee.length >= 5 && normalizedText.includes(payee)) &&
      !(upi.length >= 7 && normalizedText.includes(upi))) {
    throw new Error("The receipt must show the recipient name or UPI ID from the event’s payment QR.");
  }
}
