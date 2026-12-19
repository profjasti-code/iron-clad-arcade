const originals = [
  ['2048','2048','Puzzle','gabrielecirulli/2048','Use arrow keys or swipe to merge matching tiles.'],
  ['tetris','Tetris','Puzzle','jakesgordon/javascript-tetris','Press Space to start. Move with the arrow keys and rotate with Up.'],
  ['clumsy','Clumsy Bird','Arcade','ellisonleao/clumsy-bird','Click, tap, or press Space to flap through the gaps.'],
  ['hextris','Hextris','Puzzle','Hextris/hextris','Use Left and Right or tap the sides to rotate the hexagon.'],
  ['breakout','Breakout','Arcade','jakesgordon/javascript-breakout','Press Space to serve. Move the paddle with Left and Right or drag.'],
  ['pacman','Pac-Man','Arcade','daleharvey/pacman','Press N to start and use the arrow keys to steer.']
].map(([id,name,genre,repo,controls])=>({id,name,genre,repo,controls}));
const get=id=>document.getElementById(id);
const games = [...originals, ...guestGames.filter(g=>g.name!=='2048')];
// Snapshot: November 22, 2026. Headline chart positions precede collection positions.
// Each game's best placement across the two sites determines its order.
// Sources: https://poki.com/en/popular and https://www.coolmathgames.com/
// Additional titles: https://www.coolmathgames.com/1-mobile-site-most-popular-games
const chartPositions = {
  "2048": 32,
  "geo-drift-boss": 7,
  "geo-retro-bowl": 8,
  "geo-stickman-hook": 9,
  "geo-monkey-mart": 10,
  "geo-drive-mad": 29,
  "geo-basketball-stars": 32,
  "geo-ragdoll-hit": 55,
  "geo-speed-stars": 80,
  "geo-blacktop-police-chase": 98,
  "geo-run-3": 1,
  "geo-tiny-fishing": 4,
  "geo-cookie-clicker": 8,
  "geo-moto-x3m": 10,
  "geo-60-second-burger-run": 42,
  "geo-parking-fury": 45,
  "geo-moto-x3m-spooky-land": 46,
  "geo-parking-fury-2": 47,
  "geo-block-the-pig": 52
};
const titleOrder = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
const pinnedGameId = 'geo-kour-io';
games.sort((a,b) => {
 if ((a.id === pinnedGameId) !== (b.id === pinnedGameId)) return a.id === pinnedGameId ? -1 : 1;
 const left = chartPositions[a.id] ?? Infinity;
 const right = chartPositions[b.id] ?? Infinity;
 return left === right ? titleOrder.compare(a.name,b.name) : left-right;
});
const genres=[...new Set(games.flatMap(g=>g.tags||[g.genre]))].sort();
get('genre').replaceChildren(...['All genres',...genres].map(label=>new Option(label,label)));
get('summary').textContent = games.length + ' games in the library';
function escapeText(value){return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const heart='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.5 4.8c-2.7-2.2-6.2-1-8.5 1.6C9.7 3.8 6.2 2.6 3.5 4.8c-3 2.5-2.2 6.4.4 9.1l8.1 7.2 8.1-7.2c2.6-2.7 3.4-6.6.4-9.1z"/></svg>';

function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
let saved=new Set(read('quartercade-favorites',[])),page='home';
const prefs=read('quartercade-display',{showClock:true,hours:false});
const gamesPerPage = 24;
let gridPage = 1;

function card(game) {
  const name = escapeText(game.name);
  const status = game.unavailable ? '<small class="availability">Unavailable</small>' : '';
  const label = game.unavailable ? name + ' is unavailable' : 'Play ' + name;
  const art = game.image || 'art/' + game.id + '-cover.webp';
  return `<article class="game-card">
    <button type="button" class="game" data-play="${game.id}" aria-label="${label}" ${game.unavailable ? 'disabled' : ''}>
      <img loading="lazy" decoding="async" src="${art}" alt=""><strong>${name}</strong>${status}
    </button>
    <button type="button" class="fav" aria-label="Favorite ${name}" aria-pressed="${saved.has(game.id)}" data-fav="${game.id}">${heart}</button>
  </article>`;
}

function catalog() {
  if (page !== 'all' && page !== 'saved') return;
  const query = get('query').value.trim().toLowerCase();
  const genre = get('genre').value;
  const list = games.filter(game =>
    (page !== 'saved' || saved.has(game.id)) &&
    (genre === 'All genres' || (game.tags || [game.genre]).includes(genre)) &&
    game.name.toLowerCase().includes(query)
  );
  const pages = Math.max(1, Math.ceil(list.length / gamesPerPage));
  gridPage = Math.max(1, Math.min(gridPage, pages));
  const start = (gridPage - 1) * gamesPerPage;
  const visible = list.slice(start, start + gamesPerPage);
  get('matches').textContent = list.length > gamesPerPage
    ? (start + 1) + '–' + (start + visible.length) + ' of ' + list.length + ' games'
    : list.length + (list.length === 1 ? ' game' : ' games');
  get('grid').innerHTML = visible.length ? visible.map(card).join('') :
    '<p class="empty-grid">' + (page === 'saved' && !saved.size
      ? 'Choose a heart in All Games to save a favorite.' : 'No games match your search.') + '</p>';
  const picker = get('page-number');
  if (picker.options.length !== pages) {
    picker.replaceChildren(...Array.from({ length: pages }, (_, i) => new Option(i + 1, i + 1)));
  }
  picker.value = String(gridPage);
  get('page-total').textContent = 'of ' + pages;
  get('prev-page').disabled = gridPage === 1;
  get('next-page').disabled = gridPage === pages;
  get('pager').hidden = pages === 1;
}

function navigate(next) {
  page = next;
  document.body.dataset.view = page;
  get('home').hidden = page !== 'home';
  get('settings').hidden = page !== 'settings';
  get('catalog').hidden = page !== 'all' && page !== 'saved';
  document.querySelectorAll('.main-nav [data-page]').forEach(button => {
    if (button.dataset.page === (page === 'saved' ? 'all' : page)) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  get('heading').textContent = page === 'saved' ? 'Favorites' : 'All Games';
  const toggle = get('catalog-switch');
  toggle.dataset.page = page === 'saved' ? 'all' : 'saved';
  toggle.innerHTML = page === 'saved' ? 'Browse all games' : '<span aria-hidden="true">♡</span> Favorites';
  get('query').value = '';
  get('genre').value = 'All genres';
  gridPage = 1;
  catalog();
  window.scrollTo(0, 0);
}

function filterGames() {
  gridPage = 1;
  catalog();
}

function goToGamePage(number) {
  gridPage = number;
  catalog();
  get('heading').focus({ preventScroll: true });
  get('catalog').scrollIntoView({ block: 'start' });
}
function clock(){get('clock').hidden=!prefs.showClock;get('clock').textContent=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',hour12:!prefs.hours});}
for(const key of ['showClock','hours']){
 get(key).checked=prefs[key];get(key).onchange=()=>{prefs[key]=get(key).checked;save('quartercade-display',prefs);clock();};
}
clock();setInterval(clock,10000);
get('query').addEventListener('input', filterGames);
get('genre').addEventListener('change', filterGames);
get('prev-page').addEventListener('click', () => goToGamePage(gridPage - 1));
get('next-page').addEventListener('click', () => goToGamePage(gridPage + 1));
get('page-number').addEventListener('change', event => goToGamePage(Number(event.target.value)));
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.play){
  const g=games.find(g=>g.id===b.dataset.play);
  get('title').textContent=g.name;get('control').textContent=g.controls||g.tags.join(' · ');get('frame').title=g.name+' game';
  const url=g.url||'games/'+g.id+'/index.html';
  get('openGame').href=url;
  get('season-open').hidden = g.id !== 'geo-retro-bowl';
  get('player').showModal();get('frame').src=url;

 }else if(b.dataset.fav){
 const id = b.dataset.fav;
 if (saved.has(id)) saved.delete(id); else saved.add(id);
 save('quartercade-favorites', [...saved]);
 catalog();
 const focusTarget = get('grid').querySelector('[data-fav="' + id + '"]') ||
   get('grid').querySelector('[data-fav]') || get('catalog-switch');
 focusTarget.focus({preventScroll:true});
 }else if(b.dataset.page){navigate(b.dataset.page);}
 else if(b.classList.contains('close'))b.closest('dialog').close();
});
get('player').addEventListener('close',()=>get('frame').src='about:blank');
get('frame').addEventListener('load',()=>{if(get('player').open){get('frame').focus();if(get('frame').contentDocument)get('frame').contentWindow.addEventListener('keydown',e=>{if(e.key==='Escape')get('player').close();});}});
navigate('home');
