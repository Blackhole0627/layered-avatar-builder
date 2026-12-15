import { trace } from './diag';
import type { AvatarState, Progress, Session, TestData } from './types';

declare global {
  interface Window {
    __CFG?: { idParam?: string };
  }
}

const base = import.meta.env.BASE_URL;
const DEMO_ID = 'demo';

/** The user ID comes from the URL. The parameter name is set on the server (default "id"). */
export function userIdFromUrl(): string | null {
  const name = window.__CFG?.idParam || 'id';
  const id = new URLSearchParams(location.search).get(name)?.trim() ?? '';
  if (id === DEMO_ID) {
    // every visit to the demo link is a new user; the URL keeps the new ID so a reload resumes it
    const fresh = `${DEMO_ID}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const url = new URL(location.href);
    url.searchParams.set(name, fresh);
    history.replaceState(null, '', url);
    return fresh;
  }
  return /^[A-Za-z0-9._@-]{1,100}$/.test(id) ? id : null;
}

const TIMEOUT = 7000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** On mobile networks a request can hang forever, so every request is cancelled after a few seconds. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), TIMEOUT);
  try {
    const res = await fetch(base + path, { cache: 'no-store', ...init, signal: abort.signal });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads needed to start the app, tried again when the connection fails. */
export async function load<T>(path: string, init?: RequestInit): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request<T>(path, init);
    } catch (err) {
      if (attempt >= 2) throw err;
      await wait(500 * (attempt + 1));
    }
  }
}

export const fetchTest = () => load<TestData>('api/test');
export const fetchSession = (id: string) => load<Session>(`api/session/${encodeURIComponent(id)}`);

export const avatarPngUrl = (id: string, download = false) =>
  new URL(`${base}avatar/${encodeURIComponent(id)}.png${download ? '?download=1' : ''}`, location.href).href;

interface Patch {
  avatar?: AvatarState;
  answers?: Record<number, string>;
  progress?: Progress;
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** Newer values win over older ones. */
const merge = (older: Patch, newer: Patch): Patch => ({
  ...older,
  ...newer,
  ...(older.answers || newer.answers ? { answers: { ...older.answers, ...newer.answers } } : {}),
  ...(older.progress || newer.progress ? { progress: { ...older.progress, ...newer.progress } } : {}),
});
const isEmpty = (p: Patch) => !Object.keys(p).length;

const ATTEMPTS = 3;

/**
 * Collects changes and sends them in one request after a short pause, one request at a time.
 * Whatever could not be saved stays in the queue, so the next request always carries it.
 */
export class Saver {
  private pending: Patch = {};
  private sending: Patch = {};
  private timer = 0;
  private running: Promise<boolean> | null = null;
  onStatus: (s: SaveStatus) => void = () => {};
  onSaved: (s: Session) => void = () => {};

  constructor(private id: string) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.sendOnHide();
    });
    window.addEventListener('pagehide', () => this.sendOnHide());
  }

  queue(patch: Patch, delay = 700) {
    this.pending = merge(this.pending, patch);
    this.schedule(delay);
  }

  /** Sends everything now. Resolves to true only when nothing is left unsaved. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    this.running ??= this.drain().finally(() => (this.running = null));
    return this.running;
  }

  private schedule(delay: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), delay);
  }

  private put(patch: Patch, keepalive = false) {
    return request<Session>(`api/session/${encodeURIComponent(this.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      keepalive,
    });
  }

  private async drain(): Promise<boolean> {
    let failures = 0;
    while (!isEmpty(this.pending)) {
      this.sending = this.pending;
      this.pending = {};
      if (!failures) this.onStatus('saving');
      try {
        trace('save start');
        const s = await this.put(this.sending);
        trace('save ok');
        this.sending = {};
        failures = 0;
        this.onSaved(s);
      } catch (err) {
        trace(`save failed ${String(err)}`);
        this.pending = merge(this.sending, this.pending);
        this.sending = {};
        this.onStatus('error');
        if (++failures >= ATTEMPTS) {
          this.schedule(5000);
          return false;
        }
        await wait(800 * failures);
      }
    }
    clearTimeout(this.timer);
    this.onStatus('saved');
    return true;
  }

  /** The page may be closing: send the unsaved changes once more without waiting (saving twice is harmless). */
  private sendOnHide() {
    const patch = merge(this.sending, this.pending);
    if (!isEmpty(patch)) void this.put(patch, true).catch(() => null);
  }
}
