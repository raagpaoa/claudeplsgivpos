// ── HTF/LTF DUAL SCAN ─────────────────────────────────────────
async function runHtfLtfScan() {
  const btn     = document.getElementById('scanBtnH');
  const loading = document.getElementById('loading');
  const results = document.getElementById('results');
  const intro   = document.getElementById('intro');
  const errEl   = document.getElementById('err');
  const stage   = document.getElementById('loadStage');

  btn.disabled  = true;
  loading.style.display = 'block';
  results.style.display = 'none';
  intro.style.display   = 'none';
  errEl.style.display   = 'none';

  const pg  = document.getElementById('pairGroupH').value;
  const stg = document.getElementById('strategyH').value;
  const htf = document.getElementById('htfSelect').value;
  const ltf = document.getElementById('ltfSelect').value;
  const pairs = PAIR_SETS[pg] || PAIR_SETS.major;

  // Refresh live prices and immediately patch the ticker strip
  stage.textContent = 'Refreshing live prices…';
  try {
    const allSyms = Array.from(new Set(Object.values(PAIR_SETS).flat()));
    const fresh = await okxMarkets(allSyms);
    if (Object.keys(fresh).length) {
      liveData = fresh; workingSrc = 'OKX';
      patchTickerDOM(fresh);
      document.getElementById('tickerTs').textContent =
        `via OKX Perps · ${new Date().toLocaleTimeString()} · live`;
    }
  } catch(e) { console.warn('[HTF/LTF] price refresh skipped'); }

  window._klinesCache = window._klinesCache || {};
  const positions = [];
  let anySource = null;

  try {
    for (const sym of pairs) {
      if (positions.length >= 4) break;
      const ticker = liveData[sym];
      if (!ticker) continue;

      // ── Step 1: fetch HTF candles + compute bias ──
      stage.textContent = `[HTF ${TF_LABEL[htf]}] Fetching ${sym}…`;
      const { candles: htfCandles, src: htfSrc } = await getCandles(sym, htf);
      if (htfSrc) anySource = htfSrc;
      const htfInfo = analyse(htfCandles);
      const bias    = htfBias(htfInfo);

      // ── Step 2: fetch LTF candles + compute entry ──
      stage.textContent = `[LTF ${TF_LABEL[ltf]}] Fetching ${sym}…`;
      const { candles: ltfCandles, src: ltfSrc } = await getCandles(sym, ltf);
      if (ltfSrc) anySource = ltfSrc;
      if (ltfCandles) window._klinesCache[sym] = ltfCandles;
      const ltfInfo = analyse(ltfCandles);
      if (!ltfInfo) continue;

      const livePrice = +ticker.lastPrice;
      const sig = scoreSignal(stg, ltfInfo);
      if (!sig) continue;

      // ── Step 3: check alignment ──
      const ltfSide = sig.side;
      let alignment = 'neutral';
      if (bias.side !== 'NEUTRAL') {
        alignment = bias.side === ltfSide ? 'align' : 'conflict';
      }

      // ── Step 4: build position (LTF-derived entry) ──
      const mData = {
        symbol: sym, price: livePrice,
        chg24h: +ticker.priceChangePercent,
        vol24h: +ticker.quoteVolume || 0,
        info: ltfInfo,
      };
      const pos = buildPosition(sym, mData, stg, ltf);
      if (!pos) continue;

      // Attach HTF metadata to the position
      pos.htf = {
        tf: htf, tfLabel: TF_LABEL[htf],
        bias: bias.side,
        strength: bias.strength,
        summary: bias.summary,
        alignment,
      };

      positions.push(pos);
    }

    if (!positions.length) {
      throw new Error('No signals generated. Try a different pair group or timeframe combination.');
    }

    renderHtfLtfPositions(positions, htf, ltf, anySource);

  } catch(e) {
    errEl.innerHTML = `<strong>⚠ Error</strong><br><br>${(e.message||String(e)).replace(/\n/g,'<br>')}`;
    errEl.style.display = 'block';
    intro.style.display = 'block';
    console.error('[HTF/LTF]', e);
  } finally {
    btn.disabled  = false;
    loading.style.display = 'none';
  }
}

function renderHtfLtfPositions(positions, htf, ltf, src) {
  const grid = document.getElementById('posGrid');
  const htfLabel = TF_LABEL[htf] || htf;
  const ltfLabel = TF_LABEL[ltf] || ltf;
  const aligned  = positions.filter(p => p.htf && p.htf.alignment === 'align').length;
  document.getElementById('resMeta').textContent =
    `${positions.length} positions · HTF ${htfLabel} → LTF ${ltfLabel} · ${aligned}/${positions.length} aligned · ${new Date().toLocaleTimeString()} · paper trade only`;
  grid.innerHTML = '';
  positions.forEach((p, i) => renderCard(p, i, null, true));
  document.getElementById('results').style.display = 'block';
  document.getElementById('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}


loadTicker();
// Fast-poll live prices every 3 seconds — patches DOM in-place without flashing the whole strip
setInterval(refreshTicker, 3000);
