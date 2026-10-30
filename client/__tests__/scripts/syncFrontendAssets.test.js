const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.resolve(__dirname, "../../scripts/syncFrontendAssets.js");
let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "cafe-assets-"));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

it("copies all frontend chunks and licenses, removing obsolete generated chunks only", () => {
  const source = path.join(root, "dist");
  const target = path.join(root, "frontend");
  fs.mkdirSync(source);
  fs.mkdirSync(target);
  for (const name of ["cafe-plugin.js", "123.cafe-plugin.js", "cafe-plugin.js.LICENSE.txt"])
    fs.writeFileSync(path.join(source, name), name);
  fs.writeFileSync(path.join(source, "debug.map"), "ignored");
  fs.writeFileSync(path.join(target, "obsolete.js"), "old");
  fs.writeFileSync(path.join(target, "keep.md"), "keep");
  const result = spawnSync(process.execPath, [script, source, target], { encoding: "utf8" });
  expect(result.status).toBe(0);
  expect(fs.readdirSync(target).sort()).toEqual([
    "123.cafe-plugin.js",
    "cafe-plugin.js",
    "cafe-plugin.js.LICENSE.txt",
    "keep.md",
  ]);
});

it("rejects a missing main bundle without removing existing release assets", () => {
  const source = path.join(root, "dist");
  const target = path.join(root, "frontend");
  fs.mkdirSync(source);
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, "cafe-plugin.js"), "old");
  const result = spawnSync(process.execPath, [script, source, target], { encoding: "utf8" });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("Build the frontend first");
  expect(fs.readFileSync(path.join(target, "cafe-plugin.js"), "utf8")).toBe("old");
});
