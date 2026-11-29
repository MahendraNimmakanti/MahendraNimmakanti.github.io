/* ============================================
   Live Weather Widget — Nellore district, AP
   Fetches today's forecast straight from the visitor's browser (Open-Meteo,
   free, no API key, CORS-enabled) so the #weather section is always current
   with no build step or scheduled job needed. See index.html's #weather
   section for the markup this fills in.
   ============================================ */

(function () {
  'use strict';

  const cards = document.querySelectorAll('[data-wx-card]');
  if (!cards.length) return;

  // WMO weather code -> {icon: Font Awesome class, label: short description}.
  // Mirrors the mapping used by the YouTube pipeline's weathercodes.py.
  const WEATHER_CODES = {
    0: { icon: 'fa-sun', label: 'Clear sky' },
    1: { icon: 'fa-cloud-sun', label: 'Mainly clear' },
    2: { icon: 'fa-cloud-sun', label: 'Partly cloudy' },
    3: { icon: 'fa-cloud', label: 'Overcast' },
    45: { icon: 'fa-smog', label: 'Fog' },
    48: { icon: 'fa-smog', label: 'Depositing rime fog' },
    51: { icon: 'fa-cloud-rain', label: 'Light drizzle' },
    53: { icon: 'fa-cloud-rain', label: 'Moderate drizzle' },
    55: { icon: 'fa-cloud-rain', label: 'Dense drizzle' },
    56: { icon: 'fa-cloud-rain', label: 'Light freezing drizzle' },
    57: { icon: 'fa-cloud-rain', label: 'Dense freezing drizzle' },
    61: { icon: 'fa-cloud-showers-heavy', label: 'Slight rain' },
    63: { icon: 'fa-cloud-showers-heavy', label: 'Moderate rain' },
    65: { icon: 'fa-cloud-showers-heavy', label: 'Heavy rain' },
    66: { icon: 'fa-cloud-showers-heavy', label: 'Light freezing rain' },
    67: { icon: 'fa-cloud-showers-heavy', label: 'Heavy freezing rain' },
    71: { icon: 'fa-snowflake', label: 'Slight snow fall' },
    73: { icon: 'fa-snowflake', label: 'Moderate snow fall' },
    75: { icon: 'fa-snowflake', label: 'Heavy snow fall' },
    77: { icon: 'fa-snowflake', label: 'Snow grains' },
    80: { icon: 'fa-cloud-showers-heavy', label: 'Slight rain showers' },
    81: { icon: 'fa-cloud-showers-heavy', label: 'Moderate rain showers' },
    82: { icon: 'fa-cloud-showers-heavy', label: 'Violent rain showers' },
    85: { icon: 'fa-snowflake', label: 'Slight snow showers' },
    86: { icon: 'fa-snowflake', label: 'Heavy snow showers' },
    95: { icon: 'fa-bolt', label: 'Thunderstorm' },
    96: { icon: 'fa-bolt', label: 'Thunderstorm with slight hail' },
    99: { icon: 'fa-bolt', label: 'Thunderstorm with heavy hail' },
  };
  const FALLBACK_WEATHER = { icon: 'fa-cloud', label: 'Unsettled weather' };

  function forecastUrl(lat, lon, tz) {
    const params = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      timezone: tz,
      forecast_days: '1',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weathercode,windspeed_10m_max',
      current_weather: 'true',
      hourly: 'relative_humidity_2m',
    });
    return 'https://api.open-meteo.com/v1/forecast?' + params.toString();
  }

  function currentHumidity(data) {
    try {
      const idx = data.hourly.time.indexOf(data.current_weather.time);
      if (idx >= 0) return Math.round(data.hourly.relative_humidity_2m[idx]);
    } catch (e) {
      /* fall through to midday fallback below */
    }
    try {
      return Math.round(data.hourly.relative_humidity_2m[12]);
    } catch (e) {
      return null;
    }
  }

  function fillCard(card, data) {
    const d = data.daily;
    const code = d.weathercode[0];
    const weather = WEATHER_CODES[code] || FALLBACK_WEATHER;
    const humidity = currentHumidity(data);

    const iconEl = card.querySelector('[data-wx-icon]');
    iconEl.className = 'fas ' + weather.icon + ' weather-card-icon-i';

    card.querySelector('[data-wx-desc]').textContent = weather.label;
    card.querySelector('[data-wx-high]').textContent = Math.round(d.temperature_2m_max[0]) + '°C';
    card.querySelector('[data-wx-low]').textContent = Math.round(d.temperature_2m_min[0]) + '°C';
    card.querySelector('[data-wx-rain]').textContent = d.precipitation_probability_max[0] + '%';
    card.querySelector('[data-wx-humidity]').textContent = humidity === null ? '–' : humidity + '%';
    card.querySelector('[data-wx-wind]').textContent = Math.round(d.windspeed_10m_max[0]) + ' km/h';
  }

  function failCard(card) {
    const iconEl = card.querySelector('[data-wx-icon]');
    iconEl.className = 'fas fa-triangle-exclamation weather-card-icon-i';
    card.querySelector('[data-wx-desc]').textContent = 'Forecast unavailable right now';
  }

  async function loadCard(card) {
    const lat = card.getAttribute('data-lat');
    const lon = card.getAttribute('data-lon');
    const tz = card.getAttribute('data-tz');
    try {
      const response = await fetch(forecastUrl(lat, lon, tz));
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      fillCard(card, data);
    } catch (err) {
      failCard(card);
    }
  }

  Promise.allSettled(Array.from(cards, loadCard)).then(function () {
    const updatedEl = document.getElementById('weatherUpdated');
    if (updatedEl) {
      const now = new Date().toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      updatedEl.textContent = 'Updated ' + now + ' (your local time)';
    }
  });
})();

