/**
 * Vite plugin: ships the AI upscaler's model weights with the site.
 * - build: emits dist/models/esrgan-medium/x{2,4}/{model.json,group1-shard1of1.bin}
 * - dev:   serves the same URLs straight from node_modules
 * Used only by vite.config.ts (runs in Node, never in the browser bundle).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import { MODEL_PACKAGE, modelCopyList } from './upscaleModels';

/** Absolute folder of the model package in node_modules */
export function modelPackageDir(root = process.cwd()): string {
  const require = createRequire(join(root, 'package.json'));
  // the package's "exports" hides package.json, so resolve the main entry and walk up
  const entry = require.resolve(MODEL_PACKAGE);
  let dir = dirname(entry);
  while (!dir.endsWith(join('@upscalerjs', 'esrgan-medium'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`Cannot locate ${MODEL_PACKAGE} in node_modules`);
    dir = parent;
  }
  return dir;
}

/** The files the build will emit (absolute source → dist-relative output) */
export function resolveModelFiles(root = process.cwd()): { src: string; to: string; bytes: number }[] {
  const pkg = modelPackageDir(root);
  return modelCopyList().map((f) => ({ src: join(pkg, f.from), to: f.to, bytes: f.bytes }));
}

export function upscaleModelsPlugin(): Plugin {
  let base = '/';
  let root = process.cwd();
  return {
    name: 'upscale-models',
    configResolved(config) {
      base = config.base;
      root = config.root;
    },
    configureServer(server) {
      const files = new Map(resolveModelFiles(root).map((f) => [`${base}${f.to}`, f.src]));
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        const src = files.get(path);
        if (!src) return next();
        res.setHeader('Content-Type', path.endsWith('.json') ? 'application/json' : 'application/octet-stream');
        res.end(readFileSync(src));
      });
    },
    generateBundle() {
      for (const f of resolveModelFiles(root)) {
        this.emitFile({ type: 'asset', fileName: f.to, source: readFileSync(f.src) });
      }
    },
  };
}
