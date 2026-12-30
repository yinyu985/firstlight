import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";

// On this Mac, use the installed Helium binary for both the page fixture and
// extension contexts. Never fall back to a Playwright download if it is missing.
const executablePath = process.env.HELIUM_EXECUTABLE_PATH || (process.platform === "darwin" ? "/Applications/Helium.app/Contents/MacOS/Helium" : undefined);
if (executablePath && !existsSync(executablePath)) {
  throw new Error(`Helium not found: ${executablePath}. Set HELIUM_EXECUTABLE_PATH to the installed browser.`);
}
export const launchOptions = executablePath ? { executablePath } : {};

export function launchExtensionContext(profile: string, extensionPath: string) {
  return chromium.launchPersistentContext(profile, {
    ...launchOptions,
    channel: "chromium",
    headless: true,
    locale: "en-US",
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });
}
