export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayerRef {
  src: string;
  z: number;
  /** Part of the piece this picture is for (e.g. the sleeve); without it, the main picture. */
  slot?: string;
  /** Used only while these categories have these options (category id -> option id); per slot the most specific match wins. */
  when?: Record<string, string>;
}

export interface Variant {
  color: string | null;
  layers: LayerRef[];
  bbox: Box;
}

export interface Option {
  id: string;
  label: string;
  /** Categories this piece covers completely, e.g. a dress replaces the top. */
  hides?: string[];
  /** Not offered while any of these rules holds (no picture for that body yet). */
  unavailable?: Array<Record<string, string>>;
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
  title?: string;
  stage: number;
  kind: 'color' | 'layer';
  colorFrom?: string;
  /** Always drawn, never shown as a tab (e.g. the base body). */
  fixed?: boolean;
  defaultOption?: string;
  defaultColor?: string;
  /** Part of the artwork shown while this category is being edited (e.g. the face). Without it, the whole body. */
  zoom?: Box;
  /** Option cards are drawn over the current picture of these categories, cropped to the zoom box (faint pieces like wrinkles). */
  thumbBase?: string[];
  /** Part of the artwork shown in those cards (defaults to the zoom box). */
  thumbBox?: Box;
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

export interface TestOption {
  key: string;
  text: string;
  image?: string;
}

export interface Question {
  n: number;
  stage: number;
  text: string;
  image?: string;
  /** width / height of the answer images */
  imageRatio?: number;
  /** the pictures already show the answer, so the text is visually hidden */
  imageOnly?: boolean;
  options: TestOption[];
}

export interface TestData {
  questions: Question[];
}

export interface Personality {
  code: string;
  emoji: string;
  name: string;
  description: string;
  superpower: string;
  image?: string;
}

export interface StageProgress {
  step: 'avatar' | 'test' | 'done';
  /** index of the current question inside the stage */
  q: number;
}

export type Progress = Record<number, StageProgress>;

export interface Session {
  avatar: AvatarState;
  answers: Record<number, string>;
  progress: Progress;
  missing: number[];
  result: Personality | null;
}
