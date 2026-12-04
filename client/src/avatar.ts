import type { AvatarState, Category, LayerRef, Manifest, Option, Variant } from './types';

export function defaultState(manifest: Manifest): AvatarState {
  const state: AvatarState = {};
  for (const cat of manifest.categories) {
    state[cat.id] = {
      option: cat.kind === 'layer' && cat.required ? (cat.defaultOption ?? cat.options[0]?.id ?? null) : null,
      color: cat.colors[0]?.id ?? null,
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
  const layers: LayerRef[] = [];
  for (const cat of manifest.categories) {
    if (cat.kind !== 'layer' || cat.stage > maxStage) continue;
    const option = cat.options.find((o) => o.id === state[cat.id]?.option);
    if (!option) continue;
    layers.push(...variantFor(option, colorFor(cat, state)).layers);
  }
  return layers.sort((a, b) => a.z - b.z);
}
