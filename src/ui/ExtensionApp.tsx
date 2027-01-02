import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeSettings, type SyncNote, type SyncedSettings } from "../shared/model";
import type { AppState, ExtensionRequest, ExtensionResponse } from "../shared/protocol";
import { AppShell } from "./AppShell";
import { applyStatePatch, type StatePatch } from "../shared/statePatch";
import { noteDraft } from "../shared/noteEdits";
import { clearPendingNotes, keepPendingNotes, readPendingNotes } from "./notes/pendingNotes";
import { canRetrySave, SaveError } from "../shared/saveError";
import { EXTENSION_SETTINGS_KEY as SETTINGS_CACHE_KEY, startupLanguage } from "./i18n";
import { localizeMessage } from "./messageTranslations";

let serverState: AppState | undefined;

class TokenRecoveryRequired extends SaveError {
  constructor(
    message: string,
    readonly gistId: string
  ) {
    super(message, false);
  }
}

async function request(message: ExtensionRequest): Promise<AppState> {
  const response = (await chrome.runtime.sendMessage({
    ...message,
    compact: message.type === "SAVE_SETTINGS" || message.type === "SAVE_NOTES"
  })) as ExtensionResponse;
  if (response.state) serverState = response.state;
  if (response.patch) {
    if (!serverState) serverState = await request({ type: "GET_STATE" });
    serverState = applyStatePatch(serverState, response.patch);
  }
  if (!response.ok && response.recoveryGistId && response.error) throw new TokenRecoveryRequired(response.error, response.recoveryGistId);
  if (!response.ok || !serverState) throw new SaveError(response.error ?? "The extension service returned no state", response.retryable !== false);
  return serverState;
}

