(() => {
  const toggle = document.querySelector('#holiday');
  const key = 'iron-clad.christmas';
  try { toggle.checked = localStorage.getItem(key) !== 'off'; } catch {}
  const snow = document.createElement('div');
  snow.className = 'snow';
  snow.setAttribute('aria-hidden', 'true');
  document.body.prepend(snow);
  const lights = document.createElement('div');
  lights.className = 'lights';
  lights.setAttribute('aria-hidden', 'true');
  document.querySelector('.toolbar').after(lights);

  function decorate() {
    const enabled = toggle.checked && new Date().getMonth() === 11;
    document.documentElement.classList.toggle('christmas', enabled);
    if (!enabled || lights.childElementCount) return;
    for (let i = 0; i < 9; i++) {
      const bulb = document.createElement('i');
      bulb.style.setProperty('--speed', (1.8 + i * 0.21) + 's');
      lights.append(bulb);
    }
    for (let i = 0; i < 3; i++) {
      const layer = document.createElement('div');
      const flakes = Array.from({length: 48}, () =>
        Math.random()*100 + 'vw ' + Math.random()*100 + 'vh 0 currentColor');
      layer.style.boxShadow = flakes.join(',');
      snow.append(layer, layer.cloneNode());
    }
  }
  toggle.addEventListener('change', () => {
    try { localStorage.setItem(key, toggle.checked ? 'on' : 'off'); } catch {}
    decorate();
  });
  document.addEventListener('visibilitychange', decorate);
  decorate();
})();
