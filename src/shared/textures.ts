export const TEXTURE_TYPES = [
  "none",
  "grain",
  "vectorGrain",
  "diagonalDots",
  "verticalDots",
  "topographic",
  "checkerboard",
  "isometric",
  "grid",
  "verticalLines",
  "horizontalLines",
  "diagonalStripes",
  "verticalStripes",
  "horizontalStripes",
  "diagonalLines",
  "aztec",
  "circuitBoard",
  "ticTacToe",
  "endlessClouds",
  "waves",
  "honeycomb"
] as const;

export type TextureType = (typeof TEXTURE_TYPES)[number];

export interface TextureSettings {
  type: TextureType;
  color: string;
  size: number;
  opacity: number;
}

export interface TextureRange {
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface TextureDefinition {
  type: TextureType;
  label: { en: string; zh: string };
  opacity: TextureRange;
  size: TextureRange;
  color?: string;
}

const range = (min: number, max: number, step: number, defaultValue: number): TextureRange => ({ min, max, step, defaultValue });

const DOTTED = {
  opacity: range(0.1, 1, 0.1, 0.3),
  size: range(10, 100, 1, 30),
  color: "#ffffff"
} as const;

const LINES = {
  opacity: range(0.1, 1, 0.05, 0.4),
  size: range(10, 100, 1, 30),
  color: "#ffffff"
} as const;

const DENSE = {
  opacity: range(0.1, 1, 0.05, 0.2),
  size: range(10, 100, 1, 30),
  color: "#ffffff"
} as const;

const NONE_RANGES = {
  opacity: range(0, 1, 0.01, 0.3),
  size: range(1, 1000, 1, 30)
} as const;

export const TEXTURE_DEFINITIONS: readonly TextureDefinition[] = [
  { type: "none", label: { en: "None", zh: "无" }, ...NONE_RANGES },
  {
    type: "grain",
    label: { en: "Grain", zh: "颗粒" },
    opacity: range(0.02, 0.3, 0.01, 0.1),
    size: range(140, 300, 5, 220)
  },
  {
    type: "vectorGrain",
    label: { en: "Vector grain", zh: "矢量颗粒" },
    opacity: range(0.1, 1, 0.05, 0.5),
    size: range(250, 1000, 10, 350),
    color: "#ffffff"
  },
  { type: "diagonalDots", label: { en: "Diagonal dots", zh: "斜向圆点" }, ...DOTTED },
  { type: "verticalDots", label: { en: "Vertical dots", zh: "纵向圆点" }, ...DOTTED },
  {
    type: "topographic",
    label: { en: "Topographic", zh: "等高线" },
    opacity: range(0.1, 1, 0.05, 0.4),
    size: range(400, 600, 10, 500),
    color: "#ffffff"
  },
  { type: "checkerboard", label: { en: "Checkerboard", zh: "棋盘格" }, ...DOTTED },
  { type: "isometric", label: { en: "Isometric", zh: "等轴测" }, ...DOTTED },
  { type: "grid", label: { en: "Grid", zh: "网格" }, ...LINES },
  { type: "verticalLines", label: { en: "Vertical lines", zh: "竖线" }, ...LINES },
  { type: "horizontalLines", label: { en: "Horizontal lines", zh: "横线" }, ...LINES },
  { type: "diagonalStripes", label: { en: "Diagonal stripes", zh: "斜条纹" }, ...LINES },
  { type: "verticalStripes", label: { en: "Vertical stripes", zh: "竖条纹" }, ...LINES },
  { type: "horizontalStripes", label: { en: "Horizontal stripes", zh: "横条纹" }, ...LINES },
  { type: "diagonalLines", label: { en: "Diagonal lines", zh: "斜线" }, ...LINES },
  { type: "aztec", label: { en: "Aztec", zh: "阿兹特克" }, ...DENSE },
  {
    type: "circuitBoard",
    label: { en: "Circuit board", zh: "电路板" },
    opacity: range(0.1, 1, 0.05, 0.2),
    size: range(150, 500, 1, 250),
    color: "#ffffff"
  },
  {
    type: "ticTacToe",
    label: { en: "Tic-tac-toe", zh: "井字格" },
    opacity: range(0.1, 1, 0.05, 0.2),
    size: range(50, 400, 1, 100),
    color: "#ffffff"
  },
  {
    type: "endlessClouds",
    label: { en: "Endless clouds", zh: "云纹" },
    opacity: range(0.1, 1, 0.05, 0.2),
    size: range(80, 400, 1, 150),
    color: "#ffffff"
  },
  {
    type: "waves",
    label: { en: "Waves", zh: "波浪" },
    opacity: range(0.1, 1, 0.05, 0.2),
    size: range(80, 400, 1, 150),
    color: "#ffffff"
  },
  {
    type: "honeycomb",
    label: { en: "Honeycomb", zh: "蜂巢" },
    opacity: range(0.1, 1, 0.05, 0.2),
    size: range(25, 300, 5, 75),
    color: "#ffffff"
  }
];

const DEFAULT_TEXTURE_DEFINITION = TEXTURE_DEFINITIONS[0];

export const DEFAULT_TEXTURE: TextureSettings = {
  type: "none",
  color: "#ffffff",
  size: DEFAULT_TEXTURE_DEFINITION.size.defaultValue,
  opacity: DEFAULT_TEXTURE_DEFINITION.opacity.defaultValue
};

export function getTextureDefinition(type: TextureType): TextureDefinition {
  return TEXTURE_DEFINITIONS.find((definition) => definition.type === type) ?? DEFAULT_TEXTURE_DEFINITION;
}

export function isTextureType(value: unknown): value is TextureType {
  return typeof value === "string" && (TEXTURE_TYPES as readonly string[]).includes(value);
}

/** Defaults for switching a texture on: every texture starts from its own range defaults. */
export function textureDefaults(type: TextureType): TextureSettings {
  const definition = getTextureDefinition(type);
  return {
    type,
    color: definition.color ?? "#ffffff",
    size: definition.size.defaultValue,
    opacity: definition.opacity.defaultValue
  };
}

function validColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function validInRange(value: unknown, spec: TextureRange): number {
  return typeof value === "number" && Number.isFinite(value) && value >= spec.min && value <= spec.max ? value : spec.defaultValue;
}

/** Unknown fields are dropped and invalid values fall back to the selected texture's defaults. */
export function normalizeTexture(input: unknown): TextureSettings {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const type = isTextureType(raw.type) ? raw.type : DEFAULT_TEXTURE.type;
  const definition = getTextureDefinition(type);
  const fallback = textureDefaults(type);
  return {
    type,
    color: validColor(raw.color, fallback.color),
    size: validInRange(raw.size, definition.size),
    opacity: validInRange(raw.opacity, definition.opacity)
  };
}

export type TextureCssVariables = {
  "--texture-color": string;
  "--texture-color-transparent": string;
  "--texture-opacity": string;
  "--texture-size": string;
};

/** Values consumed by src/ui/textures.css, mirroring Bonjourr's overlay variables. */
export function textureCssVariables(texture: TextureSettings): TextureCssVariables {
  const color = texture.color;
  return {
    "--texture-color": color,
    "--texture-color-transparent": `${color}77`,
    "--texture-opacity": String(texture.opacity),
    "--texture-size": `${texture.size}px`
  };
}
