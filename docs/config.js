// ── CONFIG ────────────────────────────────────────────────────
// Data source: OKX perpetual futures (SWAP) only — no fallback.
// instId format for perps is BASE-USDT-SWAP (vs BASE-USDT for spot).
// No key needed; OKX's public market-data endpoints work for SWAP too.
const OKX_BASE = 'https://www.okx.com/api/v5';

const PAIR_SETS = {
  major:  ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','DOT'],
  defi:   ['AAVE','UNI','LINK','SUSHI','CRV','COMP','MKR','SNX'],
  layer2: ['ARB','OP','MATIC','IMX','STRK','LRC','METIS'],
  ai:     ['FET','TAO','RENDER','OCEAN','AGIX','WLD'],
  meme:   ['DOGE','SHIB','PEPE','WIF','BONK','FLOKI'],
  top10:  ['BTC','ETH','BNB','SOL','XRP','ADA','DOGE','AVAX','LINK','MATIC'],
};

const STRIP_SYMS = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','MATIC'];

let liveData    = {};   // symbol -> {price, chg24h, vol24h}
let workingSrc  = null; // which source actually answered

// ── FETCH HELPERS (no proxy needed) ───────────────────────────
// Note: this artifact preview sandbox relays fetch() across an
// internal message-passing boundary, and AbortSignal objects can't
// be structured-cloned across that boundary no matter how they're
// constructed (AbortSignal.timeout() or a manual AbortController
// both fail the same way). So we don't pass a `signal` to fetch at
// all — instead we race the fetch against a plain timer promise.
function timeoutAfter(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('Request timed out')), ms));
}

async function fetchJson(url, ms = 9000) {
  const r = await Promise.race([fetch(url), timeoutAfter(ms)]);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// OKX instrument id for a perpetual swap, e.g. BTC -> BTC-USDT-SWAP
function okxInst(sym) { return sym + '-USDT-SWAP'; }

// OKX: ticker stats for many perp instruments at once (one call per symbol;
// OKX's /market/tickers supports instType filtering across all SWAP instruments)
async function okxMarkets(syms) {
  const url = `${OKX_BASE}/market/tickers?instType=SWAP`;
  const json = await fetchJson(url);
  if (json.code !== '0' || !Array.isArray(json.data)) throw new Error('OKX: unexpected tickers response');
  const bySym = {};
  json.data.forEach(t => {
    const sym = syms.find(s => okxInst(s) === t.instId);
    if (sym) {
      const last = +t.last, open24h = +t.open24h;
      bySym[sym] = {
        lastPrice: last,
        priceChangePercent: open24h ? ((last - open24h) / open24h) * 100 : 0,
        quoteVolume: +t.volCcy24h,
      };
    }
  });
  return bySym;
}

// OKX bar code for our timeframe buckets
const OKX_BAR = { m3:'3m', m5:'5m', m15:'15m', m30:'30m', short:'1H', medium:'4H', swing:'1D' };

// How many candles to fetch per timeframe — short TFs need more bars for indicators
const TF_LIMIT = { m3:150, m5:150, m15:120, m30:100, short:80, medium:80, swing:80 };

// Human-readable label shown on the card
const TF_LABEL = { m3:'3m', m5:'5m', m15:'15m', m30:'30m', short:'1H', medium:'4H', swing:'1D' };

// Scalp-range warning shown on short-TF cards
const TF_SCALP = new Set(['m3','m5','m15','m30']);

// OKX perp candles: [ts, open, high, low, close, vol, ...] newest-first
async function okxCandles(sym, tf, limit) {
  const bar = OKX_BAR[tf] || '4H';
  const n   = limit || TF_LIMIT[tf] || 80;
  const url = `${OKX_BASE}/market/candles?instId=${okxInst(sym)}&bar=${bar}&limit=${n}`;
  const json = await fetchJson(url);
  if (json.code !== '0' || !Array.isArray(json.data)) throw new Error('OKX: no candle data for ' + sym);
  // OKX returns newest-first; reverse to oldest-first
  return json.data.slice().reverse().map(k => [
    +k[0],            // 0 open time
    +k[1],            // 1 open
    +k[2],            // 2 high
    +k[3],            // 3 low
    +k[4],            // 4 close
    +k[5],            // 5 volume (contracts)
  ]);
}

// OKX perpetual futures only — no fallback source.
async function getCandles(sym, tf) {
  const c = await okxCandles(sym, tf);
  if (c.length >= 30) { workingSrc = 'OKX'; return { candles: c, src: 'OKX' }; }
  return { candles: null, src: null };
}

