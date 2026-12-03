'use strict';
// Hibrit grid gerçek emir katmanı (Burak kartı, 3 Ara 2026: "Dar adımlı grid gerçek açsın").
// Kod.gs metnine çapa bazlı yama uygular; aynı parçalar Apps Script editöründe de elle uygulanır.
// AYAR.gridCanli: 'kapali' (yalnız kağıt) | 'kuru' (emir gövdesi kaydedilir, gönderilmez) | 'acik' (gerçek emir).

var AYAR_ESKI = "gridLevels: 4,";
var AYAR_YENI = "gridLevels: 4,\ngridCanli: 'kuru',   // 'kapali' | 'kuru' | 'acik' (gerçek grid emri; Burak kartı 3 Ara 2026)\ngridCanliCoin: 1,    // aynı anda en fazla 1 coinde gerçek grid (trend tarafına yer kalsın)\ngridCanliKademe: 2,  // gerçek gridde coin başına en fazla 2 kademe";

var FN_CAPA = "// 3) Mevcut Yatay Gridleri ilerlet";
var FN = [
"// Gerçek grid yardımcıları (yalnız AYAR.gridCanli 'acik' ya da 'kuru' iken kullanılır)",
"function gridEmirKoy(c, g, sl) {",
"var sym = c + '_USDT';",
"try {",
"var det = borsaApi.detay(sym), cs = Number(det && det.contractSize), minVol = Number(det && det.minVol) || 1;",
"if (!(cs > 0)) { hatalar.push('grid ' + c + ': kontrat bilgisi yok'); return false; }",
"var vol = Math.floor(bHesap.ozkaynak * AYAR.gridAlloc / 100 / (sl.buy * cs));",
"if (vol < minVol) { hatalar.push('grid ' + c + ': kademe tutarı min kontratın altında'); return false; }",
"var tem = vol * sl.buy * cs / AYAR.kalMin;",
"if (bHesap.kullanilabilir > 0 && tem > bHesap.kullanilabilir * 0.9) { hatalar.push('grid ' + c + ': teminat yetersiz'); return false; }",
"var oid = oidUret('g' + sl.no, c, sn);",
"var govde = hibritAcGovde(sym, 'long', sl.buy, { vol: vol, kal: AYAR.kalMin }, g.lowStop, sl.sell, det, oid);",
"if (AYAR.gridCanli !== 'acik') {",
"hb.gridKuru = (hb.gridKuru || []).concat([{ t: simdi, coin: c, govde: govde }]).slice(-20);",
"return false;",
"}",
"var res = borsaApi.ac(govde);",
"sl.canli = true; sl.oid = oid; sl.vol = vol; sl.filled = false; sl.entry = 0;",
"sl.emirId = (res && typeof res === 'object') ? (res.orderId || res.id || null) : (res != null ? String(res) : null);",
"bSemDolu[sym] = true; bEmir.push({ symbol: sym });",
"if (bHesap.kullanilabilir > 0) bHesap.kullanilabilir = Math.max(0, bHesap.kullanilabilir - tem);",
"if (borsaApi.bildir) borsaApi.bildir('Hibrit grid emri: ' + c + ' kademe ' + sl.no + ' al ' + govde.price + ' · sat ' + govde.takeProfitPrice + ' · stop ' + govde.stopLossPrice + ' · ' + vol + ' kontrat');",
"return true;",
"} catch (e) { hatalar.push('grid emir ' + c + ': ' + String(e.message || e).slice(0, 60)); return false; }",
"}",
"function gridCanliKapat(c, g, neden, sonF) {",
"var sym = c + '_USDT', hacim = 0;",
"g.slots.forEach(function (sl) {",
"if (!sl.canli) return;",
"if (sl.filled) hacim += Number(sl.vol) || 0;",
"else if (sl.emirId) { try { borsaApi.iptal(sl.emirId); } catch (e) { hatalar.push('grid iptal ' + c + ': ' + String(e.message || e).slice(0, 40)); } }",
"});",
"try {",
"var pz = bPoz.filter(function (x) { return x.symbol === sym && Number(x.positionType) === 1; })[0];",
"if (pz && hacim > 0) { var kp = {}; Object.keys(pz).forEach(function (k) { kp[k] = pz[k]; }); kp.holdVol = Math.min(Number(pz.holdVol), hacim); borsaApi.kapat(kp); }",
"var stK = (borsaApi.stoplar() || []).filter(function (s) { return s.symbol === sym && (s.positionType == null || Number(s.positionType) === 1); });",
"if (stK.length) borsaApi.stopIptal(stK.map(function (s) { return s.id; }));",
"} catch (e) { hatalar.push('grid kapat ' + c + ': ' + String(e.message || e).slice(0, 50)); }",
"g.slots.forEach(function (sl) { if (sl.canli && sl.filled) kaydet(c, 'grid', 'long', ((sonF - sl.entry) / sl.entry - 0.0004) * AYAR.gridAlloc, neden, true); });",
"if (borsaApi.bildir) borsaApi.bildir('Hibrit grid kapandı: ' + c + ' (' + neden + ')');",
"hb.cooldown[c] = sn + 3600; // kırılımdan sonra 1 saat aynı coinde gerçek grid kurma",
"delete hb.grids[c];",
"}",
"function gridCanliIlerle(c, g, v, kind) {",
"var sym = c + '_USDT', son = v.m15[v.m15.length - 1], sonF = son.close;",
"try {",
"g.slots.forEach(function (sl) {",
"sl.yeni = false;",
"if (!sl.canli || sl.filled || !sl.oid) return;",
"var o = borsaApi.emirDurum(sym, sl.oid), st = o ? Number(o.state) : 0;",
"if (o && o.orderId && !sl.emirId) sl.emirId = String(o.orderId);",
"if (st === 3) {",
"sl.filled = true; sl.yeni = true; sl.entry = Number(o.dealAvgPrice) || sl.buy; sl.vol = Number(o.dealVol) || sl.vol;",
"if (borsaApi.bildir) borsaApi.bildir('Hibrit grid dolum: ' + c + ' kademe ' + sl.no + ' ' + sl.vol + ' @ ' + sl.entry);",
"} else if (st === 4 || st === 5) { sl.oid = null; sl.emirId = null; }",
"});",
"} catch (e) { hatalar.push('grid borsa ' + c + ': ' + String(e.message || e).slice(0, 50)); return; }",
"// Borsadaki long hacmi beklenenden azsa en düşük satış fiyatlı kademe(ler) kapanmıştır (TP ya da stop)",
"var pz = bPoz.filter(function (x) { return x.symbol === sym && Number(x.positionType) === 1; })[0], hold = pz ? Number(pz.holdVol) : 0;",
"var eski = g.slots.filter(function (sl) { return sl.canli && sl.filled && !sl.yeni; }).sort(function (a, b) { return a.sell - b.sell; });",
"var bek = eski.reduce(function (t, sl) { return t + (Number(sl.vol) || 0); }, 0);",
"var dipte = v.m15.some(function (m) { return m.time > (g.sonT || 0) && m.low <= g.lowStop; }) || sonF <= g.lowStop;",
"while (eski.length && bek > hold) {",
"var sl = eski.shift(); bek -= Number(sl.vol) || 0;",
"var cikis = dipte ? g.lowStop : sl.sell;",
"kaydet(c, 'grid', 'long', ((cikis - sl.entry) / sl.entry - (dipte ? 0.0004 : 0.0001)) * AYAR.gridAlloc, dipte ? 'grid_stop' : 'grid_tp', true);",
"if (borsaApi.bildir) borsaApi.bildir('Hibrit grid ' + (dipte ? 'stop' : 'kâr') + ': ' + c + ' kademe ' + sl.no);",
"sl.filled = false; sl.oid = null; sl.emirId = null; sl.entry = 0;",
"}",
"var tavan = v.m15.some(function (m) { return m.time > (g.sonT || 0) && m.high >= g.highStop; });",
"g.sonT = son.time;",
"if (dipte || tavan || kind === 'down' || kind === 'up') { gridCanliKapat(c, g, dipte || kind === 'down' ? 'grid_stop' : 'grid_cikis', dipte ? g.lowStop : sonF); return; }",
"if (canli && bHesap && !hb.gunDurdu) g.slots.forEach(function (sl) { if (sl.canli && !sl.filled && !sl.oid && sonF > sl.buy) gridEmirKoy(c, g, sl); });",
"}",
""].join('\n');

