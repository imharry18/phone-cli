const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "phone.js"), "utf8");
const definitions = source.slice(0, source.lastIndexOf("main().catch"));

function loadWrapper(spawn = spawnSync) {
  const context = {
    require: (name) => name === "node:child_process" ? { spawnSync: spawn } : require(name),
    process,
    __dirname,
  };
  vm.createContext(context);
  vm.runInContext(definitions, context);
  return context;
}

test("ZIP extraction failures are reported", () => {
  const wrapper = loadWrapper(() => ({ status: 1, stderr: "Invalid ZIP" }));
  assert.throws(() => wrapper.extractArchive("bad.zip", "output", "zip"), /Invalid ZIP/);
});

test("Windows ZIP extraction works with spaces and apostrophes", {
  skip: process.platform !== "win32",
}, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "phone extraction's "));
  try {
    const input = path.join(root, "input");
    const output = path.join(root, "output");
    fs.mkdirSync(input);
    fs.mkdirSync(output);
    fs.writeFileSync(path.join(input, "phone.exe"), "binary fixture");
    fs.mkdirSync(path.join(input, "android-engine"));
    fs.writeFileSync(path.join(input, "android-engine", "classes.dex"), "dex fixture");
    const archive = path.join(root, "release.zip");
    const quote = (value) => "'" + value.replace(/'/g, "''") + "'";
    const command = "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
      "[System.IO.Compression.ZipFile]::CreateFromDirectory(" + quote(input) + ", " + quote(archive) + ")";
    const result = spawnSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const wrapper = loadWrapper();
    wrapper.extractArchive(archive, output, "zip");
    assert.equal(fs.readFileSync(path.join(output, "phone.exe"), "utf8"), "binary fixture");
    assert.equal(fs.readFileSync(path.join(output, "android-engine", "classes.dex"), "utf8"), "dex fixture");
    assert.throws(() => wrapper.extractArchive(archive, output, "zip"), /zip extraction failed/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
