// KasaNot saf hesaplar ve belge okuma (tarayici + node testi). Veri/ekran yok.
(function (root) {
  'use strict';

  function norm(s) {
    return String(s || '').toLocaleLowerCase('tr-TR')
      .replace(/[.,;:()'"\/\\\-_*]/g, ' ')
      .replace(/\b(ltd|sti|şti|san|tic|a ş|aş|as|anonim|limited|şirketi|sirketi|ve|ith|ihr|paz|ticaret|sanayi)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function tokens(s) { return norm(s).split(' ').filter(function (t) { return t.length > 1; }); }
  function benzerlik(a, b) {
    var x = tokens(a), y = tokens(b);
    if (!x.length || !y.length) return 0;
    var set = {}, ort = 0;
    x.forEach(function (t) { set[t] = 1; });
    y.forEach(function (t) { if (set[t]) ort++; });
    return ort / (x.length + y.length - ort);
  }

  // Cari eşleştirme: önce VKN/TCKN, sonra ünvan benzerliği (>= 0.6)
  function cariBul(cariler, aday) {
    var vkn = String(aday.vkn || '').replace(/\D/g, '');
    if (vkn.length >= 10) {
      for (var i = 0; i < cariler.length; i++) {
        if (String(cariler[i].vkn || '').replace(/\D/g, '') === vkn) return { cari: cariler[i], skor: 1, neden: 'vkn' };
      }
    }
    var en = null, skor = 0;
    cariler.forEach(function (c) {
      var s = benzerlik(c.unvan, aday.unvan);
      if (s > skor) { skor = s; en = c; }
    });
    if (en && skor >= 0.6) return { cari: en, skor: skor, neden: 'unvan' };
    return null;
  }

  // Bakiye işareti: + = bizim borcumuz (ödenecek), - = alacağımız.
  var ISARET = { alis: 1, tahsilat: 1, satis: -1, odeme: -1 };
  function bakiyeEtkisi(tur, tutar) { return (ISARET[tur] || 0) * Math.abs(Number(tutar) || 0); }
  function bakiye(hareketler, cariId) {
    return Math.round(hareketler.reduce(function (t, h) {
      return h.cariId === cariId ? t + bakiyeEtkisi(h.tur, h.tutar) : t;
    }, 0) * 100) / 100;
  }

  function urunAnahtar(ad) { return norm(ad); }

  // Önceki alıma göre fiyat değişimi. gecmis: [{urun, cariId, tarih, birimFiyat}]
  function fiyatDegisim(gecmis, ad, cariId, birimFiyat, tarih) {
    var k = urunAnahtar(ad);
    if (!k || !(birimFiyat > 0)) return null;
    var onceki = gecmis.filter(function (f) {
      return f.urun === k && f.birimFiyat > 0 && (!tarih || f.tarih < tarih || (f.tarih === tarih && false));
    });
    if (!onceki.length) return null;
    var ayni = onceki.filter(function (f) { return f.cariId === cariId; });
    var havuz = ayni.length ? ayni : onceki;
    havuz.sort(function (a, b) { return a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : 0; });
    var son = havuz[0];
    var yuzde = (birimFiyat - son.birimFiyat) / son.birimFiyat * 100;
    if (Math.abs(yuzde) < 0.5) return null;
    return { onceki: son.birimFiyat, oncekiTarih: son.tarih, yuzde: Math.round(yuzde * 10) / 10, ayniCari: ayni.length > 0 };
  }

  function mukerrer(hareketler, cariId, belgeNo, tutar) {
    if (!belgeNo) return null;
    var n = norm(belgeNo);
    for (var i = 0; i < hareketler.length; i++) {
      var h = hareketler[i];
      if (h.cariId === cariId && norm(h.belgeNo) === n && Math.abs(Math.abs(h.tutar) - Math.abs(tutar)) < 0.01) return h;
    }
    return null;
  }

  // Okunan belgenin kendi içinde tutarlılığı (yanlış okuma yakalama)
  function tutarlilik(b) {
    var uyari = [];
    var kal = (b.kalemler || []).reduce(function (t, k) { return t + (Number(k.tutar) || 0); }, 0);
    if (b.kalemler && b.kalemler.length && b.araToplam > 0 && Math.abs(kal - b.araToplam) > Math.max(0.05, b.araToplam * 0.005)) {
      uyari.push('Kalemler toplamı (' + para(kal) + ') ara toplamla (' + para(b.araToplam) + ') uyuşmuyor.');
    }
    if (b.araToplam > 0 && b.kdv >= 0 && b.toplam > 0 && Math.abs(b.araToplam + b.kdv - b.toplam) > Math.max(0.05, b.toplam * 0.005)) {
      uyari.push('Ara toplam + KDV genel toplamla uyuşmuyor.');
    }
    if (!(b.toplam > 0)) uyari.push('Toplam tutar okunamadı.');
    if (!b.tarih || !/^\d{4}-\d{2}-\d{2}$/.test(b.tarih)) uyari.push('Tarih okunamadı.');
    return uyari;
  }

  function para(n, pb) {
    var s = Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return s + ' ' + (pb && pb !== 'TRY' ? pb : '₺');
  }

  // ---- Minimal XML ayrıştırıcı (ad alanı önekleri atılır) ----
  function xmlAgac(xml) {
    var kok = { ad: '#', cocuk: [], metin: '' }, yigin = [kok];
    var re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([\w:.\-]+)\s*>|<([\w:.\-]+)((?:\s+[\w:.\-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g, m;
    while ((m = re.exec(xml))) {
      var ust = yigin[yigin.length - 1];
      if (m[1] !== undefined) ust.metin += m[1];
      else if (m[2]) { if (yigin.length > 1) yigin.pop(); }
      else if (m[3]) {
        var d = { ad: m[3].split(':').pop(), cocuk: [], metin: '', oz: {} };
        var ar = /([\w:.\-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, a;
        while ((a = ar.exec(m[4] || ''))) d.oz[a[1].split(':').pop()] = a[2] !== undefined ? a[2] : a[3];
        ust.cocuk.push(d);
        if (!m[5]) yigin.push(d);
      } else if (m[6]) ust.metin += m[6].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    return kok;
  }
  function bul(d, yol) {
    var p = yol.split('/'), cur = [d];
    p.forEach(function (ad) {
      var yeni = [];
      cur.forEach(function (x) { x.cocuk.forEach(function (c) { if (c.ad === ad) yeni.push(c); }); });
      cur = yeni;
    });
    return cur;
  }
  function metin(d, yol) { var r = bul(d, yol)[0]; return r ? r.metin.trim() : ''; }
  function sayi(s) { var n = parseFloat(String(s).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function taraf(p) {
    if (!p) return { unvan: '', vkn: '' };
    var unvan = metin(p, 'PartyName/Name');
    if (!unvan) unvan = (metin(p, 'Person/FirstName') + ' ' + metin(p, 'Person/FamilyName')).trim();
    var vkn = '';
    bul(p, 'PartyIdentification/ID').forEach(function (i) {
      var s = (i.oz && i.oz.schemeID || '').toUpperCase();
      if (s === 'VKN' || s === 'TCKN') vkn = i.metin.trim();
    });
    return { unvan: unvan, vkn: vkn };
  }

  // UBL-TR e-Fatura/e-Arşiv XML -> ortak belge. benimVkn: işletmenin VKN'si (yön için)
  function ublOku(xmlText, benimVkn) {
    var kok = xmlAgac(xmlText);
    var inv = kok.cocuk.filter(function (c) { return c.ad === 'Invoice'; })[0];
    if (!inv) throw new Error('Bu dosya e-fatura (UBL) XML değil.');
    var satici = taraf(bul(inv, 'AccountingSupplierParty/Party')[0]);
    var alici = taraf(bul(inv, 'AccountingCustomerParty/Party')[0]);
    var ben = String(benimVkn || '').replace(/\D/g, '');
    var yon = 'alis', karsi = satici;
    if (ben && alici.vkn === ben) { yon = 'alis'; karsi = satici; }
    else if (ben && satici.vkn === ben) { yon = 'satis'; karsi = alici; }
    var kalemler = bul(inv, 'InvoiceLine').map(function (l) {
      var q = bul(l, 'InvoicedQuantity')[0];
      return {
        ad: metin(l, 'Item/Name') || metin(l, 'Item/Description'),
        miktar: q ? sayi(q.metin) : 1,
        birim: q && q.oz ? q.oz.unitCode || '' : '',
        birimFiyat: sayi(metin(l, 'Price/PriceAmount')),
        tutar: sayi(metin(l, 'LineExtensionAmount'))
      };
    });
    var para0 = metin(inv, 'DocumentCurrencyCode') || 'TRY';
    return {
      kaynak: 'xml', tur: 'fatura', yon: yon,
      belgeNo: metin(inv, 'ID'), tarih: metin(inv, 'IssueDate'),
      karsiUnvan: karsi.unvan, karsiVkn: karsi.vkn,
      araToplam: sayi(metin(inv, 'LegalMonetaryTotal/TaxExclusiveAmount')),
      kdv: sayi(metin(inv, 'TaxTotal/TaxAmount')),
      toplam: sayi(metin(inv, 'LegalMonetaryTotal/PayableAmount')) || sayi(metin(inv, 'LegalMonetaryTotal/TaxInclusiveAmount')),
      para: para0, kalemler: kalemler, guven: 1
    };
  }

  // Gemini çıktısını ortak belgeye çevirir ve temizler
  // El yazısı belgelerde miktar sütunu (paket/sepet adedi) ile kg karışabilir: miktar x fiyat tutara uymuyorsa miktar = tutar / fiyat.
  // Genel toplam kalemlerin çok üstündeyse (eski bakiye dahil) kalem toplamı alınır.
  function kalemDuzelt(r) {
    var top = 0;
    r.kalemler.forEach(function (k) {
      if (k.birimFiyat > 0 && k.tutar > 0) {
        if (Math.abs(k.miktar * k.birimFiyat - k.tutar) / k.tutar > 0.03) k.miktar = Math.round(k.tutar / k.birimFiyat * 100) / 100;
      } else if (!(k.birimFiyat > 0) && k.tutar > 0 && k.miktar > 0) k.birimFiyat = Math.round(k.tutar / k.miktar * 100) / 100;
      else if (k.birimFiyat > 0 && !(k.tutar > 0)) k.tutar = Math.round(k.miktar * k.birimFiyat * 100) / 100;
      top += k.tutar || 0;
    });
    top = Math.round(top * 100) / 100;
    if (top > 0 && r.toplam > top * 1.1) {
      r.aciklama = (r.aciklama ? r.aciklama + ' · ' : '') + 'Belgedeki genel toplam ' + r.toplam + ' (eski bakiye dahil olabilir); bu belgenin tutarı kalem toplamı alındı.';
      r.toplam = top;
    }
    return r;
  }

  function geminiBelge(j) {
    j = j || {};
    var tur = ['fatura', 'fis', 'dekont'].indexOf(j.tur) >= 0 ? j.tur : 'fatura';
    var yon;
    if (tur === 'dekont') yon = j.odemeYonu === 'gelen' ? 'tahsilat' : 'odeme';
    else yon = j.yon === 'satis' ? 'satis' : 'alis';
    var tarih = String(j.tarih || '');
    var m = tarih.match(/^(\d{2})[.\/-](\d{2})[.\/-](\d{4})$/);
    if (m) tarih = m[3] + '-' + m[2] + '-' + m[1];
    var r = {
      kaynak: 'yz', tur: tur, yon: yon, belgeNo: String(j.belgeNo || ''), tarih: tarih,
      karsiUnvan: String(j.karsiUnvan || ''), karsiVkn: String(j.karsiVkn || '').replace(/\D/g, ''),
      araToplam: Number(j.araToplam) || 0, kdv: Number(j.kdv) || 0, toplam: Number(j.toplam) || 0,
      para: j.para || 'TRY',
      kalemler: (j.kalemler || []).map(function (k) {
        return { ad: String(k.ad || ''), miktar: Number(k.miktar) || 1, birim: String(k.birim || ''), birimFiyat: Number(k.birimFiyat) || 0, tutar: Number(k.tutar) || 0 };
      }),
      aciklama: String(j.aciklama || ''), guven: Number(j.guven) || 0
    };
    return kalemDuzelt(r);
  }

  // ---- Personel ----
  function saatFarki(giris, cikis) {
    var a = /^(\d{1,2}):(\d{2})$/.exec(giris || ''), b = /^(\d{1,2}):(\d{2})$/.exec(cikis || '');
    if (!a || !b) return 0;
    var d = (+b[1] * 60 + +b[2]) - (+a[1] * 60 + +a[2]);
    if (d < 0) d += 1440;
    return Math.round(d / 60 * 100) / 100;
  }
  // ay: 'YYYY-MM'. ayar: {gunlukSaat, fmCarpan, aylikSaat}
  function personelAyOzeti(p, mesailer, avanslar, ay, ayar) {
    ayar = ayar || {};
    var gun = ayar.gunlukSaat || 8, carpan = ayar.fmCarpan || 1.5, aylik = ayar.aylikSaat || 225;
    var ms = mesailer.filter(function (m) { return m.personelId === p.id && String(m.tarih).slice(0, 7) === ay; });
    var calisilan = 0, fazla = 0;
    ms.forEach(function (m) {
      var s = saatFarki(m.giris, m.cikis);
      calisilan += s;
      fazla += Math.max(0, s - gun);
    });
    var av = avanslar.filter(function (a) { return a.personelId === p.id && String(a.tarih).slice(0, 7) === ay; })
      .reduce(function (t, a) { return t + (Number(a.tutar) || 0); }, 0);
    var maas = Number(p.maas) || 0;
    var fmUcret = Math.round(fazla * (maas / aylik) * carpan * 100) / 100;
    return {
      gun: ms.length, calisilan: Math.round(calisilan * 100) / 100, fazla: Math.round(fazla * 100) / 100,
      avans: Math.round(av * 100) / 100, maas: maas, fazlaMesaiUcret: fmUcret,
      odenecek: Math.round((maas + fmUcret - av) * 100) / 100
    };
  }

  // Ürün fiyat özeti. kayitlar: [{cariId, tarih, birimFiyat, degisim}] (tek ürün)
  function urunOzet(kayitlar) {
    var g = kayitlar.filter(function (f) { return f.birimFiyat > 0; }).sort(function (a, b) { return a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : 0; });
    if (!g.length) return null;
    var fy = g.map(function (f) { return f.birimFiyat; });
    var son = {}; // tedarikçi başına en son fiyat
    g.forEach(function (f) { if (!(f.cariId in son)) son[f.cariId] = f; });
    var ted = Object.keys(son).map(function (k) { return son[k]; }).sort(function (a, b) { return a.birimFiyat - b.birimFiyat; });
    var ilk = g[g.length - 1], sonKayit = g[0];
    var topl = fy.reduce(function (t, x) { return t + x; }, 0);
    return {
      son: sonKayit.birimFiyat, min: Math.min.apply(null, fy), maks: Math.max.apply(null, fy),
      ort: Math.round(topl / fy.length * 100) / 100, adet: g.length,
      tedarikciler: ted, enUcuz: ted[0], tedarikciFarki: ted.length > 1 ? Math.round((ted[ted.length - 1].birimFiyat - ted[0].birimFiyat) / ted[0].birimFiyat * 1000) / 10 : 0,
      toplamDegisim: g.length > 1 ? Math.round((sonKayit.birimFiyat - ilk.birimFiyat) / ilk.birimFiyat * 1000) / 10 : 0
    };
  }

  // Ay özeti (ay: 'YYYY-MM'). Alış/satış fatura toplamı, ödeme ve tahsilat toplamı.
  function ayOzet(hareketler, ay) {
    var o = { alis: 0, satis: 0, odeme: 0, tahsilat: 0, adet: 0 };
    hareketler.forEach(function (h) {
      if (String(h.tarih).slice(0, 7) !== ay || !(h.tur in o)) return;
      o[h.tur] += Math.abs(Number(h.tutar) || 0); o.adet++;
    });
    Object.keys(o).forEach(function (k) { if (k !== 'adet') o[k] = Math.round(o[k] * 100) / 100; });
    return o;
  }

  // WhatsApp / paylaşım metni: cari bakiyesi ve son hareketler. b>0 borcumuz, b<0 alacağımız.
  function ekstreMetin(unvan, isletme, bakiyeTutar, hareketler, tarihTr) {
    var TUR = { alis: 'Alış', satis: 'Satış', odeme: 'Ödeme', tahsilat: 'Tahsilat' }, b = Math.round(bakiyeTutar * 100) / 100;
    var sat = ['Merhaba ' + unvan + ',', (isletme ? isletme + ' hesap özeti' : 'Hesap özeti') + ':'];
    hareketler.slice(0, 8).forEach(function (x) { sat.push('• ' + tarihTr(x.tarih) + ' ' + TUR[x.tur] + (x.belgeNo ? ' (' + x.belgeNo + ')' : '') + ': ' + para(x.tutar)); });
    sat.push(Math.abs(b) < 0.005 ? 'Güncel bakiye: kapalı (borç/alacak yok).' : b > 0 ? 'Güncel bakiye: size ' + para(b) + ' borcumuz görünüyor.' : 'Güncel bakiye: ' + para(Math.abs(b)) + ' ödemeniz görünüyor.');
    sat.push('Kayıtlarınızla farklıysa lütfen bildirin. Teşekkürler.');
    return sat.join('\n');
  }
  // Telefonu wa.me biçimine çevirir (0532... -> 90532...). Geçersizse boş döner.
  function telWa(t) {
    var d = String(t || '').replace(/\D/g, '');
    if (/^0\d{10}$/.test(d)) d = '9' + d; else if (/^5\d{9}$/.test(d)) d = '90' + d;
    return /^90\d{10}$/.test(d) ? d : '';
  }

  // Fatura taslağı hesabı. Kalem: {ad, miktar, fiyat (KDV hariç birim), kdv (%)}. Dönüş: kalem toplamları, KDV oranına göre dökümü, genel toplam.
  function faturaHesap(kalemler) {
    var r = function (n) { return Math.round(n * 100) / 100; }, ara = 0, kdv = 0, oran = {};
    var satirlar = kalemler.map(function (k) {
      var t = r((Number(k.miktar) || 0) * (Number(k.fiyat) || 0)), o = Number(k.kdv) || 0, v = r(t * o / 100);
      ara += t; kdv += v; oran[o] = r((oran[o] || 0) + v);
      return { ad: k.ad, miktar: Number(k.miktar) || 0, fiyat: Number(k.fiyat) || 0, kdv: o, tutar: t, kdvTutar: v };
    });
    return { satirlar: satirlar, araToplam: r(ara), kdv: r(kdv), oranlar: oran, toplam: r(ara + kdv) };
  }
  // Müşavire / portala kopyalanacak sade metin
  function faturaMetin(m, h, tarihTr, bugunStr) {
    var s = ['Fatura kesilmesi rica olunur (e-Arşiv / e-Fatura):', '', 'Alıcı: ' + (m.unvan || '—')];
    if (m.vkn) s.push('VKN/TC: ' + m.vkn); if (m.vd) s.push('Vergi dairesi: ' + m.vd); if (m.adres) s.push('Adres: ' + m.adres);
    s.push('Fatura tarihi: ' + tarihTr(bugunStr), '');
    h.satirlar.forEach(function (k, i) { s.push((i + 1) + '. ' + (k.ad || 'Kalem') + ' — ' + k.miktar + ' x ' + para(k.fiyat) + ' (KDV %' + k.kdv + ') = ' + para(k.tutar)); });
    s.push('', 'KDV hariç: ' + para(h.araToplam), 'KDV: ' + para(h.kdv), 'Genel toplam: ' + para(h.toplam));
    return s.join('\n');
  }

  // --- ZIP (sıkıştırmasız "store"), tarayıcıda ve Node'da çalışır ---
  var CRC_T = null;
  function crc32(u8) {
    if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
    var c2 = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c2 = CRC_T[(c2 ^ u8[i]) & 0xFF] ^ (c2 >>> 8);
    return (c2 ^ 0xFFFFFFFF) >>> 0;
  }
  function utf8(str) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(str) : Buffer.from(str, 'utf8'); }
  // dosyalar: [{ad, veri: Uint8Array}] -> Uint8Array (zip). Ad UTF-8 işaretli.
  function zipYap(dosyalar) {
    var parcalar = [], merkez = [], ofs = 0;
    function u16(n) { return [n & 255, (n >>> 8) & 255]; }
    function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
    dosyalar.forEach(function (d) {
      var ad = utf8(d.ad), c = crc32(d.veri), boy = d.veri.length;
      var yerel = [0x50, 0x4B, 3, 4].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(boy), u32(boy), u16(ad.length), u16(0));
      parcalar.push(Uint8Array.from(yerel), ad, d.veri);
      merkez.push(Uint8Array.from([0x50, 0x4B, 1, 2].concat(u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(boy), u32(boy), u16(ad.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(ofs))), ad);
      ofs += yerel.length + ad.length + boy;
    });
    var mb = merkez.reduce(function (t, x) { return t + x.length; }, 0);
    var son = Uint8Array.from([0x50, 0x4B, 5, 6].concat(u16(0), u16(0), u16(dosyalar.length), u16(dosyalar.length), u32(mb), u32(ofs), u16(0)));
    var hepsi = parcalar.concat(merkez, [son]), toplam = hepsi.reduce(function (t, x) { return t + x.length; }, 0), out = new Uint8Array(toplam), o = 0;
    hepsi.forEach(function (x) { out.set(x, o); o += x.length; });
    return out;
  }
  // Dosya adında sorun çıkaran karakterleri temizler
  function dosyaAdi(s) { return String(s || 'belge').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'belge'; }

  // Vadesi olan açık borç/alacaklar. Ödeme (tahsilat) aynı carinin en eski faturalarından başlayarak düşülür.
  // dagit: alış faturaları 'odeme' ile, satış faturaları 'tahsilat' ile kapanır. Dönüş: [{hareketId, cariId, tur, vade, kalan, gun}]
  // gun = vadeye kalan gün (bugun YYYY-MM-DD); negatif = gecikmiş.
  function acikVadeler(hareketler, bugun) {
    var EL = { alis: 'odeme', satis: 'tahsilat' }, sonuc = [], gun0 = Date.parse(bugun + 'T00:00:00Z');
    Object.keys(EL).forEach(function (tur) {
      var cariler = {};
      hareketler.forEach(function (h) { if (h.tur === tur || h.tur === EL[tur]) (cariler[h.cariId] = cariler[h.cariId] || []).push(h); });
      Object.keys(cariler).forEach(function (cid) {
        var l = cariler[cid], pay = 0;
        l.forEach(function (h) { if (h.tur === EL[tur]) pay += Math.abs(Number(h.tutar) || 0); });
        l.filter(function (h) { return h.tur === tur; }).sort(function (a, b) { return a.tarih < b.tarih ? -1 : a.tarih > b.tarih ? 1 : a.id - b.id; }).forEach(function (h) {
          var t = Math.abs(Number(h.tutar) || 0), dus = Math.min(pay, t), kalan = Math.round((t - dus) * 100) / 100;
          pay -= dus;
          if (kalan > 0 && /^\d{4}-\d{2}-\d{2}$/.test(h.vade || '')) sonuc.push({ hareketId: h.id, cariId: h.cariId, tur: tur, vade: h.vade, kalan: kalan, gun: Math.round((Date.parse(h.vade + 'T00:00:00Z') - gun0) / 864e5) });
        });
      });
    });
    return sonuc.sort(function (a, b) { return a.vade < b.vade ? -1 : a.vade > b.vade ? 1 : 0; });
  }

  // CSV (Excel TR): noktalı virgül ayraç, ondalık virgül, UTF-8 BOM
  function csv(satirlar) {
    return '﻿' + satirlar.map(function (r) {
      return r.map(function (v) {
        if (typeof v === 'number') return String(v).replace('.', ',');
        var s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // formül enjeksiyonu
        return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(';');
    }).join('\r\n');
  }

  var api = { csv: csv, norm: norm, benzerlik: benzerlik, cariBul: cariBul, bakiyeEtkisi: bakiyeEtkisi, bakiye: bakiye,
    urunAnahtar: urunAnahtar, fiyatDegisim: fiyatDegisim, mukerrer: mukerrer, tutarlilik: tutarlilik, para: para,
    ublOku: ublOku, geminiBelge: geminiBelge, saatFarki: saatFarki, personelAyOzeti: personelAyOzeti, urunOzet: urunOzet, ayOzet: ayOzet, acikVadeler: acikVadeler, ekstreMetin: ekstreMetin, telWa: telWa, faturaHesap: faturaHesap, faturaMetin: faturaMetin, zipYap: zipYap, crc32: crc32, dosyaAdi: dosyaAdi };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KN = api;
})(typeof self !== 'undefined' ? self : this);
