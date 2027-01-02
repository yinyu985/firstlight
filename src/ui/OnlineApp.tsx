import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GistClient, GitHubError, normalizeGitHubToken } from "../shared/gist";
import { cleanDataBookmarks, createDataBookmarkId, dataBookmarkViewerUrl, stageDataBookmark } from "../shared/dataBookmarkStore";
import { canonicalSettings, type Snapshot, type SyncedSettings } from "../shared/model";
import type { AppState } from "../shared/protocol";
import { inspectSettings, settingsRepairMessage } from "../shared/snapshot";
import { isDataBookmarkUrl } from "../shared/url";
import { AppShell } from "./AppShell";
import {
  CACHE_KEY,
  canAttemptOnlineRefresh,
  clearOnlineCache,
  deferOnlineRefresh,
  isOnlineCacheFresh,
  readOnlineCache,
  writeOnlineCache,
  type CachedFile
} from "./onlineCache";
import { readOnlineToken, saveOnlineToken, TOKEN_KEY } from "./tokenStorage";
import { clearSilkPoster } from "./silkPoster";
import { ONLINE_SETTINGS_KEY as SETTINGS_KEY, startupLanguage } from "./i18n";
import { localizeMessage } from "./messageTranslations";
import { applySettingsChanges, ONLINE_DEFAULT_SETTINGS } from "./onlineSettings";

const EMPTY_MESSAGE = "No Firstlight Gist found";

function readStorage(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function writeStorage(key: string, value: string | undefined): boolean {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function localSettings(language = ONLINE_DEFAULT_SETTINGS.language, raw = readStorage(SETTINGS_KEY)): SyncedSettings | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    const { settings } = inspectSettings(parsed);
    // A pre-migration settings object cannot represent a local language override.
    if (parsed && !Object.hasOwn(parsed, "language")) settings.language = language;
    return settings;
  } catch {
    return ONLINE_DEFAULT_SETTINGS;
  }
}

function onlineState(
  token?: string,
  rememberToken = false,
  message = token ? "" : "Connect a GitHub token to read your snapshot",
  file?: CachedFile | null,
  snapshot?: Snapshot
): AppState {
  return {
    target: "online",
    bookmarks: snapshot?.bookmarks ?? [],
    notes: snapshot?.notes ?? [],
    settings: localSettings(snapshot?.config.language) ?? snapshot?.config ?? ONLINE_DEFAULT_SETTINGS,
    sync: { phase: snapshot ? "synced" : "local-only", message, gistId: file?.gistId },
    openSetupOnLaunch: false,
    gistUrl: file?.gistUrl,
    token,
    rememberToken,
    tokenConfigured: Boolean(token)
  };
}

