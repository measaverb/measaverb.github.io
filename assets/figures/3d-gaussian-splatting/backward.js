// Figure 9: backward pass에 필요한 Tᵢ를 모두 저장할 때와 마지막 값에서 복원할 때를 비교합니다.
// 글에 있는 <figure id="fig-backward">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
//
// 픽셀 하나에 겹친 Gaussian 네 개를 다룹니다. 단계 0은 시작 전, 1~4는 forward(앞에서 뒤로), 5~8은 backward(뒤에서 앞으로)입니다.
(function () {
  // 가까운 순서로 A, B, C, D
  var GAUSSIANS = [
    { name: "A", color: [240, 74, 0], alpha: 0.4 },
    { name: "B", color: [0, 147, 95], alpha: 0.55 },
    { name: "C", color: [166, 38, 217], alpha: 0.3 },
    { name: "D", color: [31, 111, 214], alpha: 0.6 },
  ];
  var N = GAUSSIANS.length,
    BACKGROUND = [255, 255, 255],
    LIMIT = 0.99;
  var PIXELS = 1920 * 1080,
    BYTES = 4; // 숫자 하나는 32비트입니다.
  var MOST = 300; // 겹치는 개수 슬라이더의 최댓값

  var LEFT = 84,
    GAP = 52,
    CELL = 44; // 첫 열의 중심, 열 간격, 칸의 너비
  var ROW = { name: 20, alpha: 54, T: 84, C: 120, dc: 154, da: 200 };

  function panel(name, title, label) {
    return `
    <div data-panel="${name}">
      <div class="gs-panel-title">${title}</div>
      <svg viewBox="0 0 320 232" role="img" aria-label="${label}"></svg>
      <div class="gs-step"><span data-out="text"></span><br><b data-out="formula"></b></div>
    </div>`;
  }
  function slider(g, k) {
    return `<label class="a${k}"><span>α<sub>${k}</sub></span> <input type="range" min="0.01" max="1" step="0.01" value="${g.alpha}" aria-label="${g.name}의 α"> <output></output></label>`;
  }
  var MARKUP =
    `
  <div class="gs-presets">
    <button type="button" data-move="-1">이전</button>
    <button type="button" data-move="1">다음</button>
    <button type="button" data-play>재생</button>
    <button type="button" data-reset>처음으로</button>
  </div>
  <div class="gs-controls gs-controls-step">
    <label><span>단계</span> <input type="range" min="0" max="${2 * N}" step="1" value="0" data-in="step"> <output></output></label>
  </div>
  <div class="gs-panels">` +
    panel("store", "모두 저장하기", "Forward에서 T를 모두 저장해 두고 backward에서 꺼내 쓰는 방법") +
    panel("recover", "마지막 값에서 복원하기", "마지막 T와 번호만 저장하고 backward에서 나눗셈으로 T를 복원하는 방법") +
    `
  </div>
  <div class="gs-legend gs-cells"><span class="gs-stored">저장한 값</span><span class="gs-passing">계산에 쓰고 버리는 값</span></div>
  <div class="gs-controls">
    <fieldset>${slider(GAUSSIANS[0], 0)}${slider(GAUSSIANS[1], 1)}</fieldset>
    <fieldset>${slider(GAUSSIANS[2], 2)}${slider(GAUSSIANS[3], 3)}</fieldset>
  </div>
  <div class="gs-presets"><button type="button" data-limit aria-pressed="true">α를 0.99까지로 제한</button></div>
  <div class="gs-memory">
    <div class="gs-panel-title">1080p 이미지 한 장에서 저장할 양</div>
    <div class="gs-controls gs-controls-wide">
      <label><span>평균 겹침</span> <input type="range" min="10" max="${MOST}" step="10" value="100" data-in="overlap" aria-label="픽셀마다 겹치는 Gaussian의 평균 개수"> <output></output></label>
    </div>
    <div class="gs-bar"><span>모두 저장</span><i data-bar="store"></i><b data-size="store"></b></div>
    <div class="gs-bar"><span>복원</span><i data-bar="recover"></i><b data-size="recover"></b></div>
  </div>
  `;

  var fig = document.getElementById("fig-backward");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  function find(selector) {
    return fig.querySelector(selector);
  }
  var stepInput = find('[data-in="step"]'),
    overlap = find('[data-in="overlap"]');
  var limit = find("[data-limit]"),
    play = find("[data-play]");
  var alphas = Array.from(fig.querySelectorAll("label[class] input"));
  var timer = null;

  // 숫자 뒤에 붙는 조사: 영, 일, 이, 삼, 사
  var OBJECT = ["을", "을", "를", "을", "를"],
    TOPIC = ["은", "은", "는", "은", "는"];
  function T(i) {
    return "T" + "₀₁₂₃₄"[i];
  }
  function A(i) {
    return "α" + "₀₁₂₃"[i];
  }
  function number(x) {
    return x > 0 && x < 0.0005 ? "<0.001" : x.toFixed(3);
  }
  function rgb(c) {
    return "rgb(" + c.map(Math.round).join(", ") + ")";
  }

  function limited() {
    return limit.getAttribute("aria-pressed") === "true";
  }
  function alphaOf(i) {
    return limited() ? Math.min(LIMIT, +alphas[i].value) : +alphas[i].value;
  }

  // 두 방법으로 T를 구합니다. C[i]는 i번째부터 그 뒤를 합성한 색이고, 양쪽 모두 뒤에서부터 쌓습니다.
  function solve() {
    var a = GAUSSIANS.map(function (g, i) {
      return alphaOf(i);
    });
    var stored = [1],
      recovered = [],
      C = [];
    for (var i = 0; i < N; i++) stored[i + 1] = stored[i] * (1 - a[i]);
    recovered[N] = stored[N];
    C[N] = BACKGROUND;
    for (i = N - 1; i >= 0; i--) {
      recovered[i] = recovered[i + 1] / (1 - a[i]); // α = 1이면 0 ÷ 0이라 NaN이 됩니다.
      C[i] = C[i + 1].map(function (c, j) {
        return a[i] * GAUSSIANS[i].color[j] + (1 - a[i]) * c;
      });
    }
    // ∂C/∂α의 막대는 네 Gaussian 가운데 가장 큰 값에 맞춰 그립니다.
    var most = Math.max.apply(
      null,
      GAUSSIANS.map(function (g, i) {
        return (
          stored[i] *
          Math.max.apply(
            null,
            g.color.map(function (c, j) {
              return Math.abs(c - C[i + 1][j]);
            })
          )
        );
      })
    );
    return { a: a, C: C, most: most, store: stored, recover: recovered };
  }

  function x(i) {
    return LEFT + GAP * i;
  }
  function text(i, y, value, cls) {
    return '<text class="gs-value ' + (cls || "") + '" x="' + x(i) + '" y="' + (y + 5) + '" text-anchor="middle">' + value + "</text>";
  }
  function box(i, y, cls, value) {
    return (
      '<rect class="' +
      cls +
      '" x="' +
      (x(i) - CELL / 2) +
      '" y="' +
      (y - 13) +
      '" width="' +
      CELL +
      '" height="26" rx="4"/>' +
      (value === undefined ? "" : text(i, y, value, cls + "-text"))
    );
  }
  function rowLabel(y, html) {
    return '<text class="gs-note" x="2" y="' + (y + 5) + '">' + html + "</text>";
  }
  function low(s) {
    return '<tspan dy="3" font-size="10">' + s + "</tspan>";
  }

  function drawPanel(name, s, step) {
    var recover = name === "recover",
      t = s[name];
    var forward = step <= N,
      now = step === 0 ? -1 : forward ? step - 1 : 2 * N - step; // 지금 지나는 Gaussian
    var html = now < 0 ? "" : '<rect class="gs-now" x="' + (x(now) - 26) + '" y="2" width="52" height="228" rx="6"/>';
    html +=
      rowLabel(ROW.alpha, "α" + low("i")) +
      rowLabel(ROW.T, "T" + low("i")) +
      rowLabel(ROW.C, "C" + low("i+1")) +
      rowLabel(ROW.dc, "∂C/∂c" + low("i")) +
      rowLabel(ROW.da, "∂C/∂α" + low("i"));

    GAUSSIANS.forEach(function (g, i) {
      html +=
        '<circle cx="' +
        x(i) +
        '" cy="' +
        ROW.name +
        '" r="13" fill="' +
        rgb(g.color) +
        '"/>' +
        text(i, ROW.name, g.name, "gs-on-color") +
        text(i, ROW.alpha, s.a[i].toFixed(2));
      if (forward || i < now) return;
      // Backward로 지나온 Gaussian에는 구한 값을 적습니다.
      html +=
        '<rect x="' +
        (x(i) - CELL / 2) +
        '" y="' +
        (ROW.C - 13) +
        '" width="' +
        CELL +
        '" height="26" rx="4" fill="' +
        rgb(s.C[i + 1]) +
        '"/>' +
        '<rect class="gs-screen" x="' +
        (x(i) - CELL / 2) +
        '" y="' +
        (ROW.C - 13) +
        '" width="' +
        CELL +
        '" height="26" rx="4"/>';
      if (isNaN(t[i])) {
        html += text(i, ROW.dc, "?", "gs-lost") + text(i, ROW.da, "?", "gs-lost");
        return;
      }
      html +=
        text(i, ROW.dc, number(s.a[i] * t[i])) +
        '<line class="gs-zero" x1="' +
        (x(i) - 17) +
        '" x2="' +
        (x(i) + 17) +
        '" y1="' +
        ROW.da +
        '" y2="' +
        ROW.da +
        '"/>';
      g.color.forEach(function (c, j) {
        var h = ((t[i] * (c - s.C[i + 1][j])) / s.most) * 26;
        html +=
          '<rect class="gs-channel-' +
          "rgb"[j] +
          '" x="' +
          (x(i) - 14 + j * 10) +
          '" y="' +
          (ROW.da - Math.max(h, 0)).toFixed(2) +
          '" width="8" height="' +
          Math.abs(h).toFixed(2) +
          '"/>';
      });
    });
    html += text(N, ROW.name, "배경");

    // T의 칸: 저장한 값은 계속 남고, 저장하지 않은 값은 지금 쓰는 하나만 보입니다.
    for (var i = 0; i <= N; i++) {
      var saved = recover ? i === N && step >= N : i < N && (forward ? i < step : true);
      var passing = forward ? i === step : recover && i === now;
      if (saved) html += box(i, ROW.T, "gs-stored", number(t[i]));
      else if (passing) html += box(i, ROW.T, isNaN(t[i]) ? "gs-lost" : "gs-passing", isNaN(t[i]) ? "?" : number(t[i]));
      else html += box(i, ROW.T, "gs-empty");
    }
    if (recover && step >= N) html += box(N, ROW.C, "gs-stored", "번호 " + (N - 1));
    find('[data-panel="' + name + '"] svg').innerHTML = html;

    var words, formula;
    if (step === 0) {
      words = "아직 아무것도 지나지 않아 빛이 모두 남아 있습니다.";
      formula = "T₀ = 1";
    } else if (forward) {
      words = !recover
        ? T(now) + OBJECT[now] + " 저장하고 다음 값을 구합니다."
        : now < N - 1
          ? T(now) + TOPIC[now] + " 저장하지 않고 다음 값을 구합니다."
          : "마지막에 남은 " + T(N) + "와 번호 " + (N - 1) + "만 저장합니다.";
      formula = T(now + 1) + " = " + T(now) + " × (1 − " + A(now) + ") = " + number(t[now + 1]);
    } else if (!recover) {
      words = "저장해 둔 " + T(now) + OBJECT[now] + " 꺼냅니다.";
      formula = T(now) + " = " + number(t[now]);
    } else if (isNaN(t[now])) {
      var first = !isNaN(t[now + 1]); // 처음으로 0으로 나누는 자리
      words = first
        ? "0으로 나누게 되어 " + T(now) + OBJECT[now] + " 복원할 수 없습니다."
        : T(now + 1) + OBJECT[now + 1] + " 모르니 " + T(now) + "도 복원할 수 없습니다.";
      formula = first ? T(now) + " = 0 ÷ 0" : T(now) + " = ?";
    } else {
      words = T(now + 1) + "에서 " + T(now) + OBJECT[now] + " 복원합니다.";
      formula = T(now) + " = " + T(now + 1) + " ÷ (1 − " + A(now) + ") = " + number(t[now]);
    }
    find('[data-panel="' + name + '"] [data-out="text"]').textContent = words;
    find('[data-panel="' + name + '"] [data-out="formula"]').textContent = formula;
  }

  function size(name, count) {
    var megabytes = (PIXELS * count * BYTES) / 1e6;
    find('[data-bar="' + name + '"]').style.setProperty("--share", count / MOST);
    find('[data-size="' + name + '"]').textContent = megabytes < 1000 ? Math.round(megabytes) + "MB" : (megabytes / 1000).toFixed(2) + "GB";
  }

  function draw() {
    var step = +stepInput.value,
      s = solve();
    drawPanel("store", s, step);
    drawPanel("recover", s, step);
    alphas.forEach(function (el, i) {
      el.parentNode.querySelector("output").textContent = s.a[i].toFixed(2);
    });
    stepInput.parentNode.querySelector("output").textContent =
      step === 0 ? "시작 전" : step <= N ? "Forward " + step + "/" + N : "Backward " + (step - N) + "/" + N;
    find('[data-move="-1"]').disabled = step === 0;
    find('[data-move="1"]').disabled = step === 2 * N;
    overlap.parentNode.querySelector("output").textContent = overlap.value + "개";
    size("store", +overlap.value); // Tᵢ를 하나씩
    size("recover", 2); // 마지막 T와 번호
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = "재생";
  }
  function go(step) {
    stepInput.value = step;
    draw();
  }
  play.addEventListener("click", function () {
    if (timer) return stop();
    if (+stepInput.value === 2 * N) go(0);
    play.textContent = "멈춤";
    timer = setInterval(function () {
      go(+stepInput.value + 1);
      if (+stepInput.value === 2 * N) stop();
    }, 1400);
  });
  fig.querySelectorAll("[data-move]").forEach(function (b) {
    b.addEventListener("click", function () {
      stop();
      go(+stepInput.value + +b.getAttribute("data-move"));
    });
  });
  stepInput.addEventListener("input", function () {
    stop();
    draw();
  });
  limit.addEventListener("click", function () {
    limit.setAttribute("aria-pressed", String(!limited()));
    draw();
  });
  find("[data-reset]").addEventListener("click", function () {
    stop();
    alphas.concat(overlap).forEach(function (el) {
      el.value = el.defaultValue;
    });
    limit.setAttribute("aria-pressed", "true");
    go(0);
  });
  alphas.concat(overlap).forEach(function (el) {
    el.addEventListener("input", draw);
  });
  draw();
})();
