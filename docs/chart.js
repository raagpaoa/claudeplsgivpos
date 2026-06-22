// ── CHART STATE — stores position data per card index ────────
const _chartState = {};  // i -> { position, md }

function redrawChart(i) {
  const s = _chartState[i];
  if (s) drawMiniChart(i, s.position, s.md);
}

// ── MINI CHART RENDERER ───────────────────────────────────────
function drawMiniChart(i, position, md) {
  const canvas = document.getElementById('chart' + i);
  const infoEl = document.getElementById('chartInfo' + i);
  if (!canvas) return;

  // Store for redraw-on-toggle
  _chartState[i] = { position, md };

  // Read overlay toggles
  const ov = {
    levels: document.getElementById(`ov_levels_${i}`)?.checked ?? true,
    ema20:  document.getElementById(`ov_ema20_${i}`)?.checked  ?? true,
    ema50:  document.getElementById(`ov_ema50_${i}`)?.checked  ?? true,
    bb:     document.getElementById(`ov_bb_${i}`)?.checked     ?? false,
    rsi:    document.getElementById(`ov_rsi_${i}`)?.checked    ?? false,
    macd:   document.getElementById(`ov_macd_${i}`)?.checked   ?? false,
    vol:    document.getElementById(`ov_vol_${i}`)?.checked    ?? true,
  };

  const box = document.getElementById('ccb' + i);
  const W   = box ? box.offsetWidth  || 300 : 300;
  const H   = box ? box.offsetHeight || 160 : 160;

  const dpr = window.devicePixelRatio || 1;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width  = W + 'px';
  canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const entry = +position.entry || 0;
  const tp    = +position.tp    || 0;
  const sl    = +position.sl    || 0;
  const side  = (position.side||'LONG').toUpperCase();

  const C = {
    bg:     '#080c14',
    grid:   'rgba(26,40,64,.55)',
    line:   side==='LONG'?'#10b981':'#ef4444',
    fill1:  side==='LONG'?'rgba(16,185,129,.10)':'rgba(239,68,68,.10)',
    fill2:  'rgba(0,0,0,0)',
    entry:  '#f0b90b',
    tp:     '#10b981',
    sl:     '#ef4444',
    ema20:  '#60a5fa',
    ema50:  '#a78bfa',
    bbUp:   'rgba(251,191,36,.5)',
    bbMid:  'rgba(251,191,36,.25)',
    bbFill: 'rgba(251,191,36,.04)',
    rsiLine:'#f87171',
    macdPos:'rgba(52,211,153,.7)',
    macdNeg:'rgba(239,68,68,.7)',
    macdSig:'rgba(251,191,36,.8)',
    volUp:  'rgba(16,185,129,.35)',
    volDn:  'rgba(239,68,68,.35)',
    candle: { up:'#10b981', dn:'#ef4444', wick:'rgba(255,255,255,.28)' },
  };

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const sym    = position.pair;
  const klines = window._klinesCache && window._klinesCache[sym];

  if (klines && klines.length >= 10) {
    drawCandleChart(ctx, W, H, C, klines, entry, tp, sl, ov, position, i);
    const first = +klines[0][4], last = +klines[klines.length-1][4];
    const pctChg = ((last - first) / first * 100).toFixed(2);
    if (infoEl) infoEl.textContent = (pctChg >= 0 ? '+' : '') + pctChg + '%';
  } else {
    drawSyntheticChart(ctx, W, H, C, entry, tp, sl, side, md, ov);
    if (infoEl && md) {
      const chg = md.chg24h;
      infoEl.textContent = (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% 24h';
    }
  }
}

// ── EMA + BB helpers for overlay ─────────────────────────────
function computeEmaFull(closes, n) {
  if (closes.length < n) return [];
  const k = 2 / (n + 1);
  const out = new Array(closes.length).fill(null);
  let v = closes.slice(0, n).reduce((a,b)=>a+b,0) / n;
  out[n-1] = v;
  for (let i = n; i < closes.length; i++) { v = closes[i]*k + v*(1-k); out[i] = v; }
  return out;
}
function computeBBFull(closes, n=20, mult=2) {
  const upper=[], mid=[], lower=[];
  for (let i=0; i<closes.length; i++) {
    if (i < n-1) { upper.push(null); mid.push(null); lower.push(null); continue; }
    const sl = closes.slice(i-n+1, i+1);
    const m  = sl.reduce((a,b)=>a+b,0)/n;
    const sd = Math.sqrt(sl.reduce((a,b)=>a+(b-m)**2,0)/n);
    upper.push(m+mult*sd); mid.push(m); lower.push(m-mult*sd);
  }
  return {upper,mid,lower};
}
function computeRSIFull(closes, n=14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length < n+1) return out;
  let g=0,l=0;
  for (let i=1;i<=n;i++) { const d=closes[i]-closes[i-1]; d>0?g+=d:l-=d; }
  let ag=g/n, al=l/n;
  out[n] = al===0?100:100-100/(1+ag/al);
  for (let i=n+1;i<closes.length;i++) {
    const d=closes[i]-closes[i-1];
    ag=(ag*(n-1)+Math.max(d,0))/n; al=(al*(n-1)+Math.max(-d,0))/n;
    out[i] = al===0?100:100-100/(1+ag/al);
  }
  return out;
}
function computeMACDFull(closes) {
  const k12=2/13, k26=2/27, k9=2/10;
  const ema12=[],ema26=[],macdLine=[],signal=[],hist=[];
  let e12=null,e26=null,sig=null;
  for (let i=0;i<closes.length;i++) {
    e12 = e12===null ? closes[i] : closes[i]*k12+e12*(1-k12);
    e26 = e26===null ? closes[i] : closes[i]*k26+e26*(1-k26);
    const m = e12-e26;
    sig = sig===null ? m : m*k9+sig*(1-k9);
    ema12.push(e12); ema26.push(e26); macdLine.push(m); signal.push(sig); hist.push(m-sig);
  }
  return {macdLine,signal,hist};
}

