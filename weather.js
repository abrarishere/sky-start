// Live weather from Open-Meteo, painted onto a canvas. Uses load, save and $ from app.js.
(() => {
  const canvas = $("wx"),
    ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const F = navigator.language === "en-US";
  let city = load("sp-city", null),
    now = load("sp-wx", null);
  let weatherEnabled = dashboardFeatureEnabled("weather"),
    skyEffectsEnabled = dashboardFeatureEnabled("skyEffects");
  let weatherController = null;
  let W = 0,
    H = 0,
    drops = [],
    clouds = [],
    flash = 0,
    last = 0,
    frameId = 0,
    frameTimer = 0;
  const rand = (a, b) => a + Math.random() * (b - a);
  $("city").value = city?.name || "";

  function describe(c) {
    if (c >= 95) return ["thunderstorm", "rain"];
    if (c >= 85 || (c >= 71 && c <= 77)) return ["snow", "snow"];
    if (c >= 80) return ["rain showers", "rain"];
    if (c >= 61) return ["rain", "rain"];
    if (c >= 51) return ["drizzle", "rain"];
    if (c >= 45) return ["fog", "fog"];
    return [
      ["clear", "mostly clear", "partly cloudy", "overcast"][c] || "clear",
      "",
    ];
  }

  function windDirection(degrees) {
    if (!Number.isFinite(degrees)) return "";
    return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
      Math.round(degrees / 45) % 8
    ];
  }

  function uvLevel(index) {
    if (index < 3) return "Low";
    if (index < 6) return "Moderate";
    if (index < 8) return "High";
    if (index < 11) return "Very high";
    return "Extreme";
  }

  // one soft cloud puff, drawn once and reused
  const puff = document.createElement("canvas");
  puff.width = puff.height = 256;
  const p = puff.getContext("2d"),
    g = p.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(215,220,240,.55)");
  g.addColorStop(1, "rgba(215,220,240,0)");
  p.fillStyle = g;
  p.fillRect(0, 0, 256, 256);

  function scene() {
    W = canvas.width = canvas.clientWidth;
    H = canvas.height = canvas.clientHeight;
    const fresh = weatherEnabled && city && now;
    const kind = fresh ? describe(now.code)[1] : "",
      cover = fresh ? now.cloud / 100 : 0;
    const code = fresh ? now.code : 0;
    const tempFeel = !fresh
      ? "unknown"
      : now.temp <= 0
        ? "freezing"
        : now.temp <= 10
          ? "cold"
          : now.temp >= 32
            ? "hot"
            : now.temp >= 24
              ? "warm"
              : "mild";
    document.body.dataset.tempFeel = tempFeel;
    document.body.dataset.weather =
      code >= 95
        ? "storm"
        : kind === "snow"
          ? "snow"
          : kind === "rain"
            ? "rain"
            : kind === "fog"
              ? "fog"
              : code >= 2
                ? "cloud"
                : "clear";
    document.documentElement.style.setProperty("--cloud", cover * 0.85);
    $("orb").style.opacity = 1 - cover * 0.7;
    const count = !skyEffectsEnabled
      ? 0
      : kind === "rain"
        ? now.code < 60
          ? 20
          : 44
        : kind === "snow"
          ? 36
          : 0;
    drops = Array.from({ length: count }, () => ({
      x: rand(0, W),
      y: rand(0, H),
      z: rand(0.35, 1),
      snow: kind === "snow",
    }));
    const banks = skyEffectsEnabled
      ? kind === "fog"
        ? 6
        : Math.round(cover * 5)
      : 0;
    clouds = Array.from({ length: banks }, () => ({
      x: rand(0, W),
      y: kind === "fog" ? rand(H * 0.35, H) : rand(-40, H * 0.4),
      s: rand(260, 620),
      z: rand(0.3, 1),
    }));
    if (still) frame(0);
    else if (drops.length) scheduleFrame();
    else if (clouds.length) frame(performance.now());
    else ctx.clearRect(0, 0, W, H);
  }

  function scheduleFrame() {
    if (still || document.hidden || !drops.length || frameId || frameTimer)
      return;
    frameTimer = setTimeout(() => {
      frameTimer = 0;
      frameId = requestAnimationFrame(frame);
    }, 24);
  }

  function stopFrame() {
    clearTimeout(frameTimer);
    frameTimer = 0;
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function frame(t) {
    frameId = 0;
    const dt = Math.min((t - last) / 1000, 0.08);
    last = t;
    const wind = now ? now.wind : 0;
    ctx.clearRect(0, 0, W, H);
    for (const c of clouds) {
      c.x += (6 + wind) * c.z * dt;
      if (c.x > W) c.x = -c.s;
      ctx.globalAlpha = 0.25 + c.z * 0.3;
      ctx.drawImage(puff, c.x, c.y, c.s, c.s * 0.45);
    }
    ctx.strokeStyle = ctx.fillStyle = "#dfe8ff";
    for (const d of drops) {
      const vy = (d.snow ? 60 : 900) * d.z,
        vx = d.snow ? wind * 2 + Math.sin(t / 900 + d.z * 20) * 18 : wind * 5;
      d.x = (d.x + vx * dt + W) % W;
      d.y = (d.y + vy * dt) % H;
      ctx.globalAlpha = d.z * (d.snow ? 0.8 : 0.4);
      ctx.beginPath();
      if (d.snow) {
        ctx.arc(d.x, d.y, d.z * 2.6, 0, 7);
        ctx.fill();
      } else {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - vx * 0.022, d.y - vy * 0.022);
        ctx.stroke();
      }
    }
    if (!still && city && now && now.code >= 95 && Math.random() < dt / 9)
      flash = 0.35;
    if (flash > 0) {
      ctx.globalAlpha = flash;
      ctx.fillRect(0, 0, W, H);
      flash -= dt;
    }
    ctx.globalAlpha = 1;
    scheduleFrame();
  }

  function label(note) {
    $("weather-settings-status").textContent = note || "";
    $("place").textContent =
      note ||
      (!city
        ? "Set your city for live weather"
        : !now
          ? "Loading weather…"
          : `${Math.round(now.temp)}°C / ${Math.round((now.temp * 9) / 5 + 32)}°F, ${describe(now.code)[0]} in ${city.name}`);
    $("wx-details").textContent =
      !note && city && now
        ? [
            [
              now.apparent != null
                ? `Feels like ${Math.round(now.apparent)}°C`
                : "",
              now.humidity != null ? `Humidity ${now.humidity}%` : "",
              Number.isFinite(now.wind)
                ? `Wind ${Math.round(now.wind)} km/h${windDirection(now.windDirection) ? ` ${windDirection(now.windDirection)}` : ""}`
                : "",
            ]
              .filter(Boolean)
              .join(" · "),
            [
              now.cloud != null ? `Clouds ${now.cloud}%` : "",
              now.precipitation != null
                ? `Precip ${Math.round(now.precipitation * 10) / 10} mm`
                : "",
              now.rainChance != null ? `Rain chance ${now.rainChance}%` : "",
            ]
              .filter(Boolean)
              .join(" · "),
            [
              now.high != null && now.low != null
                ? `Today ${Math.round(now.low)}°–${Math.round(now.high)}°C`
                : "",
              now.uvMax != null
                ? `Max UV ${uvLevel(now.uvMax)} (${Math.round(now.uvMax * 10) / 10})`
                : "",
            ]
              .filter(Boolean)
              .join(" · "),
          ]
            .filter(Boolean)
            .join("\n")
        : "";
  }

  function celestial() {
    // Synodic month approximation, suitable for a small visual dashboard.
    const date = new Date();
    const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14);
    const age =
      ((((date.getTime() - knownNewMoon) / 864e5) % 29.530588) + 29.530588) %
      29.530588;
    const index = Math.round((age / 29.530588) * 8) % 8;
    const phases = [
      "New moon",
      "Waxing crescent",
      "First quarter",
      "Waxing gibbous",
      "Full moon",
      "Waning gibbous",
      "Last quarter",
      "Waning crescent",
    ];
    document.body.classList.toggle("full-moon", index === 4);
    document.body.dataset.moon = String(index);
    document.documentElement.style.setProperty(
      "--lunar-glow",
      [0.025, 0.07, 0.13, 0.2, 0.4, 0.2, 0.13, 0.07][index],
    );
    const hijriDate = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
      day: "numeric",
      month: "long",
      year: "numeric",
      era: "short",
    }).format(date);
    const time = (value) =>
      new Date(value).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      });
    const sunTimes =
      city && now?.sunrise && now?.sunset
        ? `Sunrise ${time(now.sunrise)} · Sunset ${time(now.sunset)} · `
        : city
          ? "Sun times loading · "
          : "";
    $("celestial").textContent = `${sunTimes}${phases[index]} · ${hijriDate}`;
  }

  async function get(url, signal) {
    const r = await fetch(url, signal ? { signal } : undefined);
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }

  async function update(force) {
    if (
      !weatherEnabled ||
      !city ||
      (!force &&
        now?.sunrise &&
        now.apparent != null &&
        now.humidity != null &&
        Date.now() - now.at < 15 * 60e3)
    )
      return;
    const controller = new AbortController();
    weatherController = controller;
    try {
      const data = await get(
        `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m&daily=sunrise,sunset,precipitation_probability_max,temperature_2m_max,temperature_2m_min,uv_index_max&forecast_days=1&timezone=auto&wind_speed_unit=kmh`,
        controller.signal,
      );
      const c = data.current;
      now = {
        temp: c.temperature_2m,
        apparent: c.apparent_temperature,
        humidity: c.relative_humidity_2m,
        precipitation: c.precipitation,
        code: c.weather_code,
        cloud: c.cloud_cover,
        wind: c.wind_speed_10m,
        windDirection: c.wind_direction_10m,
        rainChance: data.daily?.precipitation_probability_max?.[0],
        high: data.daily?.temperature_2m_max?.[0],
        low: data.daily?.temperature_2m_min?.[0],
        uvMax: data.daily?.uv_index_max?.[0],
        sunrise: data.daily?.sunrise?.[0],
        sunset: data.daily?.sunset?.[0],
        at: Date.now(),
      };
      save("sp-wx", now);
      label();
      celestial();
      scene();
    } catch {
      if (controller.signal.aborted) return;
      // never show old weather as if it were live
      if (!now || Date.now() - now.at > 60 * 60e3) {
        now = null;
        scene();
        label("Weather unavailable. Click to change city.");
      }
    } finally {
      if (weatherController === controller) weatherController = null;
    }
  }

  $("place").onclick = () => {
    openSettings("weather");
    $("city").focus();
    $("city").select();
  };
  $("cityform").onsubmit = async (e) => {
    e.preventDefault();
    const q = $("city").value.trim();
    if (!q) return;
    try {
      const hit = (
        await get(
          "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
            encodeURIComponent(q),
        )
      ).results?.[0];
      if (!hit) return label("No city found. Check the spelling.");
      city = { name: hit.name, lat: hit.latitude, lon: hit.longitude };
      now = null;
      save("sp-city", city);
      save("sp-wx", null);
      e.target.reset();
      $("city").value = city.name;
      label();
      update(true);
    } catch {
      label("Couldn’t search. Check your connection.");
    }
  };

  addEventListener("dashboardfeaturechange", (event) => {
    const { name, enabled } = event.detail || {};
    if (name === "weather") {
      weatherEnabled = enabled;
      if (!weatherEnabled) weatherController?.abort();
      scene();
      label();
      celestial();
      if (weatherEnabled) update(true);
    } else if (name === "skyEffects") {
      skyEffectsEnabled = enabled;
      scene();
    }
  });

  new ResizeObserver(scene).observe(canvas);
  scene();
  label();
  celestial();
  update();
  setInterval(() => {
    celestial();
    if (weatherEnabled) update();
  }, 60e3);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopFrame();
    else scene();
  });
})();