var ILERLE_ESKI = "var g = hb.grids[c], v = veriler[c], r = hb.rejimler[c];\nif (!v || !v.m15 || !v.m15.length) return;\nvar kind = r ? r.kind : 'notr';";
var ILERLE_YENI = ILERLE_ESKI + "\nif (g.canli) { if (borsaApi) gridCanliIlerle(c, g, v, kind); return; }";

var KUR_ESKI = "hb.grids[g0.coin] = { coin: g0.coin, center: y(g0.cl), step: y(g0.step), lowStop: y(g0.cl - (AYAR.gridLevels + 1) * g0.step), highStop: y(g0.cl + 2 * g0.step), slots: slots, sonT: g0.t, zaman: simdi };";
var KUR_YENI = KUR_ESKI + [
"",
"var gY = hb.grids[g0.coin], symG = g0.coin + '_USDT';",
"gY.slots.forEach(function (sl, si) { sl.no = si + 1; });",
"var canliGridSay = Object.keys(hb.grids).filter(function (k) { return hb.grids[k].canli; }).length;",
"hb.gridNot = { t: simdi, coin: g0.coin, mod: hb.mod, canli: !!canli, hesap: !!bHesap, canliGrid: canliGridSay, semDolu: !!bSemDolu[symG], poz: bPoz.length, emir: bEmir.length, bekleme: sn < (hb.cooldown[g0.coin] || 0), hataOnce: hatalar.length };",
"if (AYAR.gridCanli !== 'kapali' && hb.mod === 'acik' && canli && bHesap && canliGridSay < AYAR.gridCanliCoin && sn >= (hb.cooldown[g0.coin] || 0) && !bSemDolu[symG] && bPoz.length + bEmir.length + AYAR.gridCanliKademe <= AYAR.maxToplamPoz) {",
"var konan = 0;",
"gY.slots.slice(0, AYAR.gridCanliKademe).forEach(function (sl) { if (gridEmirKoy(g0.coin, gY, sl)) konan++; });",
"if (konan > 0) { gY.canli = true; gY.slots = gY.slots.filter(function (sl) { return sl.canli; }); }",
"}",
"hb.gridNot.hata = hatalar.slice(hb.gridNot.hataOnce).join(' | ').slice(0, 200);"].join('\n');

function yama(metin) {
  var adimlar = [[AYAR_ESKI, AYAR_YENI], [FN_CAPA, FN + FN_CAPA], [ILERLE_ESKI, ILERLE_YENI], [KUR_ESKI, KUR_YENI]];
  adimlar.forEach(function (a) {
    var ilk = metin.indexOf(a[0]);
    if (ilk < 0 || metin.indexOf(a[0], ilk + 1) >= 0) throw new Error('çapa tek değil: ' + a[0].slice(0, 40));
    metin = metin.replace(a[0], function () { return a[1]; });
  });
  return metin;
}
module.exports = { yama: yama, AYAR_ESKI: AYAR_ESKI, AYAR_YENI: AYAR_YENI, FN_CAPA: FN_CAPA, FN: FN, ILERLE_ESKI: ILERLE_ESKI, ILERLE_YENI: ILERLE_YENI, KUR_ESKI: KUR_ESKI, KUR_YENI: KUR_YENI };
