import { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { useI18n } from "./i18n";

/** This shell is in the initial bundle so a stalled editor download is dismissible. */
export function LoadingDiff({ onClose }: { onClose: () => void }) {
  const { t, message } = useI18n();
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("Snapshot comparison", "快照对比")}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          event.preventDefault();
          close.current?.focus();
        }
      }}
    >
      <div className="loading-dialog">
        <span role="status">{message("LOADING DIFF…")}</span>
        <button ref={close} className="icon-button" aria-label={t("Close", "关闭")} onClick={onClose}>
          <X size={20} />
        </button>
      </div>
    </div>
  );
}
