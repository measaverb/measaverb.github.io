// Figure 8: Gaussian을 tile에 배정하고, (tile 번호, 깊이) 키로 한 번에 정렬하는 과정을 보여 줍니다.
// 글에 있는 <figure id="fig-tiles">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
(function () {
  var TILE = 16,
    COLS = 4,
    ROWS = 3,
    PX = 5; // tile 한 변의 픽셀 수, 가로와 세로 tile 수, 픽셀 하나를 그리는 크기
  // 위치와 σ는 화면의 픽셀 단위, angle은 도(°)입니다.
  var GAUSSIANS = [
    { name: "A", color: "#f04a00", x: 17, y: 13, sx: 4.2, sy: 2, angle: -25, depth: 2 },
    { name: "B", color: "#00935f", x: 40, y: 28, sx: 2.2, sy: 1.7, angle: 30, depth: 3.2 },
    { name: "C", color: "#a626d9", x: 28, y: 28, sx: 3.6, sy: 1.8, angle: 15, depth: 2.6 },
    { name: "D", color: "#1f6fd6", x: 50, y: 14, sx: 2.4, sy: 1.5, angle: -40, depth: 1.4 },
  ];
  var W = COLS * TILE * PX,
    H = ROWS * TILE * PX;
  var TILE0 = 6; // 처음 고른 tile

  var tiles = "",
    grid = "";
  for (var t = 0; t < COLS * ROWS; t++) {
    var tx = (t % COLS) * TILE * PX,
      ty = Math.floor(t / COLS) * TILE * PX;
    tiles += '<rect class="gs-tile" x="' + tx + '" y="' + ty + '" width="' + TILE * PX + '" height="' + TILE * PX + '"/>';
    grid += '<text class="gs-note" x="' + (tx + 5) + '" y="' + (ty + 14) + '">' + t + "</text>";
  }
  var pixels = "";
  for (var p = 1; p < TILE; p++) pixels += "M" + p * PX + " 0V" + TILE * PX + "M0 " + p * PX + "H" + TILE * PX;

  var splats = GAUSSIANS.map(function (g, k) {
    var stops = "";
    for (var i = 0; i <= 24; i++) {
      var r = (i / 24) * 3;
      stops += '<stop offset="' + i / 24 + '" stop-color="' + g.color + '" stop-opacity="' + (0.85 * Math.exp((-r * r) / 2)).toFixed(4) + '"/>';
    }
    return (
      '<g class="a' +
      k +
      '" data-splat="' +
      k +
      '"><radialGradient id="gs-tile-splat-' +
      k +
      '">' +
      stops +
      "</radialGradient>" +
      '<ellipse class="gs-tile-splat" fill="url(#gs-tile-splat-' +
      k +
      ')"/><rect class="gs-tile-box"/></g>'
    );
  }).join("");
  var handles = GAUSSIANS.map(function (g, k) {
    return (
      '<g class="gs-handle a' +
      k +
      '" data-handle="' +
      k +
      '" tabindex="0" role="button" aria-label="Gaussian ' +
      g.name +
      '. 끌거나 방향키를 눌러 옮깁니다.">' +
      '<circle class="gs-handle-area" r="18"/><circle r="9"/><text y="4.5" text-anchor="middle">' +
      g.name +
      "</text></g>"
    );
  }).join("");

  var MARKUP = `
  <div class="gs-presets">
    <button type="button" data-sorted="false">정렬 전</button>
    <button type="button" data-sorted="true">정렬 후</button>
    <button type="button" data-reset>처음으로</button>
  </div>
  <div class="gs-panels">
    <div>
      <div class="gs-panel-title">화면 (${COLS * TILE}×${ROWS * TILE} 픽셀, tile ${COLS * ROWS}개)</div>
      <svg class="gs-pick" viewBox="0 0 ${W} ${H}" tabindex="0" role="group" aria-label="tile로 나눈 화면. tile은 누르거나 방향키로 고르고 Gaussian은 이름표를 끌어서 옮깁니다.">
        <defs><clipPath id="gs-tiles-clip"><rect width="${W}" height="${H}" rx="4"/></clipPath></defs>
        <g clip-path="url(#gs-tiles-clip)">
          <g>${tiles}</g>
          <path class="gs-tile-pixels" data-layer="pixels" d="${pixels}"/>
          <g data-layer="splats">${splats}</g>
          <g>${grid}</g>
          <rect class="gs-tile-chosen" data-layer="chosen" width="${TILE * PX}" height="${TILE * PX}"/>
        </g>
        <rect class="gs-screen" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="4"/>
        ${handles}
      </svg>
    </div>
    <div>
      <div class="gs-row gs-row-tiles gs-row-head"><span></span><span>중심 깊이</span><span></span><span>겹치는 tile</span></div>
      ${GAUSSIANS.map(function (g, k) {
        return (
          '<div class="gs-row gs-row-tiles a' +
          k +
          '"><b>' +
          g.name +
          "</b>" +
          '<input type="range" data-depth="' +
          k +
          '" min="1" max="4" step="0.1" value="' +
          g.depth +
          '" aria-label="' +
          g.name +
          '의 중심 깊이">' +
          '<span data-out="depth' +
          k +
          '"></span><span data-out="count' +
          k +
          '"></span></div>'
        );
      }).join("")}
      <div class="gs-row gs-row-tiles gs-row-foot"><b>크기</b>
        <input type="range" data-size min="0.5" max="1.6" step="0.05" value="1" aria-label="모든 Gaussian의 크기">
        <span data-out="size"></span><span data-out="total"></span></div>
    </div>
  </div>
  <div class="gs-panel-title gs-keys-title">정렬할 배열 <span>위 칸은 키 (tile 번호와 깊이), 아래 칸은 Gaussian, 칸 번호는 0부터</span></div>
  <div class="gs-keys" role="list"></div>
  <dl class="gs-readout">
    <dt data-out="where-name"></dt><dd data-out="where"></dd>
    <dt data-out="list-name"></dt><dd data-out="list"></dd>
    <dt>픽셀당 Gaussian</dt><dd data-out="cost"></dd>
  </dl>
  `;

  var fig = document.getElementById("fig-tiles");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  function layer(name) {
    return fig.querySelector('[data-layer="' + name + '"]');
  }
  function out(name) {
    return fig.querySelector('[data-out="' + name + '"]');
  }
  var svg = fig.querySelector("svg"),
    keys = fig.querySelector(".gs-keys"),
    sizeIn = fig.querySelector("[data-size]");
  var depthIn = Array.from(fig.querySelectorAll("[data-depth]"));
  var buttons = Array.from(fig.querySelectorAll("[data-sorted]"));
  var splatEls = GAUSSIANS.map(function (g, k) {
    return fig.querySelector('[data-splat="' + k + '"]');
  });
  var handleEls = GAUSSIANS.map(function (g, k) {
    return fig.querySelector('[data-handle="' + k + '"]');
  });
  var tileEls = Array.from(fig.querySelectorAll(".gs-tile"));

  var chips = {}; // "Gaussian-tile"마다 만든 칸. 다시 써야 정렬할 때 움직이는 모습을 보여 줄 수 있습니다.
  var chosen = TILE0,
    sorted = true,
    at;
  function home() {
    at = GAUSSIANS.map(function (g) {
      return [g.x, g.y];
    });
  }
  home();

  // 공식 구현과 같은 방식입니다. 긴 축의 3σ를 올림한 값을 반지름으로 하는 정사각형과 겹치는 tile을 모두 고릅니다.
  function cover(k) {
    var g = GAUSSIANS[k],
      r = Math.ceil(3 * Math.max(g.sx, g.sy) * +sizeIn.value);
    function range(c, n) {
      return [Math.max(0, Math.floor((c - r) / TILE)), Math.min(n, Math.floor((c + r + TILE - 1) / TILE))];
    }
    return { r: r, x: range(at[k][0], COLS), y: range(at[k][1], ROWS) };
  }

  function draw(animate) {
    var depth = depthIn.map(function (el) {
        return +el.value;
      }),
      size = +sizeIn.value;
    var entries = [];
    GAUSSIANS.forEach(function (g, k) {
      var c = cover(k),
        before = entries.length,
        x = at[k][0] * PX,
        y = at[k][1] * PX;
      for (var j = c.y[0]; j < c.y[1]; j++) {
        for (var i = c.x[0]; i < c.x[1]; i++) entries.push({ k: k, tile: j * COLS + i, depth: depth[k] });
      }
      var e = splatEls[k].querySelector("ellipse"),
        box = splatEls[k].querySelector("rect");
      e.setAttribute("transform", "translate(" + x + " " + y + ") rotate(" + g.angle + ")");
      e.setAttribute("rx", 3 * g.sx * size * PX);
      e.setAttribute("ry", 3 * g.sy * size * PX);
      box.setAttribute("x", x - c.r * PX);
      box.setAttribute("y", y - c.r * PX);
      box.setAttribute("width", 2 * c.r * PX);
      box.setAttribute("height", 2 * c.r * PX);
      handleEls[k].setAttribute("transform", "translate(" + x + " " + y + ")");
      out("depth" + k).textContent = depth[k].toFixed(1);
      out("count" + k).textContent = entries.length - before + "개";
    });
    // 먼 것부터 그려서 가까운 Gaussian이 위에 오게 합니다.
    [0, 1, 2, 3]
      .sort(function (a, b) {
        return depth[b] - depth[a];
      })
      .forEach(function (k) {
        layer("splats").appendChild(splatEls[k]);
      });

    if (sorted)
      entries.sort(function (a, b) {
        return a.tile - b.tile || a.depth - b.depth || a.k - b.k;
      });
    drawKeys(entries, animate);

    var move = "translate(" + (chosen % COLS) * TILE * PX + " " + Math.floor(chosen / COLS) * TILE * PX + ")";
    layer("pixels").setAttribute("transform", move);
    layer("chosen").setAttribute("transform", move);
    tileEls.forEach(function (el, i) {
      el.classList.toggle("is-chosen", i === chosen);
    });

    var places = [],
      mine = [];
    entries.forEach(function (e, i) {
      if (e.tile === chosen) {
        places.push(i);
        mine.push(e);
      }
    });
    mine.sort(function (a, b) {
      return a.depth - b.depth || a.k - b.k;
    });
    out("size").textContent = size.toFixed(2);
    out("total").textContent = "모두 " + entries.length + "개";
    out("where-name").textContent = "tile " + chosen + "의 위치";
    out("where").textContent = !places.length
      ? "없음"
      : (sorted && places.length > 1 ? places[0] + "~" + places[places.length - 1] : places.join(", ")) +
        "번 칸" +
        (places.length < 2 ? "" : sorted ? " (한 구간)" : " (하나씩 찾아야 함)");
    out("list-name").textContent = "tile " + chosen + "에서 그리는 순서";
    out("list").textContent = !mine.length
      ? "없음 (배경색)"
      : !sorted
        ? "정렬해야 알 수 있음"
        : mine
            .map(function (e) {
              return GAUSSIANS[e.k].name;
            })
            .join(" → ");
    out("cost").textContent = "tile 없이 " + GAUSSIANS.length + "개, tile로 나누면 평균 " + (entries.length / (COLS * ROWS)).toFixed(1) + "개";
    buttons.forEach(function (b) {
      b.setAttribute("aria-pressed", (b.getAttribute("data-sorted") === "true") === sorted);
    });
  }

  function drawKeys(entries, animate) {
    var from = {};
    if (animate)
      Array.from(keys.children).forEach(function (el) {
        from[el.dataset.id] = el.getBoundingClientRect();
      });
    var next = entries.map(function (e) {
      var id = e.k + "-" + e.tile,
        el = chips[id];
      if (!el) {
        el = chips[id] = document.createElement("button");
        el.type = "button";
        el.className = "gs-key a" + e.k;
        el.dataset.id = id;
        el.innerHTML = "<span><i>" + e.tile + "</i><i></i></span><b>" + GAUSSIANS[e.k].name + "</b>";
        el.addEventListener("click", function () {
          chosen = e.tile;
          draw();
        });
      }
      el.querySelectorAll("i")[1].textContent = e.depth.toFixed(1);
      el.classList.toggle("is-chosen", e.tile === chosen);
      el.setAttribute("aria-label", "tile " + e.tile + ", 깊이 " + e.depth.toFixed(1) + ", Gaussian " + GAUSSIANS[e.k].name);
      return el;
    });
    // 순서가 그대로면 건드리지 않습니다. 다시 붙이면 포커스가 풀립니다.
    if (
      next.length !== keys.children.length ||
      next.some(function (el, i) {
        return keys.children[i] !== el;
      })
    )
      keys.replaceChildren.apply(keys, next);
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    next.forEach(function (el) {
      var a = from[el.dataset.id],
        b = el.getBoundingClientRect();
      if (a)
        el.animate([{ transform: "translate(" + (a.left - b.left) + "px, " + (a.top - b.top) + "px)" }, { transform: "none" }], {
          duration: 700,
          easing: "ease-in-out",
        });
    });
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      sorted = b.getAttribute("data-sorted") === "true";
      draw(true);
    });
  });
  fig.querySelector("[data-reset]").addEventListener("click", function () {
    depthIn.concat(sizeIn).forEach(function (el) {
      el.value = el.defaultValue;
    });
    home();
    chosen = TILE0;
    sorted = true;
    draw();
  });
  depthIn.concat(sizeIn).forEach(function (el) {
    el.addEventListener("input", function () {
      draw();
    });
  });

  function moveTo(k, x, y) {
    at[k] = [Math.max(2, Math.min(COLS * TILE - 2, Math.round(x))), Math.max(2, Math.min(ROWS * TILE - 2, Math.round(y)))];
    draw();
  }
  function pixelAt(e) {
    var box = svg.getBoundingClientRect(),
      k = (COLS * TILE) / box.width;
    return [(e.clientX - box.left) * k, (e.clientY - box.top) * k];
  }
  var held = null; // 끌고 있는 Gaussian과, 누른 곳에서 중심까지의 거리
  svg.addEventListener("pointerdown", function (e) {
    var handle = e.target.closest("[data-handle]"),
      q = pixelAt(e);
    if (handle) {
      var k = +handle.getAttribute("data-handle");
      held = { k: k, dx: at[k][0] - q[0], dy: at[k][1] - q[1] };
      svg.setPointerCapture(e.pointerId);
      return;
    }
    chosen = Math.max(0, Math.min(ROWS - 1, Math.floor(q[1] / TILE))) * COLS + Math.max(0, Math.min(COLS - 1, Math.floor(q[0] / TILE)));
    draw();
  });
  svg.addEventListener("pointermove", function (e) {
    if (!held) return;
    var q = pixelAt(e);
    moveTo(held.k, q[0] + held.dx, q[1] + held.dy);
  });
  ["pointerup", "pointercancel"].forEach(function (name) {
    svg.addEventListener(name, function () {
      held = null;
    });
  });
  svg.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    var handle = e.target.closest("[data-handle]");
    if (handle) {
      var k = +handle.getAttribute("data-handle");
      return moveTo(k, at[k][0] + step[0], at[k][1] + step[1]);
    }
    var col = Math.max(0, Math.min(COLS - 1, (chosen % COLS) + step[0])),
      row = Math.max(0, Math.min(ROWS - 1, Math.floor(chosen / COLS) + step[1]));
    chosen = row * COLS + col;
    draw();
  });

  draw();
})();
