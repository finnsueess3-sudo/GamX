'use strict';

const api = window.pixelBrowser;
const elements = {
  tabs: document.getElementById('tabs'),
  address: document.getElementById('address'),
  bookmarks: document.getElementById('bookmarks'),
  toast: document.getElementById('toast'),
  settingsDialog: document.getElementById('settings-dialog'),
  searchEngine: document.getElementById('search-engine'),
  startEngineLabel: document.getElementById('start-engine-label'),
  gamingDialog: document.getElementById('gaming-dialog'),
  gamepadStatus: document.getElementById('gamepad-status'),
  gamepadDetails: document.getElementById('gamepad-details'),
  gamepadButtons: document.getElementById('gamepad-buttons'),
  startSearch: document.getElementById('start-search')
};

let browserState = { tabs: [], activeId: null, active: null, bookmarks: [] };
let toastTimeout = null;
let gamepadFrame = 0;

function command(action, payload) {
  return api.command(action, payload).catch((error) => {
    console.error(`PixelXBrowser command failed (${action}):`, error);
    showToast('Something went wrong. Please try again.');
  });
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => elements.toast.classList.remove('visible'), 2400);
}

function renderTabs() {
  elements.tabs.replaceChildren();
  browserState.tabs.forEach((tab) => {
    const button = document.createElement('button');
    button.className = `tab${tab.id === browserState.activeId ? ' active' : ''}`;
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(tab.id === browserState.activeId));
    button.title = tab.title;

    const favicon = document.createElement('img');
    favicon.className = 'tab-favicon';
    favicon.src = '../assets/favicon-32.png';
    favicon.alt = '';
    favicon.title = tab.isLoading ? 'Loading' : 'PixelXBrowser tab';

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || 'New Tab';

    const close = document.createElement('span');
    close.className = 'tab-close';
    close.textContent = '×';
    close.title = 'Close tab';
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      command('close-tab', tab.id);
    });

    button.append(favicon, title, close);
    button.addEventListener('click', () => command('switch-tab', tab.id));
    elements.tabs.append(button);
  });
}

function renderBookmarks() {
  elements.bookmarks.replaceChildren();
  browserState.bookmarks.forEach((bookmark, index) => {
    const button = document.createElement('button');
    button.className = 'bookmark-item';
    button.type = 'button';
    button.textContent = bookmark.title || bookmark.url;
    button.title = `${bookmark.title || bookmark.url}\nRight-click to remove`;
    button.addEventListener('click', () => command('open-bookmark', index));
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (confirm(`Remove bookmark “${bookmark.title || bookmark.url}”?`)) command('remove-bookmark', index);
    });
    elements.bookmarks.append(button);
  });
}

function renderState(state) {
  browserState = state;
  renderTabs();
  renderBookmarks();

  const active = state.active;
  if (state.preferences?.searchEngine) {
    elements.searchEngine.value = state.preferences.searchEngine;
    elements.startEngineLabel.textContent = state.preferences.searchEngineLabel || 'Google';
  }
  if (active && document.activeElement !== elements.address) {
    elements.address.value = active.url || '';
  }

  const back = document.getElementById('back');
  const forward = document.getElementById('forward');
  const reload = document.getElementById('reload');
  back.disabled = !active?.canGoBack;
  forward.disabled = !active?.canGoForward;
  back.style.opacity = back.disabled ? '.42' : '1';
  forward.style.opacity = forward.disabled ? '.42' : '1';
  reload.title = active?.isLoading ? 'Stop loading' : 'Reload (Ctrl+R)';
  reload.classList.toggle('is-loading', Boolean(active?.isLoading));
  reload.setAttribute('aria-label', active?.isLoading ? 'Stop loading' : 'Reload');
}

function navigateFromInput(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return;
  command('navigate', trimmed);
}

function focusAddress() {
  elements.address.focus();
  elements.address.select();
}

// Like Edge: the first focus selects the complete address so typing or Backspace replaces it.
elements.address.addEventListener('focus', () => {
  requestAnimationFrame(() => {
    if (document.activeElement === elements.address) elements.address.select();
  });
});

document.getElementById('address-form').addEventListener('submit', (event) => {
  event.preventDefault();
  navigateFromInput(elements.address.value);
  elements.address.blur();
});

document.getElementById('start-search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  navigateFromInput(elements.startSearch.value);
});

