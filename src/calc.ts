export type DiameterMode = "inner" | "outer";
/** どの量を固定するか。固定する量は変化できる定数で、スライダーを動かすとグラフ自体が変わる */
export type FixedKind = "diameter" | "mass" | "stiffness";

export interface Constants {
  /** 縦弾性係数 E（0°方向）[GPa] */
  E: number;
  /** CFRP密度 ρ [kg/m³] */
  rho: number;
  /** 桁長さ L [m] */
  L: number;
  /** 1プライ厚さ [mm] */
  ply: number;
}

export interface Tube {
  /** 方式に応じて内径または外径 [mm] */
  axisD: number;
  Di: number;
  Do: number;
  plies: number;
  /** 肉厚 [mm] */
  t: number;
  /** 曲げ剛性 [kN·m²] */
  EI: number;
  /** 総重量 [kg] */
  mass: number;
}

export const MAX_PLIES = 24;

function tubeFromDiDo(Di: number, Do: number, plies: number, c: Constants): Tube {
  const A = (Math.PI / 4) * (Do * Do - Di * Di); // mm²
  const I = (Math.PI / 64) * (Do ** 4 - Di ** 4); // mm⁴
  return {
    axisD: 0,
    Di,
    Do,
    plies,
    t: (Do - Di) / 2,
    EI: (c.E * I) / 1e6, // kN·m²
    mass: c.rho * A * 1e-6 * c.L, // kg
  };
}

function withAxis(tube: Tube, mode: DiameterMode): Tube {
  return { ...tube, axisD: mode === "inner" ? tube.Di : tube.Do };
}

/** 径固定：径は変化できる定数。積層数を整数で振り、重量と剛性の点を出す */
export function pointsDiameterFixed(D: number, mode: DiameterMode, c: Constants): Tube[] {
  const out: Tube[] = [];
  for (let n = 1; n <= MAX_PLIES; n++) {
    const t = n * c.ply;
    const Di = mode === "inner" ? D : D - 2 * t;
    const Do = mode === "inner" ? D + 2 * t : D;
    if (Di <= 0) continue;
    out.push(withAxis(tubeFromDiDo(Di, Do, n, c), mode));
  }
  return out;
}

/** 重量固定：重量は変化できる定数。積層数を整数で振り、径と剛性の点を出す */
export function pointsMassFixed(mass: number, mode: DiameterMode, c: Constants): Tube[] {
  const A = (mass / (c.rho * c.L)) * 1e6; // mm²
  const out: Tube[] = [];
  for (let n = 1; n <= MAX_PLIES; n++) {
    const t = n * c.ply;
    // A = π(t·Di + t²)
    const Di = A / (Math.PI * t) - t;
    const Do = Di + 2 * t;
    if (Di <= 0) continue;
    out.push(withAxis(tubeFromDiDo(Di, Do, n, c), mode));
  }
  return out;
}

/** 剛性固定：剛性は変化できる定数。積層数を整数で振り、径と重量の点を出す */
export function pointsStiffnessFixed(EI: number, mode: DiameterMode, c: Constants): Tube[] {
  const targetI = (EI * 1e6) / c.E; // mm⁴
  const out: Tube[] = [];
  for (let n = 1; n <= MAX_PLIES; n++) {
    const t = n * c.ply;
    let lo = 0.1;
    let hi = 1000;
    const Iat = (Di: number) => (Math.PI / 64) * ((Di + 2 * t) ** 4 - Di ** 4);
    if (Iat(hi) < targetI) continue;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (Iat(mid) < targetI) lo = mid;
      else hi = mid;
    }
    const Di = (lo + hi) / 2;
    out.push(withAxis(tubeFromDiDo(Di, Di + 2 * t, n, c), mode));
  }
  return out;
}

export function pointsFor(kind: FixedKind, fixedValue: number, mode: DiameterMode, c: Constants): Tube[] {
  if (kind === "diameter") return pointsDiameterFixed(fixedValue, mode, c);
  if (kind === "mass") return pointsMassFixed(fixedValue, mode, c);
  return pointsStiffnessFixed(fixedValue, mode, c);
}

/** 肉厚が連続にできると仮定した曲線。整数の点はこの曲線の上に乗る */
export function curveFor(kind: FixedKind, fixedValue: number, mode: DiameterMode, c: Constants): Tube[] {
  const out: Tube[] = [];
  const N = 240;
  for (let i = 0; i <= N; i++) {
    const t = c.ply + ((MAX_PLIES - 1) * c.ply * i) / N;
    let Di: number;
    let Do: number;
    if (kind === "diameter") {
      Di = mode === "inner" ? fixedValue : fixedValue - 2 * t;
      Do = mode === "inner" ? fixedValue + 2 * t : fixedValue;
    } else if (kind === "mass") {
      const A = (fixedValue / (c.rho * c.L)) * 1e6;
      Di = A / (Math.PI * t) - t;
      Do = Di + 2 * t;
    } else {
      const targetI = (fixedValue * 1e6) / c.E;
      let lo = 0.1;
      let hi = 1000;
      const Iat = (d: number) => (Math.PI / 64) * ((d + 2 * t) ** 4 - d ** 4);
      if (Iat(hi) < targetI) continue;
      for (let j = 0; j < 60; j++) {
        const mid = (lo + hi) / 2;
        if (Iat(mid) < targetI) lo = mid;
        else hi = mid;
      }
      Di = (lo + hi) / 2;
      Do = Di + 2 * t;
    }
    if (Di <= 0) continue;
    out.push(withAxis(tubeFromDiDo(Di, Do, t / c.ply, c), kind === "diameter" ? mode : "inner"));
  }
  return out;
}
