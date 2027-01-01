const $ = (id) => document.getElementById(id);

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

const featureDefaults = {
  weather: true,
  news: true,
  skyEffects: true,
  launchPad: true,
  tasks: true,
};
const savedFeatures = load("sp-dashboard-features", {});
const dashboardFeatures = Object.fromEntries(
  Object.entries(featureDefaults).map(([name, fallback]) => [
    name,
    typeof savedFeatures[name] === "boolean" ? savedFeatures[name] : fallback,
  ]),
);
function dashboardFeatureEnabled(name) {
  return dashboardFeatures[name] === true;
}
function applyDashboardFeatures() {
  $("weather").hidden = !dashboardFeatureEnabled("weather");
  $("news-section").hidden = !dashboardFeatureEnabled("news");
  $("launch-pad-panel").hidden = !dashboardFeatureEnabled("launchPad");
  $("tasks-panel").hidden = !dashboardFeatureEnabled("tasks");
  document.body.classList.toggle(
    "sky-effects-off",
    !dashboardFeatureEnabled("skyEffects"),
  );
  for (const [name, inputId] of Object.entries({
    weather: "feature-weather",
    news: "feature-news",
    skyEffects: "feature-sky-effects",
    launchPad: "feature-launch-pad",
    tasks: "feature-tasks",
  })) {
    $(inputId).checked = dashboardFeatureEnabled(name);
  }
}
function setDashboardFeature(name, enabled) {
  const next = { ...dashboardFeatures, [name]: enabled };
  try {
    localStorage.setItem("sp-dashboard-features", JSON.stringify(next));
  } catch {
    $("features-status").textContent =
      "Could not save this setting. Your previous preference is unchanged.";
    applyDashboardFeatures();
    return;
  }
  dashboardFeatures[name] = enabled;
  applyDashboardFeatures();
  const label =
    name === "skyEffects"
      ? "Weather effects"
      : name === "launchPad"
        ? "Launch pad"
        : name[0].toUpperCase() + name.slice(1);
  $("features-status").textContent = `${label} ${enabled ? "enabled" : "disabled"}.`;
  dispatchEvent(
    new CustomEvent("dashboardfeaturechange", {
      detail: { name, enabled },
    }),
  );
}

let favs = load(
  "sp-favs",
  [
    ["GitHub", "https://github.com/"],
    ["YouTube", "https://youtube.com/"],
    ["Discord", "https://discord.com/app"],
    ["ChatGPT", "https://chatgpt.com/"],
  ].map(([name, url]) => ({ name, url })),
);
if (favs.length > 10) favs = favs.slice(0, 10);
save("sp-favs", favs);
let browser = { freq: [], recent: [], closed: [], open: [] };
let tasks = load("sp-tasks", []);
let tab = load("sp-tab2", "freq");
const defaultSearchShortcuts = [
  {
    name: "Google",
    key: "g",
    template: "https://www.google.com/search?q={query}",
  },
  {
    name: "GitHub",
    key: "gh",
    template: "https://github.com/search?q={query}",
  },
  {
    name: "YouTube",
    key: "yt",
    template: "https://www.youtube.com/results?search_query={query}",
  },
  {
    name: "Maps",
    key: "maps",
    template: "https://www.google.com/maps/search/?api=1&query={query}",
  },
  {
    name: "Wikipedia",
    key: "w",
    template: "https://en.wikipedia.org/w/index.php?search={query}",
  },
];
const savedSearchShortcuts = load("sp-search-shortcuts", null);
let searchShortcuts = (
  Array.isArray(savedSearchShortcuts)
    ? savedSearchShortcuts
    : defaultSearchShortcuts
)
  .filter(
    (item) =>
      item &&
      typeof item.name === "string" &&
      typeof item.key === "string" &&
      typeof item.template === "string" &&
      item.template.includes("{query}"),
  )
  .map((item) => ({ ...item, key: item.key.toLowerCase() }));
const shortcutFor = (key) =>
  searchShortcuts.find((item) => item.key === key.toLowerCase());
