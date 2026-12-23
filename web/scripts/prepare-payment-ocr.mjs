// Bundle the OCR model and worker on our own origin. Receipts never go to an OCR provider.
import { cpSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const web = fileURLToPath(new URL("../", import.meta.url));
const out = join(web, "public/payment-ocr");
mkdirSync(out, { recursive: true });
for (const [source, dest] of [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js/dist/worker.min.js.LICENSE.txt", "worker.min.js.LICENSE.txt"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/LICENSE", "CORE-LICENSE"],
  ["tesseract.js/LICENSE.md", "TESSERACT-LICENSE.md"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
]) cpSync(join(web, "node_modules", source), join(out, dest));
