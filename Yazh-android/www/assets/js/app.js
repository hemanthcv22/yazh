const API = "https://jiosaavn-api-privatecvc2.vercel.app/search/";
const $ = id => document.getElementById(id);
const audio = $("audio");
let results = [], queue = [], playList = [], current = null;
let shown = () => results, tab = "", searchTab = "songs", query = "", page = 1, loading = "", request;
const ICON = "assets/img/icon.svg";
const pick = img => (Array.isArray(img) ? img.at(-1)?.link || img.at(-1)?.url : img) || ICON;
const ARTISTS = ["Anirudh Ravichander", "A.R. Rahman", "Sid Sriram", "Yuvan Shankar Raja", "Arijit Singh", "Shreya Ghoshal", "Taylor Swift", "The Weeknd", "Ed Sheeran", "Harris Jayaraj", "Ilaiyaraaja", "Billie Eilish"];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem("moat-" + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem("moat-" + k, JSON.stringify(v)); } catch {} };
let favs = load("favs", []), recent = load("recent", []), shuffle = false, repeat = false;
queue = load("queue", []);
// Theme
const THEMES = ["system", "dark", "amoled", "light"];
let theme = load("theme", "system");
function applyTheme() {
  const t = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
  document.documentElement.dataset.theme = t;
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--bar").trim();
  $("theme").textContent = "Theme: " + theme;
}
$("theme").onclick = () => { theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]; save("theme", theme); applyTheme(); };
matchMedia("(prefers-color-scheme: light)").onchange = applyTheme;
applyTheme();

