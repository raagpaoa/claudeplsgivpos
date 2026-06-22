// ── TICKER STRIP ──────────────────────────────────────────────
// Fast-poll price refresh: hits OKX REST every 3 s and patches the DOM
// in-place (no full repaint). This mirrors WebSocket-like immediacy
// without needing a persistent connection or a Pro plan.

let _lastPrices = {};  // sym -> last price we painted, for delta-flash

async function refreshTicker() {
  const allSyms = Array.from(new Set(Object.values(PAIR_SETS).flat()));
  try {
    const bySym = await okxMarkets(allSyms);
    if (!Object.keys(bySym).length) return;
    liveData = bySym;
    workingSrc = 'OKX';
    patchTickerDOM(bySym);
    updateCardLivePrices();
    document.getElementById('tickerTs').textContent =
      `via OKX Perps · ${new Date().toLocaleTimeString()} · live`;
  } catch(e) {
    console.warn('[AutoRefresh] skipped:', e.message);
  }
}

// Patch just the changed price cells — avoids full innerHTML wipe so the
// browser doesn't reflash the entire strip on every 3-second poll.
function patchTickerDOM(bySym) {
  const row = document.getElementById('tickerRow');
  STRIP_SYMS.forEach(sym => {
    const t = bySym[sym]; if (!t) return;
    const price = +t.lastPrice;
    const chg   = +t.priceChangePercent;
    const cls   = chg > 0 ? 'up' : chg < 0 ? 'dn' : 'flat';

    // Try to find an existing tick cell for this symbol
    let cell = row.querySelector(`[data-tick="${sym}"]`);
    if (!cell) {
      // First paint — create the cell
      cell = document.createElement('div');
      cell.className = 'tick';
      cell.dataset.tick = sym;
      cell.innerHTML = `<div class="tick-sym">${sym}</div>
        <div class="tick-price ${cls}" data-price></div>
        <div class="tick-chg ${cls}" data-chg></div>`;
      row.appendChild(cell);
    }

    const priceEl = cell.querySelector('[data-price]');
    const chgEl   = cell.querySelector('[data-chg]');
    const prev = _lastPrices[sym];

    // Flash green/red on direction change
    if (prev !== undefined && price !== prev) {
      const flash = price > prev ? 'flash-up' : 'flash-dn';
      priceEl.classList.remove('flash-up','flash-dn');
      void priceEl.offsetWidth; // force reflow to restart animation
      priceEl.classList.add(flash);
    }
    _lastPrices[sym] = price;

    priceEl.className = `tick-price ${cls}`;
    priceEl.setAttribute('data-price','');
    priceEl.textContent = fmtPrice(price);
    chgEl.className = `tick-chg ${cls}`;
    chgEl.setAttribute('data-chg','');
    chgEl.textContent = `${chg>0?'+':''}${chg.toFixed(2)}%`;
  });
}

function updateCardLivePrices() {
  // Re-paint the LIVE PRICE row on each rendered card using latest liveData
  document.querySelectorAll('.lpr[data-sym]').forEach(el => {
    const sym = el.getAttribute('data-sym');
    const md  = liveData[sym];
    if (!md) return;
    const price = +md.lastPrice;
    const chg   = +md.priceChangePercent;
    const chgc  = chg >= 0 ? 'up' : 'dn';
    // Entry is stored in the card's Calc. Entry cell
    const card     = el.closest('.pcard');
    const entryEl  = card ? card.querySelector('.vl.en') : null;
    const entryVal = entryEl ? parseFloat(entryEl.textContent) : price;
    const dist     = Math.abs((price - entryVal) / entryVal * 100);
    const dc       = dist < 1 ? 'near' : dist < 3 ? 'mid' : 'far';
    const aboveBelow = price > entryVal ? '↑ above entry' : price < entryVal ? '↓ below entry' : 'at entry';
    el.querySelector('.lpr-val').innerHTML =
      `${fmtPrice(price)} <span class="${chgc}" style="font-size:.6rem">${chg>=0?'+':''}${chg.toFixed(2)}% 24h</span>`;
    const distEl = el.querySelector('.lpr-dist');
    if (distEl) {
      distEl.className = `lpr-dist ${dc}`;
      distEl.textContent = `${dist.toFixed(1)}% · ${aboveBelow}`;
    }
  });
}

async function loadTicker() {
  const row = document.getElementById('tickerRow');
  const ts  = document.getElementById('tickerTs');

  const allSyms = Array.from(new Set(Object.values(PAIR_SETS).flat()));

  try {
    const bySym = await okxMarkets(allSyms);
    if (!Object.keys(bySym).length) throw new Error('OKX: no symbols matched');
    liveData = bySym;
    workingSrc = 'OKX';
    initialPaintTicker(row, ts, 'OKX Perps', Object.keys(bySym).length);
  } catch (e) {
    console.error('[Ticker]', e);
    ts.textContent = '⚠ Could not reach OKX perpetuals — using estimates';
    loadFallback();
  }
}

