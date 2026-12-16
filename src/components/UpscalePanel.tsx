import { useEffect, useMemo, useRef, useState } from 'react';
import { effectiveDpi } from '../lib/dpi';
import {
  chooseScale,
  friendlyUpscaleError,
  isMobileDevice,
  isUpscaleUseful,
  modelSizeLabel,
  upscaleCover,
} from '../lib/upscale';
import '../upscale.css';

interface Props {
  cover: { bytes: Uint8Array; mime: string; width: number; height: number; squarePx: number } | null;
  /** Printed width of the cover on the poster, in mm */
  printedCoverMm: number;
  onUpscaled(result: { bytes: Uint8Array; mime: string }): void;
}

type Run =
  | { state: 'idle' }
  | { state: 'running'; scale: 2 | 4; fraction: number; slow: boolean; started: number }
  | { state: 'done'; text: string }
  | { state: 'error'; text: string };

function formatTime(s: number): string {
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

export function UpscalePanel({ cover, printedCoverMm, onUpscaled }: Props) {
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const [now, setNow] = useState(() => Date.now());
  const abortRef = useRef<AbortController | null>(null);
  /** Bytes we just handed to onUpscaled, so the cover swap doesn't wipe the "Done" message */
  const producedRef = useRef<Uint8Array | null>(null);
  const mobile = useMemo(() => isMobileDevice(), []);

  // cancel if the panel goes away mid-run
  useEffect(() => () => abortRef.current?.abort(), []);
  // new cover → forget the old result/error
  useEffect(() => {
    if (cover?.bytes && cover.bytes === producedRef.current) return;
    abortRef.current?.abort();
    setRun({ state: 'idle' });
  }, [cover?.bytes]);
  // tick for the elapsed/remaining time
  useEffect(() => {
    if (run.state !== 'running') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [run.state]);

  if (!cover) return null;

  const shortSide = Math.min(cover.width, cover.height);
  const square = cover.squarePx > 0 ? cover.squarePx : shortSide;
  const dpiNow = Math.round(effectiveDpi(square, printedCoverMm));
  const useful = isUpscaleUseful(shortSide, printedCoverMm);
  const plan4 = chooseScale(cover.width, cover.height, mobile, 4);
  const plan2 = chooseScale(cover.width, cover.height, mobile, 2);
  const dpiAfter = (p: NonNullable<typeof plan4>) => Math.round(dpiNow * (p.outWidth / cover.width));
  const running = run.state === 'running';

  async function start(scale: 2 | 4) {
    if (!cover) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setNow(Date.now());
    const shown = chooseScale(cover.width, cover.height, mobile, scale)?.scale ?? scale;
    setRun({ state: 'running', scale: shown, fraction: 0, slow: false, started: Date.now() });
    try {
      const r = await upscaleCover(cover.bytes, cover.mime, {
        scale,
        signal: ac.signal,
        isMobile: mobile,
        onProgress: (fraction) => setRun((s) => (s.state === 'running' ? { ...s, fraction } : s)),
        onBackend: (b) => setRun((s) => (s.state === 'running' ? { ...s, slow: b === 'cpu' } : s)),
      });
      if (ac.signal.aborted) return;
      producedRef.current = r.bytes;
      onUpscaled({ bytes: r.bytes, mime: r.mime });
      setRun({
        state: 'done',
        text: `Done: the cover is now ${r.width} × ${r.height} px (${(r.bytes.length / 1e6).toFixed(1)} MB).`,
      });
    } catch (e) {
      const text = friendlyUpscaleError(e);
      setRun(text ? { state: 'error', text } : { state: 'idle' });
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setRun({ state: 'idle' });
  }

  if (!useful || !plan4) {
    return (
      <div className="upscale">
        <p className="upscale-notneeded">
          {dpiNow >= 300 || !(printedCoverMm > 0)
            ? `Not needed — the cover is already sharp (${shortSide} px${printedCoverMm > 0 ? `, ${dpiNow} DPI` : ''}).`
            : `The cover is as big as the AI can make it here (${shortSide} px, ${dpiNow} DPI). For a sharper print, pick a smaller poster size${mobile ? ' or upscale on a computer' : ''}.`}
        </p>
        {run.state === 'done' && (
          <p className="upscale-msg ok" aria-live="polite">
            {run.text}
          </p>
        )}
      </div>
    );
  }

  const pct = run.state === 'running' ? Math.round(run.fraction * 100) : 0;
  const elapsed = run.state === 'running' ? (now - run.started) / 1000 : 0;
  const remaining = run.state === 'running' && run.fraction > 0.03 ? (elapsed / run.fraction) * (1 - run.fraction) : null;

  return (
    <div className="upscale">
      <div className="upscale-dpi">
        <span>
          Now <strong>{dpiNow} DPI</strong>
        </span>
        <span aria-hidden="true">→</span>
        <span>
          after AI <strong>{dpiAfter(plan4)} DPI</strong>
        </span>
        <span className="upscale-px">
          ({cover.width} → {plan4.outWidth} px)
        </span>
      </div>

      {!running && (
        <div className="upscale-actions">
          <button type="button" className="upscale-go" onClick={() => start(4)}>
            ✨ Upscale with AI ({plan4.scale}×)
          </button>
          {plan4.scale === 4 && plan2 && (
            <button type="button" className="upscale-alt" onClick={() => start(2)}>
              2× (faster, {plan2.outWidth} px)
            </button>
          )}
        </div>
      )}

      {run.state === 'running' && (
        <div className="upscale-running">
          <div
            className="upscale-bar"
            role="progressbar"
            aria-label="AI upscaling progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className="upscale-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="upscale-status" aria-live="polite">
            <span>
              {run.fraction === 0 ? 'Loading the AI model…' : `Upscaling ${run.scale}×… ${pct}%`}
            </span>
            <span className="upscale-time">
              {formatTime(elapsed)}
              {remaining !== null ? ` · about ${formatTime(remaining)} left` : ''}
            </span>
          </div>
          {run.slow && (
            <p className="upscale-msg warn" role="alert">
              This device can’t use its graphics chip (no WebGL), so this will be very slow — possibly
              much more than 10 minutes. A computer with an up-to-date browser is much faster.
            </p>
          )}
          <button type="button" className="upscale-cancel" onClick={cancel}>
            Cancel
          </button>
        </div>
      )}

      <div aria-live="polite">
        {run.state === 'done' && <p className="upscale-msg ok">{run.text}</p>}
        {run.state === 'error' && <p className="upscale-msg bad">{run.text}</p>}
      </div>

      <p className="upscale-note">
        Runs on your device, free. About 1–3 minutes on a computer; slower on phones. The first time it
        downloads the AI model (~{modelSizeLabel(plan4.scale)}).
      </p>
      {mobile && (
        <p className="upscale-msg warn">
          On a phone this can take several minutes and may run out of memory. Keep the screen on and this tab
          open. The result is limited to {plan4.outWidth} px here; a computer can go bigger.
        </p>
      )}
    </div>
  );
}
