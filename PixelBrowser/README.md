# PixelBrowser Gaming & Services — Pixel Edition 1.6

A compact Windows desktop browser with an Edge-inspired layout and a restrained medieval pixel-art skin.

## Interface

- Familiar tab strip, navigation buttons, address/search bar and favorites row.
- Square pixel-art icons, dark forest-stone surfaces and subtle brass accents.
- Compact start page with a centered search box and quick links.
- The address bar selects its full contents when it receives focus. A single Backspace or typing replaces the selected address, like Edge.

## Search

Choose the default search engine in **Settings → Search**:

- Google
- Bing
- DuckDuckGo
- Ecosia
- Yahoo

The selected engine is saved between launches and is used for text searches from the address bar and start page. Entering a web address still opens that address directly.

## Browser data

Open **Settings → Browser Data** to:

- Import favorites from a Netscape/Edge/Chrome bookmarks HTML export or supported bookmarks JSON file.
- Export PixelBrowser favorites as a bookmarks HTML file that can be imported into other browsers.
- Clear cookies, cache and website storage (IndexedDB, local storage, service workers and related site data). This signs you out of websites. PixelBrowser favorites are kept.

PixelBrowser does not import or store saved passwords, payment information or browser autofill profiles. Browser history is not currently saved as a separate persistent list.

## Gaming

- **GeForce NOW:** the Gaming Hall button opens `https://play.geforcenow.com/` as a new tab in PixelBrowser (it does not launch Edge or Chrome). The app removes the Electron product token from its user-agent for GeForce NOW, Steam and Outlook pages to improve compatibility. This does not make Electron officially supported by those services. NVIDIA does not officially list Electron among its supported Windows browsers, so the game catalog may load while streaming may still be rejected or fail.
- **Gaming Hall:** press `F8` or use the gamepad button.
- **Fullscreen Game Mode:** press `F11` to hide browser controls and prevent background throttling while playing.
- Gamepad diagnostics use Chromium's Gamepad API.

## Steam and Outlook integration

- **Steam Store:** the toolbar button, Services menu and start-page tile open the official Steam Store website in a PixelBrowser tab.
- **Steam Community:** available from the Services menu.
- **Steam game launch links:** `steam://run/` and `steam://rungameid/` links are not silently discarded. PixelBrowser asks before handing the link to the local Steam desktop app. Starting or installing PC games still requires that desktop app and local game files; the Steam website itself is not a cloud PC.
- **Outlook work/school:** opens `https://outlook.office.com/mail/`.
- **Outlook personal:** available in the Services menu and opens `https://outlook.live.com/mail/0/`.
- **Login persistence:** Steam and Outlook use PixelBrowser's persistent browser session. Signing out or clearing browser data removes their site cookies and signs you out.
- **Pop-ups:** normal web pop-up windows are allowed.
- **Email links:** `mailto:` links open a new Outlook compose tab and carry across the recipient, subject, body, CC and BCC when those fields are provided.

These are web integrations, not embedded copies of the proprietary Steam or Microsoft applications. Availability and account policies are controlled by Valve and Microsoft.

## Requirements

- Windows 10 or Windows 11, 64-bit
- Internet access for GeForce NOW
- Node.js and npm are only needed when building locally; the finished portable EXE runs without them

## Run from source

```powershell
npm install
npm start
```

## Build a portable Windows EXE

For a build without installing Node.js or npm on your PC, use the included GitHub Actions workflow. See `BUILD-PORTABLE-GITHUB.md`.

Optional local build (developer machine only):

```powershell
npm install
npm run dist:portable
```

The portable executable is written to `release/`. It does not install itself and can be started by double-clicking.

## Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+T` | New tab |
| `Ctrl+W` | Close tab |
| `Ctrl+L` | Focus and select the address |
| `Ctrl+R` | Reload / stop loading |
| `Ctrl+D` | Bookmark current page |
| `Alt+Left` | Back |
| `Alt+Right` | Forward |
| `F8` | Gaming Hall |
| `F11` | Fullscreen Game Mode |

## Version 1.6 — Forest UI refinement

- Refined the medieval forest palette with deeper woodland greens, aged parchment and restrained brass accents.
- Improved tab, navigation, address bar and favorites styling while retaining the existing browser layout.
- Reworked the new-tab surface with a framed central panel, clearer hierarchy and more polished service/game tiles.
- Refined Settings and Gaming Hall panels for a consistent medieval interface.
- Existing Steam, Outlook and GeForce NOW actions and browser functionality are preserved.
