import { HybridConfig, HybridRunResult } from '../types/hybrid';
import { DEFAULT_MACHINERY_UNITS, runEvolutionaryMachineryScheduler } from './eaScheduler';
import { computeMeteoStats, generateMeteoDataset } from './meteoData';
import { runPSOMeteorologicalForecaster } from './psoForecaster';

export const DEFAULT_HYBRID_CONFIG: HybridConfig = {
  recordCount: 15000,
  windowSize: 12,
  forecastHorizonHours: 48,
  psoParticles: 24,
  psoIterations: 35,
  eaPopulation: 44,
  eaGenerations: 45,
  eaMutationRate: 0.16,
  maxRiskThreshold: 0.50,
  seasonMode: 'summer',
};

export function executeHybridPipeline(config: HybridConfig): HybridRunResult {
  const tTotalStart = performance.now();

  // 1. Generate meteorological station table (10,000 - 50,000 records)
  const records = generateMeteoDataset(config.recordCount, config.seasonMode);
  const stats = computeMeteoStats(records);

  // 2. Swarm Intelligence (PSO) forecasting + Fuzzy parameter calibration
  const psoResult = runPSOMeteorologicalForecaster(
    records,
    config.windowSize,
    config.forecastHorizonHours,
    config.psoParticles,
    config.psoIterations
  );

  // 3. Evolutionary Algorithm (EA) agricultural machinery schedule optimization using Fuzzy risk
  const eaResult = runEvolutionaryMachineryScheduler(
    psoResult.forecast,
    psoResult.calibration,
    DEFAULT_MACHINERY_UNITS,
    config.eaPopulation,
    config.eaGenerations,
    config.eaMutationRate,
    config.maxRiskThreshold
  );

  const totalPipelineTimeMs = Math.round((performance.now() - tTotalStart) * 10) / 10;

  return {
    config,
    records,
    stats,
    forecast: psoResult.forecast,
    psoConvergence: psoResult.convergence,
    eaConvergence: eaResult.convergence,
    machineryUnits: DEFAULT_MACHINERY_UNITS,
    optimizedSchedule: eaResult.optimizedSchedule,
    baselineSchedule: eaResult.baselineSchedule,
    benchmarks: psoResult.benchmarks,
    testSamples: psoResult.testSamples,
    totalPipelineTimeMs,
  };
}