// Offline songs: audio is stored in the Cache API and played from a blob URL
let offline = load("offline", []);
const blobUrls = {}, songCache = () => caches.open("yazh-songs");
async function offlineUrl(s) {
  try {
    const r = await (await songCache()).match("/offline/" + s.id);
    if (r) blobUrls[s.id] = URL.createObjectURL(await r.blob());
  } catch {}
}
const syncOffline = s => { $("offline").textContent = offline.some(o => o.id === s?.id) ? "Remove download" : "Save offline"; };
$("offline").onclick = async () => {
  const s = current; if (!s) return;
  if (offline.some(o => o.id === s.id)) {
    await (await songCache()).delete("/offline/" + s.id);
    URL.revokeObjectURL(blobUrls[s.id]); delete blobUrls[s.id];
    offline = offline.filter(o => o.id !== s.id);
  } else {
    $("offline").textContent = "Saving…";
    try {
      const r = await fetch(urlFor(s));
      if (!r.ok) throw 0;
      await (await songCache()).put("/offline/" + s.id, new Response(await r.blob()));
      offline = [s, ...offline]; await offlineUrl(s);
    } catch { $("offline").textContent = "Couldn't save. Try again."; return; }
  }
  save("offline", offline); syncOffline(s);
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

let playlists = load("playlists", []), picking = null;
const savePlaylists = () => save("playlists", playlists);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// API text contains HTML entities; decode without running any markup
const decode = s => new DOMParser().parseFromString(s || "", "text/html").body.textContent;
const toSong = t => ({
  id: t.id, title: decode(t.name), artist: decode(t.primaryArtists),
  image: pick(t.image), year: Number(t.year) || 0,
  seconds: Number(t.duration) || 0, urls: t.downloadUrl || []
});
const urlFor = s => (s.urls[$("bitrate").value] || s.urls[s.urls.length - 1])?.link;

async function api(kind, q, p = 1, limit = 40) {
  const res = await fetch(`${API}${kind}?query=${encodeURIComponent(q)}&limit=${limit}&page=${p}`, { signal: request.signal });
  if (!res.ok) throw new Error(res.status);
  return (await res.json()).data?.results || [];
}
function fail(e, retry) {
  if (e.name === "AbortError") return;
  $("status").textContent = "Couldn't reach the music service. ";
  $("status").append(button("Retry", "Retry", retry));
}
async function songs(text, more = false) {
  const signal = request.signal;
  query = text;
  $("status").textContent = "Loading…";
  $("more").hidden = true;
  try {
    const next = more ? page + 1 : 1;
    const found = (await api("songs", text, next)).map(toSong).filter(s => s.urls.length);
    if (signal.aborted) return;
    if (location.hash === "#new") found.sort((a, b) => b.year - a.year);
    page = next;
    results = more ? results.concat(found) : found;
    refresh();
    $("status").textContent = results.length ? "" : "No songs found. Try another name.";
    $("more").hidden = !found.length;
  } catch (e) { fail(e, () => songs(text, more)); }
}
function card(name, image, href, round) {
  const a = document.createElement("a");
  a.href = href;
  if (round) a.className = "round";
  const img = new Image(); img.src = image; img.alt = ""; img.loading = "lazy";
  img.onerror = () => { img.onerror = null; img.src = ICON; };
  const b = document.createElement("b"); b.textContent = name;
  a.append(img, b);
  return a;
}
const artistCard = (name, image = ICON) => card(name, image, "#artist/" + encodeURIComponent(name), true);
function topArtists() {
  const signal = request.signal;
  ARTISTS.forEach(async name => {
    const c = artistCard(name);
    $("grid").append(c);
    try {
      const [a] = await api("artists", name, 1, 1);
      if (a && !signal.aborted) c.querySelector("img").src = pick(a.image);
    } catch {}
  });
}
async function finder(kind, text) {
  const signal = request.signal;
  $("status").textContent = "Searching…";
  try {
    const found = await api(kind, text, 1, 24);
    if (signal.aborted) return;
    $("status").textContent = found.length ? "" : "Nothing found. Try another name.";
    found.forEach(x => {
      const name = decode(x.name || x.title);
      $("grid").append(kind === "artists" ? artistCard(name, pick(x.image))
        : card(name, pick(x.image), "#album/" + encodeURIComponent(name)));
    });
  } catch (e) { fail(e, () => finder(kind, text)); }
}
function tabs(names, active, onPick) {
  $("tabs").replaceChildren(...names.map(n => {
    const b = button(n, n, () => onPick(n));
    if (n === active) b.className = "on";
    return b;
  }));
}
function render() {
  request?.abort();
  request = new AbortController();
  const [route = "home", arg] = location.hash.slice(1).split("/");
  results = []; shown = () => results;
  ["grid", "list", "tabs"].forEach(i => $(i).replaceChildren());
  $("status").textContent = "";
  $("more").hidden = true;
  $("search").hidden = route !== "search";
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("on", a.hash === "#" + (route === "artist" ? "artists" : route === "album" ? "search" : route === "playlist" ? "library" : route || "home")));
  const title = t => $("heading").textContent = t;
  if (route === "artist" || route === "album") {
    const name = decodeURIComponent(arg || "");
    title(name); songs(name);
  } else if (route === "new") {
    title("New");
    const load = lang => { tabs(["Tamil", "Hindi", "English"], lang, load); request.abort(); request = new AbortController(); songs(`latest ${lang} ${new Date().getFullYear()}`); };
    load("Tamil");
  } else if (route === "artists") {
    title("Top artists"); topArtists();
  } else if (route === "search") {
    title("Search");
    const go = k => {
      searchTab = k;
      request.abort(); request = new AbortController();
      results = []; $("grid").replaceChildren(); $("list").replaceChildren(); $("more").hidden = true; $("status").textContent = "";
      tabs(["songs", "artists", "albums"], k, go);
      const t = $("q").value.trim();
      if (t) k === "songs" ? songs(t) : finder(k, t);
    };
    $("search").onsubmit = e => { e.preventDefault(); go(searchTab); };
    go(searchTab);
  } else if (route === "playlist") {
    const p = playlists.find(x => x.name === decodeURIComponent(arg || ""));
    if (!p) return void (location.hash = "library");
    title(p.name);
    shown = () => p.songs;
    $("tabs").append(button("Delete playlist", "Delete playlist", () => {
      if ($("tabs").textContent !== "Tap again to delete") return void ($("tabs").firstChild.textContent = "Tap again to delete");
      playlists = playlists.filter(x => x !== p); savePlaylists(); tab = "Playlists"; location.hash = "library";
    }));
    refresh();
    if (!p.songs.length) $("status").textContent = "Empty playlist. Tap ≡ on any song to add it.";
  } else if (route === "library") {
    title("Library");
    const open = n => {
      tab = n; tabs(["Favourites", "Downloads", "Playlists", "Queue", "History"], n, open);
      $("grid").replaceChildren(...(n === "Playlists" ? playlists.map(p => card(p.name, p.songs[0]?.image || ICON, "#playlist/" + encodeURIComponent(p.name))) : []));
      shown = () => n === "Queue" ? queue : n === "Downloads" ? offline : n === "History" ? recent : n === "Playlists" ? [] : favs;
      refresh();
      if (n === "Playlists") $("status").textContent = playlists.length ? "" : "No playlists yet. Tap ≡ on a song to create one.";
    };
    open(tab || "Favourites");
  } else {
    title("Home");
    recent.slice(0, 6).forEach(s => {
      const c = card(s.title, s.image, "#home");
      c.onclick = e => { e.preventDefault(); play(s, recent); };
      $("grid").append(c);
    });
    songs("tamil hits");
  }
}

