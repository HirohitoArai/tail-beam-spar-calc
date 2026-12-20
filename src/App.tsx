import { useMemo, useRef, useState } from "react";
import { curveFor, pointsFor, type Constants, type DiameterMode, type FixedKind, type Tube } from "./calc";

const fmt = (v: number, dec: number) =>
  v.toLocaleString("ja-JP", { minimumFractionDigits: dec, maximumFractionDigits: dec });

interface GraphSpec {
  id: FixedKind;
  tab: string;
  fixedLabel: string;
  fixedUnit: string;
  fixedMin: number;
  fixedMax: number;
  fixedStep: number;
  fixedDec: number;
  xLabel: string;
  yLabel: string;
  x: (t: Tube) => number;
  y: (t: Tube) => number;
  xDec: number;
  yDec: number;
}

const GRAPHS: GraphSpec[] = [
  {
    id: "diameter", tab: "径固定", fixedLabel: "径", fixedUnit: "mm",
    fixedMin: 20, fixedMax: 120, fixedStep: 0.5, fixedDec: 1,
    xLabel: "重量 [kg]", yLabel: "剛性 EI [kN·m²]",
    x: (t) => t.mass, y: (t) => t.EI, xDec: 2, yDec: 1,
  },
  {
    id: "mass", tab: "重量固定", fixedLabel: "重量", fixedUnit: "kg",
    fixedMin: 0.2, fixedMax: 3, fixedStep: 0.05, fixedDec: 2,
    xLabel: "径 [mm]", yLabel: "剛性 EI [kN·m²]",
    x: (t) => t.axisD, y: (t) => t.EI, xDec: 0, yDec: 1,
  },
  {
    id: "stiffness", tab: "剛性固定", fixedLabel: "剛性 EI", fixedUnit: "kN·m²",
    fixedMin: 1, fixedMax: 40, fixedStep: 0.1, fixedDec: 2,
    xLabel: "径 [mm]", yLabel: "重量 [kg]",
    x: (t) => t.axisD, y: (t) => t.mass, xDec: 0, yDec: 2,
  },
];

