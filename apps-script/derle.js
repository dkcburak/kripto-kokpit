// Profesör'ü Google Apps Script'e derler: Node modüllerini tek Kod.gs'e paketler, paneli HtmlService'e uyarlar.
// Neden: GitHub Actions zamanlı iş için kullanılamaz (7 Kas 2026 hesap askısı); Apps Script saatlik tetikleyici ücretsiz, MEXC'e erişir.
// Kullanım: node apps-script/derle.js [cikti-klasoru]   (varsayılan apps-script/cikti)   Testi: node test/apps-script.test.js
'use strict';
var fs = require('fs'), path = require('path');
var KOK = path.join(__dirname, '..');
var MODULLER = ['hesap.js', 'tarayici/tara.js', 'trader-masasi/ajanlar.js', 'trader-masasi/profesor.js', 'trader-masasi/emir.js', 'trader-masasi/haber.js', 'trader-masasi/izle.js', 'trader-masasi/kapat.js'];

function oku(p) { return fs.readFileSync(path.join(KOK, p), 'utf8'); }

function kodUret() {
  var b = [];
  b.push('// Profesör (Trader Masası) — Google Apps Script sürümü. ÜRETİLMİŞ DOSYA, elle düzenleme: node apps-script/derle.js');
  b.push('// Kaynak: ' + MODULLER.join(', ') + ' + apps-script/calisma.js. Saatlik tetik: kur() bir kez çalıştırılır. Panel: web uygulaması (doGet).');
  b.push('var __MODUL = {}, __ONBELLEK = {};');
  b.push('function __coz(kim, ad) { if (ad.charAt(0) !== ".") return ad; var p = kim.split("/"); p.pop(); ad.split("/").forEach(function (s) { if (s === "..") p.pop(); else if (s !== ".") p.push(s); }); return p.join("/"); }');
  b.push('function _require(ad) { if (__ONBELLEK[ad]) return __ONBELLEK[ad].exports; var m = { exports: {} }; __ONBELLEK[ad] = m; var fn = __MODUL[ad]; if (!fn) throw new Error("modül yok: " + ad); fn(m, m.exports, function (x) { return _require(__coz(ad, x)); }); return m.exports; }');
  // Node crypto yerine Apps Script Utilities (emir.js imzası; kağıt modda kullanılmaz ama modül yüklenirken ister)
  b.push('__MODUL["crypto"] = function (module) { module.exports = { createHmac: function (alg, secret) { var parca = []; return { update: function (s) { parca.push(String(s)); return this; }, digest: function () { return Utilities.computeHmacSha256Signature(parca.join(""), secret, Utilities.Charset.UTF_8).map(function (x) { return ("0" + ((x + 256) % 256).toString(16)).slice(-2); }).join(""); } }; } }; };');
  MODULLER.forEach(function (ad) {
    b.push('// ---- ' + ad + ' ----');
    b.push('__MODUL[' + JSON.stringify(ad) + '] = function (module, exports, require) {');
    b.push(oku(ad));
    b.push('};');
  });
  b.push('// ---- apps-script/calisma.js ----');
  b.push(oku('apps-script/calisma.js'));
  return b.join('\n');
}

function panelUret() {
  var h = oku('trader-masasi/index.html');
  // Veri: raw.githubusercontent yerine web uygulamasının kendi sunucu işlevi (google.script.run.veriAl)
  var eski = "fetch(VERI + (VERI.indexOf('?') > 0 ? '&' : '?') + 't=' + Math.floor(Date.now() / 300000), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })";
  if (h.indexOf(eski) < 0) throw new Error('index.html veri yükleme satırı değişmiş; derle.js güncellenmeli');
  h = h.replace(eski, "new Promise(function (res, rej) { google.script.run.withSuccessHandler(function (s) { try { res(JSON.parse(s)); } catch (e) { rej(new Error('veri bozuk')); } }).withFailureHandler(function (e) { rej(new Error(e && e.message || 'sunucu')); }).veriAl(); })");
  h = h.replace('İlk saatlik tarama (masa-izleme) çalışınca dolar.', 'İlk saatlik tarama (Apps Script saatlik) çalışınca dolar.');
  h = h.replace('<a href="../">dKc kokpit</a>', '<a href="https://dkcburak.github.io/kripto-kokpit/" target="_top">dKc kokpit</a>');
  if (h.indexOf('<base ') < 0) h = h.replace('<head>', '<head><base target="_top">');
  return h;
}

function derle(cikti) {
  cikti = cikti || path.join(__dirname, 'cikti');
  fs.mkdirSync(cikti, { recursive: true });
  var kod = kodUret(), panel = panelUret();
  fs.writeFileSync(path.join(cikti, 'Kod.gs'), kod);
  fs.writeFileSync(path.join(cikti, 'index.html'), panel);
  return { kod: kod, panel: panel, cikti: cikti };
}
module.exports = { derle: derle, kodUret: kodUret, panelUret: panelUret, MODULLER: MODULLER };
if (require.main === module) { var s = derle(process.argv[2]); console.log('Derlendi: ' + s.cikti + ' (Kod.gs ' + s.kod.length + ' karakter, index.html ' + s.panel.length + ')'); }
