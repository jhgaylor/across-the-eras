// skipto.tv — town map. Draws a show's places.json as bubbles on a US outline (inline SVG, no map library or
// tile service). Bubble area = episodes in the current filter at that town. Used by app.js; no globals but PlaceMap.
(function (root) {
  // Albers equal-area conic, the usual lower-48 parameters. Returns [x, y] in arbitrary units (y grows down).
  const RAD = Math.PI / 180, P1 = 29.5 * RAD, P2 = 45.5 * RAD, P0 = 37.5 * RAD, L0 = -96 * RAD;
  const N = (Math.sin(P1) + Math.sin(P2)) / 2, C = Math.cos(P1) ** 2 + 2 * N * Math.sin(P1);
  const R0 = Math.sqrt(C - 2 * N * Math.sin(P0)) / N;
  function albers(lon, lat) {
    const r = Math.sqrt(C - 2 * N * Math.sin(lat * RAD)) / N, t = N * (lon * RAD - L0);
    return [r * Math.sin(t), -(R0 - r * Math.cos(t))];
  }
  // Rings of a (Multi)Polygon, by nesting depth: some outline files store MultiPolygons as a bare list of rings.
  const depth = a => Array.isArray(a) ? 1 + depth(a[0]) : 0;
  const ringsOf = g => { const c = g.coordinates || [], d = depth(c); return (d === 3 ? c : d === 4 ? c.flat() : []).filter(r => r.length >= 3 && r.every(p => p.length === 2)); };
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  // Build the static parts once: projection fitted to the outline, the outline path, which places are on it.
  function create(container, { states, places, onPick, onHover }) {
    const pts = []; states.features.forEach(f => ringsOf(f.geometry).forEach(ring => ring.forEach(([x, y]) => pts.push(albers(x, y)))));
    const minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0]));
    const minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
    const W = 960, pad = 14, k = (W - 2 * pad) / (maxX - minX), H = Math.round((maxY - minY) * k + 2 * pad);
    const proj = (lon, lat) => { const [x, y] = albers(lon, lat); return [pad + (x - minX) * k, pad + (y - minY) * k]; };
    const inside = (x, y) => x >= 0 && x <= W && y >= 0 && y <= H;

    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "placemap-svg", role: "img", "aria-label": "Map of towns" });
    const d = states.features.map(f => ringsOf(f.geometry).map(ring => "M" + ring.map(([x, y]) => proj(x, y).map(v => v.toFixed(1)).join(",")).join("L") + "Z").join("")).join("");
    svg.appendChild(svgEl("path", { d, class: "placemap-land" }));
    const dots = svgEl("g", { class: "placemap-dots" }), labels = svgEl("g", { class: "placemap-labels" });
    svg.append(dots, labels);
    container.innerHTML = ""; container.appendChild(svg);

    const onMap = [], offMap = [];
    places.forEach(p => { const [x, y] = proj(p.lon, p.lat); (inside(x, y) ? onMap : offMap).push({ ...p, x, y }); });

    // counts: Map name → episodes; selected: town name or ""
    function update(counts, selected) {
      const focused = svg.contains(document.activeElement) ? document.activeElement.getAttribute("data-name") : null;
      dots.innerHTML = ""; labels.innerHTML = "";
      const max = Math.max(1, ...counts.values());
      const radius = n => n ? 3 + 19 * Math.sqrt(n / max) : 1.6;
      // big bubbles first so small towns sit on top and stay clickable
      onMap.slice().sort((a, b) => (counts.get(b.name) || 0) - (counts.get(a.name) || 0)).forEach(p => {
        const n = counts.get(p.name) || 0;
        const c = svgEl("circle", { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: radius(n).toFixed(1), class: "placemap-dot" + (n ? "" : " zero") + (p.name === selected ? " on" : selected ? " dim" : "") });
        c.setAttribute("data-name", p.name);
        if (n) {
          c.setAttribute("tabindex", "0"); c.setAttribute("role", "button");
          c.setAttribute("aria-label", `${p.name}: ${n} episode${n === 1 ? "" : "s"}`);
          c.addEventListener("click", () => onPick(p.name));
          c.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(p.name); } });
          c.addEventListener("mouseenter", () => onHover(p, n, c));
          c.addEventListener("focus", () => onHover(p, n, c));
          c.addEventListener("mouseleave", () => onHover(null));
          c.addEventListener("blur", () => onHover(null));
        }
        dots.appendChild(c);
      });
      // the rebuild drops focus; put it back on the same town (keyboard picks keep their place)
      if (focused) { const again = [...dots.children].find(c => c.getAttribute("data-name") === focused && c.hasAttribute("tabindex")); if (again) again.focus(); }
      // label the biggest few plus the selection
      const top = onMap.filter(p => counts.get(p.name)).sort((a, b) => counts.get(b.name) - counts.get(a.name)).slice(0, 6).map(p => p.name);
      onMap.filter(p => top.includes(p.name) || p.name === selected).forEach(p => {
        const r = radius(counts.get(p.name) || 0) + 4, left = p.x > W * 0.82; // flip near the right edge so labels aren't clipped
        const t = svgEl("text", { x: (left ? p.x - r : p.x + r).toFixed(1), y: (p.y + 4).toFixed(1), "text-anchor": left ? "end" : "start", class: "placemap-label" + (p.name === selected ? " on" : "") });
        t.textContent = p.name; labels.appendChild(t);
      });
    }
    return { update, offMap, W, H };
  }

  root.PlaceMap = { create, albers };
})(typeof self !== "undefined" ? self : this);
