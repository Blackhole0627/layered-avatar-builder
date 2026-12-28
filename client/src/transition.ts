// Full screen enter / exit animation, played in a hidden iframe (public/recreo/transicion.html) over the app.
// Optional music. Nothing here may block the app: if the animation is missing, slow or the browser
// refuses to play sound, play() simply resolves and the app goes on.

export type TransitionMode = 'enter' | 'exit';

const DURATION: Record<TransitionMode, number> = { enter: 4600, exit: 4800 };
const SOUND_KEY = 'recreo-sound';

const readSound = () => {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
};

export function createTransition(base: string) {
  const url = new URL(`${base}recreo/transicion.html`, location.href);
  url.searchParams.set('parentOrigin', location.origin);

  const frame = document.createElement('iframe');
  frame.title = 'Transición';
  frame.src = url.href;
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.className = 'transition';

  // created on the first tap only: a media element that loads early holds the page's load event in some browsers
  const musicUrl = new URL(`${base}recreo/recreo-firma-musical.mp3`, location.href).href;
  let audio: HTMLAudioElement | null = null;
  const getMusic = () => {
    if (!audio) {
      audio = new Audio(musicUrl);
      audio.preload = 'auto';
      audio.volume = 0.28;
    }
    return audio;
  };

  let ready = false;
  let sound = readSound();
  let seq = 0;
  let pending: { id: string; mode: TransitionMode; done: () => void } | null = null;
  const readyWaiters: Array<() => void> = [];
  const onReady: Array<() => void> = [];

  const stopMusic = () => {
    if (!audio) return;
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      /* not loaded yet */
    }
  };

  window.addEventListener('message', (e) => {
    if (e.origin !== url.origin || e.source !== frame.contentWindow) return;
    const data = e.data as { type?: string; runId?: string } | null;
    if (data?.type === 'recreo:ready' && !ready) {
      ready = true;
      readyWaiters.splice(0).forEach((f) => f());
      onReady.forEach((f) => f());
    }
    if (data?.type === 'recreo:done' && pending && data.runId === pending.id) pending.done();
  });

  // Phones only let a page play sound after a tap: the first tap unlocks the audio element silently,
  // so the music can start later even when the animation begins after a save.
  const unlock = () => {
    if (!sound) return;
    document.removeEventListener('pointerdown', unlock, true);
    const music = getMusic();
    music.muted = true;
    music.play().then(
      () => {
        music.pause();
        music.currentTime = 0;
        music.muted = false;
      },
      () => {
        music.muted = false;
      },
    );
  };
  document.addEventListener('pointerdown', unlock, true);

  document.body.append(frame);

  return {
    get ready() {
      return ready;
    },
    get sound() {
      return sound;
    },
    setSound(on: boolean) {
      sound = on;
      try {
        localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
      } catch {
        /* storage blocked in some embedded browsers */
      }
      if (on) unlock();
      else stopMusic();
    },
    /** Runs once the animation has loaded (the sound button only makes sense then). */
    onReady(f: () => void) {
      if (ready) f();
      else onReady.push(f);
    },
    /** Resolves true when the animation is ready, false if it did not load within the time given. */
    whenReady(ms: number): Promise<boolean> {
      if (ready) return Promise.resolve(true);
      return new Promise((resolve) => {
        const t = setTimeout(() => resolve(false), ms);
        readyWaiters.push(() => {
          clearTimeout(t);
          resolve(true);
        });
      });
    },
    /** Plays one animation over the app; always resolves, never rejects. */
    play(mode: TransitionMode): Promise<void> {
      if (!ready || pending) return Promise.resolve();
      const id = `run-${++seq}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => pending?.done(), DURATION[mode] + 1200);
        pending = {
          id,
          mode,
          done: () => {
            clearTimeout(timer);
            pending = null;
            frame.classList.remove('is-playing');
            stopMusic();
            frame.contentWindow?.postMessage({ type: 'recreo:cancel', runId: id }, url.origin);
            resolve();
          },
        };
        frame.classList.add('is-playing');
        if (sound) {
          stopMusic();
          getMusic()
            .play()
            .catch(() => {});
        }
        frame.contentWindow?.postMessage({ type: 'recreo:play', mode, runId: id }, url.origin);
      });
    },
  };
}
