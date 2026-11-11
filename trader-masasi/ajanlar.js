// Trader Masası: 4 trader ajanının saf sinyal kuralları (T2 Kırılım, T3 Trend, T4 Funding, T5 Güç).
// T1 dKc mevcut tarayıcıdan (tarayici-veri dalı) okunur, burada yeniden yazılmaz.
// Hepsi kapanmış mumlarla çalışır, emir vermez. Kural metinleri: /mnt/project-files/kripto/trader-paneli/ajanlar/
// Testi: node test/masa.test.js   Geriye dönük test: node test/masa-backtest.js (GitHub Actions, MEXC açık veri)
'use strict';
var UCRET = 0.001; // giriş+çıkış ücret ve kayma (hesap.js ile aynı; MEXC tarifesi doğrulanmalı)

function ema(kap, n) {
  if (kap.length < n) return null;
  var k = 2 / (n + 1), e = 0, i;
  for (i = 0; i < n; i++) e += kap[i];
  e /= n;
  for (i = n; i < kap.length; i++) e = kap[i] * k + e * (1 - k);
  return e;
}
function atr(m, k, n) {
  if (k < n) return null;
  var s = 0;
  for (var i = k - n + 1; i <= k; i++) s += Math.max(m[i].high - m[i].low, Math.abs(m[i].high - m[i - 1].close), Math.abs(m[i].low - m[i - 1].close));
  return s / n;
}
function rsi(m, k, n) {
  if (k < n) return null;
  var g = 0, l = 0;
  for (var i = k - n + 1; i <= k; i++) { var d = m[i].close - m[i - 1].close; if (d > 0) g += d; else l -= d; }
  if (l === 0) return 100;
  return 100 - 100 / (1 + (g / n) / (l / n));
}
function kapanis(m, k, n) { var o = []; for (var i = Math.max(0, k - n + 1); i <= k; i++) o.push(m[i].close); return o; }
function y(x) { return Number(Number(x).toPrecision(6)); }
// Plan: giriş aralığı ortası referans; hedefler ücret sonrası net R (kirilim.js ile aynı formül)
function plan(ad, giris, stop, rr1, rr2, gerekce, ek) {
  var mid = (giris[0] + giris[1]) / 2, risk = mid - stop, u = UCRET * mid;
  if (!(risk > 0) || risk / mid > 0.12) return null; // stop %12'den uzaksa plan yok
  var p = { trader: ad, yon: 'long', giris: [y(Math.min(giris[0], giris[1])), y(Math.max(giris[0], giris[1]))], stop: y(stop), tp1: y(mid + rr1 * (risk + u) + u), tp2: y(mid + rr2 * (risk + u) + u), gerekce: gerekce, rr: rr1 };
  if (ek) Object.keys(ek).forEach(function (x) { p[x] = ek[x]; });
  return p;
}

// T2 Kırılım: 4S kapanış önceki 20 mum zirvesinin üstünde, hacim ≥ 3× ortalama (6 Kas geriye dönük test: 2,5× TRAIN +1,3R / 3× TRAIN +11,8R, düşüş -28→-16R). Stop zirve - 2 ATR14. Hedef 2R/3R. Tutma 12 mum.
function kirilim(h4, k, ayar) {
  ayar = ayar || {};
  var volK = ayar.volK || 3, atrK = ayar.atrK || 2;
  if (k < 22) return null;
  var yuk = -Infinity, hv = 0;
  for (var i = k - 20; i < k; i++) { yuk = Math.max(yuk, h4[i].high); hv += h4[i].vol; }
  hv /= 20;
  var m = h4[k];
  if (!(hv > 0) || m.vol < volK * hv || !(m.close > yuk)) return null;
  var a = atr(h4, k, 14); if (!a) return null;
  return plan('kirilim', [yuk, m.close], yuk - atrK * a, 2, 3, 'Önceki 20 mum zirvesi (' + y(yuk) + ') kapanışla kırıldı, hacim ' + (m.vol / hv).toFixed(1) + 'x', { tutma: 12, tf: '4S' });
}

