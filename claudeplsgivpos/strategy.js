// ── STRATEGY ENGINE (local, rule-based — no external AI call) ─
// The previous version called api.anthropic.com directly from the
// browser with no key; that endpoint rejects unauthenticated
// browser calls, which is what produced "Invalid response format".
// This engine generates research ideas from the live indicators
// computed above, so it always works offline from any network.

const STRATEGIES = {
  momentum: { name: 'Momentum (EMA + RSI)',
    logic: 'Enter in the direction of the prevailing trend when price is riding above/below both EMAs and RSI confirms momentum without being deep in overbought/oversold territory.' },
  meanrev: { name: 'Mean Reversion (RSI + Bollinger Bands)',
    logic: 'Fade extremes: look for RSI in oversold/overbought zones combined with price piercing the outer Bollinger Band, anticipating a snap back toward the mean.' },
  trend: { name: 'Trend Following (EMA Cross)',
    logic: 'Trade the relationship between a fast and slow EMA — long when the fast EMA leads and price holds above both, short on the mirrored bearish setup.' },
  breakout: { name: 'Volatility Breakout (Bollinger Squeeze)',
    logic: 'Identify periods of compressed volatility (narrow Bollinger Band width) and position for an expansion move in the direction price is already leaning.' },
  macd: { name: 'MACD Crossover',
    logic: 'Use the MACD histogram crossing through zero (or accelerating away from it) as the trigger, confirming with the broader EMA trend.' },
  multi: { name: 'Multi-Factor Composite',
    logic: 'Blend EMA trend, RSI, MACD histogram, and Bollinger position into a single weighted score, only acting when multiple factors agree.' },
};

function scoreSignal(stg, a) {
  if (!a) return null;
  const notes = [];
  let bull = 0, bear = 0, total = 0;

  const add = (label, isBull, isBear, weight = 1) => {
    total += weight;
    if (isBull) { bull += weight; notes.push({ label, signal: 'bull' }); }
    else if (isBear) { bear += weight; notes.push({ label, signal: 'bear' }); }
    else notes.push({ label, signal: 'neut' });
  };

  if (a.aboveEma20 != null) add(`EMA20 ${a.aboveEma20 ? 'support' : 'resistance'}`, a.aboveEma20, !a.aboveEma20, 1);
  if (a.aboveEma50 != null) add(`EMA50 ${a.aboveEma50 ? 'support' : 'resistance'}`, a.aboveEma50, !a.aboveEma50, 1);
  if (a.rsi14 != null) {
    const rsiBull = a.rsi14 > 52 && a.rsi14 < 70;
    const rsiBear = a.rsi14 < 48 && a.rsi14 > 30;
    add(`RSI ${a.rsi14.toFixed(0)}`, rsiBull, rsiBear, 1);
  }
  if (a.macd) {
    const histRising = a.macd.prevHist != null && a.macd.hist > a.macd.prevHist;
    add(`MACD hist ${a.macd.hist >= 0 ? '+' : ''}${a.macd.hist.toFixed(4)}`, a.macd.hist > 0 && histRising, a.macd.hist < 0 && !histRising, 1.2);
  }
  if (a.bb) {
    const pctB = (a.price - a.bb.lower) / (a.bb.upper - a.bb.lower);
    if (stg === 'meanrev') {
      add(`Band position ${(pctB*100).toFixed(0)}%`, pctB < 0.12, pctB > 0.88, 1.4);
    } else if (stg === 'breakout') {
      add(`BB width ${(a.bb.width*100).toFixed(1)}%`, a.bb.width < 0.045 && a.mom20 > 0, a.bb.width < 0.045 && a.mom20 < 0, 1.4);
    } else {
      add(`Band position ${(pctB*100).toFixed(0)}%`, pctB > 0.5, pctB < 0.5, 0.6);
    }
  }
  if (a.mom20 != null) add(`20-bar momentum ${a.mom20>=0?'+':''}${a.mom20.toFixed(1)}%`, a.mom20 > 1.5, a.mom20 < -1.5, 1);
  if (a.volTrend !== 'n/a') add(`Volume ${a.volTrend}`, a.volTrend === 'rising' && bull >= bear, a.volTrend === 'rising' && bear > bull, 0.5);

  if (total === 0) return null;
  const net = (bull - bear) / total;
  const side = net >= 0 ? 'LONG' : 'SHORT';
  const strength = Math.min(1, Math.abs(net) + 0.15);
  return { side, strength, notes };
}

