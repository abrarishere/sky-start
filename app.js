const $ = (id) => document.getElementById(id);

// Try to place the cursor in Sky Start search when a new tab opens.
requestAnimationFrame(() => $("q").focus({ preventScroll: true }));
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

let favs = load(
  "sp-favs",
  [
    ["GitHub", "https://github.com/"],
    ["YouTube", "https://youtube.com/"],
    ["Discord", "https://discord.com/app"],
    ["Gmail", "https://mail.google.com/"],
    ["ChatGPT", "https://chatgpt.com/"],
  ].map(([name, url]) => ({ name, url })),
);
if (favs.length > 10) favs = favs.slice(0, 10);
save("sp-favs", favs);
let browser = { freq: [], recent: [], closed: [], open: [] };
let tasks = load("sp-tasks", []);
let tab = load("sp-tab2", "freq");

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function ago(t) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  if (m < 1440) return Math.floor(m / 60) + " h ago";
  return Math.floor(m / 1440) + " d ago";
}

const KEYS = "qwertasdfg";
let page = 0;
const isFav = (s) => favs.some((f) => f.url === s.url);
const icon = (s) =>
  el("img", { alt: "", src: "/_favicon/?size=64&pageUrl=" + encodeURIComponent(s.url) });

function visit(s, newTab) {
  if (s.id !== undefined) {
    chrome.tabs.update(s.id, { active: true });
    chrome.windows.update(s.windowId, { focused: true });
  } else if (newTab) window.open(s.url, "_blank", "noopener");
  else location.href = s.url;
}

function pin(s) {
  const i = favs.findIndex((f) => f.url === s.url);
  if (i >= 0) favs.splice(i, 1);
  else if (favs.length < 10) favs.push({ name: s.name, url: s.url });
  else {
    $("status").textContent = "Favourites is full. Remove one before adding another.";
    return;
  }
  save("sp-favs", favs);
  render();
}

let shown = [];
function render() {
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
  const sites = tab === "fav" ? favs : browser[tab] || [];
  const pages = Math.max(1, Math.ceil(sites.length / 10));
  page %= pages;
  shown = sites.slice(page * 10, page * 10 + 10);
  $("more").hidden = pages < 2;
  $("more").textContent = `Page ${page + 1} of ${pages}, show next`;
  $("list").replaceChildren(
    ...Array.from(KEYS, (k, i) => {
      const s = shown[i];
      const li = el("li");
      if (!s) return li;
      li.className = "full";
      if (tab === "fav") { li.draggable = true; li.dataset.index = String(page * 10 + i); }
      const a = el("a", { href: s.url, title: s.name + "\n" + s.url }, icon(s),
        el("span", { textContent: s.name }),
        el("small", { textContent: s.last && /recent|closed/.test(tab) ? ago(s.last) : "" }));
      a.onclick = (e) => {
        if (s.id !== undefined) {
          e.preventDefault();
          visit(s);
        }
      };
      const label = (isFav(s) ? "Remove from favourites: " : "Add to favourites: ") + s.name;
      li.append(a, el("button", { className: "pin", textContent: isFav(s) ? "★" : "☆",
        title: label, ariaLabel: label, onclick: () => pin(s) }));
      return li;
    }),
  );
  $("add").hidden = tab !== "fav";
  if (tab === "fav") {
    let dragging = -1;
    const list = $("list");
    list.ondragstart = (e) => {
      const item = e.target.closest("li[draggable=true]");
      if (!item) return;
      dragging = Number(item.dataset.index);
      item.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
    };
    list.ondragover = (e) => {
      const item = e.target.closest("li[draggable=true]");
      if (!item || dragging < 0) return;
      e.preventDefault();
      list.querySelectorAll(".drop-target").forEach((x) => x.classList.remove("drop-target"));
      item.classList.add("drop-target");
    };
    list.ondrop = (e) => {
      const item = e.target.closest("li[draggable=true]");
      if (!item || dragging < 0) return;
      e.preventDefault();
      const target = Number(item.dataset.index);
      const [moved] = favs.splice(dragging, 1);
      favs.splice(target, 0, moved);
      save("sp-favs", favs);
      dragging = -1;
      render();
    };
    list.ondragend = () => { dragging = -1; render(); };
  }
  $("list").onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    const links = [...$("list").querySelectorAll("li.full a")];
    const current = links.indexOf(document.activeElement);
    if (current < 0) return;
    const columns = getComputedStyle($("list")).gridTemplateColumns.split(" ").length;
    const delta = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" ? -columns : columns;
    const next = links[current + delta];
    if (next) { e.preventDefault(); next.focus(); }
  };
}

function choose(name) {
  tab = name;
  page = 0;
  save("sp-tab2", tab);
  render();
}
document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => choose(b.dataset.tab)));
$("more").onclick = () => {
  page++;
  render();
};

