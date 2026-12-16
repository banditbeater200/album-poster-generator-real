import JSZip from 'jszip';

/**
 * Makes file names unique, keeping order. Later duplicates get " (2)", " (3)"… before the
 * extension. Comparison is case-insensitive, because Windows unzips "A.pdf" and "a.pdf" onto
 * the same file.
 */
export function uniqueNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    let out = name;
    if (taken.has(out.toLowerCase())) {
      const dot = name.lastIndexOf('.');
      const base = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : '';
      for (let n = 2; ; n++) {
        out = `${base} (${n})${ext}`;
        if (!taken.has(out.toLowerCase())) break;
      }
    }
    taken.add(out.toLowerCase());
    return out;
  });
}

export interface ZipJob {
  name: string;
  make: () => Promise<Uint8Array | Blob>;
}

/**
 * Builds a ZIP from jobs run strictly one after another, so only one file is being
 * rendered at a time (phones run out of memory otherwise). Files are STOREd: PDFs and
 * images are already compressed.
 */
export async function zipSequential(
  jobs: ZipJob[],
  onProgress?: (done: number, total: number, name: string) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const names = uniqueNames(jobs.map((j) => j.name));
  for (let i = 0; i < jobs.length; i++) {
    if (signal?.aborted) throw new Error('Cancelled');
    const name = names[i];
    let data: Uint8Array | Blob;
    try {
      data = await jobs[i].make();
    } catch (e) {
      throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
    zip.file(name, bytes, { binary: true, compression: 'STORE' });
    onProgress?.(i + 1, jobs.length, name);
  }
  if (signal?.aborted) throw new Error('Cancelled');
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}