// ── STRATEGY-DERIVED ENTRY CALCULATOR ────────────────────────
// Each strategy computes its own "ideal entry" level from candle
// indicators rather than just stamping the current market price.
// This mirrors how real quant systems work: the entry is a price
// LEVEL the strategy says to wait for / act at, which may sit
// above or below where the market currently is.
function calcStratEntry(stg, a, livePrice, isLong) {
  const atrV = a.atr14 || livePrice * 0.01;

  if (stg === 'momentum') {
    // Enter near EMA20 — the dynamic momentum support/resistance.
    // Long: pull back to just above EMA20 is the ideal entry.
    // Short: bounce up to just below EMA20.
    if (a.ema20 == null) return { entry: livePrice, note: 'EMA20 unavailable — using live price' };
    const cushion = atrV * 0.15; // small ATR cushion to avoid buying right on the line
    const raw = isLong ? a.ema20 + cushion : a.ema20 - cushion;
    // If the ideal level is further away than 2 ATR, cap it closer
    const maxDrift = atrV * 2;
    const entry = isLong
      ? Math.max(raw, livePrice - maxDrift)
      : Math.min(raw, livePrice + maxDrift);
    return { entry, note: `EMA20 (${fmtPrice(a.ema20)}) + ATR cushion` };
  }

  if (stg === 'meanrev') {
    // Enter at/near the Bollinger Band edge — fading the extreme.
    // Long: price pierced lower band → entry = lower band value.
    // Short: price pierced upper band → entry = upper band value.
    if (!a.bb) return { entry: livePrice, note: 'BB unavailable — using live price' };
    const entry = isLong ? a.bb.lower : a.bb.upper;
    return { entry, note: `BB ${isLong ? 'lower' : 'upper'} band (${fmtPrice(entry)})` };
  }

  if (stg === 'trend') {
    // Enter at the EMA crossover zone: midpoint of EMA20/EMA50.
    // Long: wait for price to dip to midpoint, confirming the cross held.
    // Short: rally to midpoint.
    if (a.ema20 == null || a.ema50 == null)
      return { entry: livePrice, note: 'EMA cross unavailable — using live price' };
    const mid = (a.ema20 + a.ema50) / 2;
    // Bias slightly toward the faster EMA so we enter in the trend direction
    const biased = isLong ? mid * 1.001 : mid * 0.999;
    return { entry: biased, note: `EMA20/50 cross zone (${fmtPrice(biased)})` };
  }

  if (stg === 'breakout') {
    // Enter just beyond the recent swing high (long) or swing low (short)
    // — a confirmed breakout entry, not chasing the candle.
    const breakLevel = isLong ? a.resist : a.support;
    if (!breakLevel) return { entry: livePrice, note: 'No swing level — using live price' };
    const tick = breakLevel * 0.0015; // 0.15% beyond the level
    const entry = isLong ? breakLevel + tick : breakLevel - tick;
    return { entry, note: `Breakout beyond ${isLong ? 'resistance' : 'support'} (${fmtPrice(breakLevel)})` };
  }

  if (stg === 'macd') {
    // Entry based on the MACD zero-cross zone.
    // Use EMA26 as a proxy for the signal equilibrium price.
    // Long: enter slightly above EMA26; Short: slightly below.
    if (a.ema50 == null) return { entry: livePrice, note: 'EMA unavailable — using live price' };
    // EMA50 ≈ slow trend; we nudge toward live price by 30% weight
    const base = a.ema50 * 0.7 + livePrice * 0.3;
    const entry = isLong ? base * 1.002 : base * 0.998;
    return { entry, note: `MACD equilibrium zone (${fmtPrice(entry)})` };
  }

  if (stg === 'multi') {
    // Composite: weighted average of EMA20, BB midline, and live price.
    // Each factor gets a weight based on its signal direction.
    const weights = [];
    if (a.ema20 != null) weights.push({ val: a.ema20, w: 0.35 });
    if (a.bb)            weights.push({ val: a.bb.mid, w: 0.25 });
    weights.push({ val: livePrice, w: 0.40 });
    const totalW = weights.reduce((s, x) => s + x.w, 0);
    const raw = weights.reduce((s, x) => s + x.val * x.w, 0) / totalW;
    const entry = isLong ? raw * 1.001 : raw * 0.999;
    return { entry, note: `Multi-factor composite (EMA20 + BB mid + live)` };
  }

  return { entry: livePrice, note: 'using live price' };
}

