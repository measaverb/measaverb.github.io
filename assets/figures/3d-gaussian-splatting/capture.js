// Figure 1: 직접 촬영하고 학습한 장면을 WebGL2로 그립니다.
// 글에 있는 <figure id="fig-capture" data-src="…/tumbler.bin">의 캡션 위에 그림과 조작 버튼을 채워 넣습니다.
//
// 데이터가 몇 MB라서 버튼을 눌러야 내려받습니다. 그 전에는 미리 그려 둔 이미지(tumbler.webp)를 보여 줍니다.
// 그리는 순서는 본문과 같습니다. covariance를 Jacobian으로 화면에 옮기고, 중심의 깊이로 정렬해 겹쳐 칠합니다.
// Tile로 나누는 대신 Gaussian마다 사각형을 하나씩 그리고, GPU의 blending을 쓰기 위해 먼 것부터 칠합니다.
(function () {
  var fig = document.getElementById("fig-capture");
  var SRC = fig.getAttribute("data-src");
  var MARKUP = `
  <div class="gs-presets" role="group" aria-label="보기 방식">
    <button type="button" data-mode="0" aria-pressed="true" disabled>렌더링</button>
    <button type="button" data-mode="1" aria-pressed="false" disabled>타원체</button>
    <button type="button" data-mode="2" aria-pressed="false" disabled>중심점</button>
    <button type="button" data-reset disabled>처음으로</button>
  </div>
  <div class="gs-capture">
    <img alt="Double A 종이 상자 위에 놓인 회색 텀블러를 3D Gaussian Splatting으로 렌더링한 모습">
    <canvas class="gs-drag" hidden tabindex="0" role="img" aria-label="3D Gaussian으로 그린 텀블러와 종이 상자. 드래그하거나 방향키를 누르면 보는 방향이 바뀌고, 물체를 누르면 그곳을 확대합니다."></canvas>
    <button type="button" class="gs-capture-load"></button>
  </div>
  <div class="gs-controls">
    <label><span>확대</span> <input type="range" data-zoom min="1" max="8" step="0.05" value="1" disabled> <output>1.0배</output></label>
  </div>
  `;

  var FOV = (33 * Math.PI) / 180,
    FAR = 9.5; // 세로 시야각, 확대하지 않았을 때 카메라와 물체의 거리
  var VIEW0 = [250, 18],
    LOW = 3,
    HIGH = 65; // 처음 보는 방향(도), 촬영하지 않은 아래쪽과 꼭대기를 막는 각도 제한
  var AIM = [0, 0, 1.6],
    BODY = [0, 0, 2.75]; // 바라보는 점: 확대하지 않았을 때, 확대했을 때(텀블러의 몸통)
  var TEX = 2048; // 텍스처의 가로 크기. Gaussian 하나가 texel 두 개를 씁니다.

  // 파일에는 값을 8비트나 16비트 정수로 줄여 담았습니다. 여기서 원래 범위로 되돌립니다.
  var VERTEX = `#version 300 es
  precision highp float;
  precision highp usampler2D;
  uniform usampler2D data;
  uniform vec3 origin, extent, eye;
  uniform vec4 range;    // log scale의 최솟값과 폭, 방향에 따른 색의 최댓값, 픽셀 배율
  uniform mat3 view;     // 행: 화면의 오른쪽, 아래쪽, 앞쪽
  uniform vec2 screen;
  uniform float focal;
  uniform int mode;
  in vec2 corner;
  in uint index;
  out vec2 at;
  out vec4 tint;

  // 정수 하나에 담긴 8비트 값 네 개를 0~1로 꺼냅니다.
  vec4 bytes(uint v) { return vec4(uvec4(v, v >> 8, v >> 16, v >> 24) & 255u) / 255.0; }

  void main() {
    ivec2 cell = ivec2(int(index % ${TEX / 2}u) * 2, int(index / ${TEX / 2}u));
    uvec4 a = texelFetch(data, cell, 0), b = texelFetch(data, cell + ivec2(1, 0), 0);
    vec2 xy = unpackUnorm2x16(a.x);
    vec4 za = bytes(a.y);
    vec3 mean = origin + extent * vec3(xy, unpackUnorm2x16(a.y).x);
    float opacity = za.w;
    vec4 q = normalize(bytes(a.z) * 255.0 - 127.5);
    vec4 sb = bytes(a.w);
    vec3 s = exp(range.x + range.y * sb.xyz);
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);

    vec3 p = (mean - eye) * view;
    if (p.z < 0.2) return;
    if (mode == 1 && opacity < 0.2) return;

    // Σ = R S Sᵀ Rᵀ를 화면으로 옮깁니다: Σ₂D = J W Σ Wᵀ Jᵀ. M = J W R S이면 Σ₂D = M Mᵀ입니다.
    mat3 R = mat3(
      1.0 - 2.0 * (q.z * q.z + q.w * q.w), 2.0 * (q.y * q.z + q.x * q.w), 2.0 * (q.y * q.w - q.x * q.z),
      2.0 * (q.y * q.z - q.x * q.w), 1.0 - 2.0 * (q.y * q.y + q.w * q.w), 2.0 * (q.z * q.w + q.x * q.y),
      2.0 * (q.y * q.w + q.x * q.z), 2.0 * (q.z * q.w - q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z));
    mat3 A = transpose(view) * R;
    vec2 m[3];
    for (int k = 0; k < 3; k++) m[k] = focal / p.z * (A[k].xy - p.xy / p.z * A[k].z) * s[k];
    float xx = m[0].x * m[0].x + m[1].x * m[1].x + m[2].x * m[2].x;
    float yy = m[0].y * m[0].y + m[1].y * m[1].y + m[2].y * m[2].y;
    float cxy = m[0].x * m[0].y + m[1].x * m[1].y + m[2].x * m[2].y;

    // 고유값과 고유벡터로 타원의 두 축을 구합니다.
    float mid = (xx + yy) / 2.0, gap = length(vec2((xx - yy) / 2.0, cxy));
    float l1 = mid + gap, l2 = max(mid - gap, 0.0);
    vec2 e = gap < 1e-9 ? vec2(1.0, 0.0) : normalize(abs(cxy) > 1e-9 ? vec2(l1 - yy, cxy) : (xx > yy ? vec2(1.0, 0.0) : vec2(0.0, 1.0)));
    vec2 r1 = e * sqrt(l1), r2 = vec2(-e.y, e.x) * sqrt(l2);
    float reach = 3.0;
    if (mode == 1) { // 1σ 타원체. 너무 얇으면 사라지므로 화면에서 반 픽셀은 남깁니다.
      reach = 1.0;
      r1 = e * max(sqrt(l1), 0.5);
      r2 = vec2(-e.y, e.x) * max(sqrt(l2), 0.5);
    } else if (mode == 2) {
      reach = 1.0;
      r1 = vec2(range.w * 0.7, 0.0);
      r2 = vec2(0.0, range.w * 0.7);
    }

    vec2 c = focal * p.xy / p.z + corner.x * reach * r1 + corner.y * reach * r2;
    gl_Position = vec4(c.x / screen.x * 2.0, -c.y / screen.y * 2.0, 0.0, 1.0);
    at = corner * reach;

    // 색 = 기본색 + 보는 방향과 1차 SH 계수의 내적
    vec4 base = bytes(b.x), v0 = bytes(b.y), v1 = bytes(b.z);
    vec3 dir = normalize(mean - eye);
    vec3 sheen = (vec3(dot(v0.xyz, dir), dot(vec3(v0.w, v1.xy), dir), dot(vec3(v1.zw, sb.w), dir)) * 255.0 - 127.0 * (dir.x + dir.y + dir.z)) / 127.0;
    tint = vec4(max(base.rgb * 1.5 - 0.25 + range.z * sheen, 0.0), opacity);
  }`;

  var FRAGMENT = `#version 300 es
  precision highp float;
  precision highp int;
  uniform int mode;
  in vec2 at;
  in vec4 tint;
  out vec4 color;
  void main() {
    float d = dot(at, at);
    if (mode == 0) {
      float alpha = min(0.99, tint.a * exp(-0.5 * d));
      if (d > 9.0 || alpha < 1.0 / 255.0) discard;
      color = vec4(min(tint.rgb, 1.0) * alpha, alpha);
    } else {
      if (d > 1.0) discard;
      float light = mode == 1 ? 0.55 + 0.5 * sqrt(1.0 - d) : 1.0; // 가장자리를 어둡게 해서 둥글게 보이게 합니다.
      color = vec4(min(tint.rgb * light, 1.0), 1.0);
    }
  }`;

  fig.insertAdjacentHTML("afterbegin", MARKUP);
  var box = fig.querySelector(".gs-capture"),
    canvas = box.querySelector("canvas"),
    still = box.querySelector("img"),
    load = box.querySelector(".gs-capture-load");
  var zoom = fig.querySelector("[data-zoom]"),
    modes = Array.from(fig.querySelectorAll("[data-mode]")),
    reset = fig.querySelector("[data-reset]");
  var LABEL = "3D로 보기 (" + fig.getAttribute("data-size") + ")";
  still.src = fig.getAttribute("data-still");
  load.textContent = LABEL;

  var gl,
    at,
    scene,
    mode = 0,
    view = VIEW0.slice(),
    target = BODY,
    sorted = null,
    waiting = false;

  function compile(type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  // 파일 구조: 개수(uint32), 범위 9개(float32), 그다음 종류별 배열. 위치만 16비트이고 나머지는 8비트입니다.
  function parse(buffer) {
    var n = new Uint32Array(buffer, 0, 1)[0],
      head = new Float32Array(buffer, 4, 9),
      start = 40;
    var position = new Uint16Array(buffer, start, n * 3),
      bytes = new Uint8Array(buffer, start + n * 6);
    if (bytes.length !== n * 20) throw new Error("데이터 크기가 맞지 않습니다.");
    var rows = Math.ceil(n / (TEX / 2)),
      texels = new Uint8Array(TEX * rows * 16),
      words = new Uint16Array(texels.buffer);
    var xyz = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var o = i * 32;
      for (var k = 0; k < 3; k++) {
        words[o / 2 + k] = position[i * 3 + k];
        xyz[i * 3 + k] = head[k] + (head[3 + k] * position[i * 3 + k]) / 65535;
        texels[o + 12 + k] = bytes[n * 5 + i * 3 + k]; // log scale
        texels[o + 16 + k] = bytes[n * 8 + i * 3 + k]; // 기본색
      }
      texels[o + 7] = bytes[i]; // opacity
      for (k = 0; k < 4; k++) texels[o + 8 + k] = bytes[n + i * 4 + k]; // quaternion
      for (k = 0; k < 8; k++) texels[o + 20 + k] = bytes[n * 11 + i * 9 + k]; // 방향에 따른 색
      texels[o + 15] = bytes[n * 11 + i * 9 + 8];
    }
    return {
      n: n,
      head: head,
      opacity: bytes.subarray(0, n),
      rows: rows,
      texels: new Uint32Array(texels.buffer),
      xyz: xyz,
      depth: new Uint16Array(n),
      order: new Uint32Array(n),
    };
  }

  // GPU에 프로그램과 데이터를 올립니다. Context를 잃었다가 되찾았을 때도 다시 부릅니다.
  function setup() {
    var program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    at = {};
    ["data", "origin", "extent", "eye", "range", "view", "screen", "focal", "mode"].forEach(function (name) {
      at[name] = gl.getUniformLocation(program, name);
    });

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, TEX, scene.rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, scene.texels);

    var corner = gl.getAttribLocation(program, "corner"),
      index = gl.getAttribLocation(program, "index");
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, scene.order.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribIPointer(index, 1, gl.UNSIGNED_INT, 0, 0);
    gl.vertexAttribDivisor(index, 1);

    var h = scene.head;
    gl.uniform1i(at.data, 0);
    gl.uniform3f(at.origin, h[0], h[1], h[2]);
    gl.uniform3f(at.extent, h[3], h[4], h[5]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    sorted = null;
  }

  // 중심의 깊이를 16비트로 줄여 counting sort로 정렬합니다. 먼 것이 앞에 옵니다.
  var counts = new Uint32Array(65537);
  function sort(f) {
    var n = scene.n,
      p = scene.xyz,
      depth = scene.depth,
      lo = Infinity,
      hi = -Infinity,
      i,
      z;
    for (i = 0; i < n; i++) {
      z = f[0] * p[i * 3] + f[1] * p[i * 3 + 1] + f[2] * p[i * 3 + 2];
      if (z < lo) lo = z;
      if (z > hi) hi = z;
    }
    var scale = 65535 / (hi - lo || 1);
    counts.fill(0);
    for (i = 0; i < n; i++) {
      z = f[0] * p[i * 3] + f[1] * p[i * 3 + 1] + f[2] * p[i * 3 + 2];
      depth[i] = (hi - z) * scale;
      counts[depth[i] + 1]++;
    }
    for (i = 0; i < 65536; i++) counts[i + 1] += counts[i];
    for (i = 0; i < n; i++) scene.order[counts[depth[i]]++] = i;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, scene.order);
    sorted = f;
  }

  // 지금 시점의 앞쪽 f, 오른쪽 r, 아래쪽 d와 카메라의 위치입니다. 확대할수록 바라보는 점이 target으로 옮겨 갑니다.
  function camera() {
    var a = (view[0] * Math.PI) / 180,
      e = (view[1] * Math.PI) / 180,
      t = 1 - 1 / +zoom.value;
    var f = [-Math.cos(e) * Math.cos(a), -Math.cos(e) * Math.sin(a), -Math.sin(e)],
      r = [-Math.sin(a), Math.cos(a), 0];
    return {
      f: f,
      r: r,
      d: [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]],
      eye: AIM.map(function (x, k) {
        return x + (target[k] - x) * t - f[k] * FAR;
      }),
      focal: +zoom.value / 2 / Math.tan(FOV / 2), // 화면 높이를 1로 봤을 때의 초점 거리
    };
  }

  function draw() {
    waiting = false;
    if (!scene || gl.isContextLost()) return;
    var ratio = Math.min(2, window.devicePixelRatio || 1),
      c = camera(),
      f = c.f;
    var W = Math.max(1, Math.round(canvas.clientWidth * ratio)),
      H = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    if (!sorted || f[0] * sorted[0] + f[1] * sorted[1] + f[2] * sorted[2] < 0.99999) sort(f);

    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix3fv(at.view, false, c.r.concat(c.d, f));
    gl.uniform3fv(at.eye, c.eye);
    gl.uniform2f(at.screen, W, H);
    gl.uniform1f(at.focal, H * c.focal);
    gl.uniform4f(at.range, scene.head[6], scene.head[7], scene.head[8], ratio);
    gl.uniform1i(at.mode, mode);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.n);
  }
  function redraw() {
    if (!waiting) {
      waiting = true;
      requestAnimationFrame(draw);
    }
  }

  function fail(text) {
    load.disabled = false;
    load.textContent = text;
  }

  load.addEventListener("click", function () {
    gl = gl || canvas.getContext("webgl2", { antialias: false, depth: false, premultipliedAlpha: true });
    if (!gl) {
      load.disabled = true;
      load.textContent = "이 브라우저에서는 3D로 볼 수 없습니다";
      return;
    }
    load.disabled = true;
    load.textContent = "불러오는 중";
    fetch(SRC)
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.arrayBuffer();
      })
      .then(function (buffer) {
        scene = parse(buffer);
        setup();
        canvas.hidden = false;
        still.hidden = load.hidden = true;
        modes.concat(reset, zoom).forEach(function (el) {
          el.disabled = false;
        });
        draw();
        canvas.focus({ preventScroll: true });
        new ResizeObserver(redraw).observe(canvas);
      })
      .catch(function () {
        scene = null;
        fail("불러오지 못했습니다. 다시 시도하기");
      });
  });
  canvas.addEventListener("webglcontextlost", function (e) {
    e.preventDefault();
  });
  canvas.addEventListener("webglcontextrestored", function () {
    setup();
    redraw();
  });

  function turn(dx, dy) {
    view[0] -= dx;
    view[1] = Math.max(LOW, Math.min(HIGH, view[1] + dy));
    redraw();
  }
  // 누른 곳에 보이는 Gaussian 가운데 가장 가까운 것을 찾아 그 자리를 확대합니다.
  function focus(e) {
    var rect = canvas.getBoundingClientRect(),
      c = camera(),
      k = c.focal * rect.height,
      p = scene.xyz,
      best = Infinity,
      found = -1;
    var x = e.clientX - rect.left - rect.width / 2,
      y = e.clientY - rect.top - rect.height / 2;
    for (var i = 0; i < scene.n; i++) {
      if (scene.opacity[i] < 128) continue;
      var u = p[i * 3] - c.eye[0],
        v = p[i * 3 + 1] - c.eye[1],
        w = p[i * 3 + 2] - c.eye[2];
      var z = u * c.f[0] + v * c.f[1] + w * c.f[2];
      if (z < 0.2 || z >= best) continue;
      if (Math.hypot((k * (u * c.r[0] + v * c.r[1] + w * c.r[2])) / z - x, (k * (u * c.d[0] + v * c.d[1] + w * c.d[2])) / z - y) < 8) {
        best = z;
        found = i;
      }
    }
    if (found < 0) return;
    target = [p[found * 3], p[found * 3 + 1], p[found * 3 + 2]];
    zoom.value = Math.max(4, +zoom.value);
    showZoom();
    redraw();
  }
  var last = null,
    moved = 0;
  canvas.addEventListener("pointerdown", function (e) {
    last = [e.clientX, e.clientY];
    moved = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!last) return;
    var slow = 0.4 / Math.sqrt(+zoom.value),
      dx = e.clientX - last[0],
      dy = e.clientY - last[1];
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 4) return; // 누르다가 조금 흔들린 것은 드래그로 보지 않습니다.
    turn(dx * slow, dy * slow);
    last = [e.clientX, e.clientY];
  });
  canvas.addEventListener("pointerup", function (e) {
    if (last && moved < 4) focus(e);
    last = null;
  });
  canvas.addEventListener("pointercancel", function () {
    last = null;
  });
  canvas.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault();
    turn(step[0], step[1]);
  });

  function setMode(m) {
    mode = m;
    modes.forEach(function (b) {
      b.setAttribute("aria-pressed", String(+b.getAttribute("data-mode") === m));
    });
    redraw();
  }
  modes.forEach(function (b) {
    b.addEventListener("click", function () {
      setMode(+b.getAttribute("data-mode"));
    });
  });
  function showZoom() {
    zoom.parentNode.querySelector("output").textContent = (+zoom.value).toFixed(1) + "배";
  }
  zoom.addEventListener("input", function () {
    showZoom();
    redraw();
  });
  reset.addEventListener("click", function () {
    view = VIEW0.slice();
    target = BODY;
    zoom.value = 1;
    showZoom();
    setMode(0);
  });
})();