$("add").onsubmit = (e) => {
  e.preventDefault();
  let url = $("url").value.trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  const name = $("name").value.trim();
  if (!name) return;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) throw new Error("Invalid URL");
    url = parsed.href;
  } catch {
    $("status").textContent = "Enter a valid website address.";
    return;
  }
  if (favs.some((site) => site.url === url)) {
    $("status").textContent = "That site is already in your favourites.";
    return;
  }
  if (favs.length >= 10) {
    $("status").textContent = "Favourites is full. Remove one before adding another.";
    return;
  }
  $("status").textContent = "";
  favs.push({ name, url });
  save("sp-favs", favs);
  e.target.reset();
  render();
};

let hits = [],
  sel = -1;
function drawHits() {
  $("hits").replaceChildren(
    ...hits.map((s, i) =>
      el("li", { className: i === sel ? "on" : "", onmousedown(e) { e.preventDefault(); visit(s); } },
        icon(s), el("span", { textContent: s.name }),
        el("small", { textContent: s.id !== undefined ? "Switch to tab" : new URL(s.url).hostname })),
    ),
  );
}
function find() {
  const q = $("q").value.trim().toLowerCase();
  const seen = new Set();
  hits = !q ? [] : [...browser.open, ...favs, ...browser.freq, ...browser.recent, ...browser.closed]
    .filter((s) => (s.name + " " + s.url).toLowerCase().includes(q) && !seen.has(s.url) && seen.add(s.url))
    .slice(0, 6);
  sel = hits.length && hits[0].name.toLowerCase().startsWith(q) ? 0 : -1;
  drawHits();
}
$("q").oninput = find;
$("q").onblur = () => $("hits").replaceChildren();
$("q").onfocus = find;
$("q").onkeydown = (e) => {
  if (e.key === "Escape") $("q").blur();
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const n = hits.length + 1;
  sel = ((sel + 1 + (e.key === "ArrowDown" ? 1 : n - 1)) % n) - 1;
  drawHits();
};

$("search").onsubmit = (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (!q) return;
  if (hits[sel]) return visit(hits[sel]);
  const engines = {
    yt: "https://www.youtube.com/results?search_query=",
    gh: "https://github.com/search?q=",
    w: "https://en.wikipedia.org/w/index.php?search=",
  };
  const [key, ...rest] = q.split(" ");
  if (engines[key] && rest.length)
    location.href = engines[key] + encodeURIComponent(rest.join(" "));
  else if (/^(https?:\/\/\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?)$/i.test(q))
    location.href = /^http/i.test(q) ? q : "https://" + q;
  else location.href = "https://duckduckgo.com/?q=" + encodeURIComponent(q);
};

function renderTasks() {
  $("tasks").replaceChildren(
    ...tasks.map((t, i) =>
      el(
        "li",
        {},
        el("input", {
          type: "checkbox",
          checked: t.done,
          ariaLabel: "Done: " + t.text,
          onchange() {
            t.done = this.checked;
            save("sp-tasks", tasks);
          },
        }),
        el("span", { textContent: t.text }),
        el("button", {
          textContent: "✕",
          ariaLabel: "Delete task",
          onclick() {
            tasks.splice(i, 1);
            save("sp-tasks", tasks);
            renderTasks();
          },
        }),
      ),
    ),
  );
}
$("taskform").onsubmit = (e) => {
  e.preventDefault();
  const text = $("task").value.trim();
  if (!text) return;
  tasks.push({ text, done: false });
  save("sp-tasks", tasks);
  e.target.reset();
  renderTasks();
};