function buildPosition(sym, m, stg, tf) {
  const a = m.info;
  if (!a) return null;
  const sig = scoreSignal(stg, a);
  if (!sig) return null;

  // livePrice = what OKX says RIGHT NOW (from ticker, shown as "Live Price" on card)
  const livePrice = m.price || a.price;
  const atrV      = a.atr14 || livePrice * 0.01;
  const isLong    = sig.side === 'LONG';

  // Calculated entry = strategy-derived level from indicator math
  const { entry, note: entryNote } = calcStratEntry(stg, a, livePrice, isLong);

  const slDist = Math.max(atrV * 1.4, entry * 0.006);
  const tpDist = Math.max(atrV * 2.4, entry * 0.012);
  let tp = isLong ? entry + tpDist : entry - tpDist;
  let sl = isLong ? entry - slDist : entry + slDist;

  // Respect key levels: don't set TP beyond resistance / below support
  if (isLong && a.resist)  tp = Math.min(tp, a.resist * 1.01);
  if (!isLong && a.support) tp = Math.max(tp, a.support * 0.99);

  const rr = Math.abs(tp - entry) / Math.abs(entry - sl);
  const confidence = Math.round(55 + sig.strength * 30);

  // Entry distance from live price — tells you if entry is above/below market
  const entryDiffPct = ((entry - livePrice) / livePrice * 100);
  const entryDir = Math.abs(entryDiffPct) < 0.05
    ? 'at market'
    : entryDiffPct > 0
      ? `+${entryDiffPct.toFixed(2)}% above live`
      : `${entryDiffPct.toFixed(2)}% below live`;

  const tagPool = {
    momentum: ['momentum','ema-rsi'], meanrev: ['mean-reversion','bollinger'],
    trend: ['trend-following','ema-cross'], breakout: ['volatility','bb-squeeze'],
    macd: ['macd','crossover'], multi: ['composite','multi-factor'],
  };
  const tags = [...(tagPool[stg]||['research']), tf];

  const stratInfo = STRATEGIES[stg] || STRATEGIES.momentum;
  const bullCount = sig.notes.filter(n=>n.signal==='bull').length;
  const bearCount = sig.notes.filter(n=>n.signal==='bear').length;

  const tfLabel   = TF_LABEL[tf] || tf;
  const isScalp   = TF_SCALP.has(tf);

  return {
    pair: sym, side: sig.side, timeframe: tf, tfLabel, isScalp,
    livePrice,                          // raw live price → shown in "Live Price" row
    entry: fmtNum(entry), tp: fmtNum(tp), sl: fmtNum(sl),
    entryNote: `${entryNote} · ${entryDir}`,
    rr: rr.toFixed(2), confidence,
    indicators: sig.notes.slice(0, 6),
    tags,
    summary: `${stratInfo.name} setup on ${sym}: ${bullCount} bullish vs ${bearCount} bearish signals net ${isLong?'long':'short'}. `
      + `RSI ${a.rsi14!=null?a.rsi14.toFixed(0):'n/a'}, price ${a.aboveEma20?'above':'below'} EMA20, `
      + `20-bar momentum ${a.mom20>=0?'+':''}${a.mom20.toFixed(1)}%.`,
    learnMore: {
      strategyName: stratInfo.name,
      strategyLogic: stratInfo.logic,
      cryptoApplication: `Applied to ${sym} using ${tfLabel} candles from OKX perpetual futures. EMA20/EMA50 track trend direction, RSI14 measures momentum, MACD(12,26,9) confirms shifts, and 20-period Bollinger Bands capture volatility context.`
        + (isScalp ? ` Note: ${tfLabel} is a scalp timeframe — signals are noisier and move faster. Entries can become stale within minutes. Always confirm with a higher timeframe before acting.` : ''),
      keySignals: sig.notes.map(n => `${n.label} (${n.signal})`).join(' · '),
      entryRationale: `Calculated entry (${fmtPrice(entry)}) derived from: ${entryNote}. Live price at scan time: ${fmtPrice(livePrice)}. Difference: ${entryDir}. This is the price level the strategy logic says to watch for — not a market order at current price.`,
      riskNote: `Stop placed ${((Math.abs(entry-sl)/entry)*100).toFixed(1)}% from entry using ATR(14). `
        + (isScalp ? `⚡ Scalp timeframe: moves can happen within seconds — use tight risk management and stay at your screen. ` : '')
        + `Crypto volatility can gap through stops. This is a paper-trade research idea, not investment advice.`,
      qcLink: 'https://www.quantconnect.com/tutorials/strategy-library/strategy-library',
    },
  };
}


