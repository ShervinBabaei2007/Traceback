// Corrected MIT fixture classifier: dump every entry with accurate format flags.
import { readFileSync } from "node:fs";
import vm from "node:vm";

function loadSet(path, style) {
  const src = readFileSync(path, "utf8");
  if (style === "var") {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    return ctx.CapturedExceptions;
  }
  const module = { exports: {} };
  const ctx = { module, exports: module.exports };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return module.exports;
}

function logText(entry) {
  if (entry.stack) return entry.stack;
  if (entry.message) return entry.message;
  if (entry.name) return `${entry.name}${entry.message ? ": " + entry.message : ""}`;
  if (entry.description) return entry.description;
  return JSON.stringify(entry);
}

// V8 frame styles produced by node/V8 and captured in the wild:
//   at fn (file:line:col)        <- paren style
//   at file:line:col             <- functionless style
const PAREN_FRAME = /^\s*at\s+\S.*\(\S+:\d+:\d+\)\s*$/m;
const FUNCLESS_FRAME = /^\s*at\s+\S+:\d+:\d+\s*$/m;
const TYPED_HEADER = /^[A-Z][A-Za-z0-9_]*(?:Error|Exception)(?::.*)?$/m;
const BARE_HEADER = /^Error(?::.*)?$/m;
const FILE_POS_LINE = /^\s*\S+?\.(?:js|mjs|cjs|jsx|ts|tsx|mts|cts):\d+(?::\d+)?\s*$/m;

const sets = {
  esp: ["/tmp/opencode/datasets/error-stack-parser/spec/fixtures/captured-errors.js", "var"],
  stp: ["/tmp/opencode/datasets/stacktrace-parser/test/fixtures/captured-errors.js", "module"],
};

let out = "";
for (const [name, [path, style]] of Object.entries(sets)) {
  const set = loadSet(path, style);
  out += `\n########## ${name}: ${Object.keys(set).length} entries ##########\n`;
  for (const [key, entry] of Object.entries(set)) {
    const text = logText(entry);
    const lines = text.split("\n");
    const flags = [];
    if (PAREN_FRAME.test(text)) flags.push("PAREN");
    if (FUNCLESS_FRAME.test(text)) flags.push("FUNCLESS");
    if (lines.some((l) => TYPED_HEADER.test(l) && !/^\s*at\s/.test(l))) flags.push("TYPED");
    if (lines.some((l) => BARE_HEADER.test(l))) flags.push("BARE");
    if (FILE_POS_LINE.test(text)) flags.push("FILEPOS");
    out += `\n===== ${name}/${key} [${flags.join(",")}] =====\n${text}\n`;
  }
}
console.log(out);