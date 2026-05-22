
import fs from "node:fs";
import path from "node:path";

const src = path.join("dist", "main.js");
const map = path.join("dist", "main.js.map");
const dst = "main.js";
const dstMap = "main.js.map";

if (!fs.existsSync(src)) {
  console.error("dist/main.js not found. Did the build succeed?");
  process.exit(1);
}
fs.copyFileSync(src, dst);
if (fs.existsSync(map)) fs.copyFileSync(map, dstMap);
console.log("Deployed main.js to plugin root.");
