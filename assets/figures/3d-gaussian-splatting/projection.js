// Figure 6: 실제 투영과 Jacobian 근사를 비교합니다.
// 글에 있는 <figure id="fig-projection">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
//
// 좌표계: 카메라가 원점, z가 깊이, x가 화면의 가로 방향입니다. 중심은 (X, 0, Z)이고 축 방향으로 놓인 Gaussian만 다룹니다.
// 두 투영 모두 z = Z 평면 위의 위치로 나타냅니다. 화면 좌표에 Z/f를 곱한 값이라 거리와 상관없이 같은 배율로 비교할 수 있습니다.
(function () {
  var MARKUP = `
  <div class="gs-presets">
    <button type="button" data-preset="0 4.5 1.2">오차 없음 (σ<sub>z</sub> = 0)</button>
    <button type="button" data-preset="0.4 3 1.2">카메라에 가깝게</button>
    <button type="button" data-preset="0.6 4.5 1.2">깊이 방향으로 길게</button>
    <button type="button" data-preset="0.4 4.5 1.2">처음으로</button>
  </div>
  <div class="gs-panels">
    <div>
      <div class="gs-panel-title">위에서 본 모습</div>
      <svg data-panel="top" viewBox="0 0 320 330" role="img" aria-label="카메라와 Gaussian을 위에서 본 그림. 실제 광선은 카메라로 모이고 근사 광선은 중심을 지나는 광선과 평행합니다.">
        <defs><radialGradient class="gs-body-fill" id="gs-body-gradient"></radialGradient></defs>
        <g data-layer="scene"></g>
        <ellipse class="gs-body" fill="url(#gs-body-gradient)"></ellipse>
        <g data-layer="rays"></g>
      </svg>
    </div>
    <div>
      <div class="gs-panel-title">화면에 맺힌 모습 (확대)</div>
      <svg data-panel="screen" viewBox="0 0 320 170" role="img" aria-label="화면에 투영된 3σ 윤곽선. 실제 투영과 Jacobian 근사를 겹쳐 그렸습니다.">
        <defs><radialGradient class="gs-splat" id="gs-approx-gradient"></radialGradient></defs>
        <rect class="gs-screen" x="1" y="1" width="318" height="168" rx="4"></rect>
        <ellipse data-layer="splat" cx="160" cy="85" fill="url(#gs-approx-gradient)"></ellipse>
        <path class="gs-real" data-layer="real"></path>
        <ellipse class="gs-approx" data-layer="approx" cx="160" cy="85"></ellipse>
        <circle class="gs-center" cx="160" cy="85" r="3"></circle>
      </svg>
      <div class="gs-legend"><span class="gs-real">실제 투영</span><span class="gs-approx">Jacobian 근사</span></div>
      <dl class="gs-readout">
        <dt>σ<sub>z</sub> / Z</dt><dd data-out="ratio"></dd>
        <dt class="gs-readout-head">중심에서 벗어난 거리 (실제 ÷ 근사)</dt>
        <dt>3σ 앞쪽 점</dt><dd data-out="near"></dd>
        <dt>3σ 뒤쪽 점</dt><dd data-out="far"></dd>
      </dl>
    </div>
  </div>
  <div class="gs-controls gs-controls-wide">
    <fieldset>
      <label><span>두께 σ<sub>z</sub></span> <input type="range" min="0" max="0.6" step="0.01" value="0.4"> <output></output></label>
      <label><span>깊이 Z</span> <input type="range" min="3" max="7.5" step="0.05" value="4.5"> <output></output></label>
      <label><span>좌우 X</span> <input type="range" min="-1.8" max="1.8" step="0.05" value="1.2"> <output></output></label>
    </fieldset>
  </div>
  `;

  var A = 1.05; // 가로와 세로 방향의 3σ (σx = σy = 0.35)
  var UNIT = 30,
    CAM = { x: 160, y: 300 }; // 왼쪽 그림의 배율과 카메라 위치
  var ZOOM = 48,
    MID = { x: 160, y: 85 }; // 오른쪽 그림의 배율과 중심

  var fig = document.getElementById("fig-projection");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  function layer(name) {
    return fig.querySelector('[data-layer="' + name + '"]');
  }
  function out(name) {
    return fig.querySelector('[data-out="' + name + '"]');
  }
  var top = fig.querySelector('[data-panel="top"]');
  var body = fig.querySelector(".gs-body");
  var inputs = Array.from(fig.querySelectorAll("input"));

  // 중심에서 3σ까지의 불투명도 exp(-r²/2)를 gradient로 옮깁니다.
  fig.querySelectorAll("radialGradient").forEach(function (gradient) {
    var stops = "";
    for (var i = 0; i <= 24; i++) {
      var r = (i / 24) * 3;
      stops += '<stop offset="' + i / 24 + '" stop-opacity="' + (0.9 * Math.exp((-r * r) / 2)).toFixed(4) + '"/>';
    }
    gradient.innerHTML = stops;
  });

  // 왼쪽 그림에서 (x, z) 위치의 픽셀 좌표입니다.
  function at(x, z) {
    return { x: CAM.x + x * UNIT, y: CAM.y - z * UNIT };
  }
  function line(p, q, cls) {
    return '<line class="' + cls + '" x1="' + p.x + '" y1="' + p.y + '" x2="' + q.x + '" y2="' + q.y + '"/>';
  }
  function dot(p, cls) {
    return '<circle class="' + cls + '" cx="' + p.x + '" cy="' + p.y + '" r="4"/>';
  }

  // 카메라에서 본 3σ 타원체의 윤곽을 이루는 점들입니다. t = 0, π가 위에서 봤을 때의 두 접점입니다.
  // 단위구의 점 q가 윤곽이 되는 조건은 q와 m의 내적이 -1인 것(m = 중심을 각 축의 3σ로 나눈 벡터)입니다.
  function silhouette(X, Z, B, t) {
    var mx = X / A,
      mz = Z / B,
      mm = mx * mx + mz * mz,
      m = Math.sqrt(mm);
    var r = Math.sqrt(1 - 1 / mm),
      c = r * Math.cos(t),
      s = r * Math.sin(t);
    return { x: X + A * (-mx / mm + (c * mz) / m), y: A * s, z: Z + B * (-mz / mm - (c * mx) / m) };
  }

  function draw() {
    var v = inputs.map(function (el) {
      return +el.value;
    });
    var Z = v[1],
      X = v[2],
      B = Math.max(3 * v[0], 1e-6);
    var slope = X / Z; // 중심을 지나는 광선의 기울기
    var half = Math.hypot(A, B * slope); // 근사 윤곽선의 가로 반지름: J Σ Jᵀ의 (1, 1) 성분의 제곱근

    // 왼쪽: 위에서 본 장면
    var c = at(X, Z);
    body.setAttribute("cx", c.x);
    body.setAttribute("cy", c.y);
    body.setAttribute("rx", A * UNIT);
    body.setAttribute("ry", Math.max(B * UNIT, 1.5));
    var side = X > 0 ? -1 : 1;
    layer("scene").innerHTML =
      line(at(0, 0), at(0, 9.8), "gs-guide") +
      line({ x: 0, y: c.y }, { x: 320, y: c.y }, "gs-guide") +
      '<text class="gs-note" x="' +
      (CAM.x + side * 154) +
      '" y="' +
      (c.y - 7) +
      '" text-anchor="' +
      (side < 0 ? "start" : "end") +
      '">깊이 Z</text>';

    var rays = line(at(0, 0), c, "gs-center-ray");
    [-1, 1].forEach(function (sign) {
      // 근사: 중심 광선과 평행하면서 타원체에 접하는 선
      rays += line(at(sign * half, 0), at(slope * (Z + B) + sign * half, Z + B), "gs-approx") + dot(at(X + sign * half, Z), "gs-approx-dot");
    });
    [0, Math.PI].forEach(function (t) {
      // 실제: 카메라에서 나와 타원체에 접하는 선
      var p = silhouette(X, Z, B, t),
        k = p.x / p.z,
        end = Math.max(p.z, Z);
      rays += line(at(0, 0), at(k * end, end), "gs-real") + dot(at(k * Z, Z), "gs-real-dot");
    });
    layer("rays").innerHTML =
      rays +
      dot(c, "gs-center") +
      dot(at(0, 0), "gs-center") +
      '<text class="gs-note" x="' +
      CAM.x +
      '" y="' +
      (CAM.y + 21) +
      '" text-anchor="middle">카메라</text>';

    // 오른쪽: z = Z 평면으로 옮긴 윤곽선
    ["splat", "approx"].forEach(function (name) {
      layer(name).setAttribute("rx", half * ZOOM);
      layer(name).setAttribute("ry", A * ZOOM);
    });
    var d = "";
    for (var i = 0; i < 96; i++) {
      var p = silhouette(X, Z, B, (i / 96) * 2 * Math.PI);
      d += (i ? "L" : "M") + (MID.x + ((Z * p.x) / p.z - X) * ZOOM).toFixed(2) + " " + (MID.y - ((Z * p.y) / p.z) * ZOOM).toFixed(2);
    }
    layer("real").setAttribute("d", d + "Z");

    // 실제 변위 = 근사 변위 × 1 / (1 + Δz / Z)
    out("ratio").textContent = (v[0] / Z).toFixed(3);
    out("near").textContent = (1 / (1 - (3 * v[0]) / Z)).toFixed(2) + "배";
    out("far").textContent = (1 / (1 + (3 * v[0]) / Z)).toFixed(2) + "배";
    inputs.forEach(function (el, k) {
      el.parentNode.querySelector("output").textContent = v[k].toFixed(2);
    });
  }

  function set(values) {
    values.forEach(function (value, k) {
      if (value !== null) inputs[k].value = value;
    });
    draw();
  }

  // 왼쪽 그림의 Gaussian을 끌어서 옮깁니다.
  var grab = null;
  function pointer(e) {
    var box = top.getBoundingClientRect(),
      k = 320 / box.width / UNIT;
    return { x: (e.clientX - box.left) * k, z: -(e.clientY - box.top) * k };
  }
  body.addEventListener("pointerdown", function (e) {
    var p = pointer(e);
    grab = { x: +inputs[2].value - p.x, z: +inputs[1].value - p.z };
    body.setPointerCapture(e.pointerId);
  });
  body.addEventListener("pointermove", function (e) {
    if (!grab) return;
    var p = pointer(e);
    set([null, p.z + grab.z, p.x + grab.x]);
  });
  ["pointerup", "pointercancel"].forEach(function (name) {
    body.addEventListener(name, function () {
      grab = null;
    });
  });

  inputs.forEach(function (el) {
    el.addEventListener("input", draw);
  });
  fig.querySelectorAll("[data-preset]").forEach(function (b) {
    b.addEventListener("click", function () {
      set(b.getAttribute("data-preset").split(" "));
    });
  });
  draw();
})();
