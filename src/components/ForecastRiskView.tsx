import React, { useMemo, useState } from 'react';
import { evaluateFuzzyWeatherRisk } from '../engine/fuzzyLogic';
import { ForecastPoint, HybridRunResult, OperationType } from '../types/hybrid';

interface ForecastRiskViewProps {
  result: HybridRunResult;
}

const OPERATION_NAMES: Record<OperationType, string> = {
  harvesting: 'Збирання врожаю',
  spraying: 'Обприскування (ЗЗР)',
  tillage: 'Культивація ґрунту',
  seeding: 'Сівба культур',
};

function riskTextColor(level: string): string {
  if (level === 'Низький') return 'text-emerald-700';
  if (level === 'Середній') return 'text-amber-700';
  return 'text-rose-700';
}

function riskBarColor(score: number): string {
  if (score < 0.35) return 'bg-emerald-600';
  if (score < 0.62) return 'bg-amber-500';
  return 'bg-rose-600';
}

export const ForecastRiskView: React.FC<ForecastRiskViewProps> = ({ result }) => {
  const { forecast, benchmarks, optimizedSchedule } = result;
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [manualMode, setManualMode] = useState<boolean>(false);
  const [manualTemp, setManualTemp] = useState<number>(21);
  const [manualHum, setManualHum] = useState<number>(58);
  const [manualWind, setManualWind] = useState<number>(4.2);
  const [manualPrecip, setManualPrecip] = useState<number>(0);

  const [showTemp, setShowTemp] = useState(true);
  const [showWind, setShowWind] = useState(true);
  const [showPrecip, setShowPrecip] = useState(true);
  const [showRisk, setShowRisk] = useState(true);

  const safeIdx = Math.min(selectedIdx, Math.max(0, forecast.length - 1));
  const activePoint: ForecastPoint | undefined = forecast[safeIdx];

  const summary = useMemo(() => {
    if (forecast.length === 0) {
      return { minT: 0, maxT: 0, avgRisk: 0, safeHours: 0, maxWind: 0, totalRain: 0 };
    }
    let minT = Infinity;
    let maxT = -Infinity;
    let riskSum = 0;
    let safeHours = 0;
    let maxWind = 0;
    let totalRain = 0;

    for (const p of forecast) {
      if (p.temperature < minT) minT = p.temperature;
      if (p.temperature > maxT) maxT = p.temperature;
      riskSum += p.fuzzyRisk.riskScore;
      if (p.fuzzyRisk.riskScore <= result.config.maxRiskThreshold) safeHours++;
      if (p.windSpeed > maxWind) maxWind = p.windSpeed;
      totalRain += p.precipitation;
    }

    return {
      minT,
      maxT,
      avgRisk: riskSum / forecast.length,
      safeHours,
      maxWind,
      totalRain,
    };
  }, [forecast, result.config.maxRiskThreshold]);

  const hybridBench = benchmarks[2] ?? benchmarks[0];

  const inspectedFuzzy = useMemo(() => {
    if (manualMode) {
      return evaluateFuzzyWeatherRisk(manualTemp, manualHum, manualWind, manualPrecip);
    }
    return activePoint?.fuzzyRisk ?? evaluateFuzzyWeatherRisk(20, 60, 4, 0);
  }, [manualMode, manualTemp, manualHum, manualWind, manualPrecip, activePoint]);

  const inspectedWeather = manualMode
    ? {
        label: 'Ручне моделювання сценарію',
        temperature: manualTemp,
        humidity: manualHum,
        windSpeed: manualWind,
        precipitation: manualPrecip,
      }
    : {
        label: activePoint ? `${activePoint.timestamp} (Крок +${activePoint.step} год)` : '—',
        temperature: activePoint?.temperature ?? 0,
        humidity: activePoint?.humidity ?? 0,
        windSpeed: activePoint?.windSpeed ?? 0,
        precipitation: activePoint?.precipitation ?? 0,
      };

  // SVG Chart Geometry
  const svgW = 860;
  const svgH = 290;
  const padL = 48;
  const padR = 48;
  const padT = 20;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const tempRange = useMemo(() => {
    if (forecast.length === 0) return { min: 0, max: 35 };
    let mn = Infinity;
    let mx = -Infinity;
    for (const p of forecast) {
      if (p.temperature < mn) mn = p.temperature;
      if (p.temperature > mx) mx = p.temperature;
    }
    return { min: Math.floor(mn - 3), max: Math.ceil(mx + 3) };
  }, [forecast]);

  const xCoord = (i: number) =>
    forecast.length <= 1 ? padL : padL + (i / (forecast.length - 1)) * plotW;

  const yTemp = (t: number) =>
    padT + plotH - ((t - tempRange.min) / Math.max(1, tempRange.max - tempRange.min)) * plotH;

  const yPct = (v01: number) => padT + plotH - v01 * plotH;

  const yWind = (w: number) => padT + plotH - (Math.min(20, w) / 20) * plotH;

  const buildPath = (fn: (p: ForecastPoint, i: number) => [number, number]) =>
    forecast
      .map((p, i) => {
        const [x, y] = fn(p, i);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

  const tempPath = buildPath((p, i) => [xCoord(i), yTemp(p.temperature)]);
  const riskPath = buildPath((p, i) => [xCoord(i), yPct(p.fuzzyRisk.riskScore)]);
  const windPath = buildPath((p, i) => [xCoord(i), yWind(p.windSpeed)]);

  const avgRiskLabel =
    summary.avgRisk < 0.35 ? 'Низький' : summary.avgRisk < 0.62 ? 'Середній' : 'Високий';

  return (
    <div className="flex flex-col gap-6">
      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Діапазон температури</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {summary.minT.toFixed(1)} – {summary.maxT.toFixed(1)}
            </span>
            <span className="text-xs font-mono text-slate-400">°C</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Опади сумарно: {summary.totalRain.toFixed(1)} мм · Вітер до {summary.maxWind.toFixed(1)} м/с
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Середній нечіткий ризик</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {(summary.avgRisk * 100).toFixed(1)}
              <span className="text-xs font-mono text-slate-400 ml-0.5">%</span>
            </span>
            <span className={`text-xs font-semibold ${riskTextColor(avgRiskLabel)}`}>
              {avgRiskLabel}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Поріг допуску: {Math.round(result.config.maxRiskThreshold * 100)}%
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Сприятливе вікно робіт</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {summary.safeHours} / {forecast.length}
            </span>
            <span className="text-xs font-mono text-slate-400">год</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Очікуваний виробіток: {optimizedSchedule.expectedAreaHa.toFixed(1)} га
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Точність прогнозу (PSO)</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              R² {hybridBench?.r2.toFixed(3)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            RMSE: {hybridBench?.rmse.toFixed(3)} °C · MAE: {hybridBench?.mae.toFixed(3)} °C
          </div>
        </div>
      </div>

      {/* Main Forecast Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Прогноз погодних умов та нечіткого ризику ({result.config.forecastHorizonHours} год)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Наведіть або натисніть на точку графіка для перегляду нечітких правил на відповідну годину
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowTemp((v) => !v)}
              className={`px-2.5 py-1 rounded border transition-colors whitespace-nowrap ${
                showTemp
                  ? 'border-teal-700 bg-teal-50 text-teal-800 font-medium'
                  : 'border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
            >
              Температура (°C)
            </button>
            <button
              type="button"
              onClick={() => setShowRisk((v) => !v)}
              className={`px-2.5 py-1 rounded border transition-colors whitespace-nowrap ${
                showRisk
                  ? 'border-rose-600 bg-rose-50 text-rose-800 font-medium'
                  : 'border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
            >
              Ризик (%)
            </button>
            <button
              type="button"
              onClick={() => setShowWind((v) => !v)}
              className={`px-2.5 py-1 rounded border transition-colors whitespace-nowrap ${
                showWind
                  ? 'border-sky-600 bg-sky-50 text-sky-800 font-medium'
                  : 'border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
            >
              Вітер (м/с)
            </button>
            <button
              type="button"
              onClick={() => setShowPrecip((v) => !v)}
              className={`px-2.5 py-1 rounded border transition-colors whitespace-nowrap ${
                showPrecip
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-800 font-medium'
                  : 'border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
            >
              Опади (мм)
            </button>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full min-w-[640px] h-auto select-none cursor-crosshair"
            onMouseMove={(e) => {
              if (forecast.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * svgW;
              const norm = Math.max(0, Math.min(1, (relX - padL) / plotW));
              const idx = Math.round(norm * (forecast.length - 1));
              setSelectedIdx(idx);
              if (manualMode) setManualMode(false);
            }}
            onClick={(e) => {
              if (forecast.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * svgW;
              const norm = Math.max(0, Math.min(1, (relX - padL) / plotW));
              const idx = Math.round(norm * (forecast.length - 1));
              setSelectedIdx(idx);
              setManualMode(false);
            }}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const tLabel = (tempRange.min + frac * (tempRange.max - tempRange.min)).toFixed(0);
              const rLabel = Math.round(frac * 100);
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
                    {tLabel}°
                  </text>
                  <text
                    x={svgW - padR + 8}
                    y={y + 4}
                    textAnchor="start"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {rLabel}%
                  </text>
                </g>
              );
            })}

            {/* Risk threshold line */}
            <line
              x1={padL}
              y1={yPct(result.config.maxRiskThreshold)}
              x2={svgW - padR}
              y2={yPct(result.config.maxRiskThreshold)}
              stroke="#d97706"
              strokeWidth={1}
              strokeDasharray="6 4"
              opacity={0.7}
            />

            {/* Precipitation bars */}
            {showPrecip &&
              forecast.map((p, i) => {
                if (p.precipitation <= 0.05) return null;
                const barH = Math.min(plotH, (p.precipitation / 12) * plotH);
                const x = xCoord(i);
                const barW = Math.max(3, plotW / forecast.length - 2);
                return (
                  <rect
                    key={p.step}
                    x={x - barW / 2}
                    y={padT + plotH - barH}
                    width={barW}
                    height={barH}
                    fill="#4f46e5"
                    opacity={0.28}
                    rx={1}
                  />
                );
              })}

            {/* Wind Speed dashed curve */}
            {showWind && (
              <path
                d={windPath}
                fill="none"
                stroke="#0284c7"
                strokeWidth={1.75}
                strokeDasharray="4 3"
              />
            )}

            {/* Fuzzy Risk curve */}
            {showRisk && (
              <path d={riskPath} fill="none" stroke="#e11d48" strokeWidth={2} />
            )}

            {/* Temperature curve */}
            {showTemp && (
              <path d={tempPath} fill="none" stroke="#0f766e" strokeWidth={2.5} />
            )}

            {/* X-axis labels */}
            {forecast.map((p, i) => {
              const stepEvery = forecast.length > 48 ? 8 : forecast.length > 24 ? 6 : 3;
              if (i % stepEvery !== 0 && i !== forecast.length - 1) return null;
              return (
                <text
                  key={p.step}
                  x={xCoord(i)}
                  y={svgH - 10}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {p.timestamp.slice(11, 16)}
                </text>
              );
            })}

            {/* Active crosshair */}
            {activePoint && (
              <g>
                <line
                  x1={xCoord(safeIdx)}
                  y1={padT}
                  x2={xCoord(safeIdx)}
                  y2={padT + plotH}
                  stroke="#0f172a"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {showTemp && (
                  <circle
                    cx={xCoord(safeIdx)}
                    cy={yTemp(activePoint.temperature)}
                    r={4}
                    fill="#0f766e"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}
                {showRisk && (
                  <circle
                    cx={xCoord(safeIdx)}
                    cy={yPct(activePoint.fuzzyRisk.riskScore)}
                    r={4}
                    fill="#e11d48"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            )}
          </svg>
        </div>

        {/* Active point telemetry bar */}
        {activePoint && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="font-mono text-slate-700 font-medium">
              {activePoint.timestamp} · Година +{activePoint.step}
            </div>
            <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums text-slate-700">
              <span>Темп: <strong className="text-teal-700">{activePoint.temperature.toFixed(1)} °C</strong></span>
              <span>Вологість: <strong>{activePoint.humidity.toFixed(0)}%</strong></span>
              <span>Вітер: <strong className="text-sky-700">{activePoint.windSpeed.toFixed(1)} м/с</strong></span>
              <span>Опади: <strong className="text-indigo-700">{activePoint.precipitation.toFixed(2)} мм</strong></span>
              <span>
                Ризик:{' '}
                <strong className={riskTextColor(activePoint.fuzzyRisk.riskLevel)}>
                  {(activePoint.fuzzyRisk.riskScore * 100).toFixed(1)}% ({activePoint.fuzzyRisk.riskLevel})
                </strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Fuzzy Logic Inference & Interactive Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Fuzzification & Membership Functions */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Нечітка оцінка погодного ризику
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{inspectedWeather.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setManualMode((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                  manualMode
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {manualMode ? 'Повернути до прогнозу' : 'Ручна перевірка умов'}
              </button>
            </div>

            {manualMode && (
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md mb-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Темп.</span>
                    <span className="font-mono font-semibold">{manualTemp}°C</span>
                  </div>
                  <input
                    type="range"
                    min={-5}
                    max={38}
                    step={0.5}
                    value={manualTemp}
                    onChange={(e) => setManualTemp(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Вологість</span>
                    <span className="font-mono font-semibold">{manualHum}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={99}
                    step={1}
                    value={manualHum}
                    onChange={(e) => setManualHum(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Вітер</span>
                    <span className="font-mono font-semibold">{manualWind} м/с</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={18}
                    step={0.5}
                    value={manualWind}
                    onChange={(e) => setManualWind(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Опади</span>
                    <span className="font-mono font-semibold">{manualPrecip} мм</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.2}
                    value={manualPrecip}
                    onChange={(e) => setManualPrecip(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
              </div>
            )}

            {/* Membership table */}
            <div className="space-y-3 mt-2">
              <div className="grid grid-cols-4 text-xs text-slate-500 border-b border-slate-100 pb-1.5">
                <span>Параметр</span>
                <span className="text-right font-mono">Низьк. / Сл.</span>
                <span className="text-right font-mono">Опт. / Пом.</span>
                <span className="text-right font-mono">Вис. / Сильн.</span>
              </div>
              <div className="grid grid-cols-4 text-xs items-center">
                <span className="font-medium text-slate-800">Темп. ({inspectedWeather.temperature}°C)</span>
                <span className="text-right font-mono tabular-nums text-slate-600">{inspectedFuzzy.inputs.temp.low.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-emerald-700 font-medium">{inspectedFuzzy.inputs.temp.optimal.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-slate-600">{inspectedFuzzy.inputs.temp.high.toFixed(2)}</span>
              </div>
              <div className="grid grid-cols-4 text-xs items-center">
                <span className="font-medium text-slate-800">Вологість ({inspectedWeather.humidity}%)</span>
                <span className="text-right font-mono tabular-nums text-slate-600">{inspectedFuzzy.inputs.humidity.low.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-emerald-700 font-medium">{inspectedFuzzy.inputs.humidity.moderate.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-slate-600">{inspectedFuzzy.inputs.humidity.high.toFixed(2)}</span>
              </div>
              <div className="grid grid-cols-4 text-xs items-center">
                <span className="font-medium text-slate-800">Вітер ({inspectedWeather.windSpeed} м/с)</span>
                <span className="text-right font-mono tabular-nums text-emerald-700 font-medium">{inspectedFuzzy.inputs.wind.calm.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-slate-600">{inspectedFuzzy.inputs.wind.moderate.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-rose-700 font-medium">{inspectedFuzzy.inputs.wind.strong.toFixed(2)}</span>
              </div>
              <div className="grid grid-cols-4 text-xs items-center">
                <span className="font-medium text-slate-800">Опади ({inspectedWeather.precipitation} мм)</span>
                <span className="text-right font-mono tabular-nums text-emerald-700 font-medium">{inspectedFuzzy.inputs.precip.none.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-amber-700">{inspectedFuzzy.inputs.precip.light.toFixed(2)}</span>
                <span className="text-right font-mono tabular-nums text-rose-700 font-medium">{inspectedFuzzy.inputs.precip.heavy.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Crisp Defuzzified Risk Summary */}
          <div className="pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">Дефазифікований індекс ризику</span>
              <span className={`font-mono font-semibold ${riskTextColor(inspectedFuzzy.riskLevel)}`}>
                {(inspectedFuzzy.riskScore * 100).toFixed(1)}% · {inspectedFuzzy.riskLevel}
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${riskBarColor(inspectedFuzzy.riskScore)}`}
                style={{ width: `${Math.round(inspectedFuzzy.riskScore * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mt-2">
              <span>μ(Низький) = {inspectedFuzzy.riskDegrees.low.toFixed(2)}</span>
              <span>μ(Середній) = {inspectedFuzzy.riskDegrees.medium.toFixed(2)}</span>
              <span>μ(Високий) = {inspectedFuzzy.riskDegrees.high.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Right: Suitability & Active Rules */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Придатність умов для сільгоспоперацій
            </h3>
            <div className="space-y-3">
              {(Object.keys(OPERATION_NAMES) as OperationType[]).map((op) => {
                const val = inspectedFuzzy.operationSuitability[op];
                const pct = Math.round(val * 100);
                return (
                  <div key={op}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">{OPERATION_NAMES[op]}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${
                          val >= 0.65
                            ? 'bg-teal-600'
                            : val >= 0.4
                            ? 'bg-amber-500'
                            : 'bg-rose-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-900 mb-2.5">
              Активовані нечіткі правила (топ-5)
            </h3>
            {inspectedFuzzy.activeRules.length === 0 ? (
              <p className="text-xs text-slate-500">Жодне правило не перевищило поріг активації.</p>
            ) : (
              <div className="space-y-2">
                {inspectedFuzzy.activeRules.slice(0, 5).map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-start justify-between gap-3 text-xs py-1.5 border-b border-slate-100 last:border-b-0"
                  >
                    <span className="text-slate-700 leading-snug">{rule.description}</span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                      α={rule.strength.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
