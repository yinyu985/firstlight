import type { DynamicEffect } from "../shared/dynamicEffects";
import {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent
} from "react";
import { ArrowRight, Notebook, Search, Settings, X } from "lucide-react";
import type {
  Background,
  BookmarkAlignment,
  BookmarkItem,
  ClockPosition,
  DynamicBackground as DynamicBackgroundSettings,
  DynamicEffectProfile,
  DynamicEffectProfiles,
  SyncedSettings,
  SyncNote
} from "../shared/model";
import {
  type ColorParameterDefinition,
  type DynamicEffectParameterDefinition,
  type DynamicEffectParameters,
  type RangeParameterDefinition,
  getDynamicEffectDefinition,
  DEFAULT_AURA,
  DYNAMIC_EFFECT_DEFINITIONS,
  GALAXY_DEFAULT_COLORS,
  LIGHT_PILLAR_DEFAULT_COLORS,
  NEURO_NOISE_DEFAULT_COLORS,
  SNOW_DEFAULT_COLORS,
  SILK_DEFAULT_COLORS,
  type SelectParameterDefinition,
  type ToggleParameterDefinition,
  normalizeDynamicParameters,
  normalizeDynamicSpeed
} from "../shared/dynamicEffects";
import { TEXTURE_DEFINITIONS, getTextureDefinition, textureCssVariables, textureDefaults } from "../shared/textures";
import type { AppState } from "../shared/protocol";
import { canOpenBookmark } from "../shared/url";
import { countBookmarkUrls as countUrls, createBookmarkIndex, getBookmarkTitle, searchBookmarkIndex } from "./bookmarks";
import { Picker } from "./Picker";
import { ErrorBoundary } from "./ErrorBoundary";
import { useModalIsolation } from "./useModalIsolation";
import { useSettingsViewport } from "./useSettingsViewport";
import { VirtualItems } from "./VirtualItems";
import { deriveFolderTheme, pageTint } from "./theme";
import { localThemeVariables, useLocalPanelTheme } from "./panelTheme";
import { FolderPopover } from "./BookmarkFolder";
import { focusableElements } from "./focus";
import { Clock } from "./Clock";
import type { NotesAppHandle } from "./notes/NotesApp";
import { UI_ERROR_EVENT } from "./uiErrors";
import { LoadingDiff } from "./LoadingDiff";
import { I18nContext, useI18n, useInterfaceLanguage } from "./i18n";

const DynamicBackground = lazy(() => import("./DynamicBackground").then((module) => ({ default: module.DynamicBackground })));
// Load homepage effects without waiting for the other renderers.
const Aura = lazy(() => import("./backgrounds/Aura"));
const SilkFlow = lazy(() => import("./backgrounds/SilkFlow"));
const NotesApp = lazy(() => import("./notes/NotesApp").then((module) => ({ default: module.NotesApp })));
const DiffView = lazy(() => import("./DiffView"));
const preloadDiffView = () => {
  void import("./DiffView").catch(() => undefined);
};

interface Props {
  state: AppState;
  busy?: boolean;
  localEditsBlocked?: boolean;
  error?: string;
  openSetupOnLaunch?: boolean;
  onOpenBookmark: (url: string) => void;
  onSaveSettings?: (settings: SyncedSettings) => void;
  onSaveToken?: (token: string, rememberToken: boolean) => void;
  onRefresh?: () => void;
  onUpload?: () => void;
  onImportBookmarks?: () => void;
  onCompareRemote?: () => void;
  onUseLocal?: (diffId: string) => void | Promise<void>;
  onUseRemote?: (diffId: string) => void | Promise<void>;
  onCloseDiff?: (diffId: string) => void;
  onOpenBookmarkManager?: () => void;
  onSaveNotes?: (notes: SyncNote[]) => void | Promise<void>;
  onDraftNotes?: (notes: SyncNote[]) => void;
}

type ColorControlDynamicBackground = Exclude<DynamicBackgroundSettings, { effect: "neuroNoise" }> & {
  effect: Exclude<DynamicEffect, "neuroNoise" | "flash">;
};

const GRID_COLUMN_WIDTH = 210;
const GRID_COLUMN_MIN_WIDTH = 170;
const GRID_COLUMN_GAP = 1;
const GRID_COLUMN_COMPACT_GAP = 1;

interface GridFit {
  columns: number;
  columnWidth: number;
  gap: number;
}

function fitGrid(columns: number, viewportWidth: number): GridFit {
  const available = viewportWidth * 0.8;
  const naturalWidth = columns * GRID_COLUMN_WIDTH + (columns - 1) * GRID_COLUMN_GAP;
  if (naturalWidth <= available) return { columns, columnWidth: GRID_COLUMN_WIDTH, gap: GRID_COLUMN_GAP };

  const elasticWidth = (available - (columns - 1) * GRID_COLUMN_COMPACT_GAP) / columns;
  if (elasticWidth >= GRID_COLUMN_MIN_WIDTH) {
    return { columns, columnWidth: Math.min(GRID_COLUMN_WIDTH, elasticWidth), gap: GRID_COLUMN_COMPACT_GAP };
  }

  const fittedColumns = Math.max(1, Math.floor((available + GRID_COLUMN_COMPACT_GAP) / (GRID_COLUMN_MIN_WIDTH + GRID_COLUMN_COMPACT_GAP)));
  const fittedWidth = (available - (fittedColumns - 1) * GRID_COLUMN_COMPACT_GAP) / fittedColumns;
  return {
    columns: Math.min(columns, fittedColumns),
    columnWidth: Math.min(GRID_COLUMN_WIDTH, fittedWidth),
    gap: GRID_COLUMN_COMPACT_GAP
  };
}

export function backgroundImageCss(background: Background): string {
  if (background.type === "solid") return "none";
  if (background.type === "dynamic" && background.effect === "aura") {
    const { thirdColor, fourthColor } = normalizeDynamicParameters("aura", background.parameters);
    return [
      `radial-gradient(ellipse at 20% 67%, ${background.from}bb, transparent 42%)`,
      `radial-gradient(ellipse at 78% 65%, ${fourthColor}bb, transparent 44%)`,
      `radial-gradient(ellipse at 30% 38%, ${background.to}aa, transparent 44%)`,
      `radial-gradient(ellipse at 72% 37%, ${thirdColor}99, transparent 42%)`
    ].join(", ");
  }
  if (
    background.type === "dynamic" &&
    (background.effect === "neuroNoise" ||
      background.effect === "lightPillar" ||
      background.effect === "snow" ||
      background.effect === "silk" ||
      background.effect === "flash")
  )
    return "none";
  return `linear-gradient(${background.angle}deg in oklab, ${background.from}, ${background.to})`;
}

export function backgroundColorCss(background: Background): string {
  if (background.type === "solid") return background.color;
  if (background.type === "dynamic" && background.effect === "neuroNoise") return "#070b12";
  if (background.type === "dynamic" && (background.effect === "lightPillar" || background.effect === "aura")) return "#000000";
  if (background.type === "dynamic" && background.effect === "snow") return SNOW_DEFAULT_COLORS.background;
  if (background.type === "dynamic" && background.effect === "silk") return background.from;
  if (background.type === "dynamic" && background.effect === "flash") return "#000000";
  return background.type === "dynamic" ? `color-mix(in oklab, ${background.from} 50%, ${background.to})` : background.from;
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  return (
    <span className="color-swatch">
      <span aria-hidden="true" style={{ backgroundColor: value }} />
      <input aria-label={label} className="color-input" type="color" value={value} onChange={(event) => onChange(event.target.value)} />
    </span>
  );
}

interface OptionPickerProps {
  value: number;
  options: number[];
  suffix: string;
  label: string;
  onChange: (value: number) => void;
}

function OptionPicker({ value, options, suffix, label, onChange }: OptionPickerProps) {
  return (
    <Picker
      value={value}
      options={options.map((option) => ({ value: option, label: String(option) }))}
      display={`${value} ${suffix}`}
      label={label}
      onChange={onChange}
    />
  );
}

function ClockPicker({ value, label, onChange }: { value: ClockPosition; label: string; onChange: (value: ClockPosition) => void }) {
  return <Picker value={value} options={usePositionOptions()} menuClass="clock-menu" label={label} onChange={onChange} />;
}

