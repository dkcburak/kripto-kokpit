'use strict';
// Hibrit grid gerçek emir katmanı testi: Kod.gs anlık görüntüsüne yama uygulanır, sahte borsa ile hibritTur çalıştırılır.
var fs = require('fs'), path = require('path'), assert = require('assert');
var Y = require('../apps-script/grid-canli-yama.js');
var kaynak = fs.readFileSync(path.join(__dirname, '../apps-script/canli/Kod.gs'), 'utf8');
// Dar adım canlıda uygulandı (3 Ara 2026); anlık görüntü eskiyse testte de uygula
kaynak = kaynak.replace('Math.max(2 * r.atr, cl * 0.024)', 'Math.max(1 * r.atr, cl * 0.012)').replace('if (step / cl < 0.005) return;', 'if (step / cl < 0.0025) return;');

function yukle(metin, mod) {
  metin = metin.replace("gridCanli: 'kuru',", "gridCanli: '" + mod + "',");
  var bas = metin.indexOf('var __MODUL'), son = metin.indexOf('var MASA_AYAR');
  assert(bas >= 0 && son > bas, 'modül bloğu bulunamadı');
  var f = new Function(metin.slice(bas, son) + '\nreturn { M: __MODUL, R: (typeof _require === "function" ? _require : null) };');
  var o = f(), cache = {};
  function req(ad) {
    ad = ad.replace(/^\.\//, 'trader-masasi/');
    if (cache[ad]) return cache[ad].exports;
    var fn = o.M[ad] || o.M[ad.replace('trader-masasi/', '')]; if (!fn) throw new Error('modül yok: ' + ad);
    var m = { exports: {} }; cache[ad] = m; fn(m, m.exports, req); return m.exports;
  }
  return req('trader-masasi/hibrit.js');
}

var S15 = 900, S4 = 14400, T0 = 1796000400 - 1796000400 % S4;
function yatayVeri(fiyat, n15, sonMumlar) {
  var h4 = [], m15 = [], i;
  for (i = 0; i < 120; i++) { var d = (i % 2 ? 1 : -1) * fiyat * 0.002; h4.push({ time: T0 - (120 - i) * S4, open: fiyat - d, high: fiyat + Math.abs(d) * 1.5, low: fiyat - Math.abs(d) * 1.5, close: fiyat + d, vol: 100 }); }
  for (i = 0; i < n15; i++) { var e = (i % 2 ? 1 : -1) * fiyat * 0.0005; m15.push({ time: T0 + i * S15, open: fiyat - e, high: fiyat + Math.abs(e) * 2, low: fiyat - Math.abs(e) * 2, close: fiyat + e, vol: 100 }); }
  (sonMumlar || []).forEach(function (m, k) { m.time = T0 + (n15 + k) * S15; m.vol = 100; m15.push(m); });
  return { h4: h4, m15: m15 };
}
function borsa(ozk) {
  var b = { ac: [], iptal: [], kapat: [], stopIptal: [], poz: [], emir: {}, stop: [] };
  b.api = {
    hesap: function () { return { ozkaynak: ozk, kullanilabilir: ozk }; },
    pozisyonlar: function () { return b.poz; },
    emirler: function () { return Object.keys(b.emir).filter(function (k) { return b.emir[k].state === 2; }).map(function (k) { return { symbol: b.emir[k].symbol, externalOid: k, orderId: b.emir[k].orderId }; }); },
    emirDurum: function (sym, oid) { return b.emir[oid] || null; },
    detay: function (sym) { return { contractSize: sym === 'XRP_USDT' ? 1 : 0.0001, minVol: 1, priceUnit: sym === 'XRP_USDT' ? 0.0001 : 0.1 }; },
    ac: function (g) { b.ac.push(g); b.emir[g.externalOid] = { symbol: g.symbol, orderId: 'E' + b.ac.length, state: 2, vol: g.vol, price: g.price }; return 'E' + b.ac.length; },
    iptal: function (id) { b.iptal.push(id); },
    kapat: function (p) { b.kapat.push(p); },
    stoplar: function () { return b.stop; },
    stopIptal: function (ids) { b.stopIptal.push(ids); },
    bildir: function () {}
  };
  return b;
}
function veriSeti(xrp) {
  // Yalnız XRP yatay rejimde grid adayı olsun diye diğer coinlere veri verilmez (BTC hariç: rejim için şart)
  return { BTC: yatayVeri(52000, 60), XRP: xrp };
}

var yamali = Y.yama(kaynak);

// 1) kapalı: gerçek emir yok, davranış eski kağıt grid
(function () {
  var H = yukle(yamali, 'kapali'), b = borsa(130), hb = H.bosHibrit(); hb.aktif = true; hb.mod = 'acik';
  H.hibritTur(hb, veriSeti(yatayVeri(2.0, 60)), b.api, { simdi: (T0 + 61 * S15) * 1000 });
  assert.strictEqual(b.ac.length, 0, 'kapalı modda emir gitmemeli');
  assert(hb.grids.XRP || hb.grids.BTC, 'kağıt grid kurulmalı: ' + JSON.stringify(hb.rejimler) + ' ' + JSON.stringify(hb.hatalar));
  assert(!Object.keys(hb.grids).some(function (k) { return hb.grids[k].canli; }));
})();

// 2) kuru: gövde kaydedilir, gönderilmez
(function () {
  var H = yukle(yamali, 'kuru'), b = borsa(130), hb = H.bosHibrit(); hb.aktif = true; hb.mod = 'acik';
  H.hibritTur(hb, veriSeti(yatayVeri(2.0, 60)), b.api, { simdi: (T0 + 61 * S15) * 1000 });
  assert.strictEqual(b.ac.length, 0, 'kuru modda emir gitmemeli');
  assert(hb.gridKuru && hb.gridKuru.length >= 1, 'kuru gövde kaydı olmalı: ' + JSON.stringify(hb.hatalar));
  var g = hb.gridKuru[0].govde;
  assert.strictEqual(g.side, 1); assert.strictEqual(g.type, 1); assert(g.stopLossPrice < g.price && g.takeProfitPrice > g.price);
})();

// 3) acik: 1 coin, 2 kademe emir; dolum, kâr, yeniden kurma; kırılımda iptal + kapat
(function () {
  var H = yukle(yamali, 'acik'), b = borsa(130), hb = H.bosHibrit(); hb.aktif = true; hb.mod = 'acik';
  var xrp = yatayVeri(2.0, 60);
  H.hibritTur(hb, { BTC: yatayVeri(52000, 60), XRP: xrp }, b.api, { simdi: (T0 + 61 * S15) * 1000 });
  var canliCoin = Object.keys(hb.grids).filter(function (k) { return hb.grids[k].canli; });
  assert.strictEqual(canliCoin.length, 1, 'tek coinde gerçek grid: ' + JSON.stringify(hb.hatalar));
  var c = canliCoin[0], g = hb.grids[c];
  assert.strictEqual(b.ac.length, 2, '2 kademe emri');
  assert.strictEqual(g.slots.length, 2);
  b.ac.forEach(function (o) { assert.strictEqual(o.symbol, c + '_USDT'); assert(o.vol >= 1); assert.strictEqual(o.leverage, 5); assert(o.stopLossPrice < o.price && o.takeProfitPrice > o.price); });
  var not = b.ac[0].vol * b.ac[0].price * (c === 'XRP' ? 1 : 0.0001);
  assert(not <= 130 * 0.05 + 1e-9, 'kademe tutarı özkaynağın %5 üstünde olmamalı: ' + not);
  // Tur 2: 1. kademe doldu
  var s1 = g.slots[0], s2 = g.slots[1];
  b.emir[s1.oid].state = 3; b.emir[s1.oid].dealAvgPrice = s1.buy; b.emir[s1.oid].dealVol = s1.vol;
  b.poz = [{ symbol: c + '_USDT', positionType: 1, holdVol: s1.vol, holdAvgPrice: s1.buy, leverage: 5, openType: 1, positionId: 7 }];
  var veri = { BTC: yatayVeri(52000, 61), XRP: yatayVeri(2.0, 61) };
  H.hibritTur(hb, veri, b.api, { simdi: (T0 + 62 * S15) * 1000 });
  assert(hb.grids[c] && hb.grids[c].slots[0].filled, 'dolum işlenmeli: ' + JSON.stringify(hb.hatalar));
  assert.strictEqual(hb.kapali.length, 0, 'yeni dolan kademe kapanmış sayılmamalı');
  // Tur 3: borsada pozisyon kalmadı (kademe kârı), fiyat dipte değil → grid_tp + kademe yeniden kurulur
  b.poz = [];
  veri = { BTC: yatayVeri(52000, 62), XRP: yatayVeri(2.0, 62) };
  var acOnce = b.ac.length;
  H.hibritTur(hb, veri, b.api, { simdi: (T0 + 63 * S15) * 1000 });
  assert.strictEqual(hb.kapali.length, 1); assert.strictEqual(hb.kapali[0].neden, 'grid_tp'); assert(hb.kapali[0].canli && hb.kapali[0].pnlPct > 0);
  assert.strictEqual(b.ac.length, acOnce + 1, 'boşalan kademe yeniden kurulmalı');
  // Tur 4: fiyat alt stopun altına iner → açık emirler iptal, grid silinir
  var gg = hb.grids[c], dusuk = gg.lowStop * 0.995;
  var kir = yatayVeri(c === 'XRP' ? 2.0 : 52000, 63, [{ open: gg.center, high: gg.center, low: dusuk, close: dusuk }]);
  veri = { BTC: c === 'BTC' ? kir : yatayVeri(52000, 64), XRP: c === 'XRP' ? kir : yatayVeri(2.0, 64) };
  H.hibritTur(hb, veri, b.api, { simdi: (T0 + 65 * S15) * 1000 });
  assert(!hb.grids[c] || !hb.grids[c].canli, 'kırılımda gerçek grid kapanmalı');
  assert(b.iptal.length >= 2, 'bekleyen kademe emirleri iptal edilmeli: ' + b.iptal.length);
  assert.strictEqual(b.kapat.length, 0, 'dolu kademe yokken pozisyon kapatılmamalı (elle açılan pozisyona dokunma)');
})();

// 4) acik: dolu kademe varken kırılım → yalnız grid hacmi kadar kapatılır
(function () {
  var H = yukle(yamali, 'acik'), b = borsa(130), hb = H.bosHibrit(); hb.aktif = true; hb.mod = 'acik';
  H.hibritTur(hb, { BTC: yatayVeri(52000, 60), XRP: yatayVeri(2.0, 60) }, b.api, { simdi: (T0 + 61 * S15) * 1000 });
  var c = Object.keys(hb.grids).filter(function (k) { return hb.grids[k].canli; })[0], g = hb.grids[c], s1 = g.slots[0];
  b.emir[s1.oid].state = 3; b.emir[s1.oid].dealAvgPrice = s1.buy; b.emir[s1.oid].dealVol = s1.vol;
  b.poz = [{ symbol: c + '_USDT', positionType: 1, holdVol: s1.vol + 10, holdAvgPrice: s1.buy, leverage: 5, openType: 1, positionId: 7 }]; // +10: elle açılmış ek hacim
  H.hibritTur(hb, { BTC: yatayVeri(52000, 61), XRP: yatayVeri(2.0, 61) }, b.api, { simdi: (T0 + 62 * S15) * 1000 });
  var dusuk = g.lowStop * 0.995, taban = c === 'XRP' ? 2.0 : 52000;
  var kir = yatayVeri(taban, 62, [{ open: g.center, high: g.center, low: dusuk, close: dusuk }]);
  H.hibritTur(hb, { BTC: c === 'BTC' ? kir : yatayVeri(52000, 63), XRP: c === 'XRP' ? kir : yatayVeri(2.0, 63) }, b.api, { simdi: (T0 + 64 * S15) * 1000 });
  assert.strictEqual(b.kapat.length, 1, 'dolu kademe kapatılmalı: ' + JSON.stringify(hb.hatalar));
  assert.strictEqual(b.kapat[0].holdVol, s1.vol, 'yalnız grid hacmi kapatılmalı');
  assert(hb.kapali.some(function (k) { return k.neden === 'grid_stop' && k.canli; }));
  assert(!hb.grids[c] || !hb.grids[c].canli);
  assert(hb.cooldown[c] > 0, 'kırılım sonrası bekleme süresi konmalı');
})();

// 5) pozisyon sınırı doluysa gerçek grid kurulmaz
(function () {
  var H = yukle(yamali, 'acik'), b = borsa(130), hb = H.bosHibrit(); hb.aktif = true; hb.mod = 'acik';
  b.poz = [{ symbol: 'NEAR_USDT', positionType: 1, holdVol: 1 }, { symbol: 'SOL_USDT', positionType: 1, holdVol: 1 }, { symbol: 'ADA_USDT', positionType: 1, holdVol: 1 }];
  H.hibritTur(hb, { BTC: yatayVeri(52000, 60), XRP: yatayVeri(2.0, 60) }, b.api, { simdi: (T0 + 61 * S15) * 1000 });
  assert.strictEqual(b.ac.length, 0, 'sınır doluyken emir gitmemeli');
})();

console.log('grid-canli: 5 test geçti');