// T3 Trend: 1G kapanış son 55 günün en yüksek kapanışının üstünde, EMA50 > EMA200. Stop giriş - 3 ATR20, takip eden stop. Zaman stopu 20 gün (+1R görülmezse).
function trend(d1, k, ayar) {
  ayar = ayar || {};
  var don = ayar.don || 55, tf = ayar.tf || '1G';
  if (k < 200) return null;
  var kap = kapanis(d1, k, 200), e50 = ema(kap, 50), e200 = ema(kap, 200), m = d1[k];
  if (!(e50 > e200)) return null;
  var yuk = -Infinity; for (var i = k - don; i < k; i++) yuk = Math.max(yuk, d1[i].close);
  if (!(m.close > yuk)) return null;
  var a = atr(d1, k, 20); if (!a) return null;
  return plan('trend', [m.close, m.close * 1.005], m.close - 3 * a, 3, 5, don + ' ' + (tf === '1G' ? 'gün' : 'mum') + ' zirvesi (' + y(yuk) + ') ' + (tf === '1G' ? 'günlük' : tf) + ' kapanışla aşıldı, EMA50 > EMA200', { tutma: 20, tf: tf, takipAtr: 3, atr: a });
}

// T4 Funding: son 3 funding ortalaması ≤ -%0,03, fiyat 4S EMA20 altında, 1S'de hacimli dönüş mumu (alt fitil ≥ 1,5 gövde). Stop dip - 1 ATR14. Hedef 2R. Tutma 16 saat.
function funding(h1, k, fundOrt, h4Ema20, ayar) {
  ayar = ayar || {};
  var esik = ayar.esik != null ? ayar.esik : -0.0003;
  if (k < 30 || fundOrt == null || !(fundOrt <= esik) || !(h4Ema20 > 0)) return null;
  var m = h1[k];
  if (!(m.close < h4Ema20) || !(m.close > m.open)) return null;
  var govde = m.close - m.open, fitil = Math.min(m.open, m.close) - m.low;
  if (!(govde > 0) || fitil < 1.5 * govde) return null;
  var hv = 0; for (var i = k - 20; i < k; i++) hv += h1[i].vol; hv /= 20;
  if (!(hv > 0) || m.vol < 1.2 * hv) return null;
  var a = atr(h1, k, 14); if (!a) return null;
  return plan('funding', [m.open, m.close], m.low - a, 2, 3, 'Funding ' + (fundOrt * 100).toFixed(3) + '%, fiyat 4S EMA20 altında, 1S dönüş mumu (fitil ' + (fitil / govde).toFixed(1) + '× gövde)', { tutma: 16, tf: '1S' });
}

// T5 Güç: lider coinde (BTC'ye göre 14 gün getiri ilk 5, BTC 1G EMA50 üstünde) 4S EMA20'ye geri çekilme + RSI 40-55, sonra EMA20 üstünde yeşil kapanış.
// Son 7 günde %40'tan fazla yükselen coin atlanır. Stop geri çekilme dibi - 1 ATR14. Hedef 2R. Tutma 12 mum.
function gucLiderler(gunluk, btc, k, adet) {
  // gunluk: { coin: d1[] } hepsi aynı takvimle hizalı; k: BTC indeksi; dönüş: [coin,...]
  adet = adet || 5;
  if (k < 50) return [];
  var bk = kapanis(btc, k, 50);
  if (!(btc[k].close > ema(bk, 50))) return [];
  var bt = btc[k].close / btc[k - 14].close, l = [];
  Object.keys(gunluk).forEach(function (c) {
    var d = gunluk[c]; if (!d || d.length <= k || !d[k] || !d[k - 14] || d[k].time !== btc[k].time) return;
    var g = d[k].close / d[k - 14].close, g7 = d[k].close / d[k - 7].close;
    if (g7 > 1.4) return;
    l.push({ coin: c, guc: g / bt });
  });
  return l.sort(function (a, b) { return b.guc - a.guc; }).slice(0, adet).filter(function (x) { return x.guc > 1; }).map(function (x) { return x.coin; });
}
function guc(h4, k, ayar) {
  ayar = ayar || {};
  var rsiAlt = ayar.rsiAlt || 40, rsiUst = ayar.rsiUst || 55, tol = ayar.tol || 0.01;
  if (k < 30) return null;
  var m = h4[k], onc = h4[k - 1], kap = kapanis(h4, k - 1, 60), e20o = ema(kap, 20);
  if (!e20o) return null;
  var r = rsi(h4, k - 1, 14);
  var cek = Math.abs(onc.close / e20o - 1) <= tol && r >= rsiAlt && r <= rsiUst;
  if (!cek) return null;
  var e20 = ema(kapanis(h4, k, 60), 20);
  if (!(m.close > e20 && m.close > m.open)) return null;
  var dip = Math.min(h4[k - 2].low, onc.low, m.low), a = atr(h4, k, 14); if (!a) return null;
  return plan('guc', [m.open, m.close], dip - a, 2, 3, 'Lider coin, 4S EMA20 geri çekilmesi (RSI ' + r.toFixed(0) + ') sonrası yeşil kapanış', { tutma: 12, tf: '4S' });
}

