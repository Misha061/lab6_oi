import React, { useMemo, useState } from 'react';
import { evaluateFuzzyWeatherRisk } from '../engine/fuzzyLogic';
import { HybridRunResult, RiskLevel } from '../types/hybrid';

interface DataTableViewProps {
  result: HybridRunResult;
}

const PAGE_SIZE = 40;

export const DataTableView: React.FC<DataTableViewProps> = ({ result }) => {
  const { records, stats } = result;
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'Усі' | RiskLevel>('Усі');
  const [page, setPage] = useState(1);

  // Filter records efficiently (note: compute fuzzy risk lazily on candidate slice or filter cleanly)
  const filteredIndices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indices: number[] = [];

    for (let i = records.length - 1; i >= 0; i--) {
      const r = records[i];
      if (q && !r.timestamp.toLowerCase().includes(q) && !String(r.id).includes(q)) {
        continue;
      }
      if (riskFilter !== 'Усі') {
        const fuzzy = evaluateFuzzyWeatherRisk(
          r.temperature,
          r.humidity,
          r.windSpeed,
          r.precipitation
        );
        if (fuzzy.riskLevel !== riskFilter) continue;
      }
      indices.push(i);
    }
    return indices;
  }, [records, searchQuery, riskFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredIndices.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const visibleRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    const slice = filteredIndices.slice(start, start + PAGE_SIZE);
    return slice.map((idx) => {
      const rec = records[idx];
      const fuzzy = evaluateFuzzyWeatherRisk(
        rec.temperature,
        rec.humidity,
        rec.windSpeed,
        rec.precipitation
      );
      return { rec, fuzzy };
    });
  }, [filteredIndices, records, safePage]);

  return (
    <div className="flex flex-col gap-6">
      {/* Aggregate Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Записів метеостанції</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {stats.count.toLocaleString('uk-UA')}
          </div>
          <div className="text-xs font-mono text-slate-500 mt-1">
            Дощових годин: {stats.precipitation.rainyHours.toLocaleString('uk-UA')}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Температура (сер. ± σ)</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {stats.temperature.mean.toFixed(1)} ± {stats.temperature.std.toFixed(1)} °C
          </div>
          <div className="text-xs font-mono text-slate-500 mt-1">
            Мін {stats.temperature.min.toFixed(1)} · Макс {stats.temperature.max.toFixed(1)} °C
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Вологість (сер. ± σ)</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {stats.humidity.mean.toFixed(1)} ± {stats.humidity.std.toFixed(1)} %
          </div>
          <div className="text-xs font-mono text-slate-500 mt-1">
            Мін {stats.humidity.min.toFixed(0)} · Макс {stats.humidity.max.toFixed(0)} %
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Вітер (сер. ± σ)</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {stats.windSpeed.mean.toFixed(1)} ± {stats.windSpeed.std.toFixed(1)} м/с
          </div>
          <div className="text-xs font-mono text-slate-500 mt-1">
            Макс пориви: {stats.windSpeed.max.toFixed(1)} м/с
          </div>
        </div>
      </div>

      {/* Filter & Paginated Table */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Пошук за датою або ID..."
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-md w-60 focus:outline-none focus:border-teal-700"
            />
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['Усі', 'Низький', 'Середній', 'Високий'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setRiskFilter(lvl);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    riskFilter === lvl
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono text-slate-600">
            <span>
              Знайдено: {filteredIndices.length.toLocaleString('uk-UA')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40 hover:bg-slate-50"
              >
                Назад
              </button>
              <span className="tabular-nums px-1">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40 hover:bg-slate-50"
              >
                Далі
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/70">
                <th className="py-2.5 px-3 font-semibold">ID</th>
                <th className="py-2.5 px-3 font-semibold">Дата та час</th>
                <th className="py-2.5 px-3 font-semibold text-right">Температура (°C)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Вологість (%)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Вітер (м/с)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Опади (мм/год)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Нечіткий ризик</th>
                <th className="py-2.5 px-3 font-semibold">Категорія ризику</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    За обраним фільтром записів не знайдено.
                  </td>
                </tr>
              ) : (
                visibleRows.map(({ rec, fuzzy }) => {
                  const riskColor =
                    fuzzy.riskLevel === 'Низький'
                      ? 'text-emerald-700'
                      : fuzzy.riskLevel === 'Середній'
                      ? 'text-amber-700'
                      : 'text-rose-700';

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                        {rec.id}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                        {rec.timestamp}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-900">
                        {rec.temperature.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-900">
                        {rec.humidity.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-900">
                        {rec.windSpeed.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-900">
                        {rec.precipitation.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right font-medium text-slate-900">
                        {(fuzzy.riskScore * 100).toFixed(1)}%
                      </td>
                      <td className={`py-2 px-3 font-medium ${riskColor}`}>
                        {fuzzy.riskLevel}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
