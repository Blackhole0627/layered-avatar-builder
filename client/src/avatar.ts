import type { AvatarState, Category, LayerRef, Manifest, Option, Variant } from './types';

export function defaultState(manifest: Manifest): AvatarState {
  const state: AvatarState = {};
  for (const cat of manifest.categories) {
    state[cat.id] = {
      option: cat.kind === 'layer' && cat.required ? (cat.defaultOption ?? cat.options[0]?.id ?? null) : null,
      color: cat.defaultColor ?? cat.colors[0]?.id ?? null,
    };
  }
  return state;
}

/** Color used for a category: its own selection, or the selection of the category it takes color from (cuerpo -> piel). */
export function colorFor(cat: Category, state: AvatarState): string | null {
  return cat.colorFrom ? (state[cat.colorFrom]?.color ?? null) : (state[cat.id]?.color ?? null);
}

export function variantFor(option: Option, color: string | null): Variant {
  return option.variants.find((v) => v.color === color) ?? option.variants[0];
}

type Rule = Record<string, string>;

/** Per slot (main picture, sleeve...), the picture whose conditions all hold, the most specific one. */
export function pickLayers(layers: LayerRef[], applies: (rule: Rule) => boolean): LayerRef[] {
  const best = new Map<string, LayerRef>();
  const size = (l?: LayerRef) => (l?.when ? Object.keys(l.when).length : 0);
  for (const l of layers) {
    if (l.when && !applies(l.when)) continue;
    const key = l.slot ?? '';
    const cur = best.get(key);
    if (!cur || size(l) > size(cur)) best.set(key, l);
  }
  return [...best.values()];
}

const stateRule = (state: AvatarState) => (rule: Rule) => Object.entries(rule).every(([cat, option]) => state[cat]?.option === option);

export function isAvailable(option: Option, state: AvatarState): boolean {
  return !option.unavailable?.some(stateRule(state));
}

/** Moves away from pieces that do not exist for the chosen body (e.g. after changing to the robust body). Returns true if something changed. */
export function fixUnavailable(manifest: Manifest, state: AvatarState): boolean {
  let changed = false;
  for (const cat of manifest.categories) {
    const sel = state[cat.id];
    const option = cat.options.find((o) => o.id === sel?.option);
    if (!sel || !option || isAvailable(option, state)) continue;
    const next = cat.options.find((o) => o.id === cat.defaultOption && isAvailable(o, state)) ?? cat.options.find((o) => isAvailable(o, state));
    sel.option = cat.required ? (next?.id ?? null) : null;
    if (next && !next.variants.some((v) => v.color === sel.color)) sel.color = next.variants[0].color;
    changed = true;
  }
  return changed;
}

/** All layers to draw for the stages reached so far, sorted back to front. */
export function resolveLayers(manifest: Manifest, state: AvatarState, maxStage: number): LayerRef[] {
  const chosen = manifest.categories
    .filter((cat) => cat.kind === 'layer' && cat.stage <= maxStage)
    .map((cat) => ({ cat, option: cat.options.find((o) => o.id === state[cat.id]?.option) }));
  const hidden = new Set(chosen.flatMap(({ option }) => option?.hides ?? []));
  // a condition only counts once the stage of the other category is shown (no tiptoe body before shoes are drawn)
  const shown = new Set(chosen.map(({ cat }) => cat.id));
  const applies = (rule: Rule) => Object.entries(rule).every(([cat, option]) => shown.has(cat) && state[cat]?.option === option);
  return chosen
    .flatMap(({ cat, option }) =>
      option && !hidden.has(cat.id) ? pickLayers(variantFor(option, colorFor(cat, state)).layers, applies) : [],
    )
    .sort((a, b) => a.z - b.z);
}
