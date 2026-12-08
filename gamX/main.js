
'use strict';

const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  Menu,
  session,
  shell,
  dialog,
  powerSaveBlocker
} = require('electron');

const path = require('node:path');
const fs = require('node:fs');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

const HEADER_HEIGHT = 118;

const SEARCH_ENGINES = {
  google: { label: 'Google', url: 'https://www.google.com/search?q=' },
  bing: { label: 'Bing', url: 'https://www.bing.com/search?q=' },
  duckduckgo: { label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  ecosia: { label: 'Ecosia', url: 'https://www.ecosia.org/search?q=' },
  yahoo: { label: 'Yahoo', url: 'https://search.yahoo.com/search?p=' }
};

const PARTITION = 'persist:baum-browser';
const GFN_URL = 'https://play.geforcenow.com/';
const GFN_HOSTS = new Set(['geforcenow.com', 'play.geforcenow.com']);

const TRUSTED_POPUP_HOSTS = new Set([
  'google.com',
  'youtube.com',
  'microsoft.com',
  'office.com',
  'outlook.com',
  'live.com',
  'github.com',
  'steampowered.com',
  'steamcommunity.com',
  'nvidia.com',
  'geforcenow.com',
  'wikipedia.org',
  'duckduckgo.com',
  'mozilla.org',
  'apple.com',
  'paypal.com',
  'stripe.com',
  'cloudflare.com',
  'discord.com'
]);

const APP_SERVICES = Object.freeze({
  steam: {
    label: 'Steam Store',
    url: 'https://store.steampowered.com/'
  },
  'steam-community': {
    label: 'Steam Community',
    url: 'https://steamcommunity.com/'
  },
  outlook: {
    label: 'Outlook (work or school)',
    url: 'https://outlook.office.com/mail/'
  },
  'outlook-personal': {
    label: 'Outlook (personal)',
    url: 'https://outlook.live.com/mail/0/'
  }
});

let mainWindow = null;
let tabs = [];
let activeTabId = null;
let nextTabId = 1;
let bookmarks = [];
let bookmarkFile = '';
let preferencesFile = '';
let preferences = { searchEngine: 'google' };
let isGameMode = false;
let gamingCenterOpen = false;
let settingsOpen = false;
let keepAwakeBlockerId = null;

const grantedPermissions = new Set();

let adblocker = null;
let adblockerReady = false;

app.commandLine.appendSwitch(
  'autoplay-policy',
  'no-user-gesture-required'
);

app.commandLine.appendSwitch(
  'enable-features',
  'HardwareMediaKeyHandling'
);

app.setAppUserModelId('studio.finnterprise.gamx');

app.setPath(
  'userData',
  path.join(app.getPath('appData'), 'BaumBrowser')
);

function getActiveTab() {
  return tabs.find((tab) => tab.id === activeTabId) || null;
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value));

    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:'
    );
  } catch {
    return false;
  }
}

function hostFrom(value) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isGeForceOrigin(value) {
  const host = hostFrom(value);

  return (
    GFN_HOSTS.has(host) ||
    host.endsWith('.geforcenow.com') ||
    host.endsWith('.nvidia.com')
  );
}

function isSteamOrigin(value) {
  const host = hostFrom(value);

  return (
    host === 'steampowered.com' ||
    host.endsWith('.steampowered.com') ||
    host === 'steamcommunity.com' ||
    host.endsWith('.steamcommunity.com')
  );
}

function isOutlookOrigin(value) {
  const host = hostFrom(value);

  return (
    host === 'outlook.office.com' ||
    host.endsWith('.office.com') ||
    host === 'outlook.live.com' ||
    host.endsWith('.live.com') ||
    host.endsWith('.microsoftonline.com') ||
    host === 'microsoft365.com' ||
    host.endsWith('.microsoft365.com')
  );
}

function isSteamProtocol(value) {
  return /^steam:\/\/(?:run|rungameid|install|openurl|url|connect|joinlobby)\//i.test(
    String(value || '')
  );
}

// Only known HTTPS services may ask for popup permission.
// Unknown origins are blocked immediately.

function isSafePopupUrl(openerUrl, popupUrl) {
  try {
    const opener = new URL(String(openerUrl || ''));
    const target = new URL(String(popupUrl || ''));

    if (
      opener.protocol !== 'https:' ||
      target.protocol !== 'https:'
    ) {
      return false;
    }

    if (
      opener.username ||
      opener.password ||
      target.username ||
      target.password
    ) {
      return false;
    }

    if (opener.origin !== target.origin) {
      return false;
    }

    const trustedHost = [...TRUSTED_POPUP_HOSTS].some((host) =>
      opener.hostname === host ||
      opener.hostname.endsWith(`.${host}`)
    );

    if (!trustedHost) return false;

    return true;
  } catch {
    return false;
  }
}

