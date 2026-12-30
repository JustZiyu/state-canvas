'use strict';

const drawGraph = (() => {
  const layouts = [
    null,
    [[360, 194]],
    [[200, 194], [520, 194]],
    [[121, 253], [360, 103], [599, 253]],
    [[120, 194], [360, 104], [600, 194], [360, 284]],
    [[130, 107], [406, 107], [406, 281], [130, 281], [596, 194]],
    [[110, 194], [252, 103], [468, 103], [610, 194], [468, 285], [252, 285]]
  ];
  const ink = '#201e1c', line = '#4d4946', active = '#c52f20';
  const ns = 'http://www.w3.org/2000/svg';
  const add = ([x, y], [a, b], t = 1) => [x + a * t, y + b * t];
  const distance = ([x, y], [a, b]) => Math.hypot(x - a, y - b);
  const unit = (a, b) => add([0, 0], add(b, a, -1), 1 / distance(a, b));
  const normal = ([x, y]) => [-y, x];
  const cache = new WeakMap();

  function svg(parent, name, attrs = {}, text) {
    const node = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }

  function loop(point, index) {
    const axis = index === 0 ? [-0.5, -Math.sqrt(0.75)] : unit([360, 194], point);
    const side = normal(axis);
    const offset = (a, b) => add(add(point, axis, a), side, b);
    return {
      d: `M${offset(24, -23)} C${offset(81, -76)} ${offset(83, 76)} ${offset(27, 24)}`,
      label: offset(68, 0)
    };
  }

  function arc(a, b, bend) {
    const mid = add(a, add(b, a, -1), 0.5);
    const ctrl = add(mid, normal(unit(a, b)), bend);
    const start = add(a, unit(a, ctrl), 33);
    const end = add(b, unit(b, ctrl), 36);
    const samples = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      return add(add(add([0, 0], start, (1 - t) ** 2), ctrl, 2 * t * (1 - t)), end, t ** 2);
    });
    return { d: `M${start} Q${ctrl} ${end}`, samples };
  }

  function curveCost(samples, points, endpoints, placed) {
    let score = 0;
    for (const [x, y] of samples) {
      if (x < 15 || x > 705 || y < 15 || y > 373) score += 100;
      for (const p of points) {
        if (!endpoints.includes(p)) score += Math.max(0, 43 - distance([x, y], p));
      }
    }
    // Two arrows using the same port would obscure the arrowhead.
    for (const edge of placed) {
      for (const tip of [samples[0], samples.at(-1)]) {
        score += Math.max(0, 13 - distance(tip, edge.samples[0]));
        score += Math.max(0, 13 - distance(tip, edge.samples.at(-1)));
      }
    }
    return score;
  }

  function placeLabels(edges, points) {
    for (const edge of edges) {
      if (edge.label) continue;
      // Move along the curve to leave its intersections and nearby labels clear.
      const cost = i => {
        const [x, y] = edge.samples[i];
        let score = Math.abs(i - 10);
        for (const p of points) {
          score += Math.max(0, 41 + edge.width / 2 - distance([x, y], p)) * 8;
        }
        for (const other of edges) {
          if (other === edge) continue;
          if (other.label && Math.abs(y - other.label[1]) < 34 &&
            Math.abs(x - other.label[0]) < (edge.width + other.width) / 2 + 5) score += 1000;
          if (other.samples?.some(([u, v]) => Math.abs(x - u) < edge.width / 2 + 5 &&
            Math.abs(y - v) < 19)) score += 60;
        }
        return score;
      };
      const best = [10, 8, 12, 6, 14, 4, 16, 3, 17].map(i => ({ i, score: cost(i) }))
        .sort((a, b) => a.score - b.score)[0];
      edge.label = edge.samples[best.i];
    }
  }

  function routes(machine, order, points) {
    if (cache.has(machine)) return cache.get(machine);
    // When multiple symbols take the same edge, show just one arrow.
    const pairs = [];
    for (const [from, table] of machine.delta) {
      for (const [symbol, to] of table) {
        const pair = pairs.find(p => p.from === from && p.to === to);
        if (pair) pair.symbols.push(symbol);
        else pairs.push({ from, to, symbols: [symbol] });
      }
    }

    const placed = [];
    const span = pair => distance(points[order.indexOf(pair.from)], points[order.indexOf(pair.to)]);
    const edges = pairs.sort((a, b) => span(a) - span(b)).map(pair => {
      const i = order.indexOf(pair.from), j = order.indexOf(pair.to);
      const a = points[i], b = points[j];
      let geometry;
      if (i === j) {
        geometry = loop(a, i);
      } else {
        const paired = pairs.some(p => p.from === pair.to && p.to === pair.from);
        const bends = paired ? [-50, -85, -125, -155, -30] : [0, -49, 49, -93, 93, -135, 135, -180, 180];
        geometry = bends.map((bend, k) => {
          const curve = arc(a, b, bend);
          curve.score = curveCost(curve.samples, points, [a, b], placed) + k;
          return curve;
        }).sort((u, v) => u.score - v.score)[0];
        placed.push(geometry);
      }
      return { ...pair, ...geometry, width: 25 * pair.symbols.length + 5 };
    });
    placeLabels(edges, points);
    cache.set(machine, edges);
    return edges;
  }

  return function draw(machine, current, previous, symbol) {
    const root = document.createElementNS(ns, 'svg');
    root.setAttribute('viewBox', '0 0 720 388');
    root.setAttribute('role', 'img');
    // Keep an exported SVG readable without the page's stylesheet.
    root.setAttribute('font-family', getComputedStyle(document.body).fontFamily);
    root.setAttribute('text-anchor', 'middle');
    svg(root, 'title', {}, `自动机状态图。初态 ${machine.start}，当前状态 ${current}，终态 ${[...machine.accept].join('、') || '无'}。完整转移见转移表。`);
    const defs = svg(root, 'defs');
    for (const [id, fill] of [['edge', line], ['hot', active], ['start', ink]]) {
      const mark = svg(defs, 'marker', { id, viewBox: '0 0 12 12', refX: 11, refY: 6,
        markerWidth: 12, markerHeight: 12, orient: 'auto', markerUnits: 'userSpaceOnUse' });
      svg(mark, 'path', { d: 'M0 0 L12 6 L0 12 L3 6Z', fill });
    }

    const order = [machine.start, ...machine.states.filter(s => s !== machine.start)];
    const points = layouts[order.length];
    const edges = routes(machine, order, points).map(edge => ({
      ...edge, highlight: edge.from === previous && edge.to === current && edge.symbols.includes(symbol)
    }));
    edges.sort((a, b) => Number(a.highlight) - Number(b.highlight));
    for (const { d, highlight } of edges) {
      svg(root, 'path', {
        d, fill: 'none', stroke: highlight ? active : line, 'stroke-width': highlight ? 2.8 : 1.65,
        'marker-end': highlight ? 'url(#hot)' : 'url(#edge)'
      });
    }
    for (const { label: [x, y], symbols, highlight, width } of edges) {
      svg(root, 'rect', { x: x - width / 2, y: y - 13, width, height: 26, fill: '#fff' });
      svg(root, 'text', { x, y: y + 6, 'font-size': 19, 'font-weight': highlight ? 700 : 400,
        fill: highlight ? active : ink }, symbols.join(','));
    }

    const [sx, sy] = points[0];
    svg(root, 'path', { d: `M${sx - 85} ${sy}h49`, stroke: ink, 'stroke-width': 2.5, 'marker-end': 'url(#start)' });
    svg(root, 'circle', { cx: sx - 85, cy: sy, r: 4, fill: ink });
    order.forEach((s, i) => {
      const [x, y] = points[i];
      const isCurrent = current === s;
      const stroke = isCurrent ? active : ink;
      svg(root, 'circle', { cx: x, cy: y, r: 32, fill: isCurrent ? active : '#fff', stroke, 'stroke-width': 2 });
      if (machine.accept.has(s)) {
        svg(root, 'circle', { cx: x, cy: y, r: 26.5, stroke: isCurrent ? '#fff' : ink, fill: 'none', 'stroke-width': 1.8 });
      }
      // Only a single letter plus digits is typeset with a mathematical subscript.
      const indexed = /^([a-zA-Z])(\d+)$/.exec(s);
      const size = s.length > 3 ? 13 : s.length === 3 ? 17 : 23;
      const label = svg(root, 'text', { x, y: y + (indexed ? 5 : size * .29),
        'font-size': size, fill: isCurrent ? '#fff' : ink });
      if (indexed) {
        svg(label, 'tspan', {}, indexed[1]);
        svg(label, 'tspan', { dy: 5, 'font-size': '70%' }, indexed[2]);
      } else {
        label.textContent = s;
      }
    });
    return root;
  };
})();
