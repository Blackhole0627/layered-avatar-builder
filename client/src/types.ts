export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayerRef {
  src: string;
  z: number;
}

export interface Variant {
  color: string | null;
  layers: LayerRef[];
  bbox: Box;
}

export interface Option {
  id: string;
  label: string;
  variants: Variant[];
}

export interface ColorDef {
  id: string;
  label: string;
  hex: string;
}

export interface Category {
  id: string;
  label: string;
  stage: number;
  kind: 'color' | 'layer';
  colorFrom?: string;
  /** Always drawn, never shown as a tab (e.g. the base body). */
  fixed?: boolean;
  defaultOption?: string;
  required: boolean;
  options: Option[];
  colors: ColorDef[];
}

export interface Manifest {
  version: 1;
  canvas: { width: number; height: number };
  stages: number[];
  categories: Category[];
}

export interface Selection {
  option: string | null;
  color: string | null;
}

export type AvatarState = Record<string, Selection>;
