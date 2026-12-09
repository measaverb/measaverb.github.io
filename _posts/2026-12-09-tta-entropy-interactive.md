---
layout: distill
title: 엔트로피 최소화로 보는 테스트 시간 적응
description: 슬라이더를 움직이며 Tent와 BN 통계 교체가 실제로 무엇을 하는지 살펴봅니다.
tags: ko tta
categories: research-notes
giscus_comments: false
date: 2026-12-09 09:00:00+0900
featured: true

authors:
  - name: Younghan Kim
    url: "https://measaverb.github.io"
    affiliations:
      name: Visual AI Lab, Gachon University

bibliography: 2026-12-09-tta-entropy-interactive.bib

toc:
  - name: 들어가며
  - name: 엔트로피와 온도
  - name: 엔트로피 지형
  - name: BN 통계 바꿔 끼우기
  - name: 정리
  - name: 이 글을 만든 방법

_styles: >
  .tta-fig { margin: 1.5rem 0 2rem; color: var(--global-text-color, #222); }
  .tta-fig svg { width: 100%; height: auto; display: block; overflow: visible; }
  .tta-fig svg text { fill: currentColor; font-size: 13px; font-family: inherit; }
  .tta-fig .bar { fill: var(--global-theme-color, #b509ac); }
  .tta-fig .bar.dim { opacity: 0.4; }
  .tta-fig .meter-bg { fill: none; stroke: currentColor; stroke-opacity: 0.35; }
  .tta-fig .meter { fill: var(--global-theme-color, #b509ac); opacity: 0.75; }
  .tta-fig .axis { stroke: currentColor; stroke-opacity: 0.4; }
  .tta-fig .ref { fill: none; stroke: currentColor; stroke-opacity: 0.6; stroke-dasharray: 5 4; stroke-width: 1.5; }
  .tta-fig .dens { fill: var(--global-theme-color, #b509ac); fill-opacity: 0.25; stroke: var(--global-theme-color, #b509ac); stroke-width: 2; }
  .tta-fig .muted { opacity: 0.65; }
  .tta-controls { display: flex; flex-wrap: wrap; gap: 0.6rem 1.5rem; align-items: center; font-size: 0.9rem; margin-bottom: 0.5rem; }
  .tta-controls label { display: flex; align-items: center; gap: 0.5rem; margin: 0; }
  .tta-controls input[type=range] { width: 140px; accent-color: var(--global-theme-color, #b509ac); }
  .tta-controls output { font-variant-numeric: tabular-nums; min-width: 2.8em; }
  .tta-controls button { border: 1px solid var(--global-theme-color, #b509ac); color: var(--global-theme-color, #b509ac); background: transparent; border-radius: 4px; padding: 0.15rem 0.6rem; font-size: 0.85rem; cursor: pointer; }
  .tta-controls button:hover { background: var(--global-theme-color, #b509ac); color: var(--global-bg-color, #fff); }
  .tta-readout { min-height: 2.4em; text-align: center; font-size: 0.95rem; margin-top: 0.25rem; }
---

## 들어가며

학습이 끝난 모델을 배포하고 나면, 들어오는 데이터는 학습 때와 조금씩 달라집니다. 날씨가 바뀌고, 카메라가 바뀌고, 노이즈가 섞입니다. **테스트 시간 적응(test-time adaptation, TTA)**은 라벨 없이 들어오는 테스트 데이터만으로 모델을 그 자리에서 조금씩 고쳐 나가는 문제입니다.

이 분야의 출발점처럼 여겨지는 방법이 Tent<d-cite key="wang2021tent"></d-cite>입니다. 아이디어는 단순합니다. 모델이 테스트 샘플에 대해 내놓는 예측 분포 $$p_\theta(y \mid x)$$의 **엔트로피를 줄이는 방향**으로, BN 층의 affine 파라미터만 업데이트합니다.

$$
\min_{\theta_{\text{BN}}} \; \mathbb{E}_{x \sim \mathcal{D}_T} \big[ H\big(p_\theta(\cdot \mid x)\big) \big],
\qquad
H(p) = -\sum_{k=1}^{K} p_k \log p_k
$$

이 글에서는 이 식이 실제로 무엇을 하는지 직접 만져 보면서 확인해 보겠습니다.

## 엔트로피와 온도

로짓 $$z$$에 온도 $$\tau$$를 적용한 소프트맥스는 $$p_k = \exp(z_k/\tau) / \sum_j \exp(z_j/\tau)$$입니다. 이 확률의 엔트로피를 로짓에 대해 미분하면 깔끔한 형태가 나옵니다.

\begin{equation}
\label{eq:grad}
\frac{\partial H}{\partial z_k} = -\frac{1}{\tau}\, p_k \big(\log p_k + H(p)\big)
\end{equation}

$$\log p_k + H$$는 $$p_k$$가 "평균적인 클래스"보다 그럴듯하면 양수, 아니면 음수입니다. 그래서 식 $$\eqref{eq:grad}$$를 따라 경사 하강을 하면 **이미 가장 높은 클래스는 더 올라가고 나머지는 내려갑니다.** 아래에서 온도를 바꾸거나 "한 스텝" 버튼을 눌러 보세요.

<figure class="l-body tta-fig" id="fig-entropy">
  <div class="tta-controls">
    <label>온도 \(\tau\) <input type="range" id="ent-tau" min="0.2" max="4" step="0.05" value="1"> <output id="ent-tau-val">1.00</output></label>
    <button type="button" id="ent-step">엔트로피 최소화 한 스텝</button>
    <button type="button" id="ent-reset">초기화</button>
  </div>
  <svg id="ent-svg" viewBox="0 0 640 260" role="img" aria-label="네 클래스의 소프트맥스 확률 막대와 엔트로피 게이지"></svg>
  <div class="tta-readout" id="ent-eq"></div>
  <figcaption>네 클래스 분류기의 로짓 하나를 고정해 두고, 온도와 엔트로피 최소화 스텝이 예측 분포를 어떻게 바꾸는지 보여 줍니다. 오른쪽 게이지는 \(H(p)\)이고, 최댓값은 \(\log 4\)입니다.</figcaption>
</figure>

<script>
(function () {
  var CLASSES = ["cat", "dog", "fox", "car"];
  var Z0 = [2.0, 1.0, 0.2, -0.5];
  var ETA = 1.5;
  var z = Z0.slice();
  var steps = 0;
  function softmax(v, tau) {
    var m = Math.max.apply(null, v);
    var e = v.map(function (x) { return Math.exp((x - m) / tau); });
    var s = e.reduce(function (a, b) { return a + b; }, 0);
    return e.map(function (x) { return x / s; });
  }
  function entropy(p) {
    return -p.reduce(function (a, x) { return a + (x > 0 ? x * Math.log(x) : 0); }, 0);
  }
  function init() {
    var svg = document.getElementById("ent-svg");
    var tauIn = document.getElementById("ent-tau");
    var tauOut = document.getElementById("ent-tau-val");
    var typeset = window.ttaTypesetter(document.getElementById("ent-eq"));
    function draw() {
      var tau = +tauIn.value;
      var p = softmax(z, tau);
      var H = entropy(p);
      var Hmax = Math.log(CLASSES.length);
      var top = p.indexOf(Math.max.apply(null, p));
      var base = 220, h = 190, out = "";
      out += '<line class="axis" x1="40" y1="' + base + '" x2="520" y2="' + base + '"/>';
      p.forEach(function (pk, k) {
        var x = 60 + k * 118, bh = pk * h;
        out += '<rect class="bar' + (k === top ? "" : " dim") + '" x="' + x + '" y="' + (base - bh) + '" width="80" height="' + bh + '" rx="2"/>';
        out += '<text x="' + (x + 40) + '" y="' + (base - bh - 6) + '" text-anchor="middle">' + pk.toFixed(2) + '</text>';
        out += '<text x="' + (x + 40) + '" y="' + (base + 18) + '" text-anchor="middle" class="muted">' + CLASSES[k] + '</text>';
      });
      var mh = (H / Hmax) * h;
      out += '<rect class="meter-bg" x="575" y="' + (base - h) + '" width="26" height="' + h + '" rx="3"/>';
      out += '<rect class="meter" x="575" y="' + (base - mh) + '" width="26" height="' + mh + '" rx="3"/>';
      out += '<text x="588" y="' + (base + 18) + '" text-anchor="middle" class="muted">H(p)</text>';
      out += '<text x="588" y="' + (base - h - 8) + '" text-anchor="middle" class="muted">log 4</text>';
      svg.innerHTML = out;
      tauOut.textContent = tau.toFixed(2);
      typeset("\\(\\tau = " + tau.toFixed(2) + ",\\quad H(p) = " + H.toFixed(3) +
        ",\\quad \\max_k p_k = " + p[top].toFixed(2) + ",\\quad \\text{steps} = " + steps + "\\)");
    }
    document.getElementById("ent-step").addEventListener("click", function () {
      var tau = +tauIn.value;
      var p = softmax(z, tau);
      var H = entropy(p);
      z = z.map(function (zk, k) {
        var grad = -(1 / tau) * p[k] * (Math.log(p[k]) + H);
        return zk - ETA * grad;
      });
      steps += 1;
      draw();
    });
    document.getElementById("ent-reset").addEventListener("click", function () {
      z = Z0.slice(); steps = 0; draw();
    });
    tauIn.addEventListener("input", draw);
    draw();
  }
  /* Re-typeset a MathJax element safely: waits for MathJax and never runs two typesets at once. */
  window.ttaTypesetter = window.ttaTypesetter || function (el) {
    var busy = false, pending = null, waiting = false;
    function run() {
      var mj = window.MathJax;
      if (!mj || !mj.typesetPromise) {
        if (!waiting) { waiting = true; setTimeout(function () { waiting = false; run(); }, 150); }
        return;
      }
      if (busy || pending === null) return;
      busy = true;
      var tex = pending; pending = null;
      var ready = (mj.startup && mj.startup.promise) ? mj.startup.promise : Promise.resolve();
      ready.then(function () {
        if (mj.typesetClear) mj.typesetClear([el]);
        el.textContent = tex;
        return mj.typesetPromise([el]);
      }).catch(function () {}).then(function () { busy = false; run(); });
    }
    return function (tex) {
      pending = tex;
      if (!window.MathJax || !window.MathJax.typesetPromise) el.textContent = tex;
      run();
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
</script>

몇 번 눌러 보면 두 가지가 눈에 띕니다.

1. 엔트로피 최소화는 **정답이 무엇인지 모릅니다.** 그냥 지금 1등인 `cat`을 더 밀어 줄 뿐입니다. 처음 예측이 틀렸다면 틀린 쪽으로 확신이 커집니다. 연속적으로 분포가 바뀌는 상황에서 이런 오류가 쌓이는 문제를 다룬 것이 CoTTA<d-cite key="wang2022continual"></d-cite> 같은 후속 연구입니다.
2. 온도가 높을수록 그래디언트가 $$1/\tau$$만큼 작아지고 분포도 평평해서, 같은 스텝을 밟아도 변화가 느립니다.<d-footnote>실제 Tent는 로짓을 직접 바꾸지 않고 BN의 scale과 shift를 바꿉니다. 여기서는 그 효과가 결국 로짓에 어떻게 전달되는지만 단순화해서 본 것입니다.</d-footnote>

## 엔트로피 지형

클래스가 세 개일 때, 로짓 하나를 0으로 고정하면 $$H$$는 나머지 두 로짓 $$(z_1, z_2)$$의 함수로 그릴 수 있습니다. 아래 그림은 드래그해서 돌려 볼 수 있습니다.

<div class="l-page">
  <iframe src="{{ '/assets/html/2026-12-09-tta-entropy-interactive/entropy_surface.html' | relative_url }}" frameborder="0" scrolling="no" height="520px" width="100%" title="3-class entropy surface"></iframe>
</div>

세 로짓이 같은 원점 근처에서 $$H = \log 3$$으로 가장 높고, 어느 한 로짓이 크게 앞서는 방향으로 갈수록 0에 가까워집니다. 엔트로피 최소화는 이 지형에서 가장 가까운 "골짜기", 즉 지금 이기고 있는 클래스 쪽으로 미끄러지는 과정입니다.

## BN 통계 바꿔 끼우기

Tent보다 더 단순한 방법도 있습니다. BN 층이 정규화에 쓰는 평균과 분산을 **테스트 배치의 통계로 바꿔 끼우는 것**입니다<d-cite key="schneider2020improving"></d-cite>. 소스 통계 $$(\mu_s, \sigma_s^2)$$와 타깃 통계 $$(\mu_t, \sigma_t^2)$$를 비율 $$\alpha$$로 섞으면 다음과 같습니다.

$$
\hat\mu = (1-\alpha)\,\mu_s + \alpha\,\mu_t,
\qquad
\hat\sigma^2 = (1-\alpha)\,\sigma_s^2 + \alpha\,\sigma_t^2,
\qquad
\hat{x} = \frac{x - \hat\mu}{\hat\sigma}
$$

다음 층은 정규화된 특징이 대략 $$\mathcal{N}(0, 1)$$을 따른다고 기대하며 학습되었습니다. 타깃 특징 분포를 바꾸고 $$\alpha$$를 움직여서, 정규화된 분포(색칠된 곡선)가 기대 분포(점선)에 얼마나 가까워지는지 보세요.

<figure class="l-body tta-fig" id="fig-bn">
  <div class="tta-controls">
    <label>\(\mu_t\) <input type="range" id="bn-mu" min="-3" max="3" step="0.1" value="1.5"> <output id="bn-mu-val">1.5</output></label>
    <label>\(\sigma_t\) <input type="range" id="bn-sig" min="0.3" max="3" step="0.05" value="2"> <output id="bn-sig-val">2.00</output></label>
    <label>\(\alpha\) <input type="range" id="bn-alpha" min="0" max="1" step="0.01" value="0"> <output id="bn-alpha-val">0.00</output></label>
    <button type="button" data-alpha="0">소스 통계</button>
    <button type="button" data-alpha="1">타깃 통계</button>
  </div>
  <svg id="bn-svg" viewBox="0 0 640 250" role="img" aria-label="정규화된 타깃 특징 분포와 표준정규분포 비교"></svg>
  <div class="tta-readout" id="bn-eq"></div>
  <figcaption>소스 특징은 \(\mathcal{N}(0, 1)\), 타깃 특징은 \(\mathcal{N}(\mu_t, \sigma_t^2)\)라고 둔 1차원 예시입니다. KL은 정규화된 타깃 분포와 \(\mathcal{N}(0,1)\) 사이의 거리입니다.</figcaption>
</figure>

<script>
(function () {
  function init() {
    var svg = document.getElementById("bn-svg");
    var muIn = document.getElementById("bn-mu");
    var sigIn = document.getElementById("bn-sig");
    var aIn = document.getElementById("bn-alpha");
    var typeset = window.ttaTypesetter(document.getElementById("bn-eq"));
    var X0 = -5, X1 = 5, L = 50, R = 610, BASE = 210, TOP = 20;
    function pdf(x, m, s) { return Math.exp(-0.5 * Math.pow((x - m) / s, 2)) / (s * Math.sqrt(2 * Math.PI)); }
    function sx(x) { return L + (x - X0) / (X1 - X0) * (R - L); }
    function curve(m, s, ymax, closed) {
      var n = 240, pts = [];
      for (var i = 0; i <= n; i++) {
        var x = X0 + (X1 - X0) * i / n;
        var y = BASE - pdf(x, m, s) / ymax * (BASE - TOP);
        pts.push(sx(x).toFixed(1) + "," + y.toFixed(1));
      }
      var d = "M" + pts.join(" L");
      if (closed) d += " L" + sx(X1) + "," + BASE + " L" + sx(X0) + "," + BASE + " Z";
      return d;
    }
    function draw() {
      var mu = +muIn.value, sig = +sigIn.value, a = +aIn.value;
      var muHat = a * mu;
      var sHat = Math.sqrt((1 - a) * 1 + a * sig * sig);
      var m = (mu - muHat) / sHat, s = sig / sHat;
      var kl = 0.5 * (s * s + m * m - 1 - 2 * Math.log(s));
      var ymax = Math.max(0.45, 1.08 * pdf(m, m, s));
      var out = "";
      out += '<line class="axis" x1="' + L + '" y1="' + BASE + '" x2="' + R + '" y2="' + BASE + '"/>';
      for (var t = -4; t <= 4; t += 2) {
        out += '<line class="axis" x1="' + sx(t) + '" y1="' + BASE + '" x2="' + sx(t) + '" y2="' + (BASE + 5) + '"/>';
        out += '<text x="' + sx(t) + '" y="' + (BASE + 20) + '" text-anchor="middle" class="muted">' + t + '</text>';
      }
      out += '<path class="dens" d="' + curve(m, s, ymax, true) + '"/>';
      out += '<path class="ref" d="' + curve(0, 1, ymax, false) + '"/>';
      out += '<text x="' + (L + 6) + '" y="' + (TOP + 6) + '" class="muted">점선: N(0, 1)</text>';
      out += '<text x="' + (L + 6) + '" y="' + (TOP + 24) + '" class="muted">색칠: 정규화된 타깃 특징</text>';
      svg.innerHTML = out;
      document.getElementById("bn-mu-val").textContent = mu.toFixed(1);
      document.getElementById("bn-sig-val").textContent = sig.toFixed(2);
      document.getElementById("bn-alpha-val").textContent = a.toFixed(2);
      typeset("\\(\\hat\\mu = " + muHat.toFixed(2) + ",\\; \\hat\\sigma = " + sHat.toFixed(2) +
        "\\;\\Rightarrow\\; \\hat{x} \\sim \\mathcal{N}(" + m.toFixed(2) + ",\\, " + s.toFixed(2) + "^2),\\quad \\mathrm{KL} = " + kl.toFixed(3) + "\\)");
    }
    [muIn, sigIn, aIn].forEach(function (el) { el.addEventListener("input", draw); });
    document.querySelectorAll("#fig-bn button[data-alpha]").forEach(function (b) {
      b.addEventListener("click", function () { aIn.value = b.getAttribute("data-alpha"); draw(); });
    });
    draw();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
</script>

$$\alpha = 1$$이면 평균과 분산이 정확히 맞춰져 KL이 0이 됩니다. 1차원 가우시안이라 당연한 결과지만, 실제 네트워크에서는 배치가 작으면 $$\mu_t, \sigma_t$$ 추정이 흔들리기 때문에 $$\alpha$$를 1보다 작게 두고 소스 통계를 일종의 사전 분포처럼 섞는 것이 도움이 됩니다<d-cite key="schneider2020improving"></d-cite>.

## 정리

- BN 통계 교체는 특징 분포의 **1, 2차 모멘트**를 맞추는 일입니다. 학습이 전혀 필요 없습니다.
- Tent는 여기에 더해 **예측의 확신**을 키우는 방향으로 affine 파라미터를 학습합니다. 강력하지만, 틀린 예측에도 똑같이 확신을 키운다는 점이 연속 적응에서의 오류 누적으로 이어집니다.

## 이 글을 만든 방법

나중에 글을 쓸 때 참고하려고 남겨 둡니다.

{% raw %}

**수식**: 인라인과 디스플레이 모두 `$$`로 감쌉니다. 문단 안에 있으면 인라인, 단독 문단이면 디스플레이입니다. 번호가 필요한 식은 `$$` 대신 `\begin{equation} \label{eq:grad} ... \end{equation}`을 단독 문단으로 쓰고, 본문에서 `$$\eqref{eq:grad}$$`로 참조합니다. HTML 태그 안에서는 인라인 수식에 `\( ... \)`를 씁니다.

**Plotly 그림**: Python에서 HTML로 저장한 뒤 iframe으로 넣습니다.

```python
fig.write_html("assets/html/<post-slug>/figure.html", include_plotlyjs="cdn")
```

```html
<div class="l-page">
  <iframe src="{{ '/assets/html/<post-slug>/figure.html' | relative_url }}"
          frameborder="0" scrolling="no" height="520px" width="100%"></iframe>
</div>
```

**직접 만든 인터랙티브 그림**: Markdown 안에 `<figure>`와 `<script>`를 그대로 씁니다. 몇 가지 규칙을 지키면 배포 과정의 HTML 압축에도 안전합니다.

- 스크립트 안에서는 `//` 한 줄 주석 대신 `/* */`를 쓰고, 문장 끝에 세미콜론을 붙입니다.
- `{{`나 `{%`가 들어가지 않게 합니다. Jekyll이 템플릿 문법으로 읽습니다.
- JS로 수식을 바꿨다면 `MathJax.typesetPromise([el])`로 다시 렌더링합니다. 이 글의 `window.ttaTypesetter`가 MathJax 로딩을 기다렸다가 렌더링해 줍니다.

{% endraw %}