export function OnlineApp() {
  // Even a cache hit waits for authenticated decryption. Do not mount an empty
  // grid with default clock/search positions before its actual layout is known.
  const [state, setState] = useState<AppState | undefined>(() => (readOnlineToken().token ? undefined : onlineState()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [settingsError, setSettingsError] = useState<string>();
  const connectionAbort = useRef<AbortController | undefined>(undefined);
  const lastCheck = useRef<number | undefined>(undefined);
  const settingsTimer = useRef<number | undefined>(undefined);
  const pendingSettings = useRef<SyncedSettings | undefined>(undefined);

  const background = state?.settings.background;
  useLayoutEffect(() => {
    if (background && (background.type !== "dynamic" || background.effect !== "silk")) clearSilkPoster();
  }, [background]);

  const connect = useCallback(async (input: string, remember: boolean, reason: "automatic" | "refresh" | "connect") => {
    const automatic = reason === "automatic";
    if (automatic && connectionAbort.current) return;
    const settingsAtStart = pendingSettings.current ?? readStorage(SETTINGS_KEY);
    connectionAbort.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    connectionAbort.current = controller;
    const saved = readOnlineToken();
    let token = input.trim();
    let sameAccount = false;
    setError(undefined);
    try {
      // Remove the previous identity even if validation of its replacement fails.
      if (token !== saved.token) {
        lastCheck.current = undefined;
        clearOnlineCache();
        if (!saveOnlineToken("", false)) throw new Error("Unable to clear the previous connection from this browser");
        setState(onlineState(undefined, false, "Disconnected"));
      }
      token = normalizeGitHubToken(token);
      if (!token) return;
      sameAccount = saved.token === token && readOnlineToken().token === token;
      const current = () => !signal.aborted && readOnlineToken().token === (sameAccount ? token : undefined);
      const show = (next: AppState) => setState({ ...next, settings: pendingSettings.current ?? next.settings });
      const cache = sameAccount ? await readOnlineCache(token, saved.remember, signal) : undefined;
      if (!current()) return;
      const displayCached = (entry: NonNullable<typeof cache>) => {
        lastCheck.current = entry.fetchedAt;
        show(onlineState(token, saved.remember, entry.file ? "Cached snapshot / read only" : EMPTY_MESSAGE, entry.file, entry.snapshot));
      };
      if (cache && reason !== "refresh") {
        displayCached(cache);
        if (automatic && isOnlineCacheFresh(cache.fetchedAt)) return;
      }

      const refresh = async () => {
        if (!current()) return;
        // Cold tabs queue behind the first download. Warm tabs never queue.
        if (automatic && !cache && remember && navigator.locks) {
          const latest = await readOnlineCache(token, true, signal);
          if (!current()) return;
          if (latest && isOnlineCacheFresh(latest.fetchedAt)) {
            displayCached(latest);
            return;
          }
        }
        if (automatic && !canAttemptOnlineRefresh(remember)) {
          if (!cache) show(onlineState(token, remember, "Refresh paused after a failed request"));
          return;
        }
        setBusy(true);
        if (cache || reason === "refresh") {
          deferOnlineRefresh(saved.remember);
        } else {
          // Keep an already open settings drawer mounted during a manual connection.
          setState(
            (previous) =>
              previous && {
                ...onlineState(token, remember),
                settings: previous.settings,
                sync: { phase: "discovering", message: "Connecting…" }
              }
          );
        }
        try {
          const client = new GistClient(token, signal);
          const found = await client.discover();
          if (!current()) return;
          const newest = found.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
          let file: CachedFile | null = null;
          let snapshot: Snapshot | undefined;
          let warning: string | undefined;
          let downloaded = false;
          if (newest) {
            if (automatic && cache?.file?.gistId === newest.gistId && cache.file.remoteUpdatedAt === newest.updatedAt) {
              // The list already tells us whether we need to download the file.
              file = cache.file;
              snapshot = cache.snapshot;
            } else {
              let content = "";
              const remote = await client.read(newest.gistId, (text) => {
                content = text;
              });
              if (!current()) return;
              file = { gistId: remote.gistId, gistUrl: remote.htmlUrl, remoteUpdatedAt: remote.updatedAt, content };
              snapshot = remote.snapshot;
              downloaded = true;
              if (remote.settingsRepair) warning = settingsRepairMessage(remote.settingsRepair, remote.settingsRepairFields);
            }
          }
          if (saved.remember !== remember) clearOnlineCache();
          const stored = (sameAccount && saved.remember === remember) || saveOnlineToken(token, remember);
          lastCheck.current = Date.now();
          const next = onlineState(token, remember, file ? "Remote snapshot / read only" : EMPTY_MESSAGE, file, snapshot);
          const previousConfig = cache?.snapshot?.config;
          const local = pendingSettings.current ?? localSettings(previousConfig?.language);
          // Only a successful, verified file read can supersede a local override.
          // A cache hit, token save or failed request must not clear phone edits.
          if (downloaded && snapshot && local && !warning && (reason === "refresh" || (automatic && previousConfig))) {
            const desktop = snapshot.config;
            const initial = typeof settingsAtStart === "string" ? localSettings(previousConfig?.language, settingsAtStart) : settingsAtStart;
            const base = initial ?? previousConfig ?? ONLINE_DEFAULT_SETTINGS;
            const updated = reason === "refresh" || !previousConfig ? desktop : applySettingsChanges(previousConfig, desktop, base);
            // Edits made after clicking Refresh take precedence over the response.
            next.settings = applySettingsChanges(base, local, updated);
            if (settingsTimer.current !== undefined) window.clearTimeout(settingsTimer.current);
            settingsTimer.current = undefined;
            pendingSettings.current = undefined;
            const serialized = JSON.stringify(next.settings);
            const persisted = writeStorage(SETTINGS_KEY, serialized === JSON.stringify(desktop) ? undefined : serialized);
            setSettingsError(persisted ? undefined : "Unable to save settings in this browser");
          }
          show(next);
          if (!stored) setError("Connected, but the connection could not be saved locally");
          else if (!writeOnlineCache(remember, file)) setError("Connected, but the snapshot could not be cached on this device");
          else setError(warning);
        } catch (cause) {
          // Record failures before releasing the lock, including cold-start failures.
          if (current() && sameAccount) deferOnlineRefresh(saved.remember, cause instanceof GitHubError && cause.rateLimited ? cause.retryAt : undefined);
          throw cause;
        }
      };
      if (remember && navigator.locks) {
        // If another tab is refreshing, keep the visible cache. Its storage event
        // delivers the result without a second request or a queued Safari read.
        const options = automatic && cache ? { ifAvailable: true } : { signal };
        await navigator.locks.request("firstlight.online.refresh", options, (lock) => (lock ? refresh() : undefined));
      } else await refresh();
    } catch (cause) {
      if (signal.aborted) return;
      const message = cause instanceof Error ? cause.message : "Read failed";
      setState((previous) => ({
        ...(sameAccount && previous ? previous : onlineState(input, remember)),
        tokenConfigured: sameAccount,
        sync: { phase: "error", message, gistId: sameAccount ? previous?.sync.gistId : undefined }
      }));
      setError(message);
    } finally {
      if (!signal.aborted) {
        connectionAbort.current = undefined;
        setBusy(false);
      }
    }
  }, []);

  const flushSettings = useCallback(() => {
    if (settingsTimer.current !== undefined) window.clearTimeout(settingsTimer.current);
    settingsTimer.current = undefined;
    const pending = pendingSettings.current;
    if (!pending) return;
    if (writeStorage(SETTINGS_KEY, JSON.stringify(pending))) {
      if (pendingSettings.current === pending) pendingSettings.current = undefined;
      setSettingsError(undefined);
    } else {
      setSettingsError("Unable to save settings in this browser");
    }
  }, []);

  useEffect(() => {
    void cleanDataBookmarks().catch(() => undefined);
    const loadSaved = () => {
      const saved = readOnlineToken();
      if (saved.token) void connect(saved.token, saved.remember, "automatic");
      else setState((previous) => previous ?? onlineState());
    };
    loadSaved();
    const raw = readStorage(SETTINGS_KEY);
    if (raw) {
      try {
        const inspected = inspectSettings(JSON.parse(raw));
        if (inspected.repair !== "none") {
          writeStorage(SETTINGS_KEY, JSON.stringify(inspected.settings));
          setError(settingsRepairMessage(inspected.repair, inspected.fields));
        }
      } catch {
        writeStorage(SETTINGS_KEY, JSON.stringify(ONLINE_DEFAULT_SETTINGS));
        setError("Settings were reset to safe defaults.");
      }
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible" && (lastCheck.current === undefined || !isOnlineCacheFresh(lastCheck.current))) loadSaved();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SETTINGS_KEY && event.newValue && !pendingSettings.current) {
        const settings = localSettings();
        if (settings) setState((current) => current && { ...current, settings });
        return;
      }
      if (event.key !== TOKEN_KEY && event.key !== CACHE_KEY && event.key !== null) return;
      const saved = readOnlineToken();
      if (saved.token && !saved.remember) return;
      if (event.key === CACHE_KEY) {
        if (event.newValue) loadSaved();
        return;
      }
      lastCheck.current = undefined;
      connectionAbort.current?.abort();
      connectionAbort.current = undefined;
      setBusy(false);
      setError(undefined);
      setState(saved.token ? undefined : onlineState());
      loadSaved();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("pagehide", flushSettings);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("pagehide", flushSettings);
      connectionAbort.current?.abort();
      connectionAbort.current = undefined;
      flushSettings();
    };
  }, [connect, flushSettings]);

  if (!state) {
    // The document already paints the saved background. Only a cache miss
    // needs network feedback; a warm reload never displays a loading label.
    return busy ? (
      <div className="loading" role="status">
        {localizeMessage(startupLanguage(), "Connecting…")}
      </div>
    ) : null;
  }

  const saveSettings = (settings: SyncedSettings) => {
    const next = canonicalSettings(settings);
    setState((current) => current && { ...current, settings: next });
    pendingSettings.current = next;
    if (settingsTimer.current !== undefined) window.clearTimeout(settingsTimer.current);
    settingsTimer.current = window.setTimeout(flushSettings, 120);
  };

  const openBookmark = (url: string) => {
    if (!isDataBookmarkUrl(url)) {
      if (state.settings.openTarget === "current-tab") window.location.assign(url);
      else window.open(url, "_blank", "noopener,noreferrer");
      return;
    }

    const id = createDataBookmarkId();
    const viewer = new URL(dataBookmarkViewerUrl(id, window.location.href));
    if (document.documentElement.lang === "zh-CN") viewer.searchParams.set("lang", "zh");
    const viewerUrl = viewer.href;
    if (state.settings.openTarget === "new-tab") window.open(viewerUrl, "_blank", "noopener,noreferrer");
    void stageDataBookmark(id, url)
      .then(() => {
        if (state.settings.openTarget === "current-tab") window.location.assign(viewerUrl);
      })
      .catch((cause: unknown) => {
        void cleanDataBookmarks(id).catch(() => undefined);
        setError(cause instanceof Error ? cause.message : "Unable to open the data bookmark");
      });
  };

  return (
    <AppShell
      state={state}
      busy={busy}
      error={[error, settingsError].filter(Boolean).join("\n") || undefined}
      onOpenBookmark={openBookmark}
      onSaveSettings={saveSettings}
      onSaveToken={(token, remember) => void connect(token, remember, "connect")}
      onRefresh={state.tokenConfigured ? () => void connect(state.token!, Boolean(state.rememberToken), "refresh") : undefined}
    />
  );
}
