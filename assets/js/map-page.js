// Map page: world map with zoom, visited counter, continent chips, filters and a country list.
(function () {
  var root = document.querySelector('.mp');
  if (!root) return;

  var NS = 'http://www.w3.org/2000/svg';
  var W = 1000, H = 520;
  var CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
  // Map views per continent, as [west, south, east, north] in degrees.
  var VIEWS = {
    'Africa': [-20, -36, 55, 38], 'Asia': [25, -11, 150, 56], 'Europe': [-25, 34, 45, 71],
    'North America': [-170, 6, -50, 75], 'South America': [-85, -56, -33, 13], 'Oceania': [110, -48, 180, 2]
  };

  var visited = JSON.parse(root.querySelector('.mp-visited').textContent || '{}');
  var bucket = JSON.parse(root.querySelector('.mp-bucket').textContent || '[]') || [];
  var planned = {};   // country code -> bucket items, only for countries not visited yet
  bucket.forEach(function (b) { if (b.code && !visited[b.code]) (planned[b.code] = planned[b.code] || []).push(b); });
  var extraShapes = {}, NAMES = { XKX: 'Kosovo', HKG: 'Hong Kong', TWN: 'Taiwan', PYF: 'French Polynesia' };
  var EXTRA_CONT = { XKX: 'Europe', HKG: 'Asia', TWN: 'Asia', PYF: 'Oceania' };
  var flags = root.dataset.flags;
  var state = { q: '', status: 'all', cont: 'all', trip: 'all', group: true, desc: false };
  var countries = [], byCode = {}, shapes = {};
  var mapEl = root.querySelector('.mp-map'), tooltip = root.querySelector('.world-map-tooltip');
  var svg, g, projection, zoom = { k: 1, x: 0, y: 0 };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function el(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function isVisited(c) {
    var t = visited[c.c];
    if (!t) return false;
    if (state.trip === 'all') return true;
    return t.some(function (x) { return x.url === state.trip; });
  }
  function matches(c) {
    if (state.cont !== 'all' && c.k !== state.cont) return false;
    var v = isVisited(c);
    if (state.status === 'visited' && !v) return false;
    if (state.status === 'todo' && v) return false;
    if (state.status === 'planned' && (v || !planned[c.c])) return false;
    if (state.q && c.n.toLowerCase().indexOf(state.q) === -1) return false;
    return true;
  }

  // ---------- Map ----------
  function drawMap(world) {
    var feats = topojson.feature(world, world.objects.countries).features
      .filter(function (f) { return f.id !== 'ATA'; });
    projection = d3.geoNaturalEarth1().fitExtent([[8, 8], [W - 8, H - 8]], { type: 'FeatureCollection', features: feats });
    var path = d3.geoPath(projection);

    svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'World map of visited countries' }, mapEl);
    el('rect', { 'class': 'ocean', width: W, height: H }, svg);
    g = el('g', {}, svg);
    el('path', { 'class': 'graticule', d: path(d3.geoGraticule10()) }, g);

    feats.forEach(function (f) {
      var d = path(f);
      if (!d) return;
      var c = byCode[f.id];
      // Some countries come as more than one shape (Australia + Ashmore and Cartier Is.):
      // add the extra outline to the existing path so the whole country gets coloured.
      if (c && shapes[c.c]) { shapes[c.c].setAttribute('d', shapes[c.c].getAttribute('d') + d); return; }
      var p = el('path', { 'class': 'country' + (c ? '' : ' other'), d: d }, g);
      if (!c) {
        if (visited[f.id] || planned[f.id]) {
          extraShapes[f.id] = p;
          var x = { c: f.id, n: NAMES[f.id] || f.properties.name, extra: true };
          p.addEventListener('mousemove', function (e) { showTip(x, e); });
          p.addEventListener('mouseleave', hideTip);
          p.addEventListener('click', function (e) { e.stopPropagation(); showTip(x, e); });
        }
        return;
      }
      shapes[c.c] = p;
      // Countries too small to click get a dot as well.
      var b = path.bounds(f);
      if ((b[1][0] - b[0][0]) * (b[1][1] - b[0][1]) < 30) c.dot = true;
    });
    countries.forEach(function (c) {
      if (shapes[c.c] && !c.dot) return;
      var xy = projection([c.ll[1], c.ll[0]]);
      var dot = el('circle', { 'class': 'country dot', cx: xy[0], cy: xy[1], r: 2.6 }, g);
      if (!shapes[c.c]) shapes[c.c] = dot; else c.dotEl = dot;
    });
    countries.forEach(function (c) {
      [shapes[c.c], c.dotEl].forEach(function (n) {
        if (!n) return;
        n.addEventListener('mousemove', function (e) { showTip(c, e); });
        n.addEventListener('mouseleave', hideTip);
        n.addEventListener('click', function (e) { e.stopPropagation(); showTip(c, e); focusRow(c); });
      });
    });
    drawPins();
    setupZoom();
  }

  function itemXY(b) {
    if (b.lat != null) return projection([b.lng, b.lat]);
    var c = byCode[b.code];
    return c ? projection([c.ll[1], c.ll[0]]) : null;
  }
  function drawPins() {
    var layer = el('g', { 'class': 'pins' }, g);
    bucket.forEach(function (b) {
      if (b.lat == null) return;
      var xy = itemXY(b);
      var pin = el('circle', { 'class': 'pin', cx: xy[0], cy: xy[1] }, layer);
      b.pinEl = pin;
      pin.addEventListener('mousemove', function (e) { showPinTip(b, e); });
      pin.addEventListener('mouseleave', hideTip);
      pin.addEventListener('click', function (e) { e.stopPropagation(); showPinTip(b, e); });
    });
  }
  function showPinTip(b, e) {
    tooltip.innerHTML = '<strong>' + esc(b.name) + '</strong>' + (b.note ? esc(b.note) + '<br>' : '') +
      '<span class="tip-todo">' + esc(b.group) + (b.when ? ' · ' + esc(b.when) : '') + '</span>';
    placeTip(e);
  }
  function placeTip(e) {
    var box = root.querySelector('.mp-mapwrap').getBoundingClientRect();
    tooltip.style.left = (e.clientX - box.left) + 'px';
    tooltip.style.top = (e.clientY - box.top) + 'px';
    tooltip.hidden = false;
  }

  function paintMap() {
    countries.forEach(function (c) {
      var v = isVisited(c), m = matches(c);
      [shapes[c.c], c.dotEl].forEach(function (n) {
        if (!n) return;
        n.classList.toggle('visited', v);
        n.classList.toggle('planned', !v && !!planned[c.c]);
        n.classList.toggle('dim', !m);
      });
    });
    Object.keys(extraShapes).forEach(function (k) {
      var n = extraShapes[k];
      n.classList.toggle('visited', !!visited[k] && state.trip === 'all');
      n.classList.toggle('planned', !visited[k] && !!planned[k]);
      var v = !!visited[k] && state.trip === 'all';
      n.classList.toggle('dim', (state.cont !== 'all' && EXTRA_CONT[k] !== state.cont) || !!state.q ||
        (state.status === 'visited' && !v) || (state.status === 'todo' && v) || (state.status === 'planned' && (v || !planned[k])));
    });
    bucket.forEach(function (b) {
      if (!b.pinEl) return;
      var c = byCode[b.code], cont = c ? c.k : EXTRA_CONT[b.code];
      var hide = state.status === 'visited' || state.status === 'todo' || state.trip !== 'all' ||
        (state.cont !== 'all' && cont !== state.cont);
      b.pinEl.classList.toggle('dim', hide);
    });
  }

  function showTip(c, e) {
    var t = visited[c.c], links = (t || []).filter(function (x) { return x.url; });
    var p = planned[c.c];
    tooltip.innerHTML = '<strong>' + esc(c.n) + '</strong>' + (!t ? (p ? '<span class="tip-plan">On my list' + (p[0].when ? ' · ' + esc(p[0].when) : '') + '</span>' : '<span class="tip-todo">Not yet</span>')
      : links.length ? links.map(function (x) { return '<a href="' + esc(x.url) + '">' + esc(x.title) + '</a>'; }).join('<br>')
      : 'Visited');
    var box = root.querySelector('.mp-mapwrap').getBoundingClientRect();
    tooltip.style.left = (e.clientX - box.left) + 'px';
    tooltip.style.top = (e.clientY - box.top) + 'px';
    tooltip.hidden = false;
  }
  function hideTip() { if (!tooltip.matches(':hover')) tooltip.hidden = true; }

  // ---------- Zoom & pan (wheel, drag, pinch, buttons) ----------
  function applyZoom() {
    g.setAttribute('transform', 'translate(' + zoom.x + ' ' + zoom.y + ') scale(' + zoom.k + ')');
    svg.style.setProperty('--k', zoom.k);
  }
  function clamp() {
    zoom.k = Math.max(1, Math.min(zoom.k, 40));
    zoom.x = Math.min(0, Math.max(W - W * zoom.k, zoom.x));
    zoom.y = Math.min(0, Math.max(H - H * zoom.k, zoom.y));
  }
  function zoomAt(factor, px, py) {
    var k = Math.max(1, Math.min(zoom.k * factor, 40));
    zoom.x = px - (px - zoom.x) * (k / zoom.k);
    zoom.y = py - (py - zoom.y) * (k / zoom.k);
    zoom.k = k; clamp(); applyZoom();
  }
  function animateTo(target) {
    var from = { k: zoom.k, x: zoom.x, y: zoom.y }, t0 = performance.now(), dur = 600;
    function step(now) {
      var t = Math.min(1, (now - t0) / dur), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      zoom.k = from.k + (target.k - from.k) * e;
      zoom.x = from.x + (target.x - from.x) * e;
      zoom.y = from.y + (target.y - from.y) * e;
      applyZoom();
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function zoomToView(name) {
    if (!VIEWS[name]) return animateTo({ k: 1, x: 0, y: 0 });
    var v = VIEWS[name], xs = [], ys = [];
    for (var i = 0; i <= 8; i++) {
      var lon = v[0] + (v[2] - v[0]) * i / 8;
      [v[1], v[3]].forEach(function (lat) { var p = projection([lon, lat]); xs.push(p[0]); ys.push(p[1]); });
    }
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
    var k = Math.min(W / (x1 - x0), H / (y1 - y0)) * 0.95;
    var target = { k: k, x: W / 2 - k * (x0 + x1) / 2, y: H / 2 - k * (y0 + y1) / 2 };
    var save = zoom; zoom = target; clamp(); target = zoom; zoom = save;
    animateTo(target);
  }
  function setupZoom() {
    function toSvg(e) {
      var r = svg.getBoundingClientRect();
      return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
    }
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = toSvg(e); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, p[0], p[1]);
    }, { passive: false });
    var pts = {}, last = null, moved = false;
    svg.addEventListener('pointerdown', function (e) { pts[e.pointerId] = toSvg(e); moved = false; svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      var p = toSvg(e), ids = Object.keys(pts);
      if (ids.length === 1) {
        var dx = p[0] - pts[e.pointerId][0], dy = p[1] - pts[e.pointerId][1];
        if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
        zoom.x += dx; zoom.y += dy; clamp(); applyZoom();
      } else if (ids.length === 2) {
        var o = pts[ids[0] == e.pointerId ? ids[1] : ids[0]];
        var d = Math.hypot(p[0] - o[0], p[1] - o[1]);
        if (last) zoomAt(d / last, (p[0] + o[0]) / 2, (p[1] + o[1]) / 2);
        last = d; moved = true;
      }
      pts[e.pointerId] = p;
    });
    function up(e) { delete pts[e.pointerId]; last = null; }
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('click', function (e) { if (moved) e.stopPropagation(); }, true);
    root.querySelectorAll('[data-zoom]').forEach(function (b) {
      b.addEventListener('click', function () {
        var z = b.dataset.zoom;
        if (z === 'reset') return animateTo({ k: 1, x: 0, y: 0 });
        zoomAt(z === 'in' ? 1.6 : 1 / 1.6, W / 2, H / 2);
      });
    });
    document.addEventListener('click', function (e) { if (!root.querySelector('.mp-mapwrap').contains(e.target)) tooltip.hidden = true; });
  }

  // ---------- Counter & continent chips ----------
  function renderCounts() {
    var scope = countries.filter(function (c) { return state.cont === 'all' || c.k === state.cont; });
    var v = scope.filter(isVisited).length, pct = scope.length ? Math.round(v * 100 / scope.length) : 0;
    root.querySelector('.mp-n').textContent = v;
    root.querySelector('.mp-total').textContent = scope.length;
    root.querySelector('.mp-scope').textContent = state.cont === 'all' ? 'countries in the world' : 'countries in ' + state.cont;
    var bar = root.querySelector('.mp-bar');
    bar.firstElementChild.style.width = pct + '%';
    bar.setAttribute('aria-valuenow', pct);
    var onList = scope.filter(function (c) { return !isVisited(c) && planned[c.c]; }).length;
    root.querySelector('.mp-left').textContent = pct + '% done · ' + (scope.length - v) + ' to go' +
      (onList ? ' · ' + onList + ' on my list' : '') + (state.trip !== 'all' ? ' · on this trip' : '');

    var chips = root.querySelector('.mp-chips');
    chips.innerHTML = '';
    ['all'].concat(CONTINENTS).forEach(function (k) {
      var list = countries.filter(function (c) { return k === 'all' || c.k === k; });
      var n = list.filter(isVisited).length, share = list.length ? Math.round(n * 100 / list.length) : 0;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mp-chip' + (state.cont === k ? ' on' : '');
      b.innerHTML = '<span class="mp-chip-pct">' + share + '%</span>' +
        '<span class="mp-chip-name">' + (k === 'all' ? 'World' : k) + '</span>' +
        '<span class="mp-chip-n">' + n + '/' + list.length + '</span>' +
        '<span class="mp-chip-bar"><span style="width:' + share + '%"></span></span>';
      b.addEventListener('click', function () { setCont(k); });
      chips.appendChild(b);
    });
  }

  // ---------- List ----------
  function rowHtml(c) {
    var html = '';
    var v = isVisited(c), t = (visited[c.c] || []).filter(function (x) { return x.url; });
    var p = !v && planned[c.c], when = p && p.filter(function (x) { return x.when; })[0];
    html += '<li class="mp-row' + (v ? ' is-visited' : '') + (p ? ' is-planned' : '') + '" data-code="' + c.c + '">' +
      '<img class="mp-flag" src="' + flags + c.f + '.svg" alt="" loading="lazy" width="24" height="18">' +
      '<span class="mp-name">' + esc(c.n) + '</span>' +
      '<span class="mp-trips">' + t.map(function (x) { return '<a href="' + esc(x.url) + '">' + esc(x.title) + '</a>'; }).join(' ') + '</span>' +
      (p ? '<span class="mp-plan">' + (when ? esc(when.when) : 'On my list') + '</span>' : '') +
      '<span class="mp-status" title="' + (v ? 'Visited' : p ? 'On my list' : 'Not yet') + '">' + (v ? '<i class="fas fa-check"></i>' : '') + '</span></li>';
    return html;
  }
  function renderList() {
    var list = root.querySelector('.mp-list');
    var shown = countries.filter(matches);
    if (!shown.length) { list.innerHTML = '<p class="mp-empty">No countries match these filters.</p>'; return; }
    // Always A-Z inside a continent; without grouping, A-Z or Z-A.
    shown.sort(function (a, b) { return a.n.localeCompare(b.n); });
    var html = '';
    if (!state.group) {
      if (state.desc) shown.reverse();
      list.classList.add('is-flat');
      list.innerHTML = '<div class="mp-listhead"><button type="button" class="mp-sort" aria-label="Sort ' + (state.desc ? 'A to Z' : 'Z to A') + '">' +
        (state.desc ? 'Z–A' : 'A–Z') + '<span class="mp-arrows"><i class="fas fa-caret-up' + (state.desc ? '' : ' on') + '"></i><i class="fas fa-caret-down' + (state.desc ? ' on' : '') + '"></i></span></button>' +
        '<span>' + shown.length + (shown.length === 1 ? ' country' : ' countries') + '</span></div><ul class="mp-flat">' + shown.map(rowHtml).join('') + '</ul>';
      list.querySelector('.mp-sort').addEventListener('click', function () { state.desc = !state.desc; renderList(); });
      hookRows(list);
      return;
    }
    list.classList.remove('is-flat');
    (state.cont === 'all' ? CONTINENTS : [state.cont]).forEach(function (k) {
      var rows = shown.filter(function (c) { return c.k === k; });
      if (!rows.length) return;
      // With a status filter on, "x of x visited" says nothing: just count the countries.
      var label = state.status === 'all'
        ? rows.filter(isVisited).length + ' of ' + rows.length + ' visited'
        : rows.length + (rows.length === 1 ? ' country' : ' countries');
      html += '<section class="mp-group"><h3>' + k + ' <span>' + label + '</span></h3><ul>';
      html += rows.map(rowHtml).join('');
      html += '</ul></section>';
    });
    list.innerHTML = html;
    hookRows(list);
  }
  function hookRows(list) {
    list.querySelectorAll('.mp-row').forEach(function (r) {
      var c = byCode[r.dataset.code];
      r.addEventListener('mouseenter', function () { [shapes[c.c], c.dotEl].forEach(function (n) { if (n) n.classList.add('hl'); }); });
      r.addEventListener('mouseleave', function () { [shapes[c.c], c.dotEl].forEach(function (n) { if (n) n.classList.remove('hl'); }); });
    });
  }
  function focusRow(c) {
    var r = root.querySelector('.mp-row[data-code="' + c.c + '"]');
    if (!r) return;
    root.querySelectorAll('.mp-row.flash').forEach(function (x) { x.classList.remove('flash'); });
    r.classList.add('flash');
  }

  function renderExtras() {
    var names = Object.keys(visited).filter(function (k) { return !byCode[k] && NAMES[k]; }).map(function (k) { return NAMES[k]; });
    root.querySelector('.mp-extras').textContent = names.length
      ? 'Also been to ' + names.join(' and ') + ', which aren\'t among the 195 countries counted here.' : '';
  }
  function renderBucket() {
    var groups = [];
    bucket.forEach(function (b) { if (groups.indexOf(b.group) === -1) groups.push(b.group); });
    var wrap = root.querySelector('.mp-bucket-groups');
    wrap.innerHTML = groups.map(function (gname) {
      var items = bucket.filter(function (b) { return b.group === gname; });
      return '<div class="mp-bgroup"><h3>' + esc(gname) + ' <span>' + items.length + '</span></h3><div class="mp-bcards">' +
        items.map(function (b) {
          var c = byCode[b.code], i = bucket.indexOf(b);
          var flag = c ? '<img class="mp-flag" src="' + flags + c.f + '.svg" alt="" loading="lazy" width="24" height="18">' : '<span class="mp-flag mp-flag-none"><i class="fas fa-map-marker-alt"></i></span>';
          return '<button type="button" class="mp-bcard" data-i="' + i + '">' + flag +
            '<span class="mp-bname">' + esc(b.name) + (b.note ? '<small>' + esc(b.note) + '</small>' : '') + '</span>' +
            (b.when ? '<span class="mp-when">' + esc(b.when) + '</span>' : '') + '</button>';
        }).join('') + '</div></div>';
    }).join('');
    wrap.querySelectorAll('.mp-bcard').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var b = bucket[+btn.dataset.i], xy = itemXY(b);
        if (!xy) return;
        // Clear filters that would hide this item, then fly to it.
        var c = byCode[b.code], cont = c ? c.k : EXTRA_CONT[b.code];
        if (state.cont !== 'all' && state.cont !== cont) { state.cont = 'all'; root.querySelector('.mp-cont').value = 'all'; }
        if (state.status === 'visited' || state.status === 'todo') {
          state.status = 'all';
          root.querySelectorAll('.mp-seg button').forEach(function (x) { x.classList.toggle('on', x.dataset.status === 'all'); });
        }
        if (state.trip !== 'all') { state.trip = 'all'; root.querySelector('.mp-trip').value = 'all'; }
        update();
        root.querySelector('.mp-mapwrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
        var k = b.lat != null ? 6 : 4, t = { k: k, x: W / 2 - k * xy[0], y: H / 2 - k * xy[1] };
        var save = zoom; zoom = t; clamp(); t = zoom; zoom = save;
        animateTo(t);
        (b.pinEl ? [b.pinEl] : [shapes[b.code], extraShapes[b.code]]).forEach(function (n) {
          if (!n) return;
          n.classList.add('hl'); setTimeout(function () { n.classList.remove('hl'); }, 2500);
        });
      });
    });
  }

  function update() { paintMap(); renderCounts(); renderList(); }
  function setCont(k) {
    state.cont = k;
    root.querySelector('.mp-cont').value = k;
    zoomToView(k);
    update();
  }

  // ---------- Filters ----------
  root.querySelector('.mp-groupbtn').addEventListener('click', function () {
    state.group = !state.group;
    this.classList.toggle('on', state.group);
    this.setAttribute('aria-pressed', state.group);
    renderList();
  });
  root.querySelector('.mp-search input').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); update(); });
  root.querySelectorAll('.mp-seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.status = b.dataset.status;
      root.querySelectorAll('.mp-seg button').forEach(function (x) { x.classList.toggle('on', x === b); });
      update();
    });
  });
  root.querySelector('.mp-cont').addEventListener('change', function (e) { setCont(e.target.value); });
  root.querySelector('.mp-trip').addEventListener('change', function (e) { state.trip = e.target.value; update(); });

  Promise.all([
    fetch(root.dataset.world).then(function (r) { return r.json(); }),
    fetch(root.dataset.countries).then(function (r) { return r.json(); })
  ]).then(function (res) {
    countries = res[1];
    countries.forEach(function (c) { byCode[c.c] = c; });
    drawMap(res[0]);
    update();
    renderExtras();
    renderBucket();
  }).catch(function () {
    mapEl.innerHTML = '<p class="mp-empty">Could not load the map.</p>';
  });
})();
