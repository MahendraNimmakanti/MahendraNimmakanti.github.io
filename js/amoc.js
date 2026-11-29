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

  function link(text, href, cls) {
    const a = el('a', cls, text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  // Key figure with a hover magnifier (desktop) and click-to-enlarge lightbox.
  function figureBlock(fig) {
    const wrap = el('figure', 'amoc-fig');
    const frame = el('div', 'amoc-fig-frame');
    const img = el('img');
    img.src = fig.src;
    img.alt = fig.number + ': ' + fig.caption;
    img.loading = 'lazy';
    const lens = el('div', 'amoc-lens');
    lens.style.backgroundImage = 'url("' + fig.src + '")';
    frame.appendChild(img);
    frame.appendChild(lens);
    frame.appendChild(el('span', 'amoc-fig-hint', 'Hover to magnify · click to enlarge'));

    const ZOOM = 2.5;
    frame.addEventListener('mousemove', function (e) {
      const r = img.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) { lens.style.opacity = 0; return; }
      lens.style.opacity = 1;
      lens.style.left = (x - lens.offsetWidth / 2) + 'px';
      lens.style.top = (y - lens.offsetHeight / 2) + 'px';
      lens.style.backgroundSize = (r.width * ZOOM) + 'px ' + (r.height * ZOOM) + 'px';
      lens.style.backgroundPosition = (-(x * ZOOM - lens.offsetWidth / 2)) + 'px ' + (-(y * ZOOM - lens.offsetHeight / 2)) + 'px';
    });
    frame.addEventListener('mouseleave', function () { lens.style.opacity = 0; });
    frame.addEventListener('click', function () { openLightbox(fig); });

    wrap.appendChild(frame);
    const cap = el('figcaption');
    cap.appendChild(el('strong', null, fig.number + '. '));
    cap.appendChild(document.createTextNode(fig.caption));
    cap.appendChild(el('span', 'amoc-fig-credit', 'Source: ' + fig.credit));
    wrap.appendChild(cap);
    return wrap;
  }

  function openLightbox(fig) {
    const box = el('div', 'amoc-lightbox');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', fig.number);
    const img = el('img');
    img.src = fig.src;
    img.alt = fig.caption;
    box.appendChild(img);
    box.appendChild(el('p', null, fig.credit + ' — click anywhere or press Esc to close'));
    function close() { box.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    box.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(box);
  }

  function render(works, store) {
    listEl.textContent = '';
    works.forEach(function (w, i) {
      const info = store[w.id] || {};
      const li = el('li', 'amoc-paper');
      const href = w.doi || w.id;

      const head = el('div', 'amoc-paper-head');
      head.appendChild(link(w.title.replace(/<[^>]+>/g, ''), href, 'amoc-paper-title'));
      const src = (w.primary_location && w.primary_location.source) || {};
      const meta = el('div', 'amoc-paper-meta');
      meta.appendChild(el('span', 'amoc-paper-date', formatDate(w.publication_date)));
      if (src.display_name) meta.appendChild(el('em', 'amoc-paper-journal', src.display_name));
      if (info.figure) meta.appendChild(el('span', 'amoc-badge', 'Key figure'));
      head.appendChild(meta);
      const authors = authorLine(w.authorships);
      if (authors) head.appendChild(el('div', 'amoc-paper-authors', authors));
      li.appendChild(head);

      // Expandable details: question → finding → why → figure.
      const details = el('details', 'amoc-paper-more');
      if (i === 0) details.open = true;
      const summary = el('summary');
      const s = info.summary;
      summary.appendChild(el('span', 'amoc-q-label', 'Key question'));
      const pending = info.title && info.summary === null
        ? 'No public abstract for this paper — open it at the publisher to read the details.'
        : 'Summary will appear after the next weekly update.';
      summary.appendChild(el('span', 'amoc-q', s ? s.question : pending));
      details.appendChild(summary);

      const body = el('div', 'amoc-paper-body');
      if (s) {
        const f = el('p'); f.appendChild(el('strong', null, 'Key finding: ')); f.appendChild(document.createTextNode(s.finding));
        const y = el('p'); y.appendChild(el('strong', null, 'Why it matters: ')); y.appendChild(document.createTextNode(s.why));
        body.appendChild(f);
        body.appendChild(y);
        body.appendChild(el('p', 'amoc-src-note', (info.summary_source || 'Summary of the abstract') + ' — see the paper for full details.'));
      } else if (info.title) {
        body.appendChild(el('p', 'amoc-src-note', 'No public abstract is available for this paper — read it at the publisher.'));
      }
      if (info.figure) {
        body.appendChild(figureBlock(info.figure));
      } else {
        const note = el('p', 'amoc-fig-link');
        note.appendChild(link('View the key figures at the publisher ↗', href));
        if (info.license === null || info.license === undefined) {
          note.appendChild(el('span', null, ' (figures are copyright of the publisher, so they are linked rather than shown here)'));
        } else if (!info.figure_allowed) {
          note.appendChild(el('span', null, ' (licence ' + info.license.toUpperCase() + ' does not allow figures to be reproduced here)'));
        }
        body.appendChild(note);
      }
      details.appendChild(body);
      li.appendChild(details);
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
    // Summaries + figures written weekly by tools/amoc_summaries.py (same site, so no CORS).
    const storeReq = fetch('data/amoc_papers.json?t=' + Math.floor(Date.now() / 3600000))
      .then(function (r) { return r.ok ? r.json() : { papers: {} }; })
      .catch(function () { return { papers: {} }; });

    Promise.all([fetch(openAlexUrl()), storeReq])
      .then(function (res) {
        if (!res[0].ok) throw new Error('HTTP ' + res[0].status);
        return res[0].json().then(function (data) { return [data, res[1].papers || {}]; });
      })
      .then(function (pair) {
        const data = pair[0];
        const store = pair[1];
        const seen = new Set();
        const works = (data.results || []).filter(function (w) {
          if (!w.title || !w.publication_date) return false;
          const key = w.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, LIST_SIZE);
        if (!works.length) throw new Error('empty');
        render(works, store);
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

  // NASA Blue Marble (shaded relief + bathymetry) from NASA GIBS — public domain.
  L.tileLayer(
    'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
    { maxZoom: 8, maxNativeZoom: 8,
      attribution: 'Imagery: NASA Blue Marble via <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> (public domain)' }
  ).addTo(map);

  // Approximate array paths as [lat, lon] vertices (illustrative, not survey-grade).
  const ARRAYS = [
    {
      name: 'RAPID–MOCHA (26.5°N)', short: 'RAPID–MOCHA 26.5°N', color: '#C0392B',
      path: [[26.9, -79.8], [26.5, -76.8], [26.5, -50], [26.5, -24], [27.8, -13.5]],
      info: 'Since 2004 · Florida Straits cable + moorings across the basin to the Canary Islands · mean ≈ 17 Sv',
      url: 'https://rapid.ac.uk/',
    },
    {
      name: 'OSNAP (subpolar North Atlantic)', color: '#2E8B7A',
      path: [[53.6, -55.5], [56.5, -52], [60.0, -48], [60.1, -43.2]],
      label: false, info: 'OSNAP West: Labrador shelf → southern tip of Greenland · since 2014',
      url: 'https://www.o-snap.org/',
    },
    {
      name: 'OSNAP (subpolar North Atlantic)', color: '#2E8B7A',
      path: [[60.1, -42.8], [59.0, -36], [58.0, -29], [57.6, -22], [57.2, -14], [57.3, -7.5]],
      short: 'OSNAP', info: 'OSNAP East: Greenland → Irminger Sea → Iceland Basin → Rockall → Scotland · since 2014',
      url: 'https://www.o-snap.org/',
    },
    {
      name: 'MOVE (16°N)', short: 'MOVE 16°N', color: '#8E44AD',
      path: [[16.3, -60.5], [15.5, -51.5]],
      info: 'Since 2000 · deep southward flow (North Atlantic Deep Water) east of the Lesser Antilles',
      url: 'https://www.oceansites.org/',
    },
    {
      name: 'SAMBA (34.5°S)', short: 'SAMBA 34.5°S', color: '#D4A843',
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

    // Soft white glow underneath, coloured line on top, permanent label at the east end.
    L.polyline(a.path, { color: '#ffffff', weight: 11, opacity: 0.35, interactive: false }).addTo(map);
    L.polyline(a.path, { color: a.color, weight: 5, opacity: 1, lineCap: 'round' })
      .bindPopup(popup)
      .addTo(map);
    if (a.label !== false) {
      L.tooltip({ permanent: true, direction: 'right', className: 'amoc-map-label', offset: [8, 0] })
        .setLatLng(a.path[a.path.length - 1])
        .setContent(a.short)
        .addTo(map);
    }
  });

  // Zoom to the Atlantic arrays (and again after late layout, which Leaflet needs).
  function fit() { map.invalidateSize(); map.fitBounds(bounds, { padding: [20, 20] }); }
  fit();
  window.addEventListener('load', fit);
})();