function button(text, label, onClick) {
  const b = document.createElement("button");
  b.textContent = text;
  b.setAttribute("aria-label", label);
  b.onclick = onClick;
  return b;
}

function row(song, list) {
  const li = document.createElement("li");
  if (song.id === current?.id) li.className = "playing";
  const img = new Image(); img.src = song.image; img.alt = ""; img.loading = "lazy";
  img.onerror = () => { img.onerror = null; img.src = ICON; };
  const main = button("", "Play " + song.title, () => play(song, list));
  main.className = "song";
  const b = document.createElement("b"), span = document.createElement("span");
  b.textContent = song.title; span.textContent = song.artist;
  main.append(b, span);
  const time = document.createElement("time");
  time.textContent = clock(song.seconds);
  const liked = favs.some(f => f.id === song.id);
  const [route, arg] = location.hash.slice(1).split("/");
  const own = route === "playlist" && playlists.find(p => p.name === decodeURIComponent(arg));
  li.append(img, main, time,
    button(liked ? "♥" : "♡", liked ? "Remove from favourites" : "Add to favourites", e => {
      favs = liked ? favs.filter(f => f.id !== song.id) : [...favs, song];
      save("favs", favs);
      refresh();
    }),
    shown() === queue
      ? button("✕", "Remove from queue", () => { queue.splice(queue.indexOf(song), 1); save("queue", queue); refresh(); })
      : button("＋", "Add to queue", () => { queue.push(song); save("queue", queue); $("status").textContent = "Added to queue: " + song.title; }),
    own ? button("−", "Remove from playlist", () => { own.songs.splice(own.songs.findIndex(s => s.id === song.id), 1); savePlaylists(); refresh(); })
      : button("≡", "Add to playlist", () => pickFor(song)));
  return li;
}

function pickFor(song) {
  picking = song;
  $("choices").replaceChildren(...playlists.map(p => button(p.name, "Add to " + p.name, () => addTo(p))));
  $("picker").showModal();
}
function addTo(p) {
  if (!p.songs.some(s => s.id === picking.id)) p.songs.push(picking);
  savePlaylists();
  $("picker").close();
  $("status").textContent = "Added to " + p.name;
}
$("cancel").onclick = () => $("picker").close();
$("create").onsubmit = e => {
  e.preventDefault();
  const name = $("pname").value.trim();
  if (!name) return;
  let p = playlists.find(x => x.name === name);
  if (!p) playlists.push(p = { name, songs: [] });
  $("pname").value = "";
  addTo(p);
};
const full = on => { document.querySelector("footer").classList.toggle("full", on && !!current); };
$("art").onclick = $("now").onclick = () => full(true);
$("close").onclick = () => full(false);
$("addto").onclick = () => current && pickFor(current);
addEventListener("keydown", e => { if (e.key === "Escape") full(false); });
addEventListener("hashchange", () => full(false));
audio.addEventListener("play", () => { document.body.classList.add("playing"); if (navigator.mediaSession) navigator.mediaSession.playbackState = "playing"; });
audio.addEventListener("pause", () => { document.body.classList.remove("playing"); if (navigator.mediaSession) navigator.mediaSession.playbackState = "paused"; });
function refresh() {
  const list = shown();
  $("list").replaceChildren(...list.map(s => row(s, list)));
  if (location.hash === "#library") $("status").textContent = list.length ? "" : "Nothing here yet. Play a song, or tap ♡ or ＋.";
}

