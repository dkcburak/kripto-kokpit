// node test/apps-script.test.js — Apps Script paketi (Kod.gs + index.html) sahte Apps Script ortamında çalışır mı (ağ yok)
'use strict';
var assert = require('assert'), vm = require('vm'), crypto = require('crypto'), D = require('../apps-script/derle.js'), n = 0;
function t(ad, fn) { return Promise.resolve().then(fn).then(function () { n++; console.log('ok', ad); }); }
var SN = 1792450000 - (1792450000 % 86400);
function seri(adet, adim, bitis, fiyat, egim) { var o = []; for (var i = 0; i < adet; i++) { var p = fiyat + (i - adet) * egim + (i % 2) * 0.2; o.push({ time: bitis - (adet - i) * adim, open: p, high: p + 0.5, low: p - 0.5, close: p, vol: 1000 }); } return o; }
function paket(m) { return { success: true, data: { time: m.map(function (x) { return x.time; }), open: m.map(function (x) { return x.open; }), high: m.map(function (x) { return x.high; }), low: m.map(function (x) { return x.low; }), close: m.map(function (x) { return x.close; }), vol: m.map(function (x) { return x.vol; }) } }; }
function cevap(url) {
  var coinler = ['BTC', 'ETH', 'SOL'];
  if (/contract\/detail\?symbol=/.test(url)) return { success: true, data: { symbol: 'SOL_USDT', contractSize: 0.1, minVol: 1, priceUnit: 0.01 } };
  if (/private\/account\/assets/.test(url)) return { success: true, data: [{ currency: 'USDT', equity: 100, availableBalance: 100 }] };
  if (/open_positions|open_orders|stoporder/.test(url)) return { success: true, data: [] };
  if (/order\/create/.test(url)) return { success: true, data: { orderId: '777' } };
  if (/ticker$/.test(url)) return { success: true, data: coinler.map(function (c) { return { symbol: c + '_USDT', amount24: 9e8, lastPrice: 100, fundingRate: 0.0001 }; }) };
  if (/detail$/.test(url)) return { success: true, data: [] };
  if (/funding_rate/.test(url)) return { success: true, data: { resultList: [{ fundingRate: 0.0001 }, { fundingRate: 0.0001 }, { fundingRate: 0.0001 }] } };
  if (/tarayici\.json/.test(url)) return null; // GitHub yok: dKc planı okunamaz, hata listesine düşer
  if (/rss|feed/.test(url)) return '<rss><channel><item><title>Bitcoin steady</title><pubDate>' + new Date(SN * 1000).toUTCString() + '</pubDate><link>x</link></item></channel></rss>';
  var c = /kline\/([A-Z]+)_USDT\?interval=(\w+)/.exec(url); if (!c) return null;
  if (c[2] === 'Day1') return paket(seri(270, 86400, SN, 100, 0.1));
  if (c[2] === 'Min60') return paket(seri(48, 3600, SN, 100, 0));
  var h4 = seri(80, 14400, SN, 100, 0);
  if (c[1] === 'SOL') { var k = h4[79]; k.open = 100.5; k.high = 106; k.low = 100; k.close = 105; k.vol = 4000; }
  return paket(h4);
}
var SahteDate = class extends Date { constructor() { if (arguments.length) super(...arguments); else super(SN * 1000); } static now() { return SN * 1000; } };
function ortam() {
  var dosyalar = {}, ozellik = {}, tetikler = [], istekler = [], html = null, kilitli = false;
  function dosya(id) { return { getId: function () { return id; }, getBlob: function () { return { getDataAsString: function () { return dosyalar[id]; } }; }, setContent: function (s) { dosyalar[id] = s; } }; }
  var s = {
    console: console, Date: SahteDate, Math: Math, JSON: JSON, Promise: Promise, Error: Error, Number: Number, String: String, Array: Array, Object: Object, RegExp: RegExp, encodeURIComponent: encodeURIComponent, setTimeout: setTimeout,
    UrlFetchApp: { fetch: function (url, o) { istekler.push(url); (s.ic.secenekler = s.ic.secenekler || []).push({ url: url, o: o }); var c = cevap(url); return { getResponseCode: function () { return c === null ? 404 : 200; }, getContentText: function () { return typeof c === 'string' ? c : JSON.stringify(c); } }; } },
    Utilities: { sleep: function () { }, Charset: { UTF_8: 'utf8' }, computeHmacSha256Signature: function (m, k) { return Array.from(crypto.createHmac('sha256', k).update(m).digest()).map(function (b) { return b > 127 ? b - 256 : b; }); } },
    PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return ozellik[k] || null; }, setProperty: function (k, v) { ozellik[k] = v; } }; } },
    DriveApp: { createFile: function (ad, icerik) { var id = 'd' + Object.keys(dosyalar).length; dosyalar[id] = icerik; return dosya(id); }, getFileById: function (id) { if (!(id in dosyalar)) throw new Error('yok'); return dosya(id); } },
    LockService: { getScriptLock: function () { return { tryLock: function () { if (kilitli) return false; kilitli = true; return true; }, releaseLock: function () { kilitli = false; } }; } },
    ScriptApp: { getProjectTriggers: function () { return tetikler.slice(); }, deleteTrigger: function (x) { tetikler.splice(tetikler.indexOf(x), 1); }, newTrigger: function (fn) { return { timeBased: function () { return { everyHours: function (h) { return { create: function () { var x = { getHandlerFunction: function () { return fn; }, saat: h }; tetikler.push(x); return x; } }; } }; } }; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (s) { return { icerik: s, setMimeType: function () { return this; } }; } },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 1 }, createHtmlOutputFromFile: function (ad) { html = ad; var o = { dosya: ad, setTitle: function () { return o; }, addMetaTag: function () { return o; }, setXFrameOptionsMode: function () { return o; } }; return o; } }
  };
  s.globalThis = s; s.ic = { dosyalar: dosyalar, ozellik: ozellik, tetikler: tetikler, istekler: istekler };
  return s;
}
var P = D.derle(require('path').join(require('os').tmpdir(), 'profesor-apps-script-test'));
var testler = [
  t('Kod.gs sahte Apps Script ortamında yüklenir, imza şimi Node crypto ile aynı', function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    var E = s._require('trader-masasi/emir.js');
    assert.strictEqual(E.imza('gizli', 'metin'), crypto.createHmac('sha256', 'gizli').update('metin').digest('hex'));
    assert(s._require('trader-masasi/izle.js').izle, 'izle yok');
  }),
  t('kur(): saatlik tetikleyici tek, ilk tarama Drive dosyasına yazar; SOL kırılımı Profesör onayı alır', async function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    s.ic.tetikler.push({ getHandlerFunction: function () { return 'saatlik'; } }); // eski tetik temizlenmeli
    var r = await s.kur();
    assert.strictEqual(s.ic.tetikler.length, 1); assert.strictEqual(s.ic.tetikler[0].saat, 1);
    var id = s.ic.ozellik.MASA_DOSYA; assert(id, 'dosya kimliği yok');
    var j = JSON.parse(s.ic.dosyalar[id]);
    assert.strictEqual(j.mod, 'kagit'); assert.strictEqual(j.calisma.yer, 'apps-script');
    assert(j.kararlar.some(function (k) { return k.coin === 'SOL' && k.trader === 'kirilim' && k.karar === 'onay'; }), JSON.stringify(j.kararlar));
    assert(j.hatalar.some(function (h) { return /dKc/.test(h); }), 'GitHub yokken dKc hatası listelenmeli: ' + j.hatalar);
    assert(j.ozet.haberci.okunan >= 1, 'haberci RSS okumalı');
    assert(s.ic.istekler.some(function (u) { return /kline\/BTC_USDT/.test(u); }));
    assert.strictEqual(r.taranan, 3);
  }),
  t('ikinci tarama önceki durumu Drive\'dan okur; doGet panel ve ?veri JSON döner', async function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    var a = await s.saatlik(), b = await s.saatlik();
    assert.strictEqual(b.kararlar.filter(function (x) { return x.trader === 'kirilim'; }).length, 1, 'aynı mum ikinci sinyal üretmemeli');
    assert.strictEqual(b.acik.length, a.acik.length);
    assert.strictEqual(s.doGet({ parameter: {} }).dosya, 'index');
    var v = JSON.parse(s.doGet({ parameter: { veri: '1' } }).icerik); assert.strictEqual(v.taranan, 3);
    assert.strictEqual(JSON.parse(s.veriAl()).taranan, 3);
    assert(/Son tarama/.test(s.durum()));
  }),
  t('kilitliyken saatlik() atlar', async function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    s.LockService.getScriptLock().tryLock();
    assert.strictEqual(await s.saatlik(), null);
  }),
  t('kuru mod: hesabı okur, emri yazar ama create göndermez', async function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    s.ic.ozellik.MASA_MODU = 'kuru'; s.ic.ozellik.MEXC_API_KEY = 'k'; s.ic.ozellik.MEXC_API_SECRET = 'g';
    var r = await s.saatlik();
    assert.strictEqual(r.mod, 'kuru'); assert.strictEqual(r.borsa.ozkaynak, 100);
    assert(r.kuru.some(function (k) { return /KURU/.test(k.metin) && /SOL/.test(k.metin); }), JSON.stringify(r.kuru) + r.hatalar);
    assert(!s.ic.istekler.some(function (u) { return /order\/create/.test(u); }), 'kuru modda emir gönderilmemeli');
  }),
  t('acik mod: imzalı create gönderilir (ApiKey, Signature, JSON gövde)', async function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    s.ic.ozellik.MASA_MODU = 'acik'; s.ic.ozellik.MEXC_API_KEY = 'k'; s.ic.ozellik.MEXC_API_SECRET = 'g';
    await s.saatlik();
    var c = s.ic.secenekler.filter(function (x) { return /order\/create/.test(x.url); });
    assert.strictEqual(c.length, 1);
    assert.strictEqual(c[0].o.method, 'post'); assert.strictEqual(c[0].o.headers.ApiKey, 'k'); assert(/^[0-9a-f]{64}$/.test(c[0].o.headers.Signature));
    var g = JSON.parse(c[0].o.payload); assert.strictEqual(g.symbol, 'SOL_USDT'); assert.strictEqual(g.side, 1); assert(g.stopLossPrice > 0);
  }),
  t('anahtarsız kuru/acik kağıda düşer; acilDurdur anahtarsız yalnız kilit koyar; kilidiAc kaldırır', async function () {
    var s = ortam(); vm.createContext(s); vm.runInContext(P.kod, s);
    s.ic.ozellik.MASA_MODU = 'acik';
    var r = await s.saatlik(); assert.strictEqual(r.mod, 'kagit');
    await s.acilDurdur(); assert(JSON.parse(s.veriAl()).kilit > 0);
    s.kilidiAc(); assert.strictEqual(JSON.parse(s.veriAl()).kilit, null);
  }),
  t('index.html: raw.githubusercontent yerine google.script.run, base _top', function () {
    assert(P.panel.indexOf('google.script.run') > 0 && P.panel.indexOf('.veriAl()') > 0);
    assert(P.panel.indexOf("fetch(VERI") < 0, 'eski fetch kalmış');
    assert(P.panel.indexOf('<base target="_top">') > 0);
  })
];
Promise.all(testler).then(function () { console.log(n + ' test geçti'); }, function (e) { console.error(e); process.exit(1); });
