// Render the picture as numbered JPEGs, so it can be encoded once and single shots can be redone:
//   node tools/frames.mjs <id> [from-to,from-to,...]
// With no ranges it renders every frame that is not on disk yet; ranges are always rendered again.
import { bundle } from "@remotion/bundler";
import { openBrowser, renderFrames, selectComposition } from "@remotion/renderer";
import path from "path";
import fs from "fs";

const [id, ranges] = process.argv.slice(2);
const out = path.resolve(process.env.OUT || `out/${id}/frames`);
fs.mkdirSync(out, { recursive: true });
const name = (f) => path.join(out, `${String(f).padStart(4, "0")}.jpg`);

const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
// GL=angle-egl renders on a GPU; swangle is the CPU renderer the picture was checked with
const chromiumOptions = { gl: process.env.GL || "swangle" };
const browser = await openBrowser("chrome", { chromiumOptions });
const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser, chromiumOptions });

let frames = [];
if (ranges) {
  // a list is rendered in the order given (used to check that no frame depends on the one before)
  for (const r of ranges.split(",")) {
    const [a, b = a] = r.split("-").map(Number);
    for (let f = a; f <= b; f++) frames.push(f);
  }
} else {
  // STEP=2 renders every second frame, for a rough draft at 15 fps
  for (let f = 0; f < composition.durationInFrames; f += Number(process.env.STEP || 1)) if (!fs.existsSync(name(f))) frames.push(f);
}
console.log(`${composition.durationInFrames} frames in ${id}, rendering ${frames.length}`);
const t0 = Date.now();
let done = 0;
await renderFrames({
  serveUrl, composition, puppeteerInstance: browser, chromiumOptions, frames, outputDir: null,
  imageFormat: "jpeg", jpegQuality: 95, muted: true, scale: Number(process.env.SCALE || 1), inputProps: composition.props,
  concurrency: Number(process.env.C || 2), timeoutInMilliseconds: 240000,
  onStart: () => {},
  onFrameUpdate: () => {},
  onFrameBuffer: (buffer, frame) => {
    fs.writeFileSync(name(frame), buffer);
    if (++done % 100 === 0 || done === frames.length) console.log(`${done}/${frames.length} after ${Math.round((Date.now() - t0) / 1000)} s`);
  },
  onBrowserLog: (l) => { if (l.type === "error") console.log("[browser]", l.text.slice(0, 300)); },
});
await browser.close({ silent: true });
console.log("done in", Math.round((Date.now() - t0) / 1000), "s");