// ── HTF BIAS EXTRACTOR ────────────────────────────────────────
// Returns { side:'LONG'|'SHORT'|'NEUTRAL', strength:0-1, summary:string }
// from indicator data. This is deliberately simpler than scoreSignal —
// we only want the broad trend direction, not a precise entry signal.
function htfBias(a) {
  if (!a) return { side: 'NEUTRAL', strength: 0, summary: 'No HTF data' };
  let bull = 0, bear = 0;

  // EMA structure (strongest weight — defines the trend)
  if (a.aboveEma20 != null) { a.aboveEma20 ? bull += 2 : bear += 2; }
  if (a.aboveEma50 != null) { a.aboveEma50 ? bull += 2 : bear += 2; }

  // Momentum
  if (a.mom20 != null) { a.mom20 > 2 ? bull += 1 : a.mom20 < -2 ? bear += 1 : null; }

  // MACD
  if (a.macd) { a.macd.hist > 0 ? bull += 1 : bear += 1; }

  // RSI mid-zone bias
  if (a.rsi14 != null) { a.rsi14 > 55 ? bull += 1 : a.rsi14 < 45 ? bear += 1 : null; }

  const total = bull + bear;
  if (total === 0) return { side: 'NEUTRAL', strength: 0, summary: 'Indicators inconclusive' };

  const net = (bull - bear) / total;
  const strength = Math.abs(net);
  const side = strength < 0.2 ? 'NEUTRAL' : net > 0 ? 'LONG' : 'SHORT';

  const ema = a.ema20 != null ? `EMA20 ${a.aboveEma20?'support':'resistance'}` : '';
  const rsiStr = a.rsi14 != null ? ` · RSI ${a.rsi14.toFixed(0)}` : '';
  const momStr = a.mom20 != null ? ` · mom ${a.mom20>=0?'+':''}${a.mom20.toFixed(1)}%` : '';
  return {
    side,
    strength,
    summary: `${ema}${rsiStr}${momStr}`,
    bull, bear,
  };
}

