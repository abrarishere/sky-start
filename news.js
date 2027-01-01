(() => {
  const $ = (id) => document.getElementById(id);
  const storageKey = "sp-news-feeds";
  const status = $("news-status");
  const fileInput = $("news-file");
  const summary = $("news-summary");
  let newsEnabled = dashboardFeatureEnabled("news");
  let feeds = [];
  let showImages = true;
  let imagesPreferenceError = false;
  let renderedArticles = [];
  let hasLoadedArticles = false;
  const activeNewsControllers = new Set();
  const activeImageControllers = new Set();
  const articleImageCache = new Map();
  const articleImageQueue = [];
  let activeImageLookups = 0;
  let articleImageObserver = null;

  if ("IntersectionObserver" in window) {
    articleImageObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          articleImageObserver.unobserve(entry.target);
          queueArticleImage(
            entry.target,
            renderedArticles[Number(entry.target.dataset.articleIndex)],
          );
        }
      },
      { rootMargin: "240px" },
    );
  }

  try {
    showImages = localStorage.getItem("sp-news-images") !== "false";
  } catch {
    imagesPreferenceError = true;
  }
  $("news-images").checked = showImages;

  function setStatus(message) {
    status.textContent = message;
  }

  function validFeed(value) {
    if (!value || typeof value.url !== "string") return null;
    try {
      const url = new URL(value.url);
      if (!["http:", "https:"].includes(url.protocol)) return null;
      return {
        name:
          typeof value.name === "string" && value.name.trim()
            ? value.name.trim()
            : url.hostname,
        url: url.href,
      };
    } catch {
      return null;
    }
  }

  function readSavedFeeds() {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return [];
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved))
      throw new Error("Saved news subscriptions are not a list.");
    return saved.map(validFeed).filter(Boolean);
  }

  function saveFeeds(nextFeeds) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextFeeds));
      feeds = nextFeeds;
      updateControls();
      renderEmpty();
      return true;
    } catch {
      setStatus("Could not save subscriptions in extension storage.");
      return false;
    }
  }

  function updateControls() {
    $("news-export").disabled = feeds.length === 0;
    $("news-load").disabled = feeds.length === 0 || !newsEnabled;
  }

  function renderEmpty() {
    stopArticleImageLookups();
    renderedArticles = [];
    hasLoadedArticles = false;
    summary.textContent = feeds.length
      ? `${feeds.length} subscription${feeds.length === 1 ? "" : "s"} saved · Use Load headlines to see stories.`
      : "No subscriptions yet. Add feeds in Settings.";
    const item = document.createElement("li");
    item.className = "news-empty";
    item.textContent = feeds.length
      ? "Subscriptions saved. Load headlines when you’re ready."
      : "Import an OPML file to add news feeds. No feeds are preloaded.";
    $("news-list").replaceChildren(item);
  }

  function importOpml(text) {
    const documentXml = new DOMParser().parseFromString(text, "application/xml");
    if (
      documentXml.querySelector("parsererror") ||
      documentXml.documentElement?.localName.toLowerCase() !== "opml"
    )
      throw new Error("That file is not valid OPML.");

    const unique = new Map();
    let skipped = 0;
    for (const outline of documentXml.getElementsByTagName("outline")) {
      const url = outline.getAttribute("xmlUrl") || outline.getAttribute("xmlurl");
      if (!url) continue;
      const feed = validFeed({
        name:
          outline.getAttribute("title") ||
          outline.getAttribute("text") ||
          url,
        url,
      });
      if (!feed) {
        skipped++;
        continue;
      }
      unique.set(feed.url, feed);
    }
    if (!unique.size) throw new Error("No valid RSS or Atom feeds were found.");
    return { feeds: [...unique.values()], skipped };
  }

  function articleImage(item, feedUrl) {
    const nodes = [...item.getElementsByTagName("*")];
    const localName = (node) => node.localName?.toLowerCase();
    const assetUrl = (node) =>
      node.getAttribute("url") || node.getAttribute("href");
    const isImage = (node) =>
      node.getAttribute("type")?.toLowerCase().startsWith("image/") ||
      /\.(avif|gif|jpe?g|png|webp)(?:[?#]|$)/i.test(assetUrl(node) || "");
    const mediaThumbnail = nodes.find(
      (node) => localName(node) === "thumbnail" && assetUrl(node),
    );
    const mediaContent = nodes.find(
      (node) =>
        localName(node) === "content" &&
        assetUrl(node) &&
        isImage(node),
    );
    const imageEnclosure = nodes.find(
      (node) =>
        (localName(node) === "enclosure" ||
          (localName(node) === "link" &&
            node.getAttribute("rel") === "enclosure")) &&
        assetUrl(node) &&
        isImage(node),
    );
    const contentNodes = nodes.filter(
      (node) =>
        ["description", "summary", "encoded"].includes(localName(node)) ||
        (localName(node) === "content" &&
          !node.hasAttribute("url") &&
          !node.hasAttribute("href")),
    );
    const embeddedImage = contentNodes
      .map(
        (node) =>
          node.querySelector("img")?.getAttribute("src") ||
          new DOMParser()
            .parseFromString(node.textContent, "text/html")
            .querySelector("img")
            ?.getAttribute("src") ||
          "",
      )
      .find(Boolean);
    const candidate =
      (mediaThumbnail && assetUrl(mediaThumbnail)) ||
      (mediaContent && assetUrl(mediaContent)) ||
      (imageEnclosure && assetUrl(imageEnclosure)) ||
      embeddedImage;
    if (!candidate) return "";
    try {
      const imageUrl = new URL(candidate, feedUrl);
      return ["http:", "https:"].includes(imageUrl.protocol)
        ? imageUrl.href
        : "";
    } catch {
      return "";
    }
  }

  function escapeXml(value) {
    return value.replace(/[&<>"']/g, (char) => {
      const entities = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      };
      return entities[char];
    });
  }

  $("news-import").onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const imported = importOpml(await file.text());
      if (!saveFeeds(imported.feeds)) return;
      setStatus(
        `Imported ${feeds.length} feed${feeds.length === 1 ? "" : "s"}. Press Load headlines to request access and fetch news.` +
          (imported.skipped ? ` Skipped ${imported.skipped} invalid feed URL(s).` : ""),
      );
    } catch (error) {
      setStatus(error.message || "Could not import that OPML file.");
    } finally {
      fileInput.value = "";
    }
  };

  $("news-export").onclick = () => {
    const outlines = feeds
      .map(
        (feed) =>
          `    <outline type="rss" text="${escapeXml(feed.name)}" title="${escapeXml(feed.name)}" xmlUrl="${escapeXml(feed.url)}" />`,
      )
      .join("\n");
    const opml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<opml version="2.0">\n  <head><title>Sky Start news subscriptions</title></head>\n  <body>\n${outlines}\n  </body>\n</opml>\n`;
    const objectUrl = URL.createObjectURL(
      new Blob([opml], { type: "application/xml" }),
    );
    const link = Object.assign(document.createElement("a"), {
      href: objectUrl,
      download: "sky-start-news.opml",
    });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus(`Exported ${feeds.length} subscriptions as OPML.`);
  };

  function parseArticles(xml, feed) {
    const documentXml = new DOMParser().parseFromString(xml, "application/xml");
    if (documentXml.querySelector("parsererror"))
      throw new Error("The response is not valid XML.");
    return [...documentXml.querySelectorAll("item, entry")]
      .map((item) => {
        const link = item.querySelector("link[rel='alternate']") ||
          item.querySelector("link");
        const href = link?.getAttribute("href") || link?.textContent.trim();
        const title = item.querySelector("title")?.textContent.trim();
        if (!href || !title) return null;
        let url;
        try {
          url = new URL(href, feed.url);
        } catch {
          return null;
        }
        if (!["http:", "https:"].includes(url.protocol)) return null;
        const dateText =
          item.querySelector("pubDate, published, updated")?.textContent.trim();
        const date = dateText ? new Date(dateText) : null;
        return {
          title,
          url: url.href,
          image: articleImage(item, feed.url),
          feedOrigin: new URL(feed.url).origin,
          source: feed.name,
          timestamp: date && Number.isFinite(date.getTime()) ? date.getTime() : 0,
        };
      })
      .filter(Boolean)
      .slice(0, 10);
  }

  async function fetchFeed(feed) {
    const controller = new AbortController();
    activeNewsControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(feed.url, {
        signal: controller.signal,
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return parseArticles(await response.text(), feed);
    } finally {
      clearTimeout(timer);
      activeNewsControllers.delete(controller);
    }
  }

  async function readHtmlPrefix(response, limit = 512 * 1024) {
    const reader = response.body?.getReader();
    if (!reader) return (await response.text()).slice(0, limit);
    const chunks = [];
    let length = 0;
    try {
      while (length < limit) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value.subarray(0, Math.min(value.length, limit - length));
        chunks.push(chunk);
        length += chunk.length;
      }
      if (length >= limit) await reader.cancel();
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return new TextDecoder().decode(bytes);
  }

  async function fetchArticleImage(article) {
    if (new URL(article.url).origin !== article.feedOrigin) return "";
    const controller = new AbortController();
    activeNewsControllers.add(controller);
    activeImageControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(article.url, {
        signal: controller.signal,
        cache: "force-cache",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const contentType = response.headers.get("content-type") || "";
      if (contentType && !/html/i.test(contentType)) return "";
      const page = new DOMParser().parseFromString(
        await readHtmlPrefix(response),
        "text/html",
      );
      const candidate =
        page.querySelector('meta[property="og:image"]')?.content ||
        page.querySelector('meta[property="og:image:secure_url"]')?.content ||
        page.querySelector('meta[name="twitter:image"]')?.content ||
        page.querySelector('meta[name="twitter:image:src"]')?.content ||
        page.querySelector('meta[property="twitter:image"]')?.content ||
        page.querySelector('meta[itemprop="image"]')?.content ||
        page.querySelector('link[rel="image_src"]')?.href ||
        page.querySelector("article img[itemprop='image']")?.getAttribute("src");
      if (!candidate) return "";
      const imageUrl = new URL(candidate, response.url || article.url);
      return ["http:", "https:"].includes(imageUrl.protocol)
        ? imageUrl.href
        : "";
    } finally {
      clearTimeout(timer);
      activeNewsControllers.delete(controller);
      activeImageControllers.delete(controller);
    }
  }

  function stopArticleImageLookups() {
    articleImageObserver?.disconnect();
    articleImageQueue.length = 0;
    for (const controller of activeImageControllers) controller.abort();
  }

  function processArticleImageQueue() {
    while (
      newsEnabled &&
      showImages &&
      activeImageLookups < 2 &&
      articleImageQueue.length
    ) {
      const { item, article } = articleImageQueue.shift();
      if (!item.isConnected || articleImageCache.has(article.url)) continue;
      activeImageLookups++;
      fetchArticleImage(article)
        .then((imageUrl) => {
          articleImageCache.set(article.url, imageUrl);
          if (!imageUrl || !item.isConnected || !newsEnabled || !showImages)
            return;
          article.image = imageUrl;
          const image = createNewsImage(imageUrl);
          item.prepend(image);
        })
        .catch((error) => {
          if (error.name === "AbortError") return;
          articleImageCache.set(article.url, "");
          if (newsEnabled && showImages)
            setStatus(
              "Some article preview images could not be fetched; feed headlines are still available.",
            );
        })
        .finally(() => {
          activeImageLookups--;
          processArticleImageQueue();
        });
    }
  }

  function queueArticleImage(item, article) {
    if (
      !newsEnabled ||
      !showImages ||
      !article ||
      !item.isConnected ||
      articleImageCache.has(article.url) ||
      new URL(article.url).origin !== article.feedOrigin
    )
      return;
    articleImageQueue.push({ item, article });
    processArticleImageQueue();
  }

  function createNewsImage(url, onError) {
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.className = "news-image";
    image.onerror = () => {
      image.remove();
      onError?.();
    };
    image.src = url;
    return image;
  }

  function renderArticles(articles) {
    stopArticleImageLookups();
    renderedArticles = articles;
    hasLoadedArticles = true;
    const dateFormatter = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    summary.textContent = articles.length
      ? `${articles.length} latest headline${articles.length === 1 ? "" : "s"} from your feeds.`
      : "No recent headlines found in your feeds.";
    if (!articles.length) {
      const empty = document.createElement("li");
      empty.className = "news-empty";
      empty.textContent = "No recent headlines found in your feeds.";
      $("news-list").replaceChildren(empty);
      return;
    }
    const missingImages = [];
    const items = articles.map((article, index) => {
      const link = Object.assign(document.createElement("a"), {
        href: article.url,
        target: "_blank",
        rel: "noopener noreferrer",
        textContent: article.title,
      });
      const details = document.createElement("small");
      details.textContent =
        article.source +
        (article.timestamp
          ? ` · ${dateFormatter.format(article.timestamp)}`
          : "");
      const item = document.createElement("li");
      const imageUrl = article.image || articleImageCache.get(article.url);
      if (showImages && imageUrl) {
        item.append(
          createNewsImage(imageUrl, () => {
            if (article.image === imageUrl) article.image = "";
            queueArticleImage(item, article);
          }),
        );
      } else if (showImages && !articleImageCache.has(article.url)) {
        item.dataset.articleIndex = String(index);
        missingImages.push(item);
      }
      item.append(link, details);
      return item;
    });
    $("news-list").replaceChildren(...items);
    for (const item of missingImages) articleImageObserver?.observe(item);
  }

  $("news-images").onchange = () => {
    const nextValue = $("news-images").checked;
    try {
      localStorage.setItem("sp-news-images", String(nextValue));
      showImages = nextValue;
      if (!showImages) stopArticleImageLookups();
      if (hasLoadedArticles) renderArticles(renderedArticles);
      setStatus("Image display preference saved.");
    } catch {
      $("news-images").checked = showImages;
      setStatus("Could not save the image display preference.");
    }
  };

  addEventListener("dashboardfeaturechange", (event) => {
    const { name, enabled } = event.detail || {};
    if (name !== "news") return;
    newsEnabled = enabled;
    updateControls();
    if (!newsEnabled) {
      stopArticleImageLookups();
      for (const controller of activeNewsControllers) controller.abort();
      setStatus("News is turned off. Enable it in Settings to load headlines.");
    } else {
      setStatus(`${feeds.length} saved feed(s). Load headlines to fetch news.`);
    }
  });

  $("news-load").onclick = async () => {
    if (!newsEnabled) {
      setStatus("Turn on News in Settings before loading headlines.");
      return;
    }
    if (!feeds.length) return;
    const loadButton = $("news-load");
    loadButton.disabled = true;
    setStatus(`Requesting access to ${feeds.length} imported feed(s)…`);
    try {
      const origins = [
        ...new Set(feeds.map((feed) => new URL(feed.url).origin + "/*")),
      ];
      const granted = await chrome.permissions.request({ origins });
      if (!granted) {
        setStatus("Feed access wasn’t granted. Your imported subscriptions are saved.");
        return;
      }
      if (!newsEnabled) return;

      const articles = [];
      const failed = [];
      let loaded = 0;
      setStatus(`Loading ${feeds.length} feeds…`);
      for (let index = 0; index < feeds.length; index += 4) {
        const batch = feeds.slice(index, index + 4);
        const results = await Promise.all(
          batch.map(async (feed) => {
            try {
              return { feed, articles: await fetchFeed(feed) };
            } catch {
              return { feed, articles: null };
            }
          }),
        );
        if (!newsEnabled) return;
        for (const result of results) {
          if (result.articles === null) failed.push(result.feed.name);
          else {
            loaded++;
            articles.push(...result.articles);
          }
        }
      }

      articles.sort((a, b) => b.timestamp - a.timestamp);
      const visibleArticles = articles.slice(0, 60);
      renderArticles(visibleArticles);
      setStatus(
        `${visibleArticles.length} headlines shown from ${loaded} feed(s).` +
          (articles.length > visibleArticles.length
            ? ` Showing the latest ${visibleArticles.length}.`
            : "") +
          (failed.length ? ` Could not load: ${failed.join(", ")}.` : ""),
      );
    } catch (error) {
      setStatus(error.message || "Could not request access to the imported feeds.");
    } finally {
      loadButton.disabled = feeds.length === 0 || !newsEnabled;
    }
  };

  try {
    feeds = readSavedFeeds();
    updateControls();
    renderEmpty();
    if (feeds.length)
      setStatus(`${feeds.length} saved feed(s). Load headlines to fetch news.`);
    else if (imagesPreferenceError)
      setStatus("Could not read the saved image preference.");
  } catch (error) {
    updateControls();
    renderEmpty();
    setStatus(error.message || "Could not read saved news subscriptions.");
  }
})();
