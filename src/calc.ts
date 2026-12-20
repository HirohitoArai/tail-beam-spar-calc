export type DiameterMode = "inner" | "outer";

export interface Constants {
  /** 目標曲げ剛性 [kN·m²]。グラフの変数ではなく設定可能な定数 */
  targetEI: number;
  /** 縦弾性係数 E（0°方向）[GPa] */
  E: number;
  /** CFRP密度 ρ [kg/m³] */
  rho: number;
  /** 桁長さ L [m] */
  L: number;
  /** 1プライ厚さ [mm] */
  ply: number;
  /** 最小積層数 */
  minPlies: number;
}

export interface Tube {
  /** 横軸の径（方式に応じて内径または外径）[mm] */
  axisD: number;
  Di: number;
  Do: number;
  /** 目標EIに必要な肉厚（切り上げ前）[mm] */
  tRequired: number;
  plies: number;
  /** 実際の肉厚 [mm] */
  t: number;
  /** 実際の曲げ剛性 [kN·m²] */
  EI: number;
  /** 総重量 [kg] */
  mass: number;
}

/** 目標EIに対応する断面二次モーメント [mm⁴] */
function targetI(c: Constants): number {
  // EI [N·m²] = E [GPa] × I [mm⁴] × 1e-3、目標は kN·m²
  return (c.targetEI * 1e6) / c.E;
}

/**
 * 横軸の径 axisD に対して、目標EIを満たす管を逆算する。
 * 肉厚は入力ではなく、必要肉厚を積層数に切り上げて決まる。
 * 成立しない径（外径指定で内径が無くなる場合）は null。
 */
export function tubeAt(axisD: number, mode: DiameterMode, c: Constants): Tube | null {
  if (!(axisD > 0) || !(c.E > 0) || !(c.ply > 0) || !(c.targetEI > 0)) return null;
  const I = targetI(c);
  let Di: number;
  let Do: number;
  let tRequired: number;
  if (mode === "inner") {
    Di = axisD;
    Do = Math.pow(Math.pow(Di, 4) + (64 * I) / Math.PI, 0.25);
    tRequired = (Do - Di) / 2;
  } else {
    Do = axisD;
    const inner4 = Math.pow(Do, 4) - (64 * I) / Math.PI;
    if (inner4 <= 0) return null;
    Di = Math.pow(inner4, 0.25);
    tRequired = (Do - Di) / 2;
  }
  const plies = Math.max(c.minPlies, Math.ceil(tRequired / c.ply - 1e-9));
  const t = plies * c.ply;
  if (mode === "inner") {
    Do = Di + 2 * t;
  } else {
    Di = Do - 2 * t;
    if (Di <= 0) return null;
  }
  const area = (Math.PI / 4) * (Do * Do - Di * Di); // mm²
  const actualI = (Math.PI / 64) * (Math.pow(Do, 4) - Math.pow(Di, 4)); // mm⁴
  const EI = (c.E * actualI * 1e-3) / 1000; // kN·m²
  const mass = area * 1e-6 * c.rho * c.L; // kg
  return { axisD, Di, Do, tRequired, plies, t, EI, mass };
}

export function sweep(mode: DiameterMode, c: Constants, min: number, max: number, step: number): Tube[] {
  const out: Tube[] = [];
  for (let d = min; d <= max + 1e-9; d += step) {
    const tube = tubeAt(Math.round(d * 100) / 100, mode, c);
    if (tube) out.push(tube);
  }
  return out;
}

/** 最軽量点。積層数の切り上げで重量が段差になるため細かく走査する */
export function lightest(mode: DiameterMode, c: Constants, min: number, max: number): Tube | null {
  let best: Tube | null = null;
  for (let d = min; d <= max + 1e-9; d += 0.05) {
    const tube = tubeAt(Math.round(d * 100) / 100, mode, c);
    if (tube && (!best || tube.mass < best.mass)) best = tube;
  }
  return best;
}
