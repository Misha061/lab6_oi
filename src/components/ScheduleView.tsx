import React, { useState } from 'react';
import { HybridRunResult } from '../types/hybrid';

interface ScheduleViewProps {
  result: HybridRunResult;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({ result }) => {
  const { optimizedSchedule, baselineSchedule, machineryUnits, eaConvergence } = result;
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);

  const safeSlotIdx = Math.min(selectedSlotIdx, Math.max(0, optimizedSchedule.slots.length - 1));
  const selectedSlot = optimizedSchedule.slots[safeSlotIdx];

  const riskReductionPct =
    baselineSchedule.averageRiskOnWork > 0
      ? ((baselineSchedule.averageRiskOnWork - optimizedSchedule.averageRiskOnWork) /
          baselineSchedule.averageRiskOnWork) *
        100
      : 0;

  const areaGain = optimizedSchedule.expectedAreaHa - baselineSchedule.expectedAreaHa;

  // EA Convergence SVG geometry
  const svgW = 820;
  const svgH = 220;
  const padL = 52;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  let minFit = Infinity;
  let maxFit = -Infinity;
  for (const pt of eaConvergence) {
    if (pt.meanFitness < minFit) minFit = pt.meanFitness;
    if (pt.bestFitness > maxFit) maxFit = pt.bestFitness;
  }
  if (!Number.isFinite(minFit)) {
    minFit = 0;
    maxFit = 100;
  }
  const fitSpan = Math.max(1, maxFit - minFit);

  const xEA = (i: number) =>
    eaConvergence.length <= 1 ? padL : padL + (i / (eaConvergence.length - 1)) * plotW;
  const yEA = (val: number) => padT + plotH - ((val - minFit) / fitSpan) * plotH;