function shortcutUrl(shortcut, query) {
  if (shortcut.key === "gh" && /^([\w.-]+\/){1}[\w.-]+$/.test(query))
    return `https://github.com/${query}`;
  return shortcut.template.replaceAll("{query}", encodeURIComponent(query));
}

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
  el("img", {
    alt: "",
    src: "/_favicon/?size=64&pageUrl=" + encodeURIComponent(s.url),
  });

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
    $("status").textContent =
      "Favourites is full. Remove one before adding another.";
    return;
  }
  save("sp-favs", favs);
  render();
}

let shown = [];
const favDialog = $("fav-dialog");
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
      if (!s) {
        if (tab === "fav" && favs.length < 10 && i === shown.length) {
          li.className = "add-favourite-tile";
          const addButton = el(
            "button",
            {
              type: "button",
              ariaLabel: "Add favourite",
              title: "Add favourite",
              onclick: () => {
                $("status").textContent = "";
                favDialog.showModal();
                $("name").focus();
              },
            },
            el("strong", { textContent: "+" }),
          );
          li.append(addButton);
        }
        return li;
      }
      li.className = "full";
      if (tab === "fav") {
        li.draggable = true;
        li.dataset.index = String(page * 10 + i);
      }
      const a = el(
        "a",
        { href: s.url, title: s.name + "\n" + s.url },
        icon(s),
        el("span", { textContent: s.name }),
        el("small", {
          textContent: s.last && /recent|closed/.test(tab) ? ago(s.last) : "",
        }),
      );
      a.onclick = (e) => {
        if (s.id !== undefined) {
          e.preventDefault();
          visit(s);
        }
      };
      const label =
        (isFav(s) ? "Remove from favourites: " : "Add to favourites: ") +
        s.name;
      li.append(
        a,
        el("button", {
          className: "pin",
          textContent: isFav(s) ? "★" : "☆",
          title: label,
          ariaLabel: label,
          onclick: () => pin(s),
        }),
      );
      return li;
    }),
  );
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
      list
        .querySelectorAll(".drop-target")
        .forEach((x) => x.classList.remove("drop-target"));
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
    list.ondragend = () => {
      dragging = -1;
      render();
    };
  }
  $("list").onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key))
      return;
    const links = [...$("list").querySelectorAll("li.full a")];
    const current = links.indexOf(document.activeElement);
    if (current < 0) return;
    const columns = getComputedStyle($("list")).gridTemplateColumns.split(
      " ",
    ).length;
    const delta =
      e.key === "ArrowLeft"
        ? -1
        : e.key === "ArrowRight"
          ? 1
          : e.key === "ArrowUp"
            ? -columns
            : columns;
    const next = links[current + delta];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };
}

function choose(name) {
  tab = name;
  page = 0;
  save("sp-tab2", tab);
  render();
}
document
  .querySelectorAll("[data-tab]")
  .forEach((b) => (b.onclick = () => choose(b.dataset.tab)));
$("more").onclick = () => {
  page++;
  render();
};
$("fav-close").onclick = () => favDialog.close();

$("add").onsubmit = (e) => {
  e.preventDefault();
  let url = $("url").value.trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  const name = $("name").value.trim();
  if (!name) return;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname)
      throw new Error("Invalid URL");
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
    $("status").textContent =
      "Favourites is full. Remove one before adding another.";
    return;
  }
  $("status").textContent = "";
  favs.push({ name, url });
  save("sp-favs", favs);
  e.target.reset();
  favDialog.close();
  render();
};

let hits = [],
  sel = -1;
