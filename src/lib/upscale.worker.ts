/**
 * Web Worker that runs the AI upscaler so the page stays responsive.
 * Main thread posts { type: 'run', ...CoreInput }; the worker answers with
 * 'backend', 'progress', then 'done' (transferring the RGBA buffer) or 'error'.
 * Cancelling = the main thread terminates the worker (frees all GPU memory at once).
 */
import { type Backend, runUpscale, type CoreInput } from './upscaleCore';

export type WorkerRequest = { type: 'run' } & CoreInput;
export type WorkerResponse =
  | { type: 'backend'; backend: Backend }
  | { type: 'progress'; fraction: number }
  | { type: 'done'; rgba: Uint8ClampedArray }
  | { type: 'error'; message: string };

const ctx = self as unknown as {
  postMessage(msg: WorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};

ctx.onmessage = async (e) => {
  if (e.data?.type !== 'run') return;
  try {
    const rgba = await runUpscale(e.data, {
      onProgress: (fraction) => ctx.postMessage({ type: 'progress', fraction }),
      onBackend: (backend) => ctx.postMessage({ type: 'backend', backend }),
      isAborted: () => false,
    });
    ctx.postMessage({ type: 'done', rgba }, [rgba.buffer]);
  } catch (err) {
    ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
