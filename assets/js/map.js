// Renders every .world-map on the page: highlights the countries in its JSON data,
// and shows a tooltip with the trips for each one.
(function () {
  var cache = {};
  function loadWorld(url) {
    if (!cache[url]) cache[url] = fetch(url).then(function (r) { return r.json(); });
    return cache[url];
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function render(el, world) {
    var visited = JSON.parse(el.querySelector('.world-map-data').textContent || '{}');
    var tooltip = el.querySelector('.world-map-tooltip');
    var all = topojson.feature(world, world.objects.countries);
    // Leave Antarctica out: it takes a lot of space and nobody's visited it (yet).
    var features = all.features.filter(function (f) { return f.id !== 'ATA'; });
    var hits = features.filter(function (f) { return visited[f.id]; });

    var width = 960, height = el.dataset.fit === 'visited' ? 540 : 500;
    var projection = d3.geoNaturalEarth1();
    // When zooming to visited countries, ignore a country's small outlying islands
    // (e.g. the Aleutians, which cross the date line) so they don't skew the view.
    function mainParts(f) {
      if (f.geometry.type !== 'MultiPolygon') return f;
      var polys = f.geometry.coordinates.map(function (c) {
        return { c: c, a: d3.geoArea({ type: 'Polygon', coordinates: c }) };
      });
      var max = d3.max(polys, function (p) { return p.a; });
      return { type: 'Feature', geometry: { type: 'MultiPolygon',
        coordinates: polys.filter(function (p) { return p.a >= max * 0.1; }).map(function (p) { return p.c; }) } };
    }
    var fitTo = (el.dataset.fit === 'visited' && hits.length)
      ? { type: 'FeatureCollection', features: hits.map(mainParts) }
      : { type: 'FeatureCollection', features: features };
    var pad = el.dataset.fit === 'visited' ? 50 : 10;
    projection.fitExtent([[pad, pad], [width - pad, height - pad]], fitTo);
    var path = d3.geoPath(projection);

    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'World map with ' + hits.length + ' visited countries highlighted');

    function add(tag, attrs, parent) {
      var n = document.createElementNS(ns, tag);
      for (var k in attrs) n.setAttribute(k, attrs[k]);
      (parent || svg).appendChild(n);
      return n;
    }
    add('rect', { 'class': 'ocean', width: width, height: height });
    add('path', { 'class': 'graticule', d: path(d3.geoGraticule10()) });

    var active = null;
    function hide() {
      tooltip.hidden = true;
      if (active) active.classList.remove('is-active');
      active = null;
    }
    function show(node, f, evt) {
      if (active && active !== node) active.classList.remove('is-active');
      active = node;
      node.classList.add('is-active');
      var trips = visited[f.id] || [];
      tooltip.innerHTML = '<strong>' + esc(f.properties.name) + '</strong>' +
        trips.map(function (t) { return '<a href="' + esc(t.url) + '">' + esc(t.title) + '</a>'; }).join('<br>');
      var box = el.getBoundingClientRect();
      tooltip.style.left = (evt.clientX - box.left) + 'px';
      tooltip.style.top = (evt.clientY - box.top) + 'px';
      tooltip.hidden = false;
    }

    features.forEach(function (f) {
      var d = path(f);
      if (!d) return;
      var p = add('path', { 'class': 'country' + (visited[f.id] ? ' visited' : ''), d: d });
      var title = add('title', {}, p);
      title.textContent = f.properties.name;
      if (!visited[f.id]) return;
      p.addEventListener('mousemove', function (e) { show(p, f, e); });
      p.addEventListener('mouseleave', function () { if (!tooltip.matches(':hover')) hide(); });
      p.addEventListener('click', function (e) {
        var trips = visited[f.id];
        // On a single click with one trip, go straight there (when not already on that trip page).
        if (trips.length === 1 && trips[0].url !== location.pathname && e.pointerType === 'mouse') {
          location.href = trips[0].url;
        } else {
          show(p, f, e);
          e.stopPropagation();
        }
      });
    });
    document.addEventListener('click', function (e) { if (!el.contains(e.target)) hide(); });

    el.insertBefore(svg, tooltip);
  }

  document.querySelectorAll('.world-map').forEach(function (el) {
    loadWorld(el.dataset.world)
      .then(function (world) { render(el, world); })
      .catch(function () { el.insertAdjacentHTML('beforeend', '<p>Could not load the map.</p>'); });
  });
})();
