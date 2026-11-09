// node test/backtest-dip.js <klines.json> — "Dip alıcı" ajanı (T6) geriye dönük test, 4S mum, long, ücret dahil (UCRET %0,1).
// Önbellek: { url: body } (MEXC kline, Hour4). Evren = önbellekteki coinler. Girişler mum kapanışında, çıkış stop/hedef/süre; aynı mumda stop+hedef = stop.
'use strict';
var fs = require('fs'), UCRET = 0.001;
var cache = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), H = {};
Object.keys(cache).forEach(function (u) {
  var m = /kline\/([A-Z0-9]+)_USDT\?interval=Hour4/.exec(u); if (!m) return;
  var d = JSON.parse(cache[u]).data; if (!d || !d.time) return;
  var a = H[m[1]] = H[m[1]] || [];
  d.time.forEach(function (t, i) { a.push({ time: t, open: +d.open[i], high: +d.high[i], low: +d.low[i], close: +d.close[i], vol: +d.vol[i] }); });
});
Object.keys(H).forEach(function (c) { var s = {}, o = []; H[c].sort(function (a, b) { return a.time - b.time; }).forEach(function (m) { if (!s[m.time]) { s[m.time] = 1; o.push(m); } }); H[c] = o; });
function rsi(a, k, n) { var g = 0, l = 0; for (var i = k - n + 1; i <= k; i++) { var d = a[i].close - a[i - 1].close; if (d > 0) g += d; else l -= d; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); }
function atr(a, k, n) { var s = 0; for (var i = k - n + 1; i <= k; i++) s += Math.max(a[i].high - a[i].low, Math.abs(a[i].high - a[i - 1].close), Math.abs(a[i].low - a[i - 1].close)); return s / n; }
function ema(v, n) { var k = 2 / (n + 1), e = v[0]; for (var i = 1; i < v.length; i++) e = v[i] * k + e * (1 - k); return e; }
var BTC = H.BTC;
function btcAsagi(t) { // BTC günlük EMA50 altında mı (4S'ten türetilmiş: 6 mum = 1 gün, son 300 mum kapanışının her 6'ncısı)
  var i = BTC.findIndex(function (m) { return m.time === t; }); if (i < 300) return null;
  var g = []; for (var j = i - 300 + 5; j <= i; j += 6) g.push(BTC[j].close); return BTC[i].close < ema(g, 50);
}
function calistir(ayar) {
  var T = [], son = {};
  Object.keys(H).forEach(function (c) {
    var a = H[c];
    for (var k = 60; k < a.length - 1; k++) {
      if (son[c] && k <= son[c]) continue;
      var m = a[k], on = a[k - 1];
      if (rsi(a, k - 1, 14) > ayar.rsi) continue; // önceki mum aşırı satım
      var dus = a[k - 6].close ? on.close / a[k - 7].close - 1 : 0; // ~24 saat getiri
      if (dus > -ayar.dus) continue;
      if (!(m.close > m.open && m.close > on.high)) continue; // dönüş onayı: yeşil, önceki mum zirvesi üstü kapanış
      if (ayar.btc === 'asagi' && !btcAsagi(m.time)) continue;
      var at = atr(a, k, 14), dip = Math.min(m.low, on.low, a[k - 2].low), giris = m.close, stop = dip - 0.5 * at;
      var risk = giris - stop; if (!(risk > 0) || risk / giris > 0.1) continue;
      var hedef = giris + ayar.rr * risk, r = null, neden = '', u = UCRET * giris;
      for (var j = k + 1; j <= k + ayar.tut && j < a.length; j++) {
        if (a[j].low <= stop) { r = -1; neden = 'stop'; break; }
        if (a[j].high >= hedef) { r = ayar.rr; neden = 'hedef'; break; }
        if (j === k + ayar.tut || j === a.length - 1) { r = Math.max(-1.2, ((a[j].close - giris) - u) / (risk + u)); neden = 'süre'; }
      }
      if (r === null) continue;
      if (neden !== 'süre') r = (r === -1) ? -(risk + u) / (risk + u) - u / (risk + u) * 0 : (ayar.rr * risk - u) / (risk + u);
      T.push({ coin: c, t: m.time, r: r, neden: neden }); son[c] = k + ayar.tut;
    }
  });
  return T;
}
function ozet(T, ad) {
  var bit = Math.max.apply(null, Object.keys(H).map(function (c) { return H[c][H[c].length - 1].time; })), kes = bit - 30 * 86400;
  function s(x) { var n = x.length, t = x.reduce(function (a, b) { return a + b.r; }, 0), w = x.filter(function (b) { return b.r > 0; }).length; return { n: n, kazan: n ? Math.round(w / n * 100) : 0, topR: Math.round(t * 10) / 10, ort: n ? Math.round(t / n * 100) / 100 : 0 }; }
  var tr = T.filter(function (x) { return x.t < kes; }), te = T.filter(function (x) { return x.t >= kes; });
  console.log(ad.padEnd(34), JSON.stringify(s(T)), 'İLK60g', JSON.stringify(s(tr)), 'SON30g', JSON.stringify(s(te)));
}
var base = { rsi: 30, dus: 0.08, rr: 2, tut: 12, btc: 'hepsi' };
console.log('coin sayısı', Object.keys(H).length, 'BTC mum', BTC.length);
[['taban RSI<30, 24s düşüş>%8, 2R', {}], ['RSI<25', { rsi: 25 }], ['RSI<35', { rsi: 35 }], ['düşüş>%5', { dus: 0.05 }], ['düşüş>%12', { dus: 0.12 }], ['hedef 1,5R', { rr: 1.5 }], ['hedef 3R', { rr: 3 }], ['tutma 6 mum', { tut: 6 }], ['tutma 24 mum', { tut: 24 }], ['yalnız BTC 1G aşağı', { btc: 'asagi' }]].forEach(function (v) {
  var a = {}; Object.keys(base).forEach(function (k) { a[k] = base[k]; }); Object.keys(v[1]).forEach(function (k) { a[k] = v[1][k]; });
  ozet(calistir(a), v[0]);
});
