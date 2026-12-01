import React from 'react';
import { HybridRunResult } from '../types/hybrid';

interface ComparisonViewProps {
  result: HybridRunResult;
}

export const ComparisonView: React.FC<ComparisonViewProps> = ({ result }) => {
  const { benchmarks, psoConvergence, testSamples, totalPipelineTimeMs } = result;

  // Test predictions SVG chart
  const svgW = 840;
  const svgH = 260;
  const padL = 46;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const displayedSamples = testSamples.slice(0, 50);
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const s of displayedSamples) {
    tMin = Math.min(tMin, s.actualTemp, s.fuzzyBaselineTemp, s.hybridPredictedTemp);
    tMax = Math.max(tMax, s.actualTemp, s.fuzzyBaselineTemp, s.hybridPredictedTemp);
  }
  if (!Number.isFinite(tMin)) {
    tMin = 0;
    tMax = 35;
  }
  tMin = Math.floor(tMin - 2);
  tMax = Math.ceil(tMax + 2);
  const tSpan = Math.max(1, tMax - tMin);

  const xPred = (i: number) =>
    displayedSamples.length <= 1 ? padL : padL + (i / (displayedSamples.length - 1)) * plotW;
  const yPred = (v: number) => padT + plotH - ((v - tMin) / tSpan) * plotH;

  const actualPath = displayedSamples
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xPred(i).toFixed(1)} ${yPred(s.actualTemp).toFixed(1)}`)
    .join(' ');
  const fuzzyPath = displayedSamples
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xPred(i).toFixed(1)} ${yPred(s.fuzzyBaselineTemp).toFixed(1)}`)
    .join(' ');
  const hybridPath = displayedSamples
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xPred(i).toFixed(1)} ${yPred(s.hybridPredictedTemp).toFixed(1)}`)
    .join(' ');

  // PSO Convergence SVG geometry
  const psoW = 840;
  const psoH = 210;
  const psoPlotW = psoW - padL - padR;
  const psoPlotH = psoH - padT - padB;
  const psoMin = Math.min(...psoConvergence, 0);
  const psoMax = Math.max(...psoConvergence, 0.1);
  const psoSpan = Math.max(1e-4, psoMax - psoMin);

  const xPso = (i: number) =>
    psoConvergence.length <= 1 ? padL : padL + (i / (psoConvergence.length - 1)) * psoPlotW;
  const yPso = (v: number) => padT + psoPlotH - ((v - psoMin) / psoSpan) * psoPlotH;

  const psoPath = psoConvergence
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xPso(i).toFixed(1)} ${yPso(v).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-6">
      {/* Benchmark Metrics Table */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Порівняльний аналіз точності та швидкодії методів
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Оцінка на тестовій вибірці (20% від {result.stats.count.toLocaleString('uk-UA')} метеозаписів) · Загальний час конвеєра: {totalPipelineTimeMs.toFixed(1)} мс
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2.5 pr-4 font-semibold">Метод / Модель</th>
                <th className="py-2.5 px-4 font-semibold">Функціональна роль</th>
                <th className="py-2.5 px-4 font-semibold text-right">RMSE (°C)</th>
                <th className="py-2.5 px-4 font-semibold text-right">MAE (°C)</th>
                <th className="py-2.5 px-4 font-semibold text-right">R²</th>
                <th className="py-2.5 pl-4 font-semibold text-right">Час навчання (мс)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {benchmarks.map((b, idx) => {
                const isHybrid = idx === benchmarks.length - 1;
                return (
                  <tr
                    key={b.name}
                    className={isHybrid ? 'bg-teal-50/40 font-medium' : 'hover:bg-slate-50'}
                  >
                    <td className="py-3 pr-4 text-slate-900">{b.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{b.methodRole}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {b.rmse.toFixed(3)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {b.mae.toFixed(3)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-700 font-semibold">
                      {b.r2.toFixed(4)}
                    </td>
                    <td className="py-3 pl-4 text-right font-mono tabular-nums text-slate-700">
                      {b.trainTimeMs.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Predicted vs Actual Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Прогноз vs Фактичні значення температури (перші 50 точок тесту)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Порівняння базової нечіткої моделі та гібридної PSO-оптимізованої системи
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
            <span className="text-slate-900 font-semibold">Фактичні дані</span>
            <span className="text-teal-700 font-semibold">Гібрид (PSO + Нечітка)</span>
            <span className="text-amber-600">Базова нечітка</span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[600px] h-auto">
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const val = (tMin + frac * tSpan).toFixed(0);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeWidth={1}
                    strokeDasharray={frac === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {val}°C
                  </text>
                </g>
              );
            })}
            <path d={fuzzyPath} fill="none" stroke="#d97706" strokeWidth={1.5} strokeDasharray="4 3" />
            <path d={actualPath} fill="none" stroke="#0f172a" strokeWidth={2.2} />
            <path d={hybridPath} fill="none" stroke="#0f766e" strokeWidth={2} strokeDasharray="6 2" />

            {displayedSamples.map((s, i) => {
              if (i % 10 !== 0 && i !== displayedSamples.length - 1) return null;
              return (
                <text
                  key={s.index}
                  x={xPred(i)}
                  y={svgH - 8}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  #{s.index}
                </text>
              );
            })}
          </svg>
        </div>
      </div>

      {/* PSO Swarm Convergence */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Крива збіжності ройової оптимізації (PSO)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Нормалізована глобальна похибка RMSE рою з {result.config.psoParticles} частинок за {psoConvergence.length} ітерацій
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-700">
            Фінальний RMSE (норм.): {psoConvergence[psoConvergence.length - 1]?.toFixed(4)}
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${psoW} ${psoH}`} className="w-full min-w-[600px] h-auto">
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + psoPlotH * (1 - frac);
              const val = (psoMin + frac * psoSpan).toFixed(3);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={psoW - padR}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeWidth={1}
                    strokeDasharray={frac === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {val}
                  </text>
                </g>
              );
            })}
            <path d={psoPath} fill="none" stroke="#0284c7" strokeWidth={2.25} />
            {psoConvergence.map((_, i) => {
              const step = Math.max(1, Math.floor(psoConvergence.length / 7));
              if (i % step !== 0 && i !== psoConvergence.length - 1) return null;
              return (
                <text
                  key={i}
                  x={xPso(i)}
                  y={psoH - 8}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  Ітер. {i + 1}
                </text>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
