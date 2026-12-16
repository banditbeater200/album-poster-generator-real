/**
 * The AI upscaler's model files (ESRGAN "medium" from @upscalerjs/esrgan-medium, MIT).
 *
 * They are NOT committed: the Vite plugin in upscaleModelsPlugin.ts copies them from
 * node_modules into the build (dist/models/…) and serves them in dev, so the site never
 * needs a CDN at runtime. Only the scales listed here are shipped.
 *
 * No Node or browser APIs here — this list is shared by the plugin, the app and the tests.
 */

export type ModelScale = 2 | 4;

export interface ModelFile {
  /** File name inside the model's folder */
  name: string;
  /** Exact size in bytes (checked against node_modules by the tests) */
  bytes: number;
}

/** npm package the weights come from */
export const MODEL_PACKAGE = '@upscalerjs/esrgan-medium';

/** Folder (relative to the site root) the models are served from */
export const MODEL_DIR = 'models/esrgan-medium';

export const MODEL_FILES: Record<ModelScale, ModelFile[]> = {
  2: [
    { name: 'model.json', bytes: 30051 },
    { name: 'group1-shard1of1.bin', bytes: 2772940 },
  ],
  4: [
    { name: 'model.json', bytes: 30051 },
    { name: 'group1-shard1of1.bin', bytes: 2818444 },
  ],
};

export const MODEL_SCALES: ModelScale[] = [2, 4];

/** Every file the build must contain: source path inside the npm package → output path in dist/ */
export function modelCopyList(): { from: string; to: string; bytes: number }[] {
  return MODEL_SCALES.flatMap((scale) =>
    MODEL_FILES[scale].map((f) => ({
      from: `models/x${scale}/${f.name}`,
      to: `${MODEL_DIR}/x${scale}/${f.name}`,
      bytes: f.bytes,
    })),
  );
}

/** URL path of a model.json, given the site's base (import.meta.env.BASE_URL) */
export function modelJsonPath(base: string, scale: ModelScale): string {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${b}${MODEL_DIR}/x${scale}/model.json`;
}

/** Download size of one model in bytes */
export function modelDownloadBytes(scale: ModelScale): number {
  return MODEL_FILES[scale].reduce((sum, f) => sum + f.bytes, 0);
}
