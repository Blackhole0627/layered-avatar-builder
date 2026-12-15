/**
 * Temporary recorder for the demo link only: tells the server what the page was doing when it stops responding.
 * It runs in a worker, so it still reports when the page itself is frozen. Remove when the problem is solved.
 */
const worker = `
let buf = [], last = Date.now(), visible = true, frozen = false, busy = false, url = '', id = '';
const t = () => new Date().toISOString().slice(11, 23);
onmessage = (e) => {
  const m = e.data;
  if (m.url) { url = m.url; id = m.id; }
  if (frozen) { buf.push(t() + ' PAGE BACK after ' + (Date.now() - last) + 'ms'); frozen = false; }
  last = Date.now();
  visible = m.visible;
  buf.push(...(m.log || []));
};
setInterval(async () => {
  if (visible && !frozen && Date.now() - last > 4000) { frozen = true; buf.push(t() + ' PAGE FROZEN, last sign ' + (Date.now() - last) + 'ms ago'); }
  if (busy || !buf.length || !url) return;
  busy = true;
  const out = buf.splice(0, 60);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 6000);
  try { await fetch(url, { method: 'POST', body: JSON.stringify({ id, log: out }), signal: stop.signal }); }
  catch (err) { buf = [...out, t() + ' report failed: ' + err.name, ...buf].slice(-300); }
  clearTimeout(timer);
  busy = false;
}, 1500);
`;

let log: string[] = [];
let on = false;

export function trace(text: string) {
  if (on) log.push(`${new Date().toISOString().slice(11, 23)} ${text}`);
}

export function startDiag(id: string, base: string) {
  if (!id.startsWith('demo-')) return;
  try {
    const w = new Worker(URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })));
    on = true;
    const send = (extra = {}) => {
      w.postMessage({ visible: document.visibilityState === 'visible', log, ...extra });
      log = [];
    };
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string; saveData?: boolean } };
    trace(`start ${innerWidth}x${innerHeight}@${devicePixelRatio} mem=${nav.deviceMemory} net=${nav.connection?.effectiveType} saver=${nav.connection?.saveData} ${nav.userAgent}`);
    send({ url: new URL(`${base}api/diag`, location.href).href, id });
    setInterval(send, 1000);

    const what = (e: Event) => {
      const n = e.target instanceof Element ? (e.target.closest('button, a') ?? e.target) : null;
      return n ? `${n.className || n.tagName}${n instanceof HTMLButtonElement && n.disabled ? ' (disabled)' : ''}`.slice(0, 40) : '?';
    };
    for (const type of ['pointerdown', 'pointercancel', 'click'] as const) {
      addEventListener(type, (e) => trace(`${type} ${what(e)} ${Math.round(e.clientX)},${Math.round(e.clientY)}`), { capture: true, passive: true });
    }
    for (const type of ['online', 'offline', 'pagehide', 'pageshow', 'resize', 'blur', 'focus']) addEventListener(type, () => trace(type));
    for (const type of ['visibilitychange', 'freeze', 'resume']) {
      document.addEventListener(type, () => {
        trace(`${type} ${document.visibilityState}`);
        send();
      });
    }
    addEventListener('error', (e) => trace(`error ${e.message} ${e.filename}:${e.lineno}`));
    addEventListener('unhandledrejection', (e) => trace(`rejection ${String(e.reason)}`));
  } catch {
    on = false;
  }
}
