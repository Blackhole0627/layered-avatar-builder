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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(base + path, { cache: 'no-store', ...init });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json() as Promise<T>;
}

export const fetchTest = () => request<TestData>('api/test');
export const fetchSession = (id: string) => request<Session>(`api/session/${encodeURIComponent(id)}`);

export const avatarPngUrl = (id: string, download = false) =>
  new URL(`${base}avatar/${encodeURIComponent(id)}.png${download ? '?download=1' : ''}`, location.href).href;

interface Patch {
  avatar?: AvatarState;
  answers?: Record<number, string>;
  progress?: Progress;
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Collects changes and sends them in one request after a short pause.
 * flush() sends right away (used on step changes and when the page is hidden).
 */
export class Saver {
  private pending: Patch = {};
  private timer = 0;
  private inflight: Promise<Session | null> = Promise.resolve(null);
  onStatus: (s: SaveStatus) => void = () => {};
  onSaved: (s: Session) => void = () => {};

  constructor(private id: string) {
    const flushOnHide = () => {
      if (document.visibilityState === 'hidden') void this.flush(true);
    };
    document.addEventListener('visibilitychange', flushOnHide);
    window.addEventListener('pagehide', () => void this.flush(true));
  }

  queue(patch: Patch, delay = 700) {
    if (patch.avatar) this.pending.avatar = patch.avatar;
    if (patch.answers) this.pending.answers = { ...this.pending.answers, ...patch.answers };
    if (patch.progress) this.pending.progress = { ...this.pending.progress, ...patch.progress };
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), delay);
  }

  flush(keepalive = false): Promise<Session | null> {
    clearTimeout(this.timer);
    if (!Object.keys(this.pending).length) return this.inflight;
    const body = JSON.stringify(this.pending);
    this.pending = {};
    this.onStatus('saving');
    const run = async (attempt: number): Promise<Session | null> => {
      try {
        const s = await request<Session>(`api/session/${encodeURIComponent(this.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive,
        });
        this.onStatus('saved');
        this.onSaved(s);
        return s;
      } catch {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          return run(attempt + 1);
        }
        // keep the data so the next change retries it
        const failed = JSON.parse(body) as Patch;
        const newer = this.pending;
        this.pending = {};
        this.queue(failed, 5000);
        if (Object.keys(newer).length) this.queue(newer, 5000);
        this.onStatus('error');
        return null;
      }
    };
    this.inflight = this.inflight.then(() => run(0));
    return this.inflight;
  }
}
