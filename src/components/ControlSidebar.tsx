import React from 'react';
import { HybridConfig, SeasonMode } from '../types/hybrid';

interface ControlSidebarProps {
  config: HybridConfig;
  onChange: (next: HybridConfig) => void;
  onRun: () => void;
  onReset: () => void;
  isRunning: boolean;
}

const SEASONS: { value: SeasonMode; label: string }[] = [
  { value: 'spring', label: 'Весна' },
  { value: 'summer', label: 'Літо' },
  { value: 'autumn', label: 'Осінь' },
];

const HORIZONS = [24, 48, 72];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  config,
  onChange,
  onRun,
  onReset,
  isRunning,
}) => {
  const update = <K extends keyof HybridConfig>(key: K, value: HybridConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <aside className="w-full lg:w-[310px] shrink-0 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-5 self-start">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="text-sm font-semibold text-slate-900">Параметри моделі</h2>
        <button
          type="button"
          onClick={onReset}
          className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          Скинути
        </button>
      </div>

      {/* Метеостанція та вибірка */}
      <section className="flex flex-col gap-3.5">
        <h3 className="text-xs font-semibold text-slate-500 tracking-wide">
          Метеодані та вибірка
        </h3>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">
            Сезонний режим
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
            {SEASONS.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => update('seasonMode', s.value)}
                className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  config.seasonMode === s.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="recordCount" className="font-medium text-slate-700">
              Кількість записів
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.recordCount.toLocaleString('uk-UA')}
            </span>
          </div>
          <input
            id="recordCount"
            type="range"
            min={10000}
            max={50000}
            step={5000}
            value={config.recordCount}
            onChange={(e) => update('recordCount', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] font-mono text-slate-400">
            <span>10 000</span>
            <span>50 000</span>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="windowSize" className="font-medium text-slate-700">
              Ковзне вікно
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.windowSize} год
            </span>
          </div>
          <input
            id="windowSize"
            type="range"
            min={6}
            max={24}
            step={2}
            value={config.windowSize}
            onChange={(e) => update('windowSize', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">
            Горизонт прогнозу
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => update('forecastHorizonHours', h)}
                className={`py-1.5 px-2 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap ${
                  config.forecastHorizonHours === h
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {h} год
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* Ройовий інтелект (PSO) */}
      <section className="flex flex-col gap-3.5">
        <h3 className="text-xs font-semibold text-slate-500 tracking-wide">
          Ройовий інтелект (PSO)
        </h3>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="psoParticles" className="font-medium text-slate-700">
              Частинок у рої
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.psoParticles}
            </span>
          </div>
          <input
            id="psoParticles"
            type="range"
            min={14}
            max={44}
            step={2}
            value={config.psoParticles}
            onChange={(e) => update('psoParticles', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="psoIterations" className="font-medium text-slate-700">
              Ітерацій оптимізації
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.psoIterations}
            </span>
          </div>
          <input
            id="psoIterations"
            type="range"
            min={15}
            max={70}
            step={5}
            value={config.psoIterations}
            onChange={(e) => update('psoIterations', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* Еволюційний алгоритм та нечіткий поріг */}
      <section className="flex flex-col gap-3.5">
        <h3 className="text-xs font-semibold text-slate-500 tracking-wide">
          Еволюційний планувальник та ризик
        </h3>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="eaPopulation" className="font-medium text-slate-700">
              Розмір популяції ЕА
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.eaPopulation}
            </span>
          </div>
          <input
            id="eaPopulation"
            type="range"
            min={20}
            max={80}
            step={4}
            value={config.eaPopulation}
            onChange={(e) => update('eaPopulation', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="eaGenerations" className="font-medium text-slate-700">
              Кількість поколінь ЕА
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.eaGenerations}
            </span>
          </div>
          <input
            id="eaGenerations"
            type="range"
            min={20}
            max={90}
            step={5}
            value={config.eaGenerations}
            onChange={(e) => update('eaGenerations', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="eaMutationRate" className="font-medium text-slate-700">
              Ймовірність мутації
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {config.eaMutationRate.toFixed(2)}
            </span>
          </div>
          <input
            id="eaMutationRate"
            type="range"
            min={0.05}
            max={0.35}
            step={0.01}
            value={config.eaMutationRate}
            onChange={(e) => update('eaMutationRate', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="maxRiskThreshold" className="font-medium text-slate-700">
              Допустимий поріг ризику
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {Math.round(config.maxRiskThreshold * 100)}%
            </span>
          </div>
          <input
            id="maxRiskThreshold"
            type="range"
            min={0.30}
            max={0.75}
            step={0.05}
            value={config.maxRiskThreshold}
            onChange={(e) => update('maxRiskThreshold', Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
        </div>
      </section>

      <button
        type="button"
        onClick={onRun}
        disabled={isRunning}
        className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
      >
        {isRunning ? 'Виконується оптимізація...' : 'Запустити оптимізацію'}
      </button>
    </aside>
  );
};
