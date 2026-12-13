/**
 * Installs the runtime `vscode` stub where Node can resolve it for tests.
 *
 * `node --test out-test/test/` runs the compiled modules, which do
 * `require('vscode')`. Node resolves that by walking up from out-test/src/,
 * so copying the stub to out-test/node_modules/vscode makes it resolvable.
 * Runs automatically as part of `npm test` (see package.json).
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destination = path.join(extensionRoot, 'out-test', 'node_modules', 'vscode');
const source = path.join(extensionRoot, 'test', 'stubs', 'vscode');

await rm(destination, { recursive: true, force: true });
await mkdir(path.dirname(destination), { recursive: true });
await cp(source, destination, { recursive: true });
console.log(`Installed vscode stub at ${path.relative(extensionRoot, destination)}`);