function askBeforeOpeningPopup(targetUrl) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  dialog.showMessageBox(mainWindow, {
    type: 'question',
    buttons: ['Open link', 'Block'],
    defaultId: 1,
    cancelId: 1,
    title: 'Pop-up blocked',
    message: 'Would you like to open this link?',
    detail: targetUrl,
    noLink: true
  }).then((result) => {
    if (result.response !== 0) return;

    const target = safeUrl(targetUrl);

    if (target) {
      createTab(target);
    }
  }).catch((error) => {
    console.warn('Popup confirmation failed:', error);
  });
}

async function confirmOpenSteamApp(protocolUrl) {
  if (!isSteamProtocol(protocolUrl)) return false;

  const result = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    buttons: ['Open Steam app', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: 'Open Steam desktop app?',
    message: 'This link needs the Steam desktop application.',
    detail:
      'gamX can show the Steam Store and Community websites. Installing or launching PC games still requires the Steam desktop app and the game files on this computer.'
  });

  if (result.response !== 0) return false;

  try {
    await shell.openExternal(protocolUrl);
    return true;
  } catch (error) {
    console.warn('Could not open Steam protocol:', error);

    mainWindow?.webContents.send(
      'browser:notice',
      'Steam could not be opened. Check whether the Steam desktop app is installed.'
    );

    return false;
  }
}

function launchService(serviceId) {
  if (settingsOpen) closeSettings();
  if (gamingCenterOpen) closeGamingCenter();

  const service = APP_SERVICES[String(serviceId || '')];

  if (!service) {
    mainWindow?.webContents.send(
      'browser:notice',
      'Unknown service shortcut.'
    );

    return false;
  }

  const existing = tabs.find(
    (tab) =>
      tab.serviceId === serviceId &&
      !tab.view.webContents.isDestroyed()
  );

  if (existing) {
    setActiveTab(existing.id);

    mainWindow?.webContents.send(
      'browser:notice',
      `${service.label} tab restored.`
    );

    return true;
  }

  createTab(service.url, serviceId);

  mainWindow?.webContents.send(
    'browser:notice',
    `${service.label} opened in gamX.`
  );

  return true;
}

function outlookComposeUrl(mailtoUrl) {
  try {
    const parsed = new URL(mailtoUrl);

    if (parsed.protocol !== 'mailto:') return null;

    const target = new URL(
      'https://outlook.office.com/mail/deeplink/compose'
    );

    const recipient = decodeURIComponent(
      parsed.pathname || ''
    ).trim();

    if (recipient) {
      target.searchParams.set('to', recipient);
    }

    for (const key of ['subject', 'body', 'cc', 'bcc']) {
      const value = parsed.searchParams.get(key);

      if (value) {
        target.searchParams.set(key, value);
      }
    }

    return target.toString();
  } catch {
    return null;
  }
}

function openMailtoInOutlook(mailtoUrl) {
  if (settingsOpen) closeSettings();
  if (gamingCenterOpen) closeGamingCenter();

  const target = outlookComposeUrl(mailtoUrl);

  if (!target) {
    mainWindow?.webContents.send(
      'browser:notice',
      'This email link could not be opened in Outlook.'
    );

    return false;
  }

  createTab(target);

  mainWindow?.webContents.send(
    'browser:notice',
    'Opening a new message in Outlook.'
  );

  return true;
}

function searchUrl(query) {
  const engine =
    SEARCH_ENGINES[preferences.searchEngine] ||
    SEARCH_ENGINES.google;

  return engine.url + encodeURIComponent(
    String(query || '').trim()
  );
}

function safeUrl(value) {
  const raw = String(value || '').trim();

  if (!raw) return null;

  if (
    /\s/.test(raw) ||
    (
      !raw.includes('.') &&
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw)
    )
  ) {
    return searchUrl(raw);
  }

  let candidate = raw;

  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);

    if (
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'https:'
    ) {
      return null;
    }

    return parsed.toString();
  } catch {
    return searchUrl(raw);
  }
}

function loadBookmarks() {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(bookmarkFile, 'utf8')
    );

    bookmarks = Array.isArray(parsed)
      ? parsed.filter(
          (item) => item && typeof item.url === 'string'
        )
      : [];
  } catch {
    bookmarks = [];
  }
}

function saveBookmarks() {
  try {
    fs.mkdirSync(path.dirname(bookmarkFile), {
      recursive: true
    });

    fs.writeFileSync(
      bookmarkFile,
      JSON.stringify(bookmarks, null, 2),
      'utf8'
    );
  } catch (error) {
    console.error('Could not save bookmarks:', error);
  }
}

function loadPreferences() {
  try {
    const stored = JSON.parse(
      fs.readFileSync(preferencesFile, 'utf8')
    );

    preferences = {
      searchEngine:
        stored && SEARCH_ENGINES[stored.searchEngine]
          ? stored.searchEngine
          : 'google'
    };
  } catch {
    preferences = { searchEngine: 'google' };
  }
}

function savePreferences() {
  try {
    fs.mkdirSync(path.dirname(preferencesFile), {
      recursive: true
    });

    fs.writeFileSync(
      preferencesFile,
      JSON.stringify(preferences, null, 2),
      'utf8'
    );
  } catch (error) {
    console.error('Could not save preferences:', error);
  }
}

