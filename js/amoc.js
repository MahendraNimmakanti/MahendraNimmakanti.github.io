/* ============================================
   AMOC page — live paper list + observing-array map
   ============================================
   1) Latest papers: queried from the OpenAlex API (free, no key, CORS-enabled)
      on every page load, so the list is always current. Title-only search for
      "meridional overturning" OR "AMOC", journal articles only, newest first.
      We fetch a few extra results and de-duplicate by title (preprint/journal
      copies), then keep the 10 newest.
   2) Map: Leaflet + Esri Ocean basemap, with approximate array lines.
   The weekly e-mail alert (.github/workflows/amoc-alert.yml) uses the same
   OpenAlex query, so the website and the alert always agree. */

(function () {
  'use strict';

  // ---------- 1) Latest AMOC papers ----------
  const LIST_SIZE = 10;
  const listEl = document.getElementById('amocPapers');
  const updatedEl = document.getElementById('amocUpdated');

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function openAlexUrl() {
    const filter = [
      'title.search:"meridional overturning"|AMOC',
      'type:article',
      'primary_location.source.type:journal',
      'to_publication_date:' + todayISO(), // ignore future-dated issue dates
    ].join(',');
    return 'https://api.openalex.org/works?filter=' + encodeURIComponent(filter) +
      '&sort=publication_date:desc&per_page=25' +
      '&select=id,doi,title,publication_date,primary_location,authorships';
  }

  // Build DOM nodes with textContent (never innerHTML) — titles come from an external API.
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function authorLine(authorships) {
    const names = (authorships || []).map(function (a) {
      return a.author && a.author.display_name;
    }).filter(Boolean);
    if (!names.length) return '';
    return names.length > 3 ? names.slice(0, 3).join(', ') + ', et al.' : names.join(', ');
  }

  function formatDate(iso) {
    const d = new Date(iso + 'T00:00:00Z');
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  function render(works) {
    listEl.textContent = '';
    works.forEach(function (w) {
      const li = el('li', 'amoc-paper');
      const href = w.doi || w.id;
      const title = el('a', 'amoc-paper-title', w.title.replace(/<[^>]+>/g, ''));
      title.href = href;
      title.target = '_blank';
      title.rel = 'noopener';
      li.appendChild(title);

      const src = (w.primary_location && w.primary_location.source) || {};
      const meta = el('div', 'amoc-paper-meta');
      meta.appendChild(el('span', 'amoc-paper-date', formatDate(w.publication_date)));
      if (src.display_name) meta.appendChild(el('em', 'amoc-paper-journal', src.display_name));
      li.appendChild(meta);

      const authors = authorLine(w.authorships);
      if (authors) li.appendChild(el('div', 'amoc-paper-authors', authors));
      listEl.appendChild(li);
    });
  }

  function fail() {
    listEl.textContent = '';
    const li = el('li', 'amoc-paper-loading');
    li.appendChild(document.createTextNode('Could not load the paper list right now. '));
    const a = el('a', null, 'Search OpenAlex directly');
    a.href = 'https://openalex.org/works?filter=title.search:AMOC&sort=publication_date:desc';
    a.target = '_blank';
    a.rel = 'noopener';
    li.appendChild(a);
    listEl.appendChild(li);
  }

  if (listEl) {
    fetch(openAlexUrl())
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        const seen = new Set();
        const works = (data.results || []).filter(function (w) {
          if (!w.title || !w.publication_date) return false;
          const key = w.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, LIST_SIZE);
        if (!works.length) throw new Error('empty');
        render(works);
        if (updatedEl) {
          updatedEl.textContent = 'Checked ' + new Date().toLocaleString('en-IN', {
            dateStyle: 'medium', timeStyle: 'short',
          }) + ' (your local time) · source: OpenAlex';
        }
      })
      .catch(fail);
  }

  // ---------- 2) Observing-array map ----------
  const mapEl = document.getElementById('amocMap');
  if (!mapEl || typeof L === 'undefined') return;

  const map = L.map(mapEl, { scrollWheelZoom: false, worldCopyJump: true, zoomSnap: 0.25 })
    .setView([15, -35], 2);

  L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 10, attribution: 'Tiles &copy; Esri &mdash; GEBCO, NOAA, National Geographic, and other contributors' }
  ).addTo(map);

  // Approximate array paths as [lat, lon] vertices (illustrative, not survey-grade).
  const ARRAYS = [
    {
      name: 'RAPID–MOCHA (26.5°N)', color: '#C0392B',
      path: [[26.9, -79.8], [26.5, -76.8], [26.5, -50], [26.5, -24], [27.8, -13.5]],
      info: 'Since 2004 · Florida Straits cable + moorings across the basin to the Canary Islands · mean ≈ 17 Sv',
      url: 'https://rapid.ac.uk/',
    },
    {
      name: 'OSNAP (subpolar North Atlantic)', color: '#2E8B7A',
      path: [[53.6, -55.5], [56.5, -52], [60.0, -48], [60.1, -43.2]],
      info: 'OSNAP West: Labrador shelf → southern tip of Greenland · since 2014',
      url: 'https://www.o-snap.org/',
    },
    {
      name: 'OSNAP (subpolar North Atlantic)', color: '#2E8B7A',
      path: [[60.1, -42.8], [59.0, -36], [58.0, -29], [57.6, -22], [57.2, -14], [57.3, -7.5]],
      info: 'OSNAP East: Greenland → Irminger Sea → Iceland Basin → Rockall → Scotland · since 2014',
      url: 'https://www.o-snap.org/',
    },
    {
      name: 'MOVE (16°N)', color: '#8E44AD',
      path: [[16.3, -60.5], [15.5, -51.5]],
      info: 'Since 2000 · deep southward flow (North Atlantic Deep Water) east of the Lesser Antilles',
      url: 'https://www.oceansites.org/',
    },
    {
      name: 'SAMBA (34.5°S)', color: '#D4A843',
      path: [[-34.5, -53.0], [-34.5, -30], [-34.5, -5], [-34.5, 17.5]],
      info: 'Brazil → South Africa · South Atlantic MOC Basin-wide Array',
      url: 'https://www.aoml.noaa.gov/phod/SAMOC_international/',
    },
  ];

  const bounds = L.latLngBounds([]);
  ARRAYS.forEach(function (a) {
    a.path.forEach(function (pt) { bounds.extend(pt); });
    const popup = el('div', 'amoc-popup');
    popup.appendChild(el('strong', null, a.name));
    popup.appendChild(el('div', null, a.info));
    const link = el('a', null, 'Project website');
    link.href = a.url;
    link.target = '_blank';
    link.rel = 'noopener';
    popup.appendChild(link);

    L.polyline(a.path, { color: a.color, weight: 5, opacity: 0.9 })
      .bindPopup(popup)
      .bindTooltip(a.name, { sticky: true })
      .addTo(map);
  });

  // Zoom to the Atlantic arrays (and again after late layout, which Leaflet needs).
  function fit() { map.invalidateSize(); map.fitBounds(bounds, { padding: [20, 20] }); }
  fit();
  window.addEventListener('load', fit);
})();