// First-time paint: build cells with data-tick attributes so patchTickerDOM can find them
function initialPaintTicker(row, ts, srcName, count) {
  row.innerHTML = '';
  STRIP_SYMS.forEach(sym => {
    const t = liveData[sym]; if (!t) return;
    const chg = +t.priceChangePercent;
    const cls = chg > 0 ? 'up' : chg < 0 ? 'dn' : 'flat';
    const price = +t.lastPrice;
    _lastPrices[sym] = price;
    const cell = document.createElement('div');
    cell.className = 'tick';
    cell.dataset.tick = sym;
    cell.innerHTML = `<div class="tick-sym">${sym}</div>
      <div class="tick-price ${cls}" data-price>${fmtPrice(price)}</div>
      <div class="tick-chg ${cls}" data-chg>${chg>0?'+':''}${chg.toFixed(2)}%</div>`;
    row.appendChild(cell);
  });
  ts.textContent = `via ${srcName} · ${new Date().toLocaleTimeString()} · live`;
  setReady(`● live via ${srcName}`);
  document.getElementById('intro').innerHTML = `
    <div class="ico">🟢</div><h3>Live Data Ready</h3>
    <p>Loaded <strong>${count} assets</strong> from ${srcName}'s public API.<br>
    Select parameters and click <strong>SCAN HTF → LTF</strong> to generate research positions.</p>`;
}

function setReady(label) {
  document.getElementById('ds').textContent = label;
  document.getElementById('ds').className = 'ds live';
  document.getElementById('scanBtnH').disabled = false;
}

function loadFallback() {
  const fb = {
    BTC:{lastPrice:105200,priceChangePercent:1.2,quoteVolume:2945640000},
    ETH:{lastPrice:2580,priceChangePercent:-0.5,quoteVolume:464400000},
    SOL:{lastPrice:172,priceChangePercent:2.1,quoteVolume:722400000},
    BNB:{lastPrice:688,priceChangePercent:0.8,quoteVolume:309600000},
    XRP:{lastPrice:0.625,priceChangePercent:-1.1,quoteVolume:53125000},
    ADA:{lastPrice:0.782,priceChangePercent:0.6,quoteVolume:74290000},
    AVAX:{lastPrice:38.5,priceChangePercent:1.4,quoteVolume:123200000},
    DOGE:{lastPrice:0.178,priceChangePercent:-0.3,quoteVolume:145960000},
    LINK:{lastPrice:18.2,priceChangePercent:2.3,quoteVolume:163800000},
    MATIC:{lastPrice:0.52,priceChangePercent:-0.8,quoteVolume:33800000},
    AAVE:{lastPrice:280,priceChangePercent:1.9,quoteVolume:117600000},
    UNI:{lastPrice:12.1,priceChangePercent:-0.4,quoteVolume:102850000},
    ARB:{lastPrice:0.91,priceChangePercent:1.7,quoteVolume:40950000},
    OP:{lastPrice:1.22,priceChangePercent:-0.6,quoteVolume:39040000},
    FET:{lastPrice:1.48,priceChangePercent:3.2,quoteVolume:41440000},
    RENDER:{lastPrice:5.9,priceChangePercent:2.8,quoteVolume:44250000},
    PEPE:{lastPrice:0.00001285,priceChangePercent:5.4,quoteVolume:109225000},
    SHIB:{lastPrice:0.0000195,priceChangePercent:-1.2,quoteVolume:120900000},
    WIF:{lastPrice:1.82,priceChangePercent:4.1,quoteVolume:154700000},
    TAO:{lastPrice:485,priceChangePercent:3.8,quoteVolume:155200000},
    DOT:{lastPrice:7.8,priceChangePercent:0.9,quoteVolume:93600000},
  };
  Object.assign(liveData, fb);
  workingSrc = 'estimated';
  const row = document.getElementById('tickerRow');
  row.innerHTML = '';
  STRIP_SYMS.forEach(sym => {
    const t = liveData[sym]; if (!t) return;
    const chg = +t.priceChangePercent;
    const cls = chg > 0 ? 'up' : chg < 0 ? 'dn' : 'flat';
    const price = +t.lastPrice;
    _lastPrices[sym] = price;
    const cell = document.createElement('div');
    cell.className = 'tick';
    cell.dataset.tick = sym;
    cell.innerHTML = `<div class="tick-sym">${sym}</div>
      <div class="tick-price ${cls}" data-price>${fmtPrice(price)}</div>
      <div class="tick-chg ${cls}" data-chg>${chg>0?'+':''}${chg.toFixed(2)}%</div>`;
    row.appendChild(cell);
  });
  setReady('● estimated prices (network unreachable)');
  document.getElementById('intro').innerHTML = `
    <div class="ico">⚠</div><h3>Using Estimated Prices</h3>
    <p>Live market APIs couldn't be reached from this browser/network just now.
    Reference prices are being used instead so you can still try the scanner.
    <br><br>Click <strong>SCAN HTF → LTF</strong> to continue, or reload to retry live data.</p>`;
}

