import { DEFAULT_AURA } from "../shared/dynamicEffects";
import { canonicalSettings, DEFAULT_SETTINGS, type SyncedSettings } from "../shared/model";

// Only for Online without saved settings or a snapshot. Extension defaults stay independent.
export const ONLINE_DEFAULT_SETTINGS = canonicalSettings({
  ...DEFAULT_SETTINGS,
  background: DEFAULT_AURA,
  clockPosition: "center",
  features: { ...DEFAULT_SETTINGS.features, searchPosition: "center", searchText: "center" }
});

// These groups contain only scalar preferences. A changed font size, for
// example, should not also replace the other device's text color.
function applyFields<T extends object>(before: T, after: T, target: T): T {
  const result = { ...target };
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (before[key] !== after[key]) result[key] = after[key];
  }
  return result;
}

/** Apply changes from one device to another, keeping each background mode and
 * its parameters together. Inputs have already been validated and canonicalized. */
export function applySettingsChanges(before: SyncedSettings, after: SyncedSettings, target: SyncedSettings): SyncedSettings {
  const changed = (key: keyof SyncedSettings) => JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  return canonicalSettings({
    language: changed("language") ? after.language : target.language,
    openTarget: changed("openTarget") ? after.openTarget : target.openTarget,
    clockPosition: changed("clockPosition") ? after.clockPosition : target.clockPosition,
    background: changed("background") ? after.background : target.background,
    texture: changed("texture") ? after.texture : target.texture,
    dynamicEffectProfiles: changed("dynamicEffectProfiles") ? after.dynamicEffectProfiles : target.dynamicEffectProfiles,
    foreground: applyFields(before.foreground, after.foreground, target.foreground),
    layout: applyFields(before.layout, after.layout, target.layout),
    features: applyFields(before.features, after.features, target.features)
  });
}