// T6 Dip: aşırı satımdan dönüş. Önceki 4S mumda RSI14 <= 30 ve 24 saatte >= %8 düşüş, ardından yeşil ve önceki mum zirvesini aşan kapanış.
// Stop son 3 mumun dibi - 0,5 ATR14 (en fazla %10 uzak). Hedef 2R, tutma 12 mum. 9 Kas 2026 geriye dönük test (90 gün, 39 coin): 27 işlem, +9,6R; GÖZLEM (kağıt), kanıt yetersiz.
function dip(h4, k, ayar) {
  ayar = ayar || {};
  var rsiEsik = ayar.rsi || 30, dusEsik = ayar.dus || 0.08;
  if (k < 30) return null;
  var m = h4[k], onc = h4[k - 1];
  if (rsi(h4, k - 1, 14) > rsiEsik) return null;
  if (!(onc.close / h4[k - 7].close - 1 <= -dusEsik)) return null;
  if (!(m.close > m.open && m.close > onc.high)) return null;
  var a = atr(h4, k, 14); if (!a) return null;
  var dibi = Math.min(m.low, onc.low, h4[k - 2].low), stop = dibi - 0.5 * a;
  if ((m.close - stop) / m.close > 0.1) return null;
  return plan('dip', [m.close, m.close], stop, 2, 3, 'Aşırı satım dönüşü: RSI ' + rsi(h4, k - 1, 14).toFixed(0) + ', 24 saatte ' + ((onc.close / h4[k - 7].close - 1) * 100).toFixed(0) + '%, yeşil dönüş mumu', { tutma: 12, tf: '4S' });
}