function drawCandleChart(ctx, W, H, C, klines, entry, tp, sl, ov, position, cardIdx) {
  const slice = klines.slice(-60);
  const closes = slice.map(k=>+k[4]);
  const n = slice.length;

  // Compute overlays up-front
  const ema20arr = ov.ema20 ? computeEmaFull(closes,Math.min(20,n)) : [];
  const ema50arr = ov.ema50 ? computeEmaFull(closes,Math.min(50,n)) : [];
  const bbData   = ov.bb    ? computeBBFull(closes,Math.min(20,n))   : null;
  const rsiArr   = ov.rsi   ? computeRSIFull(closes)                  : [];
  const macdData = ov.macd  ? computeMACDFull(closes)                 : null;

  // Decide layout — sub-panels for RSI and/or MACD
  const subPanels = (ov.rsi ? 1 : 0) + (ov.macd ? 1 : 0);
  const subH = subPanels > 0 ? Math.min(40, (H * 0.22)) : 0;
  const mainH = H - subPanels * (subH + 2);
  const pad = { l:6, r:48, t:8, b:4 };

  // Price range: include overlays in the range
  const highs = slice.map(k=>+k[2]);
  const lows  = slice.map(k=>+k[3]);
  const allP  = [...highs, ...lows,
    ...(ov.levels?[entry,tp,sl]:[]),
    ...(ov.ema20?ema20arr.filter(Boolean):[]),
    ...(ov.ema50?ema50arr.filter(Boolean):[]),
    ...(ov.bb && bbData ? [...bbData.upper.filter(Boolean),...bbData.lower.filter(Boolean)] : []),
  ].filter(Boolean);
  const minP = Math.min(...allP)*0.9993;
  const maxP = Math.max(...allP)*1.0007;

  const scaleY = v => pad.t + (mainH - pad.t - pad.b) * (1 - (v - minP) / (maxP - minP));
  const bw = Math.max(1.5, (W - pad.l - pad.r) / n - 1);
  const barX = idx => pad.l + idx * (bw + 1);

  // ── grid lines ──
  ctx.strokeStyle = C.grid; ctx.lineWidth = 0.5;
  for (let gi=1;gi<=4;gi++) {
    const gy = pad.t + (mainH - pad.t - pad.b) * gi / 5;
    ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(W - pad.r + 2, gy); ctx.stroke();
    // price label on right
    const pLabel = fmtPrice(maxP - (maxP-minP)*gi/5);
    ctx.fillStyle='rgba(74,96,128,.7)';ctx.font='6px SF Mono,monospace';
    ctx.fillText(pLabel, W-pad.r+4, gy+2);
  }

  // ── volume bars (behind candles) ──
  if (ov.vol) {
    const vols = slice.map(k=>+k[5]);
    const maxVol = Math.max(...vols) || 1;
    const volH = (mainH - pad.t - pad.b) * 0.18;
    const volBase = mainH - pad.b;
    slice.forEach((k, idx) => {
      const isUp = +k[4] >= +k[1];
      const vh = (vols[idx]/maxVol)*volH;
      ctx.fillStyle = isUp ? C.volUp : C.volDn;
      ctx.fillRect(barX(idx), volBase - vh, bw, vh);
    });
  }

  // ── Bollinger Band fill ──
  if (ov.bb && bbData) {
    ctx.beginPath();
    let started=false;
    bbData.upper.forEach((v,i)=>{ if(v===null)return; const x=barX(i)+bw/2; started?ctx.lineTo(x,scaleY(v)):ctx.moveTo(x,scaleY(v)); started=true; });
    [...bbData.lower].reverse().forEach((v,ri)=>{ if(v===null)return; const i=bbData.lower.length-1-ri; ctx.lineTo(barX(i)+bw/2, scaleY(v)); });
    ctx.closePath();
    ctx.fillStyle=C.bbFill; ctx.fill();
    // upper/lower lines
    ['upper','lower'].forEach(key=>{
      ctx.beginPath(); let s=false;
      bbData[key].forEach((v,i)=>{ if(v===null)return; const x=barX(i)+bw/2; s?ctx.lineTo(x,scaleY(v)):ctx.moveTo(x,scaleY(v)); s=true; });
      ctx.strokeStyle=C.bbUp; ctx.lineWidth=0.8; ctx.setLineDash([3,3]); ctx.stroke(); ctx.setLineDash([]);
    });
    // mid line
    ctx.beginPath(); let sm=false;
    bbData.mid.forEach((v,i)=>{ if(v===null)return; const x=barX(i)+bw/2; sm?ctx.lineTo(x,scaleY(v)):ctx.moveTo(x,scaleY(v)); sm=true; });
    ctx.strokeStyle=C.bbMid; ctx.lineWidth=0.6; ctx.setLineDash([2,4]); ctx.stroke(); ctx.setLineDash([]);
  }

  // ── candles ──
  slice.forEach((k, idx) => {
    const o=+k[1],h=+k[2],lo=+k[3],c=+k[4];
    const x=barX(idx); const isUp=c>=o; const col=isUp?C.candle.up:C.candle.dn;
    ctx.strokeStyle=C.candle.wick; ctx.lineWidth=0.8;
    ctx.beginPath(); ctx.moveTo(x+bw/2,scaleY(h)); ctx.lineTo(x+bw/2,scaleY(lo)); ctx.stroke();
    const yT=scaleY(Math.max(o,c)), yB=scaleY(Math.min(o,c));
    ctx.fillStyle=col; ctx.globalAlpha=0.88;
    ctx.fillRect(x,yT,bw,Math.max(1.5,yB-yT)); ctx.globalAlpha=1;
  });

  // ── EMA lines ──
  const drawEmaLine = (arr, color) => {
    ctx.beginPath(); let s=false;
    arr.forEach((v,i)=>{ if(v===null)return; const x=barX(i)+bw/2; s?ctx.lineTo(x,scaleY(v)):ctx.moveTo(x,scaleY(v)); s=true; });
    ctx.strokeStyle=color; ctx.lineWidth=1.2; ctx.lineJoin='round'; ctx.stroke();
  };
  if (ov.ema20 && ema20arr.length) drawEmaLine(ema20arr, C.ema20);
  if (ov.ema50 && ema50arr.length) drawEmaLine(ema50arr, C.ema50);

  // ── Entry / TP / SL horizontal lines ──
  const drawHLine = (price, color, label, dash) => {
    if (!price || !ov.levels) return;
    const y = scaleY(price);
    if (y < pad.t-2 || y > mainH - pad.b + 2) return;
    ctx.strokeStyle=color; ctx.lineWidth=1; ctx.setLineDash(dash||[4,3]);
    ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(W-pad.r+2,y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle=color; ctx.font='bold 7.5px SF Mono,monospace';
    ctx.fillText(label, W-pad.r+4, y+3);
  };
  drawHLine(entry,C.entry,'ENTRY',[5,3]);
  drawHLine(tp,   C.tp,   'TP',   [3,3]);
  drawHLine(sl,   C.sl,   'SL',   [3,3]);

  // ── sub-panels: RSI and MACD ──
  let panelY = mainH + 2;

  if (ov.rsi && rsiArr.length) {
    // background
    ctx.fillStyle='rgba(0,0,0,.3)';
    ctx.fillRect(0, panelY, W, subH);
    ctx.strokeStyle=C.grid; ctx.lineWidth=0.4;
    ctx.strokeRect(0, panelY, W, subH);

    const rsiScale = v => panelY + subH * (1-(v-0)/100);
    // overbought/oversold zones
    ctx.fillStyle='rgba(239,68,68,.07)';
    ctx.fillRect(pad.l, panelY, W-pad.l-pad.r+2, subH * 0.3);
    ctx.fillStyle='rgba(16,185,129,.07)';
    ctx.fillRect(pad.l, panelY + subH*0.7, W-pad.l-pad.r+2, subH*0.3);
    // 70/30 lines
    [70,50,30].forEach(v=>{
      ctx.strokeStyle=v===50?'rgba(100,116,139,.3)':'rgba(239,68,68,.2)';
      ctx.lineWidth=0.5; ctx.setLineDash([2,3]);
      ctx.beginPath(); ctx.moveTo(pad.l,rsiScale(v)); ctx.lineTo(W-pad.r+2,rsiScale(v)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle='rgba(74,96,128,.7)'; ctx.font='5.5px SF Mono,monospace';
      ctx.fillText(v, W-pad.r+4, rsiScale(v)+2);
    });
    // RSI line
    ctx.beginPath(); let rs=false;
    rsiArr.forEach((v,i)=>{
      if(v===null)return;
      const x=barX(i)+bw/2, y=rsiScale(Math.max(0,Math.min(100,v)));
      rs?ctx.lineTo(x,y):ctx.moveTo(x,y); rs=true;
    });
    ctx.strokeStyle=C.rsiLine; ctx.lineWidth=1.2; ctx.lineJoin='round'; ctx.stroke();
    // label
    ctx.fillStyle='rgba(248,113,113,.7)'; ctx.font='bold 6px SF Mono,monospace';
    ctx.fillText('RSI', 4, panelY+9);
    panelY += subH + 2;
  }

  if (ov.macd && macdData) {
    ctx.fillStyle='rgba(0,0,0,.3)';
    ctx.fillRect(0, panelY, W, subH);
    ctx.strokeStyle=C.grid; ctx.lineWidth=0.4;
    ctx.strokeRect(0, panelY, W, subH);

    const hv = macdData.hist.filter(v=>v!==null);
    const maxH = Math.max(...hv.map(Math.abs)) || 1;
    const mScale = v => panelY + subH/2 - (v/maxH)*(subH/2 - 3);
    // zero line
    ctx.strokeStyle='rgba(100,116,139,.3)'; ctx.lineWidth=0.5;
    ctx.beginPath(); ctx.moveTo(pad.l,panelY+subH/2); ctx.lineTo(W-pad.r+2,panelY+subH/2); ctx.stroke();
    // histogram bars
    macdData.hist.forEach((v,i)=>{
      if(v===null)return;
      const x=barX(i); const y=mScale(v); const base=panelY+subH/2;
      ctx.fillStyle=v>=0?C.macdPos:C.macdNeg;
      ctx.fillRect(x, Math.min(y,base), bw, Math.max(1,Math.abs(y-base)));
    });
    // signal line
    ctx.beginPath(); let ms=false;
    macdData.signal.forEach((v,i)=>{
      const x=barX(i)+bw/2;
      ms?ctx.lineTo(x,mScale(v)):ctx.moveTo(x,mScale(v)); ms=true;
    });
    ctx.strokeStyle=C.macdSig; ctx.lineWidth=1; ctx.stroke();
    ctx.fillStyle='rgba(52,211,153,.7)'; ctx.font='bold 6px SF Mono,monospace';
    ctx.fillText('MACD', 4, panelY+9);
  }

  // Store computed series in state for hover
  _chartState[cardIdx] = {
    ..._chartState[cardIdx],
    ema20arr, ema50arr, bbData, rsiArr, macdData,
    slice, minP, maxP, mainH, pad, bw, subH, subPanels, ov,
  };
}

function drawSyntheticChart(ctx, W, H, C, entry, tp, sl, side, md, ov) {
  const pad = { l:6, r:48, t:8, b:4 };
  const pts = 40;
  const amplitude = entry * 0.018;
  const trend = side === 'LONG' ? 0.0004 : -0.0004;

  const prices = [];
  let price = entry * (1 - (md && md.chg24h ? md.chg24h * 0.008 : 0.005));
  for (let j = 0; j < pts; j++) {
    price = price * (1 + trend) + (Math.random() - 0.49) * amplitude * 0.4;
    prices.push(price);
  }

  const allP = [...prices, ...(ov.levels?[entry,tp,sl]:[])].filter(Boolean);
  const minP = Math.min(...allP) * 0.9994;
  const maxP = Math.max(...allP) * 1.0006;
  const scaleY = v => pad.t + (H - pad.t - pad.b) * (1 - (v - minP) / (maxP - minP));
  const scaleX = j => pad.l + (j / (pts - 1)) * (W - pad.l - pad.r);

  ctx.strokeStyle = C.grid; ctx.lineWidth = 0.5;
  for (let gi=1;gi<=3;gi++) {
    const gy=pad.t+(H-pad.t-pad.b)*gi/4;
    ctx.beginPath(); ctx.moveTo(pad.l,gy); ctx.lineTo(W-pad.r+2,gy); ctx.stroke();
    ctx.fillStyle='rgba(74,96,128,.6)'; ctx.font='6px SF Mono,monospace';
    ctx.fillText(fmtPrice(maxP-(maxP-minP)*gi/4), W-pad.r+4, gy+2);
  }

  const grad = ctx.createLinearGradient(0,pad.t,0,H-pad.b);
  grad.addColorStop(0, C.fill1); grad.addColorStop(1, C.fill2);
  ctx.beginPath();
  prices.forEach((v,j)=>j===0?ctx.moveTo(scaleX(j),scaleY(v)):ctx.lineTo(scaleX(j),scaleY(v)));
  ctx.lineTo(scaleX(pts-1),H-pad.b); ctx.lineTo(scaleX(0),H-pad.b); ctx.closePath();
  ctx.fillStyle=grad; ctx.fill();
  ctx.beginPath();
  prices.forEach((v,j)=>j===0?ctx.moveTo(scaleX(j),scaleY(v)):ctx.lineTo(scaleX(j),scaleY(v)));
  ctx.strokeStyle=C.line; ctx.lineWidth=1.5; ctx.lineJoin='round'; ctx.stroke();

  if (ov.levels) {
    const drawHLine = (price, color, label) => {
      if (!price) return;
      const y = scaleY(price); if(y<pad.t-2||y>H-pad.b+2) return;
      ctx.strokeStyle=color; ctx.lineWidth=1; ctx.setLineDash([3,3]);
      ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(W-pad.r+2,y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle=color; ctx.font='bold 7.5px SF Mono,monospace';
      ctx.fillText(label, W-pad.r+4, y+3);
    };
    drawHLine(entry, C.entry, 'ENTRY');
    drawHLine(tp,    C.tp,    'TP');
    drawHLine(sl,    C.sl,    'SL');
  }
}

// ── CHART RESIZE ─────────────────────────────────────────────
function setupChartResize(i, position, md) {
  const handle = document.getElementById('crh' + i);
  const box    = document.getElementById('ccb' + i);
  if (!handle || !box) return;

  let startY = 0, startH = 0, dragging = false;

  handle.addEventListener('mousedown', e => {
    e.preventDefault();
    dragging = true;
    startY = e.clientY;
    startH = box.offsetHeight;
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
  });
  window.addEventListener('mousemove', e => {
    if (!dragging) return;
    const delta = e.clientY - startY;
    const newH  = Math.max(80, Math.min(500, startH + delta));
    box.style.height = newH + 'px';
    redrawChart(i);
  });
  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    redrawChart(i);
  });

  // Touch support
  handle.addEventListener('touchstart', e => {
    const t = e.touches[0];
    dragging = true; startY = t.clientY; startH = box.offsetHeight;
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (!dragging) return;
    const delta = e.touches[0].clientY - startY;
    box.style.height = Math.max(80, Math.min(500, startH + delta)) + 'px';
    redrawChart(i);
  }, { passive: true });
  window.addEventListener('touchend', () => { dragging = false; });
}

// ── CHART HOVER TOOLTIP ───────────────────────────────────────
const IND_EXPLANATIONS = {
  ema20: {
    label: 'EMA 20',
    color: '#60a5fa',
    explain: (val, price, side) => {
      const rel = price > val ? 'above' : 'below';
      const bull = rel === 'above';
      return {
        value: fmtPrice(val),
        note: `Price is ${rel} EMA20. ${bull ? '✅ Bullish — short-term trend support.' : '⚠ Bearish — short-term resistance.'} Momentum traders enter when price bounces off EMA20 from above.`,
        signal: bull ? 'bull' : 'bear',
      };
    },
  },
  ema50: {
    label: 'EMA 50',
    color: '#a78bfa',
    explain: (val, price) => {
      const rel = price > val ? 'above' : 'below';
      const bull = rel === 'above';
      return {
        value: fmtPrice(val),
        note: `Price is ${rel} EMA50. ${bull ? '✅ Medium-term trend is bullish.' : '⚠ Medium-term trend is bearish.'} EMA50 acts as the institutional trend anchor.`,
        signal: bull ? 'bull' : 'bear',
      };
    },
  },
  bb: {
    label: 'Bollinger Band',
    color: '#fbbf24',
    explain: (vals, price) => {
      if (!vals || vals.upper===null) return null;
      const pctB = ((price - vals.lower) / (vals.upper - vals.lower) * 100).toFixed(0);
      const note = pctB > 80 ? '⚠ Near upper band — potential overbought / mean-reversion short.' :
                   pctB < 20 ? '✅ Near lower band — potential oversold / mean-reversion long.' :
                   '● Mid-band range — trend continuation zone.';
      return { value: `${pctB}% %B`, note, signal: pctB>80?'bear':pctB<20?'bull':'neut' };
    },
  },
  rsi: {
    label: 'RSI 14',
    color: '#f87171',
    explain: (val) => {
      if (val===null) return null;
      const signal = val>70?'bear':val<30?'bull':'neut';
      const note = val>70?`⚠ Overbought (${val.toFixed(1)}). Momentum may be exhausted — watch for reversal.`:
                   val<30?`✅ Oversold (${val.toFixed(1)}). Potential bounce — high probability long zone.`:
                   val>55?`↑ Bullish momentum range (${val.toFixed(1)}). Trend confirmation zone.`:
                   val<45?`↓ Bearish momentum range (${val.toFixed(1)}). Sellers in control.`:
                   `● Neutral RSI (${val.toFixed(1)}). No strong directional bias.`;
      return { value: val.toFixed(1), note, signal };
    },
  },
  macd: {
    label: 'MACD Hist',
    color: '#34d399',
    explain: (hist, prev) => {
      if (hist===null) return null;
      const rising = prev!==null && hist > prev;
      const signal = hist>0&&rising?'bull':hist<0&&!rising?'bear':'neut';
      const note = hist>0 ? `✅ Positive histogram${rising?' and rising — accelerating bullish momentum.':' but falling — momentum weakening.'}` :
                            `⚠ Negative histogram${!rising?' and falling — accelerating bearish momentum.':' but rising — bears losing grip.'}`;
      return { value: (hist>=0?'+':'')+hist.toFixed(5), note, signal };
    },
  },
};

function setupChartHover(i, position, md) {
  const canvas  = document.getElementById('chart' + i);
  const tooltip = document.getElementById('chartTooltip');
  if (!canvas || !tooltip) return;

  canvas.addEventListener('mousemove', e => {
    const s = _chartState[i];
    if (!s || !s.slice) { tooltip.classList.remove('vis'); return; }

    const rect  = canvas.getBoundingClientRect();
    const mx    = e.clientX - rect.left;
    const my    = e.clientY - rect.top;
    const dpr   = window.devicePixelRatio || 1;
    const W     = rect.width;

    const { slice, minP, maxP, mainH, pad, bw, ema20arr, ema50arr, bbData, rsiArr, macdData, ov } = s;
    const n = slice.length;
    if (!n) return;

    // Which candle index are we hovering?
    const totalBarW = bw + 1;
    const idx = Math.max(0, Math.min(n-1, Math.floor((mx - pad.l) / totalBarW)));
    const k   = slice[idx];
    if (!k) { tooltip.classList.remove('vis'); return; }

    const price = +k[4];

    // Build tooltip HTML
    const side  = (position.side||'LONG').toUpperCase();
    const sideCol = side==='LONG'?'#10b981':'#ef4444';
    let html = `<div class="ct-pair">${position.pair}/USDT · ${position.tfLabel||'–'} · <span style="color:${sideCol}">${side}</span></div>`;
    html += `<div class="ct-row"><span class="ct-lbl">O</span><span class="ct-val">${fmtPrice(+k[1])}</span> <span class="ct-lbl">H</span><span class="ct-val">${fmtPrice(+k[2])}</span></div>`;
    html += `<div class="ct-row"><span class="ct-lbl">L</span><span class="ct-val">${fmtPrice(+k[3])}</span> <span class="ct-lbl">C</span><span class="ct-val" style="color:${+k[4]>=+k[1]?'#10b981':'#ef4444'}">${fmtPrice(price)}</span></div>`;
    if (ov.vol && +k[5]>0) html += `<div class="ct-row"><span class="ct-lbl">Vol</span><span class="ct-val">${fmtVol(+k[5])}</span></div>`;
    html += `<hr class="ct-sep">`;

    // Indicator readings at this bar
    const indRows = [];

    if (ov.ema20 && ema20arr[idx]!=null) {
      const info = IND_EXPLANATIONS.ema20.explain(ema20arr[idx], price);
      indRows.push({ ...IND_EXPLANATIONS.ema20, ...info });
    }
    if (ov.ema50 && ema50arr[idx]!=null) {
      const info = IND_EXPLANATIONS.ema50.explain(ema50arr[idx], price);
      indRows.push({ ...IND_EXPLANATIONS.ema50, ...info });
    }
    if (ov.bb && bbData && bbData.upper[idx]!=null) {
      const vals = { upper:bbData.upper[idx], lower:bbData.lower[idx] };
      const info = IND_EXPLANATIONS.bb.explain(vals, price);
      if (info) indRows.push({ ...IND_EXPLANATIONS.bb, ...info });
    }
    if (ov.rsi && rsiArr[idx]!=null) {
      const info = IND_EXPLANATIONS.rsi.explain(rsiArr[idx]);
      if (info) indRows.push({ ...IND_EXPLANATIONS.rsi, ...info });
    }
    if (ov.macd && macdData) {
      const hist = macdData.hist[idx];
      const prev = idx>0 ? macdData.hist[idx-1] : null;
      const info = IND_EXPLANATIONS.macd.explain(hist, prev);
      if (info) indRows.push({ ...IND_EXPLANATIONS.macd, ...info });
    }

    if (indRows.length) {
      indRows.forEach(row => {
        const sigColor = row.signal==='bull'?'#10b981':row.signal==='bear'?'#ef4444':'#f59e0b';
        html += `<div class="ct-ind"><div class="ct-dot" style="background:${row.color}"></div>
          <span style="color:${row.color}">${row.label}</span>
          <span class="ct-val" style="color:${sigColor};margin-left:auto">${row.value||''}</span></div>`;
        if (row.note) html += `<div class="ct-note">${row.note}</div>`;
      });
    } else {
      html += `<div style="font-size:.58rem;color:var(--muted)">Enable overlays above to see indicator details here.</div>`;
    }

    // Entry/TP/SL context
    if (ov.levels) {
      html += `<hr class="ct-sep">`;
      const entryV = +position.entry;
      const dist   = ((price - entryV)/entryV*100);
      html += `<div class="ct-row"><span class="ct-lbl">Dist to Entry</span><span class="ct-val" style="color:${Math.abs(dist)<1?'#10b981':Math.abs(dist)<3?'#f59e0b':'#4a6080'}">${dist>=0?'+':''}${dist.toFixed(2)}%</span></div>`;
    }

    tooltip.innerHTML = html;
    tooltip.classList.add('vis');

    // Position tooltip near cursor
    const tx = e.clientX + 14;
    const ty = e.clientY - 10;
    const tw = 220;
    const th = tooltip.offsetHeight || 180;
    tooltip.style.left = (tx + tw > window.innerWidth ? e.clientX - tw - 14 : tx) + 'px';
    tooltip.style.top  = (ty + th > window.innerHeight ? e.clientY - th : ty) + 'px';
  });

  canvas.addEventListener('mouseleave', () => {
    tooltip.classList.remove('vis');
  });
}

function toggleLM(i) {
  document.getElementById(`lmb${i}`).classList.toggle('vis');
  document.getElementById(`lmt${i}`).classList.toggle('open');
}

