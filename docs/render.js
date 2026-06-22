// ── RENDER (HTF/LTF only) ─────────────────────────────────────
function renderCard(p, i, md, htfMode) {
  const side = (p.side||'LONG').toUpperCase();
  const sc   = side==='LONG'?'long':'short';
  const conf = Math.min(85, Math.max(45, parseInt(p.confidence)||65));
  const rr   = parseFloat(p.rr);
  const rrc  = rr>=2?'#10b981':rr>=1.5?'#f59e0b':'#ef4444';

  // Live price: use p.livePrice (captured at scan time), updated by auto-refresh
  const liveNow  = (md && md.price) ? md.price : p.livePrice;
  const chg24h   = (md && md.chg24h != null) ? md.chg24h : 0;
  const chgc     = chg24h >= 0 ? 'up' : 'dn';
  const entryVal = parseFloat(p.entry);
  const distToEntry = Math.abs((liveNow - entryVal) / entryVal * 100);
  const dc = distToEntry < 1 ? 'near' : distToEntry < 3 ? 'mid' : 'far';
  const aboveBelow = liveNow > entryVal ? '↑ above entry' : liveNow < entryVal ? '↓ below entry' : 'at entry';

  const lprHtml = `<div class="lpr" data-sym="${p.pair}">
    <div class="lpr-left">
      <div class="lpr-lbl">LIVE PRICE (OKX)</div>
      <div class="lpr-val">${fmtPrice(liveNow)} <span class="${chgc}" style="font-size:.6rem">${chg24h>=0?'+':''}${chg24h.toFixed(2)}% 24h</span></div>
    </div>
    <div class="lpr-dist ${dc}">${distToEntry.toFixed(1)}% · ${aboveBelow}</div>
  </div>`;

  const indsHtml = (p.indicators||[]).map(ind=>`<div class="ind ${ind.signal||'neut'}">${ind.label}</div>`).join('');
  const tagsHtml = (p.tags||[]).map(t=>`<span class="tag">${t}</span>`).join('');
  const lm = p.learnMore||{};

  // HTF bias strip (only in HTF/LTF mode)
  let htfStripHtml = '';
  if (htfMode && p.htf) {
    const h = p.htf;
    const alCls   = h.alignment;
    const alLabel = h.alignment === 'align' ? '✓ ALIGNED' : h.alignment === 'conflict' ? '⚡ CONFLICT' : '~ NEUTRAL';
    const biasCol = h.bias === 'LONG' ? 'var(--green)' : h.bias === 'SHORT' ? 'var(--red)' : 'var(--muted)';
    const strPct  = Math.round(h.strength * 100);
    htfStripHtml = `<div class="htf-strip ${alCls}">
      <div class="htf-left">
        <div class="htf-lbl">HTF BIAS (${h.tfLabel})</div>
        <div class="htf-val" style="color:${biasCol}">${h.bias} · ${strPct}% strength · ${h.summary}</div>
      </div>
      <div class="htf-align-badge ${alCls}">${alLabel}</div>
    </div>`;
  }

  const div = document.createElement('div');
  div.className = `pcard ${sc}`;
  const scalpWarn = p.isScalp
    ? `<div style="background:rgba(245,158,11,.08);border-bottom:1px solid rgba(245,158,11,.18);padding:5px 15px;font-size:.56rem;color:var(--yellow);">⚡ SCALP TF · signals move fast — confirm with higher timeframe before acting</div>`
    : '';
  div.innerHTML = `
    <div class="ctop">
      <div class="pg">
        <div class="pair">${p.pair||'???'}/USDT</div>
        <div class="tfrow"><div class="tf">${p.tfLabel||p.timeframe||'–'} · PERP</div><div class="ltag">LIVE DATA</div></div>
      </div>
      <div class="badge ${sc}">${side}</div>
    </div>
    ${scalpWarn}
    ${htfStripHtml}
    ${lprHtml}
    <div class="chart-wrap" id="cw${i}">
      <div class="chart-label">
        <span>▸ PRICE CHART (recent candles · ${p.tfLabel||p.timeframe||'–'})</span>
        <span id="chartInfo${i}" style="color:var(--accent);font-weight:700"></span>
      </div>
      <!-- indicator toggle checkboxes -->
      <div class="ind-toggles">
        <label class="ind-toggle levels"><input type="checkbox" id="ov_levels_${i}" checked onchange="redrawChart(${i})"> Entry/TP/SL</label>
        <label class="ind-toggle ema20"><input type="checkbox" id="ov_ema20_${i}"  checked onchange="redrawChart(${i})"> EMA 20</label>
        <label class="ind-toggle ema50"><input type="checkbox" id="ov_ema50_${i}"  checked onchange="redrawChart(${i})"> EMA 50</label>
        <label class="ind-toggle bb"><input type="checkbox"    id="ov_bb_${i}"           onchange="redrawChart(${i})"> Bollinger</label>
        <label class="ind-toggle rsi"><input type="checkbox"   id="ov_rsi_${i}"          onchange="redrawChart(${i})"> RSI 14</label>
        <label class="ind-toggle macd"><input type="checkbox"  id="ov_macd_${i}"         onchange="redrawChart(${i})"> MACD</label>
        <label class="ind-toggle vol"><input type="checkbox"   id="ov_vol_${i}"   checked onchange="redrawChart(${i})"> Volume</label>
      </div>
      <div class="chart-canvas-box" id="ccb${i}">
        <canvas class="chart-canvas" id="chart${i}"></canvas>
      </div>
      <div class="chart-resize-handle" id="crh${i}" title="Drag to resize chart"></div>
    </div>
    <div class="prow">
      <div class="pc"><div class="lb">Calc. Entry</div><div class="vl en">${p.entry||'–'}</div><div style="font-size:.52rem;color:var(--muted);margin-top:2px">${p.entryNote||''}</div></div>
      <div class="pc"><div class="lb">Take Profit</div><div class="vl tp">▲ ${p.tp||'–'}</div></div>
      <div class="pc"><div class="lb">Stop Loss</div><div class="vl sl">▼ ${p.sl||'–'}</div></div>
    </div>
    <div class="mrow">
      <div class="met"><div class="lb">R:R</div><div class="vl" style="color:${rrc}">${p.rr}:1</div></div>
      <div class="cbw"><div class="cbl">Signal Confidence</div><div class="cb"><div class="cf" style="width:${conf}%"></div></div></div>
      <div class="cpct">${conf}%</div>
    </div>
    <div class="inds">${indsHtml}</div>
    <div class="tags">${tagsHtml}</div>
    <div class="summ">${p.summary||''}</div>
    <div class="lmt" id="lmt${i}" onclick="toggleLM(${i})">
      <span>📚 LEARN MORE — Strategy Reasoning</span><span class="arr">▼</span>
    </div>
    <div class="lmb" id="lmb${i}">
      <div class="ls"><h4>Strategy</h4><p><strong style="color:var(--text)">${lm.strategyName||''}</strong></p><p>${lm.strategyLogic||''}</p><a href="${lm.qcLink||'https://www.quantconnect.com/tutorials/strategy-library/strategy-library'}" target="_blank" rel="noopener">↗ View on QuantConnect</a></div>
      <div class="ls"><h4>Entry Rationale</h4><p style="color:var(--text)">${lm.entryRationale||''}</p></div>
      <div class="ls"><h4>Crypto Adaptation</h4><p>${lm.cryptoApplication||''}</p></div>
      <div class="ls"><h4>Key Signals from Live Data</h4><p>${lm.keySignals||''}</p></div>
      <div class="ls"><h4>⚠ Risk Note</h4><p style="color:var(--yellow)">${lm.riskNote||''}</p></div>
    </div>`;
  document.getElementById('posGrid').appendChild(div);

  requestAnimationFrame(() => {
    drawMiniChart(i, p, md);
    setupChartResize(i, p, md);
    setupChartHover(i, p, md);
  });
}

// ── UTILS ─────────────────────────────────────────────────────
function fmtPrice(n) {
  if (!n||isNaN(n)) return '–';
  if (n>=10000)  return n.toLocaleString('en',{maximumFractionDigits:2});
  if (n>=100)    return n.toFixed(2);
  if (n>=1)      return n.toFixed(3);
  if (n>=0.01)   return n.toFixed(5);
  return n.toFixed(8);
}
function fmtVol(v) {
  if (v>=1e9) return (v/1e9).toFixed(2)+'B';
  if (v>=1e6) return (v/1e6).toFixed(2)+'M';
  if (v>=1e3) return (v/1e3).toFixed(1)+'K';
  return v?.toFixed(0)||'–';
}
function fmtNum(n) {
  if (!n||isNaN(n)) return '0';
  if (n>=1000) return n.toFixed(2);
  if (n>=1)    return n.toFixed(4);
  if (n>=0.01) return n.toFixed(6);
  return n.toFixed(8);
}

function toggleGuide() {
  const body = document.getElementById('guideBody');
  const arr  = document.getElementById('guideArr');
  body.classList.toggle('vis');
  arr.classList.toggle('open');
}