function decodeHtmlEntities(value) {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function addImportedBookmark(target, title, url) {
  if (
    !isHttpUrl(url) ||
    target.some((item) => item.url === url)
  ) {
    return;
  }

  target.push({
    title: String(title || url).trim() || url,
    url
  });
}

function extractImportedBookmarks(data) {
  const found = [];

  const visit = (node) => {
    if (!node || typeof node !== 'object') return;

    if (node.type === 'url' || node.url) {
      addImportedBookmark(
        found,
        node.name || node.title,
        node.url
      );
    }

    if (Array.isArray(node.children)) {
      node.children.forEach(visit);
    }
  };

  if (Array.isArray(data)) {
    data.forEach((item) =>
      addImportedBookmark(found, item?.title, item?.url)
    );
  } else if (data && typeof data === 'object') {
    visit(data);

    if (data.roots) {
      Object.values(data.roots).forEach(visit);
    }
  }

  return found;
}

async function importBookmarks() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import bookmarks or favorites',
    properties: ['openFile'],
    filters: [
      { name: 'Bookmarks', extensions: ['html', 'htm', 'json'] }
    ]
  });

  if (result.canceled || !result.filePaths[0]) {
    return { imported: 0, canceled: true };
  }

  const filePath = result.filePaths[0];
  const raw = fs.readFileSync(filePath, 'utf8');

  let imported = [];

  if (/\.json$/i.test(filePath)) {
    imported = extractImportedBookmarks(JSON.parse(raw));
  } else {
    const linkPattern =
      /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

    let match;

    while ((match = linkPattern.exec(raw))) {
      const title = decodeHtmlEntities(
        match[2].replace(/<[^>]*>/g, '').trim()
      );

      addImportedBookmark(
        imported,
        title,
        decodeHtmlEntities(match[1])
      );
    }
  }

  const existing = new Set(
    bookmarks.map((item) => item.url)
  );

  const unique = imported.filter(
    (item) => !existing.has(item.url)
  );

  bookmarks = [...unique, ...bookmarks].slice(0, 500);

  saveBookmarks();
  sendState();

  mainWindow?.webContents.send(
    'browser:notice',
    `${unique.length} bookmark${unique.length === 1 ? '' : 's'} imported.`
  );

  return { imported: unique.length };
}

async function exportBookmarks() {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export gamX bookmarks',
    defaultPath: path.join(
      app.getPath('documents'),
      'gamX-Favorites.html'
    ),
    filters: [
      { name: 'HTML bookmarks', extensions: ['html'] }
    ]
  });

  if (result.canceled || !result.filePath) {
    return { exported: 0, canceled: true };
  }

  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const entries = bookmarks
    .map(
      (item) =>
        `    <DT><A HREF="${escapeHtml(item.url)}">${escapeHtml(item.title || item.url)}</A>`
    )
    .join('\n');

  const html =
    `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n` +
    `<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n` +
    `<TITLE>gamX Bookmarks</TITLE>\n` +
    `<H1>Bookmarks</H1>\n` +
    `<DL><p>\n${entries}\n</DL><p>\n`;

  fs.writeFileSync(result.filePath, html, 'utf8');

  mainWindow?.webContents.send(
    'browser:notice',
    `Exported ${bookmarks.length} bookmark${bookmarks.length === 1 ? '' : 's'}.`
  );

  return { exported: bookmarks.length };
}

function currentTabSnapshot(tab) {
  if (!tab) return null;

  const contents = tab.view.webContents;

  return {
    id: tab.id,
    title: tab.title || 'New Tab',
    url: tab.url || '',
    isLoading: Boolean(tab.isLoading),
    canGoBack:
      !contents.isDestroyed() && contents.canGoBack(),
    canGoForward:
      !contents.isDestroyed() && contents.canGoForward()
  };
}

function sendState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const active = getActiveTab();

  mainWindow.webContents.send('browser:state', {
    tabs: tabs.map((tab) => ({
      id: tab.id,
      title: tab.title || 'New Tab',
      url: tab.url || '',
      isLoading: Boolean(tab.isLoading)
    })),

    activeId: activeTabId,
    active: currentTabSnapshot(active),
    bookmarks,

    preferences: {
      searchEngine: preferences.searchEngine,
      searchEngineLabel:
        SEARCH_ENGINES[preferences.searchEngine]?.label ||
        'Google'
    },

    gameMode: isGameMode,
    settingsOpen,
    gamingCenterOpen
  });
}

function updateViewBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const [width, height] = mainWindow.getContentSize();

  for (const tab of tabs) {
    if (
      tab.id === activeTabId &&
      tab.url &&
      !gamingCenterOpen &&
      !settingsOpen
    ) {
      const top = isGameMode ? 0 : HEADER_HEIGHT;

      tab.view.setBounds({
        x: 0,
        y: top,
        width: Math.max(0, width),
        height: Math.max(0, height - top)
      });
    } else {
      tab.view.setBounds({
        x: 0,
        y: 0,
        width: 0,
        height: 0
      });
    }
  }
}

