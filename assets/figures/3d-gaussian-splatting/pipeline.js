// Figure 4: 3DGS의 학습 파이프라인 다이어그램입니다.
// 글에 있는 <figure id="fig-pipeline">의 캡션 위에 그림을 채워 넣습니다.
//
// 데이터는 그림으로, 연산은 색 블록으로 나타냅니다. 사진, SfM 점, Gaussian, 렌더링 이미지는 모두 같은 나무 한 그루입니다.
// 넓은 화면용(wide)과 휴대폰용(narrow) 배치를 모두 그리고, figures.css가 화면 폭에 맞는 쪽만 보여 줍니다.
(function () {
  // 나무를 이루는 Gaussian: [x, y, 가로 반지름, 세로 반지름, 각도, 색]
  var TREE = [
    [-20, 20, 16, 5, -4, "#9ccfa0"],
    [22, 21, 17, 5, 4, "#a9d8ab"],
    [2, 22, 18, 5, 0, "#8ac391"],
    [0, 10, 3, 10, 0, "#a9795b"],
    [2, 5, 2.5, 6, 25, "#8c6248"],
    [0, -3, 14, 7, 0, "#3f8e5b"],
    [-10, -5, 8, 6, 40, "#7cc690"],
    [11, -5, 8, 6, -35, "#57ac74"],
    [-5, -12, 11, 7, -20, "#4fa36b"],
    [6, -13, 10, 7, 25, "#6dbb82"],
    [26, -17, 5, 5, 0, "#fbc05a"],
  ];

  function ellipse(e, extra) {
    return (
      '<ellipse cx="' +
      e[0] +
      '" cy="' +
      e[1] +
      '" rx="' +
      e[2] +
      '" ry="' +
      e[3] +
      '" transform="rotate(' +
      e[4] +
      " " +
      e[0] +
      " " +
      e[1] +
      ')" fill="' +
      e[5] +
      '"' +
      extra +
      "/>"
    );
  }
  // 72 × 54 크기의 액자입니다. id는 넓은 화면용과 휴대폰용 그림의 정의를 구분합니다.
  function frame(id, inside) {
    return (
      '<g class="gs-photo"><rect x="-36" y="-27" width="72" height="54" rx="5" fill="url(#gs-sky-' +
      id +
      ')"/><g clip-path="url(#gs-frame-' +
      id +
      ')">' +
      inside +
      "</g></g>"
    );
  }
  function photo(id) {
    return frame(
      id,
      '<circle cx="26" cy="-17" r="5" fill="#fbc05a"/><path d="M-36 19Q-16 12 4 18T36 17V27H-36z" fill="#9ccfa0"/>' +
        '<path d="M-2 0H3L4 19H-3z" fill="#a9795b"/><circle cx="-9" cy="-4" r="8" fill="#4fa36b"/><circle cx="10" cy="-4" r="8" fill="#3f8e5b"/><circle cx="0" cy="-11" r="10" fill="#6dbb82"/><circle cx="1" cy="-3" r="7" fill="#57ac74"/>'
    );
  }
  // 카메라의 시야를 나타내는 사각뿔
  function frustum(x, y, angle, flip, color) {
    return (
      '<g transform="translate(' +
      x +
      " " +
      y +
      ") scale(" +
      (flip ? -1 : 1) +
      " 1) rotate(" +
      angle +
      ')" stroke="' +
      color +
      '" fill="none" stroke-width="1.4" stroke-linejoin="round">' +
      '<path d="M15 -10L21 -6V11L15 7z" fill="' +
      color +
      '" fill-opacity="0.22"/><path d="M0 0L15 -10M0 0L21 -6M0 0L21 11M0 0L15 7"/></g>'
    );
  }

  // 데이터: [이름, 그림을 그리는 함수]. 그림의 가운데가 (0, 0)입니다.
  var DATA = {
    photos: [
      "여러 장의 사진",
      function (id) {
        return (
          '<g transform="translate(-9 -8)" opacity="0.45">' +
          photo(id) +
          '</g><g transform="translate(-2 -2)" opacity="0.7">' +
          photo(id) +
          '</g><g transform="translate(5 4)">' +
          photo(id) +
          "</g>"
        );
      },
    ],
    poses: [
      "카메라 포즈",
      function () {
        return (
          '<g transform="scale(0.62)">' +
          TREE.slice(3, 10)
            .map(function (e) {
              return ellipse(e, ' opacity="0.8"');
            })
            .join("") +
          "</g>" +
          frustum(-48, -16, 18, false, "#4a86e8") +
          frustum(-42, 19, -22, false, "#8b6fd8") +
          frustum(48, -2, 0, true, "#e8804a")
        );
      },
    ],
    points: [
      "SfM 점",
      function () {
        return TREE.map(function (e) {
          var n = Math.max(4, Math.round((e[2] * e[3]) / 11)),
            a = (e[4] * Math.PI) / 180,
            dots = "";
          for (var i = 0; i < n; i++) {
            var r = Math.sqrt((i + 0.5) / n),
              u = e[2] * r * Math.cos(2.4 * i),
              v = e[3] * r * Math.sin(2.4 * i);
            dots +=
              '<circle cx="' +
              (e[0] + u * Math.cos(a) - v * Math.sin(a)).toFixed(1) +
              '" cy="' +
              (e[1] + u * Math.sin(a) + v * Math.cos(a)).toFixed(1) +
              '" r="1.35" fill="' +
              e[5] +
              '"/>';
          }
          return dots;
        }).join("");
      },
    ],
    gaussians: [
      "Gaussian 집합",
      function () {
        return (
          '<g transform="scale(1.15)">' +
          TREE.map(function (e) {
            return ellipse(e, ' fill-opacity="0.6" stroke="' + e[5] + '" stroke-width="0.9"');
          }).join("") +
          "</g>"
        );
      },
    ],
    image: [
      "렌더링 이미지",
      function (id) {
        return frame(
          id,
          '<g filter="url(#gs-soft-' +
            id +
            ')">' +
            TREE.map(function (e) {
              return ellipse(e, ' opacity="0.92"');
            }).join("") +
            "</g>"
        );
      },
    ],
  };
  // 연산: [이름, 설명, 너비]
  var OPS = {
    colmap: ["COLMAP", "Structure from Motion", 130],
    raster: ["Tile rasteriser", "투영 + 합성", 118],
    loss: ["Loss", "L1 + D-SSIM", 104],
    densify: ["Densification", "clone, split, prune", 132],
  };

  // at: 가운데 위치. panels: 배경판. flows: [종류, 꺾이는 점들]. notes: [종류, x, y, 글, 정렬].
  var LAYOUTS = {
    wide: {
      size: [640, 462],
      panels: [
        ["", 0, 0, 640, 150],
        ["gs-group", 330, 14, 298, 124],
        ["", 0, 196, 640, 184],
      ],
      at: {
        photos: [80, 76],
        colmap: [238, 76],
        poses: [405, 72],
        points: [558, 72],
        loss: [80, 274],
        image: [238, 274],
        raster: [400, 274],
        gaussians: [558, 274],
        densify: [558, 430],
      },
      flows: [
        [
          "",
          [
            [130, 76],
            [168, 76],
          ],
        ],
        [
          "",
          [
            [307, 76],
            [326, 76],
          ],
        ],
        [
          "",
          [
            [80, 136],
            [80, 244],
          ],
        ],
        [
          "",
          [
            [405, 132],
            [405, 244],
          ],
        ],
        [
          "",
          [
            [558, 132],
            [558, 234],
          ],
        ],
        [
          "",
          [
            [508, 274],
            [464, 274],
          ],
        ],
        [
          "",
          [
            [337, 274],
            [281, 274],
          ],
        ],
        [
          "",
          [
            [194, 274],
            [137, 274],
          ],
        ],
        [
          "gs-grad",
          [
            [80, 304],
            [80, 354],
            [540, 354],
            [540, 336],
          ],
        ],
        [
          "gs-periodic",
          [
            [576, 400],
            [576, 336],
          ],
        ],
      ],
      notes: [
        ["gs-stage", 14, 22, "준비 (한 번만)"],
        ["gs-stage", 14, 218, "학습 (반복)"],
        ["gs-note", 88, 178, "같은 시점의 사진"],
        ["gs-note", 413, 178, "시점 하나"],
        ["gs-note", 566, 178, "초기화"],
        ["gs-grad", 238, 371, "gradient로 파라미터 갱신", "middle"],
        ["gs-note", 482, 426, "500~15,000번째 iteration에서", "end"],
        ["gs-note", 482, 444, "100번마다 개수 조절", "end"],
      ],
    },
    narrow: {
      size: [360, 684],
      panels: [
        ["", 14, 0, 332, 270],
        ["gs-group", 24, 140, 312, 120],
        ["", 14, 314, 332, 254],
      ],
      at: {
        photos: [94, 76],
        colmap: [262, 76],
        poses: [94, 194],
        points: [264, 194],
        raster: [94, 384],
        gaussians: [264, 384],
        image: [94, 494],
        loss: [264, 494],
        densify: [264, 650],
      },
      flows: [
        [
          "",
          [
            [144, 76],
            [193, 76],
          ],
        ],
        [
          "",
          [
            [262, 102],
            [262, 135],
          ],
        ],
        [
          "",
          [
            [94, 254],
            [94, 354],
          ],
        ],
        [
          "",
          [
            [264, 254],
            [264, 346],
          ],
        ],
        [
          "",
          [
            [214, 384],
            [157, 384],
          ],
        ],
        [
          "",
          [
            [94, 410],
            [94, 460],
          ],
        ],
        [
          "",
          [
            [137, 494],
            [207, 494],
          ],
        ],
        [
          "",
          [
            [42, 76],
            [5, 76],
            [5, 588],
            [264, 588],
            [264, 525],
          ],
        ],
        [
          "gs-grad",
          [
            [264, 468],
            [264, 444],
          ],
        ],
        [
          "gs-periodic",
          [
            [330, 650],
            [355, 650],
            [355, 384],
            [317, 384],
          ],
        ],
      ],
      notes: [
        ["gs-stage", 26, 22, "준비 (한 번만)"],
        ["gs-stage", 26, 336, "학습 (반복)"],
        ["gs-note", 102, 297, "시점 하나"],
        ["gs-note", 272, 297, "초기화"],
        ["gs-grad", 254, 460, "gradient", "end"],
        ["gs-note", 16, 606, "같은 시점의 사진"],
        ["gs-note", 188, 646, "500~15,000번째 iteration", "end"],
        ["gs-note", 188, 664, "에서 100번마다 개수 조절", "end"],
      ],
    },
  };

  // 점들을 잇되, 꺾이는 곳은 둥글게 만듭니다.
  function route(points) {
    var d = "M" + points[0].join(" ");
    for (var i = 1; i < points.length - 1; i++) {
      var near = [points[i - 1], points[i + 1]].map(function (q) {
        var dx = q[0] - points[i][0],
          dy = q[1] - points[i][1],
          n = Math.hypot(dx, dy),
          r = Math.min(10, n / 2);
        return points[i][0] + (dx / n) * r + " " + (points[i][1] + (dy / n) * r);
      });
      d += "L" + near[0] + "Q" + points[i].join(" ") + " " + near[1];
    }
    return d + "L" + points[points.length - 1].join(" ");
  }

  function draw(name) {
    var L = LAYOUTS[name];
    function place(key, inside) {
      return '<g transform="translate(' + L.at[key].join(" ") + ')">' + inside + "</g>";
    }
    // 화살촉은 선의 색을 따라가지 못하므로 종류마다 따로 만듭니다.
    var defs =
      ["", "gs-grad", "gs-periodic"]
        .map(function (kind) {
          return (
            '<marker id="gs-head-' +
            name +
            kind +
            '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path class="gs-head ' +
            kind +
            '" d="M0 0.5L7.5 4L0 7.5z"/></marker>'
          );
        })
        .join("") +
      '<linearGradient id="gs-sky-' +
      name +
      '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c5defa"/><stop offset="1" stop-color="#eef6ff"/></linearGradient>' +
      '<clipPath id="gs-frame-' +
      name +
      '"><rect x="-36" y="-27" width="72" height="54" rx="5"/></clipPath>' +
      '<filter id="gs-soft-' +
      name +
      '" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.3"/></filter>';
    return (
      '<svg class="gs-pipeline gs-' +
      name +
      '" viewBox="0 0 ' +
      L.size.join(" ") +
      '" role="img" aria-label="3DGS 학습 과정: 사진에서 COLMAP으로 카메라 포즈와 점을 얻고 그 점으로 Gaussian을 초기화합니다. 그 뒤 렌더링, loss 계산, 역전파를 반복하며 주기적으로 densification을 합니다.">' +
      "<defs>" +
      defs +
      "</defs>" +
      L.panels
        .map(function (p) {
          return '<rect class="gs-stage-panel ' + p[0] + '" x="' + p[1] + '" y="' + p[2] + '" width="' + p[3] + '" height="' + p[4] + '" rx="14"/>';
        })
        .join("") +
      L.flows
        .map(function (f) {
          return '<path class="gs-flow ' + f[0] + '" d="' + route(f[1]) + '" marker-end="url(#gs-head-' + name + f[0] + ')"/>';
        })
        .join("") +
      Object.keys(DATA)
        .map(function (key) {
          return place(key, DATA[key][1](name) + '<text class="gs-data-title" y="52" text-anchor="middle">' + DATA[key][0] + "</text>");
        })
        .join("") +
      Object.keys(OPS)
        .map(function (key) {
          var op = OPS[key];
          return place(
            key,
            '<g class="gs-op gs-op-' +
              key +
              '"><rect x="' +
              -op[2] / 2 +
              '" y="-26" width="' +
              op[2] +
              '" height="52" rx="10"/>' +
              '<text class="gs-op-title" y="-2" text-anchor="middle">' +
              op[0] +
              '</text><text class="gs-op-note" y="15" text-anchor="middle">' +
              op[1] +
              "</text></g>"
          );
        })
        .join("") +
      L.notes
        .map(function (n) {
          return '<text class="' + n[0] + '" x="' + n[1] + '" y="' + n[2] + '" text-anchor="' + (n[4] || "start") + '">' + n[3] + "</text>";
        })
        .join("") +
      "</svg>"
    );
  }

  document.getElementById("fig-pipeline").insertAdjacentHTML("afterbegin", draw("wide") + draw("narrow"));
})();
