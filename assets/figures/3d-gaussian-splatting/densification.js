// Figure 10: densification이 있을 때와 없을 때의 학습을 나란히 보여 줍니다.
// 글에 있는 <figure id="fig-densification">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
//
// 미리 만든 애니메이션이 아니라 실제 학습입니다. 64 × 48 이미지 하나를 2차원 Gaussian으로 맞추며,
// 파라미터마다 gradient를 구해 Adam으로 갱신합니다. 파라미터는 [x, y, log s₁, log s₂, 각도, logit o]입니다.
(function () {
  // SIM-START: 여기부터 SIM-END까지는 화면과 무관한 학습 계산입니다.
  var W = 64,
    H = 48; // 학습하는 이미지의 픽셀 수
  var EVERY = 100,
    LAST = 1000,
    UNTIL = 800; // densification 주기, 전체 iteration 수, 마지막 densification
  var MOST = 200; // 느려지지 않도록 정한 Gaussian 개수의 상한
  var LR = [0.12, 0.12, 0.02, 0.02, 0.03, 0.05]; // 학습률: x, y, log s₁, log s₂, 각도, logit o
  var START = [
    [8, 21],
    [24, 31],
    [39, 24],
    [54, 28],
  ]; // 듬성듬성한 SfM 점

  // 목표는 열쇠 모양입니다. 픽셀마다 4 × 4개의 점을 찍어 덮인 비율을 구합니다.
  function inKey(x, y) {
    var d = Math.hypot(x - 18, y - 24);
    if (d < 6) return false;
    return d < 13 || (y > 21 && y < 27 && x > 18 && x < 58) || (x > 46 && x < 49 && y > 24 && y < 34) || (x > 53 && x < 58 && y > 24 && y < 36);
  }
  var TARGET = new Float32Array(W * H);
  for (var i = 0; i < W * H * 16; i++) {
    var cell = i >> 4;
    if (inKey((cell % W) + ((i % 4) + 0.5) / 4, Math.floor(cell / W) + (((i >> 2) % 4) + 0.5) / 4)) TARGET[cell] += 1 / 16;
  }

  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }
  function gaussian(p) {
    return { p: p, m: [0, 0, 0, 0, 0, 0], v: [0, 0, 0, 0, 0, 0], t: 0, grad: 0, dir: [0, 0] };
  }
  // 난수의 씨앗을 고정해서 같은 설정이면 항상 같은 결과가 나옵니다.
  function random(model) {
    model.seed = (model.seed * 1664525 + 1013904223) >>> 0;
    return (model.seed + 0.5) / 4294967296;
  }
  function normal(model) {
    return Math.sqrt(-2 * Math.log(random(model))) * Math.cos(2 * Math.PI * random(model));
  }

  function start() {
    return {
      seed: 7,
      iteration: 0,
      image: new Float32Array(W * H),
      error: 0,
      list: START.map(function (c) {
        return gaussian([c[0], c[1], Math.log(2), Math.log(2), 0, -2.2]);
      }),
    };
  }

  // 지금 파라미터로 이미지를 그리고, 파라미터마다 loss(평균 L1)의 gradient를 구합니다.
  // 색이 하나뿐이라 합성 결과는 순서와 상관없이 1 - Π(1 - α)입니다.
  function render(model, wantGradient) {
    var T = new Float32Array(W * H).fill(1);
    var parts = model.list.map(function (g) {
      var p = g.p,
        s1 = Math.exp(p[2]),
        s2 = Math.exp(p[3]),
        c = Math.cos(p[4]),
        s = Math.sin(p[4]),
        o = sigmoid(p[5]);
      var r = 3 * Math.max(s1, s2);
      var x0 = Math.max(0, Math.floor(p[0] - r)),
        x1 = Math.min(W, Math.ceil(p[0] + r)),
        y0 = Math.max(0, Math.floor(p[1] - r)),
        y1 = Math.min(H, Math.ceil(p[1] + r));
      var alpha = new Float32Array(Math.max(0, x1 - x0) * Math.max(0, y1 - y0)),
        n = 0;
      for (var y = y0; y < y1; y++) {
        for (var x = x0; x < x1; x++) {
          var dx = x + 0.5 - p[0],
            dy = y + 0.5 - p[1],
            u = (c * dx + s * dy) / s1,
            v = (c * dy - s * dx) / s2;
          var a = Math.min(0.99, o * Math.exp(-(u * u + v * v) / 2));
          alpha[n++] = a;
          T[y * W + x] *= 1 - a;
        }
      }
      return { x0: x0, x1: x1, y0: y0, y1: y1, s1: s1, s2: s2, c: c, s: s, o: o, alpha: alpha };
    });
    var error = 0;
    for (var i = 0; i < W * H; i++) {
      model.image[i] = 1 - T[i];
      error += Math.abs(model.image[i] - TARGET[i]);
    }
    model.error = error / (W * H);
    if (!wantGradient) return;
    return model.list.map(function (g, k) {
      var q = parts[k],
        p = g.p,
        d = [0, 0, 0, 0, 0, 0],
        n = 0;
      for (var y = q.y0; y < q.y1; y++) {
        for (var x = q.x0; x < q.x1; x++) {
          var a = q.alpha[n++],
            i = y * W + x,
            e = model.image[i] - TARGET[i];
          if (e === 0) continue;
          var w = ((((e > 0 ? 1 : -1) / (W * H)) * T[i]) / (1 - a)) * a; // ∂L/∂α × α
          var dx = x + 0.5 - p[0],
            dy = y + 0.5 - p[1],
            u = (q.c * dx + q.s * dy) / q.s1,
            v = (q.c * dy - q.s * dx) / q.s2;
          d[0] += w * ((u * q.c) / q.s1 - (v * q.s) / q.s2);
          d[1] += w * ((u * q.s) / q.s1 + (v * q.c) / q.s2);
          d[2] += w * u * u;
          d[3] += w * v * v;
          d[4] += w * u * v * (q.s1 / q.s2 - q.s2 / q.s1);
          d[5] += w * (1 - q.o);
        }
      }
      return d;
    });
  }

  // 한 iteration: gradient를 구해 Adam으로 갱신하고, 위치 gradient의 크기를 모읍니다.
  function step(model) {
    var grads = render(model, true),
      decay = Math.pow(0.1, model.iteration / LAST);
    model.list.forEach(function (g, k) {
      g.t++;
      g.grad += Math.hypot(grads[k][0], grads[k][1]);
      g.dir[0] -= grads[k][0];
      g.dir[1] -= grads[k][1];
      for (var j = 0; j < 6; j++) {
        g.m[j] = 0.9 * g.m[j] + 0.1 * grads[k][j];
        g.v[j] = 0.999 * g.v[j] + 0.001 * grads[k][j] * grads[k][j];
        var mean = g.m[j] / (1 - Math.pow(0.9, g.t)),
          spread = Math.sqrt(g.v[j] / (1 - Math.pow(0.999, g.t)));
        g.p[j] -= (LR[j] * (j < 2 ? decay : 1) * mean) / (spread + 1e-12);
      }
      g.p[2] = Math.max(-0.7, Math.min(3, g.p[2]));
      g.p[3] = Math.max(-0.7, Math.min(3, g.p[3]));
    });
    model.iteration++;
  }

  // Densification: 평균 위치 gradient가 threshold보다 크면 늘리고, 거의 투명하면 지웁니다.
  function densify(model, threshold, size) {
    var next = [],
      events = [];
    model.list.forEach(function (g, k) {
      var p = g.p,
        s1 = Math.exp(p[2]),
        s2 = Math.exp(p[3]);
      if (sigmoid(p[5]) < 0.005) {
        events.push({ kind: "prune", from: p.slice() });
        return;
      }
      var mean = g.grad / Math.max(1, Math.min(EVERY, g.t));
      if (mean * 1000 < threshold || next.length + model.list.length - k >= MOST) {
        next.push(g);
      } else if (Math.max(s1, s2) <= size) {
        // Clone: 같은 크기로 복사하고, 사본을 loss가 줄어드는 쪽으로 조금 옮깁니다. 논문의 설명을 따랐고, 공식 코드는 제자리에 복사합니다.
        var n = Math.hypot(g.dir[0], g.dir[1]) || 1,
          copy = p.slice();
        copy[0] += (g.dir[0] / n) * Math.max(s1, s2);
        copy[1] += (g.dir[1] / n) * Math.max(s1, s2);
        next.push(g, gaussian(copy));
        events.push({ kind: "clone", from: p.slice(), to: [p.slice(), copy.slice()] });
      } else {
        // Split: 원래 Gaussian을 확률분포로 보고 두 점을 뽑아, 1.6배 작은 Gaussian 둘로 바꿉니다.
        var children = [0, 1].map(function () {
          var a = normal(model) * s1,
            b = normal(model) * s2,
            c = Math.cos(p[4]),
            s = Math.sin(p[4]);
          return [p[0] + c * a - s * b, p[1] + s * a + c * b, p[2] - Math.log(1.6), p[3] - Math.log(1.6), p[4], p[5]];
        });
        next.push(gaussian(children[0]), gaussian(children[1]));
        events.push({
          kind: "split",
          from: p.slice(),
          to: children.map(function (q) {
            return q.slice();
          }),
        });
      }
    });
    next.forEach(function (g) {
      g.grad = 0;
      g.dir = [0, 0];
    });
    model.list = next;
    return events;
  }

  // Opacity reset: 모두 거의 투명하게 만듭니다. 필요한 Gaussian만 학습으로 다시 진해집니다.
  function resetOpacity(model) {
    model.list.forEach(function (g) {
      g.p[5] = Math.min(g.p[5], Math.log(0.01 / 0.99));
      g.m[5] = g.v[5] = 0;
    });
  }
  // SIM-END

  var KEY = "M30.65 21H58V36H53V27H49V34H46V27H30.65A13 13 0 1 1 30.65 21ZM24 24A6 6 0 1 0 12 24A6 6 0 1 0 24 24Z"; // inKey의 윤곽선
  var SPEED = 0.24,
    HOLD = 1100; // 1 ms마다 진행할 iteration 수, densification 결과를 보여 주는 시간(ms)
  var LEFT = 36,
    RIGHT = 312,
    TOP = 12,
    BOTTOM = 138,
    PEAK = 0.22; // 그래프의 네 변과 세로축의 최댓값

  function view(name, title) {
    return `<div>
      <div class="gs-panel-title">${title}</div>
      <div class="gs-train" data-view="${name}">
        <canvas width="${W}" height="${H}"></canvas>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title} 학습한 결과. 열쇠 모양의 목표 윤곽선과 Gaussian의 1σ 타원을 함께 그렸습니다."><path class="gs-train-target" d="${KEY}"/><g></g></svg>
      </div>
      <div class="gs-train-note" data-out="${name}"></div>
    </div>`;
  }
  var MARKUP = `
  <div class="gs-presets">
    <button type="button" data-do="play">재생</button>
    <button type="button" data-do="next">${EVERY}번만 학습</button>
    <button type="button" data-do="opacity">Opacity reset</button>
    <button type="button" data-do="reset">처음으로</button>
  </div>
  <div class="gs-panels">${view("off", "Densification 없이")}${view("on", "Densification 사용")}</div>
  <div class="gs-legend gs-legend-events">
    <span class="a1">clone</span><span class="a2">split</span><span class="gs-prune">prune</span>
    <b data-out="status" aria-live="polite"></b>
  </div>
  <div class="gs-panels">
    <div>
      <div class="gs-panel-title">평균 오차</div>
      <svg data-layer="graph" viewBox="0 0 320 162" role="img" aria-label="iteration에 따른 평균 오차. densification을 쓸 때와 쓰지 않을 때를 함께 그렸습니다."></svg>
      <div class="gs-legend"><span class="gs-real">사용</span><span class="gs-approx">없이</span></div>
    </div>
    <div class="gs-controls gs-controls-wide gs-train-controls">
      <fieldset>
        <legend>늘릴 Gaussian을 고르는 기준</legend>
        <label><span>gradient</span> <input type="range" min="0.08" max="0.26" step="0.01" value="0.18"> <output></output></label>
        <p>이보다 크면 늘립니다. 낮출수록 많이 늘어납니다.</p>
        <label><span>크기</span> <input type="range" min="1.5" max="6" step="0.5" value="3.5"> <output></output></label>
        <p>긴 축의 σ(픽셀)가 이 값 이하면 clone, 넘으면 split입니다.</p>
      </fieldset>
    </div>
  </div>
  `;

  var fig = document.getElementById("fig-densification");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  function find(selector) {
    return fig.querySelector(selector);
  }
  function out(name) {
    return find('[data-out="' + name + '"]');
  }
  var inputs = Array.from(fig.querySelectorAll("input")),
    playButton = find('[data-do="play"]');
  var models,
    errors,
    events,
    status,
    playing = false,
    stopAt = LAST,
    holdUntil = 0,
    last = 0,
    budget = 0;

  function reset() {
    models = { off: start(), on: start() };
    render(models.off);
    render(models.on);
    errors = { off: [models.off.error], on: [models.on.error] };
    events = [];
    status = "Gaussian " + START.length + "개에서 시작합니다.";
    holdUntil = budget = 0;
  }

  // 두 모델을 한 iteration씩 학습합니다. densification을 했으면 true를 돌려줍니다.
  function advance() {
    step(models.off);
    step(models.on);
    errors.off.push(models.off.error);
    errors.on.push(models.on.error);
    events = [];
    var t = models.on.iteration;
    if (t % EVERY || t > UNTIL) {
      status = t === LAST ? "학습이 끝났습니다." : t > UNTIL ? "Densification은 " + UNTIL + "번째에서 끝났습니다." : "";
      return false;
    }
    events = densify(models.on, +inputs[0].value, +inputs[1].value);
    status = ["clone", "split", "prune"]
      .map(function (kind) {
        return (
          kind +
          " " +
          events.filter(function (e) {
            return e.kind === kind;
          }).length +
          "개"
        );
      })
      .join(", ");
    return true;
  }

  function ellipse(p, cls) {
    return (
      '<ellipse class="' +
      cls +
      '" rx="' +
      Math.exp(p[2]).toFixed(2) +
      '" ry="' +
      Math.exp(p[3]).toFixed(2) +
      '" transform="translate(' +
      p[0].toFixed(2) +
      " " +
      p[1].toFixed(2) +
      ") rotate(" +
      ((p[4] * 180) / Math.PI).toFixed(1) +
      ')"/>'
    );
  }

  function drawView(name) {
    var model = models[name],
      box = find('[data-view="' + name + '"]'),
      ctx = box.querySelector("canvas").getContext("2d");
    render(model);
    ctx.fillStyle = getComputedStyle(fig).getPropertyValue("--global-theme-color").trim() || "#355876";
    ctx.globalCompositeOperation = "source-over";
    var pixels = ctx.createImageData(W, H);
    for (var i = 0; i < W * H; i++) pixels.data[4 * i + 3] = 225 * model.image[i];
    ctx.putImageData(pixels, 0, 0);
    ctx.globalCompositeOperation = "source-in"; // 불투명도는 그대로 두고 색만 테마 색으로 칠합니다.
    ctx.fillRect(0, 0, W, H);
    var marks = name === "on" ? events : [];
    box.querySelector("g").innerHTML =
      model.list
        .map(function (g) {
          return ellipse(g.p, "gs-train-g");
        })
        .join("") +
      marks
        .map(function (e) {
          if (e.kind === "prune") return ellipse(e.from, "gs-prune");
          var cls = e.kind === "clone" ? "a1" : "a2";
          return (
            (e.kind === "split" ? ellipse(e.from, cls + " gs-parent") : "") +
            e.to
              .map(function (p) {
                return ellipse(p, cls);
              })
              .join("")
          );
        })
        .join("");
    out(name).textContent = "Gaussian " + model.list.length + "개, 평균 오차 " + model.error.toFixed(3);
  }

  function drawGraph() {
    function gx(t) {
      return (LEFT + (t / LAST) * (RIGHT - LEFT)).toFixed(1);
    }
    function gy(v) {
      return (BOTTOM - (Math.min(v, PEAK) / PEAK) * (BOTTOM - TOP)).toFixed(1);
    }
    var html = [0, 0.1, 0.2]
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
          '"/><text class="gs-note" x="' +
          (LEFT - 6) +
          '" y="' +
          (+gy(v) + 4) +
          '" text-anchor="end">' +
          v +
          "</text>"
        );
      })
      .join("");
    for (var t = EVERY; t <= UNTIL; t += EVERY)
      html += '<line class="gs-train-tick" x1="' + gx(t) + '" x2="' + gx(t) + '" y1="' + BOTTOM + '" y2="' + (BOTTOM - 6) + '"/>';
    html +=
      '<text class="gs-note" x="' +
      LEFT +
      '" y="156">0</text><text class="gs-note" x="' +
      RIGHT +
      '" y="156" text-anchor="end">' +
      LAST +
      "번째 iteration</text>";
    [
      ["off", "gs-approx"],
      ["on", "gs-real"],
    ].forEach(function (c) {
      var e = errors[c[0]],
        pts = [];
      for (var i = 0; i < e.length; i += 5) pts.push(gx(i) + " " + gy(e[i]));
      pts.push(gx(e.length - 1) + " " + gy(e[e.length - 1]));
      html +=
        '<path class="' +
        c[1] +
        '" d="M' +
        pts.join("L") +
        '"/><circle class="' +
        c[1] +
        '-dot" r="4" cx="' +
        gx(e.length - 1) +
        '" cy="' +
        gy(e[e.length - 1]) +
        '"/>';
    });
    find('[data-layer="graph"]').innerHTML = html;
  }

  function draw() {
    drawView("off");
    drawView("on");
    drawGraph();
    var t = models.on.iteration;
    out("status").textContent = (t ? t + "번째: " : "") + (status || "학습 중");
    playButton.textContent = playing ? "일시정지" : t >= LAST ? "다시 재생" : "재생";
    inputs[0].parentNode.querySelector("output").textContent = (+inputs[0].value).toFixed(2);
    inputs[1].parentNode.querySelector("output").textContent = (+inputs[1].value).toFixed(1);
  }

  function frame(now) {
    if (!playing) return;
    var elapsed = Math.min(50, now - last);
    last = now;
    if (now >= holdUntil) {
      budget += elapsed * SPEED;
      while (budget >= 1 && playing) {
        budget--;
        var densified = advance();
        if (models.on.iteration >= stopAt) playing = false;
        if (densified) {
          holdUntil = now + HOLD;
          budget = 0;
          break;
        }
      }
      draw();
    }
    requestAnimationFrame(frame);
  }
  function play(until) {
    if (models.on.iteration >= LAST) reset();
    stopAt = until(models.on.iteration);
    holdUntil = budget = 0;
    if (!playing) {
      playing = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }
    draw();
  }

  playButton.addEventListener("click", function () {
    if (playing) {
      playing = false;
      draw();
    } else
      play(function () {
        return LAST;
      });
  });
  find('[data-do="next"]').addEventListener("click", function () {
    play(function (t) {
      return (Math.floor(t / EVERY) + 1) * EVERY;
    });
  });
  find('[data-do="opacity"]').addEventListener("click", function () {
    resetOpacity(models.off);
    resetOpacity(models.on);
    events = [];
    status = "opacity를 0.01로 낮췄습니다.";
    draw();
  });
  find('[data-do="reset"]').addEventListener("click", function () {
    playing = false;
    inputs.forEach(function (el) {
      el.value = el.defaultValue;
    });
    reset();
    draw();
  });
  inputs.forEach(function (el) {
    el.addEventListener("input", draw);
  });
  // 이미지는 canvas라서 테마가 바뀌면 다시 칠해야 합니다.
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  reset();
  draw();
})();
