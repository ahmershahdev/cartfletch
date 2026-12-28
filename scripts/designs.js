import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const finishes = [0x173dc2, 0xc74b24, 0x096c54, 0xcda976, 0x293544, 0x791c3a, 0xf2eee3];
const PI = Math.PI;
export function build(i) {
  const model = new T.Group();
  let parent = model;
  function material(name, color, metalness = 0, roughness = 0.45) {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide });
    m.name = name;
    return m;
  }
  const coat = material('finish', finishes[0], 0.12, i >= 30 ? 0.93 : i >= 5 && i < 10 ? 0.23 : 0.31);
  const brass = material('brass', 0xe2af6e, 0.8, 0.29);
  const wood = material('walnut', 0x814626, 0, 0.55);
  const cream = material('cream', 0xf5e8d3);
  const black = material('rubber', 0x191d25, 0, 0.72);
  const steel = material('steel', 0xc7d1da, 0.82, 0.26);
  const grille = material('grille', 0x36383b, 0.2, 0.65);
  function part(g, m, x, y, z) {
    const obj = new T.Mesh(g, m);
    obj.position.set(x, y, z);
    obj.castShadow = obj.receiveShadow = true;
    parent.add(obj);
    return obj;
  }
  const box = (w, h, d, x, y, z, m = coat, b = 0.05) =>
    part(new RoundedBoxGeometry(w, h, d, 3, b), m, x, y, z);
  const disc = (r, h, x, y, z, m = coat, top = r) =>
    part(new T.CylinderGeometry(top, r, h, 64), m, x, y, z);
  const dial = (r, h, x, y, z, m) => {
    const o = disc(r, h, x, y, z, m);
    o.rotation.x = PI / 2;
    return o;
  };
  const ring = (r, t, x, y, z, m = brass, flat = false) => {
    const o = part(new T.TorusGeometry(r, t, 10, 64), m, x, y, z);
    if (flat) o.rotation.x = PI / 2;
    return o;
  };
  function lathe(points, m = coat, flutes = 0) {
    const g = new T.LatheGeometry(
      points.map(([r, h]) => new T.Vector2(r, h)),
      flutes ? 192 : 80,
    );
    if (flutes) {
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k),
          z = p.getZ(k),
          f = 1 + 0.037 * Math.cos(Math.atan2(x, z) * flutes);
        p.setXYZ(k, x * f, p.getY(k), z * f);
      }
      g.computeVertexNormals();
    }
    return part(g, m, 0, 0, 0);
  }
  function tube(points, r, m) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    return part(new T.TubeGeometry(curve, 36, r, 10), m, 0, 0, 0);
  }
  if (i === 0) {
    lathe([
      [0, 0],
      [0.5, 0],
      [0.56, 0.02],
      [0.58, 0.06],
      [0.58, 0.11],
      [0.55, 0.15],
      [0.45, 0.17],
      [0, 0.17],
    ]).name = 'Base';
    disc(0.073, 1.3, 0, 0.78, 0, brass).name = 'Stem';
    disc(0.13, 0.08, 0, 0.19, 0, brass);
    disc(0.052, 0.045, 0.29, 0.18, 0.2, brass).name = 'Switch';
    parent = new T.Group();
    parent.name = 'Shade';
    parent.position.y = 1.31;
    model.add(parent);
    const arc = Array.from({ length: 33 }, (_, k) => [
      Math.cos((k * PI) / 64),
      0.82 * Math.sin((k * PI) / 64),
    ]);
    lathe(arc);
    ring(1, 0.016, 0, 0, 0, brass, true);
    disc(0.985, 0.014, 0, 0.005, 0, cream);
    disc(0.105, 0.075, 0, 0.84, 0, brass);
    box(0.11, 0.033, 0.028, 0.48, 0.097, 0.87, brass, 0.009).rotation.y = 0.5;
    disc(0.28, 0.095, 0, -0.05, 0, cream, 0.39);
  } else if (i === 1) {
    box(1.15, 0.1, 0.8, -0.25, 0.05, 0, black);
    tube(
      [
        [-0.55, 0.1, 0],
        [-0.97, 1.32, 0],
        [0.33, 2, 0],
      ],
      0.055,
      brass,
    );
    dial(0.116, 0.16, -0.97, 1.32, 0, coat);
    disc(0.56, 0.66, 0.5, 1.68, 0, coat, 0.21).rotation.z = 0.42;
  } else if (i === 2) {
    lathe(
      [
        [0, 0],
        [0.34, 0],
        [0.46, 0.27],
        [0.4, 0.63],
        [0.16, 0.88],
        [0.14, 1.15],
      ],
      wood,
    );
    lathe(
      [
        [0.82, 1],
        [0.77, 2],
      ],
      coat,
      30,
    );
    for (const y of [1, 2]) ring(y === 1 ? 0.82 : 0.77, 0.024, 0, y, 0, cream, true);
  } else if (i === 3) {
    disc(0.65, 0.08, 0, 0.04, 0, brass);
    tube(
      [
        [-0.54, 0.05, 0],
        [-1, 1, 0],
        [-0.78, 2, 0],
        [0.15, 2.25, 0],
        [0.15, 1.84, 0],
      ],
      0.034,
      black,
    );
    disc(0.9, 0.24, 0.15, 1.73, 0, coat, 0.24);
    disc(0.85, 0.07, 0.15, 1.58, 0, cream);
  } else if (i === 4) {
    lathe([
      [0, 0],
      [0.57, 0],
      [0.28, 0.64],
      [0.16, 1],
      [0.22, 1.32],
      [0.71, 2],
      [0.7, 2.02],
      [0.63, 2],
      [0.18, 1.32],
    ]);
    ring(0.166, 0.033, 0, 1, 0, brass, true);
  } else if (i < 10) {
    const forms = [
      [
        [0.26, 0],
        [0.48, 0.09],
        [0.72, 0.42],
        [0.77, 0.77],
        [0.64, 1.1],
        [0.23, 1.43],
        [0.2, 1.72],
      ],
      [
        [0.51, 0],
        [0.63, 0.47],
        [0.25, 1.16],
        [0.69, 1.92],
        [0.69, 2.04],
      ],
      [
        [0.49, 0],
        [0.65, 0.12],
        [0.66, 0.88],
        [0.62, 1.03],
        [0.13, 1.3],
        [0.12, 2.25],
      ],
      [
        [0.32, 0],
        [0.68, 0.39],
        [0.48, 1.21],
        [0.36, 1.95],
      ],
      [
        [0.52, 0.23],
        [0.93, 0.52],
        [1, 1.23],
        [1.04, 1.28],
        [1.04, 1.36],
      ],
    ];
    const outline = forms[i - 5],
      [r, y] = outline.at(-1);
    const v = lathe(
      [[0, outline[0][1]], ...outline, [r - 0.045, y], [r - 0.08, y - 0.36], [0, y - 0.36]],
      coat,
      [0, 20, 0, 6, 0][i - 5],
    );
    if (i === 5) v.scale.x = 1.16;
    if (i === 7) ring(0.38, 0.06, 0.61, 0.95, 0, coat);
    if (i === 9)
      for (const x of [-0.5, 0.5]) for (const z of [-0.36, 0.36]) disc(0.12, 0.48, x, 0.24, z, wood);
  } else if (i < 15) {
    if (i === 10 || i === 11) {
      const loop = i === 11;
      lathe(
        loop
          ? [
              [0, 0],
              [0.54, 0],
              [0.55, 0.22],
              [0.55, 1.71],
              [0.47, 1.83],
              [0.4, 1.83],
            ]
          : [
              [0, 0],
              [0.39, 0],
              [0.43, 0.05],
              [0.45, 1.46],
              [0.41, 1.67],
              [0.23, 1.9],
              [0.22, 2],
            ],
      );
      disc(loop ? 0.45 : 0.24, 0.21, 0, loop ? 1.92 : 2, 0, loop ? black : wood);
      if (loop) {
        ring(0.27, 0.056, 0, 2.17, 0, steel);
        disc(0.55, 0.15, 0, 0.1, 0, black);
      }
    } else if (i === 14) {
      lathe([
        [0, 0],
        [0.31, 0],
        [0.37, 0.62],
        [0.52, 0.78],
        [0.58, 1.78],
      ]);
      disc(0.59, 0.12, 0, 1.81, 0, black);
      disc(0.05, 0.68, 0.22, 2.14, 0, steel);
      tube(
        [
          [0.49, 0.77, 0],
          [0.92, 0.82, 0],
          [0.94, 1.49, 0],
          [0.51, 1.59, 0],
        ],
        0.069,
        coat,
      );
    } else {
      const y = i === 12 ? 1.34 : 0.76;
      lathe(
        [
          [0, 0],
          [0.38, 0],
          [0.56, 0.13],
          [0.66, y],
          [0.62, y],
          [0.5, 0.22],
          [0, 0.22],
        ],
        coat,
        i === 12 ? 18 : 0,
      );
      ring(0.31, 0.071, 0.68, y * 0.55, 0, coat).scale.y = y * 0.75;
      if (i === 13)
        lathe(
          [
            [0, 0],
            [1.02, 0.04],
            [1.08, 0.1],
            [0.95, 0.11],
            [0, 0.045],
          ],
          cream,
        );
    }
  } else if (i === 15) {
    box(1.9, 0.15, 1.35, 0, 1.5, 0, wood, 0.07);
    box(0.15, 1.43, 1, -0.62, 0.74, 0);
    box(1.65, 0.1, 1.08, 0.08, 0.06, 0);
  } else if (i === 16 || i === 18) {
    const y = i === 16 ? 1.25 : 2;
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        tube(
          [
            [x * 0.59, 0, z * 0.49],
            [x * 0.47, y, z * 0.36],
          ],
          i === 16 ? 0.078 : 0.04,
          i === 16 ? wood : black,
        );
    if (i === 16) box(1.55, 0.39, 1.22, 0, y, 0, coat, 0.19);
    else {
      disc(0.72, 0.14, 0, y, 0);
      ring(0.69, 0.039, 0, 0.68, 0, brass, true);
      box(1.3, 0.51, 0.18, 0, y + 0.31, -0.55, wood, 0.08);
    }
  } else if (i === 17) {
    disc(0.9, 0.094, 0, 0.11, 0);
    disc(0.74, 0.1, 0.42, 1.22, 0, wood);
    disc(0.064, 1.23, 0.08, 0.63, 0, brass);
    ring(0.88, 0.04, 0, 0.16, 0, coat, true);
  } else if (i === 19) {
    lathe(
      [
        [0, 0],
        [0.72, 0],
        [0.65, 0.22],
        [0.38, 0.68],
        [0.34, 0.97],
        [0.5, 1.35],
        [0.78, 1.53],
        [0.77, 1.62],
        [0, 1.62],
      ],
      coat,
      14,
    );
  } else if (i < 25) {
    if (i === 20) {
      box(1.47, 1.46, 1.19, 0, 0.79, 0, coat, 0.42);
      disc(0.56, 0.12, 0, 0.06, 0, wood);
      dial(0.47, 0.08, 0, 0.73, 0.6, grille);
      ring(0.47, 0.019, 0, 0.73, 0.64);
      dial(0.15, 0.08, 0, 1.29, 0.55, black);
    } else if (i === 21) {
      box(2.56, 0.91, 0.86, 0, 0.55, 0, coat, 0.36);
      for (const x of [-0.74, 0.74]) {
        dial(0.37, 0.09, x, 0.55, 0.43, black);
        ring(0.34, 0.02, x, 0.55, 0.48, steel);
        disc(0.2, 0.19, x, 0.095, 0, brass);
      }
    } else if (i === 23) {
      box(0.88, 2.4, 1, 0, 1.29, 0, coat, 0.085);
      box(1.03, 0.09, 1.18, 0, 0.055, 0, black);
      for (const y of [0.67, 1.47, 2.11]) {
        dial(y > 2 ? 0.16 : 0.35, 0.11, 0, y, 0.51, grille);
        dial(0.11, 0.13, 0, y, 0.53, black);
      }
    } else {
      const radio = i === 24;
      box(2, 1.31, 0.78, 0, 0.68, 0, radio ? coat : wood, 0.15);
      box(1.8, 1.11, 0.09, 0, 0.68, 0.39, radio ? cream : coat, 0.04);
      dial(0.38, 0.06, -0.4, 0.67, 0.46, grille);
      ring(0.39, 0.023, -0.4, 0.67, 0.49);
      box(0.69, 0.26, 0.06, 0.45, 0.91, 0.46, black);
      for (const x of [0.26, 0.65]) dial(0.127, 0.125, x, 0.45, 0.5, brass);
      if (radio) {
        tube(
          [
            [-0.62, 1.32, 0],
            [-0.55, 1.69, 0],
            [0.55, 1.69, 0],
            [0.62, 1.32, 0],
          ],
          0.055,
          wood,
        );
        disc(0.021, 1.42, -1.08, 1.89, 0, steel).rotation.z = 0.47;
      }
    }
  } else if (i < 27) {
    const day = i === 25;
    if (day) {
      dial(0.98, 0.4, 0, 1.07, 0, coat);
      for (const x of [-0.5, 0.5]) disc(0.07, 0.39, x, 0.19, 0, brass);
    } else {
      box(2.38, 1.75, 0.68, 0, 1, 0, coat, 0.33);
      box(2.68, 0.22, 0.81, 0, 0.11, 0, wood);
    }
    const f = day ? 0.21 : 0.36;
    dial(0.8, 0.04, 0, 1.04, f, day ? cream : black);
    for (let k = 0; k < 12; k++) {
      const a = (k * PI) / 6;
      box(
        0.032,
        0.123,
        0.02,
        0.68 * Math.sin(a),
        1.04 + 0.68 * Math.cos(a),
        f + 0.03,
        brass,
      ).rotation.z = -a;
    }
    for (const [a, l] of [
      [-0.93, 0.46],
      [1, 0.62],
    ])
      box(
        0.046,
        l,
        0.024,
        (l * Math.sin(a)) / 2,
        1.04 + (l * Math.cos(a)) / 2,
        f + 0.05,
        day ? black : cream,
      ).rotation.z = -a;
    dial(0.065, 0.07, 0, 1.04, f + 0.06, brass);
  } else if (i < 30) {
    const w = [2.5, 1.67, 1.24][i - 27],
      h = i === 27 ? 0.49 : 0.63;
    for (let j = 0; j < i - 26; j++) {
      const offset = i === 28 ? j * 0.25 : 0,
        y = h * (j + 0.5);
      box(w, h - 0.01, 1.25, offset, y, 0, coat, i === 28 ? 0.24 : 0.052);
      box(w - 0.15, h - 0.15, 0.046, offset, y, 0.633, i === 29 ? wood : cream);
      if (i === 29) dial(0.079, 0.12, offset, y, 0.69, brass);
      else box(0.52, 0.059, 0.08, offset, y, 0.69, brass);
    }
    if (i === 27) box(w + 0.08, 0.08, 1.4, 0, h + 0.04, 0, wood);
  } else {
    const long = i !== 30,
      hood = i === 32,
      shirt = i === 33;
    const points = [
      [-0.7, 0],
      [0.7, 0],
      [0.72, 1.23],
      [long ? 0.92 : 1, 0.19 + (long ? 0 : 0.77)],
      [long ? 1.28 : 1.31, long ? 0.24 : 1.18],
      [0.85, 1.73],
      [0.33, 1.91],
      [0.2, 1.77],
      [0, 1.72],
      [-0.2, 1.77],
      [-0.33, 1.91],
      [-0.85, 1.73],
      [long ? -1.28 : -1.31, long ? 0.24 : 1.18],
      [long ? -0.92 : -1, long ? 0.19 : 0.96],
      [-0.72, 1.23],
    ];
    const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    const cloth = new T.ExtrudeGeometry(shape, {
      depth: 0.13,
      bevelThickness: 0.062,
      bevelSize: 0.035,
      bevelSegments: 4,
    });
    const p = cloth.attributes.position;
    for (let k = 0; k < p.count; k++)
      p.setZ(k, p.getZ(k) + 0.025 * Math.cos(p.getX(k) * 13 + p.getY(k)));
    cloth.computeVertexNormals();
    part(cloth, coat, 0, 0, 0);
    if (hood) {
      part(new T.SphereGeometry(0.48, 32, 24), coat, 0, 1.9, -0.13).scale.z = 0.5;
      box(0.93, 0.42, 0.07, 0, 0.5, 0.21, coat);
      for (const x of [-0.18, 0.18]) disc(0.014, 0.6, x, 1.56, 0.25, cream);
    }
    if (shirt) {
      box(0.37, 0.38, 0.065, 0.39, 1.27, 0.22, coat);
      for (let j = 0; j < 6; j++) dial(0.034, 0.08, 0, 0.2 + j * 0.26, 0.22, wood);
      for (const x of [-0.19, 0.19]) box(0.23, 0.31, 0.08, x, 1.78, 0.22, coat).rotation.z = x * 2;
    }
    if (i === 31) box(1.48, 0.13, 0.28, 0, 0.05, 0.06, coat);
  }
  const bounds = new T.Box3().setFromObject(model);
  model.position.y = -bounds.min.y;
  return model;
}
