import {
  FuzzyMembershipResult,
  FuzzyRuleActivation,
  OperationType,
  RiskLevel,
} from '../types/hybrid';

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function gaussianMF(x: number, center: number, sigma: number): number {
  const diff = x - center;
  return Math.exp(-(diff * diff) / (2 * sigma * sigma));
}

function trapMF(x: number, a: number, b: number, c: number, d: number): number {
  if (x <= a || x >= d) return 0;
  if (x >= b && x <= c) return 1;
  if (x > a && x < b) return (x - a) / (b - a);
  return (d - x) / (d - c);
}

export interface FuzzyCalibrationParams {
  windWeight: number;
  precipWeight: number;
  humidityWeight: number;
  tempWeight: number;
}

export const DEFAULT_FUZZY_CALIBRATION: FuzzyCalibrationParams = {
  windWeight: 1.0,
  precipWeight: 1.0,
  humidityWeight: 1.0,
  tempWeight: 1.0,
};

export function evaluateFuzzyWeatherRisk(
  temperature: number,
  humidity: number,
  windSpeed: number,
  precipitation: number,
  calibration: FuzzyCalibrationParams = DEFAULT_FUZZY_CALIBRATION
): FuzzyMembershipResult {
  // 1. Fuzzification of meteorological inputs
  const tempLow = trapMF(temperature, -20, -20, 4, 11);
  const tempOptimal = gaussianMF(temperature, 19, 6.2);
  const tempHigh = trapMF(temperature, 26, 32, 50, 50);

  const humLow = trapMF(humidity, 0, 0, 35, 52);
  const humModerate = gaussianMF(humidity, 62, 13);
  const humHigh = trapMF(humidity, 76, 86, 100, 100);

  const windCalm = trapMF(windSpeed, 0, 0, 2.5, 5.2);
  const windModerate = gaussianMF(windSpeed, 6.5, 2.3);
  const windStrong = trapMF(windSpeed, 8.2, 11.5, 30, 30);

  const precipNone = trapMF(precipitation, -1, 0, 0.1, 0.45);
  const precipLight = gaussianMF(precipitation, 1.5, 1.1);
  const precipHeavy = trapMF(precipitation, 2.8, 5.5, 30, 30);

  // 2. Fuzzy Rule Base (Mamdani-Sugeno weighted aggregation)
  const rawRules: { id: number; description: string; strength: number; consequent: number }[] = [
    {
      id: 1,
      description: 'ЯКЩО Опади інтенсивні -> Ризик ВИСОКИЙ (розмокання ґрунту)',
      strength: precipHeavy * calibration.precipWeight,
      consequent: 0.94,
    },
    {
      id: 2,
      description: 'ЯКЩО Вітер сильний ТА Опади -> Ризик ВИСОКИЙ (критичні пориви)',
      strength: Math.min(windStrong, Math.max(precipLight, precipHeavy)) * calibration.windWeight,
      consequent: 0.96,
    },
    {
      id: 3,
      description: 'ЯКЩО Вітер сильний -> Ризик ВИСОКИЙ (зносить робочий розчин)',
      strength: windStrong * 0.85 * calibration.windWeight,
      consequent: 0.82,
    },
    {
      id: 4,
      description: 'ЯКЩО Вологість висока ТА Опади невеликі -> Ризик СЕРЕДНІЙ/ВИСОКИЙ',
      strength: Math.min(humHigh, precipLight) * calibration.humidityWeight,
      consequent: 0.74,
    },
    {
      id: 5,
      description: 'ЯКЩО Температура низька ТА Вологість висока -> Ризик СЕРЕДНІЙ (роса/замерзання)',
      strength: Math.min(tempLow, humHigh) * calibration.tempWeight,
      consequent: 0.65,
    },
    {
      id: 6,
      description: 'ЯКЩО Температура висока ТА Вологість низька -> Ризик СЕРЕДНІЙ (випаровування/перегрів)',
      strength: Math.min(tempHigh, humLow) * calibration.tempWeight,
      consequent: 0.62,
    },
    {
      id: 7,
      description: 'ЯКЩО Вітер помірний ТА Вологість помірна -> Ризик ПОМІРНИЙ',
      strength: Math.min(windModerate, humModerate) * 0.8,
      consequent: 0.42,
    },
    {
      id: 8,
      description: 'ЯКЩО Опади невеликі ТА Вітер слабкий -> Ризик СЕРЕДНІЙ',
      strength: Math.min(precipLight, windCalm) * calibration.precipWeight,
      consequent: 0.56,
    },
    {
      id: 9,
      description: 'ЯКЩО Температура оптимальна ТА Вітер слабкий ТА Без опадів -> Ризик НИЗЬКИЙ',
      strength: Math.min(tempOptimal, windCalm, precipNone),
      consequent: 0.10,
    },
    {
      id: 10,
      description: 'ЯКЩО Без опадів ТА Вологість помірна ТА Вітер слабкий -> Ризик НИЗЬКИЙ',
      strength: Math.min(precipNone, humModerate, windCalm),
      consequent: 0.14,
    },
    {
      id: 11,
      description: 'ЯКЩО Температура висока ТА Вітер помірний ТА Без опадів -> Ризик СЕРЕДНІЙ',
      strength: Math.min(tempHigh, windModerate, precipNone),
      consequent: 0.48,
    },
    {
      id: 12,
      description: 'ЯКЩО Вологість висока ТА Без опадів ТА Вітер слабкий -> Ризик ПОМІРНИЙ (ранкова роса)',
      strength: Math.min(humHigh, precipNone, windCalm),
      consequent: 0.38,
    },
  ];

  // 3. Defuzzification (Weighted Average)
  let numerator = 0;
  let denominator = 0;
  const activeRules: FuzzyRuleActivation[] = [];

  for (const r of rawRules) {
    const s = clamp01(r.strength);
    if (s > 0.02) {
      numerator += s * r.consequent;
      denominator += s;
      activeRules.push({
        id: r.id,
        description: r.description,
        strength: Math.round(s * 1000) / 1000,
        consequentRisk: r.consequent,
      });
    }
  }

  activeRules.sort((a, b) => b.strength - a.strength);

  const riskScore = denominator > 1e-6 ? clamp01(numerator / denominator) : 0.35;

  // Output fuzzy set membership degrees
  const lowDeg = trapMF(riskScore, -0.1, 0, 0.25, 0.45);
  const medDeg = gaussianMF(riskScore, 0.5, 0.16);
  const highDeg = trapMF(riskScore, 0.55, 0.72, 1.1, 1.1);

  let riskLevel: RiskLevel = 'Середній';
  if (lowDeg >= medDeg && lowDeg >= highDeg) {
    riskLevel = 'Низький';
  } else if (highDeg >= medDeg && highDeg >= lowDeg) {
    riskLevel = 'Високий';
  }

  // 4. Operation-specific fuzzy suitability (1 = ideal, 0 = impossible)
  // Spraying is highly sensitive to wind & rain & extreme heat
  const sprayPenalty =
    0.45 * windStrong +
    0.22 * windModerate +
    0.55 * precipHeavy +
    0.35 * precipLight +
    0.20 * tempHigh;
  const spraying = clamp01(1 - sprayPenalty - 0.25 * riskScore);

  // Harvesting is highly sensitive to rain & high humidity
  const harvestPenalty =
    0.65 * precipHeavy +
    0.40 * precipLight +
    0.35 * humHigh +
    0.20 * windStrong;
  const harvesting = clamp01(1 - harvestPenalty - 0.20 * riskScore);

  // Tillage tolerates moderate wind and mild humidity, stops on heavy rain
  const tillagePenalty =
    0.70 * precipHeavy +
    0.25 * precipLight +
    0.15 * tempLow +
    0.10 * windStrong;
  const tillage = clamp01(1 - tillagePenalty - 0.12 * riskScore);

  // Seeding prefers optimal/mild temp, no heavy rain, low/moderate wind
  const seedingPenalty =
    0.60 * precipHeavy +
    0.25 * precipLight +
    0.30 * tempLow +
    0.25 * windStrong +
    0.15 * humLow;
  const seeding = clamp01(1 - seedingPenalty - 0.18 * riskScore);

  const operationSuitability: Record<OperationType, number> = {
    spraying: Math.round(spraying * 1000) / 1000,
    harvesting: Math.round(harvesting * 1000) / 1000,
    tillage: Math.round(tillage * 1000) / 1000,
    seeding: Math.round(seeding * 1000) / 1000,
  };

  return {
    riskScore: Math.round(riskScore * 1000) / 1000,
    riskLevel,
    riskDegrees: {
      low: Math.round(lowDeg * 1000) / 1000,
      medium: Math.round(medDeg * 1000) / 1000,
      high: Math.round(highDeg * 1000) / 1000,
    },
    inputs: {
      temp: {
        low: Math.round(tempLow * 1000) / 1000,
        optimal: Math.round(tempOptimal * 1000) / 1000,
        high: Math.round(tempHigh * 1000) / 1000,
      },
      humidity: {
        low: Math.round(humLow * 1000) / 1000,
        moderate: Math.round(humModerate * 1000) / 1000,
        high: Math.round(humHigh * 1000) / 1000,
      },
      wind: {
        calm: Math.round(windCalm * 1000) / 1000,
        moderate: Math.round(windModerate * 1000) / 1000,
        strong: Math.round(windStrong * 1000) / 1000,
      },
      precip: {
        none: Math.round(precipNone * 1000) / 1000,
        light: Math.round(precipLight * 1000) / 1000,
        heavy: Math.round(precipHeavy * 1000) / 1000,
      },
    },
    operationSuitability,
    activeRules,
  };
}
