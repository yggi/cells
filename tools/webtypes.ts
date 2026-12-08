// Writes types/web/: the host shell's declarations (web/, decision 124), beside the language's (`npm run types`, from
// src/). They are emitted with the shell's own settings (tsconfig.web.json, browser types) and must name nothing of src/:
// a consumer typechecks against types/, never against the sources. `npm run types` writes both; a test fails when they
// are stale.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** Every declaration of types/web/, by path under types/ and its text. */
export function webTypes(config = 'tsconfig.web.json'): Map<string, string> {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    config,
    { noEmit: false, declaration: true, emitDeclarationOnly: true, rootDir: '.', outDir: 'out' },
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  )!;
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const out = new Map<string, string>();
  const root = resolve('out');
  program.emit(undefined, (file, text) => {
    const path = relative(root, resolve(file));
    if (!path.startsWith('web/')) return;
    if (/from ['"]\.\.\/src\//.test(text)) throw new Error(`${path} names src/: the shell's public types are its own`);
    out.set(path, text);
  });
  return out;
}

export function writeWebTypes(dir = 'types'): void {
  rmSync(join(dir, 'web'), { recursive: true, force: true });
  for (const [path, text] of webTypes()) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeWebTypes();