document.getElementById('new-tab').addEventListener('click', () => command('new-tab'));
document.getElementById('back').addEventListener('click', () => command('back'));
document.getElementById('forward').addEventListener('click', () => command('forward'));
document.getElementById('reload').addEventListener('click', () => command('reload'));
document.getElementById('home').addEventListener('click', () => command('home'));
document.getElementById('bookmark').addEventListener('click', () => command('bookmark'));
document.getElementById('downloads').addEventListener('click', () => command('open-downloads'));
document.getElementById('game-center-button').addEventListener('click', () => command('open-gaming-center'));
document.getElementById('gfn-quick-link').addEventListener('click', () => command('launch-geforce-now'));
document.getElementById('launch-geforce-now').addEventListener('click', () => command('launch-geforce-now'));
document.getElementById('launch-steam-from-gaming').addEventListener('click', () => command('open-service', 'steam'));
document.getElementById('steam-button').addEventListener('click', () => command('open-service', 'steam'));
document.getElementById('outlook-button').addEventListener('click', () => command('open-service', 'outlook'));
document.getElementById('browser-game-mode').addEventListener('click', () => { elements.gamingDialog.hidden = true; command('toggle-game-mode'); });
document.getElementById('close-gaming').addEventListener('click', () => command('close-gaming-center'));
document.getElementById('refresh-gamepads').addEventListener('click', updateGamepads);
document.getElementById('settings').addEventListener('click', () => command('open-settings'));
document.getElementById('close-settings').addEventListener('click', () => command('close-settings'));
document.getElementById('manage-bookmarks').addEventListener('click', () => command('open-settings'));
elements.searchEngine.addEventListener('change', () => command('set-search-engine', elements.searchEngine.value));
document.getElementById('import-bookmarks').addEventListener('click', () => command('import-bookmarks'));
document.getElementById('export-bookmarks').addEventListener('click', () => command('export-bookmarks'));
document.getElementById('clear-browser-data').addEventListener('click', () => command('clear-browser-data'));
document.getElementById('minimize').addEventListener('click', () => command('window-minimize'));
document.getElementById('maximize').addEventListener('click', () => command('window-maximize'));
document.getElementById('close-window').addEventListener('click', () => command('window-close'));

document.querySelectorAll('.quick-link').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.service) command('open-service', button.dataset.service);
    else if (button.dataset.url) navigateFromInput(button.dataset.url);
  });
});

elements.settingsDialog.addEventListener('click', (event) => {
  if (event.target === elements.settingsDialog) command('close-settings');
});

function updateGamepads() {
  const pads = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean);
  elements.gamepadButtons.replaceChildren();
  if (!pads.length) {
    elements.gamepadStatus.classList.remove('connected');
    elements.gamepadStatus.innerHTML = '<span class="status-dot"></span><b>No controller detected</b>';
    elements.gamepadDetails.textContent = 'Connect an Xbox, PlayStation or compatible USB/Bluetooth controller, then press any button.';
    return;
  }
  const pad = pads[0];
  elements.gamepadStatus.classList.add('connected');
  elements.gamepadStatus.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = 'status-dot';
  const name = document.createElement('b');
  name.textContent = pad.id || 'Controller connected';
  elements.gamepadStatus.append(dot, name);
  const pressed = pad.buttons.map((button, index) => button.pressed ? index : -1).filter((index) => index >= 0);
  const axes = pad.axes.map((value) => Math.abs(value) > 0.12 ? value.toFixed(2) : '0.00');
  elements.gamepadDetails.textContent = `${pad.buttons.length} buttons · ${pad.axes.length} axes · ${pressed.length ? `Pressed: ${pressed.join(', ')}` : 'Press buttons to test input'} · Axes: ${axes.join(' / ')}`;
  pad.buttons.slice(0, 16).forEach((button, index) => {
    const chip = document.createElement('span');
    chip.className = `gamepad-chip${button.pressed ? ' pressed' : ''}`;
    chip.textContent = `B${index}`;
    elements.gamepadButtons.append(chip);
  });
}

function gamepadLoop() {
  if (elements.gamingDialog.hidden) { gamepadFrame = 0; return; }
  updateGamepads();
  gamepadFrame = requestAnimationFrame(gamepadLoop);
}

function setGamingCenter(opened) {
  elements.gamingDialog.hidden = !opened;
  if (opened) {
    updateGamepads();
    if (!gamepadFrame) gamepadFrame = requestAnimationFrame(gamepadLoop);
  } else if (gamepadFrame) {
    cancelAnimationFrame(gamepadFrame);
    gamepadFrame = 0;
  }
}

api.onFullscreen((enabled) => {
  document.body.classList.toggle('is-game-mode', Boolean(enabled));
  if (enabled) setGamingCenter(false);
});
api.onGamingCenter(setGamingCenter);
api.onState((state) => {
  renderState(state);
  if (state.gamingCenterOpen !== undefined) setGamingCenter(Boolean(state.gamingCenterOpen));
  if (state.settingsOpen !== undefined) elements.settingsDialog.hidden = !state.settingsOpen;
});
api.onNotice(showToast);
api.onFocusAddress(focusAddress);
api.ready();
api.layoutReady();

window.addEventListener('resize', () => api.layoutReady());

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (event.ctrlKey && key === 't') { event.preventDefault(); command('new-tab'); }
  else if (event.ctrlKey && key === 'w') { event.preventDefault(); command('close-tab', browserState.activeId); }
  else if (event.ctrlKey && key === 'l') { event.preventDefault(); focusAddress(); }
  else if (event.ctrlKey && key === 'r') { event.preventDefault(); command('reload'); }
  else if (event.ctrlKey && key === 'd') { event.preventDefault(); command('bookmark'); }
  else if (event.altKey && event.key === 'ArrowLeft') { event.preventDefault(); command('back'); }
  else if (event.altKey && event.key === 'ArrowRight') { event.preventDefault(); command('forward'); }
  else if (event.key === 'Escape' && !elements.settingsDialog.hidden) { command('close-settings'); }
});
