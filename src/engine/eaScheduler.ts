import {
  ForecastPoint,
  MachineryUnit,
  ScheduleSlot,
  ScheduleSlotAssignment,
  ScheduleSummary,
} from '../types/hybrid';
import { evaluateFuzzyWeatherRisk, FuzzyCalibrationParams } from './fuzzyLogic';

export const DEFAULT_MACHINERY_UNITS: MachineryUnit[] = [
  {
    id: 'harvester',
    name: 'Комбайн Claas Lexion',
    operation: 'harvesting',
    operationLabel: 'Збирання врожаю',
    targetHoursPerDay: 10,
    maxRiskThreshold: 0.48,
    priorityWeight: 1.35,
    capacityHaPerHour: 4.5,
  },
  {
    id: 'sprayer',
    name: 'Обприскувач Berthoud',
    operation: 'spraying',
    operationLabel: 'Внесення ЗЗР',
    targetHoursPerDay: 8,
    maxRiskThreshold: 0.38,
    priorityWeight: 1.25,
    capacityHaPerHour: 12.0,
  },
  {
    id: 'cultivator',
    name: 'Трактор John Deere 8R',
    operation: 'tillage',
    operationLabel: 'Культивація ґрунту',
    targetHoursPerDay: 12,
    maxRiskThreshold: 0.62,
    priorityWeight: 1.0,
    capacityHaPerHour: 6.8,
  },
  {
    id: 'seeder',
    name: 'Посівний комплекс Horsch',
    operation: 'seeding',
    operationLabel: 'Сівба ярих/озимих',
    targetHoursPerDay: 10,
    maxRiskThreshold: 0.50,
    priorityWeight: 1.2,
    capacityHaPerHour: 5.6,
  },
];

interface BuiltSlotMeta {
  slotIndex: number;
  startTime: string;
  endTime: string;
  hourStart: number;
  avgTemperature: number;
  avgHumidity: number;
  avgWindSpeed: number;
  totalPrecipitation: number;
  fuzzyRisk: ReturnType<typeof evaluateFuzzyWeatherRisk>;
}

function buildTwoHourSlots(
  forecast: ForecastPoint[],
  calibration: FuzzyCalibrationParams
): BuiltSlotMeta[] {
  const slots: BuiltSlotMeta[] = [];
  for (let i = 0; i < forecast.length; i += 2) {
    const p1 = forecast[i];
    const p2 = forecast[i + 1] ?? p1;

    const avgTemp = Math.round(((p1.temperature + p2.temperature) / 2) * 10) / 10;
    const avgHum = Math.round(((p1.humidity + p2.humidity) / 2) * 10) / 10;
    const avgWind = Math.round(((p1.windSpeed + p2.windSpeed) / 2) * 10) / 10;
    const totalPrecip = Math.round((p1.precipitation + (forecast[i + 1] ? p2.precipitation : 0)) * 100) / 100;

    const fuzzyRisk = evaluateFuzzyWeatherRisk(
      avgTemp,
      avgHum,
      avgWind,
      totalPrecip / 2,
      calibration
    );

    const startTime = p1.timestamp;
    const endHour = (p2.hourOfDay + 1) % 24;
    const endTime = `${p2.timestamp.slice(0, 11)}${String(endHour).padStart(2, '0')}:00`;

    slots.push({
      slotIndex: slots.length,
      startTime,
      endTime,
      hourStart: p1.hourOfDay,
      avgTemperature: avgTemp,
      avgHumidity: avgHum,
      avgWindSpeed: avgWind,
      totalPrecipitation: totalPrecip,
      fuzzyRisk,
    });
  }
  return slots;
}

