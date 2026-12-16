export type SourceId = 'itunes' | 'musicbrainz' | 'coverart' | 'spotify';

export const SOURCE_LABELS: Record<SourceId, string> = {
  itunes: 'iTunes Search',
  musicbrainz: 'MusicBrainz',
  coverart: 'Cover Art Archive',
  spotify: 'Spotify codes',
};

export interface SourceStatus {
  state: 'unknown' | 'ok' | 'error';
  message?: string;
  ms?: number;
  at?: number;
}

type Listener = (s: Record<SourceId, SourceStatus>) => void;

const status: Record<SourceId, SourceStatus> = {
  itunes: { state: 'unknown' },
  musicbrainz: { state: 'unknown' },
  coverart: { state: 'unknown' },
  spotify: { state: 'unknown' },
};
const listeners = new Set<Listener>();

export function getSourceStatus(): Record<SourceId, SourceStatus> {
  return { ...status };
}

export function onSourceStatus(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function reportSource(source: SourceId, s: SourceStatus): void {
  status[source] = { ...s, at: Date.now() };
  listeners.forEach((l) => l(getSourceStatus()));
}

export class SourceError extends Error {
  constructor(
    message: string,
    readonly source: SourceId,
    readonly httpStatus?: number,
  ) {
    super(message);
  }
}

interface Opts {
  timeoutMs?: number;
  source: SourceId;
  signal?: AbortSignal;
}

/** fetch with a timeout and a readable error message; updates the Source status panel. */
export async function fetchWithTimeout(url: string, opts: Opts): Promise<Response> {
  if (opts.signal?.aborted) throw new SourceError('Cancelled', opts.source);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('timeout'), opts.timeoutMs ?? 12000);
  const onAbort = () => ctrl.abort('cancelled');
  opts.signal?.addEventListener('abort', onAbort);
  const t0 = performance.now();
  const label = SOURCE_LABELS[opts.source];
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) {
      const msg =
        res.status === 503 || res.status === 429 || res.status === 403
          ? `${label} is busy or limiting requests right now (HTTP ${res.status}), try again in a minute`
          : res.status === 404
            ? `${label}: not found (HTTP 404)`
            : `${label} answered with an error (HTTP ${res.status})`;
      // 404 means the service works, the item just doesn't exist
      reportSource(opts.source, res.status === 404 ? { state: 'ok', ms } : { state: 'error', message: msg, ms });
      throw new SourceError(msg, opts.source, res.status);
    }
    reportSource(opts.source, { state: 'ok', ms });
    return res;
  } catch (e) {
    if (e instanceof SourceError) throw e;
    const reason = ctrl.signal.aborted ? String(ctrl.signal.reason) : '';
    const msg =
      reason === 'timeout'
        ? `${label} did not answer in time`
        : reason === 'cancelled'
          ? 'Cancelled'
          : `${label} could not be reached (offline, blocked or CORS)`;
    if (reason !== 'cancelled') reportSource(opts.source, { state: 'error', message: msg });
    throw new SourceError(msg, opts.source);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export async function fetchJson<T>(url: string, opts: Opts): Promise<T> {
  const res = await fetchWithTimeout(url, opts);
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError(`${SOURCE_LABELS[opts.source]} sent an unreadable answer`, opts.source);
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