function niceTicks(min: number, max: number, n = 5): number[] {
  if (!(max > min)) return [min, min + 1];
  const step0 = (max - min) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

export default function App() {
  const [mode, setMode] = useState<DiameterMode>("inner");
  const [kind, setKind] = useState<FixedKind>("stiffness");
  const [fixed, setFixed] = useState<Record<FixedKind, number>>({ diameter: 58, mass: 1.0, stiffness: 10.89 });
  const [selPlies, setSelPlies] = useState(7);
  const [c, setC] = useState<Constants>({ E: 135, rho: 1600, L: 3.5, ply: 0.15 });
  const svgRef = useRef<SVGSVGElement>(null);

  const spec = GRAPHS.find((g) => g.id === kind)!;
  const inRange = (t: Tube) => kind === "diameter" || (t.axisD >= 20 && t.axisD <= 120);
  const points = useMemo(
    () => pointsFor(kind, fixed[kind], mode, c).filter(inRange),
    [kind, fixed, mode, c],
  );
  const curve = useMemo(
    () => curveFor(kind, fixed[kind], mode, c).filter(inRange),
    [kind, fixed, mode, c],
  );
  const sel = points.find((p) => p.plies === selPlies) ?? points[0];

  const W = 560;
  const H = 380;
  const ml = 56;
  const mr = 16;
  const mt = 14;
  const mb = 44;
  const xs = points.map(spec.x);
  const ys = points.map(spec.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const xPad = (xMax - xMin) * 0.06 || 1;
  const yPad = (yMax - yMin) * 0.08 || 1;
  const xa = kind === "diameter" ? xMin - xPad : 20;
  const xb = kind === "diameter" ? xMax + xPad : 120;
  const ya = Math.max(0, yMin - yPad);
  const yb = yMax + yPad;
  const X = (v: number) => ml + ((v - xa) / (xb - xa)) * (W - ml - mr);
  const Y = (v: number) => H - mb - ((v - ya) / (yb - ya)) * (H - mt - mb);
  const line = curve.map((p, i) => `${i === 0 ? "M" : "L"}${X(spec.x(p)).toFixed(1)},${Y(spec.y(p)).toFixed(1)}`).join(" ");

  const pick = (e: React.PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    let best: Tube | undefined;
    let bd = Infinity;
    for (const p of points) {
      const d = (X(spec.x(p)) - px) ** 2 + (Y(spec.y(p)) - py) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (best) setSelPlies(best.plies);
  };

  const readouts: [string, string][] = sel
    ? [
        ["内径 Di", `${fmt(sel.Di, 2)} mm`],
        ["外径 Do", `${fmt(sel.Do, 2)} mm`],
        ["肉厚 t", `${fmt(sel.t, 2)} mm`],
        ["積層数", `${sel.plies} 層`],
        ["剛性 EI", `${fmt(sel.EI, 2)} kN·m²`],
        ["総重量", `${fmt(sel.mass, 3)} kg`],
      ]
    : [];

  const constFields: { key: keyof Constants; label: string; unit: string; step: number }[] = [
    { key: "E", label: "縦弾性係数 E（0°方向）", unit: "GPa", step: 1 },
    { key: "rho", label: "密度 ρ", unit: "kg/m³", step: 10 },
    { key: "L", label: "桁長さ L", unit: "m", step: 0.1 },
    { key: "ply", label: "1プライ厚さ", unit: "mm", step: 0.01 },
  ];

  return (
    <main className="wrap">
      <header className="appbar">
        <h1>テールビーム桁 径・重量・剛性</h1>
      </header>

      <div className="label">グラフ</div>
      <section className="card">
        <div className="card-head">
          <div className="segment" role="tablist" aria-label="固定する量">
            {GRAPHS.map((g) => (
              <button key={g.id} role="tab" aria-selected={kind === g.id} onClick={() => setKind(g.id)}>
                {g.tab}
              </button>
            ))}
          </div>
        </div>

        <div className="chart-title">
          <strong>{spec.yLabel}</strong>
          <span>{spec.fixedLabel} {fmt(fixed[kind], spec.fixedDec)} {spec.fixedUnit} 固定</span>
          {sel && (
            <span className="point-label">
              {sel.plies}層 → <b>{fmt(spec.x(sel), spec.xDec + 1)}</b> / <b>{fmt(spec.y(sel), spec.yDec + 1)}</b>
            </span>
          )}
        </div>

        <svg
          ref={svgRef}
          className="chart"
          viewBox={`0 0 ${W} ${H}`}
          onPointerDown={pick}
          onPointerMove={(e) => e.buttons > 0 && pick(e)}
          aria-label={`${spec.fixedLabel}固定のグラフ。点は積層数ごとの管`}
        >
          {niceTicks(ya, yb).map((v) => (
            <g key={`y${v}`}>
              <line className="grid" x1={ml} x2={W - mr} y1={Y(v)} y2={Y(v)} />
              <text className="tick" x={ml - 6} y={Y(v) + 4} textAnchor="end">{fmt(v, spec.yDec)}</text>
            </g>
          ))}
          {niceTicks(xa, xb).map((v) => (
            <g key={`x${v}`}>
              <line className="grid" x1={X(v)} x2={X(v)} y1={mt} y2={H - mb} />
              <text className="tick" x={X(v)} y={H - mb + 18} textAnchor="middle">{fmt(v, spec.xDec)}</text>
            </g>
          ))}
          <line className="axis" x1={ml} x2={W - mr} y1={H - mb} y2={H - mb} />
          <line className="axis" x1={ml} x2={ml} y1={mt} y2={H - mb} />
          <path className="curve" d={line} />
          {points.map((p) => (
            <circle
              key={p.plies}
              className={sel && p.plies === sel.plies ? "sel" : "pt"}
              cx={X(spec.x(p))}
              cy={Y(spec.y(p))}
              r={sel && p.plies === sel.plies ? 6 : 4}
            />
          ))}
          {sel && (
            <text className="best-label" x={X(spec.x(sel)) + 10} y={Y(spec.y(sel)) - 10}>
              {sel.plies}層
            </text>
          )}
          <text className="axis-label" x={(ml + W - mr) / 2} y={H - 6} textAnchor="middle">
            {kind === "diameter" ? spec.xLabel : `${mode === "inner" ? "内径 Di" : "外径 Do"} [mm]`}
          </text>
        </svg>

        <div className="slider-option">
            <span>径の指定</span>
            <div className="segment small" role="tablist" aria-label="径の指定方式">
              <button role="tab" aria-selected={mode === "inner"} onClick={() => setMode("inner")}>内径</button>
              <button role="tab" aria-selected={mode === "outer"} onClick={() => setMode("outer")}>外径</button>
            </div>
        </div>
        <div className="diameter-row">
          <label htmlFor="fixed">{spec.fixedLabel}</label>
          <input
            id="fixed"
            type="range"
            min={spec.fixedMin}
            max={spec.fixedMax}
            step={kind === "diameter" ? 2 * c.ply : spec.fixedStep}
            value={fixed[kind]}
            onChange={(e) => setFixed({ ...fixed, [kind]: Number(e.target.value) })}
          />
          <span className="diameter-num">
            <input
              type="number"
              min={spec.fixedMin}
              max={spec.fixedMax}
              step={kind === "diameter" ? 2 * c.ply : spec.fixedStep}
              value={fixed[kind]}
              onChange={(e) => setFixed({ ...fixed, [kind]: Number(e.target.value) })}
              aria-label={`${spec.fixedLabel}の値`}
            />
            {spec.fixedUnit}
          </span>
        </div>
      </section>

      <div className="label">選んだ点の管</div>
      <section className="card rows" aria-label="選んだ管の値">
        {readouts.map(([k, v]) => (
          <div className="row" key={k}>
            <span className="row-k">{k}</span>
            <span className="row-v">{v}</span>
          </div>
        ))}
      </section>

      <div className="label">定数（設定可能）</div>
      <section className="card">
        <div className="consts">
          {constFields.map((f) => (
            <div className="const" key={f.key}>
              <label htmlFor={`c-${f.key}`}>{f.label}</label>
              <span className="const-in">
                <input
                  id={`c-${f.key}`}
                  type="number"
                  step={f.step}
                  value={c[f.key]}
                  onChange={(e) => setC({ ...c, [f.key]: Number(e.target.value) })}
                />
                <span>{f.unit}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="note">
          点は積層数が整数の管で、曲線は肉厚が連続にできると仮定した線だぞ。固定する量のスライダーを動かすと、グラフ自体が変わるな。
          局所座屈・断面のつぶれ・ねじり・継手は考えていないぞ。
        </p>
      </section>
    </main>
  );
}
