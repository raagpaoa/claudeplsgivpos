// ── TECHNICAL INDICATORS ──────────────────────────────────────
function ema(closes, n) {
  if (closes.length < n) return null;
  const k = 2 / (n + 1);
  let v = closes.slice(0, n).reduce((a, b) => a + b, 0) / n;
  for (let i = n; i < closes.length; i++) v = closes[i] * k + v * (1 - k);
  return v;
}

function emaSeries(closes, n) {
  if (closes.length < n) return [];
  const k = 2 / (n + 1);
  const out = [];
  let v = closes.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out.push(v);
  for (let i = n; i < closes.length; i++) { v = closes[i] * k + v * (1 - k); out.push(v); }
  return out;
}

function rsi(closes, n = 14) {
  if (closes.length < n + 1) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i] - closes[i - 1];
    d > 0 ? g += d : l -= d;
  }
  let ag = g / n, al = l / n;
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    ag = (ag * (n - 1) + Math.max(d, 0)) / n;
    al = (al * (n - 1) + Math.max(-d, 0)) / n;
  }
  return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
}

function atr(klines, n = 14) {
  const trs = [];
  for (let i = 1; i < klines.length; i++) {
    const h = +klines[i][2], lo = +klines[i][3], pc = +klines[i - 1][4];
    trs.push(Math.max(h - lo, Math.abs(h - pc), Math.abs(lo - pc)));
  }
  if (!trs.length) return null;
  return trs.slice(-n).reduce((a, b) => a + b, 0) / Math.min(n, trs.length);
}

function macd(closes) {
  if (closes.length < 35) return null;
  const fastSeries = emaSeries(closes, 12);
  const slowSeries = emaSeries(closes, 26);
  const off = fastSeries.length - slowSeries.length;
  const macdLine = slowSeries.map((s, i) => fastSeries[i + off] - s);
  if (macdLine.length < 9) return null;
  const signalSeries = emaSeries(macdLine, 9);
  const hist = signalSeries.map((s, i) => macdLine[i + (macdLine.length - signalSeries.length)] - s);
  return {
    macd: macdLine[macdLine.length - 1],
    signal: signalSeries[signalSeries.length - 1],
    hist: hist[hist.length - 1],
    prevHist: hist.length > 1 ? hist[hist.length - 2] : null,
  };
}

function bollinger(closes, n = 20, mult = 2) {
  if (closes.length < n) return null;
  const slice = closes.slice(-n);
  const mean = slice.reduce((a, b) => a + b, 0) / n;
  const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const sd = Math.sqrt(variance);
  return { mid: mean, upper: mean + mult * sd, lower: mean - mult * sd, width: (4 * mult * sd) / mean };
}

function analyse(klines) {
  if (!klines || klines.length < 30) return null;
  const c  = klines.map(k => +k[4]);
  const v  = klines.map(k => +k[5]);
  const last = c[c.length - 1];
  const ema20 = ema(c, Math.min(20, c.length - 1));
  const ema50 = ema(c, Math.min(50, c.length - 1));
  const rsi14 = rsi(c, 14);
  const atr14 = atr(klines, 14);
  const md    = macd(c);
  const bb    = bollinger(c, Math.min(20, c.length - 1));
  const hasVol = v.some(x => x > 0);
  const vol5  = v.slice(-5).reduce((a,b)=>a+b,0)/5;
  const vol10 = v.slice(-10,-5).reduce((a,b)=>a+b,0)/Math.max(1, v.slice(-10,-5).length);
  const volTrend = !hasVol ? 'n/a' : vol5 > vol10*1.2 ? 'rising' : vol5 < vol10*0.8 ? 'falling' : 'steady';
  const lookback = Math.min(20, c.length - 1);
  const mom = ((last - c[c.length - 1 - lookback]) / c[c.length - 1 - lookback]) * 100;
  const span = Math.min(30, klines.length);
  const highs = klines.slice(-span).map(k=>+k[2]);
  const lows  = klines.slice(-span).map(k=>+k[3]);
  return {
    price: last, ema20, ema50, rsi14, atr14, macd: md, bb, volTrend, mom20: mom,
    resist: Math.max(...highs), support: Math.min(...lows),
    aboveEma20: ema20!=null ? last > ema20 : null,
    aboveEma50: ema50!=null ? last > ema50 : null,
  };
}