function setActiveTab(id) {
  if (!tabs.some((tab) => tab.id === id)) return;

  activeTabId = id;

  updateViewBounds();
  sendState();

  const active = getActiveTab();

  if (active && !gamingCenterOpen) {
    active.view.webContents.focus();
  }
}

function setGameMode(enabled, syncWindow = true) {
  const next = Boolean(enabled);

  if (isGameMode === next) {
    if (
      syncWindow &&
      mainWindow &&
      !mainWindow.isDestroyed() &&
      mainWindow.isFullScreen() !== next
    ) {
      mainWindow.setFullScreen(next);
    }

    return;
  }

  isGameMode = next;

  if (next) {
    settingsOpen = false;
    gamingCenterOpen = false;
  }

  const active = getActiveTab();

  if (
    active &&
    !active.view.webContents.isDestroyed()
  ) {
    active.view.webContents.setBackgroundThrottling(!next);
    active.view.webContents.setIgnoreMenuShortcuts(next);
  }

  if (next) {
    if (keepAwakeBlockerId === null) {
      keepAwakeBlockerId = powerSaveBlocker.start(
        'prevent-display-sleep'
      );
    }
  } else if (keepAwakeBlockerId !== null) {
    powerSaveBlocker.stop(keepAwakeBlockerId);
    keepAwakeBlockerId = null;
  }

  if (
    syncWindow &&
    mainWindow &&
    !mainWindow.isDestroyed() &&
    mainWindow.isFullScreen() !== next
  ) {
    mainWindow.setFullScreen(next);
  }

  updateViewBounds();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(
      'browser:fullscreen',
      isGameMode
    );
  }

  sendState();
}

function openSettings() {
  settingsOpen = true;
  gamingCenterOpen = false;

  updateViewBounds();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.focus();
  }

  sendState();
}

function closeSettings() {
  settingsOpen = false;

  updateViewBounds();
  sendState();

  if (getActiveTab()) {
    getActiveTab().view.webContents.focus();
  }
}

function openGamingCenter() {
  settingsOpen = false;
  gamingCenterOpen = true;

  updateViewBounds();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.focus();
    mainWindow.webContents.send(
      'browser:gaming-center',
      true
    );
  }

  sendState();
}

function closeGamingCenter() {
  gamingCenterOpen = false;

  updateViewBounds();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(
      'browser:gaming-center',
      false
    );
  }

  sendState();

  if (getActiveTab()) {
    getActiveTab().view.webContents.focus();
  }
}

function wireTab(tab) {
  const contents = tab.view.webContents;

  contents.on('page-title-updated', (_event, title) => {
    tab.title =
      title ||
      (tab.url ? hostFrom(tab.url) : 'New Tab');

    sendState();
  });

  contents.on('did-start-loading', () => {
    tab.isLoading = true;
    sendState();
  });

  contents.on('did-stop-loading', () => {
    tab.isLoading = false;

    if (
      !tab.url &&
      contents.getURL().startsWith('http')
    ) {
      tab.url = contents.getURL();
    }

    sendState();
  });

  contents.on('did-navigate', (_event, url) => {
    if (isHttpUrl(url)) {
      tab.url = url;
    }

    tab.title = contents.getTitle() || tab.title;

    sendState();
  });

  contents.on('did-navigate-in-page', (_event, url) => {
    if (isHttpUrl(url)) {
      tab.url = url;
    }

    sendState();
  });

  contents.on(
    'did-fail-load',
    (
      _event,
      errorCode,
      errorDescription,
      validatedURL,
      isMainFrame
    ) => {
      if (isMainFrame && errorCode !== -3) {
        tab.isLoading = false;
        tab.title = 'Page could not be loaded';

        console.warn(
          `Navigation failed (${errorCode}): ${errorDescription} - ${validatedURL}`
        );

        sendState();
      }
    }
  );

  contents.on('render-process-gone', (_event, details) => {
    tab.isLoading = false;
    tab.title = 'Page stopped';

    console.warn('Tab renderer stopped:', details);

    mainWindow?.webContents.send(
      'browser:notice',
      'A page stopped unexpectedly. Reload it to continue.'
    );

    sendState();
  });

  // Every popup is denied by Chromium.
  // Trusted origins receive a confirmation.
  // Unknown origins are blocked immediately.

  contents.setWindowOpenHandler(({ url }) => {
    if (!isHttpUrl(url)) {
      if (isSteamProtocol(url)) {
        confirmOpenSteamApp(url);
      } else if (/^mailto:/i.test(url)) {
        openMailtoInOutlook(url);
      }

      return { action: 'deny' };
    }

    const openerUrl = contents.getURL();

    if (isSafePopupUrl(openerUrl, url)) {
      askBeforeOpeningPopup(url);
    } else {
      console.warn(
        'Blocked untrusted or unknown popup:',
        url
      );
    }

    return { action: 'deny' };
  });

  contents.on('will-navigate', (event, url) => {
    if (isHttpUrl(url)) return;

    event.preventDefault();

    if (isSteamProtocol(url)) {
      confirmOpenSteamApp(url);
    } else if (/^mailto:/i.test(url)) {
      openMailtoInOutlook(url);
    }
  });

  contents.on('enter-html-full-screen', () => {
    setGameMode(true, true);
  });

  contents.on('leave-html-full-screen', () => {
    setGameMode(false, true);
  });

  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    if (input.key === 'F11') {
      event.preventDefault();
      setGameMode(!isGameMode, true);
    } else if (input.key === 'F8') {
      event.preventDefault();

      if (gamingCenterOpen) {
        closeGamingCenter();
      } else {
        openGamingCenter();
      }
    }
  });

  contents.on('context-menu', (_event, params) => {
    const menuItems = [];

    if (params.linkURL) {
      menuItems.push({
        label: 'Open link in new tab',

        click: () => {
          const target = safeUrl(params.linkURL);

          if (target) {
            createTab(target);
          } else if (isSteamProtocol(params.linkURL)) {
            confirmOpenSteamApp(params.linkURL);
          } else if (/^mailto:/i.test(params.linkURL)) {
            openMailtoInOutlook(params.linkURL);
          }
        }
      });

      menuItems.push({ type: 'separator' });
    }

    if (params.selectionText) {
      menuItems.push({
        label: 'Copy selection',
        role: 'copy'
      });

      menuItems.push({ type: 'separator' });
    }

    if (params.isEditable) {
      menuItems.push(
        { label: 'Cut', role: 'cut' },
        { label: 'Copy', role: 'copy' },
        { label: 'Paste', role: 'paste' },
        { label: 'Select all', role: 'selectAll' }
      );

      menuItems.push({ type: 'separator' });
    }

    menuItems.push(
      {
        label: 'Back',
        enabled: contents.canGoBack(),
        click: () => contents.goBack()
      },
      {
        label: 'Forward',
        enabled: contents.canGoForward(),
        click: () => contents.goForward()
      },
      {
        label: 'Reload',
        click: () => contents.reload()
      },
      { type: 'separator' },
      {
        label: 'Enter Fullscreen Game Mode (F11)',
        click: () => setGameMode(true, true)
      },
      {
        label: 'Gaming Hall (F8)',
        click: openGamingCenter
      },
      {
        label: 'Save this page',
        click: () => {
          if (tab.id === activeTabId) addBookmark();
        }
      }
    );

    Menu.buildFromTemplate(menuItems).popup({
      window: mainWindow
    });
  });
}

