import {
  ForecastPoint,
  MeteoRecord,
  ModelBenchmark,
  TestPredictionPoint,
} from '../types/hybrid';
import {
  DEFAULT_FUZZY_CALIBRATION,
  evaluateFuzzyWeatherRisk,
  FuzzyCalibrationParams,
} from './fuzzyLogic';

interface MinMaxBounds {
  tMin: number;
  tMax: number;
  hMin: number;
  hMax: number;
  wMin: number;
  wMax: number;
  pMin: number;
  pMax: number;
}

function normalize(val: number, min: number, max: number): number {
  const span = max - min;
  return span > 1e-8 ? (val - min) / span : 0.5;
}

function denormalize(val: number, min: number, max: number): number {
  return min + val * (max - min);
}

function sigmoid(x: number): number {
  if (x < -30) return 0;
  if (x > 30) return 1;
  return 1 / (1 + Math.exp(-x));
}

function extractFeatureVector(
  series: { t: number; h: number; w: number; p: number; hour: number }[],
  idx: number,
  windowSize: number
): Float64Array {
  // 14 compact informative features across the sliding window:
  // t-1, t-2, t-3, t-window/2, windowMean(t), trend(t-1 - t-window) for temp & hum & wind & precip + hour sin/cos
  const half = Math.max(2, Math.floor(windowSize / 2));
  const f = new Float64Array(18);

  const cur = series[idx - 1];
  const prev2 = series[idx - 2];
  const prevHalf = series[Math.max(0, idx - half)];
  const start = series[Math.max(0, idx - windowSize)];

  let tSum = 0, hSum = 0, wSum = 0, pSum = 0;
  const winStart = Math.max(0, idx - windowSize);
  const len = idx - winStart;
  for (let k = winStart; k < idx; k++) {
    tSum += series[k].t;
    hSum += series[k].h;
    wSum += series[k].w;
    pSum += series[k].p;
  }

  f[0] = cur.t;
  f[1] = prev2.t;
  f[2] = prevHalf.t;
  f[3] = tSum / len;

  f[4] = cur.h;
  f[5] = prev2.h;
  f[6] = prevHalf.h;
  f[7] = hSum / len;

  f[8] = cur.w;
  f[9] = prev2.w;
  f[10] = wSum / len;

  f[11] = cur.p;
  f[12] = prev2.p;
  f[13] = pSum / len;

  f[14] = cur.t - start.t;
  f[15] = cur.h - start.h;

  const nextHour = (cur.hour + 1) % 24;
  f[16] = 0.5 + 0.5 * Math.sin((2 * Math.PI * nextHour) / 24);
  f[17] = 0.5 + 0.5 * Math.cos((2 * Math.PI * nextHour) / 24);

  return f;
}

export interface PSORunOutput {
  forecast: ForecastPoint[];
  convergence: number[];
  calibration: FuzzyCalibrationParams;
  benchmarks: ModelBenchmark[];
  testSamples: TestPredictionPoint[];
}