function usePositionOptions() {
  const { t } = useI18n();
  return [
    { value: "hidden", label: t("HIDE", "隐藏") },
    { value: "left", label: t("LEFT", "靠左") },
    { value: "center", label: t("CENTER", "居中") },
    { value: "right", label: t("RIGHT", "靠右") }
  ] as const;
}

function DynamicEffectPicker({ value, onChange }: { value: DynamicEffect; onChange: (value: DynamicEffect) => void }) {
  const { effect } = useI18n();
  return (
    <Picker
      value={value}
      options={DYNAMIC_EFFECT_DEFINITIONS.map((effect) => ({ value: effect.id, label: effect.label, disabled: !effect.implemented }))}
      label={effect("动态背景动效")}
      menuClass="effect-menu"
      onChange={onChange}
    />
  );
}

function dynamicColorHint(effect: DynamicEffect): string {
  switch (effect) {
    case "aura":
      return "设置前两团光晕的颜色";
    case "dotGrid":
      return "左侧是圆点常态颜色，右侧是鼠标靠近时的发光颜色";
    case "lightPillar":
      return "左侧是光柱顶部颜色，右侧是光柱底部颜色";
    case "galaxy":
      return "透明背景开启时，这两种颜色显示在星河下方";
    default:
      return "控制动画混合使用的两种主色";
  }
}

export function dynamicBackgroundHasColorControls(background: DynamicBackgroundSettings): background is ColorControlDynamicBackground {
  return background.effect !== "neuroNoise" && background.effect !== "flash";
}

const DYNAMIC_EFFECT_PARAMETER_LABELS = {
  range: "range",
  color: "color",
  toggle: "toggle",
  select: "select"
} as const;

function DynamicEffectRangeField({ value, spec, onChange }: { value: number; spec: RangeParameterDefinition; onChange: (value: number) => void }) {
  const numericValue = Number.isFinite(value) ? value : spec.defaultValue;
  const safeValue = spec.integer ? Math.round(numericValue) : numericValue;

  return (
    <div className="setting-line size-line">
      <label>
        <span className="parameter-copy">
          <span>{spec.label}</span>
          {spec.hint && <small>{spec.hint}</small>}
        </span>
        <b>{spec.integer ? Math.round(safeValue) : safeValue.toFixed(2)}</b>
      </label>
      <input
        type="range"
        aria-label={spec.label}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={safeValue}
        onChange={(event) => onChange(Number.parseFloat(event.target.value))}
      />
    </div>
  );
}

function DynamicEffectColorField({ value, spec, onChange }: { value: string; spec: ColorParameterDefinition; onChange: (value: string) => void }) {
  return (
    <div className="setting-line">
      <label className="parameter-copy">
        <span>{spec.label}</span>
        {spec.hint && <small>{spec.hint}</small>}
      </label>
      <ColorInput label={spec.label} value={value} onChange={onChange} />
    </div>
  );
}

function DynamicEffectToggleField({ value, spec, onChange }: { value: boolean; spec: ToggleParameterDefinition; onChange: (value: boolean) => void }) {
  const { effect } = useI18n();
  return (
    <div className="setting-line">
      <label className="parameter-copy">
        <span>{spec.label}</span>
        {spec.hint && <small>{spec.hint}</small>}
      </label>
      <div className="segmented visibility-toggle" role="group" aria-label={spec.label}>
        <button aria-pressed={value} className={value ? "selected" : ""} onClick={() => onChange(true)}>
          {effect("开")}
        </button>
        <button aria-pressed={!value} className={!value ? "selected" : ""} onClick={() => onChange(false)}>
          {effect("关")}
        </button>
      </div>
    </div>
  );
}

function DynamicEffectSelectField({ value, spec, onChange }: { value: string; spec: SelectParameterDefinition; onChange: (value: string) => void }) {
  const { effect } = useI18n();
  return (
    <div className="setting-line">
      <label className="parameter-copy">
        <span>{spec.label}</span>
        {spec.hint && <small>{spec.hint}</small>}
      </label>
      <div className="segmented" role="group" aria-label={spec.label}>
        {spec.options.map((option) => (
          <button
            key={option.value}
            aria-pressed={option.value === value}
            className={option.value === value ? "selected" : ""}
            onClick={() => onChange(option.value)}
          >
            {effect(option.label)}
          </button>
        ))}
      </div>
    </div>
  );
}

function DynamicEffectParameterRows({
  definitions,
  values,
  onChange
}: {
  definitions: readonly DynamicEffectParameterDefinition[];
  values: DynamicEffectParameters;
  onChange: (next: DynamicEffectParameters) => void;
}) {
  const { effect } = useI18n();
  const validateColor = (definition: ColorParameterDefinition) => {
    const value = values[definition.key];
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : definition.defaultValue;
  };
  const validateBoolean = (definition: ToggleParameterDefinition) => {
    const value = values[definition.key];
    return typeof value === "boolean" ? value : definition.defaultValue;
  };
  const validateRange = (definition: RangeParameterDefinition) => {
    const value = values[definition.key];
    const numericValue = typeof value === "number" && Number.isFinite(value) ? value : definition.defaultValue;
    return Math.max(definition.min, Math.min(definition.max, definition.integer ? Math.round(numericValue) : numericValue));
  };
  const validateSelection = (definition: SelectParameterDefinition) => {
    const value = values[definition.key];
    const candidates = new Set(definition.options.map((option) => option.value));
    return typeof value === "string" && candidates.has(value) ? value : definition.defaultValue;
  };

  return (
    <>
      {definitions.map((source) => {
        if (source.hidden) return null;
        const definition = { ...source, label: effect(source.label), hint: source.hint && effect(source.hint) };
        switch (definition.kind) {
          case DYNAMIC_EFFECT_PARAMETER_LABELS.range: {
            const spec = definition as RangeParameterDefinition;
            const rangeValue = validateRange(spec);
            return (
              <DynamicEffectRangeField
                key={definition.key}
                value={rangeValue}
                spec={spec}
                onChange={(value) => onChange({ ...values, [definition.key]: value })}
              />
            );
          }
          case DYNAMIC_EFFECT_PARAMETER_LABELS.color: {
            const colorSpec = definition as ColorParameterDefinition;
            return (
              <DynamicEffectColorField
                key={definition.key}
                value={validateColor(colorSpec)}
                spec={colorSpec}
                onChange={(value) => onChange({ ...values, [definition.key]: value })}
              />
            );
          }
          case DYNAMIC_EFFECT_PARAMETER_LABELS.toggle: {
            const toggleSpec = definition as ToggleParameterDefinition;
            return (
              <DynamicEffectToggleField
                key={definition.key}
                value={validateBoolean(toggleSpec)}
                spec={toggleSpec}
                onChange={(value) => onChange({ ...values, [definition.key]: value })}
              />
            );
          }
          case DYNAMIC_EFFECT_PARAMETER_LABELS.select: {
            const selectSpec = definition as SelectParameterDefinition;
            return (
              <DynamicEffectSelectField
                key={definition.key}
                value={validateSelection(selectSpec)}
                spec={selectSpec}
                onChange={(value) => onChange({ ...values, [definition.key]: value })}
              />
            );
          }
          default:
            return null;
        }
      })}
    </>
  );
}

