<p align="center">
  <img src="public/firstlight-mark.png" width="80" alt="Firstlight">
</p>

<h1 align="center">Firstlight</h1>

<p align="center"><strong>One bookmarks bar for your computer and phone.</strong></p>

<p align="center">
  Open a new tab in Chrome or Helium to browse and search your bookmarks bar.<br>
  Connect GitHub Gist to use the same bookmarks in Safari without importing them again.
</p>

<p align="center">
  <strong><a href="https://github.com/yinyu985/firstlight/releases/latest">Download</a></strong> ·
  <a href="#install">Install</a> ·
  <a href="#sync">Sync</a> ·
  <a href="https://yinyu985.github.io/firstlight/">Web app</a> ·
  <a href="https://github.com/yinyu985/firstlight/issues">Feedback</a>
</p>

<p align="center"><a href="README.md">简体中文</a> / <strong>English</strong></p>

<p align="center">
  <a href="docs/images/folders-en.webp"><img src="docs/images/folders-en.webp" width="760" alt="Open Design, then Colors, to find Color Hunt and other saved sites in a new tab"></a><br>
  <em>Open Design → Colors to find a bookmark. Shown: light gradient, centered clock. Default: dark gradient, clock on the left.</em>
</p>

## Everyday use

- **Find a page.** Search by title, URL or folder name, even if you forgot where you saved it. Bookmarks without titles show their domain names.
- **Use the keyboard.** With the page focused, press `/` to search, use the arrow keys to select an item, and press Enter to open it. Press Esc to dismiss results or go up one folder level.
- **Take notes.** Open the notebook in the bottom-left corner. The extension saves edits automatically. In the web app you can read and search your notes.
- **Set your Safari homepage.** [Connect the extension to Gist](#sync), then enter the same token in the [web app](https://yinyu985.github.io/firstlight/). On a Mac, go to **Safari → Settings → General** and set **Homepage** to `https://yinyu985.github.io/firstlight/`. Your Safari bookmarks stay untouched.

## Customization

Move the pointer to the bottom-right corner and click the gear. Choose a solid color, gradient or animated background, overlay textures such as grain or topographic lines, adjust the grid, or hide the clock and search box. Set the language to System, 中文 or English.

|                                                 [Notes · Sorted by last edit](docs/images/notes-en.webp)                                                 |                                            [Settings · Gradient and text size](docs/images/settings-en.webp)                                            |
| :------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------: |
| [<img src="docs/images/notes-en.webp" width="520" alt="Notes sorted by last edit with a Kyoto itinerary open in the editor">](docs/images/notes-en.webp) | [<img src="docs/images/settings-en.webp" width="520" alt="Settings drawer showing gradient colors, angle and text size">](docs/images/settings-en.webp) |

## Install

Use Chrome 120 or later, or a Chromium browser that supports Manifest V3, such as Helium. **You don't need a GitHub account for local use.**

1. Download `firstlight-extension-*.zip` from the [latest release](https://github.com/yinyu985/firstlight/releases/latest). Extract it to a folder you plan to keep. The `firstlight-online-*.zip` archive is only for self-hosting.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.
3. Open a new tab and dismiss the settings panel that appears on first use. Add and organize bookmarks in your browser's bookmark manager as usual.

The extension needs read and write access to display and restore your bookmarks bar. It uses storage and alarms for local saves and sync retries. Once connected, it reads and writes snapshots through the GitHub API.

## Sync

[Create a GitHub token](https://github.com/settings/personal-access-tokens/new) with **Gists: Read and write** only (`gist` for classic tokens). Paste it into **Settings → Sync** in the extension and click **Save**. Firstlight finds or creates a secret Gist and uploads a snapshot 10 seconds after your last change.

**Missing an update on your phone?** Choose **Settings → Sync → Refresh now**. A successful refresh loads the latest bookmarks and notes and replaces local display preferences with those from the extension. Otherwise, the web app shows cached data and checks for updates when you open or return to the page, at most once every 10 minutes. The extension uploads your language with the other display settings. The web app only reads the Gist, so changing the language there affects this browser alone.

> **Compare before replacing data.** In the extension, **Overwrite remote** replaces the remote snapshot with your local copy. **Replace local with remote** replaces your local bookmarks bar, notes and synced settings. Neither action merges individual items.
>
> **Keep your token and Gist URL private.** Only note bodies are encrypted in the Gist. Bookmarks, settings and note titles remain readable. GitHub receives the token that can decrypt your notes. Only remember it on trusted devices. To rotate it, save the new token in the extension without clearing the old one first.

[Connection, migration and recovery guide](https://yinyu985.github.io/firstlight/help.html?lang=en) · [Privacy policy](https://yinyu985.github.io/firstlight/privacy.html?lang=en)

<details>
<summary>Development and self-hosting</summary>

Use Node.js 22 and npm 10. Run `npm ci` to install dependencies and `npm run dev:online` to start the local web app. `npm run check:static` runs lint, formatting, type checks, unit coverage and the dependency audit; `npm run check:browser` builds and runs browser tests; `npm run check` runs both.

`npm run build` creates `dist/extension` and `dist/online`. Serve `dist/online` over HTTPS and preserve the [per-page security policies](hosting.ts), including the separate policy for the data bookmark viewer.

[Product specification (Chinese)](SPEC.md) · [Changelog (Chinese)](CHANGELOG.md) · [Third-party notices](public/THIRD_PARTY_NOTICES.md)

</details>
