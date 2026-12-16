/**
 * Sets up TF.js's WebAssembly engine (used when the browser can't use the graphics chip).
 * The .wasm files ship with the site as hashed assets (Vite `?url`), so no CDN is needed.
 * Without cross-origin isolation (GitHub Pages can't send those headers) TF.js picks the
 * single-threaded SIMD build, which is still many times faster than the plain JS engine.
 */
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import plain from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url';
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url';
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url';

setWasmPaths({
  'tfjs-backend-wasm.wasm': plain,
  'tfjs-backend-wasm-simd.wasm': simd,
  'tfjs-backend-wasm-threaded-simd.wasm': threaded,
});
