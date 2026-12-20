import { useMemo, useRef, useState } from "react";
import { lightest, sweep, tubeAt, type Constants, type DiameterMode, type Tube } from "./calc";

const D_MIN = 20;
const D_MAX = 120;

type Metric = "mass" | "plies" | "ei";
const METRICS: { id: Metric; label: string; unit: string; get: (t: Tube) => number; dec: number }[] = [
  { id: "mass", label: "重量", unit: "kg", get: (t) => t.mass, dec: 3 },
  { id: "plies", label: "積層数", unit: "層", get: (t) => t.plies, dec: 0 },
  { id: "ei", label: "実際のEI", unit: "kN·m²", get: (t) => t.EI, dec: 2 },
];

const fmt = (v: number, dec: number) =>
  v.toLocaleString("ja-JP", { minimumFractionDigits: dec, maximumFractionDigits: dec });

function niceTicks(max: number, n = 5): number[] {
  if (!(max > 0)) return [0, 1];
  const step0 = max / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = norm < 1.5 ? mag : norm < 3 ? 2 * mag : norm < 7 ? 5 * mag : 10 * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.5; v += step) out.push(Math.round((v / step)) * step);
  return out;
}

export default function App() {
  const [mode, setMode] = useState<DiameterMode>("inner");
  const [metric, setMetric] = useState<Metric>("mass");
  // 選んだ管は内径で保持する。方式を切り替えても同じ管を指す。
  const [selectedDi, setSelectedDi] = useState(58);
  const [constText, setConstText] = useState<Record<keyof Constants, string>>({
    targetEI: "10.89",
    E: "135",
    rho: "1600",
    L: "3.5",
    ply: "0.15",
    minPlies: "3",
  });
  const constants: Constants = useMemo(
    () => ({
      targetEI: parseFloat(constText.targetEI) || 0,
      E: parseFloat(constText.E) || 0,
      rho: parseFloat(constText.rho) || 0,
      L: parseFloat(constText.L) || 0,
      ply: parseFloat(constText.ply) || 0,
      minPlies: Math.max(1, Math.round(parseFloat(constText.minPlies) || 1)),
    }),
    [constText],
  );

  const points = useMemo(() => sweep(mode, constants, D_MIN, D_MAX, 0.5), [mode, constants]);
  const best = useMemo(() => lightest(mode, constants, D_MIN, D_MAX), [mode, constants]);
  const selected: Tube | null = useMemo(() => {
    // 内径で保持した管を、今の方式の横軸の値に直して引き直す
    const asInner = tubeAt(selectedDi, "inner", constants);
    if (!asInner) return null;
    return tubeAt(mode === "inner" ? asInner.Di : asInner.Do, mode, constants);
  }, [selectedDi, mode, constants]);

  const m = METRICS.find((x) => x.id === metric)!;
  const axisLabel = mode === "inner" ? "内径 Di" : "外径 Do";

  const selectAxis = (axisD: number) => {
    const tube = tubeAt(Math.min(D_MAX, Math.max(D_MIN, axisD)), mode, constants);
    if (tube) setSelectedDi(Math.round(tube.Di * 100) / 100);
  };

  // ---- chart geometry ----
  const W = 560;
  const H = 380;
  const ml = 56;
  const mr = 16;
  const mt = 18;
  const mb = 48;
  const pw = W - ml - mr;
  const ph = H - mt - mb;
  const ymaxRaw = Math.max(...points.map((p) => m.get(p)), 0);
  const yticks = niceTicks(ymaxRaw * 1.05);
  const ymax = yticks[yticks.length - 1] || 1;
  const X = (d: number) => ml + ((d - D_MIN) / (D_MAX - D_MIN)) * pw;
  const Y = (v: number) => mt + ph - (v / ymax) * ph;
  const path = points.map((p, i) => `${i ? "L" : "M"}${X(p.axisD).toFixed(1)} ${Y(m.get(p)).toFixed(1)}`).join(" ");
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const pointerAxis = (ev: React.PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const d = D_MIN + ((x - ml) / pw) * (D_MAX - D_MIN);
    selectAxis(Math.round(d * 2) / 2);
  };

  const constFields: { key: keyof Constants; label: string; unit: string; step: string }[] = [
    { key: "targetEI", label: "目標EI", unit: "kN·m²", step: "0.1" },
    { key: "E", label: "縦弾性係数 E（0°方向）", unit: "GPa", step: "1" },
    { key: "rho", label: "CFRP密度 ρ", unit: "kg/m³", step: "10" },
    { key: "L", label: "桁長さ L", unit: "m", step: "0.1" },
    { key: "ply", label: "1プライ厚さ", unit: "mm", step: "0.01" },
    { key: "minPlies", label: "最小積層数", unit: "層", step: "1" },
  ];

  const readouts: [string, string][] = selected
    ? [
        ["内径 Di", `${fmt(selected.Di, 2)} mm`],
        ["外径 Do", `${fmt(selected.Do, 2)} mm`],
        ["肉厚 t", `${fmt(selected.t, 2)} mm`],
        ["積層数", `${selected.plies} 層`],
        ["実際のEI", `${fmt(selected.EI, 2)} kN·m²`],
        ["総重量", `${fmt(selected.mass, 3)} kg`],
      ]
    : [];

  return (
    <div className="wrap">
      <header className="appbar">
        <h1>テールビーム桁 径と重量</h1>
      </header>

      <div className="label">径の指定</div>
      <section className="card">
        <div className="card-head">
          <div className="segment" role="tablist" aria-label="径の指定方式">
            <button type="button" aria-selected={mode === "inner"} onClick={() => setMode("inner")}>
              内径指定
            </button>
            <button type="button" aria-selected={mode === "outer"} onClick={() => setMode("outer")}>
              外径指定
            </button>
          </div>
          <div className="segment" role="tablist" aria-label="グラフの縦軸">
            {METRICS.map((x) => (
              <button key={x.id} type="button" aria-selected={metric === x.id} onClick={() => setMetric(x.id)}>
                {x.label}
              </button>
            ))}
          </div>
        </div>

        <div className="chart-title">
          <strong>
            {m.label} [{m.unit}]
          </strong>
          <span>
            目標EI {constText.targetEI} kN·m² 固定
          </span>
          {selected && (
            <span className="point-label">
              {axisLabel} {fmt(selected.axisD, 1)} mm → <b>{fmt(m.get(selected), m.dec)} {m.unit}</b>
            </span>
          )}
        </div>

        <svg
          ref={svgRef}
          className="chart"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${axisLabel}に対する${m.label}のグラフ`}
          onPointerDown={(ev) => {
            dragging.current = true;
            (ev.target as Element).setPointerCapture?.(ev.pointerId);
            pointerAxis(ev);
          }}
          onPointerMove={(ev) => dragging.current && pointerAxis(ev)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          {yticks.map((v) => (
            <g key={v}>
              <line x1={ml} x2={ml + pw} y1={Y(v)} y2={Y(v)} className="grid" />
              <text x={ml - 8} y={Y(v) + 4} textAnchor="end" className="tick">
                {fmt(v, v < 1 ? 2 : v < 10 ? 1 : 0)}
              </text>
            </g>
          ))}
          {[20, 40, 60, 80, 100, 120].map((d) => (
            <g key={d}>
              <line x1={X(d)} x2={X(d)} y1={mt} y2={mt + ph} className="grid" />
              <text x={X(d)} y={mt + ph + 20} textAnchor="middle" className="tick">
                {d}
              </text>
            </g>
          ))}
          <line x1={ml} x2={ml + pw} y1={mt + ph} y2={mt + ph} className="axis" />
          <line x1={ml} x2={ml} y1={mt} y2={mt + ph} className="axis" />
          <text x={ml + pw / 2} y={H - 6} textAnchor="middle" className="axis-label">
            {axisLabel} [mm]
          </text>
          {points.length > 1 && <path d={path} className="curve" />}
          {best && (
            <g>
              <circle cx={X(best.axisD)} cy={Y(m.get(best))} r={7} className="best" />
              <text x={X(best.axisD) - 40} y={Y(m.get(best)) + 30} textAnchor="start" className="best-label">
                最軽量 {axisLabel} {fmt(best.axisD, 1)} mm・{fmt(best.mass, 3)} kg
              </text>
            </g>
          )}
          {selected && (
            <g>
              <line x1={X(selected.axisD)} x2={X(selected.axisD)} y1={Y(m.get(selected))} y2={mt + ph} className="sel-line" />
              <circle cx={X(selected.axisD)} cy={Y(m.get(selected))} r={7} className="sel" />
            </g>
          )}
        </svg>

        <div className="diameter-row">
          <label htmlFor="diameterRange">{axisLabel}</label>
          <input
            id="diameterRange"
            type="range"
            min={D_MIN}
            max={D_MAX}
            step={0.5}
            value={selected ? selected.axisD : D_MIN}
            onChange={(ev) => selectAxis(parseFloat(ev.target.value))}
          />
          <span className="diameter-num">
            <input
              type="number"
              inputMode="decimal"
              min={D_MIN}
              max={D_MAX}
              step={0.5}
              aria-label={`${axisLabel} mm`}
              value={selected ? Math.round(selected.axisD * 10) / 10 : ""}
              onChange={(ev) => {
                const v = parseFloat(ev.target.value);
                if (Number.isFinite(v)) selectAxis(v);
              }}
            />
            mm
          </span>
          {best && (
            <button type="button" className="best-button" onClick={() => selectAxis(best.axisD)}>
              最軽量点へ
            </button>
          )}
        </div>
      </section>

      <div className="label">選んだ管</div>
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
              <div className="const-in">
                <input
                  id={`c-${f.key}`}
                  type="number"
                  inputMode="decimal"
                  step={f.step}
                  value={constText[f.key]}
                  onChange={(ev) => setConstText((s) => ({ ...s, [f.key]: ev.target.value }))}
                />
                <span>{f.unit}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="note">
          肉厚は目標EIから逆算し、積層数に切り上げます。0°繊維のみの円管の概算で、局部座屈・楕円化・ねじれ・接合部は未考慮です。
        </p>
      </section>
    </div>
  );
}