function decodeChromosome(
  chromosome: Uint8Array,
  slotsMeta: BuiltSlotMeta[],
  units: MachineryUnit[],
  userMaxRiskThreshold: number
): ScheduleSummary {
  const nSlots = slotsMeta.length;
  const nUnits = units.length;
  const days = Math.max(1, (nSlots * 2) / 24);

  const unitHours = new Array(nUnits).fill(0);
  const unitTargetHours = units.map((u) => Math.round(u.targetHoursPerDay * days));
  const targetTotalHours = unitTargetHours.reduce((a, b) => a + b, 0);

  let totalWorkHours = 0;
  let riskSum = 0;
  let activeAssignmentsCount = 0;
  let highRiskHoursWorked = 0;
  let expectedAreaHa = 0;
  let switchesCount = 0;
  let riskPenalty = 0;
  let daylightBonus = 0;

  const scheduleSlots: ScheduleSlot[] = slotsMeta.map((slot, sIdx) => {
    const assignments: Record<string, ScheduleSlotAssignment> = {};

    for (let uIdx = 0; uIdx < nUnits; uIdx++) {
      const unit = units[uIdx];
      const gene = chromosome[sIdx * nUnits + uIdx] === 1;
      const suitability = slot.fuzzyRisk.operationSuitability[unit.operation];
      const slotRisk = slot.fuzzyRisk.riskScore;
      const effectiveThreshold = Math.min(unit.maxRiskThreshold, userMaxRiskThreshold + 0.12);

      if (sIdx > 0) {
        const prevGene = chromosome[(sIdx - 1) * nUnits + uIdx] === 1;
        if (gene !== prevGene) switchesCount++;
      }

      const effectiveHa = gene ? Math.round(unit.capacityHaPerHour * 2 * suitability * 10) / 10 : 0;

      if (gene) {
        unitHours[uIdx] += 2;
        totalWorkHours += 2;
        riskSum += slotRisk;
        activeAssignmentsCount++;
        expectedAreaHa += effectiveHa;

        if (slotRisk > effectiveThreshold) {
          highRiskHoursWorked += 2;
          riskPenalty += (slotRisk - effectiveThreshold) * 85 * unit.priorityWeight;
        }
        if (suitability < 0.35) {
          riskPenalty += (0.35 - suitability) * 65 * unit.priorityWeight;
        }

        // Mild preference for daytime visibility (06:00 - 21:00)
        if (slot.hourStart >= 6 && slot.hourStart <= 20) {
          daylightBonus += 1.2;
        }
      }

      assignments[unit.id] = {
        unitId: unit.id,
        active: gene,
        suitability,
        effectiveHa,
        riskAtSlot: slotRisk,
      };
    }

    return {
      ...slot,
      assignments,
    };
  });

  let quotaPenalty = 0;
  for (let uIdx = 0; uIdx < nUnits; uIdx++) {
    const diff = unitHours[uIdx] - unitTargetHours[uIdx];
    const deficit = Math.max(0, unitTargetHours[uIdx] - unitHours[uIdx]);
    const excess = Math.max(0, diff);
    quotaPenalty += deficit * 4.2 * units[uIdx].priorityWeight + excess * 2.4;
  }

  const fitnessScore =
    expectedAreaHa * 1.4 +
    daylightBonus -
    riskPenalty -
    quotaPenalty -
    switchesCount * 1.1;

  const averageRiskOnWork =
    activeAssignmentsCount > 0 ? Math.round((riskSum / activeAssignmentsCount) * 1000) / 1000 : 0;

  return {
    slots: scheduleSlots,
    totalWorkHours,
    targetTotalHours,
    completionRate: targetTotalHours > 0 ? Math.min(1, totalWorkHours / targetTotalHours) : 0,
    averageRiskOnWork,
    highRiskHoursWorked,
    expectedAreaHa: Math.round(expectedAreaHa * 10) / 10,
    fitnessScore: Math.round(fitnessScore * 100) / 100,
  };
}

export interface EAScheduleOutput {
  optimizedSchedule: ScheduleSummary;
  baselineSchedule: ScheduleSummary;
  convergence: { generation: number; bestFitness: number; meanFitness: number }[];
  eaTrainTimeMs: number;
}

