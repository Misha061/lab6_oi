import { MeteoRecord, MeteoStats, SeasonMode } from '../types/hybrid';

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gaussianNoise(rng: () => number, mean = 0, std = 1): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z0 * std;
}

const SEASON_BASELINES: Record<
  SeasonMode,
  { tempBase: number; tempAmp: number; humBase: number; windBase: number; rainProb: number }
> = {
  spring: { tempBase: 14.5, tempAmp: 7.5, humBase: 64, windBase: 4.4, rainProb: 0.17 },
  summer: { tempBase: 23.5, tempAmp: 9.0, humBase: 54, windBase: 3.6, rainProb: 0.12 },
  autumn: { tempBase: 11.0, tempAmp: 6.0, humBase: 73, windBase: 5.2, rainProb: 0.24 },
};

export function generateMeteoDataset(
  count: number,
  seasonMode: SeasonMode,
  seed = 202608
): MeteoRecord[] {
  const safeCount = Math.max(10000, Math.min(50000, Math.round(count)));
  const rng = createRng(seed + safeCount);
  const base = SEASON_BASELINES[seasonMode];

  const now = new Date();
  now.setMinutes(0, 0, 0);
  const startMs = now.getTime() - safeCount * 3600 * 1000;

  const records: MeteoRecord[] = new Array(safeCount);
  let synopticPressureWave = 0;
  let rainFrontIntensity = 0;
  let windGustMomentum = base.windBase;

  for (let i = 0; i < safeCount; i++) {
    const tMs = startMs + i * 3600 * 1000;
    const d = new Date(tMs);
    const hourOfDay = d.getHours();

    // Multi-day synoptic weather wave (3-5 day front cycles)
    synopticPressureWave =
      0.85 * Math.sin((2 * Math.PI * i) / 96 + 0.4) +
      0.45 * Math.cos((2 * Math.PI * i) / 168);

    // Rain front dynamics with persistence
    if (rainFrontIntensity > 0) {
      rainFrontIntensity = Math.max(0, rainFrontIntensity * (0.65 + rng() * 0.25) - 0.15);
    } else if (synopticPressureWave < -0.35 && rng() < base.rainProb * 0.45) {
      rainFrontIntensity = 0.8 + rng() * 7.5;
    }

    const precipitation =
      rainFrontIntensity > 0.12
        ? Math.round(Math.min(22, rainFrontIntensity + Math.max(0, gaussianNoise(rng, 0, 0.4))) * 100) / 100
        : 0;

    // Diurnal temperature curve peaking around 15:00
    const diurnalTemp = -Math.cos((2 * Math.PI * (hourOfDay - 3)) / 24);
    const seasonalDrift = 2.2 * Math.sin((2 * Math.PI * i) / (24 * 30));
    const rainCooling = precipitation > 0 ? -Math.min(4.5, precipitation * 0.55) : 0;
    const rawTemp =
      base.tempBase +
      (base.tempAmp * 0.55) * diurnalTemp +
      synopticPressureWave * 2.8 +
      seasonalDrift +
      rainCooling +
      gaussianNoise(rng, 0, 0.75);
    const temperature = Math.round(Math.max(-6, Math.min(41, rawTemp)) * 10) / 10;

    // Humidity inversely correlated with diurnal temperature and boosted by rain
    const rawHum =
      base.humBase -
      14 * diurnalTemp +
      (precipitation > 0 ? 18 + Math.min(14, precipitation * 2.2) : 0) -
      synopticPressureWave * 4.5 +
      gaussianNoise(rng, 0, 2.8);
    const humidity = Math.round(Math.max(22, Math.min(99, rawHum)) * 10) / 10;

    // Wind speed with daytime thermal turbulence & front gusts
    const diurnalWind = 1.15 * Math.max(0, Math.sin((Math.PI * (hourOfDay - 6)) / 14));
    const targetWind =
      base.windBase +
      diurnalWind +
      (synopticPressureWave < -0.2 ? 2.4 : 0) +
      (precipitation > 1.5 ? 1.8 : 0);
    windGustMomentum = 0.72 * windGustMomentum + 0.28 * targetWind + gaussianNoise(rng, 0, 0.65);
    const windSpeed = Math.round(Math.max(0.3, Math.min(21, windGustMomentum)) * 10) / 10;

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(hourOfDay).padStart(2, '0');

    records[i] = {
      id: i + 1,
      timestamp: `${yyyy}-${mm}-${dd} ${hh}:00`,
      hourOfDay,
      temperature,
      humidity,
      windSpeed,
      precipitation,
    };
  }

  return records;
}

export function computeMeteoStats(records: MeteoRecord[]): MeteoStats {
  const n = records.length;
  if (n === 0) {
    const empty = { min: 0, max: 0, mean: 0, std: 0 };
    return {
      count: 0,
      temperature: empty,
      humidity: empty,
      windSpeed: empty,
      precipitation: { ...empty, rainyHours: 0 },
    };
  }

  let tMin = Infinity, tMax = -Infinity, tSum = 0;
  let hMin = Infinity, hMax = -Infinity, hSum = 0;
  let wMin = Infinity, wMax = -Infinity, wSum = 0;
  let pMin = Infinity, pMax = -Infinity, pSum = 0, rainyHours = 0;

  for (let i = 0; i < n; i++) {
    const r = records[i];
    if (r.temperature < tMin) tMin = r.temperature;
    if (r.temperature > tMax) tMax = r.temperature;
    tSum += r.temperature;

    if (r.humidity < hMin) hMin = r.humidity;
    if (r.humidity > hMax) hMax = r.humidity;
    hSum += r.humidity;

    if (r.windSpeed < wMin) wMin = r.windSpeed;
    if (r.windSpeed > wMax) wMax = r.windSpeed;
    wSum += r.windSpeed;

    if (r.precipitation < pMin) pMin = r.precipitation;
    if (r.precipitation > pMax) pMax = r.precipitation;
    pSum += r.precipitation;
    if (r.precipitation > 0.1) rainyHours++;
  }

  const tMean = tSum / n;
  const hMean = hSum / n;
  const wMean = wSum / n;
  const pMean = pSum / n;

  let tVar = 0, hVar = 0, wVar = 0, pVar = 0;
  for (let i = 0; i < n; i++) {
    const r = records[i];
    tVar += (r.temperature - tMean) ** 2;
    hVar += (r.humidity - hMean) ** 2;
    wVar += (r.windSpeed - wMean) ** 2;
    pVar += (r.precipitation - pMean) ** 2;
  }

  return {
    count: n,
    temperature: { min: tMin, max: tMax, mean: tMean, std: Math.sqrt(tVar / n) },
    humidity: { min: hMin, max: hMax, mean: hMean, std: Math.sqrt(hVar / n) },
    windSpeed: { min: wMin, max: wMax, mean: wMean, std: Math.sqrt(wVar / n) },
    precipitation: {
      min: pMin,
      max: pMax,
      mean: pMean,
      std: Math.sqrt(pVar / n),
      rainyHours,
    },
  };
}