function readCachedSettings(): SyncedSettings | undefined {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedSettings(settings: SyncedSettings): void {
  try {
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // The service worker remains the source of truth when page storage is unavailable.
  }
}

function cachedStartupState(): AppState | undefined {
  const settings = readCachedSettings();
  if (!settings) return undefined;
  return {
    target: "extension",
    bookmarks: [],
    notes: [],
    settings,
    sync: { phase: "local-only", message: "Loading…" },
    tokenConfigured: false,
    openSetupOnLaunch: false
  };
}

export function ExtensionApp() {
  const [state, setState] = useState<AppState | undefined>(cachedStartupState);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [restorePending, setRestorePending] = useState(false);
  const ready = useRef(false);
  const restoreInProgress = useRef(false);
  const [error, setError] = useState<string>();
  const [tokenRecovery, setTokenRecovery] = useState<{ token: string; gistId: string }>();
  const setupRequested = useRef(false);
  const operationPending = useRef(false);
  const pendingSettings = useRef<SyncedSettings | undefined>(undefined);
  const pendingNotes = useRef<SyncNote[] | undefined>(undefined);
  const notesBase = useRef<SyncNote[]>([]);
  const backupId = useRef<string | undefined>(undefined);
  const notesGeneration = useRef(0);
  const notesRetryTimer = useRef<number | undefined>(undefined);
  const notesQueue = useRef<Promise<void>>(Promise.resolve());
  const notesJobs = useRef(new WeakMap<SyncNote[], Promise<void>>());
  const saveNotesRef = useRef<(notes: SyncNote[]) => Promise<void>>(async () => undefined);
  const settingsGeneration = useRef(0);
  const settingsTimer = useRef<number | undefined>(undefined);
  const settingsRetryTimer = useRef<number | undefined>(undefined);
  const settingsQueue = useRef<Promise<void>>(Promise.resolve());
  const settingsJobs = useRef(new WeakMap<SyncedSettings, Promise<void>>());
  const submitPendingSettingsRef = useRef<() => Promise<void>>(async () => undefined);

  const withOptimisticState = useCallback(
    (next: AppState): AppState => ({
      ...next,
      settings: pendingSettings.current ?? next.settings,
      notes: pendingNotes.current ?? next.notes
    }),
    []
  );
  const acceptState = useCallback(
    (next: AppState) => {
      // The worker consumes this one-time request immediately after GET_STATE.
      // Retain it for this page even if the clearing broadcast is batched before render.
      setupRequested.current ||= next.openSetupOnLaunch;
      const optimistic = withOptimisticState({ ...next, openSetupOnLaunch: setupRequested.current });
      writeCachedSettings(optimistic.settings);
      setState(optimistic);
    },
    [withOptimisticState]
  );

  useEffect(() => {
    void request({ type: "GET_STATE" })
      .then((next) => {
        try {
          if (!pendingNotes.current) {
            const draft = readPendingNotes();
            if (draft) {
              pendingNotes.current = draft.notes;
              notesBase.current = draft.base;
              backupId.current = draft.id;
            }
          }
        } catch {
          setError("The pending Notes draft could not be read and was left unchanged.");
        }
        ready.current = true;
        setLoaded(true);
        acceptState(next);
        if (pendingNotes.current) void saveNotesRef.current(pendingNotes.current).catch(() => undefined);
      })
      .catch((cause) => setError(cause.message));
    const listener = (message: { type?: string; patch?: StatePatch }) => {
      if (message.type === "STATE_CHANGED" && message.patch && serverState) {
        serverState = applyStatePatch(serverState, message.patch);
        acceptState(serverState);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    const flush = () => {
      if (!ready.current || restoreInProgress.current) return;
      const notes = pendingNotes.current;
      if (notes) {
        try {
          keepPendingNotes(notes, notesBase.current, (backupId.current ??= crypto.randomUUID()));
        } catch {
          setError("Unable to back up pending Notes. Keep this tab open until saving succeeds.");
        }
        // Dispatch synchronously from pagehide; the worker owns the write after the page exits.
        void request({ type: "SAVE_NOTES", ...noteDraft(notesBase.current, notes) }).catch(() => undefined);
      }
      const settings = pendingSettings.current;
      if (settings) void request({ type: "SAVE_SETTINGS", settings }).catch(() => undefined);
    };
    // Normal drafts fit in the existing backup. If a large draft cannot be backed
    // up, ask the user to stay instead of silently promising refresh protection.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!pendingNotes.current || restoreInProgress.current) return;
      try {
        keepPendingNotes(pendingNotes.current, notesBase.current, (backupId.current ??= crypto.randomUUID()));
      } catch {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", beforeUnload);
      if (notesRetryTimer.current !== undefined) window.clearTimeout(notesRetryTimer.current);
      flush();
      chrome.runtime.onMessage.removeListener(listener);
      if (settingsTimer.current !== undefined) window.clearTimeout(settingsTimer.current);
      if (settingsRetryTimer.current !== undefined) window.clearTimeout(settingsRetryTimer.current);
      const submitted = pendingSettings.current;
      if (submitted) void request({ type: "SAVE_SETTINGS", settings: submitted }).catch(() => undefined);
    };
  }, [acceptState]);

  const submitPendingSettings = useCallback((): Promise<void> => {
    const submitted = pendingSettings.current;
    if (!submitted) return Promise.resolve();
    const existing = settingsJobs.current.get(submitted);
    if (existing) return existing;

    const generation = settingsGeneration.current;
    const task = settingsQueue.current.then(async () => {
      if (generation !== settingsGeneration.current) return;
      const next = await request({ type: "SAVE_SETTINGS", settings: submitted });
      if (generation !== settingsGeneration.current) return;
      if (pendingSettings.current === submitted) pendingSettings.current = undefined;
      setError(undefined);
      acceptState(next);
    });
    const handled = task.catch((cause) => {
      if (generation === settingsGeneration.current) {
        setError(cause instanceof Error ? cause.message : "Unable to save settings");
        if (canRetrySave(cause) && pendingSettings.current === submitted && settingsRetryTimer.current === undefined) {
          settingsRetryTimer.current = window.setTimeout(() => {
            settingsRetryTimer.current = undefined;
            void submitPendingSettingsRef.current().catch(() => undefined);
          }, 1_000);
        }
      }
      throw cause;
    });
    settingsQueue.current = handled.catch(() => undefined);
    settingsJobs.current.set(submitted, handled);
    void handled.then(
      () => settingsJobs.current.delete(submitted),
      () => settingsJobs.current.delete(submitted)
    );
    return handled;
  }, [acceptState]);
  submitPendingSettingsRef.current = submitPendingSettings;

  const flushPendingSettings = useCallback(async () => {
    if (settingsTimer.current !== undefined) {
      window.clearTimeout(settingsTimer.current);
      settingsTimer.current = undefined;
    }
    if (settingsRetryTimer.current !== undefined) {
      window.clearTimeout(settingsRetryTimer.current);
      settingsRetryTimer.current = undefined;
    }
    const generation = settingsGeneration.current;
    while (pendingSettings.current && generation === settingsGeneration.current) {
      await submitPendingSettingsRef.current();
    }
    await settingsQueue.current;
  }, []);

  const cancelPendingSettings = useCallback(() => {
    settingsGeneration.current += 1;
    if (settingsTimer.current !== undefined) window.clearTimeout(settingsTimer.current);
    if (settingsRetryTimer.current !== undefined) window.clearTimeout(settingsRetryTimer.current);
    settingsTimer.current = undefined;
    settingsRetryTimer.current = undefined;
    pendingSettings.current = undefined;
  }, []);

  const act = useCallback(
    async (message: ExtensionRequest) => {
      if (!ready.current || operationPending.current) return false;
      operationPending.current = true;
      setBusy(true);
      setError(undefined);
      try {
        if (
          message.type === "UPLOAD_NOW" ||
          message.type === "COMPARE_REMOTE" ||
          message.type === "USE_LOCAL" ||
          (message.type === "SAVE_TOKEN" && message.token.trim())
        ) {
          await flushPendingSettings();
          while (pendingNotes.current) {
            const draft = pendingNotes.current;
            await saveNotesRef.current(draft);
            if (pendingNotes.current === draft) throw new SaveError("Unable to save notes", false);
          }
        }
        acceptState(await request(message));
        if (message.type === "SAVE_TOKEN") setTokenRecovery(undefined);
        return true;
      } catch (cause) {
        if (message.type === "SAVE_TOKEN" && cause instanceof TokenRecoveryRequired) {
          setTokenRecovery({ token: message.token, gistId: cause.gistId });
        }
        setError(cause instanceof Error ? cause.message : "Operation failed");
        return false;
      } finally {
        operationPending.current = false;
        setBusy(false);
      }
    },
    [acceptState, flushPendingSettings]
  );

  const saveSettings = useCallback((settings: SyncedSettings) => {
    if (!ready.current || restoreInProgress.current) return;
    pendingSettings.current = settings;
    writeCachedSettings(settings);
    setState((current) => (current ? { ...current, settings } : current));
    if (settingsTimer.current !== undefined) window.clearTimeout(settingsTimer.current);
    if (settingsRetryTimer.current !== undefined) window.clearTimeout(settingsRetryTimer.current);
    settingsRetryTimer.current = undefined;
    settingsTimer.current = window.setTimeout(() => {
      settingsTimer.current = undefined;
      void submitPendingSettingsRef.current().catch(() => undefined);
    }, 120);
  }, []);

  const saveNotes = useCallback(
    (notes: SyncNote[]): Promise<void> => {
      if (!ready.current || restoreInProgress.current) return Promise.reject(new SaveError("Wait for Notes to finish loading or restoring.", false));
      const existing = notesJobs.current.get(notes);
      if (existing) return existing;
      const generation = notesGeneration.current;
      if (!pendingNotes.current) {
        notesBase.current = serverState?.notes ?? [];
        pendingNotes.current = notes;
      }
      setState((current) => (current ? { ...current, notes: pendingNotes.current } : current));
      const task = notesQueue.current
        .then(async () => {
          if (generation !== notesGeneration.current || pendingNotes.current !== notes) return;
          const next = await request({ type: "SAVE_NOTES", ...noteDraft(notesBase.current, notes) });
          if (generation !== notesGeneration.current) return;
          if (pendingNotes.current === notes) {
            clearPendingNotes(backupId.current);
            backupId.current = undefined;
            pendingNotes.current = undefined;
            notesBase.current = [];
          } else {
            // Newer typing in this editor is based on the version just sent.
            notesBase.current = notes;
          }
          setError(undefined);
          acceptState(next);
        })
        .catch((cause) => {
          if (generation !== notesGeneration.current) return;
          setError(cause instanceof Error ? cause.message : "Unable to save notes");
          if (pendingNotes.current) {
            try {
              keepPendingNotes(pendingNotes.current, notesBase.current, (backupId.current ??= crypto.randomUUID()));
            } catch {
              setError("Notes have not been saved or backed up. Keep this tab open until saving succeeds.");
            }
            if (canRetrySave(cause) && notesRetryTimer.current === undefined)
              notesRetryTimer.current = window.setTimeout(() => {
                notesRetryTimer.current = undefined;
                if (pendingNotes.current) void saveNotesRef.current(pendingNotes.current).catch(() => undefined);
              }, 1_000);
          }
          throw cause;
        });
      notesQueue.current = task.catch(() => undefined);
      notesJobs.current.set(notes, task);
      // The editor and the page may both retry the same immutable payload.
      // Keep its successful acknowledgement until the payload is collected.
      void task.catch(() => notesJobs.current.delete(notes));
      return task;
    },
    [acceptState]
  );
  saveNotesRef.current = saveNotes;

  const draftNotes = useCallback(
    (notes: SyncNote[]) => {
      if (!ready.current || restoreInProgress.current) return;
      if (!pendingNotes.current) {
        notesBase.current = state?.notes ?? [];
        backupId.current = crypto.randomUUID();
      }
      pendingNotes.current = notes;
    },
    [state?.notes]
  );

  if (!state)
    return (
      <div className="boot-screen">
        <img src="./firstlight-mark.png" alt="Firstlight" />
        {error && <span>{localizeMessage(startupLanguage(), error)}</span>}
      </div>
    );

  const openBookmark = (url: string) => {
    const opening = state.settings.openTarget === "current-tab" ? chrome.tabs.update({ url }) : chrome.tabs.create({ url });
    void opening.catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "Unable to open the data bookmark");
    });
  };

  return (
    <AppShell
      state={state}
      busy={busy || restorePending || !loaded}
      localEditsBlocked={!loaded || restorePending || state.sync.phase === "restoring"}
      error={error}
      openSetupOnLaunch={state.openSetupOnLaunch}
      onOpenBookmark={openBookmark}
      onSaveSettings={saveSettings}
      onImportBookmarks={() => void act({ type: "IMPORT_BOOKMARKS" })}
      recoveryToken={tokenRecovery?.token}
      onSaveToken={async (token, rememberToken, previousToken) => {
        const recovery = previousToken && tokenRecovery?.token === token ? { gistId: tokenRecovery.gistId, previousToken } : undefined;
        if (await act({ type: "SAVE_TOKEN", token, rememberToken, recovery })) return serverState?.token;
      }}
      onUpload={() => void act({ type: "UPLOAD_NOW", target: state.uploadTarget! })}
      onCompareRemote={() => void act({ type: "COMPARE_REMOTE" })}
      onUseLocal={async (diffId) => {
        if (!(await act({ type: "USE_LOCAL", diffId }))) throw new Error("Unable to upload the local snapshot");
      }}
      onUseRemote={async (diffId) => {
        if (!ready.current || operationPending.current || restoreInProgress.current) throw new Error("Another operation is still running");
        restoreInProgress.current = true;
        setRestorePending(true);
        const draft = pendingNotes.current;
        let succeeded = false;
        try {
          // Save settings first. A failure leaves them pending and prevents restore.
          // If this changes the diff, the worker asks for another review rather than
          // silently using an obsolete comparison.
          await flushPendingSettings();
          cancelPendingSettings();
          notesGeneration.current += 1;
          notesJobs.current = new WeakMap();
          pendingNotes.current = undefined;
          if (notesRetryTimer.current !== undefined) window.clearTimeout(notesRetryTimer.current);
          notesRetryTimer.current = undefined;
          try {
            clearPendingNotes(backupId.current);
          } catch {
            const message = "Unable to clear the pending Notes draft. Remote restore was not started.";
            setError(message);
            throw new Error(message);
          }
          succeeded = await act({ type: "USE_REMOTE", diffId });
          if (!succeeded) throw new Error("Unable to restore the remote snapshot");
        } finally {
          restoreInProgress.current = false;
          setRestorePending(false);
          if (succeeded) {
            notesBase.current = [];
            backupId.current = undefined;
          } else if (draft) {
            pendingNotes.current = draft;
            void saveNotes(draft).catch(() => undefined);
          }
        }
      }}
      onCloseDiff={(diffId) => {
        // The worker can broadcast the comparison before the request that
        // opened it resolves. Its queue orders dismissal behind that request.
        void request({ type: "CLEAR_DIFF", diffId })
          .then(acceptState)
          .catch((cause) => setError(cause.message));
      }}
      onOpenBookmarkManager={() => void act({ type: "OPEN_BOOKMARK_MANAGER" })}
      onSaveNotes={saveNotes}
      onDraftNotes={draftNotes}
    />
  );
}
