const fs = require("node:fs");
const path = require("node:path");

const source = path.resolve(process.argv[2] || path.join(__dirname, "../../dist"));
const target = path.resolve(
  process.argv[3] || path.join(__dirname, "../../cafe_cellxgene/assets/frontend"),
);
if (source === target || !fs.existsSync(path.join(source, "cafe-plugin.js"))) {
  throw new Error(
    "Build the frontend first; cafe-plugin.js must exist in a separate source directory.",
  );
}
const generated = (name) => name.endsWith(".js") || name.endsWith(".LICENSE.txt");
const files = fs
  .readdirSync(source, { withFileTypes: true })
  .filter((file) => file.isFile() && generated(file.name));
fs.mkdirSync(target, { recursive: true });
// This directory contains generated bundles; remove stale chunks, not unrelated files.
for (const file of fs.readdirSync(target, { withFileTypes: true })) {
  if (file.isFile() && generated(file.name)) fs.unlinkSync(path.join(target, file.name));
}
for (const file of files)
  fs.copyFileSync(path.join(source, file.name), path.join(target, file.name));
process.stdout.write(`Synced ${files.length} frontend release assets.\n`);