function createTab(initialUrl = '', serviceId = null) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return null;
  }

  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: true
    }
  });

  const tab = {
    id: nextTabId++,
    view,
    title: 'New Tab',
    url: '',
    isLoading: false,
    serviceId
  };

  mainWindow.contentView.addChildView(view);

  tabs.push(tab);

  wireTab(tab);
  setActiveTab(tab.id);

  if (initialUrl) {
    navigateTab(tab, initialUrl, serviceId);
  } else {
    updateViewBounds();
  }

  return tab;
}

function navigateTab(tab, input, serviceId = null) {
  if (!tab) return;

  const target = safeUrl(input);

  if (!target) {
    mainWindow?.webContents.send(
      'browser:notice',
      'Only regular web addresses (http/https) are supported.'
    );

    return;
  }

  tab.serviceId = serviceId;
  tab.url = target;
  tab.title = 'Loading…';
  tab.isLoading = true;

  applySiteUserAgent(tab.view.webContents, target);
  setActiveTab(tab.id);

  tab.view.webContents.loadURL(target).catch((error) => {
    tab.isLoading = false;

    console.error('Navigation error:', error);

    mainWindow?.webContents.send(
      'browser:notice',
      'This page could not be opened.'
    );

    sendState();
  });
}

function closeTab(id) {
  const index = tabs.findIndex(
    (tab) => tab.id === id
  );

  if (index < 0) return;

  const [tab] = tabs.splice(index, 1);

  try {
    mainWindow.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
  } catch (error) {
    console.warn('Tab cleanup warning:', error);
  }

  if (tabs.length === 0) {
    createTab();
    return;
  }

  if (activeTabId === id) {
    activeTabId = (
      tabs[Math.max(0, index - 1)] ||
      tabs[0]
    ).id;
  }

  updateViewBounds();
  sendState();
}

function addBookmark() {
  const tab = getActiveTab();

  if (!tab || !tab.url) return;

  if (bookmarks.some((item) => item.url === tab.url)) {
    mainWindow?.webContents.send(
      'browser:notice',
      'This page is already bookmarked.'
    );

    return;
  }

  bookmarks.unshift({
    title: tab.title || tab.url,
    url: tab.url
  });

  bookmarks = bookmarks.slice(0, 40);

  saveBookmarks();
  sendState();

  mainWindow?.webContents.send(
    'browser:notice',
    'Bookmark saved.'
  );
}

function getServiceCompatibleUserAgent() {
  const defaultAgent = app.userAgentFallback || '';

  return defaultAgent
    .replace(/\sElectron\/[^\s]+/i, '')
    .trim();
}