let suggestionRequest = 0;
function drawHits() {
  $("hits").replaceChildren(
    ...hits.map((s, i) =>
      el(
        "li",
        { className: i === sel ? "on" : "" },
        el(
          "button",
          {
            type: "button",
            ariaLabel: `${s.id !== undefined ? "Switch to tab" : "Open"}: ${s.name}`,
            onclick: () => visit(s),
          },
          icon(s),
          el("span", { textContent: s.name }),
          el("small", {
            textContent:
              s.id !== undefined ? "Switch to tab" : new URL(s.url).hostname,
          }),
        ),
      ),
    ),
  );
}
async function find() {
  const q = $("q").value.trim().toLowerCase();
  const routeMatch = q.match(/^@?([a-z][a-z0-9-]*)\s+(.+)$/i);
  const routed = routeMatch && shortcutFor(routeMatch[1]);
  const term = routed ? routeMatch[2].trim() : q;
  const request = ++suggestionRequest;
  const local = [
    ...browser.open,
    ...favs,
    ...browser.freq,
    ...browser.recent,
    ...browser.closed,
  ];
  const remote =
    term.length < 2 || term.startsWith(">") || term.startsWith("@")
      ? []
      : routed
        ? [
            {
              name: `Search ${routed.name} for “${term}”`,
              url: shortcutUrl(routed, term),
            },
          ]
        : [
            {
              name: `Search the web for “${term}”`,
              url: `https://duckduckgo.com/?q=${encodeURIComponent(term)}`,
            },
          ];
  const renderMatches = (historyMatches = []) => {
    const visibleButtons = [...$("hits").querySelectorAll("button")];
    const focusedIndex = visibleButtons.indexOf(document.activeElement);
    const seen = new Set();
    const domains = new Map();
    const matches = [...local, ...historyMatches]
      .filter((s) => {
        if (
          !(s.name + " " + s.url).toLowerCase().includes(term) ||
          seen.has(s.url)
        )
          return false;
        seen.add(s.url);
        const host = new URL(s.url).hostname.replace(/^www\./, "");
        const count = domains.get(host) || 0;
        if (count >= 1) return false;
        domains.set(host, count + 1);
        return true;
      })
      .slice(0, 10);
    hits = [...remote, ...matches].slice(0, 12);
    sel = hits.length && hits[0].name.toLowerCase().startsWith(q) ? 0 : -1;
    drawHits();
    if (focusedIndex >= 0)
      $("hits")
        .querySelectorAll("button")
        [Math.min(focusedIndex, hits.length - 1)]?.focus();
  };
  renderMatches();
  if (term.length < 2 || term.startsWith(">") || term.startsWith("@")) return;
  try {
    const historyMatches = await chrome.history.search({
      text: term,
      maxResults: 40,
    });
    if (
      request === suggestionRequest &&
      $("q").value.trim().toLowerCase() === q
    )
      renderMatches(historyMatches.filter(web).map(site));
  } catch {}
}
$("q").oninput = find;
$("q").onblur = () =>
  requestAnimationFrame(() => {
    if (!$("hits").contains(document.activeElement))
      $("hits").replaceChildren();
  });
$("q").onfocus = find;
$("q").onkeydown = (e) => {
  if (e.key === "Escape") $("q").blur();
  if (e.key === "Tab" && !e.shiftKey && hits.length) {
    e.preventDefault();
    $("hits").querySelector("button")?.focus();
    return;
  }
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const n = hits.length + 1;
  sel = ((sel + 1 + (e.key === "ArrowDown" ? 1 : n - 1)) % n) - 1;
  drawHits();
};
$("hits").onkeydown = (e) => {
  if (e.key.toLowerCase() !== "j" && e.key.toLowerCase() !== "k") return;
  const buttons = [...$("hits").querySelectorAll("button")];
  const current = buttons.indexOf(document.activeElement);
  if (current < 0 || !buttons.length) return;
  e.preventDefault();
  e.stopPropagation();
  const next =
    (current + (e.key.toLowerCase() === "j" ? 1 : buttons.length - 1)) %
    buttons.length;
  buttons[next].focus();
};
$("hits").onfocusout = (e) => {
  if (!$("hits").contains(e.relatedTarget) && document.activeElement !== $("q"))
    $("hits").replaceChildren();
};