function play(song, list, at = 0, auto = true) {
  if (list === queue) { queue.splice(queue.indexOf(song), 1); save("queue", queue); }
  else if (list) playList = [...list];
  current = song;
  audio.src = blobUrls[song.id] || urlFor(song);
  syncOffline(song);
  audio.currentTime = at;
  if (auto) {
    audio.play().catch(() => {});
    recent = [song, ...recent.filter(s => s.id !== song.id)].slice(0, 30);
    save("recent", recent);
  }
  save("last", { song, at });
  if ("mediaSession" in navigator)
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, artwork: [{ src: song.image }] });
  $("title").textContent = song.title;
  $("artist").textContent = song.artist;
  $("art").src = song.image;
  document.title = `${song.title} - Yazh`;
  refresh();
}

function step(dir) {
  if (dir > 0 && queue.length) return play(queue[0], queue);
  const i = playList.findIndex(s => s.id === current?.id);
  let n = i + dir;
  if (shuffle && dir > 0 && playList.length > 1)
    n = (i + 1 + Math.floor(Math.random() * (playList.length - 1))) % playList.length;
  if (playList[n]) play(playList[n]);
}

$("more").onclick = () => songs(query, true);
$("next").onclick = () => step(1);
$("prev").onclick = () => step(-1);
const toggle = () => {
  if (!current) return;
  audio.paused ? audio.play().catch(() => {}) : audio.pause();
};
const skip = s => { if (current) audio.currentTime = Math.max(0, audio.currentTime + s); };
$("toggle").onclick = toggle;
audio.onplay = audio.onpause = () => $("toggle").textContent = audio.paused ? "▶" : "⏸";
audio.onended = () => repeat ? play(current) : step(1);
audio.onerror = () => $("status").textContent = "This song couldn't be played. Try another quality or song.";
audio.onloadedmetadata = () => $("total").textContent = clock(audio.duration);
let saved = 0;
audio.ontimeupdate = () => {
  $("elapsed").textContent = clock(audio.currentTime);
  if (audio.duration && navigator.mediaSession?.setPositionState) try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: audio.currentTime, playbackRate: 1 }); } catch {}
  $("seek").value = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
  if (current && Date.now() - saved > 3000) { saved = Date.now(); save("last", { song: current, at: audio.currentTime }); }
};
$("seek").oninput = e => { if (audio.duration) audio.currentTime = e.target.value / 100 * audio.duration; };
$("volume").oninput = e => { audio.volume = e.target.value; save("volume", audio.volume); };
$("volume").value = audio.volume = load("volume", 1);
$("shuffle").onclick = e => e.target.setAttribute("aria-pressed", shuffle = !shuffle);
$("repeat").onclick = e => e.target.setAttribute("aria-pressed", repeat = !repeat);
document.onkeydown = e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input,select,button,summary,a")) return;
  const act = { " ": toggle, ArrowLeft: () => skip(-10), ArrowRight: () => skip(10), n: () => step(1), p: () => step(-1) }[e.key];
  if (act) { e.preventDefault(); act(); }
};
if ("mediaSession" in navigator)
  Object.entries({ play: () => audio.play(), pause: () => audio.pause(), seekbackward: () => skip(-10), seekforward: () => skip(10), seekto: d => { audio.currentTime = d.seekTime; }, previoustrack: () => step(-1), nexttrack: () => step(1) })
    .forEach(([k, f]) => navigator.mediaSession.setActionHandler(k, f));
syncOffline(null);
$("bitrate").value = load("bitrate", "3");
$("bitrate").onchange = () => {
  save("bitrate", $("bitrate").value);
  if (!current) return;
  const paused = audio.paused, at = audio.currentTime;
  play(current, null, at);
  if (paused) audio.pause();
};
const last = load("last", null);
offline.forEach(offlineUrl);
if (last) play(last.song, null, last.at, false);
onhashchange = render;
render();
