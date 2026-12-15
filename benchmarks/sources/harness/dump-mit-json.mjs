// Dump all MIT fixture entries to JSON for generator mapping review.
import fs from 'node:fs';
import path from 'node:path';

const sets = [
  {
    set: 'esp',
    file: '/tmp/opencode/datasets/error-stack-parser/spec/fixtures/captured-errors.js',
    wrap: (src) => src + '\nmodule.exports = CapturedExceptions;\n',
  },
  {
    set: 'stp',
    file: '/tmp/opencode/datasets/stacktrace-parser/test/fixtures/captured-errors.js',
    wrap: (src) => src, // already module.exports = {...}
  },
];

const out = {};
for (const { set, file, wrap } of sets) {
  const src = fs.readFileSync(file, 'utf8');
  const tmp = path.join('/tmp/opencode', `mit-wrap-${set}.cjs`);
  fs.writeFileSync(tmp, wrap(src));
  const mod = (await import(tmp)).default ?? (await import(tmp));
  const entries = mod.CapturedExceptions ?? mod;
  for (const [key, val] of Object.entries(entries)) {
    const text = val.stack || val.message || val.name || '';
    out[`${set}/${key}`] = {
      name: val.name ?? null,
      message: val.message ?? null,
      fileName: val.fileName ?? null,
      text,
    };
  }
}
fs.writeFileSync('/tmp/opencode/mit-dump.json', JSON.stringify(out, null, 2));
console.log(`dumped ${Object.keys(out).length} entries`);
// Print the first line (header) of each entry for mapping review.
for (const [k, v] of Object.entries(out)) {
  const first = (v.text || '').split('\n')[0];
  console.log(`${k} :: name=${v.name ?? '-'} :: ${first.slice(0, 90)}`);
}
