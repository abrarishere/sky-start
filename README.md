<div align="center">

<img src="screenshots/image.png" />

# Sky Start

**The sky is the clock.** A new-tab page with a living sky, weather, quick links and a little space to stay organised.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-17123f?style=flat-square)
![Vanilla JS](https://img.shields.io/badge/HTML%20%2F%20CSS%20%2F%20JS-no%20build-1f558f?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-ff5470?style=flat-square)

</div>

## What’s inside

- A day-to-night sky with a moving sun or moon.
- Weather, sunrise, sunset and moon phase.
- Search, favourites, history and open tabs.
- A small task list and keyboard navigation.
- Time-aware sky accents and reduced background animation.
- Search prefixes for Google, GitHub, YouTube, Maps, and Wikipedia; add custom website shortcuts or remove any prefix.
- Open Settings from the sky or press Ctrl+K to manage page features, weather city, search shortcuts, and news feeds. Weather, news, sky effects, the launch pad, and tasks can be turned off individually.
- Favourites stay manually customizable.
- An optional News section appears below the dashboard, with feed images and lazily loaded article-page previews when available. Import or export RSS subscriptions as OPML in Settings; feeds are never preloaded, and loading headlines requests access only to imported feed sites.

## Install

1. Download this repository and extract it.
2. Open your browser’s extensions page and enable **Developer mode**.
3. Choose **Load unpacked** and select the `sky-start` folder.
4. Open a new tab.

## Browser support

Built for desktop browsers that support Chromium Manifest V3. **Tested on Microsoft Edge and Helium.** Other Chromium-based browsers should be compatible, but haven’t all been tested. Firefox and Safari aren’t supported currently.

## A note on data

Browser history, tabs and frequently visited sites are read through browser APIs. Favourites, tasks, feature preferences and imported news subscriptions stay in local extension storage. Weather and city search use [Open-Meteo](https://open-meteo.com/); web searches use DuckDuckGo. News headlines and nearby article preview metadata are fetched from sites you import, after requesting per-site access. Google Fonts is used for typography.

## License

[MIT](LICENSE)
