// Figure 5: covariance의 숫자를 직접 바꿀 때와 S, R로 만들 때를 비교합니다.
// 글에 있는 <figure id="fig-covariance">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
//
// 2차원이라 Σ는 숫자 세 개(Σ₁₁, Σ₂₂, Σ₁₂)로 정해지고, 회전은 각도 θ 하나로 나타냅니다.
(function () {
  function panel(name, title, label, formula, sliders) {
    return `
    <div data-panel="${name}">
      <div class="gs-panel-title">${title}</div>
      <svg viewBox="0 0 320 250" role="img" aria-label="${label}">
        <defs><radialGradient class="gs-splat" id="gs-covariance-${name}"></radialGradient></defs>
        <rect class="gs-screen" x="1" y="1" width="318" height="248" rx="4"></rect>
        <line class="gs-guide" x1="8" y1="125" x2="312" y2="125"></line>
        <line class="gs-guide" x1="160" y1="8" x2="160" y2="242"></line>
        <g data-layer="shape" fill="url(#gs-covariance-${name})"></g>
      </svg>
      <div class="gs-matrix"><span>${formula}</span><div data-out="matrix"></div></div>
      <dl class="gs-readout">
        <dt>행렬식</dt><dd data-out="det"></dd>
        <dt>가장 작은 분산</dt><dd data-out="least"></dd>
        <dt>결과</dt><dd data-out="verdict"></dd>
      </dl>
      <div class="gs-controls"><fieldset>${sliders}</fieldset></div>
    </div>`;
  }
  function slider(cls, name, min, max, step, value) {
    return `<label${cls && ` class="${cls}"`}><span>${name}</span> <input type="range" min="${min}" max="${max}" step="${step}" value="${value}"> <output></output></label>`;
  }
  var MARKUP =
    `
  <div class="gs-presets">
    <button type="button" data-shift>Σ₁₂를 0.2로</button>
    <button type="button" data-random>모두 무작위로</button>
    <button type="button" data-reset>처음으로</button>
  </div>
  <div class="gs-panels">` +
    panel(
      "direct",
      "Σ를 직접 바꾸기",
      "Σ의 숫자를 직접 바꾼 결과. 올바른 covariance이면 타원을, 아니면 분산이 음수인 방향을 그립니다.",
      "Σ =",
      slider("", "Σ₁₁", 0.01, 1, 0.01, 1) + slider("", "Σ₂₂", 0.01, 1, 0.01, 0.01) + slider("", "Σ₁₂", -1, 1, 0.01, 0)
    ) +
    panel(
      "factored",
      "S와 R로 만들기",
      "S와 R로 만든 covariance의 타원. 슬라이더를 어떻게 움직여도 타원이 유지됩니다.",
      "R S Sᵀ Rᵀ =",
      slider("a0", "s₁", 0.05, 1, 0.01, 1) + slider("a1", "s₂", 0.05, 1, 0.01, 0.1) + slider("", "θ", -90, 90, 1, 0)
    ) +
    `
  </div>
  <div class="gs-tally" aria-live="polite"></div>
  `;

  var UNIT = 39,
    CX = 160,
    CY = 125; // σ = 1에 해당하는 픽셀 수(3σ가 그림 안에 들어오는 크기), 그림의 중심
  var REACH = 92; // 분산이 음수인 방향을 나타내는 부채꼴의 반지름

  var fig = document.getElementById("fig-covariance");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  var tally = fig.querySelector(".gs-tally");
  var views = ["direct", "factored"].map(function (name) {
    var root = fig.querySelector('[data-panel="' + name + '"]');
    return { root: root, inputs: Array.from(root.querySelectorAll("input")), broken: 0 };
  });
  var tries = 0;

  // 중심에서 3σ까지의 불투명도 exp(-r²/2)를 gradient로 옮깁니다.
  fig.querySelectorAll("radialGradient").forEach(function (gradient) {
    var stops = "";
    for (var i = 0; i <= 24; i++) {
      var r = (i / 24) * 3;
      stops += '<stop offset="' + i / 24 + '" stop-opacity="' + (0.9 * Math.exp((-r * r) / 2)).toFixed(4) + '"/>';
    }
    gradient.innerHTML = stops;
  });

  function values(view) {
    return view.inputs.map(function (el) {
      return +el.value;
    });
  }
  function direct(v) {
    return [v[0], v[2], v[1]];
  } // [Σ₁₁, Σ₁₂, Σ₂₂]
  function factored(v) {
    var c = Math.cos((v[2] * Math.PI) / 180),
      s = Math.sin((v[2] * Math.PI) / 180),
      p = v[0] * v[0],
      q = v[1] * v[1];
    return [c * c * p + s * s * q, c * s * (p - q), s * s * p + c * c * q];
  }
  // 대칭 행렬의 작은 고유값이 가장 작은 분산입니다. 이 값이 0 이상이면 positive semi-definite입니다.
  function least(m) {
    return (m[0] + m[2]) / 2 - Math.hypot((m[0] - m[2]) / 2, m[1]);
  }
  function valid(m) {
    return least(m) > -1e-9;
  }
  function number(x, digits) {
    return (Math.abs(x) < 0.5 * Math.pow(10, -digits) ? 0 : x).toFixed(digits).replace("-", "−");
  }

  // 화면에서는 y가 아래로 커지므로 부호를 뒤집습니다.
  function at(angle, r) {
    return { x: CX + r * Math.cos(angle), y: CY - r * Math.sin(angle) };
  }

  // Σ = L Lᵀ로 나눠 반지름 3인 원에 L을 적용하면 3σ 타원입니다.
  function ellipse(m) {
    var l11 = Math.sqrt(m[0]),
      l21 = m[1] / l11,
      l22 = Math.max(Math.sqrt(Math.max(m[2] - l21 * l21, 0)), 0.004);
    var transform = "matrix(" + [l11 * UNIT, -l21 * UNIT, 0, -l22 * UNIT, CX, CY].join(" ") + ")";
    return '<circle r="3" transform="' + transform + '"/><circle class="gs-sigma" r="3" transform="' + transform + '"/>';
  }

  // vᵀΣv < 0인 방향은 작은 고유값의 고유벡터를 가운데에 둔 부채꼴입니다. 반대쪽까지 두 개를 그립니다.
  function wedge(m) {
    var low = least(m),
      high = m[0] + m[2] - low;
    var middle = Math.atan2(2 * m[1], m[0] - m[2]) / 2 + Math.PI / 2; // 작은 고유값의 방향
    var half = Math.atan(Math.sqrt(-low / high)); // 이 각도에서 분산이 0이 됩니다.
    if (Math.sin(middle) < 0) middle += Math.PI;
    var paths = [middle, middle + Math.PI]
      .map(function (angle) {
        var p = at(angle - half, REACH),
          q = at(angle + half, REACH);
        return (
          '<path d="M' +
          CX +
          " " +
          CY +
          "L" +
          p.x.toFixed(1) +
          " " +
          p.y.toFixed(1) +
          "A" +
          REACH +
          " " +
          REACH +
          " 0 0 0 " +
          q.x.toFixed(1) +
          " " +
          q.y.toFixed(1) +
          'Z"/>'
        );
      })
      .join("");
    var tip = at(middle, REACH + 9),
      side = tip.x < CX - 12 ? "end" : tip.x > CX + 12 ? "start" : "middle";
    // 부채꼴이 옆으로 누우면 글자가 그림 밖으로 나가지 않게 안쪽으로 당깁니다.
    tip.x = side === "end" ? Math.max(62, tip.x) : side === "start" ? Math.min(258, tip.x) : tip.x;
    return (
      '<g class="gs-broken">' +
      paths +
      '<text x="' +
      tip.x.toFixed(1) +
      '" y="' +
      (tip.y + 3).toFixed(1) +
      '" text-anchor="' +
      side +
      '">분산 &lt; 0</text></g>'
    );
  }

  // S와 R로 만들 때는 타원의 두 축이 곧 s₁과 s₂의 방향입니다.
  function axes(v) {
    return [0, 1]
      .map(function (k) {
        var angle = (v[2] * Math.PI) / 180 + (k * Math.PI) / 2,
          p = at(angle, 3 * v[k] * UNIT),
          name = at(angle, 3 * v[k] * UNIT + 16);
        name.y = Math.max(12, Math.min(238, name.y + 5));
        return (
          '<g class="a' +
          k +
          '"><line class="gs-axis" x1="' +
          CX +
          '" y1="' +
          CY +
          '" x2="' +
          p.x.toFixed(1) +
          '" y2="' +
          p.y.toFixed(1) +
          '"/>' +
          '<text class="gs-axis-label" x="' +
          name.x.toFixed(1) +
          '" y="' +
          name.y.toFixed(1) +
          '" text-anchor="middle">3s' +
          "₁₂"[k] +
          "</text></g>"
        );
      })
      .join("");
  }

  function draw() {
    views.forEach(function (view, k) {
      var v = values(view),
        m = k ? factored(v) : direct(v),
        ok = valid(m);
      function out(name) {
        return view.root.querySelector('[data-out="' + name + '"]');
      }
      view.root.querySelector('[data-layer="shape"]').innerHTML = ok ? ellipse(m) + (k ? axes(v) : "") : wedge(m);
      out("matrix").innerHTML = [m[0], m[1], m[1], m[2]]
        .map(function (x) {
          return "<span>" + number(x, 2) + "</span>";
        })
        .join("");
      out("det").textContent = number(m[0] * m[2] - m[1] * m[1], 3);
      out("least").textContent = number(least(m), 3);
      out("verdict").textContent = ok ? "올바른 covariance" : "타원이 될 수 없음";
      view.root.classList.toggle("is-broken", !ok);
      view.inputs.forEach(function (el, i) {
        el.parentNode.querySelector("output").textContent = k && i === 2 ? number(v[i], 0) + "°" : number(v[i], 2);
      });
    });
    tally.textContent = tries
      ? "무작위 " + tries + "번 중 타원이 깨진 횟수: 직접 바꾸기 " + views[0].broken + "번, S와 R로 만들기 " + views[1].broken + "번"
      : "“모두 무작위로”를 여러 번 누르면 타원이 깨진 횟수를 셉니다.";
  }

  views.forEach(function (view) {
    view.inputs.forEach(function (el) {
      el.addEventListener("input", draw);
    });
  });
  fig.querySelector("[data-shift]").addEventListener("click", function () {
    [1, 0.01, 0.2].forEach(function (x, i) {
      views[0].inputs[i].value = x;
    });
    draw();
  });
  fig.querySelector("[data-random]").addEventListener("click", function () {
    tries++;
    views.forEach(function (view, k) {
      view.inputs.forEach(function (el) {
        el.value = +el.min + Math.random() * (el.max - el.min);
      });
      if (!valid((k ? factored : direct)(values(view)))) view.broken++;
    });
    draw();
  });
  fig.querySelector("[data-reset]").addEventListener("click", function () {
    tries = 0;
    views.forEach(function (view) {
      view.broken = 0;
      view.inputs.forEach(function (el) {
        el.value = el.defaultValue;
      });
    });
    draw();
  });
  draw();
})();
