import { useI18n } from "./i18n";
import { useClock } from "./useClock";

export function Clock({ showSeconds }: { showSeconds: boolean }) {
  const { t } = useI18n();
  const clock = useClock(showSeconds);
  return (
    <time className={showSeconds ? "clock-seconds" : undefined} aria-label={`${t("Current time: ", "当前时间：")}${clock}`}>
      {clock}
    </time>
  );
}
