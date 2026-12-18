(() => {
  'use strict';

  const endpoint = 'https://iron-clad-cloud-saves.sappychick19.chatgpt.site/v1/save';
  const profileKey = 'iron-clad-arcade.profile.v1';
  const favoritesKey = 'quartercade-favorites';
  const birdFields = ['score', 'steps', 'topSteps'];
  const gameIds = new Set(games.map(game => game.id));
  const el = id => document.getElementById(id);
  const panel = el('cloud-panel');
  const validKey = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
  const validRevision = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
  const count = value => Number.isSafeInteger(value) && value >= 0;

  function requireValue(condition) {
    if (!condition) throw new Error('This save contains unreadable game data.');
  }

  function counter(value) {
    requireValue(count(value));
    return value;
  }

  function board2048(state) {
    const grid = state?.grid;
    requireValue(grid?.size === 4 && Array.isArray(grid.cells) && grid.cells.length === 4);
    const cells = grid.cells.map((column, x) => {
      requireValue(Array.isArray(column) && column.length === 4);
      return column.map((tile, y) => {
        if (tile === null) return null;
        requireValue(tile?.position?.x === x && tile.position.y === y &&
          count(tile.value) && tile.value >= 2 && Number.isInteger(Math.log2(tile.value)));
        return { position: { x, y }, value: tile.value };
      });
    });
    requireValue(['over', 'won', 'keepPlaying'].every(key => typeof state[key] === 'boolean'));
    return { grid: { size: 4, cells }, score: counter(state.score),
      over: state.over, won: state.won, keepPlaying: state.keepPlaying };
  }

  // Only these data formats are portable. Each game owns everything else it stores.
  const fields = new Map([
    [favoritesKey, ids => {
      requireValue(Array.isArray(ids) && ids.every(id => typeof id === 'string'));
      return [...new Set(ids.filter(id => gameIds.has(id)))].sort();
    }],
    ['gameState', board2048],
    ['bestScore', counter],
    ['level', counter],
    ['highscores', scores => {
      requireValue(Array.isArray(scores) && scores.every(count));
      return scores.slice().sort((a, b) => b - a).slice(0, 3);
    }],
    ...birdFields.map(key => ['me.save.' + key, counter])
  ]);

  function normalize(source, strict) {
    requireValue(source && typeof source === 'object' && !Array.isArray(source));
    const data = {};
    for (const [key, parse] of fields) {
      if (!Object.hasOwn(source, key)) continue;
      try {
        requireValue(typeof source[key] === 'string');
        data[key] = JSON.stringify(parse(JSON.parse(source[key])));
      } catch (error) {
        if (strict) throw new Error('This save contains unreadable game data.');
      }
    }
    return data;
  }

  function localSave() {
    const data = {};
    for (const key of fields.keys()) {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    }
    return normalize(data, false);
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function updateFavorites() {
    saved = new Set(read(favoritesKey, []));
    catalog();
  }

  function currentProfile() {
    try {
      const profile = JSON.parse(localStorage.getItem(profileKey));
      if (profile && validKey(profile.code) && validRevision(profile.revision)) {
        return { ...profile, base: normalize(profile.base, true) };
      }
    } catch { /* A guest can still play if profile storage is unavailable. */ }
    return null;
  }

  function checkCurrent(expected) {
    const now = currentProfile();
    if (expected?.code !== now?.code || expected?.revision !== now?.revision) {
      throw new Error('Your profile changed in another tab. Try again.');
    }
  }

  function writeLocal(key, value) {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  }

  // Preserve other melonJS games' local fields. Derive Clumsy Bird's register
  // from the three checked numeric values instead of importing a register.
  function birdRegister(data) {
    const old = read('me.save', []);
    const names = Array.isArray(old) ? old.filter(name => !birdFields.includes(name)) : [];
    const entries = names.concat(birdFields.filter(name => Object.hasOwn(data, 'me.save.' + name)));
    return entries.length ? JSON.stringify(entries) : null;
  }

  function remember(code, revision, data, restore = false) {
    const writes = new Map();
    if (restore) {
      for (const key of fields.keys()) writes.set(key, data[key] ?? null);
      writes.set('me.save', birdRegister(data));
    }
    writes.set(profileKey, JSON.stringify({ code, revision, base: data }));
    const previous = new Map();
    try {
      for (const [key, value] of writes) {
        const old = localStorage.getItem(key);
        if (old === value) continue;
        writeLocal(key, value);
        previous.set(key, old);
      }
    } catch {
      for (const [key, old] of [...previous].reverse()) writeLocal(key, old);
      throw new Error('Allow browser storage and free a little space, then try again.');
    }
    if (restore) updateFavorites();
    conflict = false;
  }

  async function exchange(url, method, headers, body, keepalive = false) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url + '?request=' + crypto.randomUUID(), {
        method, headers, body,
        mode: 'cors', credentials: 'omit', cache: 'no-store',
        keepalive, signal: controller.signal
      });
      if (!response.ok) {
        const messages = {
          401: 'Check your private save key and try again.',
          404: 'No profile matches that save key. Check the key and try again.',
          409: 'Another device updated this save.',
          429: 'The save service is busy. Try again shortly.'
        };
        const error = new Error(messages[response.status] || 'The save service is unavailable. Try again shortly.');
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (error.name === 'AbortError' || error instanceof TypeError) {
        throw new Error('Could not reach cloud saves. Your progress is still on this device.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function request(method, { code, revision, data } = {}) {
    const headers = {};
    if (code) headers.Authorization = 'Bearer ' + code;
    if (revision) headers['If-Match'] = revision;
    if (data) headers['Content-Type'] = 'application/json';
    const result = await exchange(endpoint, method, headers, data ? JSON.stringify(data) : undefined, method === 'PUT');
    if (!validRevision(result.revision) || (method === 'POST' && !validKey(result.code))) {
      throw new Error('The save service returned an unreadable response. Try again.');
    }
    if (method === 'GET') result.data = normalize(result.data, true);
    return result;
  }

  // Season files can exceed the normal profile limit and have an independent revision per slot.
  function seasonAccess() {
    const code = currentProfile()?.code;
    if (!code) return null;
    const url = new URL('retro-bowl', endpoint).href;
    const auth = { Authorization: 'Bearer ' + code };
    function slotUrl(slot) {
      if (!Number.isInteger(slot) || slot < 1 || slot > 5) throw new Error('Choose a career slot.');
      return url + '/' + slot;
    }
    return {
      current: () => currentProfile()?.code === code,
      index: () => exchange(url, 'GET', auth),
      load: slot => exchange(slotUrl(slot), 'GET', auth),
      save: (slot, data, revision) => {
        const precondition = revision ? { 'If-Match': revision } : { 'If-None-Match': '*' };
        return exchange(slotUrl(slot), 'PUT', { ...auth, ...precondition, 'Content-Type': 'text/plain;charset=UTF-8' }, data);
      }
    };
  }

  let busy = false;
  let conflict = false;
  let retryAt = 0;
  let nextCheck = 0;
  let needsAttention = false;
  const formButtons = panel.querySelectorAll('#cloud-create, #cloud-login button, #cloud-save, #cloud-load, #cloud-out, #cloud-keep');

  function notice(message, attention = false) {
    if (el('cloud-status').textContent !== message) el('cloud-status').textContent = message;
    needsAttention = attention;
    el('cloud-open').toggleAttribute('data-attention', attention);
    el('cloud-open').title = attention ? message : '';
  }

  function hideKey() {
    el('cloud-key').type = 'password';
    el('cloud-show').textContent = 'Show';
    el('cloud-show').setAttribute('aria-pressed', 'false');
  }

  function render() {
    const profile = currentProfile();
    el('cloud-guest').hidden = Boolean(profile);
    el('cloud-member').hidden = !profile;
    el('cloud-nav-label').textContent = profile ? 'Profile' : 'Sign in';
    el('cloud-keep').hidden = !profile || !conflict;
    for (const button of formButtons) button.disabled = busy;
    if (conflict) el('cloud-save').disabled = true;
    el('cloud-key').value = profile && panel.open ? profile.code.match(/.{5}/g).join('-') : '';
  }

  async function run(work) {
    if (busy) return;
    busy = true;
    render();
    try {
      if (navigator.locks) await navigator.locks.request(profileKey, work);
      else await work();
    } catch (error) {
      retryAt = Date.now() + 20000;
      notice(error.message || 'Cloud saves are unavailable. Try again.', true);
    } finally {
      busy = false;
      render();
    }
  }

  function confirmRestore(local, cloud) {
    return same(local, cloud) || !Object.keys(local).length ||
      window.confirm('Load the cloud save? This replaces favorites and supported game progress on this device.');
  }

  function markConflict() {
    conflict = true;
    notice('Another device has a different save. Load the cloud save or choose to keep this device’s progress.', true);
  }

  async function reconcile(profile) {
    const remote = await request('GET', { code: profile.code });
    checkCurrent(profile);
    const local = localSave();
    if (remote.revision === profile.revision || same(remote.data, local)) {
      remember(profile.code, remote.revision, remote.data);
      if (needsAttention) notice('Connected to cloud saves.');
    } else if (same(local, profile.base) && !el('player').open) {
      remember(profile.code, remote.revision, remote.data, true);
      notice('Loaded the latest progress from your other device.');
    } else {
      markConflict();
    }
  }

  async function sync(checkRemote, manual = false) {
    const profile = currentProfile();
    if (!profile || conflict) return;
    const local = localSave();
    nextCheck = Date.now() + 60000;
    if (same(local, profile.base)) {
      if (checkRemote) await reconcile(profile);
      if (manual && !conflict) notice('Your cloud save is up to date.');
      return;
    }
    let result;
    try {
      result = await request('PUT', { code: profile.code, revision: profile.revision, data: local });
    } catch (error) {
      if (error.status !== 409) throw error;
      await reconcile(profile);
      return;
    }
    checkCurrent(profile);
    remember(profile.code, result.revision, local);
    notice('Progress saved to the cloud.');
  }

  function tick(checkRemote = false) {
    if (busy || conflict || Date.now() < retryAt) return;
    const profile = currentProfile();
    if (!profile) return;
    try {
      if (checkRemote || !same(localSave(), profile.base)) run(() => sync(checkRemote));
    } catch {
      notice('Browser storage is unavailable on this device.', true);
    }
  }

  el('cloud-open').addEventListener('click', () => {
    hideKey();
    panel.showModal();
    render();
    el(currentProfile() ? 'cloud-copy' : 'cloud-create').focus();
    if (currentProfile() && !el('cloud-status').textContent) notice('Signed in. Supported progress saves automatically.');
    tick(true);
  });

  el('cloud-create').addEventListener('click', () => run(async () => {
    checkCurrent(null);
    const data = localSave();
    notice('Creating your profile…');
    const result = await request('POST', { data });
    checkCurrent(null);
    remember(result.code, result.revision, data);
    notice('Profile created. Copy your private save key and keep it somewhere safe.');
  }));

  el('cloud-login').addEventListener('submit', event => {
    event.preventDefault();
    const code = el('cloud-input').value.replace(/[\s-]/g, '').toLowerCase();
    if (!validKey(code)) {
      notice('Enter all 40 letters and numbers of your save key. Dashes and spaces are optional.', true);
      return;
    }
    run(async () => {
      checkCurrent(null);
      notice('Opening your cloud save…');
      const remote = await request('GET', { code });
      checkCurrent(null);
      if (!confirmRestore(localSave(), remote.data)) {
        notice('Sign-in canceled. Your progress is still on this device.');
        return;
      }
      remember(code, remote.revision, remote.data, true);
      el('cloud-input').value = '';
      notice('Signed in. Your cloud save is loaded and ready to play.');
    });
  });

  el('cloud-save').addEventListener('click', () => run(() => sync(true, true)));

  el('cloud-load').addEventListener('click', () => run(async () => {
    const profile = currentProfile();
    if (!profile) return;
    const remote = await request('GET', { code: profile.code });
    checkCurrent(profile);
    if (!confirmRestore(localSave(), remote.data)) return;
    remember(profile.code, remote.revision, remote.data, true);
    notice('Loaded your cloud save.');
  }));

  el('cloud-keep').addEventListener('click', () => run(async () => {
    const profile = currentProfile();
    if (!profile || !conflict) return;
    const remote = await request('GET', { code: profile.code });
    checkCurrent(profile);
    if (!window.confirm('Replace the latest cloud save with the favorites and progress on this device?')) return;
    const local = localSave();
    const result = await request('PUT', { code: profile.code, revision: remote.revision, data: local });
    checkCurrent(profile);
    remember(profile.code, result.revision, local);
    notice('This device’s progress is now your cloud save.');
  }));

  el('cloud-out').addEventListener('click', () => run(() => {
    const profile = currentProfile();
    if (!profile) return;
    const dirty = !same(localSave(), profile.base);
    if (!window.confirm((dirty ? 'Some changes have not reached the cloud. ' : '') +
      'Sign out of this browser? Keep your private save key to sign in again. Local game progress stays here.')) return;
    localStorage.removeItem(profileKey);
    conflict = false;
    hideKey();
    notice('Signed out. You can keep playing on this device.');
  }));

  function revealKey() {
    el('cloud-key').type = 'text';
    el('cloud-show').textContent = 'Hide';
    el('cloud-show').setAttribute('aria-pressed', 'true');
  }

  el('cloud-show').addEventListener('click', () => {
    if (el('cloud-key').type === 'password') revealKey();
    else hideKey();
  });

  el('cloud-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el('cloud-key').value);
      notice('Save key copied. Keep it somewhere private.', conflict);
    } catch {
      revealKey();
      el('cloud-key').focus();
      el('cloud-key').select();
      notice('Select Copy on your device to copy the highlighted key.', conflict);
    }
  });

  panel.addEventListener('close', () => {
    hideKey();
    el('cloud-key').value = '';
    el('cloud-input').value = '';
  });
  window.addEventListener('storage', event => {
    if (event.key === profileKey || event.key === null) {
      conflict = false;
      hideKey();
      notice(currentProfile() ? 'Profile updated in another tab.' : '');
      render();
    }
    if (event.key === favoritesKey || event.key === null) updateFavorites();
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('button[data-fav]')) tick();
  });
  window.addEventListener('online', () => { retryAt = 0; tick(true); });
  window.addEventListener('focus', () => tick(true));
  document.addEventListener('visibilitychange', () => tick(!document.hidden));
  el('player').addEventListener('close', () => setTimeout(() => tick(), 100));
  setInterval(() => { if (!document.hidden) tick(Date.now() >= nextCheck); }, 4000);
  if (typeof setupRetroSeasons === 'function') setupRetroSeasons(seasonAccess, profileKey);
  render();
  tick(true);
})();
