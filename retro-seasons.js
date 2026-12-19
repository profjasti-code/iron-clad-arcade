// The embedded game owns its browser storage. Import and export only player-selected career data.
function setupRetroSeasons(getAccess, profileKey) {
  'use strict';
  const el = id => document.getElementById(id);
  const panel = el('season-panel');
  const picker = el('season-slot');
  const file = el('season-file');
  const input = el('season-text');
  const status = el('season-status');
  const limit = 4 * 1024 * 1024;
  const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let session = null;
  let slots = new Map();
  let busy = false;
  let loaded = false;

  function selected() { return Number(picker.value); }
  function gameFile(slot) { return 'savedata' + (slot === 1 ? '' : slot) + '.ini'; }

  function describe(entry) {
    const progress = [entry.year && 'Year ' + entry.year, entry.week && 'Week ' + entry.week].filter(Boolean);
    return [...progress, 'Backed up ' + formatter.format(new Date(entry.updatedAt))].join(' · ');
  }

  function render() {
    el('season-guest').hidden = Boolean(session);
    el('season-tools').hidden = !session;
    picker.disabled = busy || !loaded;
    const entry = slots.get(selected());
    for (const option of picker.options) {
      const info = slots.get(Number(option.value));
      option.textContent = 'Slot ' + option.value + (loaded ? (info ? ' · Saved' : ' · Empty') : '');
    }
    el('season-summary').textContent = loaded ? (entry ? describe(entry) : 'This cloud slot is empty.') : '';
    el('season-retrieve').hidden = !(loaded && entry);
    el('season-refresh').hidden = loaded || busy;
    for (const id of ['season-copy', 'season-download', 'season-upload']) el(id).disabled = busy || !loaded;
    file.disabled = input.disabled = busy;
  }

  function forgetOutput() {
    el('season-copy-fallback').hidden = true;
    el('season-output').value = '';
  }

  function finishAccess() {
    session = null;
    slots = new Map();
    loaded = false;
    busy = false;
    status.textContent = '';
    file.value = input.value = '';
    forgetOutput();
  }

  function stillActive(access) { return session === access && panel.open && access.current(); }

  async function fetchIndex(access) {
    const result = await access.index();
    if (!stillActive(access)) return;
    if (!Array.isArray(result.slots) || result.slots.some(s => !Number.isInteger(s.slot) || s.slot < 1 ||
        s.slot > 5 || !/^[0-9a-f]{32}$/.test(s.revision) || !Number.isFinite(Date.parse(s.updatedAt)))) {
      throw new Error('The season list could not be read. Try again.');
    }
    slots = new Map(result.slots.map(slot => [slot.slot, slot]));
    loaded = true;
  }

  async function work(action) {
    const access = session;
    if (busy || !access || !stillActive(access)) return;
    busy = true;
    render();
    try {
      await action(access);
    } catch (error) {
      if (!stillActive(access)) return;
      if (error.status === 409) {
        loaded = false;
        try { await fetchIndex(access); } catch { /* Retry reloads the slot list. */ }
        status.textContent = 'Another device changed this slot. Your input is still here. Review the latest backup before replacing it.';
      } else {
        const messages = { 400: 'Choose a Retro Bowl career .ini file or paste its complete save data.',
          413: 'This career is larger than the 4 MiB backup limit.' };
        status.textContent = messages[error.status] || error.message || 'Could not reach season backups. Try again.';
      }
    } finally {
      if (session === access) {
        busy = false;
        render();
      }
    }
  }

  function refresh() {
    // The ordinary arcade autosave also changes the profile record. Retain a draft for the same account.
    if (session && session.current()) return;
    finishAccess();
    session = getAccess();
    render();
    if (!session) return;
    work(async access => {
      status.textContent = 'Checking cloud slots…';
      await fetchIndex(access);
      if (stillActive(access)) status.textContent = '';
    });
  }

  el('season-open').addEventListener('click', () => {
    panel.showModal();
    refresh();
  });
  // Keep the current game open while the browser's storage editor shows the previous origin.
  el('season-legacy').addEventListener('click', () => {
    const note = el('season-legacy-note');
    if (!note.hidden) return;
    const previous = document.createElement('iframe');
    previous.title = 'Previous Retro Bowl save location';
    previous.hidden = true;
    previous.sandbox.add('allow-same-origin');
    previous.referrerPolicy = 'no-referrer';
    previous.src = 'https://geodmeeeeee.github.io/crabfish/Retro%20Bowl/';
    note.after(previous);
    note.hidden = false;
    el('season-legacy').setAttribute('aria-expanded', 'true');
    panel.addEventListener('close', () => {
      previous.remove();
      note.hidden = true;
      el('season-legacy').setAttribute('aria-expanded', 'false');
    }, { once: true });
  });
  el('season-sign-in').addEventListener('click', () => el('cloud-open').click());
  el('cloud-panel').addEventListener('close', () => { if (panel.open) refresh(); });
  window.addEventListener('storage', event => {
    if (panel.open && (event.key === profileKey || event.key === null)) refresh();
  });
  panel.addEventListener('close', finishAccess);
  picker.addEventListener('change', () => {
    forgetOutput();
    status.textContent = '';
    render();
  });
  file.addEventListener('change', () => { if (file.files.length) input.value = ''; });
  input.addEventListener('input', () => { if (input.value) file.value = ''; });
  el('season-refresh').addEventListener('click', () => work(async access => {
    await fetchIndex(access);
    if (stillActive(access)) status.textContent = '';
  }));

  el('season-upload').addEventListener('click', () => work(async access => {
    const slot = selected();
    const source = file.files[0];
    if (source && source.size > limit) throw new Error('Choose a season file of 4 MiB or less.');
    const data = source ? await source.text() : input.value;
    if (!data || !/^\uFEFF?[ \t]*\[savegame\][ \t]*$/im.test(data) || data.includes('\0')) {
      throw new Error('Choose a Retro Bowl .ini file or paste the entire career value, including [savegame].');
    }
    if (new Blob([data]).size > limit) throw new Error('Choose a season file of 4 MiB or less.');
    const entry = slots.get(slot);
    if (!stillActive(access) || (entry && !window.confirm('Replace the existing cloud backup in slot ' + slot + '?'))) return;
    status.textContent = 'Backing up your season…';
    const result = await access.save(slot, data, entry?.revision);
    if (!stillActive(access)) return;
    slots.set(slot, { slot, ...result });
    status.textContent = 'Season backed up to cloud slot ' + slot + '.';
    file.value = input.value = '';
    forgetOutput();
  }));

  async function retrieve(access, copy) {
    const slot = selected();
    const result = await access.load(slot);
    if (!stillActive(access)) return;
    if (typeof result.data !== 'string') throw new Error('Could not read this backup. Try again.');
    if (copy) {
      try {
        await navigator.clipboard.writeText(result.data);
        if (stillActive(access)) status.textContent = 'Season copied. Paste it into the game slot on this device.';
      } catch {
        if (!stillActive(access)) return;
        el('season-copy-fallback').hidden = false;
        el('season-output').value = result.data;
        el('season-output').focus();
        el('season-output').select();
        status.textContent = 'Use Copy on the selected text to transfer your season.';
      }
      return;
    }
    const url = URL.createObjectURL(new Blob([result.data], { type: 'text/plain;charset=UTF-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = gameFile(slot);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = 'Downloaded the season from cloud slot ' + slot + '.';
  }
  el('season-copy').addEventListener('click', () => work(access => retrieve(access, true)));
  el('season-download').addEventListener('click', () => work(access => retrieve(access, false)));
}