// ── Gün içi ajanlar (12 Kas 2026, 1S mum, yalnız long, GÖZLEM/kağıt). Gün = UTC günü.
function gunBasi(h1, k) { var g = Math.floor(h1[k].time / 86400), i = k; while (i > 0 && Math.floor(h1[i - 1].time / 86400) === g) i--; return i; }
function hacimOrt(m, k, n) { var s = 0; for (var i = k - n; i < k; i++) s += m[i].vol; return s / n; }
// T7 Açılış: günün ilk 4 saatinin (00-04 UTC) zirvesi 1S kapanışla ilk kez kırılır, hacim ≥ 2×, fiyat 1S EMA50 üstünde; saat 04-16 UTC arası.
// Stop aralık zirvesi - 1 ATR14. Hedef 2R, tutma 10 saat.
function acilis(h1, k, ayar) {
  ayar = ayar || {};
  var volK = ayar.volK || 2;
  if (k < 60) return null;
  var b = gunBasi(h1, k), n = k - b;
  if (n < 4 || n > 15 || h1[b].time % 86400 !== 0) return null;
  var yuk = -Infinity, i;
  for (i = b; i < b + 4; i++) yuk = Math.max(yuk, h1[i].high);
  for (i = b + 4; i < k; i++) if (h1[i].close > yuk) return null; // ilk kırılım değil
  var m = h1[k], hv = hacimOrt(h1, k, 20);
  if (!(m.close > yuk) || !(hv > 0) || m.vol < volK * hv) return null;
  if (!(m.close > ema(kapanis(h1, k, 60), 50))) return null;
  var a = atr(h1, k, 14); if (!a) return null;
  return plan('acilis', [m.close, m.close], yuk - a, 2, 3, 'Günün ilk 4 saat zirvesi (' + y(yuk) + ') 1S kapanışla kırıldı, hacim ' + (m.vol / hv).toFixed(1) + 'x', { tutma: 10, tf: '1S' });
}
// T8 VWAP: gün içi VWAP'a geri çekilme. 1S EMA20 > EMA50, önceki mum VWAP'a dokunur (dip ≤ VWAP), bu mum yeşil, hacim ≥ 1,5×, VWAP ve önceki zirve üstünde kapanır.
// Stop son 2 mumun dibi - 0,5 ATR14. Hedef 2R, tutma 8 saat.
function vwap(h1, k, ayar) {
  if (k < 60) return null;
  var b = gunBasi(h1, k);
  if (k - b < 4) return null;
  var pv = 0, v = 0, i;
  for (i = b; i < k; i++) { pv += (h1[i].high + h1[i].low + h1[i].close) / 3 * h1[i].vol; v += h1[i].vol; }
  if (!(v > 0)) return null;
  var w = pv / v, m = h1[k], onc = h1[k - 1], kap = kapanis(h1, k, 60);
  if (!(ema(kap, 20) > ema(kap, 50))) return null;
  if (!(onc.low <= w && onc.close >= w * 0.99)) return null;
  if (!(m.close > m.open && m.close > w && m.close > onc.high)) return null;
  var hv = hacimOrt(h1, k, 20); if (!(hv > 0) || m.vol < 1.5 * hv) return null;
  var a = atr(h1, k, 14); if (!a) return null;
  var stop = Math.min(m.low, onc.low) - 0.5 * a;
  if ((m.close - stop) / m.close > 0.06) return null;
  return plan('vwap', [m.close, m.close], stop, 2, 3, 'Yükselen trendde gün içi VWAP (' + y(w) + ') geri çekilmesi sonrası yeşil kapanış', { tutma: 8, tf: '1S' });
}
// T9 Sıkışma: 1S Bollinger (20, 2) bant genişliği son 100 mumun en dar %20'sinde, sonra üst bandın üstünde kapanış, hacim ≥ 2×.
// Stop bant ortası (SMA20) - 0,25 ATR14 (en az 0,5 ATR uzak). Hedef 2R, tutma 10 saat.
function bant(m, k) { var s = 0, q = 0, i; for (i = k - 19; i <= k; i++) s += m[i].close; s /= 20; for (i = k - 19; i <= k; i++) q += (m[i].close - s) * (m[i].close - s); var sd = Math.sqrt(q / 20); return { ort: s, ust: s + 2 * sd, gen: s > 0 ? 4 * sd / s : 0 }; }
function sikisma(h1, k, ayar) {
  ayar = ayar || {};
  var volK = ayar.volK || 2, yuzde = ayar.yuzde || 0.2;
  if (k < 121) return null;
  var o = bant(h1, k - 1), dar = 0;
  for (var i = k - 100; i < k - 1; i++) if (bant(h1, i).gen < o.gen) dar++;
  if (dar / 99 > yuzde) return null;
  var m = h1[k], hv = hacimOrt(h1, k, 20);
  if (!(m.close > o.ust && m.close > m.open) || !(hv > 0) || m.vol < volK * hv) return null;
  var a = atr(h1, k, 14); if (!a) return null;
  var stop = o.ort - 0.25 * a;
  if (m.close - stop < 0.5 * a) return null;
  return plan('sikisma', [m.close, m.close], stop, 2, 3, '1S Bollinger sıkışması (en dar %' + Math.round(dar / 99 * 100) + ') hacimli yukarı kırıldı, hacim ' + (m.vol / hv).toFixed(1) + 'x', { tutma: 10, tf: '1S' });
}

// Açık kağıt işlemi yeni kapanmış mumlarla ilerlet. p: { giris (dolum), stop, tp1, tutma, say, takipAtr?, atr? }.
// Dönüş: { r, neden } ya da null. Aynı mumda stop+hedef = stop. R ücret sonrası net (risk + u payda).
function ilerlet(p, m) {
  p.say = (p.say || 0) + 1;
  var u = UCRET * p.giris, risk = p.giris - p.stop0;
  function net(cikis) { return Math.max(-1.2, ((cikis - p.giris) - u) / (risk + u)); }
  if (m.low <= p.stop) return { r: p.stop === p.stop0 ? -1 : net(p.stop), neden: p.stop > p.stop0 ? 'takip stop' : 'stop' };
  if (!p.takipAtr && m.high >= p.tp1) return { r: p.rr, neden: 'hedef' };
  if (p.takipAtr) {
    p.enYuksek = Math.max(p.enYuksek || p.giris, m.high);
    if (p.enYuksek - p.giris >= risk) p.birR = true;
    var yeni = m.close - p.takipAtr * p.atr; if (yeni > p.stop) p.stop = yeni;
    if (p.say >= p.tutma && !p.birR) return { r: net(m.close), neden: 'süre' };
    return null;
  }
  if (p.say >= p.tutma) return { r: Math.min(p.rr, net(m.close)), neden: 'süre' };
  return null;
}

module.exports = { UCRET: UCRET, ema: ema, atr: atr, rsi: rsi, plan: plan, kirilim: kirilim, trend: trend, funding: funding, gucLiderler: gucLiderler, guc: guc, dip: dip, acilis: acilis, vwap: vwap, sikisma: sikisma, ilerlet: ilerlet };
