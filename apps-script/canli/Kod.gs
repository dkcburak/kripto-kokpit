var __MODUL = {}, __ONBELLEK = {};
function __coz(kim, ad) { if (ad.charAt(0) !== ".") return ad; var p = kim.split("/"); p.pop(); ad.split("/").forEach(function (s) { if (s === "..") p.pop(); else if (s !== ".") p.push(s); }); return p.join("/"); }
function _require(ad) { if (__ONBELLEK[ad]) return __ONBELLEK[ad].exports; var m = { exports: {} }; __ONBELLEK[ad] = m; var fn = __MODUL[ad]; if (!fn) throw new Error("modül yok: " + ad); fn(m, m.exports, function (x) { return _require(__coz(ad, x)); }); return m.exports; }
__MODUL["crypto"] = function (module) { module.exports = { createHmac: function (alg, secret) { var parca = []; return { update: function (s) { parca.push(String(s)); return this; }, digest: function () { return Utilities.computeHmacSha256Signature(parca.join(""), secret, Utilities.Charset.UTF_8).map(function (x) { return ("0" + ((x + 256) % 256).toString(16)).slice(-2); }).join(""); } }; } }; };
__MODUL["hesap.js"] = function (module, exports, require) {
(function (kok) {
'use strict';
var RISK_TAVAN = 3; // açık işlemlerin toplam risk tavanı (long ve short birlikte), sermayenin %'si
var KAL_MIN = 5, KAL_MAX = 10; // önerilen kaldıraç aralığı; likidasyon stopun en az 2 katı uzakta kalır
var UCRET = 0.001;  // giriş+çıkış ücret ve kayma payı (temkinli, işlem değerinin %0,1'i; MEXC tarifesi doğrulanmalı)
var ESKI_SAAT = 13; // bundan eski analizle "Girişe uygun" denmez (akşam 19:30 -> sabah 08:00 arası 12,5 saat)
var PUSULA_MIN_FARK = 0.5;
var AYNI_YON_SINIR = 2;
function sayi(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
function planGecerli(p) {
if (!p || (p.yon !== 'long' && p.yon !== 'short')) return false;
if (!Array.isArray(p.giris) || p.giris.length !== 2 || !sayi(p.giris[0]) || !sayi(p.giris[1])) return false;
if (!sayi(p.stop) || !sayi(p.tp1) || (p.tp2 != null && !sayi(p.tp2))) return false;
var alt = Math.min(p.giris[0], p.giris[1]), ust = Math.max(p.giris[0], p.giris[1]);
if (p.yon === 'long') return p.stop < alt && p.tp1 > ust && (p.tp2 == null || p.tp2 >= p.tp1);
return p.stop > ust && p.tp1 < alt && (p.tp2 == null || p.tp2 <= p.tp1);
}
var AYNI = { long: 'yukari', short: 'asagi' }, TERS = { long: 'asagi', short: 'yukari' };
function planSinif(c, piyasa) {
var p = c && c.plan; if (!p) return null;
var yy = AYNI[p.yon === 'short' ? 'short' : 'long'], tf = c.tf || {};
var s = tf.h4 !== yy ? 'C' : tf.d === yy ? 'A' : tf.d === 'yatay' ? 'B' : 'C';
if (s === 'A' && p.sinif === 'B') s = 'B';
if (s === 'A' && dominansEngeli(c.coin, p.yon, piyasa)) s = 'B';
var tavan = s === 'A' ? 1 : s === 'B' ? 0.5 : 0;
var risk = typeof p.riskYuzde === 'number' && p.riskYuzde > 0 ? Math.min(p.riskYuzde, tavan) : tavan;
return { sinif: s, riskYuzde: risk };
}
function emaSon(kap, n) {
if (kap.length < n) return null;
var k = 2 / (n + 1), e = 0, i;
for (i = 0; i < n; i++) e += kap[i];
e /= n;
for (i = n; i < kap.length; i++) e = kap[i] * k + e * (1 - k);
return e;
}
function trendEma(mumlar) {
var kap = (mumlar || []).map(function (m) { return Number(m.close); }).filter(function (x) { return x > 0; });
var e20 = emaSon(kap, 20), e50 = emaSon(kap, 50), c = kap[kap.length - 1];
if (e20 == null || e50 == null) return null;
if (c > e50 && c > e20) return 'yukari';
if (c < e50 && c < e20) return 'asagi';
return 'yatay';
}
var YON_AD = { long: 'LONG', short: 'SHORT' };
function pusula(piyasa) {
if (!piyasa || !piyasa.btcTf || typeof piyasa.btcTf !== 'object') return null;
var b = piyasa.btcTf, dm = piyasa.dominans || {}, u = dm.usdt && dm.usdt.h4, bd = dm.btc && dm.btc.h4;
var ad = { yukari: 'yukarı', asagi: 'aşağı', yatay: 'yatay' };
if (typeof b.h4Fark === 'number' && isFinite(b.h4Fark) && Math.abs(b.h4Fark) < PUSULA_MIN_FARK) {
return { yon: null, neden: 'BTC 4S sıkışık (EMA20-EMA50 %' + (Math.round(Math.abs(b.h4Fark) * 100) / 100).toString().replace('.', ',') + ' < %' + String(PUSULA_MIN_FARK).replace('.', ',') + ') · yeni plan yok', sikisik: true };
}
if (b.d && b.d === b.h4 && b.d !== 'yatay') return { yon: b.d === 'yukari' ? 'long' : 'short', neden: 'BTC 1G ve 4S ' + ad[b.d] };
var btc = 'BTC ' + (b.d || b.h4 ? '1G ' + (ad[b.d] || '?') + ', 4S ' + (ad[b.h4] || '?') : 'trendi bilinmiyor');
if (u === 'asagi') return bd === 'yukari' ? { yon: null, neden: btc + '; USDT.D düşüyor ama BTC.D yükseliyor' } : { yon: 'long', neden: btc + '; USDT.D düşüyor' };
if (u === 'yukari') return bd === 'asagi' ? { yon: null, neden: btc + '; USDT.D yükseliyor ama BTC.D düşüyor' } : { yon: 'short', neden: btc + '; USDT.D yükseliyor' };
if (bd === 'asagi') return { yon: 'long', neden: btc + '; BTC.D düşüyor' };
if (bd === 'yukari') return { yon: 'short', neden: btc + '; BTC.D yükseliyor' };
return { yon: null, neden: btc + '; dominans yatay' };
}
function dominansEngeli(coin, yon, piyasa) {
var dm = piyasa && piyasa.dominans; if (!dm || typeof dm !== 'object') return null;
var u = dm.usdt && dm.usdt.h4, b = dm.btc && dm.btc.h4, alt = String(coin || '').toUpperCase() !== 'BTC';
if (yon === 'short') return u === 'asagi' ? 'USDT.D düşüyor (para piyasaya giriyor)' : null;
if (u === 'yukari') return 'USDT.D yükseliyor (para stabil coine kaçıyor)';
if (alt && b === 'yukari') return 'BTC.D yükseliyor (altcoin aleyhine)';
return null;
}
function h1Onay(mumlar, plan) {
var o = { durum: 'bekliyor', sebep: '1S verisi yok' };
if (!plan || !Array.isArray(mumlar) || mumlar.length < 4) return o;
var kap = mumlar.slice(-4, -1).map(function (m) { return { o: Number(m.open), h: Number(m.high), l: Number(m.low), c: Number(m.close) }; });
if (kap.some(function (m) { return !(sayi(m.o) && sayi(m.h) && sayi(m.l) && sayi(m.c)); })) return o;
var alt = Math.min(plan.giris[0], plan.giris[1]), ust = Math.max(plan.giris[0], plan.giris[1]), lng = plan.yon !== 'short';
var son = kap[kap.length - 1];
var degdi = kap.some(function (m) { return lng ? m.l <= ust : m.h >= alt; });
if (lng ? son.c < alt : son.c > ust) return { durum: 'yok', sebep: '1S kapanış bölgenin ' + (lng ? 'altında' : 'üstünde') };
if (!degdi) return { durum: 'bekliyor', sebep: '1S mum bölgeye değmedi' };
if (lng ? son.c >= plan.tp1 : son.c <= plan.tp1) return { durum: 'bekliyor', sebep: 'fiyat Hedef 1\'e vardı' };
if (lng ? son.c <= (alt + ust) / 2 : son.c >= (alt + ust) / 2) return { durum: 'bekliyor', sebep: '1S kapanış bölge ortasını geçmedi' };
if (lng ? son.c > son.o : son.c < son.o) return { durum: 'onay', sebep: '1S mum bölgeden ' + (lng ? 'yukarı' : 'aşağı') + ' kapandı' };
return { durum: 'bekliyor', sebep: '1S mum ' + (lng ? 'yukarı' : 'aşağı') + ' kapanmadı' };
}
var AYLAR = { oca: 0, şub: 1, sub: 1, mar: 2, nis: 3, may: 4, haz: 5, tem: 6, ağu: 7, agu: 7, eyl: 8, eki: 9, kas: 10, ara: 11 };
function analizYasi(metin, simdi) {
var m = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]{3})[A-Za-zÇĞİÖŞÜçğıöşü]*\s+(\d{1,2})[:.](\d{2})/.exec(String(metin || ''));
if (!m) return null;
var ay = AYLAR[m[2].toLocaleLowerCase('tr')]; if (ay == null) return null;
simdi = simdi || Date.now();
var y = new Date(simdi + 3 * 36e5).getUTCFullYear();
var t = Date.UTC(y, ay, +m[1], +m[3], +m[4]) - 3 * 36e5;
if (t - simdi > 36e5 * 24) t = Date.UTC(y - 1, ay, +m[1], +m[3], +m[4]) - 3 * 36e5;
return (simdi - t) / 36e5;
}
function planHesap(p, riskYuzde) {
var giris = (p.giris[0] + p.giris[1]) / 2, risk = Math.abs(giris - p.stop), stopYuzde = risk / giris;
var r1 = Math.abs(p.tp1 - giris) / risk, r2 = p.tp2 ? Math.abs(p.tp2 - giris) / risk : null;
var u = UCRET * giris, r1Net = (Math.abs(p.tp1 - giris) - u) / (risk + u);
var ry = typeof riskYuzde === 'number' && riskYuzde > 0 ? riskYuzde : 1;
var poz = ry / 100 / stopYuzde * 100;
var maxKal = Math.min(KAL_MAX, Math.floor(1 / (2 * stopYuzde)));
var gerekli = Math.max(1, Math.ceil(poz / 100));
var kal = Math.max(1, Math.min(maxKal, Math.max(KAL_MIN, gerekli)));
return { giris: giris, stopYuzde: stopYuzde * 100, r1: r1, r1Net: r1Net, r2: r2, poz: poz, riskYuzde: ry, kal: kal, kalUygun: gerekli <= maxKal, maxKal: maxKal, gerekli: gerekli };
}
function girisDurumu(plan, fiyat) {
if (!plan || !sayi(fiyat)) return null;
var alt = Math.min(plan.giris[0], plan.giris[1]), ust = Math.max(plan.giris[0], plan.giris[1]), lng = plan.yon !== 'short';
var stopa = Math.abs(fiyat - plan.stop) / fiyat * 100;
if (fiyat >= alt && fiyat <= ust) return { tur: 'bolgede', stopa: stopa };
if (lng ? fiyat > ust : fiyat < alt) return { tur: 'uzak', girise: Math.abs(fiyat - (lng ? ust : alt)) / fiyat * 100, stopa: stopa };
return { tur: 'gecti', stopa: stopa };
}
function karar(c, piyasa, ek) {
var p = c && c.plan, o = { renk: 'kirmizi', ad: 'Uzak dur', eksik: [], teknik: false, temel: false, fiyat: false, g: null };
if (!c) return o;
if (c.planHatali) { o.neden = 'Plan verisi hatalı'; return o; }
if (!p) { o.neden = c.durum === 'uzak' ? 'Analiz: uzak dur' : 'İşlem planı yok'; return o; }
var yon = p.yon === 'short' ? 'short' : 'long', tf = c.tf || {}, g = girisDurumu(p, c.fiyat);
var sn = planSinif(c, piyasa), h = planHesap(p, sn.riskYuzde);
o.yon = yon; o.g = g; o.sinif = sn.sinif; o.riskYuzde = sn.riskYuzde; o.h = h;
o.dominans = dominansEngeli(c.coin, yon, piyasa);
var h1 = c.h1Canli || tf.h1; o.h1 = h1;
if (c.durum === 'uzak') { o.neden = 'Analiz: uzak dur'; return o; }
if (g && g.tur === 'gecti' && (yon === 'short' ? c.fiyat >= p.stop : c.fiyat <= p.stop)) { o.neden = 'Fiyat stopun ötesinde · plan geçersiz'; return o; }
var pu = pusula(piyasa), ters = yon === 'long' ? 'short' : 'long'; o.pusula = pu;
if (sn.sinif === 'C') { o.neden = 'Trend plan yönünde değil · plan yok'; o.engel = true; return o; }
if (pu && pu.yon !== yon) { o.neden = pu.yon ? 'Piyasa yönü ' + YON_AD[pu.yon] + ' · ' + YON_AD[yon] + ' plan yok' : 'Piyasa yönü belirsiz · yeni plan yok'; o.engel = true; return o; }
if (ek && ek.acikYon && ek.acikYon[ters] > 0) { o.neden = 'Açık ' + YON_AD[ters] + ' işleminiz var · ters plan yok'; o.engel = true; return o; }
var tek = [];
if (c.durum !== yon) tek.push('analiz onayı yok');
if (tf.d === TERS[yon]) tek.push('1G ters yönde');
if (tf.h4 === TERS[yon]) tek.push('4S ters yönde');
else if (tf.h4 !== AYNI[yon]) tek.push('4S plan yönünde değil');
if (sn.sinif === 'B' ? h1 !== 'onay' : h1 !== 'onay' && h1 !== AYNI[yon]) tek.push('1S onayı yok');
if (h.r1Net < 1.5 - 1e-9) tek.push('ücret sonrası kazanç/risk ' + (Math.floor(h.r1Net * 100) / 100).toFixed(2).replace('.', ',') + ' (en az 1,5)');
if (!h.kalUygun) tek.push(KAL_MAX + 'x sınırında stop çok yakın');
if (ek && typeof ek.analizSaat === 'number' && ek.analizSaat > ESKI_SAAT) tek.push('analiz ' + Math.floor(ek.analizSaat) + ' saat önce');
if (ek && ek.acikYon && ek.acikYon[yon] >= AYNI_YON_SINIR) tek.push('aynı yönde ' + ek.acikYon[yon] + ' açık işlem var (sınır ' + AYNI_YON_SINIR + ')');
var tem = [], tersHaber = yon === 'long' ? 'Olumsuz' : 'Olumlu';
(c.haberler || []).forEach(function (h) { if (h && h.etki === 'Yüksek' && h.yon === tersHaber && tem.indexOf('ters yönde önemli haber') < 0) tem.push('ters yönde önemli haber'); });
if (yon === 'long' && piyasa && piyasa.mod === 'Riskten kaçış') tem.push('piyasa riskten kaçışta');
if (yon === 'short' && piyasa && piyasa.mod === 'Risk açık') tem.push('piyasa risk iştahında');
if (typeof c.funding === 'number' && (yon === 'short' ? c.funding <= -0.0003 : c.funding >= 0.001)) tem.push('funding ' + (yon === 'short' ? 'belirgin negatif' : 'çok yüksek'));
var fiy = [];
if (!g) fiy.push('fiyat yok');
else if (g.tur === 'uzak') fiy.push('girişe %' + (Math.round(g.girise * 10) / 10).toString().replace('.', ',') + ' kaldı');
else if (g.tur === 'gecti') fiy.push('fiyat bölgenin ' + (yon === 'short' ? 'üstünde' : 'altında'));
o.teknik = !tek.length; o.temel = !tem.length; o.fiyat = !fiy.length;
o.eksik = fiy.concat(tek, tem); o.eksikTeknik = tek; o.eksikTemel = tem; o.eksikFiyat = fiy;
if (!o.eksik.length) { o.renk = 'yesil'; o.ad = 'Girişe uygun'; }
else { o.renk = 'sari'; o.ad = 'Bekle'; }
return o;
}
function pozisyonHesap(poz, fiyat, sermaye) {
var yon = poz.yon === 'short' ? -1 : 1, deg = sayi(fiyat) ? (fiyat - poz.giris) / poz.giris * yon : 0;
var kal = sayi(poz.kaldirac) ? poz.kaldirac : 1;
var o = { hareket: deg * 100, kz: sayi(poz.buyukluk) ? poz.buyukluk * deg : null, kaldirac: kal };
o.likidasyon = poz.giris * (1 - yon / kal + yon * 0.005);
if (sayi(poz.stop)) {
var stopMesafe = Math.abs(poz.giris - poz.stop) / poz.giris;
o.stopa = sayi(fiyat) ? (fiyat - poz.stop) / fiyat * 100 * yon : null;
o.r = stopMesafe ? deg / stopMesafe : null;
o.risk = sayi(poz.buyukluk) ? poz.buyukluk * stopMesafe : null;
o.riskYuzde = o.risk != null && sayi(sermaye) ? o.risk / sermaye * 100 : null;
}
if (sayi(poz.hedef) && sayi(fiyat)) o.hedefe = (poz.hedef - fiyat) / fiyat * 100 * yon;
return o;
}
function toplamRisk(pozlar, fiyatlar, sermaye) {
var t = 0, bilinmeyen = 0, y = { long: 0, short: 0 };
pozlar.forEach(function (p) { var h = pozisyonHesap(p, fiyatlar[p.coin], sermaye); if (h.riskYuzde == null) bilinmeyen++; else { t += h.riskYuzde; y[p.yon === 'short' ? 'short' : 'long'] += h.riskYuzde; } });
return { yuzde: t, yonler: y, tavan: RISK_TAVAN, asildi: t > RISK_TAVAN + 1e-9, bilinmeyen: bilinmeyen };
}
var DURUMLAR = { long: 1, short: 1, bekle: 1, uzak: 1 };
function coinTemizle(c) {
if (!c || typeof c.coin !== 'string' || !c.coin) return null;
var o = {}; for (var k in c) o[k] = c[k];
if (!DURUMLAR[o.durum]) o.durum = 'bekle';
if (o.plan != null && !planGecerli(o.plan)) { o.plan = null; o.planHatali = true; if (o.durum === 'long' || o.durum === 'short') o.durum = 'bekle'; o.islemYok = 'Plan verisi hatalı geldi; bu coin için plan gösterilmiyor.'; }
if (!sayi(o.fiyat)) o.fiyat = null;
if (typeof o.deg24 !== 'number' || !isFinite(o.deg24)) o.deg24 = null;
o.cizim = o.cizim && typeof o.cizim === 'object' ? o.cizim : {};
o.haberler = Array.isArray(o.haberler) ? o.haberler : [];
o.tf = o.tf && typeof o.tf === 'object' ? o.tf : {};
return o;
}
function rsiSeri(kapanis, n) {
var out = kapanis.map(function () { return null; }), g = 0, l = 0;
for (var i = 1; i < kapanis.length; i++) {
var d = kapanis[i] - kapanis[i - 1], up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
if (i <= n) { g += up; l += dn; if (i < n) continue; g /= n; l /= n; }
else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; }
out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
return out;
}
function turevHesap(oiHist, ls, pi, deg24) {
if (!Array.isArray(oiHist) || oiHist.length < 2) return null;
var seri = oiHist.map(function (x) { return Number(x.sumOpenInterestValue); }).filter(function (x) { return x > 0; });
if (seri.length < 2) return null;
var son = seri[seri.length - 1], oiDeg = (son / seri[0] - 1) * 100;
var oran = ls && ls[0] ? Number(ls[0].longShortRatio) : null, fon = pi && pi.lastFundingRate != null ? Number(pi.lastFundingRate) : null;
var o = { oi: son, oiDeg24: oiDeg, seri: seri, ls: isFinite(oran) ? oran : null, longYuzde: isFinite(oran) && oran > 0 ? oran / (1 + oran) * 100 : null, funding: isFinite(fon) ? fon : null, okuma: [] };
var d = typeof deg24 === 'number' && isFinite(deg24) ? deg24 : 0, fy = d > 1 ? 1 : d < -1 ? -1 : 0, oy = oiDeg > 2 ? 1 : oiDeg < -2 ? -1 : 0;
if (!oy) o.okuma.push('Açık pozisyon yatay: hareket yeni para getirmiyor.');
else if (fy > 0) o.okuma.push(oy > 0 ? 'Fiyat ve açık pozisyon birlikte artıyor: yeni long girişi yükselişi destekliyor.' : 'Fiyat artarken açık pozisyon düşüyor: yükseliş short kapanışından geliyor, zayıf olabilir.');
else if (fy < 0) o.okuma.push(oy > 0 ? 'Fiyat düşerken açık pozisyon artıyor: yeni short girişi düşüşü destekliyor.' : 'Fiyat ve açık pozisyon birlikte düşüyor: long kapanışı ve likidasyon; satış baskısı azalabilir.');
else o.okuma.push(oy > 0 ? 'Fiyat yatayken açık pozisyon artıyor: sert bir kırılma için birikim var.' : 'Fiyat yatayken açık pozisyon azalıyor: pozisyonlar kapanıyor, piyasa sakinleşiyor.');
if (o.ls != null && o.ls >= 2.5) o.okuma.push('Hesapların çoğu long: kalabalık taraf long, aşağı sert iğne riski var.');
else if (o.ls != null && o.ls <= 0.8) o.okuma.push('Hesapların çoğu short: short sıkışması (yukarı sert hareket) riski var.');
if (o.funding != null && o.funding >= 0.0005) o.okuma.push('Funding yüksek: long tutmanın maliyeti arttı.');
else if (o.funding != null && o.funding <= -0.0003) o.okuma.push('Funding belirgin negatif: short tutmanın maliyeti arttı.');
return o;
}
var LIK_KALDIRAC = [[10, 0.35], [25, 0.3], [50, 0.2], [100, 0.15]], LIK_MM = 0.005;
function likidasyonHesap(oiHist, mumlar, lsHist, fiyat) {
if (!Array.isArray(oiHist) || !Array.isArray(mumlar) || oiHist.length < 3 || mumlar.length < 3) return null;
var mumSaat = {}, oran = {};
mumlar.forEach(function (m) { mumSaat[Number(m[0])] = { h: Number(m[2]), l: Number(m[3]), o: (Number(m[2]) + Number(m[3]) + Number(m[4])) / 3 }; });
(lsHist || []).forEach(function (x) { var r = Number(x.longShortRatio); if (r > 0) oran[Number(x.timestamp)] = r / (1 + r); });
var kume = [], onceki = null, sonOran = 0.5, sonT = 0;
oiHist.forEach(function (x) {
var t = Number(x.timestamp), v = Number(x.sumOpenInterestValue), m = mumSaat[t - 3600000] || mumSaat[t];
if (oran[t] != null) sonOran = oran[t];
if (!(v > 0)) return;
if (m) kume.forEach(function (k) { if (k.yon === 'long' ? m.l <= k.p : m.h >= k.p) k.v = 0; });
if (onceki != null && m) {
if (v > onceki) {
var yeni = v - onceki;
LIK_KALDIRAC.forEach(function (lk) {
kume.push({ p: m.o * (1 - 1 / lk[0] + LIK_MM), v: yeni * sonOran * lk[1], yon: 'long' });
kume.push({ p: m.o * (1 + 1 / lk[0] - LIK_MM), v: yeni * (1 - sonOran) * lk[1], yon: 'short' });
});
} else { var o = v / onceki; kume.forEach(function (k) { k.v *= o; }); }
}
onceki = v; sonT = t;
});
mumlar.forEach(function (m) { if (Number(m[0]) >= sonT) kume.forEach(function (k) { if (k.yon === 'long' ? Number(m[3]) <= k.p : Number(m[2]) >= k.p) k.v = 0; }); });
var son = mumlar[mumlar.length - 1];
var f = Number(fiyat) > 0 ? Number(fiyat) : Number(son[4]);
kume = kume.filter(function (k) { return k.v > 0 && (k.yon === 'long' ? k.p < f : k.p > f); });
if (!kume.length) return null;
var dilim = {}, en = { ust: null, alt: null };
kume.forEach(function (k) { var d = Math.round(Math.log(k.p / f) / Math.log(1.005)); dilim[d] = (dilim[d] || 0) + k.v; });
Object.keys(dilim).forEach(function (d) {
d = Number(d); if (!d || Math.abs(d) > 30) return;
var yer = d > 0 ? 'ust' : 'alt', p = f * Math.pow(1.005, d);
if (!en[yer] || dilim[d] > en[yer].v) en[yer] = { p: p, v: dilim[d], uzak: (p / f - 1) * 100 };
});
return { kume: kume, fiyat: f, ust: en.ust, alt: en.alt };
}
function likidasyonDilim(kume, lo, hi, n) {
var d = []; for (var i = 0; i < n; i++) d.push(0);
if (!(hi > lo) || !kume) return d;
kume.forEach(function (k) { if (k.p < lo || k.p >= hi) return; d[Math.floor((k.p - lo) / (hi - lo) * n)] += k.v; });
return d;
}
var BINANCE_AD = { PEPE: '1000PEPE', SHIB: '1000SHIB', BONK: '1000BONK', FLOKI: '1000FLOKI', SATS: '1000SATS', LUNC: '1000LUNC', XEC: '1000XEC', RATS: '1000RATS', CAT: '1000CAT' };
function binanceSembol(coin) { return (BINANCE_AD[coin] || coin) + 'USDT'; }
function guvenliUrl(u) { return /^https?:\/\//i.test(String(u || '')) ? String(u) : ''; }
var SKOR_AGIRLIK = {
h4: 3, d: 2, h1: 2, m15: 2, rr: 2, funding: 1, haber: 2, rejim: 1, fiyat: 2
};
var SKOR_MAX = 17;
var SKOR_ESIK = { A_PLUS: 14, A: 11, B: 8 };
var HABER_AGIRLIK = 2;
function m15Zamanlama(m15, yon) {
if (!m15 || typeof m15.rsi !== 'number') return { puan: 0, maks: 3, sebep: '15m verisi yok' };
var puan = 0, sebepler = [];
if (yon === 'long') {
if (m15.rsi >= 40 && m15.rsi <= 65) { puan += 1; sebepler.push('15m RSI uygun'); }
else if (m15.rsi > 75) sebepler.push('15m RSI aşırı alım');
else if (m15.rsi < 30) sebepler.push('15m RSI aşırı satım');
} else {
if (m15.rsi >= 35 && m15.rsi <= 60) { puan += 1; sebepler.push('15m RSI uygun'); }
else if (m15.rsi < 25) sebepler.push('15m RSI aşırı satım');
else if (m15.rsi > 70) sebepler.push('15m RSI aşırı alım');
}
if (m15.ema9 && m15.ema21) {
var emaUygun = yon === 'long' ? m15.ema9 > m15.ema21 : m15.ema9 < m15.ema21;
if (emaUygun) { puan += 1; sebepler.push('15m EMA hizası uygun'); }
else sebepler.push('15m EMA ters');
}
if (m15.hacim && m15.hacimOrt && m15.hacim > m15.hacimOrt * 1.1) { puan += 1; sebepler.push('15m hacim onaylı'); }
else if (m15.hacim && m15.hacimOrt && m15.hacim < m15.hacimOrt * 0.7) sebepler.push('15m hacim zayıf');
return { puan: Math.min(3, puan), maks: 3, sebep: sebepler.join(', ') };
}
var HABER_ETKI = { 'Yüksek': 1.0, 'Orta': 0.5, 'Düşük': 0.2 };
var HABER_YON = { 'Olumlu': 1, 'Olumsuz': -1, 'Nötr': 0 };
function haberTazelik(saat) {
if (typeof saat !== 'number' || !isFinite(saat) || saat < 0) return 1.0; // bilinmiyorsa tam say
if (saat <= 6) return 1.0;
if (saat <= 24) return 0.7;
if (saat <= 48) return 0.4;
return 0; // 48 saatten eski haber sayılmaz
}
function haberSentiment(haberler, sinyalYon, simdi) {
var o = { skor: 0, sinyalYon: sinyalYon === 'short' ? 'short' : 'long', sayi: 0, etkili: 0, detay: [] };
if (!Array.isArray(haberler) || !haberler.length) return o;
var yonIsaret = o.sinyalYon === 'short' ? -1 : 1; // short'ta olumsuz haber destek sayılır
haberler.forEach(function (h) {
if (!h || typeof h !== 'object') return;
o.sayi++;
var etki = HABER_ETKI[h.etki];
if (etki == null) etki = 0.3; // bilinmeyen etki varsayılan
var yon = HABER_YON[h.yon];
if (yon == null) yon = 0;
var saat = typeof h.saat === 'number' ? h.saat : analizYasi(h.zaman, simdi);
var tazelik = haberTazelik(saat);
if (tazelik === 0) { o.detay.push({ yon: h.yon, etki: h.etki, saat: saat, puan: 0, not: '48 saatten eski, sayılmadı' }); return; }
var puan = yon * etki * tazelik * yonIsaret;
o.skor += puan;
if (Math.abs(puan) > 0.3) o.etkili++;
o.detay.push({ yon: h.yon, etki: h.etki, saat: saat, puan: Math.round(puan * 100) / 100 });
});
o.skor = Math.round(Math.max(-3, Math.min(3, o.skor)) * 100) / 100;
return o;
}
function sinyalSkoru(c, piyasa, ek) {
var o = { skor: 0, maks: SKOR_MAX, sinif: 'yok', yon: null, renk: 'kirmizi', ad: 'Sinyal yok', veto: null, eksik: [], detay: {} };
if (!c || !c.plan) { o.eksik.push(c && c.planHatali ? 'plan verisi hatalı' : 'plan yok'); return o; }
if (!planGecerli(c.plan)) { o.veto = 'Plan verisi hatalı'; o.eksik.push(o.veto); return o; }
var k = karar(c, piyasa, ek);
o.yon = k.yon || (c.plan.yon === 'short' ? 'short' : 'long');
o.detay.karar = k;
if (k.neden && k.neden.indexOf('stopun ötesinde') >= 0) { o.veto = 'Fiyat stopun ötesinde'; o.eksik.push(o.veto); return o; }
if (c.durum === 'uzak') { o.veto = 'Analiz: uzak dur'; o.eksik.push(o.veto); return o; }
var yon = o.yon, tf = c.tf || {};
if (tf.h4 === TERS[yon]) { o.veto = '4S ters yönde'; o.eksik.push(o.veto); return o; }
if (k.sinif === 'C') { o.veto = 'Plan sınıfı C (trend tersi) · yayın yok'; o.eksik.push(o.veto); return o; }
if (k.engel) { o.veto = k.neden; o.eksik.push(o.veto); return o; }
var skor = 0;
if (tf.h4 === AYNI[yon]) skor += SKOR_AGIRLIK.h4; else o.eksik.push('4S plan yönünde değil');
o.detay.h4 = tf.h4;
if (tf.d === AYNI[yon]) skor += SKOR_AGIRLIK.d;
else if (tf.d === 'yatay') skor += SKOR_AGIRLIK.d * 0.5;
else o.eksik.push('1G ters');
o.detay.d = tf.d;
var h1 = k.h1 || tf.h1;
if (h1 === 'onay' || (k.sinif !== 'B' && h1 === AYNI[yon])) skor += SKOR_AGIRLIK.h1; else o.eksik.push('1S onay yok');
o.detay.h1 = h1;
var m15 = m15Zamanlama(c.m15, yon);
skor += m15.puan * (SKOR_AGIRLIK.m15 / 3);
o.detay.m15 = m15;
if (m15.puan < 2) o.eksik.push('15m zamanlama zayıf: ' + m15.sebep);
var h = k.h || planHesap(c.plan, (planSinif(c) || {}).riskYuzde);
if (h.r1Net >= 1.5 - 1e-9) skor += SKOR_AGIRLIK.rr; else o.eksik.push('R:R ' + (Math.floor(h.r1Net * 100) / 100).toFixed(2).replace('.', ',') + ' (< 1,5)');
o.detay.rr = h.r1Net;
if (typeof c.funding === 'number') {
var fundingOk = yon === 'short' ? c.funding > -0.0003 : c.funding < 0.001;
if (fundingOk) skor += SKOR_AGIRLIK.funding; else o.eksik.push('funding aşırı');
} else o.eksik.push('funding verisi yok');
o.detay.funding = c.funding;
var tersHaber = yon === 'long' ? 'Olumsuz' : 'Olumlu', haberTemiz = true;
(c.haberler || []).forEach(function (hb) { if (hb && hb.etki === 'Yüksek' && hb.yon === tersHaber) haberTemiz = false; });
if (haberTemiz) skor += SKOR_AGIRLIK.haber; else o.eksik.push('ters yönde yüksek haber');
o.detay.haber = haberTemiz;
var rejimOk = !(yon === 'long' && piyasa && piyasa.mod === 'Riskten kaçış') && !(yon === 'short' && piyasa && piyasa.mod === 'Risk açık');
if (rejimOk && k.dominans) { rejimOk = false; o.eksik.push('dominance ters: ' + k.dominans); }
else if (!rejimOk) o.eksik.push('piyasa rejimi ters');
if (rejimOk) skor += SKOR_AGIRLIK.rejim;
o.detay.rejim = piyasa && piyasa.mod;
var g = k.g;
if (g && g.tur === 'bolgede') skor += SKOR_AGIRLIK.fiyat;
else if (g && g.tur === 'uzak') o.eksik.push('fiyat girişe uzak (%' + (Math.round(g.girise * 10) / 10).toString().replace('.', ',') + ')');
else if (g && g.tur === 'gecti') o.eksik.push('fiyat bölgenin ' + (yon === 'short' ? 'üstünde' : 'altında'));
else o.eksik.push('fiyat yok');
o.detay.fiyat = g && g.tur;
o.skor = Math.round(skor * 10) / 10;
var tavanB = false;
if (ek && typeof ek.analizSaat === 'number' && ek.analizSaat > ESKI_SAAT) { tavanB = true; o.eksik.push('analiz ' + Math.floor(ek.analizSaat) + ' saat önce'); }
if (!h.kalUygun) { tavanB = true; o.eksik.push(KAL_MAX + 'x sınırında stop çok yakın'); }
if (g && g.tur === 'gecti') tavanB = true;
if (k.sinif === 'B' && h1 !== 'onay') tavanB = true;
if (k.renk !== 'yesil') tavanB = true;
o.tavanB = tavanB;
if (o.skor >= SKOR_ESIK.A_PLUS && !tavanB) { o.sinif = 'A+'; o.renk = 'yesil'; o.ad = 'Güçlü ' + (yon === 'long' ? 'LONG' : 'SHORT'); }
else if (o.skor >= SKOR_ESIK.A && !tavanB) { o.sinif = 'A'; o.renk = 'yesil'; o.ad = (yon === 'long' ? 'LONG' : 'SHORT') + ' sinyali'; }
else if (o.skor >= SKOR_ESIK.B) { o.sinif = 'B'; o.renk = 'sari'; o.ad = 'Zayıf sinyal · bekle'; }
else { o.sinif = 'yok'; o.renk = 'kirmizi'; o.ad = 'Sinyal yok'; }
return o;
}
var ATR_PERIYOT = 7;           // 15m için hızlı ATR
var ATR_STOP_CARPAN = 1.5;     // stop = giriş ± ATR * 1.5
var ATR_TP1_R = 1.5;           // TP1: ücret sonrası kazanç/risk 1,5 (karar() eşiği)
var ATR_TP2_R = 2.5;           // TP2: ücret sonrası kazanç/risk 2,5
function anlamli(x) { return Number(x.toPrecision(8)); }
function trSeri(mumlar) {
var out = mumlar.map(function () { return null; });
for (var i = 1; i < mumlar.length; i++) {
var m = mumlar[i], onceki = mumlar[i - 1];
var tr = Math.max(
m.high - m.low,
Math.abs(m.high - onceki.close),
Math.abs(m.low - onceki.close)
);
out[i] = isFinite(tr) ? tr : null;
}
return out;
}
function atrHesap(mumlar, n) {
n = n || ATR_PERIYOT;
if (!Array.isArray(mumlar) || mumlar.length < n + 1) return null;
var tr = trSeri(mumlar);
var atr = 0, sayac = 0;
for (var i = 1; i < tr.length; i++) {
if (tr[i] == null) continue;
if (sayac < n) { atr += tr[i]; sayac++; if (sayac === n) atr /= n; }
else { atr = (atr * (n - 1) + tr[i]) / n; }
}
return sayac >= n ? atr : null;
}
function netHedefMesafe(risk, giris, r) { var u = UCRET * giris; return r * (risk + u) + u; }
function atrStopTp(plan, atr, fiyat) {
if (!planGecerli(plan) || !sayi(atr)) return null;
var yon = plan.yon === 'short' ? 'short' : 'long', lng = yon === 'long';
var alt = Math.min(plan.giris[0], plan.giris[1]), ust = Math.max(plan.giris[0], plan.giris[1]);
var giris = (alt + ust) / 2;
var notlar = [], kaynak = 'claude', stop = plan.stop;
var atrStop = lng ? giris - atr * ATR_STOP_CARPAN : giris + atr * ATR_STOP_CARPAN;
if (lng ? atrStop <= plan.stop : atrStop >= plan.stop) notlar.push('Analiz stopu daha sıkı, korundu');
else if (lng ? atrStop >= alt : atrStop <= ust) notlar.push('ATR stopu giriş bölgesinin içinde kalıyor, analiz stopu korundu');
else if (!planHesap({ yon: yon, giris: plan.giris, stop: atrStop, tp1: plan.tp1 }).kalUygun) notlar.push('ATR stopu ' + KAL_MAX + 'x sınırı için çok yakın, analiz stopu korundu');
else { stop = atrStop; kaynak = 'atr'; notlar.push('ATR stopu analiz stopundan sıkı'); }
var risk = Math.abs(giris - stop);
var atrTp1 = lng ? giris + netHedefMesafe(risk, giris, ATR_TP1_R) : giris - netHedefMesafe(risk, giris, ATR_TP1_R);
var atrTp2 = lng ? giris + netHedefMesafe(risk, giris, ATR_TP2_R) : giris - netHedefMesafe(risk, giris, ATR_TP2_R);
var tp1 = lng ? Math.min(plan.tp1, atrTp1) : Math.max(plan.tp1, atrTp1);
var tp2 = plan.tp2 ? (lng ? Math.min(plan.tp2, atrTp2) : Math.max(plan.tp2, atrTp2)) : atrTp2;
if (lng ? tp1 <= ust : tp1 >= alt) { tp1 = plan.tp1; notlar.push('ATR hedefi giriş bölgesinde, analiz hedefi korundu'); }
if (lng ? tp2 < tp1 : tp2 > tp1) tp2 = tp1;
if (tp1 !== plan.tp1) notlar.push('Hedef 1 ATR stopuna göre yakınlaştı');
return {
stop: anlamli(stop),
tp1: anlamli(tp1),
tp2: anlamli(tp2),
atr: anlamli(atr),
stopYuzde: Math.round(risk / giris * 10000) / 100,
kaynak: kaynak,
notlar: notlar
};
}
function sinyalSkoruAtr(c, piyasa, ek) {
var o = sinyalSkoru(c, piyasa, ek);
if (!c || !c.mumlar || !c.plan) return o;
var atr = atrHesap(c.mumlar, ATR_PERIYOT);
if (!atr) { o.atrNot = 'ATR için yeterli mum yok'; return o; }
var ayar = atrStopTp(c.plan, atr, c.fiyat);
if (!ayar) { o.atrNot = 'ATR stop/TP hesaplanamadı'; return o; }
var planAyarli = {}, k;
for (k in c.plan) planAyarli[k] = c.plan[k];
planAyarli.stop = ayar.stop; planAyarli.tp1 = ayar.tp1; planAyarli.tp2 = ayar.tp2;
var c2 = {};
for (k in c) c2[k] = c[k];
c2.plan = planAyarli;
var o2 = sinyalSkoru(c2, piyasa, ek);
o2.atr = ayar; o2.planAyarli = planAyarli; o2.skorOzgun = o.skor; o2.sinifOzgun = o.sinif;
return o2;
}
function sinyalSkoruHaber(c, piyasa, ek, simdi) {
var o = sinyalSkoru(c, piyasa, ek);
if (!c || !c.plan) return o;
var yon = o.yon || 'long';
var hs = haberSentiment(c.haberler, yon, simdi);
o.haber = hs;
o.detay.haberSkor = hs.skor;
o.skorHabersiz = o.skor;
o.maks = SKOR_MAX + HABER_AGIRLIK;
if (o.veto) return o; // vetolu sinyal haberle geri gelmez
if (hs.skor <= -2) {
o.veto = 'Güçlü ters haber (skor ' + String(hs.skor).replace('.', ',') + ')'; o.eksik.push(o.veto);
o.skor = 0; o.sinif = 'yok'; o.renk = 'kirmizi'; o.ad = 'Ters haber · bekle';
return o;
}
var tavanB = Boolean(o.tavanB) || (o.sinif === 'B' && o.skor >= SKOR_ESIK.A);
var katki = hs.skor * HABER_AGIRLIK / 3;
o.skor = Math.max(0, Math.round((o.skor + katki) * 10) / 10);
if (hs.skor < 0) o.eksik.push('haber akışı ters (' + String(hs.skor).replace('.', ',') + ')');
if (o.skor >= SKOR_ESIK.A_PLUS && !tavanB) { o.sinif = 'A+'; o.renk = 'yesil'; o.ad = 'Güçlü ' + (yon === 'long' ? 'LONG' : 'SHORT'); }
else if (o.skor >= SKOR_ESIK.A && !tavanB) { o.sinif = 'A'; o.renk = 'yesil'; o.ad = (yon === 'long' ? 'LONG' : 'SHORT') + ' sinyali'; }
else if (o.skor >= SKOR_ESIK.B) { o.sinif = 'B'; o.renk = 'sari'; o.ad = 'Zayıf sinyal · bekle'; }
else { o.sinif = 'yok'; o.renk = 'kirmizi'; o.ad = 'Sinyal yok'; }
return o;
}
var dis = { RISK_TAVAN: RISK_TAVAN, PUSULA_MIN_FARK: PUSULA_MIN_FARK, AYNI_YON_SINIR: AYNI_YON_SINIR, KAL_MIN: KAL_MIN, KAL_MAX: KAL_MAX, emaSon: emaSon, trendEma: trendEma, pusula: pusula, UCRET: UCRET, planGecerli: planGecerli, planSinif: planSinif, dominansEngeli: dominansEngeli, h1Onay: h1Onay, ESKI_SAAT: ESKI_SAAT, analizYasi: analizYasi, planHesap: planHesap, girisDurumu: girisDurumu, karar: karar, pozisyonHesap: pozisyonHesap, toplamRisk: toplamRisk, coinTemizle: coinTemizle, guvenliUrl: guvenliUrl, rsiSeri: rsiSeri, turevHesap: turevHesap, likidasyonHesap: likidasyonHesap, likidasyonDilim: likidasyonDilim, binanceSembol: binanceSembol, sinyalSkoru: sinyalSkoru, m15Zamanlama: m15Zamanlama, SKOR_ESIK: SKOR_ESIK, SKOR_AGIRLIK: SKOR_AGIRLIK, atrHesap: atrHesap, atrStopTp: atrStopTp, sinyalSkoruAtr: sinyalSkoruAtr, trSeri: trSeri, ATR_PERIYOT: ATR_PERIYOT, haberSentiment: haberSentiment, haberTazelik: haberTazelik, sinyalSkoruHaber: sinyalSkoruHaber, HABER_AGIRLIK: HABER_AGIRLIK };
if (typeof module !== 'undefined' && module.exports) module.exports = dis; else kok.DKC_HESAP = dis;
})(this);
};
__MODUL["tarayici/tara.js"] = function (module, exports, require) {
'use strict';
var H = require('../hesap.js');
var AYAR = {
coinSayisi: 40,          // hacme göre ilk 40 coin taranır
minHacim: 5e6,           // 24 saatlik işlem hacmi en az 5 milyon USDT (Burak Bey, 27 Eki 2026: takip listesi büyütüldü; eskiden 10 milyon) (short yine yalnız ilk 20)
shortIlk: 20,            // short yalnızca hacimde ilk 20'deki coinlerde (analiz kuralı)
analizListesi: 30,       // Claude analizine önerilen coin sayısı (Coinler sekmesiyle birlikte)
bolgeAtr: 0.25,          // giriş bölgesi: 4S EMA20 ± 0,25 ATR
minBolge: 0.006,         // giriş bölgesi en az %0,6 genişlikte
stopAtr: 1,              // stop: bölgenin 1 ATR (4S) ötesi
maxStop: 0.08,           // stop mesafesi en fazla %8
maxUzaklik: 2,           // fiyat bölgeye en fazla 2 ATR (4S) uzaktaysa plan yazılır
tp1R: 2, tp2R: 3         // ücret sonrası kazanç/risk; backtest (21 Eki): 1,51R hedef kârsızdı, onaylı girişle 2R artıda
};
var HARIC = /^(USDC|USDE|FDUSD|TUSD|DAI|USDD|PYUSD|USD1|BUSD|EUR|GBP|JPY|XAUT|PAXG|XAU|XAG|SILVER|GOLD|USOIL|UKOIL|SPX500|NAS100|US30)$|STOCK$/;
var TRADFI = /tradfi|stock|etf|commodit|forex|metal|index/i;
function tradfiMi(d) { return d && (d.type === 2 || (Array.isArray(d.conceptPlate) && d.conceptPlate.some(function (x) { return TRADFI.test(String(x)); }))); }
var ema = H.emaSon, trend = H.trendEma;
function yuvarla(x) { return Number(x.toPrecision(6)); }
function netHedef(risk, giris, r) { var u = H.UCRET * giris; return r * (risk + u) + u; }
function planUret(coin, mumlar, fiyat, funding, shortIzin) {
var tf = { d: trend(mumlar.d || []), h4: trend(mumlar.h4 || []), h1: 'bekliyor' };
var o = { coin: coin, tf: tf };
if (!tf.d || !tf.h4) { o.neden = 'yeterli mum yok'; return o; }
var yon = tf.h4 === 'yukari' && tf.d !== 'asagi' ? 'long' : tf.h4 === 'asagi' && tf.d !== 'yukari' ? 'short' : null;
if (!yon) { o.neden = '4S ve 1G aynı yönü göstermiyor'; return o; }
if (yon === 'short' && !shortIzin) { o.neden = 'hacimde ilk ' + AYAR.shortIlk + ' dışı, short verilmez'; return o; }
if (typeof funding === 'number' && (yon === 'short' ? funding <= -0.0003 : funding >= 0.001)) { o.neden = 'funding aşırı'; return o; }
var h4 = mumlar.h4, atr = H.atrHesap(h4.slice(-60), 14), orta = ema(h4.map(function (m) { return m.close; }), 20);
if (!atr || !orta || !(fiyat > 0)) { o.neden = 'gösterge hesaplanamadı'; return o; }
var yari = Math.max(atr * AYAR.bolgeAtr, orta * AYAR.minBolge / 2);
var alt = orta - yari, ust = orta + yari, lng = yon === 'long';
if (lng ? fiyat < alt : fiyat > ust) { o.neden = 'fiyat giriş bölgesinin ' + (lng ? 'altında' : 'üstünde'); return o; }
if (Math.abs(fiyat - orta) > AYAR.maxUzaklik * atr) { o.neden = 'fiyat giriş bölgesine uzak'; return o; }
var giris = orta, stop = lng ? alt - atr * AYAR.stopAtr : ust + atr * AYAR.stopAtr, risk = Math.abs(giris - stop);
if (risk / giris > AYAR.maxStop) { o.neden = 'stop %8\'den uzak'; return o; }
var tp1 = lng ? giris + netHedef(risk, giris, AYAR.tp1R) : giris - netHedef(risk, giris, AYAR.tp1R);
var tp2 = lng ? giris + netHedef(risk, giris, AYAR.tp2R) : giris - netHedef(risk, giris, AYAR.tp2R);
var plan = { yon: yon, giris: [yuvarla(alt), yuvarla(ust)], stop: yuvarla(stop), tp1: yuvarla(tp1), tp2: yuvarla(tp2),
gecersiz: '4 saatlik kapanış ' + yuvarla(stop) + (lng ? ' altında' : ' üstünde') + ' olursa plan iptal.' };
var h = H.planGecerli(plan) ? H.planHesap(plan) : null;
if (!h || h.r1Net < 1.5 - 1e-6 || !h.kalUygun) { o.neden = 'plan kurala uymadı'; return o; }
o.durum = yon; o.plan = plan; o.fiyat = fiyat;
if (typeof funding === 'number') o.funding = funding;
return o;
}
function evren(tickerlar, tradfi) {
tradfi = tradfi || {};
return tickerlar.filter(function (t) { return /^[A-Z0-9]{2,15}_USDT$/.test(t.symbol) && !HARIC.test(t.symbol.replace('_USDT', '')) && !tradfi[t.symbol] && Number(t.amount24) >= AYAR.minHacim && Number(t.lastPrice) > 0; })
.sort(function (a, b) { return Number(b.amount24) - Number(a.amount24); })
.map(function (t) { return { coin: t.symbol.replace('_USDT', ''), fiyat: Number(t.lastPrice), funding: Number(t.fundingRate), hacim: Number(t.amount24) }; });
}
var AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
function trZaman(ms) {
var d = new Date(ms + 3 * 3600000);
return d.getUTCDate() + ' ' + AY[d.getUTCMonth()] + ' ' + ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2);
}
function ozetYaz(c) {
var ad = { yukari: 'yukarı', asagi: 'aşağı', yatay: 'yatay' }, p = c.plan;
return 'Tarayıcı: 4S ' + ad[c.tf.h4] + ', 1G ' + ad[c.tf.d] + '. Fiyat ' + p.giris[0] + '–' + p.giris[1] +
' bölgesine (4S EMA20) gelir ve 1 saatlikte onay olursa ' + p.yon + '.';
}
async function tara(getJson, simdi) {
simdi = simdi || Date.now();
var t = await getJson('https://contract.mexc.com/api/v1/contract/ticker');
if (!t || !t.success || !Array.isArray(t.data)) throw new Error('MEXC ticker yanıtı beklenmedik');
var tradfi = {}, detayVar = false;
try {
var dt = await getJson('https://contract.mexc.com/api/v1/contract/detail');
if (dt && dt.success && Array.isArray(dt.data)) { detayVar = true; dt.data.forEach(function (d) { if (tradfiMi(d)) tradfi[d.symbol] = true; }); }
} catch (e) { detayVar = false; }
var liste = evren(t.data, tradfi), taranan = liste.slice(0, AYAR.coinSayisi), sn = Math.floor(simdi / 1000);
var coinler = [], hatalar = [];
for (var i = 0; i < taranan.length; i++) {
var c = taranan[i], mumlar = {};
try {
for (var k of [['d', 'Day1', 86400, 120], ['h4', 'Hour4', 14400, 200]]) {
var j = await getJson('https://contract.mexc.com/api/v1/contract/kline/' + c.coin + '_USDT?interval=' + k[1] + '&start=' + (sn - k[2] * k[3]) + '&end=' + sn);
var d = j && j.data;
if (!d || !Array.isArray(d.time)) throw new Error('mum yok');
mumlar[k[0]] = d.time.map(function (x, n) { return { time: x, open: +d.open[n], high: +d.high[n], low: +d.low[n], close: +d.close[n] }; })
.filter(function (m) { return m.time + k[2] <= sn; });
}
var o = planUret(c.coin, mumlar, c.fiyat, isFinite(c.funding) ? c.funding : undefined, i < AYAR.shortIlk);
if (o.plan) { o.ozet = ozetYaz(o); o.kaynak = 'tarayici'; o.analizZamani = trZaman(simdi); o.cizim = { destek: o.plan.yon === 'long' ? [o.plan.giris] : [], direnc: o.plan.yon === 'short' ? [o.plan.giris] : [], trend: [] }; o.haberler = []; o.islemYok = ''; coinler.push(o); }
} catch (e) { hatalar.push(c.coin + ': ' + String(e.message || e).slice(0, 60)); }
}
if (taranan.length && hatalar.length > taranan.length / 2) throw new Error('MEXC mumları okunamadı: ' + hatalar.length + '/' + taranan.length);
return { surum: 1, zaman: simdi, analizZamani: trZaman(simdi), taranan: taranan.length, hacimListesi: detayVar ? liste.slice(0, AYAR.analizListesi).map(function (x) { return x.coin; }) : [], coinler: coinler, hatalar: hatalar,
elenenTradfi: detayVar ? Object.keys(tradfi).length : null };
}
module.exports = { AYAR: AYAR, tradfiMi: tradfiMi, ema: ema, trend: trend, planUret: planUret, evren: evren, trZaman: trZaman, tara: tara };
if (require.main === module) {
var fs = require('fs'), hedef = process.argv[2] || 'tarayici.json';
var bekle = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
var getJson = async function (url) {
for (var d = 0; d < 2; d++) {
await bekle(150);
try { var r = await fetch(url); if (r.ok) return await r.json(); } catch (e) { /* tekrar dene */ }
await bekle(1000);
}
throw new Error('MEXC erişilemedi');
};
tara(getJson).then(function (s) {
fs.writeFileSync(hedef, JSON.stringify(s));
console.log('Tarandı: ' + s.taranan + ' coin, plan: ' + s.coinler.length + ' (' + s.coinler.map(function (c) { return c.coin + ' ' + c.plan.yon; }).join(', ') + '), hata: ' + s.hatalar.length);
}).catch(function (e) { console.error('Tarama başarısız: ' + e.message); process.exit(1); });
}
};
__MODUL["trader-masasi/ajanlar.js"] = function (module, exports, require) {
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
function plan(ad, giris, stop, rr1, rr2, gerekce, ek) {
var mid = (giris[0] + giris[1]) / 2, risk = mid - stop, u = UCRET * mid;
if (!(risk > 0) || risk / mid > 0.12) return null; // stop %12'den uzaksa plan yok
var p = { trader: ad, yon: 'long', giris: [y(Math.min(giris[0], giris[1])), y(Math.max(giris[0], giris[1]))], stop: y(stop), tp1: y(mid + rr1 * (risk + u) + u), tp2: y(mid + rr2 * (risk + u) + u), gerekce: gerekce, rr: rr1 };
if (ek) Object.keys(ek).forEach(function (x) { p[x] = ek[x]; });
return p;
}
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
function gucLiderler(gunluk, btc, k, adet) {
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
function gunBasi(h1, k) { var g = Math.floor(h1[k].time / 86400), i = k; while (i > 0 && Math.floor(h1[i - 1].time / 86400) === g) i--; return i; }
function hacimOrt(m, k, n) { var s = 0; for (var i = k - n; i < k; i++) s += m[i].vol; return s / n; }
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
};
__MODUL["trader-masasi/profesor.js"] = function (module, exports, require) {
'use strict';
var AYAR = {
minRR: 1.5, maxAcik: 2, riskTavan: 10, riskIslem: 5, riskGercek: 5, gunlukZarar: 20, eskiDk: 75, shortKapali: true,
bekleEsik: 70, retEsik: 50, gozlemGun: 28, karneMin: 30
};
var KURAL = {
sema: 'eksik alan', eski: 'veri 75 dakikadan eski', plan: 'plan geçersiz (stop < giriş < hedef değil)', rr: 'komisyonlu R:R 1,5 altında',
short: 'short kapalı', ayniCoin: 'aynı coinde açık/bekleyen işlem ya da 24 saat içinde stop', havuz: 'havuz dolu (2 işlem / %10 risk)',
gunluk: 'günlük zarar sınırı dolu', lik: 'likidasyon stopun 2 katından yakın', gozlem: 'trader gözlem modunda', haber: 'coin hakkında ağır haber (Haberci, 24 saat)'
};
function sayi(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
function planGecerli(p) {
if (!p || !Array.isArray(p.giris) || p.giris.length !== 2 || !sayi(p.giris[0]) || !sayi(p.giris[1]) || !sayi(p.stop) || !sayi(p.tp1)) return false;
var alt = Math.min(p.giris[0], p.giris[1]), ust = Math.max(p.giris[0], p.giris[1]);
return p.yon === 'long' ? p.stop < alt && p.tp1 > ust : p.stop > ust && p.tp1 < alt;
}
function karar(s, d) {
var k = [];
if (!s || !s.trader || !s.coin || !s.giris) return ret('sema', k);
if (d.simdi - (s.veriZamani || 0) > AYAR.eskiDk * 60000) return ret('eski', k);
if (!planGecerli(s)) return ret('plan', k);
if (!(s.rr >= AYAR.minRR)) return ret('rr', k);
if (AYAR.shortKapali && s.yon === 'short') return ret('short', k, true);
if (d.haber && d.haber[s.coin] && d.haber[s.coin].bitis > d.simdi) return retMetin('haber', KURAL.haber + ': ' + String(d.haber[s.coin].neden).slice(0, 80), k);
if ((d.acik || []).some(function (p) { return p.coin === s.coin; }) || (d.sonStop && d.simdi - d.sonStop[s.coin] < 86400000)) return ret('ayniCoin', k);
var acikRisk = (d.acik || []).reduce(function (t, p) { return t + (p.riskYuzde || AYAR.riskIslem); }, 0);
if ((d.acik || []).length >= AYAR.maxAcik || acikRisk + AYAR.riskIslem > AYAR.riskTavan) return ret('havuz', k);
if (d.gunBaslangic > 0 && d.gunSonuc <= -d.gunBaslangic * AYAR.gunlukZarar / 100) return ret('gunluk', k);
var mid = (s.giris[0] + s.giris[1]) / 2, stopMes = Math.abs(mid - s.stop) / mid;
if (stopMes > 0.1) return ret('lik', k);
var puan = 100, n = [];
if (d.btcYon === 'asagi') { puan -= 30; n.push('BTC 1G aşağı (-30)'); }
var ayniYon = (d.acik || []).filter(function (p) { return p.yon === s.yon; }).length;
if (ayniYon) { puan -= 15; n.push('aynı yönde açık işlem (-15)'); }
var kr = d.karne && d.karne[s.trader];
if (kr && kr.n >= AYAR.karneMin && kr.toplamR < 0) { puan -= 20; n.push('traderın son 30 işlemi eksi (-20)'); }
if (d.funding && d.funding[s.coin] > 0.0005) { puan -= 15; n.push('funding aşırı (' + (d.funding[s.coin] * 100).toFixed(3) + '%, -15)'); }
if (d.atr && d.atr[s.coin] > 0 && Math.abs(mid - s.stop) < 0.5 * d.atr[s.coin]) { puan -= 20; n.push('stop ATR\'nin yarısından yakın, gürültü (-20)'); }
if (d.olay) { puan -= 25; n.push('önemli olay/haber penceresi' + (typeof d.olay === 'string' ? ': ' + d.olay : '') + ' (-25)'); }
if (d.fiyat && d.fiyat[s.coin] > 0 && Math.abs(d.fiyat[s.coin] / mid - 1) > 0.015) { puan -= 10; n.push('giriş fiyattan %1,5+ uzak (-10)'); }
if (d.hacimDusuk && d.hacimDusuk[s.coin]) { puan -= 10; n.push('hacim ortalamanın altında (-10)'); }
var kararStr = puan >= AYAR.bekleEsik ? 'onay' : puan >= AYAR.retEsik ? 'bekle' : 'ret';
var neden = kararStr === 'onay' ? 'Kurallar tamam, puan ' + puan + (n.length ? ' (' + n.join('; ') + ')' : '') + '. Onay.' : 'Puan ' + puan + ': ' + n.join('; ') + '. ' + (kararStr === 'bekle' ? 'Bekle.' : 'Ret.');
var gz = !!(d.gozlem && d.gozlem[s.trader]);
return { karar: kararStr, puan: puan, neden: neden + (gz ? ' (gözlem: kağıt karne)' : ''), kural: n, kagit: gz };
}
function ret(kod, k, kagit) { return { karar: 'ret', puan: 0, neden: KURAL[kod] + '.', kural: [kod], kagit: !!kagit }; }
function retMetin(kod, metin, k) { return { karar: 'ret', puan: 0, neden: metin + '.', kural: [kod], kagit: false }; }
module.exports = { AYAR: AYAR, KURAL: KURAL, karar: karar, planGecerli: planGecerli };
};
__MODUL["trader-masasi/emir.js"] = function (module, exports, require) {
'use strict';
var crypto = require('crypto');
var TABAN = 'https://api.mexc.com', OID_ON = 'prof';
var AYAR = { kalMin: 5, kalMax: 10, miniRiskYuzde: 6, miniTeminatYuzde: 50, acikTavan: 2 };
function imza(secret, metin) { return crypto.createHmac('sha256', secret).update(metin).digest('hex'); }
function yuvarla(x, adim) { adim = Number(adim) || 0; if (!(adim > 0)) return Number(Number(x).toPrecision(8)); return Number((Math.round(x / adim) * adim).toFixed(10)); }
function boyut(plan, fiyat, ozkaynak, riskYuzde, detay) {
var stopMes = (fiyat - plan.stop) / fiyat;
if (!(fiyat > 0) || !(stopMes > 0)) return { hata: 'stop fiyatın yanlış tarafında' };
if (plan.tp1 <= fiyat) return { hata: 'fiyat Hedef 1\'i geçmiş' };
if (!(ozkaynak > 0)) return { hata: 'özkaynak okunamadı' };
var maxKal = Math.min(AYAR.kalMax, Math.floor(1 / (2 * stopMes)));
if (maxKal < 1) return { hata: 'stop çok uzak' };
var cs = Number(detay && detay.contractSize), minVol = Number(detay && detay.minVol) || 1;
if (!(cs > 0)) return { hata: 'kontrat bilgisi yok' };
var riskUsdt = ozkaynak * riskYuzde / 100, notional = riskUsdt / stopMes;
var kal = Math.max(1, Math.min(maxKal, Math.max(AYAR.kalMin, Math.ceil(notional / ozkaynak))));
var vol = Math.floor(notional / (fiyat * cs));
if (vol < minVol) {
var deger = minVol * fiyat * cs, kalM = Math.max(1, Math.min(maxKal, AYAR.kalMax)), temM = deger / kalM, riskM = deger * stopMes;
var miniTavan = Math.max(AYAR.miniRiskYuzde, riskYuzde * 1.2);
if (riskM > ozkaynak * miniTavan / 100) return { hata: 'en küçük kontratın kaybı ' + riskM.toFixed(2) + ' USDT, özkaynağın %' + miniTavan.toFixed(1) + '\'ini aşıyor' };
if (temM > ozkaynak * AYAR.miniTeminatYuzde / 100) return { hata: 'en küçük kontratın teminatı ' + temM.toFixed(2) + ' USDT, özkaynağa sığmıyor' };
return { vol: minVol, kal: kalM, riskUsdt: riskM, teminat: temM, mini: true };
}
if (vol * fiyat * cs / kal > ozkaynak * 0.9) return { hata: 'teminat özkaynağı aşıyor' };
return { vol: vol, kal: kal, riskUsdt: vol * fiyat * cs * stopMes, teminat: vol * fiyat * cs / kal, mini: false };
}
function acGovde(sembol, fiyat, h, plan, detay, oid) {
var pu = detay && detay.priceUnit;
return { symbol: sembol, price: yuvarla(fiyat, pu), vol: h.vol, leverage: h.kal, side: 1, type: 1, openType: 1, stopLossPrice: yuvarla(plan.stop, pu), takeProfitPrice: yuvarla(plan.tp1, pu), externalOid: oid };
}
function kapatGovde(poz) {
var lng = Number(poz.positionType) === 1;
return { symbol: poz.symbol, price: 0, vol: Number(poz.holdVol), leverage: Number(poz.leverage), side: lng ? 4 : 2, type: 5, openType: Number(poz.openType) || 1, positionId: poz.positionId };
}
function oidUret(trader, coin, t) { return (OID_ON + trader.slice(0, 3) + coin + String(t)).replace(/[^A-Za-z0-9]/g, '').slice(0, 32); }
function bizim(x) { return typeof (x && x.externalOid) === 'string' && x.externalOid.indexOf(OID_ON) === 0; }
function istemci(key, secret, fetchFn) {
fetchFn = fetchFn || fetch;
if (!key || !secret) throw new Error('MEXC anahtarı yok');
async function istek(yontem, yol, param) {
var zaman = String(Date.now()), metin = '', url = TABAN + yol, sec = { method: yontem.toUpperCase(), headers: {} };
if (yontem === 'get') { metin = Object.keys(param || {}).sort().map(function (k) { return k + '=' + encodeURIComponent(param[k]); }).join('&'); if (metin) url += '?' + metin; }
else { metin = JSON.stringify(param || {}); sec.body = metin; sec.headers['Content-Type'] = 'application/json'; }
sec.headers.ApiKey = key; sec.headers['Request-Time'] = zaman; sec.headers.Signature = imza(secret, key + zaman + metin);
var r = await fetchFn(url, sec), j = null;
try { j = await r.json(); } catch (e) { throw new Error('MEXC yanıtı okunamadı (HTTP ' + r.status + ')'); }
if (!j || j.success !== true) throw new Error('MEXC hata ' + (j && j.code) + ': ' + (j && j.message || 'bilinmiyor'));
return j.data;
}
async function acik(yol) { var r = await fetchFn(TABAN + yol), j = await r.json(); if (!j || j.success !== true) throw new Error('MEXC açık veri hatası: ' + yol); return j.data; }
return {
hesap: async function () { var l = (await istek('get', '/api/v1/private/account/assets', {})) || [], u = l.filter(function (x) { return x.currency === 'USDT'; })[0] || {}; return { ozkaynak: Number(u.equity) || 0, kullanilabilir: Number(u.availableBalance) || 0 }; },
pozisyonlar: async function () { return (await istek('get', '/api/v1/private/position/open_positions', {})) || []; },
emirler: async function () { return (await istek('get', '/api/v1/private/order/list/open_orders', { page_num: 1, page_size: 50 })) || []; },
emirDurum: async function (sembol, oid) { try { return await istek('get', '/api/v1/private/order/external/' + sembol + '/' + oid, {}); } catch (e) { if (/2013|not exist|bulunamad/i.test(e.message)) return null; throw e; } },
detay: async function (sembol) { return acik('/api/v1/contract/detail?symbol=' + sembol); },
ac: async function (govde) { return istek('post', '/api/v1/private/order/create', govde); },
iptal: async function (orderId) { return istek('post', '/api/v1/private/order/cancel', [String(orderId)]); },
kapat: async function (poz) { return istek('post', '/api/v1/private/order/create', kapatGovde(poz)); },
stoplar: async function () { return (await istek('get', '/api/v1/private/stoporder/list/orders', { is_finished: 0, page_num: 1, page_size: 50 })) || []; },
stopIptal: async function (idler) { return istek('post', '/api/v1/private/stoporder/cancel', idler.map(function (x) { return { stopPlanOrderId: x }; })); }
};
}
async function telegram(token, chat, metin, fetchFn) {
if (!token || !chat) return false;
try { var r = await (fetchFn || fetch)('https://api.telegram.org/bot' + token + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: metin }) }); return r.ok; } catch (e) { return false; }
}
module.exports = { AYAR: AYAR, OID_ON: OID_ON, imza: imza, yuvarla: yuvarla, boyut: boyut, acGovde: acGovde, kapatGovde: kapatGovde, oidUret: oidUret, bizim: bizim, istemci: istemci, telegram: telegram };
};
__MODUL["trader-masasi/haber.js"] = function (module, exports, require) {
'use strict';
var TAKVIM = [
{ ad: 'ABD ara seçimi', t: '2026-11-03T23:00:00Z', etki: 'secim' },
{ ad: 'ABD istihdam + işsizlik (NFP)', t: '2026-11-06T13:30:00Z', etki: 'yuksek' },
{ ad: 'ABD TÜFE (CPI)', t: '2026-11-10T13:30:00Z', etki: 'yuksek' },
{ ad: 'ABD istihdam + işsizlik (NFP)', t: '2026-12-04T13:30:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2026-12-09T19:00:00Z', etki: 'yuksek' },
{ ad: 'ABD TÜFE (CPI)', t: '2026-12-10T13:30:00Z', etki: 'yuksek' },
{ ad: 'ABD TÜFE (CPI)', t: '2027-01-13T13:30:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-01-27T19:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-03-17T18:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-04-28T18:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-06-09T18:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-07-28T18:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-09-15T18:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-10-27T18:00:00Z', etki: 'yuksek' },
{ ad: 'FOMC faiz kararı', t: '2027-12-08T19:00:00Z', etki: 'yuksek' }
];
var PENCERE = { yuksek: [2 * 3600000, 2 * 3600000], secim: [12 * 3600000, 24 * 3600000] };
var KAYNAK = [
{ ad: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/' },
{ ad: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
{ ad: 'Decrypt', url: 'https://decrypt.co/feed' }
];
var AGIR = /\b(hack(s|ed|er)?|exploit(s|ed)?|drain(s|ed)?|delist(s|ed|ing)?|halt(s|ed)?|suspend(s|ed)?|lawsuit|sues|sued|charged|indict(s|ed|ment)?|bankrupt(cy)?|insolven(t|cy)|rug ?pull|frozen|freeze[sd]?|outage|depeg(s|ged)?|security breach|stolen|unlocks?)\b/i;
var AGIR_ZAYIF = /\b(halt(s|ed)?|suspend(s|ed)?|frozen|freeze[sd]?|outage)\b/i, BAGLAM = /\b(network|chain|blockchain|mainnet|trading|withdrawals?|deposits?|bridge|validators?|protocol|exchange|wallet|node|block production)\b/i;
function agirMi(b) { if (!AGIR.test(b)) return false; var kalan = b.replace(AGIR_ZAYIF, ''); return AGIR.test(kalan) || BAGLAM.test(b); }
var PIYASA = /\b(crash(es|ed)?|plunge[sd]?|liquidations?|bans?|banned|tariffs?|war|sanctions?|sell-?off|rout|black swan|emergency|collapse[sd]?|defaults?)\b/i;
var ISIM = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', XRP: 'ripple|xrp', BNB: 'binance coin|bnb', DOGE: 'dogecoin', ADA: 'cardano', AVAX: 'avalanche', LINK: 'chainlink', DOT: 'polkadot', TRX: 'tron', TON: 'toncoin', SUI: 'sui', APT: 'aptos', ARB: 'arbitrum', OP: 'optimism', LTC: 'litecoin', BCH: 'bitcoin cash', NEAR: 'near protocol', UNI: 'uniswap', AAVE: 'aave', PEPE: 'pepe', WIF: 'dogwifhat', SHIB: 'shiba', ATOM: 'cosmos', FIL: 'filecoin', INJ: 'injective', TIA: 'celestia', SEI: 'sei network', HYPE: 'hyperliquid', ZEC: 'zcash', XLM: 'stellar', HBAR: 'hedera', ONDO: 'ondo', ENA: 'ethena', TAO: 'bittensor', WLD: 'worldcoin', ZRO: 'layerzero', LIT: 'litentry', FLUID: 'fluid', QNT: 'quant', BEAT: 'beat' };
function temiz(s) { return String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim(); }
function rssAyristir(xml) {
var out = [], re = /<(item|entry)\b[\s\S]*?<\/\1>/gi, m;
while ((m = re.exec(xml))) {
var b = m[0], t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(b), d = /<(pubDate|published|updated|dc:date)[^>]*>([\s\S]*?)<\/\1>/i.exec(b), l = /<link[^>]*>([\s\S]*?)<\/link>|<link[^>]*href="([^"]+)"/i.exec(b);
var z = d ? Date.parse(temiz(d[2])) : NaN;
if (t) out.push({ baslik: temiz(t[1]), zaman: isFinite(z) ? z : null, link: l ? temiz(l[1] || l[2]) : '' });
}
return out;
}
function coinGeciyor(coin, baslik) {
if (new RegExp('(^|[^A-Z0-9$])\\$?' + coin + '([^A-Z0-9]|$)').test(baslik)) return true;
var ad = ISIM[coin]; return !!ad && new RegExp('\\b(' + ad + ')\\b', 'i').test(baslik);
}
function takvim(simdi, liste) {
liste = liste || TAKVIM;
var aktif = null, yakin = [];
liste.forEach(function (e) {
var t = Date.parse(e.t), p = PENCERE[e.etki] || PENCERE.yuksek;
if (simdi >= t - p[0] && simdi <= t + p[1]) { if (!aktif || t < Date.parse(aktif.t)) aktif = { ad: e.ad, t: e.t, bitis: t + p[1] }; }
else if (t > simdi && t - simdi <= 48 * 3600000) yakin.push({ ad: e.ad, t: e.t });
});
return { aktif: aktif, yakin: yakin.sort(function (a, b) { return Date.parse(a.t) - Date.parse(b.t); }).slice(0, 3) };
}
function degerlendir(basliklar, coinler, simdi, onceki) {
var coinBayrak = {}, eskiBayrak = (onceki && onceki.coinler) || {}, ilgili = [], piyasaSay = 0;
Object.keys(eskiBayrak).forEach(function (c) { coinBayrak[c] = eskiBayrak[c]; });
Object.keys(coinBayrak).forEach(function (c) { if (coinBayrak[c].bitis <= simdi || !agirMi(coinBayrak[c].neden || '')) delete coinBayrak[c]; });
basliklar.forEach(function (h) {
if (h.zaman && simdi - h.zaman > 12 * 3600000) return;
var agir = agirMi(h.baslik), piy = PIYASA.test(h.baslik), vuran = [];
if (agir) coinler.forEach(function (c) { if (coinGeciyor(c, h.baslik)) { vuran.push(c); if (!coinBayrak[c] || coinBayrak[c].bitis < simdi + 24 * 3600000) coinBayrak[c] = { neden: h.baslik.slice(0, 120), bitis: (h.zaman || simdi) + 24 * 3600000, kaynak: h.kaynak }; } });
if (piy && (!h.zaman || simdi - h.zaman <= 6 * 3600000)) piyasaSay++;
if (agir || piy) ilgili.push({ baslik: h.baslik.slice(0, 140), zaman: h.zaman, kaynak: h.kaynak, coin: vuran, link: h.link });
});
var piyasa = null;
if (piyasaSay >= 3) piyasa = { neden: piyasaSay + ' ağır piyasa başlığı (6 saat)', bitis: simdi + 4 * 3600000 };
else if (onceki && onceki.piyasa && onceki.piyasa.bitis > simdi) piyasa = onceki.piyasa;
ilgili.sort(function (a, b) { return (b.zaman || 0) - (a.zaman || 0); });
return { coinler: coinBayrak, piyasa: piyasa, basliklar: ilgili.slice(0, 8), piyasaSay: piyasaSay };
}
async function haberci(getText, coinler, onceki, simdi) {
simdi = simdi || Date.now();
var hepsi = [], kaynaklar = [], hatalar = [];
for (var i = 0; getText && i < KAYNAK.length; i++) {
try { var x = await getText(KAYNAK[i].url), l = rssAyristir(x); l.forEach(function (h) { h.kaynak = KAYNAK[i].ad; }); hepsi = hepsi.concat(l); kaynaklar.push(KAYNAK[i].ad + ' ' + l.length); }
catch (e) { hatalar.push(KAYNAK[i].ad + ': ' + String(e.message || e).slice(0, 40)); }
}
var tk = takvim(simdi), dg = degerlendir(hepsi, coinler, simdi, onceki);
var olay = tk.aktif ? { neden: tk.aktif.ad, bitis: tk.aktif.bitis, tur: 'takvim' } : dg.piyasa ? { neden: dg.piyasa.neden, bitis: dg.piyasa.bitis, tur: 'haber' } : null;
return { zaman: simdi, olay: olay, takvim: tk.yakin, coinler: dg.coinler, basliklar: dg.basliklar, kaynaklar: kaynaklar, okunan: hepsi.length, hatalar: hatalar };
}
module.exports = { agirMi: agirMi, TAKVIM: TAKVIM, KAYNAK: KAYNAK, rssAyristir: rssAyristir, coinGeciyor: coinGeciyor, takvim: takvim, degerlendir: degerlendir, haberci: haberci };
};
__MODUL["trader-masasi/izle.js"] = function (module, exports, require) {
'use strict';
var A = require('./ajanlar.js'), P = require('./profesor.js'), E = require('./emir.js'), Hb = require('./haber.js'), T = require('../tarayici/tara.js'), H = require('../hesap.js');
var S1 = 3600, S4 = 14400, SG = 86400, MAX_KAPALI = 300, MAX_KARAR = 60, GOZLEM_GUN = 28;
var CANLI = { kirilim: true, guc: true, acilis: true, vwap: true, sikisma: true };
var TRADER = { dkc: { tf: '4S', adim: S4 }, kirilim: { tf: '4S', adim: S4 }, trend: { tf: '1G', adim: SG }, funding: { tf: '1S', adim: S1 }, guc: { tf: '4S', adim: S4 }, dip: { tf: '4S', adim: S4 }, acilis: { tf: '1S', adim: S1 }, vwap: { tf: '1S', adim: S1 }, sikisma: { tf: '1S', adim: S1 } };
var DKC_URL = 'https://raw.githubusercontent.com/dkcburak/kripto-kokpit/tarayici-veri/tarayici.json';
function bos() { return { surum: 2, mod: 'kagit', baslangic: Date.now(), acik: [], kapali: [], kararlar: [], sonMum: {}, gorulen: {}, sonStop: {} }; }
function y(x) { return Number(Number(x).toPrecision(6)); }
function trGun(ms) { return new Date(ms + 3 * 3600000).toISOString().slice(0, 10); }
function kapanmis(d, adim, sn) {
if (!d || !Array.isArray(d.time)) return null;
return d.time.map(function (x, n) { return { time: x, open: +d.open[n], high: +d.high[n], low: +d.low[n], close: +d.close[n], vol: +d.vol[n] }; }).filter(function (m) { return m.time + adim <= sn; });
}
function karne(kapali, trader) {
var k = kapali.filter(function (x) { return x.trader === trader && x.neden !== 'dolmadı' && x.neden !== 'iptal'; }), s30 = k.slice(-30);
function oz(l) { var t = 0, kz = 0; l.forEach(function (x) { t += x.r; if (x.r > 0) kz++; }); return { n: l.length, toplamR: +t.toFixed(2), isabet: l.length ? Math.round(kz / l.length * 100) : 0 }; }
return { hepsi: oz(k), son30: oz(s30) };
}
function profKarne(kararlar, kapali, simdi) {
var o = { onay: 0, ret: 0, bekle: 0 }, bugun = trGun(simdi || Date.now());
kararlar.forEach(function (k) { if (trGun(k.zaman) === bugun) o[k.karar] = (o[k.karar] || 0) + 1; });
var ret = kapali.filter(function (x) { return x.sanal; }), retDogru = ret.filter(function (x) { return x.r <= 0; }).length;
o.retIsabet = ret.length ? Math.round(retDogru / ret.length * 100) : null; o.retOrnek = ret.length;
return o;
}
function ilerletAcik(durum, coin, trader, mumlar, kapaliEkle) {
durum.acik = durum.acik.filter(function (p) {
if (p.coin !== coin || p.trader !== trader) return true;
for (var i = 0; i < mumlar.length; i++) {
var m = mumlar[i];
if (m.time <= (p.sonKontrol || 0)) continue;
if (!p.dolum) {
if (m.time < p.t) continue;
p.sonKontrol = m.time; p.bekleme = (p.bekleme || 0) + 1;
var ust = Math.max(p.planGiris[0], p.planGiris[1]);
if (!p.canli && m.low <= ust) { p.dolum = Math.min(m.open, ust); p.giris = p.dolum; p.stop0 = p.stop; if (p.giris <= p.stop) { kapaliEkle(p, { r: 0, neden: 'iptal' }, m); return false; } continue; }
if (p.bekleme >= 12) { kapaliEkle(p, { r: 0, neden: 'dolmadı' }, m); return false; }
continue;
}
p.sonKontrol = m.time;
var s = A.ilerlet(p, m);
if (s) { kapaliEkle(p, s, m); return false; }
}
return true;
});
}
async function borsaEsitle(durum, borsa, hatalar, kapaliEkle, fiyat) {
var b = { mod: borsa.mod, zaman: Date.now() };
var h = await borsa.c.hesap(); b.ozkaynak = h.ozkaynak; b.kullanilabilir = h.kullanilabilir;
var poz = await borsa.c.pozisyonlar(), em = await borsa.c.emirler();
b.pozisyonlar = poz.map(function (x) { return { sembol: x.symbol, yon: Number(x.positionType) === 1 ? 'long' : 'short', adet: Number(x.holdVol), giris: Number(x.holdAvgPrice), kal: Number(x.leverage), bizim: false }; });
b.emirler = em.map(function (x) { return { sembol: x.symbol, fiyat: Number(x.price), adet: Number(x.vol), bizim: E.bizim(x), orderId: x.orderId ? String(x.orderId) : null, externalOid: x.externalOid || null }; });
var sem = {}; poz.forEach(function (x) { if (Number(x.positionType) === 1) sem[x.symbol] = x; });
var emOid = {}; em.forEach(function (x) { if (x.externalOid) emOid[x.externalOid] = x; });
for (var i = 0; i < durum.acik.length; i++) {
var p = durum.acik[i]; if (!p.canli) continue;
b.pozisyonlar.forEach(function (x) { if (x.sembol === p.coin + '_USDT' && x.yon === 'long') x.bizim = true; });
if (!p.emirId && p.oid && emOid[p.oid] && emOid[p.oid].orderId) p.emirId = String(emOid[p.oid].orderId);
try {
if (!p.dolum) {
var o = await borsa.c.emirDurum(p.coin + '_USDT', p.oid), st = o ? Number(o.state) : 0;
if (o && !p.emirId && o.orderId) p.emirId = String(o.orderId);
if (st === 3 || (o && Number(o.dealVol) > 0 && st === 4)) {
p.dolum = Number(o.dealAvgPrice) || p.emirFiyat; p.giris = p.dolum; p.stop0 = p.stop; p.vol = Number(o.dealVol) || p.vol;
p.sonKontrol = Math.floor(Date.now() / 1000);
if (borsa.bildir) borsa.bildir('Dolum: ' + p.coin + ' ' + p.vol + ' kontrat @ ' + p.giris + ' (' + p.trader + ')');
}
else if (st === 4 || st === 5 || (!o && p.emirZaman && Date.now() - p.emirZaman > 600000)) { p.borsaKapandi = 'iptal'; }
} else if (!sem[p.coin + '_USDT']) {
p.borsaYok = (p.borsaYok || 0) + 1;
} else {
p.borsaYok = 0;
}
} catch (e) { hatalar.push('borsa ' + p.coin + ': ' + String(e.message || e).slice(0, 60)); }
}
durum.acik = durum.acik.filter(function (p) {
if (p.borsaKapandi === 'iptal') { durum.kapali.push({ coin: p.coin, trader: p.trader, t: p.t, bitis: Math.floor(Date.now() / 1000), giris: null, stop: p.stop, r: 0, neden: 'iptal', sanal: false, gozlem: false, canli: true }); return false; }
return true;
});
return b;
}
async function izle(getJson, onceki, simdi, borsa, getText, getJsonBatch) {
simdi = simdi || Date.now();
var durum = onceki && Array.isArray(onceki.acik) ? onceki : bos();
durum.sonMum = durum.sonMum || {}; durum.gorulen = durum.gorulen || {}; durum.sonStop = durum.sonStop || {}; durum.kararlar = durum.kararlar || [];
var sn = Math.floor(simdi / 1000), hatalar = [], adaylar = [];
var t = await getJson('https://contract.mexc.com/api/v1/contract/ticker');
if (!t || !t.success || !Array.isArray(t.data)) throw new Error('MEXC ticker yanıtı beklenmedik');
var tradfi = {};
try { var dt = await getJson('https://contract.mexc.com/api/v1/contract/detail'); if (dt && dt.success) dt.data.forEach(function (d) { if (T.tradfiMi(d)) tradfi[d.symbol] = true; }); } catch (e) { /* devam */ }
var evren = T.evren(t.data, tradfi).slice(0, T.AYAR.coinSayisi), fiyat = {}, fund = {}, liste = evren.map(function (x) { fiyat[x.coin] = x.fiyat; fund[x.coin] = x.funding; return x.coin; });
if (liste.indexOf('BTC') < 0) liste.unshift('BTC');
durum.acik.forEach(function (x) { if (liste.indexOf(x.coin) < 0) liste.push(x.coin); });
var V = {}, gunluk = {}, isler = [];
function kapaliEkle(p, s, m) {
durum.kapali.push({ coin: p.coin, trader: p.trader, t: p.t, bitis: m.time, giris: p.giris, stop: p.stop0, r: Math.round(s.r * 100) / 100, neden: s.neden, sanal: !!p.sanal, gozlem: !!p.gozlem, canli: !!p.canli, vol: p.vol });
if (s.neden === 'stop' && !p.sanal) durum.sonStop[p.coin] = m.time * 1000;
if (p.canli) isler.push({ tip: p.dolum ? 'kapat' : 'iptal', coin: p.coin, emirId: p.emirId, neden: s.neden, r: s.r });
}
var durumBorsa = null;
if (borsa && borsa.c) { try { durumBorsa = await borsaEsitle(durum, borsa, hatalar, kapaliEkle, fiyat); } catch (e) { hatalar.push('borsa: ' + String(e.message || e).slice(0, 60)); borsa = null; } }
// Toplu (paralel) kline + funding çekimi varsa 6 dk timeout riskini önler
var batchMap = {};
if (typeof getJsonBatch === 'function' && liste.length) {
var urls = [];
liste.forEach(function (coin) {
urls.push('https://contract.mexc.com/api/v1/contract/kline/' + coin + '_USDT?interval=Hour4&start=' + (sn - S4 * 80) + '&end=' + sn);
urls.push('https://contract.mexc.com/api/v1/contract/kline/' + coin + '_USDT?interval=Day1&start=' + (sn - SG * 270) + '&end=' + sn);
urls.push('https://contract.mexc.com/api/v1/contract/kline/' + coin + '_USDT?interval=Min60&start=' + (sn - S1 * 150) + '&end=' + sn);
urls.push('https://contract.mexc.com/api/v1/contract/funding_rate/history?symbol=' + coin + '_USDT&page_num=1&page_size=3');
});
try { batchMap = (await getJsonBatch(urls)) || {}; } catch (e) { batchMap = {}; }
}
async function alJson(u) { return batchMap[u] !== undefined ? batchMap[u] : await getJson(u); }
for (var i = 0; i < liste.length; i++) {
var coin = liste[i];
try {
var uH4 = 'https://contract.mexc.com/api/v1/contract/kline/' + coin + '_USDT?interval=Hour4&start=' + (sn - S4 * 80) + '&end=' + sn;
var uD1 = 'https://contract.mexc.com/api/v1/contract/kline/' + coin + '_USDT?interval=Day1&start=' + (sn - SG * 270) + '&end=' + sn;
var uH1 = 'https://contract.mexc.com/api/v1/contract/kline/' + coin + '_USDT?interval=Min60&start=' + (sn - S1 * 150) + '&end=' + sn;
var uFn = 'https://contract.mexc.com/api/v1/contract/funding_rate/history?symbol=' + coin + '_USDT&page_num=1&page_size=3';
var h4 = kapanmis((await alJson(uH4)).data, S4, sn);
var d1 = kapanmis((await alJson(uD1)).data, SG, sn);
var h1 = kapanmis((await alJson(uH1)).data, S1, sn);
if (!h4 || h4.length < 30 || !d1 || d1.length < 60 || !h1 || h1.length < 30) throw new Error('az mum');
var fo = null;
try { var fj = await alJson(uFn); var fl = fj && fj.data && fj.data.resultList; if (Array.isArray(fl) && fl.length === 3) fo = (Number(fl[0].fundingRate) + Number(fl[1].fundingRate) + Number(fl[2].fundingRate)) / 3; } catch (e) { fo = fund[coin]; }
V[coin] = { h4: h4, d1: d1, h1: h1, fo: fo }; gunluk[coin] = d1;
if (!(fiyat[coin] > 0)) fiyat[coin] = h4[h4.length - 1].close;
ilerletAcik(durum, coin, 'kirilim', h4, kapaliEkle); ilerletAcik(durum, coin, 'guc', h4, kapaliEkle); ilerletAcik(durum, coin, 'dip', h4, kapaliEkle); ilerletAcik(durum, coin, 'dkc', h4, kapaliEkle);
ilerletAcik(durum, coin, 'trend', d1, kapaliEkle); ilerletAcik(durum, coin, 'funding', h1, kapaliEkle); ilerletAcik(durum, coin, 'acilis', h1, kapaliEkle); ilerletAcik(durum, coin, 'vwap', h1, kapaliEkle); ilerletAcik(durum, coin, 'sikisma', h1, kapaliEkle);
} catch (e) { hatalar.push(coin + ': ' + String(e.message || e).slice(0, 50)); }
}
if (liste.length && hatalar.length > liste.length / 2) throw new Error('MEXC mumları okunamadı: ' + hatalar.length + '/' + liste.length);
if (!V.BTC) throw new Error('BTC verisi yok');
durum.acik = durum.acik.filter(function (p) {
if (!(p.canli && p.dolum && p.borsaYok >= 2)) return true;
var f = fiyat[p.coin] || p.giris, u = A.UCRET * p.giris, r = Math.max(-1.2, Math.min(p.rr, ((f - p.giris) - u) / ((p.giris - p.stop0) + u)));
durum.kapali.push({ coin: p.coin, trader: p.trader, t: p.t, bitis: sn, giris: p.giris, stop: p.stop0, r: Math.round(r * 100) / 100, neden: 'borsa', sanal: false, gozlem: false, canli: true, vol: p.vol });
return false;
});
var btcYon = H.trendEma(V.BTC.d1.slice(-60)), btcK = V.BTC.d1.length - 1;
var hiza = {}; Object.keys(gunluk).forEach(function (c) { var m = {}; gunluk[c].forEach(function (x) { m[x.time] = x; }); hiza[c] = V.BTC.d1.map(function (b) { return m[b.time] || null; }); });
var liderler = A.gucLiderler(hiza, V.BTC.d1, btcK, 5);
Object.keys(V).forEach(function (coin) {
var v = V[coin], sm = durum.sonMum[coin] || {};
function yeni(ad, mumlar, adim, fn) {
var son = sm[ad] || (mumlar[mumlar.length - 1].time - adim);
for (var k = 0; k < mumlar.length; k++) {
if (mumlar[k].time <= son) continue;
var p = fn(k); if (p) adaylar.push({ trader: ad, coin: coin, plan: p, tetik: mumlar[k].time, t: mumlar[k].time + adim, zaman: (mumlar[k].time + adim) * 1000 });
}
sm[ad] = mumlar[mumlar.length - 1].time;
}
yeni('kirilim', v.h4, S4, function (k) { return A.kirilim(v.h4, k); });
yeni('trend', v.d1, SG, function (k) { return A.trend(v.d1, k); });
yeni('funding', v.h1, S1, function (k) { var hi = v.h4.length; return A.funding(v.h1, k, v.fo, A.ema(v.h4.slice(Math.max(0, hi - 60), hi).map(function (x) { return x.close; }), 20)); });
if (liderler.indexOf(coin) >= 0) yeni('guc', v.h4, S4, function (k) { return A.guc(v.h4, k); });
yeni('dip', v.h4, S4, function (k) { return A.dip(v.h4, k); });
yeni('acilis', v.h1, S1, function (k) { return A.acilis(v.h1, k); });
yeni('vwap', v.h1, S1, function (k) { return A.vwap(v.h1, k); });
yeni('sikisma', v.h1, S1, function (k) { return A.sikisma(v.h1, k); });
durum.sonMum[coin] = sm;
});
try {
var dj = await getJson(DKC_URL + '?t=' + sn);
if (dj && Array.isArray(dj.coinler) && simdi - dj.zaman < 2 * 3600000) dj.coinler.forEach(function (c) {
var id = 'dkc-' + c.coin + '-' + c.analizZamani; if (durum.gorulen[id] || !c.plan || !V[c.coin]) return;
durum.gorulen[id] = simdi; var p = c.plan, mid = (p.giris[0] + p.giris[1]) / 2;
adaylar.push({ trader: 'dkc', coin: c.coin, plan: { trader: 'dkc', yon: p.yon, giris: p.giris, stop: p.stop, tp1: p.tp1, tp2: p.tp2, rr: T.AYAR.tp1R, tutma: 12, tf: '4S', gerekce: c.ozet || 'dKc tarayıcı planı' }, tetik: V[c.coin].h4[V[c.coin].h4.length - 1].time, t: V[c.coin].h4[V[c.coin].h4.length - 1].time + S4, zaman: simdi, mid: mid });
});
} catch (e) { hatalar.push('dKc: ' + String(e.message || e).slice(0, 50)); }
var gozlem = {}; ['trend', 'funding'].forEach(function (a) { gozlem[a] = simdi - (durum.baslangic || simdi) < GOZLEM_GUN * 86400000; });
var ELENDI = { funding: 'geriye dönük testte avantaj yok (TRAIN -5R)' };
Object.keys(ELENDI).forEach(function (a) { gozlem[a] = true; });
['dip'].forEach(function (a) { gozlem[a] = true; });
Object.keys(durum.gorulen).forEach(function (id) { if (simdi - durum.gorulen[id] > 3 * 86400000) delete durum.gorulen[id]; });
try { durum.haber = await Hb.haberci(getText || null, liste, durum.haber, simdi); (durum.haber.hatalar || []).forEach(function (h) { hatalar.push('haberci ' + h); }); }
catch (e) { hatalar.push('haberci: ' + String(e.message || e).slice(0, 50)); }
var olayAktif = durum.haber && durum.haber.olay && durum.haber.olay.bitis > simdi ? durum.haber.olay.neden : false, haberCoin = (durum.haber && durum.haber.coinler) || {};
var kr = {}; Object.keys(TRADER).forEach(function (a) { kr[a] = karne(durum.kapali, a).son30; });
var aktifRisk = (borsa && borsa.risk > 0) ? borsa.risk : P.AYAR.riskGercek;
var gun = durum.kapali.filter(function (x) { return !x.sanal && !x.gozlem && x.bitis * 1000 > simdi - 86400000; }).reduce(function (s, x) { return s + x.r; }, 0);
var gunCanli = durum.kapali.filter(function (x) { return x.canli && x.bitis * 1000 > simdi - 86400000; }).reduce(function (s, x) { return s + x.r; }, 0);
var gunEtkin = (borsa && borsa.mod === 'acik') ? gunCanli : gun;
adaylar.sort(function (a, b) { return a.zaman - b.zaman; }).forEach(function (c) {
var p = c.plan, s = { trader: c.trader, coin: c.coin, yon: p.yon, giris: p.giris, stop: p.stop, tp1: p.tp1, rr: p.rr, veriZamani: Math.min(simdi, c.zaman) };
var havuz = durum.acik.filter(function (x) { return !x.sanal && !x.gozlem; });
var d = { simdi: simdi, acik: gozlem[c.trader] ? [] : havuz, sonStop: durum.sonStop, gunSonuc: gunEtkin * aktifRisk, gunBaslangic: 100, karne: kr, gozlem: gozlem, btcYon: btcYon, funding: fund, fiyat: fiyat, atr: {}, olay: olayAktif, haber: haberCoin };
d.atr[c.coin] = A.atr(V[c.coin].h4, V[c.coin].h4.length - 1, 14);
var k = P.karar(s, d);
durum.kararlar.push({ id: c.trader + '-' + c.coin + '-' + c.tetik, zaman: c.zaman, trader: c.trader, coin: c.coin, yon: p.yon, giris: p.giris, stop: p.stop, tp1: p.tp1, tp2: p.tp2, rr: p.rr, tf: p.tf, gerekce: p.gerekce, karar: k.karar, puan: k.puan, neden: k.neden, gozlem: !!gozlem[c.trader] });
if (p.yon !== 'long') return; // short yalnız kayıt
var poz = { coin: c.coin, trader: c.trader, t: c.t, tetik: c.tetik, stop: p.stop, tp1: p.tp1, tp2: p.tp2, rr: p.rr, tutma: p.tutma, say: 0, takipAtr: p.takipAtr, atr: p.atr, planGiris: p.giris, yon: 'long', zaman: c.zaman, karar: k.karar, sanal: k.karar !== 'onay', gozlem: !!gozlem[c.trader], riskYuzde: aktifRisk };
if (durum.acik.some(function (x) { return x.coin === c.coin && x.trader === c.trader; })) return;
if (!poz.sanal && !poz.gozlem && CANLI[c.trader] && borsa && durumBorsa) poz.borsaIstek = true; // aşağıda sırayla gönderilir
durum.acik.push(poz);
});
durum.kuru = [];
for (var qi = 0; qi < durum.acik.length; qi++) {
var q = durum.acik[qi]; if (!q.borsaIstek) continue; delete q.borsaIstek;
var sembol = q.coin + '_USDT', not = null;
try {
if (durum.kilit) not = 'kilit: acil durdurma açık, yeni emir yok';
else if (durumBorsa.pozisyonlar.some(function (x) { return x.sembol === sembol; }) || durumBorsa.emirler.some(function (x) { return x.sembol === sembol; })) not = 'borsada bu coinde işlem/emir var';
else if (durumBorsa.pozisyonlar.length + durumBorsa.emirler.length >= P.AYAR.maxAcik) not = 'borsada açık işlem sınırı dolu (' + P.AYAR.maxAcik + ')';
else if (gunEtkin * aktifRisk <= -P.AYAR.gunlukZarar) not = 'günlük zarar sınırı (-%' + P.AYAR.gunlukZarar + ')';
if (!not) {
var dt = await borsa.c.detay(sembol), limit = Math.max(q.planGiris[0], q.planGiris[1]);
var hb = E.boyut({ stop: q.stop, tp1: q.tp1 }, limit, durumBorsa.ozkaynak, aktifRisk, dt);
if (hb.hata) not = hb.hata;
else {
var oid = E.oidUret(q.trader, q.coin, q.tetik), govde = E.acGovde(sembol, limit, hb, q, dt, oid);
var ozet = q.coin + ' LONG ' + govde.vol + ' kontrat @ ' + govde.price + ' · ' + govde.leverage + 'x · stop ' + govde.stopLossPrice + ' · TP1 ' + govde.takeProfitPrice + ' · risk ' + hb.riskUsdt.toFixed(2) + ' USDT (' + q.trader + ')';
if (borsa.mod === 'acik') {
var no = await borsa.c.ac(govde);
var emirId = (no && typeof no === 'object') ? (no.orderId || no.id || null) : (no != null ? String(no) : null);
q.canli = true; q.oid = oid; q.emirId = emirId; q.emirFiyat = govde.price; q.vol = govde.vol; q.kal = govde.leverage; q.emirZaman = Date.now();
durumBorsa.emirler.push({ sembol: sembol, fiyat: govde.price, adet: govde.vol, bizim: true, orderId: emirId, externalOid: oid });
if (borsa.bildir) borsa.bildir('Emir verildi: ' + ozet);
} else durum.kuru.push({ zaman: simdi, metin: 'KURU (gönderilmedi): ' + ozet });
}
}
} catch (e) { not = String(e.message || e).slice(0, 80); }
if (not) { q.borsaNot = not; hatalar.push('emir ' + q.coin + ': ' + not); if (borsa.bildir && borsa.mod === 'acik') borsa.bildir(q.coin + ' emri verilmedi: ' + not); }
}
for (var ii = 0; ii < isler.length && borsa && durumBorsa; ii++) {
var is_ = isler[ii];
try {
if (is_.tip === 'iptal' && is_.emirId) { await borsa.c.iptal(is_.emirId); if (borsa.bildir) borsa.bildir(is_.coin + ' emri dolmadı, iptal edildi.'); }
else if (is_.tip === 'kapat') {
var pz = (await borsa.c.pozisyonlar()).filter(function (x) { return x.symbol === is_.coin + '_USDT' && Number(x.positionType) === 1; })[0];
if (pz) {
await borsa.c.kapat(pz);
try {
var stKalan = (await borsa.c.stoplar()).filter(function (s) { return s.symbol === is_.coin + '_USDT' && (s.positionType == null || Number(s.positionType) === 1); });
if (stKalan.length) await borsa.c.stopIptal(stKalan.map(function (s) { return s.id; }));
} catch (ex) { hatalar.push('stop temizle ' + is_.coin + ': ' + String(ex.message || ex).slice(0, 40)); }
if (borsa.bildir) borsa.bildir(is_.coin + ' pozisyonu kapatıldı (' + is_.neden + ', ' + (is_.r > 0 ? '+' : '') + is_.r.toFixed(2) + 'R).');
}
else if (borsa.bildir) borsa.bildir(is_.coin + ' kağıtta kapandı (' + is_.neden + ', ' + (is_.r > 0 ? '+' : '') + is_.r.toFixed(2) + 'R); borsada zaten kapalı.');
}
} catch (e) { hatalar.push('borsa ' + is_.tip + ' ' + is_.coin + ': ' + String(e.message || e).slice(0, 60)); if (borsa.bildir) borsa.bildir('⚠️ ' + is_.coin + ' ' + is_.tip + ' başarısız: ' + e.message + ' — MEXC\'i kontrol edin.'); }
}
if (durum.kararlar.length > MAX_KARAR) durum.kararlar = durum.kararlar.slice(-MAX_KARAR);
if (durum.kapali.length > MAX_KAPALI) durum.kapali = durum.kapali.slice(-MAX_KAPALI);
var ajanlar = {};
Object.keys(TRADER).forEach(function (a) {
var ac = durum.acik.filter(function (x) { return x.trader === a && !x.sanal; });
ajanlar[a] = { tf: TRADER[a].tf, karne: karne(durum.kapali, a), gozlem: !!gozlem[a], elendi: ELENDI[a] || null, canli: !!CANLI[a], acik: ac.map(function (x) { return { coin: x.coin, giris: x.giris || null, stop: x.stop, tp1: x.tp1, canli: !!x.canli, r: x.giris && (x.giris - x.stop0) > 0 && fiyat[x.coin] > 0 ? y((fiyat[x.coin] - x.giris) / (x.giris - x.stop0)) : null }; }), durum: ac.length ? 'pozisyonda' : 'tariyor' };
});
var onayli = durum.acik.filter(function (x) { return !x.sanal; }).sort(function (a, b) { return b.zaman - a.zaman; }).map(function (x) {
var vv = V[x.coin], xtf = TRADER[x.trader] && TRADER[x.trader].tf;
var m = !vv ? [] : xtf === '1G' ? vv.d1 : xtf === '1S' ? vv.h1 : vv.h4;
return { coin: x.coin, trader: x.trader, tf: xtf || '4S', yon: 'long', canli: !!x.canli, vol: x.vol || null, kal: x.kal || null, not: x.borsaNot || null, giris: x.planGiris, dolum: x.giris || null, stop: x.stop, stop0: x.stop0 || x.stop, tp1: x.tp1, tp2: x.tp2, rr: x.rr, zaman: x.zaman, tetik: x.tetik, gozlem: x.gozlem, fiyat: fiyat[x.coin], mumlar: m.slice(-60).map(function (q) { return [q.time, y(q.open), y(q.high), y(q.low), y(q.close)]; }) };
});
durum.zaman = simdi; durum.hatalar = hatalar; durum.taranan = liste.length; durum.btcYon = btcYon; durum.liderler = liderler; durum.mod = borsa ? borsa.mod : 'kagit'; durum.borsa = durumBorsa; durum.canli = Object.keys(CANLI);
var hb = durum.haber || {};
var havuzAcik = durum.acik.filter(function (x) { return !x.sanal && !x.gozlem; });
var havuzRisk = havuzAcik.reduce(function (t, x) { return t + (x.riskYuzde || aktifRisk); }, 0);
durum.ozet = { ajanlar: ajanlar, haberci: { olay: olayAktif ? { neden: olayAktif, bitis: hb.olay.bitis, tur: hb.olay.tur } : null, takvim: hb.takvim || [], coinler: Object.keys(haberCoin).filter(function (c) { return haberCoin[c].bitis > simdi; }).map(function (c) { return { coin: c, neden: haberCoin[c].neden, bitis: haberCoin[c].bitis }; }), basliklar: (hb.basliklar || []).slice(0, 5), kaynaklar: hb.kaynaklar || [], okunan: hb.okunan || 0 }, profesor: profKarne(durum.kararlar, durum.kapali, simdi), havuz: { acik: havuzAcik.length, maxAcik: P.AYAR.maxAcik, risk: y(havuzRisk), riskTavan: P.AYAR.riskTavan, gun: y(gunEtkin), riskIslem: aktifRisk, gunlukZarar: P.AYAR.gunlukZarar }, onayli: onayli };
return durum;
}
module.exports = { izle: izle, karne: karne, TRADER: TRADER, CANLI: CANLI };
if (require.main === module) {
var fs = require('fs'), onceki = null;
if (process.argv[2] && process.argv[2] !== '-' && fs.existsSync(process.argv[2])) { try { onceki = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); } catch (e) { console.error('Önceki durum okunamadı, sıfırdan başlanır'); } }
var bekle = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
var getJson = async function (url) {
for (var d = 0; d < 2; d++) { await bekle(120); try { var r = await fetch(url); if (r.ok) return await r.json(); } catch (e) { /* tekrar */ } await bekle(1000); }
throw new Error('erişilemedi');
};
var ayar = {}; try { ayar = JSON.parse(fs.readFileSync(require('path').join(__dirname, 'ayar.json'), 'utf8')); } catch (e) { ayar = {}; }
var mod = (process.env.MASA_MODU || ayar.mod || 'kagit').trim(), borsa = null, tg = process.env.TELEGRAM_TOKEN, chat = process.env.TELEGRAM_CHAT || '6930722980';
if (mod === 'kuru' || mod === 'acik') {
try { borsa = { mod: mod, c: E.istemci(process.env.MEXC_API_KEY, process.env.MEXC_API_SECRET), risk: Number(process.env.MASA_RISK) || Number(ayar.risk) || 0, bildir: function (m) { console.log('[' + mod + '] ' + m); if (mod === 'acik') E.telegram(tg, chat, '🎓 Profesör: ' + m); } }; }
catch (e) { console.error('Anahtar yok, kağıt modda çalışılıyor: ' + e.message); borsa = null; }
}
var getText = async function (url) {
for (var d = 0; d < 2; d++) { try { var r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Profesor haberci)' } }); if (r.ok) return await r.text(); } catch (e) { /* tekrar */ } await bekle(800); }
throw new Error('erişilemedi');
};
izle(getJson, onceki, null, borsa, getText).then(function (s) {
fs.writeFileSync(process.argv[3] || 'masa.json', JSON.stringify(s));
(s.kuru || []).forEach(function (k) { console.log(k.metin); });
console.log('Haberci: ' + (s.ozet.haberci.kaynaklar.join(', ') || 'kaynak yok') + ', olay ' + (s.ozet.haberci.olay ? s.ozet.haberci.olay.neden : 'yok') + ', bayraklı coin ' + s.ozet.haberci.coinler.length + ', yakın takvim ' + s.ozet.haberci.takvim.map(function (x) { return x.ad + ' ' + x.t; }).join(' | '));
console.log('Profesör [' + s.mod + ']: ' + s.taranan + ' coin, BTC ' + s.btcYon + ', açık ' + s.acik.length + ' (kağıt ' + s.ozet.havuz.acik + '), kapanan ' + s.kapali.length + ', karar ' + s.kararlar.length + ', liderler ' + s.liderler.join(',') + ', hata ' + s.hatalar.length + (s.borsa ? ', özkaynak ' + s.borsa.ozkaynak + ' USDT, borsa poz ' + s.borsa.pozisyonlar.length + ' emir ' + s.borsa.emirler.length : ''));
if (s.hatalar.length) console.log('Hatalar: ' + s.hatalar.join(' | '));
}, function (e) { console.error('Hata:', e.stack || e.message); process.exit(1); });
}
};
__MODUL["trader-masasi/kapat.js"] = function (module, exports, require) {
'use strict';
var E = require('./emir.js');
async function durdur(durum, c, bildir) {
var rapor = [], hata = [], simdi = Date.now();
durum.kilit = simdi;
var canliCoin = {}; durum.acik.forEach(function (p) { if (p.canli) canliCoin[p.coin + '_USDT'] = p; });
try {
var em = await c.emirler(), iptal = em.filter(function (o) { return E.bizim(o) || (canliCoin[o.symbol] && Number(o.side) === 1); });
for (var i = 0; i < iptal.length; i++) { await c.iptal(iptal[i].orderId); rapor.push(iptal[i].symbol + ' emri iptal'); }
} catch (e) { hata.push('emir iptal: ' + e.message); }
try {
var poz = (await c.pozisyonlar()).filter(function (x) { return canliCoin[x.symbol] && Number(x.positionType) === 1; });
for (var j = 0; j < poz.length; j++) { await c.kapat(poz[j]); rapor.push(poz[j].symbol + ' LONG pozisyonu piyasa emriyle kapatıldı'); }
} catch (e) { hata.push('pozisyon kapatma: ' + e.message); }
try {
var st = (await c.stoplar()).filter(function (s) { return canliCoin[s.symbol] && (s.positionType == null || Number(s.positionType) === 1); });
if (st.length) { await c.stopIptal(st.map(function (s) { return s.id; })); rapor.push(st.length + ' stop emri iptal'); }
} catch (e) { hata.push('stop iptal: ' + e.message); }
if (!hata.length) {
durum.acik = durum.acik.filter(function (p) {
if (!p.canli) return true;
durum.kapali.push({ coin: p.coin, trader: p.trader, t: p.t, bitis: Math.floor(simdi / 1000), giris: p.giris || null, stop: p.stop0 || p.stop, r: 0, neden: 'acil', sanal: false, gozlem: false, canli: true, vol: p.vol });
return false;
});
}
var metin = 'ACİL DURDURMA: kilit kondu, yeni emir yok. ' + (rapor.length ? rapor.join('; ') : 'borsada Profesör emri/pozisyonu yoktu') + (hata.length ? '. HATA: ' + hata.join(' | ') + ' — MEXC\'i elle kontrol edin.' : '.');
if (bildir) bildir(metin);
return { rapor: rapor, hata: hata, metin: metin };
}
module.exports = { durdur: durdur };
if (require.main === module) {
var fs = require('fs'), islem = process.argv[2], onceki = process.argv[3], cikti = process.argv[4] || 'masa.json', durum;
try { durum = JSON.parse(fs.readFileSync(onceki, 'utf8')); } catch (e) { console.error('Durum okunamadı: ' + e.message); process.exit(1); }
var tg = process.env.TELEGRAM_TOKEN, chat = process.env.TELEGRAM_CHAT || '6930722980';
var bildir = function (m) { console.log(m); return E.telegram(tg, chat, '🎓 Profesör: ' + m); };
if (islem === 'ac') { durum.kilit = null; fs.writeFileSync(cikti, JSON.stringify(durum)); bildir('Kilit kaldırıldı; Profesör yeniden emir verebilir.').then(function () { process.exit(0); }); }
else if (islem === 'durdur') {
var c; try { c = E.istemci(process.env.MEXC_API_KEY, process.env.MEXC_API_SECRET); } catch (e) { durum.kilit = Date.now(); fs.writeFileSync(cikti, JSON.stringify(durum)); console.error('Anahtar yok: yalnız kilit kondu, borsa işlemi yapılamadı. ' + e.message); process.exit(2); }
durdur(durum, c, bildir).then(function (r) { fs.writeFileSync(cikti, JSON.stringify(durum)); process.exit(r.hata.length ? 3 : 0); }, function (e) { console.error('Hata: ' + e.message); fs.writeFileSync(cikti, JSON.stringify(durum)); process.exit(1); });
} else { console.error('Kullanım: kapat.js durdur|ac <onceki.json> <cikti.json>'); process.exit(1); }
}
};
__MODUL["trader-masasi/hibrit.js"] = function (module, exports, require) {
'use strict';
var E = require('./emir.js');
var COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB'];
var OID_ON = 'hib';
var AYAR = {
risk: 2.5,           // işlem başı %2,5 risk (backtest Hızlı profili; HIBRIT_RISK ile %1-%4 ayarlanabilir)
maxSwing: 3,         // aynı anda en fazla 3 trend pozisyonu (günlük işlem adedi sınırsız)
maxSameDir: 2,       // aynı yönde en fazla 2 eşzamanlı trend pozisyonu
maxGrid: 2,          // aynı anda en fazla 2 coinde Yatay Grid
gridAlloc: 5,        // grid basamak başına özkaynağın %5'i (4 basamak = max %20/coin)
gridLevels: 4,
dailyStop: 10,       // günlük -%10 zarar devre kesicisi (iyi günlerde sınır yok)
rr: 2.0,             // Trend Breakout hedefi 2,0R
stopAtr: 1.8,        // Stop: 1,8 * ATR_15m
minStop: 0.008,      // Min stop %0,8 (komisyon dayanıklılığı)
maxStop: 0.035,      // Max stop %3,5
lookback: 16,        // 15dk 16-mum kırılım
volMin: 1.5,         // hacim >= 1,5 * 20-mum ort
maxHold: 40,         // 40 * 15dk = 10 saat zaman stopu
kalMin: 5, kalMax: 10,
adxEsik: 22,
emaFarkEsik: 0.015,
maxToplamPoz: 4      // ortak cüzdanda Profesör + Hibrit toplam açık pozisyon/emir üst sınırı
};
function bosHibrit() {
return { aktif: false, mod: 'kuru', gun: '', gunPct: 0, gunDurdu: false, zaman: 0, rejimler: {}, swings: {}, grids: {}, cooldown: {}, kapali: [], hatalar: [], ozet: { n: 0, nSw: 0, nGr: 0, win: 0, netPct: 0, pf: 0 } };
}
function trGun(ms) { return new Date(ms + 3 * 3600000).toISOString().slice(0, 10); }
function y(x) { return Number(Number(x).toPrecision(6)); }
function emaSeri(vals, n) {
var out = vals.map(function () { return null; });
if (vals.length < n) return out;
var k = 2 / (n + 1), e = 0, i;
for (i = 0; i < n; i++) e += vals[i];
e /= n; out[n - 1] = e;
for (i = n; i < vals.length; i++) { e = vals[i] * k + e * (1 - k); out[i] = e; }
return out;
}
function atrSeri(bars, n) {
var out = bars.map(function () { return null; });
if (bars.length <= n) return out;
var tr = [0], i;
for (i = 1; i < bars.length; i++) {
var h = bars[i].high, l = bars[i].low, pc = bars[i - 1].close;
tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
}
var a = 0; for (i = 1; i <= n; i++) a += tr[i]; a /= n; out[n] = a;
for (i = n + 1; i < bars.length; i++) { a = (a * (n - 1) + tr[i]) / n; out[i] = a; }
return out;
}
function adxSeri(bars, n) {
var out = bars.map(function () { return null; });
if (bars.length < 2 * n + 2) return out;
var tr = [0], pdm = [0], mdm = [0], i;
for (i = 1; i < bars.length; i++) {
var h = bars[i].high, l = bars[i].low, ph = bars[i - 1].high, pl = bars[i - 1].low, pc = bars[i - 1].close;
tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
var up = h - ph, dn = pl - l;
pdm.push(up > dn && up > 0 ? up : 0);
mdm.push(dn > up && dn > 0 ? dn : 0);
}
var atrS = 0, pS = 0, mS = 0, dx = bars.map(function () { return null; });
for (i = 1; i <= n; i++) { atrS += tr[i]; pS += pdm[i]; mS += mdm[i]; }
for (i = n; i < bars.length; i++) {
if (i > n) { atrS = atrS - atrS / n + tr[i]; pS = pS - pS / n + pdm[i]; mS = mS - mS / n + mdm[i]; }
if (atrS > 0) {
var pdi = 100 * pS / atrS, mdi = 100 * mS / atrS;
dx[i] = (pdi + mdi) > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
}
}
var fdx = []; for (i = n; i < 2 * n; i++) if (dx[i] != null) fdx.push(dx[i]);
if (fdx.length < n) return out;
var adx = fdx.reduce(function (a, b) { return a + b; }, 0) / n;
out[2 * n - 1] = adx;
for (i = 2 * n; i < bars.length; i++) { if (dx[i] != null) { adx = (adx * (n - 1) + dx[i]) / n; out[i] = adx; } }
return out;
}
function rejimHesap(h4) {
if (!Array.isArray(h4) || h4.length < 60) return null;
var kap = h4.map(function (b) { return b.close; });
var e20 = emaSeri(kap, 20), e50 = emaSeri(kap, 50), atr = atrSeri(h4, 14), adx = adxSeri(h4, 14);
var i = h4.length - 1;
if (e50[i] == null || atr[i] == null || adx[i] == null) return null;
var c = h4[i].close, fark = Math.abs(e20[i] - e50[i]) / c, kind = 'notr';
if (adx[i] < AYAR.adxEsik && fark < AYAR.emaFarkEsik) kind = 'yatay';
else if (adx[i] >= AYAR.adxEsik && c > e20[i] && e20[i] > e50[i]) kind = 'up';
else if (adx[i] >= AYAR.adxEsik && c < e20[i] && e20[i] < e50[i]) kind = 'down';
return { kind: kind, close: c, e20: y(e20[i]), e50: y(e50[i]), atr: y(atr[i]), adx: Math.round(adx[i] * 10) / 10, t: h4[i].time };
}
function hibritBoyut(side, entry, stop, tp, ozkaynak, riskYuzde, detay) {
var stopMes = side === 'long' ? (entry - stop) / entry : (stop - entry) / entry;
if (!(entry > 0) || !(stopMes > 0)) return { hata: 'stop yanlış tarafta' };
if (side === 'long' ? tp <= entry : tp >= entry) return { hata: 'hedef geçmiş' };
if (!(ozkaynak > 0)) return { hata: 'özkaynak yok' };
var maxKal = Math.min(AYAR.kalMax, Math.floor(1 / (2 * stopMes)));
if (maxKal < 1) return { hata: 'stop çok uzak' };
var cs = Number(detay && detay.contractSize), minVol = Number(detay && detay.minVol) || 1;
if (!(cs > 0)) return { hata: 'kontrat bilgisi yok' };
var riskUsdt = ozkaynak * riskYuzde / 100, notional = riskUsdt / stopMes;
var kal = Math.max(1, Math.min(maxKal, Math.max(AYAR.kalMin, Math.ceil(notional / ozkaynak))));
var vol = Math.floor(notional / (entry * cs));
if (vol < minVol) {
var deger = minVol * entry * cs, kalM = Math.max(1, Math.min(maxKal, AYAR.kalMax)), temM = deger / kalM, riskM = deger * stopMes;
var miniTavan = Math.max(3.5, riskYuzde * 1.4);
if (riskM > ozkaynak * miniTavan / 100) return { hata: 'min kontrat riski %' + (riskM / ozkaynak * 100).toFixed(1) + ' > %' + miniTavan.toFixed(1) };
if (temM > ozkaynak * 0.45) return { hata: 'min kontrat teminatı sığmıyor' };
return { vol: minVol, kal: kalM, riskUsdt: riskM, teminat: temM, mini: true };
}
if (vol * entry * cs / kal > ozkaynak * 0.45) return { hata: 'teminat özkaynak payını aşıyor' };
return { vol: vol, kal: kal, riskUsdt: vol * entry * cs * stopMes, teminat: vol * entry * cs / kal, mini: false };
}
function hibritAcGovde(sembol, side, entry, h, stop, tp, detay, oid) {
var pu = detay && detay.priceUnit;
return { symbol: sembol, price: E.yuvarla(entry, pu), vol: h.vol, leverage: h.kal, side: side === 'long' ? 1 : 3, type: 1, openType: 1, stopLossPrice: E.yuvarla(stop, pu), takeProfitPrice: E.yuvarla(tp, pu), externalOid: oid };
}
function oidUret(tur, coin, t) { return (OID_ON + tur + coin + String(t)).replace(/[^A-Za-z0-9]/g, '').slice(0, 32); }
function bizim(x) { return typeof (x && x.externalOid) === 'string' && x.externalOid.indexOf(OID_ON) === 0; }
function ozetHesap(kapali) {
var n = kapali.length, sw = 0, gr = 0, w = 0, gp = 0, gl = 0, eq = 1;
kapali.forEach(function (x) {
if (x.tur === 'grid') gr++; else sw++;
var p = (x.pnlPct || 0) / 100;
eq *= (1 + p);
if (p > 0) { w++; gp += p; } else if (p < 0) gl -= p;
});
return { n: n, nSw: sw, nGr: gr, win: n ? Math.round(w / n * 1000) / 10 : 0, netPct: Math.round((eq - 1) * 10000) / 100, pf: gl > 0 ? Math.round(gp / gl * 100) / 100 : (gp > 0 ? 99 : 0) };
}
/**
 * Tek 5dk turu (tamamen senkron, Apps Script + JSC test uyumlu).
 * borsaApi (opsiyonel, yalnız mod==='acik' iken emir gönderir):
 *   { hesap(), pozisyonlar(), emirler(), emirDurum(sym, oid), detay(sym), ac(govde), iptal(id), kapat(poz), stoplar(), stopIptal(ids), bildir(msg) }
 */
function hibritTur(hb, veriler, borsaApi, sec) {
sec = sec || {};
var simdi = sec.simdi || Date.now(), sn = Math.floor(simdi / 1000);
var riskYuzde = sec.risk > 0 ? Math.min(4, Math.max(0.5, sec.risk)) : AYAR.risk;
var canli = hb.mod === 'acik' && !sec.kilit && !!borsaApi;
var hatalar = [];
hb.swings = hb.swings || {}; hb.grids = hb.grids || {}; hb.cooldown = hb.cooldown || {}; hb.kapali = hb.kapali || []; hb.rejimler = {};
var bugun = trGun(simdi);
if (hb.gun !== bugun) { hb.gun = bugun; hb.gunPct = 0; hb.gunDurdu = false; }

function kaydet(coin, tur, side, pnlPct, neden, canliMi) {
var p = Math.round(pnlPct * 100) / 100;
hb.kapali.push({ t: simdi, coin: coin, tur: tur, side: side, pnlPct: p, neden: neden, canli: !!canliMi });
if (hb.kapali.length > 200) hb.kapali = hb.kapali.slice(-200);
if (hb.mod !== 'acik' || canliMi) {
hb.gunPct = Math.round((hb.gunPct + p) * 100) / 100;
if (hb.gunPct <= -AYAR.dailyStop) hb.gunDurdu = true;
}
}

// 1) Rejimleri hesapla
COINS.forEach(function (c) {
var v = veriler[c];
if (!v || !v.h4 || !v.m15 || v.m15.length < 30) { hatalar.push(c + ': veri eksik'); return; }
var r = rejimHesap(v.h4);
if (r) hb.rejimler[c] = r;
});
var btcR = hb.rejimler.BTC;
if (!btcR) { hb.hatalar = hatalar; hb.zaman = simdi; return hb; }

// Borsa anlık durumu (çakışma koruması + canlı eşitleme)
var bHesap = null, bPoz = [], bEmir = [], bSemDolu = {};
if (borsaApi) {
try {
bHesap = borsaApi.hesap();
bPoz = borsaApi.pozisyonlar() || [];
bEmir = borsaApi.emirler() || [];
bPoz.forEach(function (x) { bSemDolu[x.symbol] = true; });
bEmir.forEach(function (x) { bSemDolu[x.symbol] = true; });
} catch (e) { hatalar.push('borsa: ' + String(e.message || e).slice(0, 60)); canli = false; }
}

// 2) Mevcut Trend 15m pozisyonlarını ilerlet / eşitle
Object.keys(hb.swings).forEach(function (c) {
var pos = hb.swings[c], v = veriler[c];
if (!v || !v.m15 || !v.m15.length) return;
var sym = c + '_USDT';
var posType = pos.side === 'long' ? 1 : 2;
if (pos.canli && borsaApi) {
try {
if (!pos.filled) {
var o = borsaApi.emirDurum(sym, pos.oid), st = o ? Number(o.state) : 0;
if (o && !pos.emirId && o.orderId) pos.emirId = String(o.orderId);
if (!pos.emirId) {
var bEm = bEmir.filter(function (x) { return x.externalOid === pos.oid; })[0];
if (bEm && bEm.orderId) pos.emirId = String(bEm.orderId);
}
var bPozAcik = bPoz.filter(function (x) { return x.symbol === sym && Number(x.positionType) === posType; })[0];
if (st === 3 || (o && Number(o.dealVol) > 0 && st === 4) || (!o && bPozAcik)) {
pos.filled = true;
pos.entry = (o && Number(o.dealAvgPrice)) || (bPozAcik && Number(bPozAcik.holdAvgPrice)) || pos.entry;
pos.vol = (o && Number(o.dealVol)) || (bPozAcik && Number(bPozAcik.holdVol)) || pos.vol;
pos.sonT = v.m15[v.m15.length - 1].time;
if (borsaApi.bildir) borsaApi.bildir('Hibrit dolum: ' + c + ' ' + pos.side.toUpperCase() + ' ' + pos.vol + ' @ ' + pos.entry);
} else if (st === 4 || st === 5) {
delete hb.swings[c]; return;
}
} else {
var bVar = bPoz.some(function (x) { return x.symbol === sym && Number(x.positionType) === posType; });
if (!bVar) {
var sonF = v.m15[v.m15.length - 1].close;
var gPct = (pos.side === 'long' ? (sonF - pos.entry) : (pos.entry - sonF)) / pos.entry;
var rTah = Math.max(-1.1, Math.min(AYAR.rr, gPct / pos.stopPct));
kaydet(c, 'swing', pos.side, rTah * pos.risk, 'borsa', true);
if (borsaApi.bildir) borsaApi.bildir('Hibrit kapandı (borsa): ' + c + ' ' + pos.side.toUpperCase() + ' ~' + (rTah > 0 ? '+' : '') + rTah.toFixed(2) + 'R');
delete hb.swings[c]; return;
}
}
} catch (e) { hatalar.push('hibrit borsa ' + c + ': ' + String(e.message || e).slice(0, 50)); }
}
// Kapanmış yeni 15m mumlarını işle
var yeniMum = v.m15.filter(function (m) { return m.time > (pos.sonT || 0); });
for (var i = 0; i < yeniMum.length; i++) {
var m = yeniMum[i];
pos.sonT = m.time;
if (!pos.filled) {
pos.wait = (pos.wait || 0) + 1;
if (!pos.canli) {
var degdi = pos.side === 'long' ? m.low <= pos.entry : m.high >= pos.entry;
if (degdi) { pos.filled = true; pos.age = 0; continue; }
}
if (pos.wait >= 4) {
if (pos.canli && pos.emirId && borsaApi) {
try { borsaApi.iptal(pos.emirId); if (borsaApi.bildir) borsaApi.bildir('Hibrit emir dolmadı, iptal: ' + c); } catch (e) { hatalar.push('iptal ' + c + ': ' + e.message); }
}
delete hb.swings[c]; return;
}
continue;
}
pos.age = (pos.age || 0) + 1;
var kapandi = null;
if (!pos.canli) {
if (pos.side === 'long') {
if (m.low <= pos.stop) kapandi = { r: -1 - 0.0004 / pos.stopPct, neden: 'stop' };
else if (m.high >= pos.tp) kapandi = { r: AYAR.rr - 0.0001 / pos.stopPct, neden: 'tp' };
} else {
if (m.high >= pos.stop) kapandi = { r: -1 - 0.0004 / pos.stopPct, neden: 'stop' };
else if (m.low <= pos.tp) kapandi = { r: AYAR.rr - 0.0001 / pos.stopPct, neden: 'tp' };
}
}
if (!kapandi && pos.age >= AYAR.maxHold) {
var br = (pos.side === 'long' ? (m.close - pos.entry) : (pos.entry - m.close)) / pos.entry;
kapandi = { r: (br - 0.0004) / pos.stopPct, neden: 'süre' };
if (pos.canli && borsaApi) {
try {
var pz = bPoz.filter(function (x) { return x.symbol === sym && Number(x.positionType) === posType; })[0];
if (pz) borsaApi.kapat(pz);
var stK = (borsaApi.stoplar() || []).filter(function (s) { return s.symbol === sym && (s.positionType == null || Number(s.positionType) === posType); });
if (stK.length) borsaApi.stopIptal(stK.map(function (s) { return s.id; }));
if (borsaApi.bildir) borsaApi.bildir('Hibrit süre çıkışı: ' + c + ' ' + pos.side.toUpperCase());
} catch (e) { hatalar.push('kapat ' + c + ': ' + e.message); }
}
}
if (kapandi) {
kaydet(c, 'swing', pos.side, kapandi.r * pos.risk, kapandi.neden, pos.canli);
if (kapandi.neden === 'stop') hb.cooldown[c] = sn + 3600;
delete hb.swings[c]; return;
}
}
});

// 3) Mevcut Yatay Gridleri ilerlet (kuru modda tam simülasyon; canlı modda yalnızca pasif izleme + güvenli kırılım çıkışı)
Object.keys(hb.grids).forEach(function (c) {
var g = hb.grids[c], v = veriler[c], r = hb.rejimler[c];
if (!v || !v.m15 || !v.m15.length) return;
var kind = r ? r.kind : 'notr';
var yeniMum = v.m15.filter(function (m) { return m.time > (g.sonT || 0); });
for (var i = 0; i < yeniMum.length; i++) {
var m = yeniMum[i]; g.sonT = m.time;
if (m.low <= g.lowStop || kind === 'down' || m.high >= g.highStop || kind === 'up') {
var cikis = (m.low <= g.lowStop) ? g.lowStop : (m.high >= g.highStop) ? g.highStop : m.open;
g.slots.forEach(function (sl) {
if (sl.filled) {
var net = ((cikis - sl.entry) / sl.entry - 0.0004) * AYAR.gridAlloc;
kaydet(c, 'grid', 'long', net, kind === 'down' || m.low <= g.lowStop ? 'grid_stop' : 'grid_cikis', false);
sl.filled = false;
}
});
delete hb.grids[c]; return;
}
g.slots.forEach(function (sl) {
if (sl.filled && m.high >= sl.sell) {
var net = ((sl.sell - sl.entry) / sl.entry - 0.0001) * AYAR.gridAlloc;
kaydet(c, 'grid', 'long', net, 'grid_tp', false);
sl.filled = false;
}
});
g.slots.forEach(function (sl) {
if (!sl.filled && m.low <= sl.buy) { sl.filled = true; sl.entry = sl.buy; }
});
}
});

// 4) Yeni sinyal tarama (kilit yoksa ve günlük devre kesici dolmadıysa; günlük işlem adedi SINIRSIZ)
if (!sec.kilit && !hb.gunDurdu) {
var acikSwing = Object.keys(hb.swings).length;
if (acikSwing < AYAR.maxSwing) {
var cands = [];
COINS.forEach(function (c) {
if (hb.swings[c] || hb.grids[c] || sn < (hb.cooldown[c] || 0)) return;
var v = veriler[c], r = hb.rejimler[c];
if (!v || !r || (r.kind !== 'up' && r.kind !== 'down')) return;
var m15 = v.m15, n = m15.length; if (n < 60) return;
var kap = m15.map(function (b) { return b.close; });
var e20 = emaSeri(kap, 20), e50 = emaSeri(kap, 50), atr = atrSeri(m15, 14);
var idx = n - 1, bar = m15[idx];
if (hb.sonBar && hb.sonBar[c] === bar.time) return;
if (e50[idx] == null || atr[idx] == null || !(atr[idx] > 0)) return;
var volOrt = 0; for (var k = idx - 19; k <= idx; k++) volOrt += m15[k].vol; volOrt /= 20;
if (!(volOrt > 0) || bar.vol / volOrt < AYAR.volMin) return;
var prevHi = -Infinity, prevLo = Infinity;
for (var j = idx - AYAR.lookback; j < idx; j++) { if (m15[j].high > prevHi) prevHi = m15[j].high; if (m15[j].low < prevLo) prevLo = m15[j].low; }
var side = null, entry = null, stop = null;
if (r.kind === 'up' && btcR.kind !== 'down' && bar.close > prevHi && bar.close > bar.open && e20[idx] > e50[idx]) {
side = 'long'; entry = prevHi; stop = entry - AYAR.stopAtr * atr[idx];
} else if (r.kind === 'down' && btcR.kind !== 'up' && bar.close < prevLo && bar.close < bar.open && e20[idx] < e50[idx]) {
side = 'short'; entry = prevLo; stop = entry + AYAR.stopAtr * atr[idx];
}
if (!side) return;
var stopPct = Math.abs(entry - stop) / entry;
if (stopPct < AYAR.minStop || stopPct > AYAR.maxStop) return;
var tp = side === 'long' ? entry + AYAR.rr * Math.abs(entry - stop) : entry - AYAR.rr * Math.abs(entry - stop);
cands.push({ score: bar.vol / volOrt, coin: c, side: side, entry: y(entry), stop: y(stop), tp: y(tp), stopPct: stopPct, barT: bar.time });
});
cands.sort(function (a, b) { return b.score - a.score; });
for (var ci = 0; ci < cands.length; ci++) {
if (Object.keys(hb.swings).length >= AYAR.maxSwing) break;
var cd = cands[ci], sameDir = 0;
Object.keys(hb.swings).forEach(function (k) { if (hb.swings[k].side === cd.side) sameDir++; });
if (sameDir >= AYAR.maxSameDir) continue;
var sym2 = cd.coin + '_USDT';
var posObj = { coin: cd.coin, side: cd.side, entry: cd.entry, stop: cd.stop, tp: cd.tp, stopPct: cd.stopPct, risk: riskYuzde, filled: false, wait: 0, age: 0, sonT: cd.barT, zaman: simdi, canli: false };
if (hb.mod === 'acik') {
if (!canli || !bHesap) { hatalar.push('hibrit ' + cd.coin + ': borsa bağlantısı yok, canlı emir atlandı'); continue; }
if (bSemDolu[sym2]) { posObj.not = 'borsada bu coinde pozisyon/emir var (çakışma engeli)'; hatalar.push('hibrit ' + cd.coin + ': ' + posObj.not); continue; }
if (bPoz.length + bEmir.length >= AYAR.maxToplamPoz) { posObj.not = 'ortak cüzdan pozisyon sınırı (' + AYAR.maxToplamPoz + ') dolu'; hatalar.push('hibrit ' + cd.coin + ': ' + posObj.not); break; }
try {
var det = borsaApi.detay(sym2);
var by = hibritBoyut(cd.side, cd.entry, cd.stop, cd.tp, bHesap.ozkaynak, riskYuzde, det);
if (by.hata) { hatalar.push('hibrit ' + cd.coin + ': ' + by.hata); continue; }
if (bHesap.kullanilabilir > 0 && by.teminat > bHesap.kullanilabilir * 0.9) { hatalar.push('hibrit ' + cd.coin + ': kullanılabilir teminat yetersiz (' + by.teminat.toFixed(1) + ' > ' + bHesap.kullanilabilir.toFixed(1) + ' USDT)'); continue; }
var oid = oidUret('s', cd.coin, cd.barT);
var govde = hibritAcGovde(sym2, cd.side, cd.entry, by, cd.stop, cd.tp, det, oid);
var res = borsaApi.ac(govde);
posObj.canli = true; posObj.oid = oid; posObj.emirId = (res && typeof res === 'object') ? (res.orderId || res.id || null) : (res != null ? String(res) : null);
posObj.vol = govde.vol; posObj.kal = govde.leverage;
bSemDolu[sym2] = true; bEmir.push({ symbol: sym2 });
if (bHesap.kullanilabilir > 0) bHesap.kullanilabilir = Math.max(0, bHesap.kullanilabilir - by.teminat);
if (borsaApi.bildir) borsaApi.bildir('Hibrit emir: ' + cd.coin + ' ' + cd.side.toUpperCase() + ' ' + govde.vol + ' @ ' + govde.price + ' · ' + govde.leverage + 'x · stop ' + govde.stopLossPrice + ' · TP ' + govde.takeProfitPrice);
} catch (e) { hatalar.push('hibrit emir ' + cd.coin + ': ' + String(e.message || e).slice(0, 60)); continue; }
}
hb.swings[cd.coin] = posObj;
}
}
// Yeni Yatay Grid (kuru izleme + kasa tamponu; canlı modda ortak cüzdan marjını kilitlememek için yalnız kuru izler)
if (Object.keys(hb.grids).length < AYAR.maxGrid) {
var gc = [];
COINS.forEach(function (c) {
if (hb.grids[c] || hb.swings[c]) return;
var r = hb.rejimler[c], v = veriler[c];
if (!r || r.kind !== 'yatay' || !v || !v.m15 || !v.m15.length) return;
var cl = v.m15[v.m15.length - 1].close, band = Math.max(2 * r.atr, cl * 0.024), step = band / AYAR.gridLevels;
if (step / cl < 0.005) return;
gc.push({ adx: r.adx, coin: c, cl: cl, step: step, t: v.m15[v.m15.length - 1].time });
});
gc.sort(function (a, b) { return a.adx - b.adx; });
for (var gi = 0; gi < gc.length && Object.keys(hb.grids).length < AYAR.maxGrid; gi++) {
var g0 = gc[gi], slots = [];
for (var s = 1; s <= AYAR.gridLevels; s++) slots.push({ buy: y(g0.cl - s * g0.step), sell: y(g0.cl - (s - 1) * g0.step), filled: false, entry: 0 });
hb.grids[g0.coin] = { coin: g0.coin, center: y(g0.cl), step: y(g0.step), lowStop: y(g0.cl - (AYAR.gridLevels + 1) * g0.step), highStop: y(g0.cl + 2 * g0.step), slots: slots, sonT: g0.t, zaman: simdi };
}
}
}
hb.sonBar = hb.sonBar || {};
COINS.forEach(function (c) { if (veriler[c] && veriler[c].m15 && veriler[c].m15.length) hb.sonBar[c] = veriler[c].m15[veriler[c].m15.length - 1].time; });
hb.zaman = simdi; hb.hatalar = hatalar; hb.ozet = ozetHesap(hb.kapali); hb.risk = riskYuzde;
return hb;
}
module.exports = { COINS: COINS, OID_ON: OID_ON, AYAR: AYAR, bosHibrit: bosHibrit, rejimHesap: rejimHesap, hibritBoyut: hibritBoyut, hibritAcGovde: hibritAcGovde, bizim: bizim, hibritTur: hibritTur };
};
var MASA_AYAR = { dosyaAd: 'profesor-masa.json', ozellik: 'MASA_DOSYA', yedekAd: 'profesor-masa.yedek.json', yedekOzellik: 'MASA_YEDEK_DOSYA', hibritAd: 'profesor-hibrit.json', hibritOzellik: 'HIBRIT_DOSYA', bekleMs: 60, denemeSayisi: 2 };
function _fetch(url, sec) {
var o = { muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true };
if (sec && sec.headers) o.headers = sec.headers;
return UrlFetchApp.fetch(url, o);
}
function _getJson(url) {
for (var d = 0; d < MASA_AYAR.denemeSayisi; d++) {
try { Utilities.sleep(MASA_AYAR.bekleMs); var r = _fetch(url); if (r.getResponseCode() === 200) return Promise.resolve(JSON.parse(r.getContentText())); } catch (e) { /* tekrar */ }
Utilities.sleep(800);
}
return Promise.reject(new Error('erişilemedi'));
}
function _getText(url) {
for (var d = 0; d < MASA_AYAR.denemeSayisi; d++) {
try { var r = _fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Profesor haberci)' } }); if (r.getResponseCode() === 200) return Promise.resolve(r.getContentText()); } catch (e) { /* tekrar */ }
Utilities.sleep(800);
}
return Promise.reject(new Error('erişilemedi'));
}
function _borsaFetch(url, sec) {
sec = sec || {};
var o = { method: (sec.method || 'GET').toLowerCase(), muteHttpExceptions: true, followRedirects: true, headers: sec.headers || {} };
if (sec.body) { o.payload = sec.body; o.contentType = 'application/json'; delete o.headers['Content-Type']; }
var r = UrlFetchApp.fetch(url, o), t = r.getContentText();
return Promise.resolve({ ok: r.getResponseCode() === 200, status: r.getResponseCode(), json: function () { return Promise.resolve(JSON.parse(t)); }, text: function () { return Promise.resolve(t); } });
}
function _ozellik(ad) { return (PropertiesService.getScriptProperties().getProperty(ad) || '').trim(); }
function _telegram(metin) {
var tk = _ozellik('TELEGRAM_TOKEN'), ch = _ozellik('TELEGRAM_CHAT');
if (!tk || !ch) return;
try { UrlFetchApp.fetch('https://api.telegram.org/bot' + tk + '/sendMessage', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ chat_id: ch, text: '🎓 Profesör: ' + metin }), muteHttpExceptions: true }); } catch (e) { /* sessiz */ }
}
function _borsa() {
var mod = _ozellik('MASA_MODU') || 'kagit';
if (mod !== 'kuru' && mod !== 'acik') return null;
var E = _require('trader-masasi/emir.js');
try { return { mod: mod, c: E.istemci(_ozellik('MEXC_API_KEY'), _ozellik('MEXC_API_SECRET'), _borsaFetch), risk: Number(_ozellik('MASA_RISK')) || 0, bildir: function (m) { console.log('[' + mod + '] ' + m); if (mod === 'acik') _telegram(m); } }; }
catch (e) { console.error('Anahtar yok, kağıt modda çalışılıyor: ' + e.message); return null; }
}
function _dosyaAl(ad, oz) {
var p = PropertiesService.getScriptProperties(), id = p.getProperty(oz);
if (id) { try { return DriveApp.getFileById(id); } catch (e) { /* silinmiş, yenisi açılır */ } }
var f = DriveApp.createFile(ad, '{}', 'application/json');
p.setProperty(oz, f.getId());
return f;
}
function _dosya() { return _dosyaAl(MASA_AYAR.dosyaAd, MASA_AYAR.ozellik); }
function _yedekDosya() { return _dosyaAl(MASA_AYAR.yedekAd, MASA_AYAR.yedekOzellik); }
function _hibritDosya() { return _dosyaAl(MASA_AYAR.hibritAd, MASA_AYAR.hibritOzellik); }
function masaMetin() { try { return _dosya().getBlob().getDataAsString('UTF-8') || '{}'; } catch (e) { return '{}'; } }
function masaOku() {
try { var j = JSON.parse(masaMetin()); if (j && Array.isArray(j.acik)) return j; } catch (e) {}
try { var y = JSON.parse(_yedekDosya().getBlob().getDataAsString('UTF-8') || '{}'); if (y && Array.isArray(y.acik)) return y; } catch (e) {}
return null;
}
function masaYaz(durum) {
var metin = JSON.stringify(durum);
if (!metin || metin.length < 20) return;
try {
var onceki = masaMetin();
if (onceki && onceki.length > 20 && JSON.parse(onceki)) _yedekDosya().setContent(onceki);
} catch (e) { /* yedek hatası ana yazımı engellemez */ }
_dosya().setContent(metin);
}
function hibritOku() {
var Hb = _require('trader-masasi/hibrit.js');
try {
var t = _hibritDosya().getBlob().getDataAsString('UTF-8') || '{}';
var j = JSON.parse(t);
if (j && typeof j === 'object' && typeof j.aktif === 'boolean') return j;
} catch (e) {}
// Tek seferlik geçiş: eski profesor-masa.json içindeki hibrit kaydını koru
var d = masaOku();
if (d && d.hibrit && typeof d.hibrit === 'object') return d.hibrit;
return Hb.bosHibrit();
}
function hibritYaz(hb) {
var metin = JSON.stringify(hb);
if (metin && metin.length > 10) _hibritDosya().setContent(metin);
}
function _cacheKilitAl(ad, sn) {
if (typeof CacheService === 'undefined') return true;
try {
var c = CacheService.getScriptCache();
if (c.get(ad)) return false;
c.put(ad, String(Date.now()), sn || 120);
return true;
} catch (e) { return true; }
}
function _cacheKilitBirak(ad) {
if (typeof CacheService === 'undefined') return;
try { CacheService.getScriptCache().remove(ad); } catch (e) {}
}
function _esitSabit(a, b) {
a = String(a || ''); b = String(b || '');
var fark = a.length ^ b.length, len = Math.max(a.length, b.length);
for (var i = 0; i < len; i++) fark |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
return fark === 0 && a.length > 0;
}
function _getJsonBatch(urls) {
var out = {}, paket = 20;
for (var i = 0; i < urls.length; i += paket) {
var parca = urls.slice(i, i + paket);
var reqs = parca.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true }; });
try {
var resler = UrlFetchApp.fetchAll(reqs);
for (var j = 0; j < resler.length; j++) {
try { if (resler[j].getResponseCode() === 200) out[parca[j]] = JSON.parse(resler[j].getContentText()); } catch (ex) { /* tekil fallback */ }
}
} catch (e) { /* tekil fallback */ }
if (i + paket < urls.length) Utilities.sleep(100);
}
return Promise.resolve(out);
}
function _masaYetkili(anahtar, yazma) {
var k = _ozellik('MASA_ANAHTAR');
if (!k) return true;
if (anahtar && _esitSabit(String(anahtar).trim(), k)) return true;
try {
var etkin = Session.getEffectiveUser().getEmail();
var aktif = Session.getActiveUser().getEmail();
if (etkin && aktif && aktif === etkin) return true;
} catch (e) {}
return false;
}
async function saatlik() {
if (!_cacheKilitAl('PROF_SAATLIK', 300)) { console.log('Önceki saatlik tarama sürüyor, atlandı'); return null; }
try {
var I = _require('trader-masasi/izle.js'), onceki = masaOku(), bas = Date.now();
var s = await I.izle(_getJson, onceki, null, _borsa(), _getText, _getJsonBatch);
// Kısa yazım kilidi: yalnız Drive kaydı sırasında kilit tutar, hibrit5dk'yı engellemez
var kilit = LockService.getScriptLock();
kilit.waitLock(15000);
try {
var guncel = masaOku();
if (guncel && guncel.kilit && !s.kilit) s.kilit = guncel.kilit;
if (guncel && guncel.acilHata && !s.acilHata) s.acilHata = guncel.acilHata;
delete s.hibrit; // Hibrit artık kendi profesor-hibrit.json dosyasında tutulur
s.calisma = { sure: Date.now() - bas, yer: 'apps-script' };
masaYaz(s);
} finally { kilit.releaseLock(); }
(s.kuru || []).forEach(function (k) { console.log(k.metin); });
console.log('Profesör [' + s.mod + '/apps-script]: ' + s.taranan + ' coin, BTC ' + s.btcYon + ', açık ' + s.acik.length + ' (kağıt ' + s.ozet.havuz.acik + '), kapanan ' + s.kapali.length + ', karar ' + s.kararlar.length + ', hata ' + s.hatalar.length + (s.borsa ? ', özkaynak ' + s.borsa.ozkaynak + ' USDT, borsa poz ' + s.borsa.pozisyonlar.length + ' emir ' + s.borsa.emirler.length : '') + ', süre ' + Math.round(s.calisma.sure / 1000) + ' sn');
if (s.hatalar.length) console.log('Hatalar: ' + s.hatalar.join(' | '));
return s;
} catch (e) {
console.error('Tarama hatası: ' + (e && e.stack || e));
throw e;
} finally { _cacheKilitBirak('PROF_SAATLIK'); }
}
async function acilDurdur() {
return acilDurdurSync();
}
function kilidiAc() {
var kilit = LockService.getScriptLock();
kilit.waitLock(15000);
try {
var d = masaOku(); if (!d) return { tamam: false, metin: 'Veri yok' };
d.kilit = null; d.acilHata = null; masaYaz(d); console.log('Kilit kaldırıldı'); _telegram('Kilit kaldırıldı.');
return { tamam: true, metin: 'Kilit kaldırıldı.' };
} finally { kilit.releaseLock(); }
}
function _mexcSync(yontem, yol, param) {
var key = _ozellik('MEXC_API_KEY'), secret = _ozellik('MEXC_API_SECRET');
if (!key || !secret) throw new Error('MEXC_API_KEY veya MEXC_API_SECRET Script Özelliklerinde yok');
var E = _require('trader-masasi/emir.js');
var taban = 'https://contract.mexc.com', zaman = String(Date.now()), metin = '', url = taban + yol;
var headers = { ApiKey: key, 'Request-Time': zaman };
var sec = { method: yontem.toLowerCase(), muteHttpExceptions: true, followRedirects: true, headers: headers };
if (yontem.toLowerCase() === 'get') {
metin = Object.keys(param || {}).sort().map(function (k) { return k + '=' + encodeURIComponent(param[k]); }).join('&');
if (metin) url += '?' + metin;
} else {
metin = JSON.stringify(param || {});
sec.payload = metin; sec.contentType = 'application/json';
}
headers.Signature = E.imza(secret, key + zaman + metin);
var r = UrlFetchApp.fetch(url, sec), t = r.getContentText(), j = null;
try { j = JSON.parse(t); } catch (e) { throw new Error('MEXC yanıtı okunamadı (HTTP ' + r.getResponseCode() + ')'); }
if (!j || j.success !== true) throw new Error('MEXC hata ' + (j && j.code) + ': ' + (j && j.message || 'bilinmiyor'));
return j.data;
}
function _canliBorsaOkuSync(mevcutAcik, hibritSwings) {
var E = _require('trader-masasi/emir.js');
var Hb = _require('trader-masasi/hibrit.js');
var assets = _mexcSync('get', '/api/v1/private/account/assets', {}) || [];
var u = assets.filter(function (x) { return x.currency === 'USDT'; })[0] || {};
var poz = _mexcSync('get', '/api/v1/private/position/open_positions', {}) || [];
var em = _mexcSync('get', '/api/v1/private/order/list/open_orders', { page_num: 1, page_size: 50 }) || [];
var profSem = {}, hibSem = {};
(mevcutAcik || []).forEach(function (p) { if (p.canli) profSem[p.coin + '_USDT'] = true; });
Object.keys(hibritSwings || {}).forEach(function (c) { var p = hibritSwings[c]; if (p && p.canli) hibSem[c + '_USDT_' + p.side] = true; });
var fiyatMap = {}, csMap = {};
if (poz.length) {
try {
var rt = _fetch('https://contract.mexc.com/api/v1/contract/ticker');
if (rt.getResponseCode() === 200) {
var jt = JSON.parse(rt.getContentText());
if (jt && Array.isArray(jt.data)) jt.data.forEach(function (x) { fiyatMap[x.symbol] = Number(x.lastPrice); });
}
} catch (e) {}
try {
var rd = _fetch('https://contract.mexc.com/api/v1/contract/detail');
if (rd.getResponseCode() === 200) {
var jd = JSON.parse(rd.getContentText());
if (jd && Array.isArray(jd.data)) jd.data.forEach(function (x) { csMap[x.symbol] = Number(x.contractSize); });
}
} catch (e) {}
}
return {
mod: _ozellik('MASA_MODU') || 'kagit',
zaman: Date.now(),
ozkaynak: Number(u.equity) || 0,
kullanilabilir: Number(u.availableBalance) || 0,
pozisyonlar: poz.map(function (x) {
var yon = Number(x.positionType) === 1 ? 'long' : 'short';
var giris = Number(x.holdAvgPrice), adet = Number(x.holdVol), son = fiyatMap[x.symbol] || null, cs = csMap[x.symbol] || null;
var pnl = son > 0 && giris > 0 && cs > 0 && adet > 0 ? (son - giris) * adet * cs * (yon === 'long' ? 1 : -1) : null;
var kaynak = (hibSem[x.symbol + '_' + yon]) ? 'hibrit' : (profSem[x.symbol] && yon === 'long') ? 'profesor' : 'elle';
return { sembol: x.symbol, yon: yon, adet: adet, giris: giris, son: son, pnl: pnl, kal: Number(x.leverage), bizim: kaynak !== 'elle', kaynak: kaynak };
}),
emirler: em.map(function (x) {
var kaynak = Hb.bizim(x) ? 'hibrit' : E.bizim(x) ? 'profesor' : 'elle';
return { sembol: x.symbol, fiyat: Number(x.price), adet: Number(x.vol), bizim: kaynak !== 'elle', kaynak: kaynak, orderId: x.orderId ? String(x.orderId) : null };
})
};
}
function _hibritBorsaApi() {
var key = _ozellik('MEXC_API_KEY'), sec = _ozellik('MEXC_API_SECRET');
if (!key || !sec) return null;
var E = _require('trader-masasi/emir.js');
return {
hesap: function () { var l = _mexcSync('get', '/api/v1/private/account/assets', {}) || [], u = l.filter(function (x) { return x.currency === 'USDT'; })[0] || {}; return { ozkaynak: Number(u.equity) || 0, kullanilabilir: Number(u.availableBalance) || 0 }; },
pozisyonlar: function () { return _mexcSync('get', '/api/v1/private/position/open_positions', {}) || []; },
emirler: function () { return _mexcSync('get', '/api/v1/private/order/list/open_orders', { page_num: 1, page_size: 50 }) || []; },
emirDurum: function (sym, oid) { try { return _mexcSync('get', '/api/v1/private/order/external/' + sym + '/' + oid, {}); } catch (e) { if (/2013|not exist|bulunamad/i.test(e.message)) return null; throw e; } },
detay: function (sym) { var r = _fetch('https://contract.mexc.com/api/v1/contract/detail?symbol=' + sym), j = JSON.parse(r.getContentText()); if (!j || !j.success) throw new Error('detay yok'); return j.data; },
ac: function (govde) { return _mexcSync('post', '/api/v1/private/order/create', govde); },
iptal: function (id) { return _mexcSync('post', '/api/v1/private/order/cancel', [String(id)]); },
kapat: function (poz) { return _mexcSync('post', '/api/v1/private/order/create', E.kapatGovde(poz)); },
stoplar: function () { return _mexcSync('get', '/api/v1/private/stoporder/list/orders', { is_finished: 0, page_num: 1, page_size: 50 }) || []; },
stopIptal: function (idler) { return _mexcSync('post', '/api/v1/private/stoporder/cancel', idler.map(function (x) { return { stopPlanOrderId: x }; })); },
bildir: function (m) { console.log('[hibrit] ' + m); _telegram(m); }
};
}
function _kapanmisBar(d, adim, sn) {
if (!d || !Array.isArray(d.time)) return null;
return d.time.map(function (x, n) { return { time: x, open: +d.open[n], high: +d.high[n], low: +d.low[n], close: +d.close[n], vol: +d.vol[n] }; }).filter(function (m) { return m.time + adim <= sn; });
}
function hibrit5dk(zorla) {
if (!_cacheKilitAl('PROF_HIBRIT', 120)) return null;
try {
var Hb = _require('trader-masasi/hibrit.js');
var hb = hibritOku();
if (!hb.aktif && !zorla) return null;
var d = masaOku();
var masaKilit = d && d.kilit ? d.kilit : null;
var simdi = Date.now(), sn = Math.floor(simdi / 1000);
var urls = [], uMap = {};
Hb.COINS.forEach(function (c) {
var u15 = 'https://contract.mexc.com/api/v1/contract/kline/' + c + '_USDT?interval=Min15&start=' + (sn - 900 * 120) + '&end=' + sn;
var u4 = 'https://contract.mexc.com/api/v1/contract/kline/' + c + '_USDT?interval=Hour4&start=' + (sn - 14400 * 100) + '&end=' + sn;
urls.push(u15, u4); uMap[c] = { u15: u15, u4: u4 };
});
var reqs = urls.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true }; });
var resler = UrlFetchApp.fetchAll(reqs), raw = {};
for (var i = 0; i < resler.length; i++) {
try { if (resler[i].getResponseCode() === 200) raw[urls[i]] = JSON.parse(resler[i].getContentText()); } catch (e) {}
}
var veriler = {};
Hb.COINS.forEach(function (c) {
var j15 = raw[uMap[c].u15], j4 = raw[uMap[c].u4];
veriler[c] = {
m15: j15 && j15.data ? _kapanmisBar(j15.data, 900, sn) : null,
h4: j4 && j4.data ? _kapanmisBar(j4.data, 14400, sn) : null
};
});
var riskOzel = Number(_ozellik('HIBRIT_RISK')) || Hb.AYAR.risk;
var borsaApi = hb.mod === 'acik' ? _hibritBorsaApi() : null;
var sonuc = Hb.hibritTur(hb, veriler, borsaApi, { simdi: simdi, kilit: masaKilit, risk: riskOzel });
hibritYaz(sonuc);
return sonuc;
} finally { _cacheKilitBirak('PROF_HIBRIT'); }
}
function _hibritTetikleyiciKur() {
var varMi = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'hibrit5dk'; });
if (!varMi) ScriptApp.newTrigger('hibrit5dk').timeBased().everyMinutes(5).create();
}
function hibritAyarWeb(anahtar, aktif, mod) {
if (!_masaYetkili(anahtar, true)) throw new Error('Yetkisiz erişim');
var kilit = LockService.getScriptLock();
kilit.waitLock(15000);
var aktifMi = false;
try {
var hb = hibritOku();
if (typeof aktif === 'boolean') hb.aktif = aktif;
if (mod === 'kuru' || mod === 'acik') {
if (mod === 'acik' && hb.mod !== 'acik' && hb.swings) {
Object.keys(hb.swings).forEach(function (c) { if (!hb.swings[c].canli) delete hb.swings[c]; });
hb.gunPct = 0; hb.gunDurdu = false;
}
hb.mod = mod;
}
aktifMi = !!hb.aktif;
if (aktifMi) { try { _hibritTetikleyiciKur(); } catch (e) {} }
hibritYaz(hb);
} finally { kilit.releaseLock(); }
if (aktifMi) { try { hibrit5dk(true); } catch (e) {} }
var sh = hibritOku();
return { tamam: true, aktif: !!sh.aktif, mod: sh.mod || 'kuru', metin: 'Majör-5 Hibrit: ' + (sh.aktif ? ('AKTİF (' + (sh.mod === 'acik' ? 'CANLI' : 'KURU') + ')') : 'PASİF') };
}
function acilDurdurSync() {
var kilit = LockService.getScriptLock();
kilit.waitLock(15000);
try {
var E = _require('trader-masasi/emir.js'), Hb = _require('trader-masasi/hibrit.js');
var d = masaOku() || { acik: [], kapali: [] }, hb = hibritOku(), simdi = Date.now();
d.kilit = simdi;
hb.aktif = false;
var key = _ozellik('MEXC_API_KEY'), sec = _ozellik('MEXC_API_SECRET');
if (!key || !sec) {
d.acilHata = null; masaYaz(d); hibritYaz(hb);
return { rapor: [], hata: [], metin: 'ACİL DURDURMA: Anahtar yok, yalnız kilit kondu ve Hibrit pasife alındı.' };
}
var canliCoin = {}, hibCoin = {}, rapor = [], hata = [];
(d.acik || []).forEach(function (p) { if (p.canli) canliCoin[p.coin + '_USDT'] = true; });
if (hb.swings) Object.keys(hb.swings).forEach(function (c) { var p = hb.swings[c]; if (p && p.canli) hibCoin[c + '_USDT_' + (p.side === 'long' ? 1 : 2)] = true; });
try {
var em = _mexcSync('get', '/api/v1/private/order/list/open_orders', { page_num: 1, page_size: 50 }) || [];
var iptal = em.filter(function (o) { return E.bizim(o) || Hb.bizim(o) || (canliCoin[o.symbol] && Number(o.side) === 1); });
iptal.forEach(function (o) {
try { _mexcSync('post', '/api/v1/private/order/cancel', [String(o.orderId)]); rapor.push(o.symbol + ' emri iptal'); }
catch (ex) { hata.push(o.symbol + ' emir iptal: ' + ex.message); }
});
} catch (e) { hata.push('emir listesi: ' + e.message); }
var pozOkundu = false, acikKaldi = {};
try {
var tumPoz = _mexcSync('get', '/api/v1/private/position/open_positions', {}) || [];
pozOkundu = true;
var poz = tumPoz.filter(function (x) {
var pt = Number(x.positionType);
return (canliCoin[x.symbol] && pt === 1) || hibCoin[x.symbol + '_' + pt];
});
poz.forEach(function (x) {
var anahtar = x.symbol + '_' + Number(x.positionType);
try {
_mexcSync('post', '/api/v1/private/order/create', E.kapatGovde(x));
rapor.push(x.symbol + ' ' + (Number(x.positionType) === 1 ? 'LONG' : 'SHORT') + ' pozisyonu kapatıldı');
} catch (ex) {
acikKaldi[anahtar] = true;
hata.push(x.symbol + ' kapatma: ' + ex.message);
}
});
} catch (e) { hata.push('pozisyon listesi: ' + e.message); }
try {
var st = (_mexcSync('get', '/api/v1/private/stoporder/list/orders', { is_finished: 0, page_num: 1, page_size: 50 }) || []).filter(function (s) {
var pt = s.positionType == null ? 1 : Number(s.positionType);
return (canliCoin[s.symbol] && pt === 1) || hibCoin[s.symbol + '_' + pt];
});
if (st.length) { _mexcSync('post', '/api/v1/private/stoporder/cancel', st.map(function (s) { return { stopPlanOrderId: s.id }; })); rapor.push(st.length + ' stop emri iptal'); }
} catch (e) { hata.push('stop iptal: ' + e.message); }
// Kısmi hata olsa bile gerçekten kapanan pozisyonları temizle, kapanamayanları ekranda bırak
if (pozOkundu) {
d.acik = (d.acik || []).filter(function (p) {
if (!p.canli) return true;
if (acikKaldi[p.coin + '_USDT_1']) return true;
d.kapali = d.kapali || [];
d.kapali.push({ coin: p.coin, trader: p.trader, t: p.t, bitis: Math.floor(simdi / 1000), giris: p.giris || null, stop: p.stop0 || p.stop, r: 0, neden: 'acil', sanal: false, gozlem: false, canli: true, vol: p.vol });
return false;
});
if (hb.swings) {
Object.keys(hb.swings).forEach(function (c) {
var p = hb.swings[c];
if (p && p.canli && !acikKaldi[c + '_USDT_' + (p.side === 'long' ? 1 : 2)]) delete hb.swings[c];
});
}
}
d.acilHata = hata.length ? hata.join(' | ') : null;
masaYaz(d);
hibritYaz(hb);
var metin = 'ACİL DURDURMA: kilit kondu, Hibrit pasife alındı. ' + (rapor.length ? rapor.join('; ') : 'borsada bot emri/pozisyonu yoktu') + (hata.length ? '. HATA: ' + hata.join(' | ') + ' — MEXC\'i elle kontrol edin.' : '.');
_telegram(metin);
return { rapor: rapor, hata: hata, metin: metin };
} finally { kilit.releaseLock(); }
}
function acilDurdurWeb(anahtar) {
if (!_masaYetkili(anahtar, true)) throw new Error('Yetkisiz erişim');
return acilDurdurSync();
}
function kilidiAcWeb(anahtar) {
if (!_masaYetkili(anahtar, true)) throw new Error('Yetkisiz erişim');
return kilidiAc();
}
async function kur() {
ScriptApp.getProjectTriggers().forEach(function (t) { var fn = t.getHandlerFunction(); if (fn === 'saatlik' || fn === 'hibrit5dk') ScriptApp.deleteTrigger(t); });
ScriptApp.newTrigger('saatlik').timeBased().everyHours(1).create();
ScriptApp.newTrigger('hibrit5dk').timeBased().everyMinutes(5).create();
_dosya();
console.log('Saatlik + 5dk Hibrit tetikleyicileri kuruldu; ilk tarama başlıyor');
return saatlik();
}
function durum() {
var s = masaOku();
if (!s) { console.log('Henüz veri yok'); return 'yok'; }
var m = 'Son tarama ' + new Date(s.zaman).toISOString() + ' · ' + s.taranan + ' coin · BTC ' + s.btcYon + ' · açık ' + s.ozet.havuz.acik + '/' + s.ozet.havuz.maxAcik + ' · kapanan ' + s.kapali.length + ' · Profesör bugün ' + JSON.stringify(s.ozet.profesor) + ' · hata ' + s.hatalar.length;
console.log(m); return m;
}
function doGet(e) {
var p = (e && e.parameter) || {};
if (p.veri) {
if (!_masaYetkili(p.k, false)) return ContentService.createTextOutput(JSON.stringify({ hata: 'Yetkisiz' })).setMimeType(ContentService.MimeType.JSON);
return ContentService.createTextOutput(veriAl(p.k)).setMimeType(ContentService.MimeType.JSON);
}
if (!_masaYetkili(p.k, false)) return HtmlService.createHtmlOutput('<!doctype html><meta charset="utf-8"><p>Yetkisiz erişim.</p>').setTitle('Yetkisiz');
var html = HtmlService.createHtmlOutputFromFile('index').getContent();
var authJson = JSON.stringify({ k: String(p.k || ''), yazma: _masaYetkili(p.k, true) }).replace(/</g, '\\u003c');
html = html.replace('__MASA_AUTH__', authJson);
return HtmlService.createHtmlOutput(html).setTitle('Trader Masası · Profesör').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}
function veriAl(anahtar) {
if (!_masaYetkili(anahtar, false)) throw new Error('Yetkisiz erişim');
var j = masaOku();
if (!j) {
try { j = JSON.parse(masaMetin()); } catch (e) { j = null; }
}
if (!j || typeof j !== 'object') j = {};
j.hibrit = hibritOku();
if (_ozellik('MEXC_API_KEY') && _ozellik('MEXC_API_SECRET')) {
try { j.borsa = _canliBorsaOkuSync(j.acik, j.hibrit.swings); j.borsaHata = null; }
catch (e) { j.borsaHata = String(e && e.message || e); }
} else {
j.borsaHata = 'MEXC API anahtarı (MEXC_API_KEY / MEXC_API_SECRET) bu Apps Script projesinin Komut Dosyası Özelliklerinde tanımlı değil.';
}
return JSON.stringify(j);
}