  const bestFitPath = eaConvergence
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xEA(i).toFixed(1)} ${yEA(pt.bestFitness).toFixed(1)}`)
    .join(' ');
  const meanFitPath = eaConvergence
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xEA(i).toFixed(1)} ${yEA(pt.meanFitness).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-6">
      {/* Baseline vs Optimized Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Оптимізований розклад (ЕА + Нечітка логіка)
            </h3>
            <span className="text-xs font-mono font-semibold text-teal-700">
              Фітнес: {optimizedSchedule.fitnessScore.toFixed(1)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-slate-500">Опрацьована площа</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {optimizedSchedule.expectedAreaHa.toFixed(1)} <span className="text-xs text-slate-400">га</span>
              </div>
              <div className="text-xs font-mono text-emerald-700 mt-0.5">
                {areaGain >= 0 ? `+${areaGain.toFixed(1)}` : areaGain.toFixed(1)} га до базового
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Середній ризик у роботі</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {(optimizedSchedule.averageRiskOnWork * 100).toFixed(1)}%
              </div>
              <div className="text-xs font-mono text-emerald-700 mt-0.5">
                Зниження ризику: {riskReductionPct >= 0 ? `-${riskReductionPct.toFixed(1)}%` : `+${Math.abs(riskReductionPct).toFixed(1)}%`}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Відпрацьовано годин</div>
              <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {optimizedSchedule.totalWorkHours} / {optimizedSchedule.targetTotalHours} год
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Годин високого ризику</div>
              <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {optimizedSchedule.highRiskHoursWorked} год
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <h3 className="text-sm font-semibold text-slate-700">
              Базовий фіксований графік (08:00–18:00)
            </h3>
            <span className="text-xs font-mono text-slate-500">
              Фітнес: {baselineSchedule.fitnessScore.toFixed(1)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-slate-500">Опрацьована площа</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-700 mt-0.5">
                {baselineSchedule.expectedAreaHa.toFixed(1)} <span className="text-xs text-slate-400">га</span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">Без адаптації до погоди</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Середній ризик у роботі</div>
              <div className="text-xl font-mono font-semibold tabular-nums text-slate-700 mt-0.5">
                {(baselineSchedule.averageRiskOnWork * 100).toFixed(1)}%
              </div>
              <div className="text-xs text-slate-400 mt-0.5">Фіксована зміна</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Відпрацьовано годин</div>
              <div className="text-base font-mono font-semibold tabular-nums text-slate-700 mt-0.5">
                {baselineSchedule.totalWorkHours} / {baselineSchedule.targetTotalHours} год
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Годин високого ризику</div>
              <div className="text-base font-mono font-semibold tabular-nums text-rose-700 mt-0.5">
                {baselineSchedule.highRiskHoursWorked} год
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Machinery Schedule Gantt Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Розклад роботи сільськогосподарської техніки (2-годинні слоти)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Натисніть на будь-який часовий інтервал для перегляду деталей погодних умов та ефективності
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span>Активно (сприятливо): зелений</span>
            <span aria-hidden="true">·</span>
            <span>Ризик вище порогу: бурштиновий</span>
            <span aria-hidden="true">·</span>
            <span>Простій: сірий</span>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="sticky left-0 z-10 bg-slate-50 text-left font-semibold text-slate-700 px-3 py-2.5 min-w-[200px] border-r border-slate-200">
                  Техніка / Операція
                </th>
                {optimizedSchedule.slots.map((slot, idx) => {
                  const isSelected = idx === safeSlotIdx;
                  return (
                    <th
                      key={slot.slotIndex}
                      onClick={() => setSelectedSlotIdx(idx)}
                      className={`px-2 py-2 text-center font-mono cursor-pointer transition-colors min-w-[68px] border-r border-slate-100 last:border-r-0 ${
                        isSelected ? 'bg-teal-50 text-teal-900' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-semibold">{slot.startTime.slice(11, 16)}</div>
                      <div className="text-[10px] text-slate-400">
                        {slot.avgTemperature.toFixed(0)}° · {(slot.fuzzyRisk.riskScore * 100).toFixed(0)}%
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {machineryUnits.map((unit) => {
                const unitActiveHours = optimizedSchedule.slots.reduce(
                  (acc, s) => acc + (s.assignments[unit.id]?.active ? 2 : 0),
                  0
                );
                return (
                  <tr key={unit.id} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5 border-r border-slate-200">
                      <div className="font-medium text-slate-900">{unit.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span>{unit.operationLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{unitActiveHours} год</span>
                      </div>
                    </td>
                    {optimizedSchedule.slots.map((slot, idx) => {
                      const assign = slot.assignments[unit.id];
                      const isSelected = idx === safeSlotIdx;
                      const isRisky = assign.riskAtSlot > unit.maxRiskThreshold;
                      let cellClass = 'bg-slate-50 text-slate-400';
                      let cellLabel = '—';

                      if (assign.active) {
                        if (isRisky || assign.suitability < 0.4) {
                          cellClass = 'bg-amber-50 text-amber-800 font-medium';
                        } else {
                          cellClass = 'bg-emerald-50 text-emerald-800 font-medium';
                        }
                        cellLabel = `${Math.round(assign.suitability * 100)}%`;
                      }

                      return (
                        <td
                          key={slot.slotIndex}
                          onClick={() => setSelectedSlotIdx(idx)}
                          className={`p-1.5 text-center font-mono tabular-nums cursor-pointer border-r border-slate-100 last:border-r-0 ${cellClass} ${
                            isSelected ? 'ring-1 ring-inset ring-teal-700' : ''
                          }`}
                        >
                          {cellLabel}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Selected Slot Detail Panel */}
        {selectedSlot && (
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
            <div>
              <span className="font-semibold text-slate-900 font-mono">
                Інтервал: {selectedSlot.startTime} — {selectedSlot.endTime.slice(11, 16)}
              </span>
              <div className="text-slate-600 font-mono mt-1 flex flex-wrap gap-4 tabular-nums">
                <span>Температура: {selectedSlot.avgTemperature.toFixed(1)} °C</span>
                <span>Вологість: {selectedSlot.avgHumidity.toFixed(0)}%</span>
                <span>Вітер: {selectedSlot.avgWindSpeed.toFixed(1)} м/с</span>
                <span>Опади: {selectedSlot.totalPrecipitation.toFixed(2)} мм</span>
                <span>
                  Нечіткий ризик: {(selectedSlot.fuzzyRisk.riskScore * 100).toFixed(1)}% ({selectedSlot.fuzzyRisk.riskLevel})
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {machineryUnits.map((u) => {
                const a = selectedSlot.assignments[u.id];
                return (
                  <div
                    key={u.id}
                    className="px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50 font-mono tabular-nums"
                  >
                    <span className="text-slate-700 font-sans font-medium">{u.operationLabel}: </span>
                    <span className={a.active ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                      {a.active ? `${a.effectiveHa.toFixed(1)} га` : 'Простій'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* EA Convergence Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Збіжність еволюційного алгоритму (EA) при плануванні техніки
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Динаміка найкращої та середньої пристосованості популяції за {eaConvergence.length} поколінь
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-teal-700 font-medium">Найкращий фітнес</span>
            <span className="text-slate-400">Середній по популяції</span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[580px] h-auto">
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const val = (minFit + frac * fitSpan).toFixed(0);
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
                    {val}
                  </text>
                </g>
              );
            })}
            <path d={meanFitPath} fill="none" stroke="#94a3b8" strokeWidth={1.75} strokeDasharray="4 3" />
            <path d={bestFitPath} fill="none" stroke="#0f766e" strokeWidth={2.5} />

            {eaConvergence.map((pt, i) => {
              const step = Math.max(1, Math.floor(eaConvergence.length / 8));
              if (i % step !== 0 && i !== eaConvergence.length - 1) return null;
              return (
                <text
                  key={pt.generation}
                  x={xEA(i)}
                  y={svgH - 8}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  Пок. {pt.generation}
                </text>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