export function runEvolutionaryMachineryScheduler(
  forecast: ForecastPoint[],
  calibration: FuzzyCalibrationParams,
  units: MachineryUnit[],
  populationSize: number,
  generations: number,
  mutationRate: number,
  maxRiskThreshold: number
): EAScheduleOutput {
  const tStart = performance.now();
  const slotsMeta = buildTwoHourSlots(forecast, calibration);
  const nSlots = slotsMeta.length;
  const nUnits = units.length;
  const chromLen = nSlots * nUnits;

  // Baseline naive schedule: standard daytime shifts (08:00 - 18:00) ignoring weather risks
  const baselineChrom = new Uint8Array(chromLen);
  for (let s = 0; s < nSlots; s++) {
    const h = slotsMeta[s].hourStart;
    const isDayShift = h >= 8 && h < 18;
    for (let u = 0; u < nUnits; u++) {
      baselineChrom[s * nUnits + u] = isDayShift ? 1 : 0;
    }
  }
  const baselineSchedule = decodeChromosome(
    baselineChrom,
    slotsMeta,
    units,
    maxRiskThreshold
  );

  // Evolutionary Algorithm setup
  let seed = 445566;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const evaluateFitness = (chrom: Uint8Array): number => {
    return decodeChromosome(chrom, slotsMeta, units, maxRiskThreshold).fitnessScore;
  };

  const pop: Uint8Array[] = [];
  for (let i = 0; i < populationSize; i++) {
    const ind = new Uint8Array(chromLen);
    for (let s = 0; s < nSlots; s++) {
      const slot = slotsMeta[s];
      for (let u = 0; u < nUnits; u++) {
        const suit = slot.fuzzyRisk.operationSuitability[units[u].operation];
        // Heuristic-seeded initialization mixed with random exploration
        const prob = i < populationSize * 0.4 ? (suit > 0.45 ? 0.65 : 0.15) : 0.42;
        ind[s * nUnits + u] = rand() < prob ? 1 : 0;
      }
    }
    pop.push(ind);
  }

  let bestChrom = new Uint8Array(pop[0]);
  let bestFit = -Infinity;
  const convergence: { generation: number; bestFitness: number; meanFitness: number }[] = [];

  for (let gen = 0; gen < generations; gen++) {
    const scores = new Float64Array(populationSize);
    let sumFit = 0;

    for (let i = 0; i < populationSize; i++) {
      const fit = evaluateFitness(pop[i]);
      scores[i] = fit;
      sumFit += fit;
      if (fit > bestFit) {
        bestFit = fit;
        bestChrom = new Uint8Array(pop[i]);
      }
    }

    convergence.push({
      generation: gen + 1,
      bestFitness: Math.round(bestFit * 100) / 100,
      meanFitness: Math.round((sumFit / populationSize) * 100) / 100,
    });

    const nextPop: Uint8Array[] = [];
    // Elitism: keep top 2 individuals
    nextPop.push(new Uint8Array(bestChrom));

    const selectParent = (): Uint8Array => {
      const k = 3;
      let winnerIdx = Math.floor(rand() * populationSize);
      for (let t = 1; t < k; t++) {
        const idx = Math.floor(rand() * populationSize);
        if (scores[idx] > scores[winnerIdx]) winnerIdx = idx;
      }
      return pop[winnerIdx];
    };

    while (nextPop.length < populationSize) {
      const p1 = selectParent();
      const p2 = selectParent();
      const child = new Uint8Array(chromLen);

      if (rand() < 0.78) {
        // Two-point crossover
        const pt1 = Math.floor(rand() * chromLen);
        const pt2 = Math.floor(rand() * chromLen);
        const start = Math.min(pt1, pt2);
        const end = Math.max(pt1, pt2);
        for (let g = 0; g < chromLen; g++) {
          child[g] = g >= start && g <= end ? p2[g] : p1[g];
        }
      } else {
        child.set(p1);
      }

      // Bit-flip mutation with weather-aware bias
      for (let g = 0; g < chromLen; g++) {
        if (rand() < mutationRate / Math.max(1, chromLen / 12)) {
          child[g] = child[g] === 1 ? 0 : 1;
        }
      }

      nextPop.push(child);
    }

    for (let i = 0; i < populationSize; i++) {
      pop[i] = nextPop[i];
    }
  }

  const optimizedSchedule = decodeChromosome(
    bestChrom,
    slotsMeta,
    units,
    maxRiskThreshold
  );

  return {
    optimizedSchedule,
    baselineSchedule,
    convergence,
    eaTrainTimeMs: Math.round((performance.now() - tStart) * 10) / 10,
  };
}
