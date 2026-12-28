// Figure 7: 계산 순서에 따라 픽셀 색이 어떻게 달라지는지 보여 줍니다.
// 글에 있는 <figure id="fig-compositing">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
(function () {
  // 가까운 순서로 A, B, C. 위치와 σ는 왼쪽 그림의 픽셀 단위, angle은 도(°)입니다.
  var GAUSSIANS = [
    { name: "A", color: [240, 74, 0], x: 128, y: 92, sx: 44, sy: 27, angle: -20, opacity: 0.8 },
    { name: "B", color: [0, 147, 95], x: 192, y: 100, sx: 42, sy: 28, angle: 35, opacity: 0.7 },
    { name: "C", color: [166, 38, 217], x: 158, y: 138, sx: 48, sy: 26, angle: 5, opacity: 0.9 },
  ];
  var BACKGROUND = [255, 255, 255];
  var PIXEL0 = [158, 108]; // 처음 고른 픽셀
  var W = 320,
    H = 220; // 두 그림의 크기

  function rgb(c) {
    return "rgb(" + c.map(Math.round).join(", ") + ")";
  }

  var splats = GAUSSIANS.map(function (g, k) {
    var stops = "";
    for (var i = 0; i <= 28; i++) {
      var r = (i / 28) * 3.5;
      stops += '<stop offset="' + i / 28 + '" stop-color="' + rgb(g.color) + '" stop-opacity="' + Math.exp((-r * r) / 2).toFixed(4) + '"/>';
    }
    return (
      '<g data-splat="' +
      k +
      '"><radialGradient id="gs-splat-' +
      g.name +
      '">' +
      stops +
      "</radialGradient>" +
      '<circle r="3.5" fill="url(#gs-splat-' +
      g.name +
      ')" transform="translate(' +
      g.x +
      " " +
      g.y +
      ") rotate(" +
      g.angle +
      ") scale(" +
      g.sx +
      " " +
      g.sy +
      ')"/></g>'
    );
  }).join("");

  var rows = GAUSSIANS.map(function (g, k) {
    return (
      '<div class="gs-row a' +
      k +
      '" data-row="' +
      k +
      '" role="row">' +
      '<span data-cell="i"></span><b>' +
      g.name +
      "</b>" +
      '<input type="range" min="0" max="1" step="0.01" value="' +
      g.opacity +
      '" aria-label="' +
      g.name +
      '의 opacity">' +
      '<span data-cell="alpha"></span><span data-cell="T"></span><span data-cell="w"></span>' +
      '<button type="button" aria-label="' +
      g.name +
      '를 한 칸 먼저 계산">▲</button></div>'
    );
  }).join("");

  var MARKUP = `
  <div class="gs-presets">
    <button type="button" data-order="reverse">순서 뒤집기</button>
    <button type="button" data-order="rotate">맨 앞을 맨 뒤로</button>
    <button type="button" data-order="reset">처음으로</button>
  </div>
  <div class="gs-panels">
    <div>
      <div class="gs-panel-title">화면</div>
      <svg class="gs-pick" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="겹친 Gaussian 세 개와 고른 픽셀. 끌거나 방향키를 눌러 픽셀을 옮깁니다.">
        <rect width="${W}" height="${H}" rx="4" fill="${rgb(BACKGROUND)}"></rect>
        <g data-layer="splats">${splats}</g>
        <rect class="gs-screen" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="4"></rect>
        <g class="gs-pixel" data-layer="pixel"><circle r="16"></circle><rect x="-7" y="-7" width="14" height="14"></rect></g>
      </svg>
    </div>
    <div>
      <div class="gs-panel-title">고른 픽셀의 색이 정해지는 과정</div>
      <svg data-layer="light" viewBox="0 0 ${W} ${H}" role="img" aria-label="픽셀에서 출발한 빛이 Gaussian을 지날 때마다 줄어드는 그림. 띠의 높이가 각 Gaussian의 가중치입니다."></svg>
    </div>
  </div>
  <div class="gs-compare">
    <div><i data-out="now"></i><span>지금 순서<br><b data-out="order"></b></span></div>
    <div><i data-out="sorted"></i><span>올바른 순서<br><b>A → B → C</b></span></div>
  </div>
  <div class="gs-table" role="table" aria-label="Gaussian별 opacity, α, T, w">
    <div class="gs-row gs-row-head" role="row"><span>i</span><span></span><span>opacity</span><span>α<sub>i</sub></span><span>T<sub>i</sub></span><span>w<sub>i</sub></span><span></span></div>
    ${rows}
    <div class="gs-row gs-row-foot" data-row="background" role="row"><span></span><b>배경</b><span></span><span></span><span data-cell="T"></span><span data-cell="w"></span><span></span></div>
  </div>
  `;

  var fig = document.getElementById("fig-compositing");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  function find(selector) {
    return fig.querySelector(selector);
  }
  var svg = find(".gs-pick"),
    table = find(".gs-table"),
    foot = find('[data-row="background"]');
  var rowEls = GAUSSIANS.map(function (g, k) {
    return find('[data-row="' + k + '"]');
  });
  var splatEls = GAUSSIANS.map(function (g, k) {
    return find('[data-splat="' + k + '"]');
  });
  var inputs = rowEls.map(function (row) {
    return row.querySelector("input");
  });

  var order = [0, 1, 2]; // 계산하는 순서. order[0]을 맨 앞에 있는 것으로 봅니다.
  var pixel = PIXEL0.slice();

  // α = o exp(-d²/2). d는 타원 중심에서 σ 단위로 잰 거리(Mahalanobis distance)입니다.
  function alphaAt(k) {
    var g = GAUSSIANS[k],
      a = (g.angle * Math.PI) / 180,
      dx = pixel[0] - g.x,
      dy = pixel[1] - g.y;
    var u = (dx * Math.cos(a) + dy * Math.sin(a)) / g.sx,
      v = (-dx * Math.sin(a) + dy * Math.cos(a)) / g.sy;
    return +inputs[k].value * Math.exp(-(u * u + v * v) / 2);
  }

  // 주어진 순서로 앞에서부터 합성합니다: w = αT, T ← T(1 - α), 마지막에 남은 T만큼 배경색을 더합니다.
  function composite(sequence) {
    var T = 1,
      color = [0, 0, 0];
    var steps = sequence.map(function (k) {
      var alpha = alphaAt(k),
        step = { k: k, alpha: alpha, T: T, w: alpha * T };
      color = color.map(function (c, j) {
        return c + step.w * GAUSSIANS[k].color[j];
      });
      T *= 1 - alpha;
      return step;
    });
    return {
      steps: steps,
      T: T,
      color: color.map(function (c, j) {
        return c + T * BACKGROUND[j];
      }),
    };
  }

  // 오른쪽 그림: 픽셀에서 출발한 높이 1의 빛이 Gaussian을 지날 때마다 w만큼 줄어듭니다.
  function drawLight(result) {
    var top = 24,
      full = 168,
      left = 46,
      stopsAt = [128, 192, 256],
      right = 314,
      y = top,
      html = "";
    function band(x, h, fill, text, textFill) {
      html += '<rect x="' + left + '" y="' + y.toFixed(2) + '" width="' + (x - left) + '" height="' + h.toFixed(2) + '" fill="' + fill + '"/>';
      if (h > 17)
        html +=
          '<text class="gs-band" x="' + (left + 8) + '" y="' + (y + h / 2 + 5).toFixed(2) + '" style="fill: ' + textFill + '">' + text + "</text>";
    }
    result.steps.forEach(function (s, i) {
      var x = stopsAt[i],
        g = GAUSSIANS[s.k],
        fill = rgb(g.color),
        bottom = top + full;
      if (i)
        html +=
          '<text class="gs-note" x="' +
          (x + 2) +
          '" y="' +
          (y - 5).toFixed(2) +
          '" text-anchor="end">T' +
          "₀₁₂"[i] +
          " " +
          s.T.toFixed(2) +
          "</text>";
      band(x, s.w * full, fill, "w" + "₀₁₂"[i] + " " + s.w.toFixed(2), "#fff");
      html +=
        '<line x1="' +
        x +
        '" x2="' +
        x +
        '" y1="' +
        y.toFixed(2) +
        '" y2="' +
        bottom +
        '" stroke="' +
        fill +
        '" stroke-width="4"/>' +
        '<text class="gs-axis-label a' +
        s.k +
        '" x="' +
        x +
        '" y="' +
        (bottom + 18) +
        '" text-anchor="middle">' +
        g.name +
        "</text>";
      y += s.w * full;
    });
    band(right, result.T * full, rgb(BACKGROUND), "T₃ " + result.T.toFixed(2), "#222");
    html +=
      '<rect class="gs-screen" x="' +
      left +
      '" y="' +
      y.toFixed(2) +
      '" width="' +
      (right - left) +
      '" height="' +
      (result.T * full).toFixed(2) +
      '"/>' +
      '<text class="gs-note" x="' +
      right +
      '" y="' +
      (top + full + 18) +
      '" text-anchor="end">배경</text>' +
      '<rect x="8" y="' +
      top +
      '" width="30" height="' +
      full +
      '" fill="' +
      rgb(result.color) +
      '"/>' +
      '<rect class="gs-screen" x="8" y="' +
      top +
      '" width="30" height="' +
      full +
      '"/>' +
      '<text class="gs-note" x="23" y="' +
      (top + full + 18) +
      '" text-anchor="middle">픽셀</text>';
    find('[data-layer="light"]').innerHTML = html;
  }

  function cell(row, name, value) {
    row.querySelector('[data-cell="' + name + '"]').textContent = value;
  }

  function draw() {
    var now = composite(order),
      sorted = composite([0, 1, 2]);

    // SVG는 나중에 그린 것이 위에 오므로, 맨 앞의 Gaussian을 마지막에 둡니다.
    order
      .slice()
      .reverse()
      .forEach(function (k) {
        splatEls[k].parentNode.appendChild(splatEls[k]);
      });
    splatEls.forEach(function (el, k) {
      el.setAttribute("opacity", inputs[k].value);
    });
    find('[data-layer="pixel"]').setAttribute("transform", "translate(" + pixel.join(" ") + ")");
    find(".gs-pixel rect").setAttribute("fill", rgb(now.color));

    drawLight(now);
    now.steps.forEach(function (s, i) {
      var row = rowEls[s.k];
      cell(row, "i", i);
      cell(row, "alpha", s.alpha.toFixed(2));
      cell(row, "T", s.T.toFixed(2));
      cell(row, "w", s.w.toFixed(2));
      row.querySelector("button").disabled = i === 0;
    });
    cell(foot, "T", now.T.toFixed(2));
    cell(foot, "w", now.T.toFixed(2));
    find('[data-out="now"]').style.background = rgb(now.color);
    find('[data-out="sorted"]').style.background = rgb(sorted.color);
    find('[data-out="order"]').textContent = order
      .map(function (k) {
        return GAUSSIANS[k].name;
      })
      .join(" → ");
  }

  function reorder(next) {
    order = next;
    order.forEach(function (k) {
      table.insertBefore(rowEls[k], foot);
    });
    draw();
  }
  rowEls.forEach(function (row, k) {
    row.querySelector("button").addEventListener("click", function (e) {
      var i = order.indexOf(k),
        next = order.slice();
      next.splice(i, 1);
      next.splice(i - 1, 0, k);
      reorder(next);
      e.currentTarget.focus(); // 줄을 옮기면 포커스가 풀리므로 되돌립니다.
    });
  });
  fig.querySelectorAll("[data-order]").forEach(function (b) {
    b.addEventListener("click", function () {
      var kind = b.getAttribute("data-order");
      if (kind === "reverse") return reorder(order.slice().reverse());
      if (kind === "rotate") return reorder(order.slice(1).concat(order[0]));
      inputs.forEach(function (el) {
        el.value = el.defaultValue;
      });
      pixel = PIXEL0.slice();
      reorder([0, 1, 2]);
    });
  });
  inputs.forEach(function (el) {
    el.addEventListener("input", draw);
  });

  function moveTo(x, y) {
    pixel = [Math.max(8, Math.min(W - 8, x)), Math.max(8, Math.min(H - 8, y))];
    draw();
  }
  function follow(e) {
    var box = svg.getBoundingClientRect(),
      k = W / box.width;
    moveTo((e.clientX - box.left) * k, (e.clientY - box.top) * k);
  }
  var dragging = false;
  svg.addEventListener("pointerdown", function (e) {
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    follow(e);
  });
  svg.addEventListener("pointermove", function (e) {
    if (dragging) follow(e);
  });
  ["pointerup", "pointercancel"].forEach(function (name) {
    svg.addEventListener(name, function () {
      dragging = false;
    });
  });
  svg.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
    if (!step) return;
    e.preventDefault();
    moveTo(pixel[0] + step[0], pixel[1] + step[1]);
  });

  draw();
})();