// hour, zenith, middle, horizon, star strength
const SKY = [
  [0, "#03040f", "#0a0f2c", "#1c2552", 1],
  [5, "#0b0c28", "#282257", "#6a3f6c", 0.8],
  [7, "#1d2a5e", "#70558a", "#d98968", 0.15],
  [12, "#0c2a5e", "#1f558f", "#4f8dbd", 0],
  [17, "#14316a", "#4a5c93", "#c28a72", 0],
  [19, "#171448", "#642c65", "#d1603f", 0.35],
  [21, "#070920", "#161646", "#3d2a5c", 0.85],
  [24, "#03040f", "#0a0f2c", "#1c2552", 1],
];
const mix = (a, b, p) =>
  "#" +
  [1, 3, 5]
    .map((i) =>
      Math.round(
        parseInt(a.slice(i, i + 2), 16) * (1 - p) +
          parseInt(b.slice(i, i + 2), 16) * p,
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
// the sun crosses from 06:00 to 18:00, then the moon takes the same path
const arcPoint = (p) => [5 + p * 90, 74 - Math.sin(Math.PI * p) * 66];

function paint(h) {
  const n = SKY.findIndex((k) => k[0] > h),
    a = SKY[n - 1],
    b = SKY[n],
    p = (h - a[0]) / (b[0] - a[0]);
  const root = document.documentElement.style;
  document.body.dataset.dayphase = h >= 5 && h < 7 ? "dawn"
    : h >= 7 && h < 17 ? "day"
      : h >= 17 && h < 20 ? "dusk" : "night";
  ["--top", "--mid", "--low"].forEach((v, i) =>
    root.setProperty(v, mix(a[i + 1], b[i + 1], p)),
  );
  root.setProperty("--night", a[4] + (b[4] - a[4]) * p);
  const [x, y] = arcPoint(((h + 18) % 12) / 12);
  const orb = $("orb");
  orb.style.left = x + "%";
  orb.style.top = y + "%";
  orb.className = h >= 6 && h < 18 ? "" : "moon";
}
$("arc").setAttribute(
  "d",
  "M" +
    Array.from({ length: 61 }, (_, i) => arcPoint(i / 60).join(" ")).join("L"),
);
$("stars").innerHTML = Array.from(
  { length: 150 },
  (_, i) =>
    `<circle cx="${(i * 61.803) % 100}%" cy="${(i * i * 7.31) % 72}%" r="${i % 11 ? 0.7 : 1.4}" opacity="${0.25 + (i % 7) / 10}"/>`,
).join("");

function sky() {
  const now = new Date(),
    h = now.getHours() + now.getMinutes() / 60;
  $("time").textContent = now.toLocaleTimeString("en-pk", {
    hour: "2-digit",
    minute: "2-digit",
  });
  paint(h);
  $("date").textContent = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

sky();
render();
renderTasks();
setInterval(sky, 30e3);
// refresh counts when coming back with the Back button
addEventListener("pageshow", () => {
  $("q").value = "";
  render();
});

const web = (x) => /^https?:/.test(x.url || "");
const site = (x) => ({ name: x.title || new URL(x.url).hostname, url: x.url });

async function readBrowser() {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const [topSites, month, today, closed, open] = await Promise.all([
    chrome.topSites.get(),
    chrome.history.search({
      text: "",
      startTime: Date.now() - 30 * 864e5,
      maxResults: 5000,
    }),
    chrome.history.search({ text: "", startTime: midnight, maxResults: 5000 }),
    chrome.sessions.getRecentlyClosed(),
    chrome.tabs.query({}),
  ]);
  const pages = month.filter(web);
  const entry = (x) => ({
    ...site(x),
    count: x.visitCount,
    last: x.lastVisitTime,
  });
  browser = {
    freq: topSites.filter(web).map(site),
    recent: [...pages]
      .sort((a, b) => b.lastVisitTime - a.lastVisitTime)
      .slice(0, 10)
      .map(entry),
    closed: closed
      .flatMap((c) =>
        (c.tab ? [c.tab] : c.window.tabs).map((t) => ({
          ...t,
          when: c.lastModified * 1000,
        })),
      )
      .filter(web)
      .slice(0, 10)
      .map((t) => ({ ...site(t), last: t.when })),
    open: open
      .filter(web)
      .map((t) => ({ ...site(t), id: t.id, windowId: t.windowId })),
  };
  let added = false;
  for (const s of browser.freq) {
    if (!isFav(s)) {
      if (favs.length >= 10) break;
      favs.push({ name: s.name, url: s.url });
      added = true;
    }
  }
  if (added) save("sp-favs", favs);
  const hosts = {};
  today.filter(web).forEach((x) => {
    const h = new URL(x.url).hostname.replace(/^www\./, "");
    hosts[h] = (hosts[h] || 0) + 1;
  });
  const top = Object.entries(hosts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  $("stats").textContent =
    `Today: ${today.filter(web).length} pages on ${Object.keys(hosts).length} sites. ${open.length} tabs open.` +
    (top.length ? ` Most on ${top[0][0]}.` : "");
  render();
}
const refresh = () =>
  readBrowser().catch(
    () =>
      ($("stats").textContent =
        "Couldn’t read browser data. Reload the extension and check its permissions."),
  );
refresh();
addEventListener("focus", refresh);
addEventListener("pageshow", refresh);

addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, select, textarea")) return;
  if ($("help").open) return;
  if (e.key === "?") {
    e.preventDefault();
    $("help").showModal();
    $("help-close").focus();
    return;
  }
  const k = e.key.toLowerCase();
  const s = shown[KEYS.indexOf(k)];
  const t = document.querySelectorAll("[data-tab]")[k - 1];
  if (k === "/") $("q").focus();
  else if (t) choose(t.dataset.tab);
  else if (k === "h" || k === "l") {
    const tabs = [...document.querySelectorAll("[data-tab]")];
    const at = tabs.findIndex((button) => button.dataset.tab === tab);
    const next = (at + (k === "l" ? 1 : tabs.length - 1)) % tabs.length;
    choose(tabs[next].dataset.tab);
  } else if (k === "j" || k === "k") {
    const links = [...$("list").querySelectorAll("li.full a")];
    if (!links.length) return;
    const at = links.indexOf(document.activeElement);
    const next = at < 0
      ? (k === "j" ? 0 : links.length - 1)
      : (at + (k === "j" ? 1 : links.length - 1)) % links.length;
    links[next].focus();
  }
  else if (k.length === 1 && KEYS.includes(k) && s) visit(s, e.shiftKey);
  else return;
  e.preventDefault();
});
$("help-close").onclick = () => $("help").close();