export function runPSOMeteorologicalForecaster(
  records: MeteoRecord[],
  windowSize: number,
  horizonHours: number,
  nParticles: number,
  nIterations: number
): PSORunOutput {
  const safeWindow = Math.max(4, Math.min(48, windowSize));
  const n = records.length;

  // Compute normalization bounds
  let tMin = Infinity, tMax = -Infinity;
  let hMin = Infinity, hMax = -Infinity;
  let wMin = Infinity, wMax = -Infinity;
  let pMin = Infinity, pMax = -Infinity;

  for (let i = 0; i < n; i++) {
    const r = records[i];
    if (r.temperature < tMin) tMin = r.temperature;
    if (r.temperature > tMax) tMax = r.temperature;
    if (r.humidity < hMin) hMin = r.humidity;
    if (r.humidity > hMax) hMax = r.humidity;
    if (r.windSpeed < wMin) wMin = r.windSpeed;
    if (r.windSpeed > wMax) wMax = r.windSpeed;
    if (r.precipitation < pMin) pMin = r.precipitation;
    if (r.precipitation > pMax) pMax = r.precipitation;
  }

  const bounds: MinMaxBounds = { tMin, tMax, hMin, hMax, wMin, wMax, pMin, pMax };

  const normSeries = records.map((r) => ({
    t: normalize(r.temperature, tMin, tMax),
    h: normalize(r.humidity, hMin, hMax),
    w: normalize(r.windSpeed, wMin, wMax),
    p: normalize(r.precipitation, pMin, pMax),
    hour: r.hourOfDay,
  }));

  // Build train & test windows (chronological 80/20 split, sampled cleanly for fast PSO fitness)
  const totalWindows = n - safeWindow;
  const splitIdx = safeWindow + Math.floor(totalWindows * 0.8);

  const trainStep = Math.max(1, Math.floor((splitIdx - safeWindow) / 700));
  const trainX: Float64Array[] = [];
  const trainY: [number, number, number, number][] = [];

  for (let i = safeWindow; i < splitIdx; i += trainStep) {
    trainX.push(extractFeatureVector(normSeries, i, safeWindow));
    const target = normSeries[i];
    trainY.push([target.t, target.h, target.w, target.p]);
  }

  const testStep = Math.max(1, Math.floor((n - splitIdx) / 220));
  const testX: Float64Array[] = [];
  const testYNorm: [number, number, number, number][] = [];
  const testRecords: MeteoRecord[] = [];

  for (let i = splitIdx; i < n; i += testStep) {
    testX.push(extractFeatureVector(normSeries, i, safeWindow));
    const target = normSeries[i];
    testYNorm.push([target.t, target.h, target.w, target.p]);
    testRecords.push(records[i]);
  }

  // ------------------------------------------------------------------
  // Baseline 1: Pure Fuzzy Persistence / Rule-adjusted Estimator
  // ------------------------------------------------------------------
  const tFuzzyStart = performance.now();
  const fuzzyTestPredTemp: number[] = [];
  const fuzzyActualTemp: number[] = [];

  for (let i = 0; i < testX.length; i++) {
    const feat = testX[i];
    const prevTemp = denormalize(feat[0], bounds.tMin, bounds.tMax);
    const prev2Temp = denormalize(feat[1], bounds.tMin, bounds.tMax);
    const prevHum = denormalize(feat[4], bounds.hMin, bounds.hMax);
    const prevWind = denormalize(feat[8], bounds.wMin, bounds.wMax);
    const prevPrecip = denormalize(feat[11], bounds.pMin, bounds.pMax);

    const fuzzy = evaluateFuzzyWeatherRisk(prevTemp, prevHum, prevWind, prevPrecip);
    // Fuzzy heuristic adjustment: persistence + damped trend - rain cooling
    const drift = (prevTemp - prev2Temp) * 0.45 - fuzzy.inputs.precip.heavy * 0.8;
    fuzzyTestPredTemp.push(prevTemp + drift);
    fuzzyActualTemp.push(testRecords[i].temperature);
  }
  const fuzzyTrainTimeMs = Math.max(2, performance.now() - tFuzzyStart);

  // ------------------------------------------------------------------
  // Component 2: Neural + Particle Swarm Optimization (PSO)
  // Architecture: 18 inputs -> 8 hidden (sigmoid) -> 4 outputs + skip-residual
  // ------------------------------------------------------------------
  const tPsoStart = performance.now();
  const inputDim = 18;
  const hiddenDim = 8;
  const outputDim = 4;
  // Weights: W1 (18*8) + b1 (8) + W2 (8*4) + b2 (4) + 4 residual weights + 4 fuzzy calibration weights
  const netWeightsCount = inputDim * hiddenDim + hiddenDim + hiddenDim * outputDim + outputDim;
  const totalDims = netWeightsCount + 4 + 4;

  const forwardSample = (x: Float64Array, weights: Float64Array): [number, number, number, number] => {
    const hidden = new Float64Array(hiddenDim);
    let idx = 0;
    for (let h = 0; h < hiddenDim; h++) {
      let sum = weights[inputDim * hiddenDim + h];
      const base = h * inputDim;
      for (let j = 0; j < inputDim; j++) {
        sum += x[j] * weights[base + j];
      }
      hidden[h] = sigmoid(sum);
    }
    idx = inputDim * hiddenDim + hiddenDim;

    const out: [number, number, number, number] = [0, 0, 0, 0];
    const b2Start = idx + hiddenDim * outputDim;
    const skipStart = b2Start + outputDim;

    // Residual connections from t-1 for each channel (indices 0, 4, 8, 11)
    const prevVals = [x[0], x[4], x[8], x[11]];

    for (let o = 0; o < outputDim; o++) {
      let sum = weights[b2Start + o];
      const w2Base = idx + o * hiddenDim;
      for (let h = 0; h < hiddenDim; h++) {
        sum += hidden[h] * weights[w2Base + h];
      }
      const resAlpha = 0.5 + 0.5 * Math.tanh(weights[skipStart + o]);
      out[o] = resAlpha * prevVals[o] + (1 - resAlpha) * sum;
    }

    return out;
  };

  const evaluateSwarmParticle = (weights: Float64Array): number => {
    let mseSum = 0;
    const count = trainX.length;
    for (let i = 0; i < count; i++) {
      const pred = forwardSample(trainX[i], weights);
      const y = trainY[i];
      const dt = pred[0] - y[0];
      const dh = pred[1] - y[1];
      const dw = pred[2] - y[2];
      const dp = pred[3] - y[3];
      mseSum += dt * dt * 1.4 + dh * dh * 1.0 + dw * dw * 0.9 + dp * dp * 0.7;
    }
    return mseSum / (count * 4);
  };

  // Seeded deterministic PRNG for reproducible PSO
  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const particles: Float64Array[] = [];
  const velocities: Float64Array[] = [];
  const pBest: Float64Array[] = [];
  const pBestScores = new Float64Array(nParticles);
  let gBest = new Float64Array(totalDims);
  let gBestScore = Infinity;

  for (let p = 0; p < nParticles; p++) {
    const pos = new Float64Array(totalDims);
    const vel = new Float64Array(totalDims);
    for (let d = 0; d < totalDims; d++) {
      // Last 8 dims are skip-connect & fuzzy calibration centered near 0.8..1.0
      if (d >= netWeightsCount && d < netWeightsCount + 4) {
        pos[d] = 0.6 + (rand() - 0.5) * 1.4;
      } else if (d >= netWeightsCount + 4) {
        pos[d] = 0.85 + rand() * 0.35;
      } else {
        pos[d] = (rand() * 2 - 1) * 0.85;
      }
      vel[d] = (rand() * 2 - 1) * 0.12;
    }
    // Warm-start first particle with strong autoregressive prior for smooth convergence
    if (p === 0) {
      for (let d = netWeightsCount; d < netWeightsCount + 4; d++) {
        pos[d] = 1.4;
      }
    }
    particles.push(pos);
    velocities.push(vel);
    pBest.push(new Float64Array(pos));
    pBestScores[p] = Infinity;
  }

  const convergence: number[] = [];
  const wMaxInertia = 0.78;
  const wMinInertia = 0.38;
  const c1 = 1.55;
  const c2 = 1.65;

  for (let iter = 0; iter < nIterations; iter++) {
    const w = wMaxInertia - ((wMaxInertia - wMinInertia) * iter) / Math.max(1, nIterations - 1);

    for (let p = 0; p < nParticles; p++) {
      const score = evaluateSwarmParticle(particles[p]);
      if (score < pBestScores[p]) {
        pBestScores[p] = score;
        pBest[p].set(particles[p]);
      }
      if (score < gBestScore) {
        gBestScore = score;
        gBest.set(particles[p]);
      }
    }

    convergence.push(Math.sqrt(gBestScore));

    for (let p = 0; p < nParticles; p++) {
      const pos = particles[p];
      const vel = velocities[p];
      const pb = pBest[p];
      for (let d = 0; d < totalDims; d++) {
        const r1 = rand();
        const r2 = rand();
        let nextV = w * vel[d] + c1 * r1 * (pb[d] - pos[d]) + c2 * r2 * (gBest[d] - pos[d]);
        if (nextV > 0.35) nextV = 0.35;
        if (nextV < -0.35) nextV = -0.35;
        vel[d] = nextV;
        pos[d] += nextV;
        if (d >= netWeightsCount + 4) {
          pos[d] = Math.max(0.65, Math.min(1.45, pos[d]));
        } else {
          pos[d] = Math.max(-3.5, Math.min(3.5, pos[d]));
        }
      }
    }
  }

  const psoTrainTimeMs = performance.now() - tPsoStart;

  const calibration: FuzzyCalibrationParams = {
    windWeight: Math.round(gBest[netWeightsCount + 4] * 100) / 100,
    precipWeight: Math.round(gBest[netWeightsCount + 5] * 100) / 100,
    humidityWeight: Math.round(gBest[netWeightsCount + 6] * 100) / 100,
    tempWeight: Math.round(gBest[netWeightsCount + 7] * 100) / 100,
  };

  // Evaluate test predictions for PSO & Hybrid (PSO + Fuzzy calibrated)
  const psoPredTemp: number[] = [];
  const hybridPredTemp: number[] = [];
  const hybridPredHum: number[] = [];
  const actualHum: number[] = [];
  const testSamples: TestPredictionPoint[] = [];

  for (let i = 0; i < testX.length; i++) {
    const out = forwardSample(testX[i], gBest);
    const predT = Math.max(bounds.tMin, Math.min(bounds.tMax, denormalize(out[0], bounds.tMin, bounds.tMax)));
    const predH = Math.max(20, Math.min(99, denormalize(out[1], bounds.hMin, bounds.hMax)));
    const predW = Math.max(0.2, Math.min(25, denormalize(out[2], bounds.wMin, bounds.wMax)));
    const predP = Math.max(0, Math.min(25, denormalize(out[3], bounds.pMin, bounds.pMax)));

    // Hybrid refinement: fuzzy risk-aware micro-correction under heavy precipitation/humidity
    const fuzzy = evaluateFuzzyWeatherRisk(predT, predH, predW, predP, calibration);
    const hybridT = predT - fuzzy.inputs.precip.heavy * 0.35 + (fuzzy.inputs.temp.optimal - 0.5) * 0.12;

    psoPredTemp.push(predT);
    hybridPredTemp.push(hybridT);
    hybridPredHum.push(predH);
    actualHum.push(testRecords[i].humidity);

    if (i < 60) {
      testSamples.push({
        index: i + 1,
        actualTemp: Math.round(testRecords[i].temperature * 10) / 10,
        fuzzyBaselineTemp: Math.round(fuzzyTestPredTemp[i] * 10) / 10,
        psoPredictedTemp: Math.round(predT * 10) / 10,
        hybridPredictedTemp: Math.round(hybridT * 10) / 10,
        actualHumidity: Math.round(testRecords[i].humidity * 10) / 10,
        hybridPredictedHumidity: Math.round(predH * 10) / 10,
      });
    }
  }

  const computeRegressionMetrics = (actual: number[], predicted: number[]) => {
    const m = actual.length;
    let sumSq = 0;
    let sumAbs = 0;
    let meanActual = 0;
    for (let i = 0; i < m; i++) meanActual += actual[i];
    meanActual /= m;

    let ssTot = 0;
    for (let i = 0; i < m; i++) {
      const err = actual[i] - predicted[i];
      sumSq += err * err;
      sumAbs += Math.abs(err);
      const dev = actual[i] - meanActual;
      ssTot += dev * dev;
    }

    const rmse = Math.sqrt(sumSq / m);
    const mae = sumAbs / m;
    const r2 = ssTot > 1e-8 ? Math.max(0, 1 - sumSq / ssTot) : 0;
    return {
      rmse: Math.round(rmse * 1000) / 1000,
      mae: Math.round(mae * 1000) / 1000,
      r2: Math.round(r2 * 10000) / 10000,
    };
  };

  const fuzzyMetrics = computeRegressionMetrics(fuzzyActualTemp, fuzzyTestPredTemp);
  const psoMetrics = computeRegressionMetrics(fuzzyActualTemp, psoPredTemp);
  const hybridMetrics = computeRegressionMetrics(fuzzyActualTemp, hybridPredTemp);

  const benchmarks: ModelBenchmark[] = [
    {
      name: 'Нечітка логіка (базові правила)',
      methodRole: 'Експертна нечітка оцінка без оптимізації',
      ...fuzzyMetrics,
      trainTimeMs: Math.round(fuzzyTrainTimeMs * 10) / 10,
    },
    {
      name: 'Ройовий інтелект (PSO мережа)',
      methodRole: 'Оптимізація ваг прогнозуючої моделі роєм частинок',
      ...psoMetrics,
      trainTimeMs: Math.round(psoTrainTimeMs * 10) / 10,
    },
    {
      name: 'Гібридна система (PSO + ЕА + Нечітка логіка)',
      methodRole: 'Калібрована роєм нечітка система + прогноз + еволюційний розклад',
      ...hybridMetrics,
      trainTimeMs: Math.round((psoTrainTimeMs + fuzzyTrainTimeMs) * 10) / 10,
    },
  ];

  // ------------------------------------------------------------------
  // Iterative multi-step horizon forecast (24h / 48h / 72h)
  // ------------------------------------------------------------------
  const rollingBuffer = normSeries.slice(-safeWindow - 4).map((item) => ({ ...item }));
  const lastRecord = records[records.length - 1];
  const lastTimeMs = new Date(lastRecord.timestamp.replace(' ', 'T') + ':00').getTime();

  const forecast: ForecastPoint[] = [];
  for (let step = 1; step <= horizonHours; step++) {
    const feat = extractFeatureVector(rollingBuffer, rollingBuffer.length, safeWindow);
    const out = forwardSample(feat, gBest);

    const prevNorm = rollingBuffer[rollingBuffer.length - 1];
    const nextHour = (prevNorm.hour + 1) % 24;

    // Blend PSO neural prediction with natural diurnal rhythm to keep multi-step rollout physically consistent
    const diurnalWave = -Math.cos((2 * Math.PI * (nextHour - 3)) / 24);
    const rawT = denormalize(out[0], bounds.tMin, bounds.tMax);
    const blendedT = Math.max(
      bounds.tMin - 1,
      Math.min(bounds.tMax + 1, rawT * 0.82 + (rawT + diurnalWave * 0.9) * 0.18)
    );
    const blendedH = Math.max(
      24,
      Math.min(98, denormalize(out[1], bounds.hMin, bounds.hMax) - diurnalWave * 1.4)
    );
    const blendedW = Math.max(0.4, Math.min(20, denormalize(out[2], bounds.wMin, bounds.wMax)));
    const rawP = denormalize(out[3], bounds.pMin, bounds.pMax);
    const blendedP = rawP < 0.25 ? 0 : Math.min(18, rawP);

    const tempVal = Math.round(blendedT * 10) / 10;
    const humVal = Math.round(blendedH * 10) / 10;
    const windVal = Math.round(blendedW * 10) / 10;
    const precipVal = Math.round(blendedP * 100) / 100;

    const fuzzyRisk = evaluateFuzzyWeatherRisk(
      tempVal,
      humVal,
      windVal,
      precipVal,
      calibration
    );

    const futureDate = new Date(lastTimeMs + step * 3600 * 1000);
    const yyyy = futureDate.getFullYear();
    const mm = String(futureDate.getMonth() + 1).padStart(2, '0');
    const dd = String(futureDate.getDate()).padStart(2, '0');
    const hh = String(futureDate.getHours()).padStart(2, '0');

    forecast.push({
      step,
      timestamp: `${yyyy}-${mm}-${dd} ${hh}:00`,
      hourOfDay: futureDate.getHours(),
      temperature: tempVal,
      humidity: humVal,
      windSpeed: windVal,
      precipitation: precipVal,
      fuzzyRisk,
    });

    rollingBuffer.push({
      t: normalize(tempVal, bounds.tMin, bounds.tMax),
      h: normalize(humVal, bounds.hMin, bounds.hMax),
      w: normalize(windVal, bounds.wMin, bounds.wMax),
      p: normalize(precipVal, bounds.pMin, bounds.pMax),
      hour: nextHour,
    });
  }

  return {
    forecast,
    convergence,
    calibration,
    benchmarks,
    testSamples,
  };
}