function runSearchCommand(q) {
  if (q.trim().toLowerCase() === "/quit") {
    if (window.confirm("Close this browser window and all of its tabs?")) {
      chrome.windows
        .getCurrent()
        .then((browserWindow) => chrome.windows.remove(browserWindow.id))
        .catch(() => {
          $("status").textContent = "Could not close this browser window.";
        });
    }
    return true;
  }
  const routed = q.match(/^@?([a-z][a-z0-9-]*)\s+(.+)$/i);
  const shortcut = routed && shortcutFor(routed[1]);
  if (shortcut) {
    location.href = shortcutUrl(shortcut, routed[2].trim());
    return true;
  }
  const action = q.match(
    /^>(task|search|weather|tabs|open|closed|favorites|favourites|recent|most)(?:\s+(.*))?$/i,
  );
  if (action) {
    const command = action[1].toLowerCase(),
      value = (action[2] || "").trim();
    if (command === "task") {
      if (!value) {
        $("q").value = ">task ";
        $("q").focus();
        return true;
      }
      tasks.push({ text: value, done: false });
      save("sp-tasks", tasks);
      renderTasks();
      $("q").value = "";
      $("hits").replaceChildren();
      $("status").textContent = `Added task: ${value}`;
      return true;
    }
    if (command === "search") {
      if (value)
        location.href =
          "https://duckduckgo.com/?q=" + encodeURIComponent(value);
      return true;
    }
    if (command === "weather") {
      $("q").value = "";
      $("place").click();
      return true;
    }
    const sections = {
      tabs: "open",
      closed: "closed",
      favorites: "fav",
      favourites: "fav",
      recent: "recent",
      most: "freq",
    };
    if (sections[command]) {
      choose(sections[command]);
      $("q").value = "";
      $("hits").replaceChildren();
      return true;
    }
    if (command === "open") {
      const term = value.toLowerCase();
      const match = [
        ...browser.open,
        ...favs,
        ...browser.freq,
        ...browser.recent,
        ...browser.closed,
      ].find((s) => `${s.name} ${s.url}`.toLowerCase().includes(term));
      if (match) visit(match);
      else {
        $("status").textContent = value
          ? `No tab or site found for “${value}”.`
          : "Type >open followed by a site or tab name.";
      }
      return true;
    }
  }
  const [key, ...rest] = q.split(" ");
  const searchShortcut = shortcutFor(key);
  if (searchShortcut && rest.length) {
    location.href = shortcutUrl(searchShortcut, rest.join(" "));
    return true;
  }
  if (/^(https?:\/\/\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?)$/i.test(q)) {
    location.href = /^http/i.test(q) ? q : "https://" + q;
    return true;
  }
  return false;
}
$("search").onsubmit = (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (!q) return;
  if (runSearchCommand(q)) return;
  if (hits[sel]) return visit(hits[sel]);
  location.href = "https://duckduckgo.com/?q=" + encodeURIComponent(q);
};