function applySiteUserAgent(contents, targetUrl) {
  if (!contents || contents.isDestroyed()) return;

  if (
    isGeForceOrigin(targetUrl) ||
    isSteamOrigin(targetUrl) ||
    isOutlookOrigin(targetUrl)
  ) {
    contents.setUserAgent(
      getServiceCompatibleUserAgent()
    );
  } else {
    contents.setUserAgent(app.userAgentFallback);
  }
}

function launchGeForceNow() {
  closeGamingCenter();

  if (settingsOpen) closeSettings();

  if (!mainWindow || mainWindow.isDestroyed()) {
    return {
      launched: false,
      reason: 'window-unavailable'
    };
  }

  const existing = tabs.find(
    (tab) =>
      hostFrom(tab.url) === 'play.geforcenow.com'
  );

  if (existing) {
    setActiveTab(existing.id);
    navigateTab(existing, GFN_URL);
  } else {
    createTab(GFN_URL);
  }

  mainWindow.webContents.send(
    'browser:notice',
    'GeForce NOW opened in a gamX tab.'
  );

  return {
    launched: true,
    method: 'baumbrowser-tab'
  };
}

function permissionAllowedWithoutPrompt(
  permission,
  requestingUrl
) {
  const trustedGameSite = isGeForceOrigin(requestingUrl);

  if (
    permission === 'fullscreen' ||
    permission === 'pointerLock'
  ) {
    return true;
  }

  if (permission === 'mediaKeySystem') {
    return trustedGameSite;
  }

  if (permission === 'clipboard-sanitized-write') {
    return true;
  }

  if (permission === 'notifications') {
    return trustedGameSite;
  }

  return false;
}

async function requestMediaPermission(
  webContents,
  details
) {
  const requestingUrl =
    details?.requestingUrl ||
    webContents?.getURL() ||
    '';

  if (!isHttpUrl(requestingUrl)) return false;

  const key = `${hostFrom(requestingUrl)}:media`;

  if (grantedPermissions.has(key)) {
    return true;
  }

  if (!mainWindow || mainWindow.isDestroyed()) {
    return false;
  }

  const mediaTypes = Array.isArray(details?.mediaTypes)
    ? details.mediaTypes
    : [];

  const description =
    mediaTypes.includes('audio') &&
    mediaTypes.includes('video')
      ? 'camera and microphone'
      : mediaTypes.includes('audio')
        ? 'microphone'
        : 'camera or microphone';

  const result = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    buttons: ['Allow', 'Block'],
    defaultId: 1,
    cancelId: 1,
    title: 'Website permission',
    message: `${hostFrom(requestingUrl)} wants to use your ${description}.`,
    detail:
      'Only allow this for a website you trust. This permission can be denied without stopping ordinary browser use.'
  });

  const allowed = result.response === 0;

  if (allowed) {
    grantedPermissions.add(key);
  }

  return allowed;
}

function configureGamingPermissions(browserSession) {
  browserSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const requestingUrl =
        details?.requestingUrl ||
        webContents?.getURL() ||
        '';

      if (permission === 'media') {
        requestMediaPermission(webContents, details)
          .then(callback)
          .catch(() => callback(false));

        return;
      }

      callback(
        permissionAllowedWithoutPrompt(
          permission,
          requestingUrl
        )
      );
    }
  );

  browserSession.setPermissionCheckHandler(
    (
      webContents,
      permission,
      requestingOrigin,
      details
    ) => {
      const requestingUrl =
        details?.requestingUrl ||
        requestingOrigin ||
        webContents?.getURL() ||
        '';

      if (permission === 'media') {
        return grantedPermissions.has(
          `${hostFrom(requestingUrl)}:media`
        );
      }

      return permissionAllowedWithoutPrompt(
        permission,
        requestingUrl
      );
    }
  );
}

// ============================================
// GAMX ADBLOCKER
// ============================================

async function initializeAdblocker(browserSession) {
  try {
    if (typeof globalThis.fetch !== 'function') {
      throw new Error(
        'This Electron runtime does not provide fetch().'
      );
    }

    // Store the filter engine locally.
    // It does not need to be downloaded on every startup.

    const cachePath = path.join(
      app.getPath('userData'),
      'adblocker.bin'
    );

    adblocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(
      globalThis.fetch,
      {
        path: cachePath,

        read: (filePath) =>
          fs.promises.readFile(filePath),

        write: (filePath, data) =>
          fs.promises.writeFile(filePath, data)
      }
    );

    // Enable blocking for the complete gamX browser session.

    adblocker.enableBlockingInSession(browserSession);

    adblockerReady = true;

    console.log(
      'gamX adblocker enabled (ads and trackers).'
    );

    return true;

  } catch (error) {
    adblockerReady = false;
    adblocker = null;

    console.error(
      'Could not initialize the gamX adblocker:',
      error
    );

    return false;
  }
}

function installApplicationMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Tab',
          accelerator: 'CmdOrCtrl+T',
          click: () => createTab()
        },
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: () => {
            const tab = getActiveTab();

            if (tab) {
              closeTab(tab.id);
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Quit gamX',
          accelerator: 'Alt+F4',
          click: () => app.quit()
        }
      ]
    },
    {
      label: 'Navigate',
      submenu: [
        {
          label: 'Back',
          accelerator: 'Alt+Left',
          click: () =>
            getActiveTab()?.view.webContents.goBack()
        },
        {
          label: 'Forward',
          accelerator: 'Alt+Right',
          click: () =>
            getActiveTab()?.view.webContents.goForward()
        },
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () =>
            getActiveTab()?.view.webContents.reload()
        },
        {
          label: 'Focus Address Bar',
          accelerator: 'CmdOrCtrl+L',
          click: () =>
            mainWindow?.webContents.send(
              'browser:focus-address'
            )
        },
        {
          label: 'Save Bookmark',
          accelerator: 'CmdOrCtrl+D',
          click: addBookmark
        },
        {
          label: 'Next Tab',
          accelerator: 'CmdOrCtrl+Tab',
          click: () => {
            if (tabs.length < 2) return;

            const index = tabs.findIndex(
              (item) => item.id === activeTabId
            );

            setActiveTab(
              tabs[(index + 1) % tabs.length].id
            );
          }
        },
        {
          label: 'Previous Tab',
          accelerator: 'CmdOrCtrl+Shift+Tab',
          click: () => {
            if (tabs.length < 2) return;

            const index = tabs.findIndex(
              (item) => item.id === activeTabId
            );

            setActiveTab(
              tabs[
                (index - 1 + tabs.length) % tabs.length
              ].id
            );
          }
        }
      ]
    },
    {
      label: 'Gaming',
      submenu: [
        {
          label: 'Gaming Hall (F8)',
          click: openGamingCenter
        },
        {
          label: 'Toggle Fullscreen Game Mode (F11)',
          click: () => setGameMode(!isGameMode, true)
        },
        {
          label: 'Open GeForce NOW in gamX',
          click: launchGeForceNow
        }
      ]
    },
    {
      label: 'Services',
      submenu: [
        {
          label: 'Steam Store',
          click: () => launchService('steam')
        },
        {
          label: 'Steam Community',
          click: () => launchService('steam-community')
        },
        { type: 'separator' },
        {
          label: 'Outlook — Work or school',
          click: () => launchService('outlook')
        },
        {
          label: 'Outlook — Personal',
          click: () => launchService('outlook-personal')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    }
  ];

  Menu.setApplicationMenu(
    Menu.buildFromTemplate(template)
  );
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#101713',
    autoHideMenuBar: true,
    icon: path.join(
      __dirname,
      'assets',
      'baum-icon.ico'
    ),

    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(
    path.join(__dirname, 'src', 'index.html')
  );

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    createTab();
  });

  mainWindow.on('resize', updateViewBounds);
  mainWindow.on('maximize', updateViewBounds);
  mainWindow.on('unmaximize', updateViewBounds);

  mainWindow.on('enter-full-screen', () => {
    if (!isGameMode) {
      setGameMode(true, false);
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (isGameMode) {
      setGameMode(false, false);
    }
  });

  mainWindow.webContents.on(
    'before-input-event',
    (event, input) => {
      if (input.type !== 'keyDown') return;

      if (input.key === 'F11') {
        event.preventDefault();
        setGameMode(!isGameMode, true);
      } else if (input.key === 'F8') {
        event.preventDefault();

        if (gamingCenterOpen) {
          closeGamingCenter();
        } else {
          openGamingCenter();
        }
      }
    }
  );

  mainWindow.on('closed', () => {
    mainWindow = null;
    tabs = [];
    activeTabId = null;
    gamingCenterOpen = false;
    settingsOpen = false;

    if (keepAwakeBlockerId !== null) {
      powerSaveBlocker.stop(keepAwakeBlockerId);
      keepAwakeBlockerId = null;
    }
  });

  installApplicationMenu();
}

