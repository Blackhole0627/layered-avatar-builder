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

/** All layers to draw for the stages reached so far, sorted back to front. */
export function resolveLayers(manifest: Manifest, state: AvatarState, maxStage: number): LayerRef[] {
  const chosen = manifest.categories
    .filter((cat) => cat.kind === 'layer' && cat.stage <= maxStage)
    .map((cat) => ({ cat, option: cat.options.find((o) => o.id === state[cat.id]?.option) }));
  const hidden = new Set(chosen.flatMap(({ option }) => option?.hides ?? []));
  // a swap only counts once the stage of the other category is shown (no tiptoe body before shoes are drawn)
  const shown = new Set(chosen.map(({ cat }) => cat.id));
  const applies = (rule: Record<string, string>) =>
    Object.entries(rule).every(([cat, option]) => shown.has(cat) && state[cat]?.option === option);
  return chosen
    .flatMap(({ cat, option }) => (option && !hidden.has(cat.id) ? variantFor(option, colorFor(cat, state)).layers : []))
    .filter((l) => (!l.when || applies(l.when)) && !(l.unless && applies(l.unless)))
    .sort((a, b) => a.z - b.z);
}
