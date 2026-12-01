import { useCallback, useEffect, useState } from 'react';
import { ComparisonView } from './components/ComparisonView';
import { ControlSidebar } from './components/ControlSidebar';
import { DataTableView } from './components/DataTableView';
import { ForecastRiskView } from './components/ForecastRiskView';
import { ScheduleView } from './components/ScheduleView';
import { DEFAULT_HYBRID_CONFIG, executeHybridPipeline } from './engine/hybridPipeline';
import { HybridConfig, HybridRunResult } from './types/hybrid';

type ActiveTab = 'forecast' | 'schedule' | 'comparison' | 'data';

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'forecast', label: 'Прогноз і ризик' },
  { id: 'schedule', label: 'Розклад техніки' },
  { id: 'comparison', label: 'Порівняння методів' },
  { id: 'data', label: 'Таблиця даних' },
];

export default function App() {
  const [config, setConfig] = useState<HybridConfig>(DEFAULT_HYBRID_CONFIG);
  const [result, setResult] = useState<HybridRunResult | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('forecast');
  const [isRunning, setIsRunning] = useState<boolean>(true);

  const runPipeline = useCallback((targetConfig: HybridConfig) => {
    setIsRunning(true);
    setTimeout(() => {
      const nextResult = executeHybridPipeline(targetConfig);
      setResult(nextResult);
      setIsRunning(false);
    }, 16);
  }, []);

  useEffect(() => {
    runPipeline(DEFAULT_HYBRID_CONFIG);
  }, [runPipeline]);

  const handleReset = () => {
    setConfig(DEFAULT_HYBRID_CONFIG);
    runPipeline(DEFAULT_HYBRID_CONFIG);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar: 3-zone contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('forecast');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            АгроМетео Оптимізатор
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-teal-700 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 hidden sm:block">
            <button
              type="button"
              onClick={() => runPipeline(config)}
              disabled={isRunning}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRunning ? 'Розрахунок...' : 'Оновити розрахунок'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 flex flex-col lg:flex-row gap-6">
        <ControlSidebar
          config={config}
          onChange={setConfig}
          onRun={() => runPipeline(config)}
          onReset={handleReset}
          isRunning={isRunning}
        />

        <div className="flex-1 min-w-0">
          {!result ? (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                Генерація метеорологічних даних та оптимізація розкладу...
              </p>
            </div>
          ) : (
            <div className={isRunning ? 'opacity-60 pointer-events-none transition-opacity' : 'transition-opacity'}>
              {activeTab === 'forecast' && <ForecastRiskView result={result} />}
              {activeTab === 'schedule' && <ScheduleView result={result} />}
              {activeTab === 'comparison' && <ComparisonView result={result} />}
              {activeTab === 'data' && <DataTableView result={result} />}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