ipcMain.handle(
  'browser:command',
  async (_event, action, payload) => {
    const tab = getActiveTab();

    switch (action) {
      case 'new-tab':
        createTab();
        break;

      case 'switch-tab':
        setActiveTab(Number(payload));
        break;

      case 'close-tab':
        closeTab(Number(payload));
        break;

      case 'navigate':
        navigateTab(tab, payload);
        break;

      case 'back':
        if (tab?.view.webContents.canGoBack()) {
          tab.view.webContents.goBack();
        }
        break;

      case 'forward':
        if (tab?.view.webContents.canGoForward()) {
          tab.view.webContents.goForward();
        }
        break;

      case 'reload':
        if (tab?.isLoading) {
          tab.view.webContents.stop();
        } else {
          tab?.view.webContents.reload();
        }
        break;

      case 'home':
        createTab();
        break;

      case 'bookmark':
        addBookmark();
        break;

      case 'open-bookmark': {
        const item = bookmarks[Number(payload)];

        if (item) {
          navigateTab(tab, item.url);
        }

        break;
      }

      case 'remove-bookmark':
        bookmarks.splice(Number(payload), 1);
        saveBookmarks();
        sendState();
        break;

      case 'open-settings':
        openSettings();
        break;

      case 'close-settings':
        closeSettings();
        break;

      case 'get-settings':
        return {
          preferences,
          searchEngines: Object.entries(
            SEARCH_ENGINES
          ).map(([id, item]) => ({
            id,
            label: item.label
          }))
        };

      case 'set-search-engine': {
        const selected = String(payload || '');

        if (!SEARCH_ENGINES[selected]) {
          throw new Error('Unknown search engine');
        }

        preferences.searchEngine = selected;

        savePreferences();
        sendState();

        mainWindow?.webContents.send(
          'browser:notice',
          `Search engine set to ${SEARCH_ENGINES[selected].label}.`
        );

        return { searchEngine: selected };
      }

      case 'import-bookmarks':
        return importBookmarks();

      case 'export-bookmarks':
        return exportBookmarks();

      case 'clear-browser-data': {
        const confirmed = await dialog.showMessageBox(
          mainWindow,
          {
            type: 'warning',
            buttons: ['Clear data', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
            title: 'Clear browsing data',
            message: 'Clear cookies, cache and website data?',
            detail:
              'This signs you out of websites and removes cached files, local website storage and service workers. Your bookmarks and installed browsers are kept.'
          }
        );

        if (confirmed.response !== 0) {
          return {
            cleared: false,
            canceled: true
          };
        }

        const browserSession =
          session.fromPartition(PARTITION);

        if (
          typeof browserSession.clearData === 'function'
        ) {
          await browserSession.clearData({
            dataTypes: [
              'backgroundFetch',
              'cache',
              'cookies',
              'fileSystems',
              'indexedDB',
              'localStorage',
              'serviceWorkers',
              'webSQL'
            ]
          });
        } else {
          await browserSession.clearCache();

          await browserSession.clearStorageData({
            storages: [
              'cookies',
              'filesystem',
              'indexdb',
              'localstorage',
              'shadercache',
              'websql',
              'serviceworkers',
              'cachestorage'
            ]
          });
        }

        for (const openTab of tabs) {
          if (openTab.view.webContents.isDestroyed()) {
            continue;
          }

          const history =
            openTab.view.webContents.navigationHistory;

          if (
            history &&
            typeof history.clear === 'function'
          ) {
            history.clear();
          } else {
            openTab.view.webContents.clearHistory();
          }
        }

        grantedPermissions.clear();

        mainWindow?.webContents.send(
          'browser:notice',
          'Cookies, cache and website data cleared. Bookmarks were kept.'
        );

        return { cleared: true };
      }

      case 'open-downloads':
        await shell.openPath(app.getPath('downloads'));
        break;

      case 'window-minimize':
        mainWindow?.minimize();
        break;

      case 'window-maximize':
        if (mainWindow?.isMaximized()) {
          mainWindow.unmaximize();
        } else {
          mainWindow?.maximize();
        }
        break;

      case 'window-close':
        mainWindow?.close();
        break;

      case 'open-gaming-center':
        openGamingCenter();
        break;

      case 'close-gaming-center':
        closeGamingCenter();
        break;

      case 'launch-geforce-now':
        return launchGeForceNow();

      case 'open-service':
        return launchService(payload);

      case 'toggle-game-mode':
        setGameMode(!isGameMode, true);
        break;

      case 'exit-game-mode':
        setGameMode(false, true);
        break;

      case 'get-state':
        sendState();
        break;

      default:
        break;
    }

    return true;
  }
);

ipcMain.on('browser:renderer-ready', () => {
  sendState();
});

ipcMain.on('browser:layout-ready', () => {
  updateViewBounds();
});

// ============================================
// START GAMX
// ============================================

app.whenReady().then(async () => {
  bookmarkFile = path.join(
    app.getPath('userData'),
    'bookmarks.json'
  );

  preferencesFile = path.join(
    app.getPath('userData'),
    'preferences.json'
  );

  loadBookmarks();
  loadPreferences();

  const browserSession =
    session.fromPartition(PARTITION);

  configureGamingPermissions(browserSession);

  // Adblocker starts before the first browser tab.
  await initializeAdblocker(browserSession);

  browserSession.on(
    'will-download',
    (_event, item) => {
      const savePath = path.join(
        app.getPath('downloads'),
        item.getFilename()
      );

      item.setSavePath(savePath);

      item.once('done', (_downloadEvent, state) => {
        if (
          mainWindow &&
          !mainWindow.isDestroyed()
        ) {
          const status =
            state === 'completed'
              ? 'Download complete'
              : 'Download stopped';

          mainWindow.webContents.send(
            'browser:notice',
            `${status}: ${item.getFilename()}`
          );
        }
      });
    }
  );

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (keepAwakeBlockerId !== null) {
    powerSaveBlocker.stop(keepAwakeBlockerId);
    keepAwakeBlockerId = null;
  }
});
