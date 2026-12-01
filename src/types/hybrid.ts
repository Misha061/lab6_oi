export type RiskLevel = 'Низький' | 'Середній' | 'Високий';

export type OperationType = 'spraying' | 'harvesting' | 'tillage' | 'seeding';

export type SeasonMode = 'spring' | 'summer' | 'autumn';

export interface MeteoRecord {
  id: number;
  timestamp: string;
  hourOfDay: number;
  temperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
}

export interface MeteoStats {
  count: number;
  temperature: { min: number; max: number; mean: number; std: number };
  humidity: { min: number; max: number; mean: number; std: number };
  windSpeed: { min: number; max: number; mean: number; std: number };
  precipitation: { min: number; max: number; mean: number; std: number; rainyHours: number };
}

export interface FuzzyRuleActivation {
  id: number;
  description: string;
  strength: number;
  consequentRisk: number;
}

export interface FuzzyMembershipResult {
  riskScore: number; // 0..1
  riskLevel: RiskLevel;
  riskDegrees: {
    low: number;
    medium: number;
    high: number;
  };
  inputs: {
    temp: { low: number; optimal: number; high: number };
    humidity: { low: number; moderate: number; high: number };
    wind: { calm: number; moderate: number; strong: number };
    precip: { none: number; light: number; heavy: number };
  };
  operationSuitability: Record<OperationType, number>; // 0..1
  activeRules: FuzzyRuleActivation[];
}

export interface ForecastPoint {
  step: number;
  timestamp: string;
  hourOfDay: number;
  temperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  fuzzyRisk: FuzzyMembershipResult;
}

export interface MachineryUnit {
  id: string;
  name: string;
  operation: OperationType;
  operationLabel: string;
  targetHoursPerDay: number;
  maxRiskThreshold: number;
  priorityWeight: number;
  capacityHaPerHour: number;
}

export interface ScheduleSlotAssignment {
  unitId: string;
  active: boolean;
  suitability: number;
  effectiveHa: number;
  riskAtSlot: number;
}

export interface ScheduleSlot {
  slotIndex: number;
  startTime: string;
  endTime: string;
  hourStart: number;
  avgTemperature: number;
  avgHumidity: number;
  avgWindSpeed: number;
  totalPrecipitation: number;
  fuzzyRisk: FuzzyMembershipResult;
  assignments: Record<string, ScheduleSlotAssignment>;
}

export interface ScheduleSummary {
  slots: ScheduleSlot[];
  totalWorkHours: number;
  targetTotalHours: number;
  completionRate: number;
  averageRiskOnWork: number;
  highRiskHoursWorked: number;
  expectedAreaHa: number;
  fitnessScore: number;
}

export interface ModelBenchmark {
  name: string;
  methodRole: string;
  rmse: number;
  mae: number;
  r2: number;
  trainTimeMs: number;
}

export interface TestPredictionPoint {
  index: number;
  actualTemp: number;
  fuzzyBaselineTemp: number;
  psoPredictedTemp: number;
  hybridPredictedTemp: number;
  actualHumidity: number;
  hybridPredictedHumidity: number;
}

export interface HybridConfig {
  recordCount: number;
  windowSize: number;
  forecastHorizonHours: number;
  psoParticles: number;
  psoIterations: number;
  eaPopulation: number;
  eaGenerations: number;
  eaMutationRate: number;
  maxRiskThreshold: number;
  seasonMode: SeasonMode;
}

export interface HybridRunResult {
  config: HybridConfig;
  records: MeteoRecord[];
  stats: MeteoStats;
  forecast: ForecastPoint[];
  psoConvergence: number[];
  eaConvergence: { generation: number; bestFitness: number; meanFitness: number }[];
  machineryUnits: MachineryUnit[];
  optimizedSchedule: ScheduleSummary;
  baselineSchedule: ScheduleSummary;
  benchmarks: ModelBenchmark[];
  testSamples: TestPredictionPoint[];
  totalPipelineTimeMs: number;
}
