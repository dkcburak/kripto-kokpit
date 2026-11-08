// Apps Script çalışma katmanı (Kod.gs'in sonuna eklenir; derle.js). Mod Script Properties MASA_MODU: kagit (varsayılan) | kuru (hesabı okur, emri göndermez) | acik (gerçek emir). Anahtarı YALNIZ Burak yazar: MEXC_API_KEY, MEXC_API_SECRET (isteğe bağlı TELEGRAM_TOKEN, TELEGRAM_CHAT).
// Durum: Drive'da profesor-masa.json (kimliği Script Properties MASA_DOSYA). Panel: doGet (index.html, HtmlService), veri: veriAl().
// Kurulum (bir kez, editörden): kur()  → saatlik tetikleyici + ilk tarama. Elle tarama: saatlik(). Özet: durum().
var MASA_AYAR = { dosyaAd: 'profesor-masa.json', ozellik: 'MASA_DOSYA', bekleMs: 60, denemeSayisi: 2 };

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
// MEXC istemcisi için fetch köprüsü (emir.js istemci: fetchFn(url, {method, headers, body}) → {status, json()})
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
function _dosya() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty(MASA_AYAR.ozellik);
  if (id) { try { return DriveApp.getFileById(id); } catch (e) { /* silinmiş, yenisi açılır */ } }
  var f = DriveApp.createFile(MASA_AYAR.dosyaAd, '{}', 'application/json');
  p.setProperty(MASA_AYAR.ozellik, f.getId());
  return f;
}
function masaMetin() { try { return _dosya().getBlob().getDataAsString('UTF-8') || '{}'; } catch (e) { return '{}'; } }
function masaOku() { try { var j = JSON.parse(masaMetin()); return j && Array.isArray(j.acik) ? j : null; } catch (e) { return null; } }
function masaYaz(durum) { _dosya().setContent(JSON.stringify(durum)); }

// Saatlik tetikleyicinin çağırdığı işlev. Kağıt mod, borsa yok.
async function saatlik() {
  var kilit = LockService.getScriptLock();
  if (!kilit.tryLock(5000)) { console.log('Önceki tarama sürüyor, atlandı'); return null; }
  try {
    var I = _require('trader-masasi/izle.js'), onceki = masaOku(), bas = Date.now();
    var s = await I.izle(_getJson, onceki, null, _borsa(), _getText);
    s.calisma = { sure: Date.now() - bas, yer: 'apps-script' };
    masaYaz(s);
    (s.kuru || []).forEach(function (k) { console.log(k.metin); });
    console.log('Profesör [' + s.mod + '/apps-script]: ' + s.taranan + ' coin, BTC ' + s.btcYon + ', açık ' + s.acik.length + ' (kağıt ' + s.ozet.havuz.acik + '), kapanan ' + s.kapali.length + ', karar ' + s.kararlar.length + ', hata ' + s.hatalar.length + (s.borsa ? ', özkaynak ' + s.borsa.ozkaynak + ' USDT, borsa poz ' + s.borsa.pozisyonlar.length + ' emir ' + s.borsa.emirler.length : '') + ', süre ' + Math.round(s.calisma.sure / 1000) + ' sn');
    if (s.hatalar.length) console.log('Hatalar: ' + s.hatalar.join(' | '));
    return s;
  } catch (e) {
    console.error('Tarama hatası: ' + (e && e.stack || e));
    throw e;
  } finally { kilit.releaseLock(); }
}
// ACİL DURDUR: kilit koyar, Profesör'ün emirlerini iptal eder, canlı pozisyonlarını kapatır. Editörden çalıştırılır.
async function acilDurdur() {
  var K = _require('trader-masasi/kapat.js'), d = masaOku() || { acik: [], kapali: [] }, c = null;
  try { c = _require('trader-masasi/emir.js').istemci(_ozellik('MEXC_API_KEY'), _ozellik('MEXC_API_SECRET'), _borsaFetch); } catch (e) { d.kilit = Date.now(); masaYaz(d); console.error('Anahtar yok: yalnız kilit kondu'); return; }
  var r = await K.durdur(d, c, _telegram); masaYaz(d); console.log(r.metin); return r;
}
function kilidiAc() { var d = masaOku(); if (!d) return; d.kilit = null; masaYaz(d); console.log('Kilit kaldırıldı'); _telegram('Kilit kaldırıldı.'); }
// Bir kez çalıştırılır: eski tetikleyicileri temizler, saatlik tetikleyici kurar, ilk taramayı yapar.
async function kur() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'saatlik') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('saatlik').timeBased().everyHours(1).create();
  _dosya();
  console.log('Saatlik tetikleyici kuruldu; ilk tarama başlıyor');
  return saatlik();
}
function durum() {
  var s = masaOku();
  if (!s) { console.log('Henüz veri yok'); return 'yok'; }
  var m = 'Son tarama ' + new Date(s.zaman).toISOString() + ' · ' + s.taranan + ' coin · BTC ' + s.btcYon + ' · açık ' + s.ozet.havuz.acik + '/' + s.ozet.havuz.maxAcik + ' · kapanan ' + s.kapali.length + ' · Profesör bugün ' + JSON.stringify(s.ozet.profesor) + ' · hata ' + s.hatalar.length;
  console.log(m); return m;
}
// Panel (web uygulaması). ?veri=1 → ham JSON.
function doGet(e) {
  if (e && e.parameter && e.parameter.veri) return ContentService.createTextOutput(masaMetin()).setMimeType(ContentService.MimeType.JSON);
  return HtmlService.createHtmlOutputFromFile('index').setTitle('Trader Masası · Profesör').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function veriAl() { return masaMetin(); }