const settingsDialog = $("settings-dialog");
function renderShortcuts() {
  $("shortcut-summary").textContent = searchShortcuts.length
    ? `Prefixes: ${searchShortcuts.map((item) => item.key).join(", ")} · `
    : "";
  $("shortcut-example").textContent = searchShortcuts.length
    ? `Example: ${searchShortcuts[0].key} search terms. `
    : "No shortcuts configured. Add one below or restore defaults. ";
  const items = searchShortcuts.map((item) => {
    const row = el(
      "li",
      {},
      el(
        "span",
        {},
        el("strong", { textContent: `${item.name} · ${item.key}` }),
        el("small", { textContent: item.template }),
      ),
      el("button", {
        type: "button",
        textContent: "Remove",
        ariaLabel: `Remove ${item.name} shortcut`,
        onclick() {
          searchShortcuts = searchShortcuts.filter(
            (shortcut) => shortcut.key !== item.key,
          );
          save("sp-search-shortcuts", searchShortcuts);
          renderShortcuts();
          find();
        },
      }),
    );
    return row;
  });
  if (!items.length)
    items.push(el("li", { textContent: "No shortcuts saved. Add one below." }));
  $("shortcut-list").replaceChildren(...items);
}
function openSettings(section) {
  renderShortcuts();
  if (!settingsDialog.open) settingsDialog.showModal();
  const target = $("settings-" + section);
  if (target) target.scrollIntoView({ block: "nearest" });
}
$("settings-open").onclick = () => openSettings("features");
$("settings-close").onclick = () => settingsDialog.close();
for (const [name, inputId] of Object.entries({
  weather: "feature-weather",
  news: "feature-news",
  skyEffects: "feature-sky-effects",
  launchPad: "feature-launch-pad",
  tasks: "feature-tasks",
})) {
  $(inputId).onchange = (event) =>
    setDashboardFeature(name, event.currentTarget.checked);
}
applyDashboardFeatures();
$("shortcuts-reset").onclick = () => {
  searchShortcuts = defaultSearchShortcuts.map((shortcut) => ({ ...shortcut }));
  save("sp-search-shortcuts", searchShortcuts);
  $("shortcut-status").textContent = "Default shortcuts restored.";
  renderShortcuts();
  find();
};
$("shortcut-form").onsubmit = (e) => {
  e.preventDefault();
  const name = $("shortcut-name").value.trim();
  const key = $("shortcut-key").value.trim().replace(/^@/, "").toLowerCase();
  const template = $("shortcut-url").value.trim();
  if (!/^[a-z][a-z0-9-]{0,15}$/.test(key)) {
    $("shortcut-status").textContent =
      "Use a shortcut starting with a letter; letters, numbers, and hyphens are allowed.";
    return;
  }
  if (searchShortcuts.some((shortcut) => shortcut.key === key)) {
    $("shortcut-status").textContent =
      `The shortcut “${key}” is already in use.`;
    return;
  }
  if (!template.includes("{query}")) {
    $("shortcut-status").textContent =
      "Include {query} where the search text should go.";
    return;
  }
  try {
    const parsed = new URL(template.replaceAll("{query}", "search"));
    if (!["http:", "https:"].includes(parsed.protocol))
      throw new Error("Invalid protocol");
  } catch {
    $("shortcut-status").textContent =
      "Enter a valid http or https search URL.";
    return;
  }
  searchShortcuts.push({ name, key, template });
  save("sp-search-shortcuts", searchShortcuts);
  e.target.reset();
  $("shortcut-status").textContent = `Added ${name} as ${key}.`;
  renderShortcuts();
  find();
};
renderShortcuts();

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
  document.body.dataset.dayphase =
    h >= 5 && h < 7
      ? "dawn"
      : h >= 7 && h < 17
        ? "day"
        : h >= 17 && h < 20
          ? "dusk"
          : "night";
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
const site = (x) => ({
  name: x.title?.trim() || new URL(x.url).hostname,
  url: x.url,
});

async function readBrowser() {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const [month, today, closed, open] = await Promise.all([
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
  const usage = new Map();
  for (const page of pages) {
    const url = new URL(page.url);
    const host = url.hostname.replace(/^www\./, "");
    const entry = usage.get(host) || {
      name: host,
      url: `${url.origin}/`,
      count: 0,
      last: 0,
    };
    entry.count += page.visitCount || 1;
    entry.last = Math.max(entry.last, page.lastVisitTime || 0);
    usage.set(host, entry);
  }
  const entry = (x) => ({
    ...site(x),
    count: x.visitCount,
    last: x.lastVisitTime,
  });
  browser = {
    freq: [...usage.values()]
      .sort((a, b) => b.count - a.count || b.last - a.last)
      .slice(0, 30),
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
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openSettings("search");
    return;
  }
  if (settingsDialog.open) return;
  if (
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.matches("input, select, textarea")
  )
    return;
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
    const links = [
      ...$("list").querySelectorAll("li.full a, li.add-favourite-tile button"),
    ];
    if (!links.length) return;
    const at = links.indexOf(document.activeElement);
    const next =
      at < 0
        ? k === "j"
          ? 0
          : links.length - 1
        : (at + (k === "j" ? 1 : links.length - 1)) % links.length;
    links[next].focus();
  } else if (k.length === 1 && KEYS.includes(k) && s) visit(s, e.shiftKey);
  else return;
  e.preventDefault();
});
$("help-close").onclick = () => $("help").close();