function normalizeDynamicAngle(angle: number): number {
  const safe = Number.isFinite(angle) ? angle : 0;
  const wrapped = safe % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

function normalizeDynamicBackground(background: DynamicBackgroundSettings): DynamicBackgroundSettings {
  if (background.effect === "neuroNoise") {
    return {
      type: "dynamic",
      effect: "neuroNoise",
      speed: normalizeDynamicSpeed("neuroNoise", background.speed),
      parameters: normalizeDynamicParameters("neuroNoise", background.parameters)
    };
  }
  return {
    ...background,
    angle: normalizeDynamicAngle(background.angle),
    speed: normalizeDynamicSpeed(background.effect, background.speed),
    parameters: normalizeDynamicParameters(background.effect, background.parameters)
  };
}

function profileFromDynamicBackground(background: DynamicBackgroundSettings): DynamicEffectProfile {
  const normalized = normalizeDynamicBackground(background);
  if (normalized.effect === "neuroNoise") {
    return {
      speed: normalized.speed,
      parameters: normalized.parameters
    };
  }
  return {
    from: normalized.from,
    to: normalized.to,
    angle: normalized.angle,
    speed: normalized.speed,
    parameters: normalized.parameters
  };
}

function storeDynamicProfile(profiles: DynamicEffectProfiles, background: DynamicBackgroundSettings): void {
  const profile = profileFromDynamicBackground(background);
  if (background.effect === "neuroNoise") {
    profiles.neuroNoise = profile as DynamicEffectProfile<"neuroNoise">;
  } else {
    profiles[background.effect] = profile as DynamicEffectProfile<typeof background.effect>;
  }
}

function genericColorSettings(background: Background): { from: string; to: string; angle: number } {
  if (background.type === "solid") return { from: background.color, to: "#13242a", angle: 145 };
  if (background.type === "gradient" || background.effect !== "neuroNoise") {
    return { from: background.from, to: background.to, angle: background.angle };
  }
  const colorBack = background.parameters?.colorBack;
  const colorMid = background.parameters?.colorMid;
  return {
    from: typeof colorBack === "string" ? colorBack : NEURO_NOISE_DEFAULT_COLORS.back,
    to: typeof colorMid === "string" ? colorMid : NEURO_NOISE_DEFAULT_COLORS.mid,
    angle: 145
  };
}

function baselineDynamicBackground(from: Background, effect: DynamicEffect, profiles: DynamicEffectProfiles = {}): DynamicBackgroundSettings {
  const definition = getDynamicEffectDefinition(effect);
  if (from.type === "dynamic" && from.effect === effect) {
    return normalizeDynamicBackground(from);
  }
  if (effect === "neuroNoise") {
    const savedProfile = profiles.neuroNoise;
    if (savedProfile) {
      return {
        type: "dynamic",
        effect,
        speed: normalizeDynamicSpeed(effect, savedProfile.speed),
        parameters: normalizeDynamicParameters(effect, savedProfile.parameters)
      };
    }
    return {
      type: "dynamic",
      effect,
      speed: definition.speed.defaultValue,
      parameters: normalizeDynamicParameters(effect, definition.defaultParameters)
    };
  }
  const savedProfile = profiles[effect];
  if (savedProfile) {
    return {
      type: "dynamic",
      effect,
      from: savedProfile.from,
      to: savedProfile.to,
      angle: normalizeDynamicAngle(savedProfile.angle),
      speed: normalizeDynamicSpeed(effect, savedProfile.speed),
      parameters: normalizeDynamicParameters(effect, savedProfile.parameters)
    };
  }
  if (effect === "aura") return DEFAULT_AURA;
  const source = genericColorSettings(from);
  const colors =
    effect === "lightPillar"
      ? { from: LIGHT_PILLAR_DEFAULT_COLORS.top, to: LIGHT_PILLAR_DEFAULT_COLORS.bottom }
      : effect === "galaxy"
        ? GALAXY_DEFAULT_COLORS
        : effect === "snow"
          ? { from: SNOW_DEFAULT_COLORS.snow, to: SNOW_DEFAULT_COLORS.background }
          : effect === "silk"
            ? { from: SILK_DEFAULT_COLORS.silk, to: SILK_DEFAULT_COLORS.silk }
            : effect === "flash"
              ? { from: "#000000", to: "#000000" }
              : source;

  return {
    type: "dynamic",
    effect,
    from: colors.from,
    to: colors.to,
    angle: normalizeDynamicAngle(source.angle),
    speed: definition.speed.defaultValue,
    parameters: normalizeDynamicParameters(effect, definition.defaultParameters)
  };
}

function SearchTextPicker({ value, onChange }: { value: ClockPosition; onChange: (value: ClockPosition) => void }) {
  const { t } = useI18n();
  return <Picker value={value} options={usePositionOptions()} label={t("Search text position", "搜索文字位置")} menuClass="clock-menu" onChange={onChange} />;
}

function AlignmentPicker({ value, onChange }: { value: BookmarkAlignment; onChange: (value: BookmarkAlignment) => void }) {
  const { t } = useI18n();
  return (
    <Picker
      value={value}
      options={usePositionOptions().filter((option) => option.value !== "hidden")}
      label={t("Bookmark alignment", "书签对齐方式")}
      menuClass="alignment-menu"
      onChange={onChange}
    />
  );
}

function VisibilityToggle({ visible, label, onChange }: { visible: boolean; label: string; onChange: (visible: boolean) => void }) {
  const { t } = useI18n();
  return (
    <div className="segmented visibility-toggle" role="group" aria-label={label}>
      <button aria-pressed={visible} className={visible ? "selected" : ""} onClick={() => onChange(true)}>
        {t("SHOW", "显示")}
      </button>
      <button aria-pressed={!visible} className={!visible ? "selected" : ""} onClick={() => onChange(false)}>
        {t("HIDE", "隐藏")}
      </button>
    </div>
  );
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

function trapTabKey(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.key !== "Tab") return;
  const focusable = focusableElements(event.currentTarget);
  if (!focusable.length) {
    event.preventDefault();
    event.currentTarget.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function AppShell(props: Props) {
  const context = useInterfaceLanguage(props.state.settings.language);
  return (
    <I18nContext.Provider value={context}>
      <ShellContent {...props} />
    </I18nContext.Provider>
  );
}

function ShellContent(props: Props) {
  const { language, t, message, effect } = useI18n();
  const { state, onCloseDiff } = props;
  const reducedMotion = useReducedMotion();
  const [query, setQuery] = useState("");
  const [searchResultsOpen, setSearchResultsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(Boolean(props.openSetupOnLaunch));
  const [openFolder, setOpenFolder] = useState<BookmarkItem | null>(null);
  const [token, setToken] = useState(state.token ?? "");
  const [rememberToken, setRememberToken] = useState(state.rememberToken ?? false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [notesResetKey, setNotesResetKey] = useState(0);
  const [visibleToast, setVisibleToast] = useState(() => (state.toast && state.toast.expiresAt > Date.now() ? state.toast : undefined));
  const [dismissedDiffKey, setDismissedDiffKey] = useState<string>();
  const [showSyncNotice, setShowSyncNotice] = useState(false);
  const [gridFit, setGridFit] = useState(() => fitGrid(state.settings.layout.columns, window.innerWidth));
  const gridRef = useRef<HTMLDivElement>(null);
  const searchResultsRef = useRef<HTMLDivElement>(null);
  const syncToastRef = useRef<HTMLDivElement>(null);
  const notesAppRef = useRef<NotesAppHandle>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement>(null);
  const connectOrigin = useRef<HTMLButtonElement | null>(null);
  const tokenInputRef = useRef<HTMLInputElement>(null);
  const settingsDrawerRef = useRef<HTMLElement>(null);
  useSettingsViewport(settingsDrawerRef, settingsOpen);
  const [contentBounds, setContentBounds] = useState<{ left: number; width: number }>();
  const bookmarkIndex = useMemo(() => createBookmarkIndex(state.bookmarks, language), [state.bookmarks, language]);
  const deferredQuery = useDeferredValue(query);
  const { results, truncated } = useMemo(() => searchBookmarkIndex(bookmarkIndex, deferredQuery), [bookmarkIndex, deferredQuery]);
  const readonly = state.target === "online";
  const welcome = readonly && !state.tokenConfigured && state.sync.phase === "local-only" && !state.bookmarks.length;
  const searchPosition = state.settings.features.searchPosition;
  const searchText = state.settings.features.searchText;
  const resultAlignment = searchText === "hidden" ? searchPosition : searchText;
  const folderTheme = useMemo(
    () => deriveFolderTheme(state.settings.background, state.settings.foreground.color),
    [state.settings.background, state.settings.foreground.color]
  );
  const activeBackground = state.settings.background.type === "dynamic" ? normalizeDynamicBackground(state.settings.background) : state.settings.background;
  const tint = useMemo(() => pageTint(state.settings.background), [state.settings.background]);
  const backgroundImage = backgroundImageCss(activeBackground);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    root.style.setProperty("--page-color", tint);
    root.style.setProperty("--page-image", backgroundImage);
    if (meta) meta.content = tint;
    return () => {
      root.style.removeProperty("--page-color");
      root.style.removeProperty("--page-image");
      meta?.removeAttribute("content");
    };
  }, [tint, backgroundImage]);
  const sessionOnly = Boolean(state.token && !state.rememberToken);
  useEffect(() => {
    if (!readonly) return;
    // Let the next navigation tint Safari before the encrypted snapshot is ready.
    const key = "firstlight.online.edge-color.v1";
    try {
      if (!sessionOnly) sessionStorage.removeItem(key);
      (sessionOnly ? sessionStorage : localStorage).setItem(key, tint);
    } catch {
      // Storage is optional; live colors still follow the current page.
    }
  }, [readonly, sessionOnly, tint]);
  const remoteOperationActive =
    state.tokenConfigured && (state.sync.phase === "uploading" || state.sync.phase === "discovering" || state.sync.phase === "restoring");
  const syncHeading = message(state.sync.message);
  const notificationMessage = visibleToast?.message ?? (showSyncNotice ? state.sync.message : undefined);
  const hasNotification = Boolean(notificationMessage);
  const diffKey = state.diff?.id;
  const visibleDiff = state.diff && diffKey !== dismissedDiffKey ? state.diff : undefined;
  useModalIsolation(visibleDiff ? "diff" : settingsOpen ? "settings" : noteOpen ? "notes" : undefined);
  const busy = Boolean(props.busy);
  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    const origin = connectOrigin.current;
    connectOrigin.current = null;
    window.requestAnimationFrame(() => {
      // Do not steal focus if the user has already moved to another control.
      if (document.activeElement === document.body) (origin?.isConnected ? origin : settingsTriggerRef.current)?.focus({ preventScroll: true });
    });
  }, []);
  const searchResultsTheme = useLocalPanelTheme(
    searchResultsRef,
    state.settings.background,
    state.settings.foreground.color,
    searchPosition !== "hidden" && Boolean(query) && searchResultsOpen
  );
  const syncToastTheme = useLocalPanelTheme(syncToastRef, state.settings.background, state.settings.foreground.color, hasNotification);
  useEffect(() => {
    if (props.openSetupOnLaunch) setSettingsOpen(true);
  }, [props.openSetupOnLaunch]);

  useEffect(() => {
    if (!settingsOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const drawer = settingsDrawerRef.current;
      if (drawer && !drawer.contains(document.activeElement)) {
        if (connectOrigin.current) tokenInputRef.current?.focus();
        else drawer.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [settingsOpen]);

  useEffect(() => {
    if (!remoteOperationActive) {
      setShowSyncNotice(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowSyncNotice(true);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [remoteOperationActive]);

  useEffect(() => {
    if (!settingsOpen || readonly) return;
    preloadDiffView();
  }, [readonly, settingsOpen]);

  useEffect(() => {
    setOpenFolder(null);
  }, [state.settings.layout.rows, state.settings.layout.columns]);

  useEffect(() => {
    setOpenFolder((current) => (current && state.bookmarks.includes(current) ? current : null));
  }, [state.bookmarks]);

  useLayoutEffect(() => {
    const fit = () => {
      const next = fitGrid(state.settings.layout.columns, window.innerWidth);
      setGridFit((current) => (current.columns === next.columns && current.columnWidth === next.columnWidth && current.gap === next.gap ? current : next));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [state.settings.layout.columns]);

  useEffect(() => {
    setToken(state.token ?? "");
    setRememberToken(state.rememberToken ?? false);
  }, [state.token, state.rememberToken]);

  useEffect(() => {
    if (!state.diff) setDismissedDiffKey(undefined);
  }, [state.diff]);

  useEffect(() => {
    if (state.diff && state.sync.phase === "error") setDismissedDiffKey(undefined);
  }, [state.diff, state.sync.phase]);

  useEffect(() => {
    const notice = state.toast;
    if (notice && notice.expiresAt > Date.now()) setVisibleToast(notice);
  }, [state.toast]);

  useEffect(() => {
    if (!props.error || (state.toast?.message === props.error && state.toast.expiresAt > Date.now())) return;
    setVisibleToast({ id: crypto.randomUUID(), message: props.error, expiresAt: Date.now() + 10_000 });
  }, [props.error, state.toast]);

  useEffect(() => {
    const receive = (event: Event) => {
      const message = (event as CustomEvent<string>).detail;
      setVisibleToast({ id: crypto.randomUUID(), message, expiresAt: Date.now() + 10_000 });
    };
    window.addEventListener(UI_ERROR_EVENT, receive);
    return () => window.removeEventListener(UI_ERROR_EVENT, receive);
  }, []);

  useEffect(() => {
    const notice = visibleToast;
    if (!notice) return;
    const timer = window.setTimeout(
      () => {
        setVisibleToast((current) => (current?.id === notice.id ? undefined : current));
      },
      Math.max(0, notice.expiresAt - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [visibleToast]);

  useEffect(() => {
    const closeDetachedLists = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(".search-shell, .search-results")) setSearchResultsOpen(false);
      if (!target.closest(".bookmark-cell-wrap.active, .settings-trigger, .settings-drawer, .drawer-backdrop")) setOpenFolder(null);
      if (!target.closest(".status-dock") && !target.closest(".notes-window")) setNoteOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (visibleDiff && diffKey) {
        event.preventDefault();
        setDismissedDiffKey(diffKey);
        onCloseDiff?.(diffKey);
        return;
      }
      if (settingsOpen) {
        closeSettings();
        return;
      }
      setSearchResultsOpen(false);
      setOpenFolder(null);
      setNoteOpen(false);
      if (settingsOpen) closeSettings();
    };
    document.addEventListener("pointerdown", closeDetachedLists);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeDetachedLists);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeSettings, settingsOpen, visibleDiff, diffKey, onCloseDiff]);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const stage = grid.closest<HTMLElement>(".center-stage");
      const contents = Array.from(grid.querySelectorAll<HTMLElement>(".cell-content"));
      if (!stage || !contents.length) {
        setContentBounds(undefined);
        return;
      }
      const stageRect = stage.getBoundingClientRect();
      const rectangles = contents.map((content) => content.getBoundingClientRect());
      const left = Math.min(...rectangles.map((rect) => rect.left)) - stageRect.left;
      const right = Math.max(...rectangles.map((rect) => rect.right)) - stageRect.left;
      setContentBounds((current) => {
        const next = { left, width: Math.max(120, right - left) };
        return current && Math.abs(current.left - next.left) < 0.5 && Math.abs(current.width - next.width) < 0.5 ? current : next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    for (const content of grid.querySelectorAll<HTMLElement>(".cell-content")) observer.observe(content);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [gridFit, searchResultsOpen, state.bookmarks, state.settings.foreground.fontSize, state.settings.layout.columns, state.settings.layout.rows]);

  const open = (item: BookmarkItem) => {
    if (item.url !== undefined && canOpenBookmark(item.url)) props.onOpenBookmark(item.url);
  };
  const updateSettings = (settings: SyncedSettings) => props.onSaveSettings?.(settings);
  const setBackground = (background: SyncedSettings["background"]) => {
    const dynamicEffectProfiles: DynamicEffectProfiles = { ...(state.settings.dynamicEffectProfiles ?? {}) };
    const nextBackground = background.type === "dynamic" ? normalizeDynamicBackground(background) : background;
    if (state.settings.background.type === "dynamic") {
      storeDynamicProfile(dynamicEffectProfiles, state.settings.background);
    }
    if (nextBackground.type === "dynamic") {
      storeDynamicProfile(dynamicEffectProfiles, nextBackground);
    }
    updateSettings({ ...state.settings, background: nextBackground, dynamicEffectProfiles });
  };
  const updateGradientBackground = (patch: Partial<Omit<Extract<Background, { type: "gradient" }>, "type">>) => {
    const current = state.settings.background;
    if (current.type !== "gradient") return;
    setBackground({ ...current, ...patch });
  };
  const setTexture = (texture: SyncedSettings["texture"]) => updateSettings({ ...state.settings, texture });

  const gridWidth = gridFit.columns * gridFit.columnWidth + (gridFit.columns - 1) * gridFit.gap;
  const modeColorSettings = genericColorSettings(state.settings.background);
  const contentFrameStyle = contentBounds ? { width: contentBounds.width, marginLeft: contentBounds.left } : undefined;
  const searchResultStyle = contentBounds
    ? {
        width: contentBounds.width / 2,
        marginLeft: contentBounds.left + (resultAlignment === "center" ? contentBounds.width / 4 : resultAlignment === "right" ? contentBounds.width / 2 : 0)
      }
    : undefined;

  return (
    <main
      className={`app theme-${state.settings.features.themeMode} bookmarks-${state.settings.layout.bookmarkAlignment} hover-${state.settings.features.hoverStyle} ${activeBackground.type === "dynamic" ? "background-dynamic" : ""}`}
      style={
        {
          backgroundColor: backgroundColorCss(activeBackground),
          backgroundImage,
          color: state.settings.foreground.color,
          "--foreground-color": state.settings.foreground.color,
          "--bookmark-font-size": `${state.settings.foreground.fontSize}px`,
          "--ui-font-size": `${state.settings.foreground.fontSize}px`,
          "--theme-color": state.settings.features.themeColor,
          "--grid-columns": gridFit.columns,
          "--grid-rows": state.settings.layout.rows,
          "--grid-width": `${gridWidth}px`,
          "--grid-column-width": `${gridFit.columnWidth}px`,
          "--grid-column-gap": `${gridFit.gap}px`,
          "--folder-surface": folderTheme.surface,
          "--folder-border": folderTheme.border,
          "--folder-hover": folderTheme.hover,
          "--folder-shadow": folderTheme.shadow
        } as CSSProperties
      }
      onClick={(event) => {
        if (event.target instanceof Element && !event.target.closest(".settings-trigger, .settings-drawer, .drawer-backdrop")) setOpenFolder(null);
      }}
    >
      {activeBackground.type === "dynamic" && (!reducedMotion || activeBackground.effect === "aura") && (
        <ErrorBoundary key={activeBackground.effect} name="Background" silent>
          <Suspense fallback={null}>
            {activeBackground.effect === "aura" ? (
              <Aura
                speed={reducedMotion ? 0 : activeBackground.speed}
                from={activeBackground.from}
                to={activeBackground.to}
                thirdColor={String(activeBackground.parameters?.thirdColor)}
                fourthColor={String(activeBackground.parameters?.fourthColor)}
              />
            ) : activeBackground.effect === "silk" ? (
              <SilkFlow
                from={activeBackground.from}
                speed={activeBackground.speed}
                parameters={activeBackground.parameters}
                rememberPoster={readonly ? !state.token || Boolean(state.rememberToken) : undefined}
              />
            ) : (
              <DynamicBackground background={activeBackground} />
            )}
          </Suspense>
        </ErrorBoundary>
      )}
      <div className="scanlines" />
      <div
        className="texture-overlay"
        data-texture={state.settings.texture.type}
        style={textureCssVariables(state.settings.texture) as CSSProperties}
        aria-hidden="true"
      />

      <div
        ref={syncToastRef}
        className={`status-dock phase-${state.sync.phase} ${hasNotification ? "has-notification" : ""} ${noteOpen ? "is-open" : ""}`}
        style={localThemeVariables(syncToastTheme)}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="note-trigger"
          disabled={props.localEditsBlocked}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setNoteOpen((current) => !current);
          }}
          aria-expanded={noteOpen}
          aria-controls="notes-app"
          aria-label={t("Open note panel", "打开笔记面板")}
        >
          <Notebook className="note-icon" size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        {notificationMessage && (
          <span className="sync-toast" role="status">
            {message(notificationMessage)}
          </span>
        )}
      </div>
      {noteOpen && (
        <ErrorBoundary name="Notes" onClose={() => setNoteOpen(false)}>
          <Suspense fallback={null}>
            <NotesApp
              ref={notesAppRef}
              initialNotes={state.notes}
              onSave={props.onSaveNotes}
              onDraft={props.onDraftNotes}
              readonly={readonly || props.localEditsBlocked}
              externalResetKey={notesResetKey}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <section className="center-stage" data-welcome={welcome ? "" : undefined} onClick={(event) => event.stopPropagation()}>
        {state.settings.clockPosition !== "hidden" && (
          <header className={`topline clock-${state.settings.clockPosition}`} style={contentFrameStyle}>
            <Clock showSeconds={state.settings.features.clockSeconds} />
          </header>
        )}

        {searchPosition !== "hidden" && (
          <div className={`search-shell search-${searchPosition}`} style={contentFrameStyle}>
            <label className={`search-box search-text-${state.settings.features.searchText}`}>
              {state.settings.features.searchIcon && (
                <span className="search-prefix">
                  <Search size={20} strokeWidth={1.8} />
                </span>
              )}
              <input
                value={query}
                onFocus={() => {
                  if (query) setSearchResultsOpen(true);
                }}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSearchResultsOpen(Boolean(event.target.value));
                  setOpenFolder(null);
                }}
                placeholder={state.settings.features.searchText === "hidden" ? "" : t("SEARCH BOOKMARKS", "搜索书签")}
                aria-label={t("Search bookmarks", "搜索书签")}
                autoComplete="off"
              />
              {query && (
                <button
                  onClick={() => {
                    setQuery("");
                    setSearchResultsOpen(false);
                  }}
                  aria-label={t("Clear search", "清空搜索")}
                >
                  ×
                </button>
              )}
            </label>
          </div>
        )}

        {searchPosition !== "hidden" && query.trim() && searchResultsOpen ? (
          <div
            ref={searchResultsRef}
            className={`search-results search-text-${resultAlignment}`}
            aria-busy={query !== deferredQuery}
            style={{ ...searchResultStyle, ...localThemeVariables(searchResultsTheme) }}
          >
            {results.length ? (
              <>
                {results.map((result, index) => {
                  const title = getBookmarkTitle(result.item, language);
                  return (
                    <button
                      key={`${result.path}-${result.item.title}-${index}`}
                      className="search-row"
                      title={`${result.path} / ${title}`}
                      aria-label={`${title} — ${result.path}`}
                      disabled={!canOpenBookmark(result.item.url)}
                      onClick={() => open(result.item)}
                    >
                      <span>{title}</span>
                    </button>
                  );
                })}
              </>
            ) : (
              <div className="empty">{t("NO RESULTS", "没有匹配的书签")}</div>
            )}
            {truncated && (
              <div className="empty" role="status">
                {t("FIRST 80 MATCHES — REFINE YOUR SEARCH", "仅显示前 80 条结果，请缩小搜索范围")}
              </div>
            )}
          </div>
        ) : (
          <VirtualItems
            className="bookmark-table"
            hostRef={gridRef}
            items={state.bookmarks}
            isFocusable={(item) => item.children !== undefined || (item.url !== undefined && canOpenBookmark(item.url))}
            columns={gridFit.columns}
            columnWidth={gridFit.columnWidth}
            columnGap={gridFit.gap}
            minimumRows={state.settings.layout.rows}
            rowHeight={Math.max(34, state.settings.foreground.fontSize + 22) + 1}
            empty={
              <div className="empty table-empty">
                {welcome ? (
                  <button
                    className="connect-bookmarks"
                    aria-haspopup="dialog"
                    title={syncHeading}
                    onClick={(event) => {
                      connectOrigin.current = event.currentTarget;
                      setSettingsOpen(true);
                    }}
                  >
                    {t("Connect bookmarks", "连接书签")}
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                ) : readonly && state.sync.phase !== "synced" ? (
                  syncHeading
                ) : (
                  t("BOOKMARK BAR IS EMPTY", "书签栏为空")
                )}
              </div>
            }
            renderItem={(item, index) => {
              const folder = item.children !== undefined;
              const active = openFolder === item;
              return (
                <div className={`bookmark-cell-wrap ${active ? "active" : ""}`} key={`${item.title}-${index}`}>
                  <button
                    className="bookmark-cell"
                    disabled={!folder && item.url !== undefined && !canOpenBookmark(item.url)}
                    aria-expanded={folder ? active : undefined}
                    onClick={() => (folder ? setOpenFolder(active ? null : item) : open(item))}
                  >
                    <span className="cell-content">
                      <span className="cell-name">{getBookmarkTitle(item, language)}</span>
                      {state.settings.features.bookmarkDetails && (
                        <span className={`cell-kind ${folder ? "cell-count" : "cell-link"}`}>{folder ? countUrls(item.children ?? []) : "↗"}</span>
                      )}
                    </span>
                  </button>
                  {folder && active && (
                    <FolderPopover
                      nodes={item.children ?? []}
                      onOpen={open}
                      background={state.settings.background}
                      foreground={state.settings.foreground.color}
                      showDetails={state.settings.features.bookmarkDetails}
                    />
                  )}
                </div>
              );
            }}
          />
        )}
      </section>

      <button
        ref={settingsTriggerRef}
        className="settings-trigger"
        disabled={props.localEditsBlocked}
        onClick={(event) => {
          event.stopPropagation();
          setSettingsOpen(true);
        }}
        aria-label={t("Open settings", "打开设置")}
        aria-haspopup="dialog"
        aria-expanded={settingsOpen}
        aria-controls="settings-drawer"
      >
        <Settings size={20} strokeWidth={1.8} />
      </button>

      {settingsOpen && (
        <>
          <div className="drawer-backdrop" aria-hidden="true" onClick={closeSettings} />
          <aside
            id="settings-drawer"
            ref={settingsDrawerRef}
            className="settings-drawer open"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            tabIndex={-1}
            onKeyDown={trapTabKey}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="drawer-header">
              <span id="settings-title" className="brand-lockup">
                <img src="./firstlight-mark.png" alt="" />
                FIRSTLIGHT
              </span>
              <button type="button" className="drawer-close icon-button" aria-label={t("Close settings", "关闭设置")} onClick={closeSettings}>
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="drawer-content" inert={props.localEditsBlocked}>
              <section className="settings-section language-settings">
                <div className="setting-line">
                  <label>{t("Language", "语言")}</label>
                  <div className="segmented" role="group" aria-label={t("Language", "语言")}>
                    {(["auto", "zh", "en"] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        lang={value === "auto" ? undefined : value === "zh" ? "zh-CN" : "en"}
                        aria-pressed={state.settings.language === value}
                        className={state.settings.language === value ? "selected" : ""}
                        onClick={() => {
                          if (state.settings.language !== value) updateSettings({ ...state.settings, language: value });
                        }}
                      >
                        {value === "auto" ? t("System", "跟随系统") : value === "zh" ? "中文" : "English"}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
              <section className="settings-section">
                <div className="section-title">
                  <span>{t("BOOKMARKS", "书签")}</span>
                  {!readonly && (
                    <button disabled={busy} onClick={props.onOpenBookmarkManager}>
                      {t("OPEN MANAGER ↗", "管理书签 ↗")}
                    </button>
                  )}
                </div>
                <div className="setting-line">
                  <label>{t("Open target", "打开方式")}</label>
                  <div className="segmented" role="group" aria-label={t("Open target", "打开方式")}>
                    <button
                      aria-pressed={state.settings.openTarget === "new-tab"}
                      className={state.settings.openTarget === "new-tab" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, openTarget: "new-tab" })}
                    >
                      {t("NEW TAB", "新标签页")}
                    </button>
                    <button
                      aria-pressed={state.settings.openTarget === "current-tab"}
                      className={state.settings.openTarget === "current-tab" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, openTarget: "current-tab" })}
                    >
                      {t("CURRENT", "当前页")}
                    </button>
                  </div>
                </div>
                {!readonly && (
                  <div className="setting-line">
                    <label>{t("Chrome import", "导入 Chrome 书签")}</label>
                    <button
                      aria-label={t("Import Chrome bookmarks", "导入 Chrome 书签")}
                      className="inline-action"
                      disabled={busy}
                      onClick={props.onImportBookmarks}
                    >
                      {t("IMPORT", "导入")}
                    </button>
                  </div>
                )}
              </section>

              <section className="settings-section">
                <div className="section-title">
                  <span>{t("BACKGROUND", "背景")}</span>
                </div>
                <div className="setting-line">
                  <label>{t("Mode", "模式")}</label>
                  <div className="segmented" role="group" aria-label={t("Background mode", "背景模式")}>
                    <button
                      aria-pressed={state.settings.background.type === "solid"}
                      className={state.settings.background.type === "solid" ? "selected" : ""}
                      onClick={() => setBackground({ type: "solid", color: modeColorSettings.from })}
                    >
                      {t("SOLID", "纯色")}
                    </button>
                    <button
                      aria-pressed={state.settings.background.type === "gradient"}
                      className={state.settings.background.type === "gradient" ? "selected" : ""}
                      onClick={() => setBackground({ type: "gradient", ...modeColorSettings })}
                    >
                      {t("GRADIENT", "渐变")}
                    </button>
                    <button
                      aria-pressed={state.settings.background.type === "dynamic"}
                      className={state.settings.background.type === "dynamic" ? "selected" : ""}
                      onClick={() =>
                        setBackground(
                          baselineDynamicBackground(
                            state.settings.background,
                            state.settings.background.type === "dynamic" ? state.settings.background.effect : "flow",
                            state.settings.dynamicEffectProfiles
                          )
                        )
                      }
                    >
                      {t("DYNAMIC", "动态")}
                    </button>
                  </div>
                </div>
                {state.settings.background.type === "solid" ? (
                  <div className="setting-line">
                    <label>{t("Color", "颜色")}</label>
                    <ColorInput
                      label={t("Background color", "背景颜色")}
                      value={state.settings.background.color}
                      onChange={(color) => setBackground({ type: "solid", color })}
                    />
                  </div>
                ) : activeBackground.type === "dynamic" ? (
                  (() => {
                    const dynamicBackground = activeBackground;
                    const effectDefinition = getDynamicEffectDefinition(dynamicBackground.effect);
                    const parameters = normalizeDynamicParameters(dynamicBackground.effect, dynamicBackground.parameters);
                    const speedLabel = effect(effectDefinition.speed.label ?? "动画速度");
                    return (
                      <div>
                        <div className="setting-line">
                          <label>{effect("动效")}</label>
                          <DynamicEffectPicker
                            value={dynamicBackground.effect}
                            onChange={(effect) => setBackground(baselineDynamicBackground(dynamicBackground, effect, state.settings.dynamicEffectProfiles))}
                          />
                        </div>
                        {dynamicBackground.effect === "snow" || dynamicBackground.effect === "silk" ? (
                          <div className="setting-line">
                            <label className="parameter-copy">
                              <span>{effect(dynamicBackground.effect === "snow" ? "雪花颜色" : "流光颜色")}</span>
                              <small>{effect(dynamicBackground.effect === "snow" ? "控制所有雪花使用的颜色" : "控制整片丝绸流光使用的主色")}</small>
                            </label>
                            <ColorInput
                              label={effect(dynamicBackground.effect === "snow" ? "雪花颜色" : "流光颜色")}
                              value={dynamicBackground.from}
                              onChange={(from) =>
                                setBackground({ ...dynamicBackground, from, to: dynamicBackground.effect === "silk" ? from : dynamicBackground.to })
                              }
                            />
                          </div>
                        ) : (
                          dynamicBackgroundHasColorControls(dynamicBackground) && (
                            <div className="setting-line">
                              <label className="parameter-copy">
                                <span>{effect("动效颜色")}</span>
                                <small>{effect(dynamicColorHint(dynamicBackground.effect))}</small>
                              </label>
                              <div className="color-pair" role="group" aria-label={effect("动效颜色")}>
                                <ColorInput
                                  label={effect("第一种动效颜色")}
                                  value={dynamicBackground.from}
                                  onChange={(from) => setBackground({ ...dynamicBackground, from })}
                                />
                                <ColorInput
                                  label={effect("第二种动效颜色")}
                                  value={dynamicBackground.to}
                                  onChange={(to) => setBackground({ ...dynamicBackground, to })}
                                />
                              </div>
                            </div>
                          )
                        )}
                        {dynamicBackground.effect !== "neuroNoise" && effectDefinition.supportsAngle && (
                          <div className="setting-line angle-line size-line">
                            <label>
                              <span className="parameter-copy">
                                <span>{effect("流动方向")}</span>
                                <small>{effect("旋转整个颜色场的运动方向")}</small>
                              </span>
                              <b>{dynamicBackground.angle}°</b>
                            </label>
                            <input
                              aria-label={effect("动效流动方向")}
                              type="range"
                              min="0"
                              max="360"
                              value={dynamicBackground.angle}
                              onChange={(event) => setBackground({ ...dynamicBackground, angle: Number(event.target.value) })}
                            />
                          </div>
                        )}
                        <div className="setting-line size-line speed-line">
                          <label>
                            <span className="parameter-copy">
                              <span>{speedLabel}</span>
                              {effectDefinition.speed.hint && <small>{effect(effectDefinition.speed.hint)}</small>}
                            </span>
                            <b>{dynamicBackground.speed}</b>
                          </label>
                          <input
                            type="range"
                            aria-label={speedLabel}
                            min={effectDefinition.speed.min}
                            max={effectDefinition.speed.max}
                            step={effectDefinition.speed.step}
                            value={dynamicBackground.speed}
                            onChange={(event) => setBackground({ ...dynamicBackground, speed: Number(event.target.value) })}
                          />
                        </div>
                        <DynamicEffectParameterRows
                          definitions={effectDefinition.parameters}
                          values={parameters}
                          onChange={(nextParameters) => setBackground({ ...dynamicBackground, parameters: nextParameters })}
                        />
                      </div>
                    );
                  })()
                ) : (
                  <div>
                    <div className="setting-line">
                      <label>{t("Colors", "颜色")}</label>
                      <div className="color-pair" role="group" aria-label={t("Gradient colors", "渐变颜色")}>
                        <ColorInput
                          label={t("Gradient start color", "渐变起始色")}
                          value={modeColorSettings.from}
                          onChange={(from) => updateGradientBackground({ from })}
                        />
                        <ColorInput
                          label={t("Gradient end color", "渐变结束色")}
                          value={modeColorSettings.to}
                          onChange={(to) => updateGradientBackground({ to })}
                        />
                      </div>
                    </div>
                    <div className="setting-line angle-line">
                      <label>
                        {t("Angle", "角度")} <b>{modeColorSettings.angle}°</b>
                      </label>
                      <input
                        aria-label={t("Gradient angle", "渐变角度")}
                        type="range"
                        min="0"
                        max="360"
                        value={modeColorSettings.angle}
                        onChange={(event) => updateGradientBackground({ angle: Number(event.target.value) })}
                      />
                    </div>
                  </div>
                )}
                {(() => {
                  const texture = state.settings.texture;
                  const definition = getTextureDefinition(texture.type);
                  return (
                    <>
                      <div className="setting-line">
                        <label>{t("Texture overlay", "纹理叠加")}</label>
                        <Picker
                          value={texture.type}
                          options={TEXTURE_DEFINITIONS.map((item) => ({ value: item.type, label: t(item.label.en, item.label.zh) }))}
                          menuClass="texture-menu"
                          label={t("Texture overlay", "纹理叠加")}
                          onChange={(type) => {
                            if (type !== texture.type) setTexture(textureDefaults(type));
                          }}
                        />
                      </div>
                      {texture.type !== "none" && (
                        <>
                          {definition.color !== undefined && (
                            <div className="setting-line">
                              <label>{t("Texture color", "纹理颜色")}</label>
                              <ColorInput
                                label={t("Texture color", "纹理颜色")}
                                value={texture.color}
                                onChange={(color) => setTexture({ ...texture, color })}
                              />
                            </div>
                          )}
                          <div className="setting-line size-line">
                            <label>
                              <span>{t("Texture opacity", "纹理不透明度")}</span>
                              <b>{texture.opacity}</b>
                            </label>
                            <input
                              aria-label={t("Texture opacity", "纹理不透明度")}
                              type="range"
                              min={definition.opacity.min}
                              max={definition.opacity.max}
                              step={definition.opacity.step}
                              value={texture.opacity}
                              onChange={(event) => setTexture({ ...texture, opacity: Number(event.target.value) })}
                            />
                          </div>
                          <div className="setting-line size-line">
                            <label>
                              <span>{t("Texture density", "纹理密度")}</span>
                              <b>{texture.size}</b>
                            </label>
                            <input
                              aria-label={t("Texture density", "纹理密度")}
                              type="range"
                              min={definition.size.min}
                              max={definition.size.max}
                              step={definition.size.step}
                              value={texture.size}
                              onChange={(event) => setTexture({ ...texture, size: Number(event.target.value) })}
                            />
                          </div>
                        </>
                      )}
                    </>
                  );
                })()}
              </section>

              <section className="settings-section">
                <div className="section-title">
                  <span>{t("FOREGROUND", "前景")}</span>
                </div>
                <div className="setting-line">
                  <label>{t("Theme", "主题")}</label>
                  <div className="segmented" role="group" aria-label={t("Interface theme", "界面主题")}>
                    <button
                      aria-pressed={state.settings.features.themeMode === "dark"}
                      className={state.settings.features.themeMode === "dark" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, features: { ...state.settings.features, themeMode: "dark" } })}
                    >
                      {t("DARK", "深色")}
                    </button>
                    <button
                      aria-pressed={state.settings.features.themeMode === "light"}
                      className={state.settings.features.themeMode === "light" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, features: { ...state.settings.features, themeMode: "light" } })}
                    >
                      {t("LIGHT", "浅色")}
                    </button>
                  </div>
                </div>
                <div className="setting-line">
                  <label>{t("Text color", "文字颜色")}</label>
                  <ColorInput
                    label={t("Text color", "文字颜色")}
                    value={state.settings.foreground.color}
                    onChange={(color) => updateSettings({ ...state.settings, foreground: { ...state.settings.foreground, color } })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Theme color", "主题色")}</label>
                  <ColorInput
                    label={t("Theme color", "主题色")}
                    value={state.settings.features.themeColor}
                    onChange={(themeColor) => updateSettings({ ...state.settings, features: { ...state.settings.features, themeColor } })}
                  />
                </div>
                <div className="setting-line size-line">
                  <label>
                    {t("Text size", "字号")} <b>{state.settings.foreground.fontSize}px</b>
                  </label>
                  <input
                    aria-label={t("Text size", "字号")}
                    type="range"
                    min="12"
                    max="24"
                    step="1"
                    value={state.settings.foreground.fontSize}
                    onChange={(event) =>
                      updateSettings({ ...state.settings, foreground: { ...state.settings.foreground, fontSize: Number(event.target.value) } })
                    }
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Clock", "时钟")}</label>
                  <ClockPicker
                    label={t("Clock position", "时钟位置")}
                    value={state.settings.clockPosition}
                    onChange={(clockPosition) => updateSettings({ ...state.settings, clockPosition })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Clock seconds", "显示秒数")}</label>
                  <VisibilityToggle
                    label={t("Clock seconds", "显示秒数")}
                    visible={state.settings.features.clockSeconds}
                    onChange={(clockSeconds) => updateSettings({ ...state.settings, features: { ...state.settings.features, clockSeconds } })}
                  />
                </div>
              </section>

              <section className="settings-section">
                <div className="section-title">
                  <span>{t("HOME GRID", "主页布局")}</span>
                  <i>
                    {state.settings.layout.rows} × {state.settings.layout.columns}
                  </i>
                </div>
                <div className="setting-line">
                  <label>{t("Rows", "行数")}</label>
                  <OptionPicker
                    label={t("Home grid rows", "主页行数")}
                    value={state.settings.layout.rows}
                    options={[1, 2, 3, 4, 5, 6, 7, 8]}
                    suffix={t("ROWS", "行")}
                    onChange={(rows) => updateSettings({ ...state.settings, layout: { ...state.settings.layout, rows } })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Columns", "列数")}</label>
                  <OptionPicker
                    label={t("Home grid columns", "主页列数")}
                    value={state.settings.layout.columns}
                    options={[2, 3, 4, 5, 6, 7, 8]}
                    suffix={t("COLS", "列")}
                    onChange={(columns) => updateSettings({ ...state.settings, layout: { ...state.settings.layout, columns } })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Bookmark alignment", "书签对齐方式")}</label>
                  <AlignmentPicker
                    value={state.settings.layout.bookmarkAlignment}
                    onChange={(bookmarkAlignment) => updateSettings({ ...state.settings, layout: { ...state.settings.layout, bookmarkAlignment } })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Bookmark details", "书签详情")}</label>
                  <VisibilityToggle
                    label={t("Bookmark details", "书签详情")}
                    visible={state.settings.features.bookmarkDetails}
                    onChange={(bookmarkDetails) => updateSettings({ ...state.settings, features: { ...state.settings.features, bookmarkDetails } })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Hover highlight", "悬停高亮")}</label>
                  <div className="segmented" role="group" aria-label={t("Hover highlight", "悬停高亮")}>
                    <button
                      aria-pressed={state.settings.features.hoverStyle === "underline"}
                      className={state.settings.features.hoverStyle === "underline" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, features: { ...state.settings.features, hoverStyle: "underline" } })}
                    >
                      {t("LINE", "下划线")}
                    </button>
                    <button
                      aria-pressed={state.settings.features.hoverStyle === "box"}
                      className={state.settings.features.hoverStyle === "box" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, features: { ...state.settings.features, hoverStyle: "box" } })}
                    >
                      {t("BOX", "边框")}
                    </button>
                    <button
                      aria-pressed={state.settings.features.hoverStyle === "block"}
                      className={state.settings.features.hoverStyle === "block" ? "selected" : ""}
                      onClick={() => updateSettings({ ...state.settings, features: { ...state.settings.features, hoverStyle: "block" } })}
                    >
                      {t("BLOCK", "色块")}
                    </button>
                  </div>
                </div>
                <div className="setting-line">
                  <label>{t("Search", "搜索框")}</label>
                  <ClockPicker
                    label={t("Search position", "搜索框位置")}
                    value={state.settings.features.searchPosition}
                    onChange={(searchPosition) => {
                      if (searchPosition === "hidden") {
                        setQuery("");
                        setSearchResultsOpen(false);
                      }
                      updateSettings({ ...state.settings, features: { ...state.settings.features, searchPosition } });
                    }}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Search icon", "搜索图标")}</label>
                  <VisibilityToggle
                    label={t("Search icon", "搜索图标")}
                    visible={state.settings.features.searchIcon}
                    onChange={(searchIcon) => updateSettings({ ...state.settings, features: { ...state.settings.features, searchIcon } })}
                  />
                </div>
                <div className="setting-line">
                  <label>{t("Search text", "搜索文字")}</label>
                  <SearchTextPicker
                    value={state.settings.features.searchText}
                    onChange={(searchText) => updateSettings({ ...state.settings, features: { ...state.settings.features, searchText } })}
                  />
                </div>
              </section>

              <section className="settings-section">
                <div className="section-title sync-section-title">
                  <span>{t("SYNC", "同步")}</span>
                  <i className={`sync-heading-status phase-${state.sync.phase}`} role="status" title={syncHeading}>
                    {syncHeading}
                  </i>
                </div>
                <div className="token-settings">
                  <div className="token-row">
                    <input
                      ref={tokenInputRef}
                      aria-label={t("GitHub token", "GitHub 令牌")}
                      type="text"
                      value={token}
                      onChange={(event) => setToken(event.target.value)}
                      placeholder={state.token ? t("TOKEN SAVED / CLEAR TO DISCONNECT", "令牌已保存，清空可断开连接") : t("GITHUB TOKEN", "GitHub 令牌")}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <button disabled={busy || (!token.trim() && !state.token)} onClick={() => props.onSaveToken?.(token, rememberToken)}>
                      {state.token && !token.trim() ? t("CLEAR", "清除") : t("SAVE", "保存")}
                    </button>
                  </div>
                  <label className="token-preference">
                    <input type="checkbox" checked={rememberToken} onChange={(event) => setRememberToken(event.target.checked)} />
                    {t("Remember token on this device", "在此设备上记住令牌")}
                  </label>
                  <p className="settings-help">
                    {rememberToken
                      ? t("Saved until you disconnect. Use only on a trusted device.", "断开连接前将一直保存。请仅在可信设备上使用。")
                      : readonly
                        ? t("Kept only for this tab's session.", "仅保留到当前标签页会话结束。")
                        : t("Kept only until the browser closes.", "仅保留到浏览器关闭。")}{" "}
                    {t(
                      "Only Notes bodies are encrypted in your Gist. Bookmarks and note titles are readable.",
                      "Gist 中只有笔记正文加密，书签和笔记标题仍可直接读取。"
                    )}
                  </p>
                </div>
                {readonly && state.gistUrl && (
                  <p className="settings-help sync-source-link">
                    <a href={state.gistUrl} target="_blank" rel="noopener noreferrer">
                      {t("OPEN SOURCE GIST ↗", "打开源 Gist ↗")}
                    </a>
                  </p>
                )}
                {readonly && props.onRefresh && (
                  <div className="compact-actions sync-actions sync-actions-readonly">
                    <button
                      disabled={busy || !state.tokenConfigured}
                      onClick={props.onRefresh}
                      title={t("Reload bookmarks, notes and display settings from Gist", "从 Gist 重新加载书签、笔记和显示设置")}
                    >
                      {busy ? t("REFRESHING…", "正在刷新…") : t("REFRESH NOW", "立即刷新")}
                    </button>
                  </div>
                )}
                {!readonly && (
                  <div className="compact-actions sync-actions">
                    <button disabled={busy || !state.tokenConfigured} onClick={props.onUpload}>
                      {t("UPLOAD", "上传")}
                    </button>
                    <button
                      disabled={busy || !state.tokenConfigured}
                      onMouseEnter={preloadDiffView}
                      onFocus={preloadDiffView}
                      onPointerDown={preloadDiffView}
                      onClick={props.onCompareRemote}
                    >
                      {t("DIFF", "对比")}
                    </button>
                    {state.gistUrl && (
                      <a href={state.gistUrl} target="_blank" rel="noreferrer">
                        {t("OPEN ↗", "打开 ↗")}
                      </a>
                    )}
                  </div>
                )}
              </section>

              {props.error && (
                <div className="error-card" role="alert">
                  {message(props.error)}
                </div>
              )}
              <p className="settings-help settings-footer">
                <a href={`./help.html?lang=${language}`} target="_blank" rel="noopener noreferrer">
                  {t("CONNECTION HELP & PRIVACY ↗", "连接帮助与隐私政策 ↗")}
                </a>
              </p>
            </div>
          </aside>
        </>
      )}

      {visibleDiff && diffKey && props.onCloseDiff && (
        <ErrorBoundary
          key={diffKey}
          name="Snapshot comparison"
          onClose={() => {
            setDismissedDiffKey(diffKey);
            props.onCloseDiff?.(diffKey);
          }}
        >
          <Suspense
            fallback={
              <LoadingDiff
                onClose={() => {
                  setDismissedDiffKey(diffKey);
                  props.onCloseDiff?.(diffKey);
                }}
              />
            }
          >
            <DiffView
              key={diffKey}
              diff={visibleDiff}
              themeMode={state.settings.features.themeMode}
              busy={busy}
              onClose={() => {
                setDismissedDiffKey(diffKey);
                props.onCloseDiff?.(diffKey);
              }}
              onUseLeft={() => {
                setDismissedDiffKey(diffKey);
                const action = props.onUseLocal ? props.onUseLocal(diffKey) : props.onCloseDiff?.(diffKey);
                void Promise.resolve(action).catch(() => setDismissedDiffKey(undefined));
              }}
              onUseRight={() => {
                setDismissedDiffKey(diffKey);
                notesAppRef.current?.pausePersistence();
                if (!props.onUseRemote) {
                  props.onCloseDiff?.(diffKey);
                  return;
                }
                void Promise.resolve(props.onUseRemote(diffKey))
                  .then(() => {
                    setNotesResetKey((current) => current + 1);
                  })
                  .catch(() => {
                    setDismissedDiffKey(undefined);
                    notesAppRef.current?.resumePersistence();
                  });
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </main>
  );
}
