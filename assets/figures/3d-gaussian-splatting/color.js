// Figure 3: 보는 방향에 따라 변하는 색을 spherical harmonics(SH)로 표현합니다.
// 글에 있는 <figure id="fig-color">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
//
// 반사광의 세기는 반짝이는 방향에서 벗어난 각도 γ만의 함수 g(cos γ)로 둡니다.
// 이런 함수를 L차 SH로 근사하면(구 전체에서 최소제곱) Legendre 다항식 L차까지의 합과 정확히 같습니다.
(function () {
  var MARKUP = `
  <div class="gs-presets">
    <button type="button" data-degree="0">0차 (RGB 하나)</button>
    <button type="button" data-degree="1">1차</button>
    <button type="button" data-degree="2">2차</button>
    <button type="button" data-degree="3">3차</button>
    <button type="button" data-reset>처음으로</button>
  </div>
  <div class="gs-panels">
    <div>
      <div class="gs-panel-title">위에서 본 모습</div>
      <svg class="gs-pick" viewBox="0 0 320 308" role="img" aria-label="Gaussian 둘레를 도는 카메라. 바깥 고리는 각 방향에서 보이는 실제 색, 안쪽 고리는 SH로 표현한 색입니다.">
        <defs><radialGradient id="gs-color-gradient"></radialGradient></defs>
        <g data-layer="rings"></g>
        <circle data-layer="splat" cx="160" cy="152" r="70" fill="url(#gs-color-gradient)"></circle>
        <g data-layer="camera"></g>
      </svg>
      <div class="gs-panel-note">바깥 고리: 실제 색 / 안쪽 고리: SH로 표현한 색</div>
    </div>
    <div>
      <div class="gs-panel-title">방향에 따른 반사광의 세기</div>
      <svg data-layer="graph" viewBox="0 0 320 190" role="img" aria-label="카메라 방향에 따른 반사광의 세기. 실제 값과 SH로 근사한 값을 겹쳐 그렸습니다."></svg>
      <div class="gs-legend"><span class="gs-real">실제</span><span class="gs-approx">SH 근사</span></div>
      <dl class="gs-readout">
        <dt>SH 계수</dt><dd data-out="color"></dd>
        <dt>Gaussian 전체</dt><dd data-out="total"></dd>
      </dl>
    </div>
  </div>
  <div class="gs-compare">
    <div><i data-out="real"></i><span>이 방향에서<br><b>실제 색</b></span></div>
    <div><i data-out="approx"></i><span>이 방향에서<br><b>SH로 표현한 색</b></span></div>
  </div>
  <div class="gs-controls gs-controls-wide">
    <fieldset>
      <label><span>카메라 방향</span> <input type="range" min="-180" max="180" step="1" value="0"> <output></output></label>
      <label><span>반짝임의 폭</span> <input type="range" min="20" max="160" step="1" value="60"> <output></output></label>
    </fieldset>
  </div>
  `;

  var BASE = [176, 48, 40],
    SHINE = [255, 246, 228]; // 물체의 색과 가장 반짝일 때의 색
  var DEGREE0 = 3; // 공식 구현의 기본 차수
  var CX = 160,
    CY = 152; // 왼쪽 그림의 중심
  var LEFT = 28,
    RIGHT = 312,
    ZERO = 138,
    UNIT = 116; // 그래프의 좌우 끝, 0의 높이, 세기 1에 해당하는 픽셀 수

  var fig = document.getElementById("fig-color");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  function layer(name) {
    return fig.querySelector('[data-layer="' + name + '"]');
  }
  function out(name) {
    return fig.querySelector('[data-out="' + name + '"]');
  }
  var svg = fig.querySelector(".gs-pick");
  var inputs = Array.from(fig.querySelectorAll("input"));
  var buttons = Array.from(fig.querySelectorAll("[data-degree]"));
  var degree = DEGREE0;

  function rad(d) {
    return (d * Math.PI) / 180;
  }
  function legendre(l, t) {
    return [1, t, (3 * t * t - 1) / 2, (5 * t * t * t - 3 * t) / 2][l];
  }

  // 실제 반사광: 정면에서 1이고, 폭의 절반만큼 벗어나면 0.5가 됩니다.
  function shine(t, width) {
    return Math.exp((Math.LN2 / (1 - Math.cos(rad(width / 2)))) * (t - 1));
  }

  // 계수 a_l = (2l + 1) / 2 × ∫ g(t) P_l(t) dt (t는 -1에서 1까지, Simpson 공식)
  function fit(width) {
    var n = 1000,
      h = 2 / n;
    return [0, 1, 2, 3].map(function (l) {
      var sum = 0;
      for (var i = 0; i <= n; i++) {
        var t = -1 + i * h;
        sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * shine(t, width) * legendre(l, t);
      }
      return (((2 * l + 1) / 2) * sum * h) / 3;
    });
  }

  function color(strength) {
    return (
      "rgb(" +
      BASE.map(function (b, j) {
        return Math.round(Math.max(0, Math.min(255, b + strength * (SHINE[j] - b))));
      }).join(", ") +
      ")"
    );
  }

  // 방향 deg, 반지름 r인 점입니다. 0°는 아래쪽이고, 양수는 오른쪽입니다.
  function around(deg, r) {
    return (CX + r * Math.sin(rad(deg))).toFixed(2) + " " + (CY + r * Math.cos(rad(deg))).toFixed(2);
  }

  function ring(r, strengthAt) {
    var html = "";
    for (var d = -180; d < 180; d += 3) {
      // 조각 사이에 틈이 보이지 않도록 조금씩 겹쳐 그립니다.
      html +=
        '<path d="M' +
        around(d, r) +
        "A" +
        r +
        " " +
        r +
        " 0 0 0 " +
        around(d + 3.6, r) +
        '" fill="none" stroke-width="13" stroke="' +
        color(strengthAt(d + 1.5)) +
        '"/>';
    }
    return (
      html +
      [r - 6.5, r + 6.5]
        .map(function (edge) {
          return '<circle class="gs-screen" cx="' + CX + '" cy="' + CY + '" r="' + edge + '"/>';
        })
        .join("")
    );
  }

  function draw() {
    var angle = +inputs[0].value,
      width = +inputs[1].value,
      a = fit(width);
    function real(deg) {
      return shine(Math.cos(rad(deg)), width);
    }
    function approx(deg) {
      var t = Math.cos(rad(deg)),
        sum = 0;
      for (var l = 0; l <= degree; l++) sum += a[l] * legendre(l, t);
      return sum;
    }
    function curve(f, cls) {
      var pts = [];
      for (var d = -180; d <= 180; d += 2) pts.push(gx(d) + " " + gy(f(d)));
      return '<path class="' + cls + '" d="M' + pts.join("L") + '"/>';
    }
    function gx(deg) {
      return (LEFT + ((deg + 180) / 360) * (RIGHT - LEFT)).toFixed(2);
    }
    function gy(v) {
      return (ZERO - v * UNIT).toFixed(2);
    }

    layer("rings").innerHTML = ring(100, real) + ring(81, approx);
    var stops = "",
      now = color(approx(angle));
    for (var i = 0; i <= 28; i++) {
      var r = (i / 28) * 3.5;
      stops += '<stop offset="' + i / 28 + '" stop-color="' + now + '" stop-opacity="' + Math.exp((-r * r) / 2).toFixed(4) + '"/>';
    }
    fig.querySelector("#gs-color-gradient").innerHTML = stops;

    var at = around(angle, 122).split(" "),
      start = around(angle, 113).split(" ");
    var below = Math.cos(rad(angle)) >= 0; // 카메라 이름은 고리와 겹치지 않는 쪽에 둡니다.
    layer("camera").innerHTML =
      '<line class="gs-center-ray" x1="' +
      CX +
      '" y1="' +
      CY +
      '" x2="' +
      start[0] +
      '" y2="' +
      start[1] +
      '"/>' +
      '<g class="gs-camera" transform="translate(' +
      at.join(" ") +
      ") rotate(" +
      -angle +
      ')"><circle r="20"/>' +
      '<path d="M-9 -1h18v12h-18zM-5 -1L-7 -9H7L5 -1z"/></g>' +
      '<text class="gs-note" x="' +
      at[0] +
      '" y="' +
      (+at[1] + (below ? 27 : -16)) +
      '" text-anchor="middle">카메라</text>';

    layer("graph").innerHTML =
      [0, 1]
        .map(function (v) {
          return (
            '<line class="gs-guide" x1="' +
            LEFT +
            '" x2="' +
            RIGHT +
            '" y1="' +
            gy(v) +
            '" y2="' +
            gy(v) +
            '"/>' +
            '<text class="gs-note" x="' +
            (LEFT - 8) +
            '" y="' +
            (+gy(v) + 4) +
            '" text-anchor="end">' +
            v +
            "</text>"
          );
        })
        .join("") +
      [
        [-180, "start", "−180°"],
        [0, "middle", "0° (반짝이는 방향)"],
        [180, "end", "180°"],
      ]
        .map(function (tick) {
          return '<text class="gs-note" x="' + gx(tick[0]) + '" y="182" text-anchor="' + tick[1] + '">' + tick[2] + "</text>";
        })
        .join("") +
      '<line class="gs-center-ray" x1="' +
      gx(angle) +
      '" x2="' +
      gx(angle) +
      '" y1="12" y2="164"/>' +
      curve(real, "gs-real") +
      curve(approx, "gs-approx") +
      '<circle class="gs-real-dot" r="5" cx="' +
      gx(angle) +
      '" cy="' +
      gy(real(angle)) +
      '"/>' +
      '<circle class="gs-approx-dot" r="5" cx="' +
      gx(angle) +
      '" cy="' +
      gy(approx(angle)) +
      '"/>';

    var n = (degree + 1) * (degree + 1);
    out("color").textContent = n + "개 × RGB = " + 3 * n + "개";
    out("total").textContent = 3 * n + " + 11 = " + (11 + 3 * n) + "개";
    out("real").style.background = color(real(angle));
    out("approx").style.background = now;
    buttons.forEach(function (b) {
      b.setAttribute("aria-pressed", +b.getAttribute("data-degree") === degree);
    });
    inputs.forEach(function (el) {
      el.parentNode.querySelector("output").textContent = el.value + "°";
    });
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      degree = +b.getAttribute("data-degree");
      draw();
    });
  });
  fig.querySelector("[data-reset]").addEventListener("click", function () {
    inputs.forEach(function (el) {
      el.value = el.defaultValue;
    });
    degree = DEGREE0;
    draw();
  });
  inputs.forEach(function (el) {
    el.addEventListener("input", draw);
  });

  // 카메라를 누른 곳의 방향으로 옮깁니다.
  function follow(e) {
    var box = svg.getBoundingClientRect(),
      k = 320 / box.width;
    var dx = (e.clientX - box.left) * k - CX,
      dy = (e.clientY - box.top) * k - CY;
    if (Math.hypot(dx, dy) < 5) return; // 중심에서는 방향이 정해지지 않습니다.
    inputs[0].value = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
    draw();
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

  draw();
})();
