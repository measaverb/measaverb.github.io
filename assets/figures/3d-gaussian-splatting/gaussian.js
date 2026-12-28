// Figure 2: scale과 rotation을 조절하는 3D Gaussian.
// 글에 있는 <figure id="fig-gaussian">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
(function () {
  var MARKUP = `
  <div class="gs-presets">
    <button type="button" data-scale="0.6 0.6 0.6">공</button>
    <button type="button" data-scale="0.9 0.9 0.05">납작하게 (면)</button>
    <button type="button" data-scale="1 0.07 0.07">길쭉하게 (선)</button>
    <button type="button" data-reset>처음으로</button>
  </div>
  <svg class="gs-drag" viewBox="0 0 640 450" tabindex="0" role="img" aria-label="scale과 rotation 슬라이더에 따라 모양이 바뀌는 3D Gaussian. 드래그하거나 방향키를 누르면 보는 방향이 바뀝니다.">
    <defs><radialGradient class="gs-splat" id="gs-splat-gradient"></radialGradient></defs>
    <g data-layer="world"></g>
    <circle data-layer="splat" r="3.5" fill="url(#gs-splat-gradient)"></circle>
    <g data-layer="sigma"></g>
    <g data-layer="ellipsoid"></g>
  </svg>
  <div class="gs-controls">
    <fieldset>
      <legend>Scale</legend>
      <label class="a0"><span>s₁</span> <input type="range" data-param="scale" min="0.05" max="1" step="0.01" value="0.95"> <output></output></label>
      <label class="a1"><span>s₂</span> <input type="range" data-param="scale" min="0.05" max="1" step="0.01" value="0.5"> <output></output></label>
      <label class="a2"><span>s₃</span> <input type="range" data-param="scale" min="0.05" max="1" step="0.01" value="0.25"> <output></output></label>
    </fieldset>
    <fieldset>
      <legend>Rotation</legend>
      <label class="a0"><span>x축</span> <input type="range" data-param="rotation" min="-180" max="180" step="1" value="20"> <output></output></label>
      <label class="a1"><span>y축</span> <input type="range" data-param="rotation" min="-180" max="180" step="1" value="0"> <output></output></label>
      <label class="a2"><span>z축</span> <input type="range" data-param="rotation" min="-180" max="180" step="1" value="30"> <output></output></label>
    </fieldset>
  </div>
  `;

  var UNIT = 72,
    CX = 320,
    CY = 225; // scale 1에 해당하는 픽셀 수(최대 scale의 3σ가 화면에 들어오는 크기), 화면 중심
  var VIEW0 = [-0.5, 0.35]; // 처음 보는 방향: 좌우, 위아래 (radian)

  function mul(A, B) {
    return A.map(function (row) {
      return [0, 1, 2].map(function (j) {
        return row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j];
      });
    });
  }
  function rotX(a) {
    var c = Math.cos(a),
      s = Math.sin(a);
    return [
      [1, 0, 0],
      [0, c, -s],
      [0, s, c],
    ];
  }
  function rotY(a) {
    var c = Math.cos(a),
      s = Math.sin(a);
    return [
      [c, 0, s],
      [0, 1, 0],
      [-s, 0, c],
    ];
  }
  function rotZ(a) {
    var c = Math.cos(a),
      s = Math.sin(a);
    return [
      [c, -s, 0],
      [s, c, 0],
      [0, 0, 1],
    ];
  }
  // 행렬 M의 k번째 열에 길이를 곱해 화면 좌표로 바꿉니다. z는 보는 사람 쪽이 양수인 깊이입니다.
  function column(M, k, len) {
    return { x: M[0][k] * len * UNIT, y: -M[1][k] * len * UNIT, z: M[2][k] * len * UNIT };
  }

  var fig = document.getElementById("fig-gaussian");
  fig.insertAdjacentHTML("afterbegin", MARKUP);
  var svg = fig.querySelector("svg");
  var world = fig.querySelector('[data-layer="world"]');
  var splat = fig.querySelector('[data-layer="splat"]');
  var sigma = fig.querySelector('[data-layer="sigma"]');
  var ellipsoid = fig.querySelector('[data-layer="ellipsoid"]');
  var scaleIn = Array.from(fig.querySelectorAll('[data-param="scale"]'));
  var rotIn = Array.from(fig.querySelectorAll('[data-param="rotation"]'));
  var view = VIEW0.slice();

  // 반지름 r(σ 단위)에서의 불투명도 exp(-r²/2)를 gradient로 옮깁니다.
  var stops = "";
  for (var i = 0; i <= 28; i++) {
    var r = (i / 28) * 3.5;
    stops += '<stop offset="' + i / 28 + '" stop-opacity="' + (0.9 * Math.exp((-r * r) / 2)).toFixed(4) + '"/>';
  }
  fig.querySelector("radialGradient").innerHTML = stops;

  function text(at, str, cls) {
    return '<text class="' + cls + '" x="' + at.x.toFixed(1) + '" y="' + (at.y + 5).toFixed(1) + '" text-anchor="middle">' + str + "</text>";
  }
  // 축 끝 p에서 바깥쪽으로 gap만큼 떨어진 글자 위치입니다.
  function beyond(p, gap) {
    var n = Math.hypot(p.x, p.y),
      ux = n > 1 ? p.x / n : 0.7,
      uy = n > 1 ? p.y / n : -0.7;
    return { x: CX + p.x + ux * gap, y: CY + p.y + uy * gap };
  }
  // 중심에서 p까지 잇는 선입니다.
  function line(p, cls) {
    return '<line class="' + cls + '" x1="' + CX + '" y1="' + CY + '" x2="' + (CX + p.x) + '" y2="' + (CY + p.y) + '"/>';
  }
  // 축 u, v로 만든 타원의 절반을 그립니다. 가운데 각도가 t0이면 앞쪽, t0 + π이면 뒤쪽입니다.
  function halfEllipse(u, v, t0, cls) {
    var pts = [];
    for (var k = 0; k <= 32; k++) {
      var t = t0 + (k / 32 - 0.5) * Math.PI,
        c = Math.cos(t),
        s = Math.sin(t);
      pts.push((CX + c * u.x + s * v.x).toFixed(1) + "," + (CY + c * u.y + s * v.y).toFixed(1));
    }
    return '<polyline class="gs-wire ' + cls + '" points="' + pts.join(" ") + '"/>';
  }

  function draw() {
    var s = scaleIn.map(function (el) {
      return +el.value;
    });
    var deg = rotIn.map(function (el) {
      return +el.value;
    });
    var a = deg.map(function (d) {
      return (d * Math.PI) / 180;
    });
    var R = mul(rotZ(a[2]), mul(rotY(a[1]), rotX(a[0])));
    var V = mul(rotX(view[1]), rotY(view[0]));
    var VR = mul(V, R);

    var axisLabels = []; // 축 이름의 위치. 아래에서 σ 이름이 겹치지 않게 하는 데 씁니다.

    // x, y, z축. s₁, s₂, s₃는 이 축들을 R로 회전한 방향이므로 같은 색(a0, a1, a2)을 씁니다. 음수 쪽은 흐리게 그립니다.
    world.innerHTML = [0, 1, 2]
      .map(function (k) {
        var p = column(V, k, 2.7),
          at = beyond(p, 13);
        axisLabels.push(at);
        return (
          '<g class="a' +
          k +
          '">' +
          line({ x: -p.x, y: -p.y }, "gs-world negative") +
          line(p, "gs-world") +
          text(at, "xyz"[k], "gs-axis-label") +
          "</g>"
        );
      })
      .join("");

    // 직교 투영에서는 투영된 covariance가 u uᵀ의 합과 정확히 같습니다. 이를 L Lᵀ로 나눠 단위원에 L을 적용합니다.
    var u = [0, 1, 2].map(function (k) {
      return column(VR, k, s[k]);
    });
    var xx = 0,
      xy = 0,
      yy = 0;
    u.forEach(function (p) {
      xx += p.x * p.x;
      xy += p.x * p.y;
      yy += p.y * p.y;
    });
    var l11 = Math.sqrt(xx),
      l21 = xy / l11,
      l22 = Math.sqrt(Math.max(yy - l21 * l21, 0));
    var transform = "matrix(" + [l11, l21, 0, l22, CX, CY].join(" ") + ")";
    splat.setAttribute("transform", transform);

    // 같은 변환을 반지름 n인 원에 적용하면 nσ 타원체의 윤곽선입니다.
    // 이름은 오른쪽 아래에 붙이되, 축 이름과 겹치면 다른 대각선 방향 중 하나로 옮깁니다.
    u.forEach(function (p) {
      axisLabels.push(beyond(p, 19));
    });
    sigma.innerHTML = [1, 3]
      .map(function (n) {
        var best = null;
        [
          [1, 1],
          [-1, -1],
          [1, -1],
          [-1, 1],
        ].forEach(function (d) {
          if (best && best.room > 26) return;
          var ex = xx * d[0] + xy * d[1],
            ey = xy * d[0] + yy * d[1],
            en = Math.sqrt(ex * d[0] + ey * d[1]);
          var at = { x: CX + (n * ex) / en + 13 * d[0], y: CY + (n * ey) / en + 10 * d[1] };
          at.y = Math.max(12, Math.min(2 * CY - 12, at.y));
          at.room = Math.min.apply(
            null,
            axisLabels.map(function (q) {
              return Math.hypot(q.x - at.x, q.y - at.y);
            })
          );
          if (!best || at.room > best.room) best = at;
        });
        return '<circle class="gs-sigma" r="' + n + '" transform="' + transform + '"/>' + text(best, n + "σ", "gs-sigma-label");
      })
      .join("");

    var back = "",
      front = "";
    [
      [0, 1],
      [1, 2],
      [2, 0],
    ].forEach(function (pair) {
      var p = u[pair[0]],
        q = u[pair[1]],
        t0 = Math.atan2(q.z, p.z);
      back += halfEllipse(p, q, t0 + Math.PI, "back");
      front += halfEllipse(p, q, t0, "front");
    });
    // 먼 축부터 그려서 가까운 축이 위에 오게 합니다.
    ellipsoid.innerHTML =
      back +
      front +
      [0, 1, 2]
        .sort(function (i, j) {
          return u[i].z - u[j].z;
        })
        .map(function (k) {
          var p = u[k];
          return (
            '<g class="a' +
            k +
            '">' +
            line(p, "gs-axis-casing") +
            line(p, "gs-axis") +
            '<circle class="gs-axis-tip" r="5" cx="' +
            (CX + p.x) +
            '" cy="' +
            (CY + p.y) +
            '"/>' +
            text(beyond(p, 19), "s" + "₁₂₃"[k], "gs-axis-label") +
            "</g>"
          );
        })
        .join("");

    scaleIn.forEach(function (el, k) {
      el.parentNode.querySelector("output").textContent = s[k].toFixed(2);
    });
    rotIn.forEach(function (el, k) {
      el.parentNode.querySelector("output").textContent = deg[k] + "°";
    });
  }

  function turn(dx, dy) {
    view[0] += dx;
    view[1] = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, view[1] + dy));
    draw();
  }
  var last = null;
  svg.addEventListener("pointerdown", function (e) {
    last = [e.clientX, e.clientY];
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener("pointermove", function (e) {
    if (!last) return;
    turn((e.clientX - last[0]) * 0.01, (e.clientY - last[1]) * 0.01);
    last = [e.clientX, e.clientY];
  });
  ["pointerup", "pointercancel"].forEach(function (name) {
    svg.addEventListener(name, function () {
      last = null;
    });
  });
  svg.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (!step) return;
    e.preventDefault();
    turn(step[0], step[1]);
  });

  scaleIn.concat(rotIn).forEach(function (el) {
    el.addEventListener("input", draw);
  });
  fig.querySelectorAll("[data-scale]").forEach(function (b) {
    b.addEventListener("click", function () {
      b.getAttribute("data-scale")
        .split(" ")
        .forEach(function (v, k) {
          scaleIn[k].value = v;
        });
      draw();
    });
  });
  fig.querySelector("[data-reset]").addEventListener("click", function () {
    scaleIn.concat(rotIn).forEach(function (el) {
      el.value = el.defaultValue;
    });
    view = VIEW0.slice();
    draw();
  });
  draw();
})();