/* --- Official charts: IMD satellite + NCMRWF rainfall forecast -------------
   IMD's satellite URL never changes, so add a cache-buster to always show the
   latest pass. NCMRWF's chart lives under a dated folder that can lag ~1 day,
   so try today first and fall back day by day (an <img> fires onerror when the
   server returns an HTML placeholder instead of a PNG). */
(function () {
  'use strict';

  const imd = document.querySelector('[data-wx-imd]');
  if (imd) {
    const bust = '?t=' + Math.floor(Date.now() / 600000); // changes every 10 min
    imd.src = 'https://mausam.imd.gov.in/Satellite/3Dasiasec_ir1.jpg' + bust;
  }

  const nc = document.querySelector('[data-wx-ncmrwf]');
  if (!nc) return;
  const link = document.querySelector('[data-wx-ncmrwf-link]');
  const dateEl = document.querySelector('[data-wx-ncmrwf-date]');
  const MAX_DAYS_BACK = 4;

  function ymd(d) {
    // NCMRWF folders use India's calendar date (YYYY-MM-DD in IST)
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }

  function tryDay(back) {
    if (back > MAX_DAYS_BACK) {
      nc.alt = 'NCMRWF rainfall chart is not available right now';
      return;
    }
    const d = new Date(Date.now() - back * 86400000);
    const day = ymd(d);
    const url = 'https://nwp.ncmrwf.gov.in/Data/mihir/' + day + '/NCUMG-AIMR/NCUMG_AIMR_FCST.png';
    nc.onerror = function () { tryDay(back + 1); };
    nc.onload = function () {
      if (link) link.href = url;
      if (dateEl) dateEl.textContent = '\u00b7 model run ' + day;
    };
    nc.src = url;
  }

  tryDay(0);
})();

/* --- ECMWF open chart: rain + MSLP over Southern Asia ----------------------
   ECMWF's open-charts API (CC BY 4.0, CORS-enabled) returns the URL of the
   latest rendered chart, so ask it on each page load. */
(function () {
  'use strict';
  const img = document.querySelector('[data-wx-ecmwf]');
  if (!img) return;
  const dateEl = document.querySelector('[data-wx-ecmwf-date]');
  const API = 'https://charts.ecmwf.int/opencharts-api/v1/products/medium-mslp-rain/' +
    '?projection=opencharts_southern_asia';

  fetch(API)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (d) {
      img.src = d.data.link.href;
      // description looks like "Base time: ... Valid time: Sun 29 Nov 2026 12 UTC (+6h) Area : ..."
      const m = /Valid time:\s*(.*?\))/.exec(d.data.attributes.description || '');
      if (dateEl && m) dateEl.textContent = '\u00b7 valid ' + m[1];
    })
    .catch(function () {
      img.alt = 'ECMWF chart is not available right now';
    });
})();

