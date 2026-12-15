/* Warteg Mahasiswa OS — HTML + CSS + JavaScript biasa (tanpa framework).
   Data disimpan di localStorage browser. */
(function () {
  'use strict';

  // ---------- Penyimpanan ----------
  var KEY = 'wmos.v1';
  var SEED_MENU = [
    { id: 1, name: 'Nasi Putih', price: 4000, cost: 1500, stock: 40, min: 10 },
    { id: 2, name: 'Ayam Goreng', price: 10000, cost: 6500, stock: 20, min: 5 },
    { id: 3, name: 'Telur Dadar', price: 4000, cost: 2500, stock: 25, min: 6 },
    { id: 4, name: 'Tempe Orek', price: 3000, cost: 1500, stock: 30, min: 8 },
    { id: 5, name: 'Sayur Lodeh', price: 3000, cost: 1500, stock: 25, min: 6 },
    { id: 6, name: 'Lele Goreng', price: 9000, cost: 6000, stock: 12, min: 4 },
    { id: 7, name: 'Tahu Goreng', price: 2000, cost: 1000, stock: 30, min: 8 },
    { id: 8, name: 'Es Teh', price: 3000, cost: 800, stock: 35, min: 10 }
  ];
  var STEPS = ['baru', 'diproses', 'siap', 'selesai'];
  var STEP_LABEL = { baru: 'Baru', diproses: 'Diproses', siap: 'Siap diambil', selesai: 'Selesai' };

  var db;
  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db || !db.menu) reset();
  }
  function reset() {
    db = { menu: JSON.parse(JSON.stringify(SEED_MENU)), orders: [], counter: { date: '', n: 0 }, nextId: 100 };
    save();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Penyimpanan penuh / diblokir'); }
  }

  // ---------- Util ----------
  function $(id) { return document.getElementById(id); }
  function rp(n) { return 'Rp' + Math.round(n).toLocaleString('id-ID'); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateOf(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hhmm(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function menuById(id) { return db.menu.filter(function (m) { return m.id === id; })[0]; }
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
  }

  // ---------- Notifikasi WhatsApp ----------
  var WA_TEXT = {
    diproses: 'sedang *diproses*. Mohon ditunggu ya.',
    siap: 'sudah *siap diambil*.',
    selesai: 'sudah *selesai*. Terima kasih sudah memesan!'
  };
  // 0812..., 812..., +62 812... -> 62812...  ('' jika tidak valid)
  function waNumber(s) {
    var n = String(s).replace(/\D/g, '');
    if (n.charAt(0) === '0') n = '62' + n.slice(1);
    else if (n.charAt(0) === '8') n = '62' + n;
    return /^628\d{7,12}$/.test(n) ? n : '';
  }
  function sendWa(o) {
    if (!o.wa || !WA_TEXT[o.status]) return;
    var msg = 'Halo ' + o.name + ', pesanan *' + o.no + '* di Warteg Mahasiswa ' + WA_TEXT[o.status] +
      '\n\n' + o.items.map(function (i) { return i.qty + 'x ' + i.name; }).join('\n') +
      '\nTotal: ' + rp(o.total) + (o.paid ? ' (Lunas)' : ' (Belum bayar)');
    window.open('https://wa.me/' + o.wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  }

  // ---------- Tab ----------
  function showView(name) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.view === name); });
    renderAll();
  }
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (b) showView(b.dataset.view);
  });

  // ---------- 1. PESAN ----------
  var cart = {}; // id -> qty

  function stockChip(m) {
    if (m.stock <= 0) return '<span class="chip out">Habis</span>';
    if (m.stock <= m.min) return '<span class="chip low">Sisa ' + m.stock + '</span>';
    return '<span class="chip">Tersedia</span>';
  }
  function renderMenu() {
    $('menu-grid').innerHTML = db.menu.map(function (m) {
      var out = m.stock <= 0;
      return '<div class="item' + (out ? ' out' : '') + '"><h3>' + esc(m.name) + '</h3>' +
        '<span class="price">' + rp(m.price) + '</span>' + stockChip(m) +
        '<button class="btn small" data-add="' + m.id + '"' + (out ? ' disabled' : '') + '>+ Tambah</button></div>';
    }).join('');
  }
  $('menu-grid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]'); if (!b) return;
    changeQty(+b.dataset.add, 1);
  });
  function changeQty(id, d) {
    var m = menuById(id); if (!m) return;
    var q = (cart[id] || 0) + d;
    if (q > m.stock) { toast('Stok ' + m.name + ' hanya ' + m.stock); q = m.stock; }
    if (q <= 0) delete cart[id]; else cart[id] = q;
    renderCart();
  }
  function cartTotal() {
    return Object.keys(cart).reduce(function (s, id) { var m = menuById(+id); return s + (m ? m.price * cart[id] : 0); }, 0);
  }
  function renderCart() {
    var ids = Object.keys(cart);
    $('cart-items').innerHTML = ids.length ? ids.map(function (id) {
      var m = menuById(+id);
      return '<div class="cart-row"><span class="nm">' + esc(m.name) + '</span><div class="qty">' +
        '<button data-dec="' + id + '">−</button><span>' + cart[id] + '</span><button data-inc="' + id + '">+</button></div>' +
        '<span>' + rp(m.price * cart[id]) + '</span></div>';
    }).join('') : '<p class="empty">Belum ada pesanan. Pilih menu di sebelah kiri.</p>';
    $('cart-total').textContent = rp(cartTotal());
    $('btn-order').disabled = !ids.length;
  }
  $('cart-items').addEventListener('click', function (e) {
    var i = e.target.closest('[data-inc]'), d = e.target.closest('[data-dec]');
    if (i) changeQty(+i.dataset.inc, 1); if (d) changeQty(+d.dataset.dec, -1);
  });

  function nextNumber() {
    var t = today();
    if (db.counter.date !== t) db.counter = { date: t, n: 0 };
    db.counter.n++;
    return 'A-' + ('00' + db.counter.n).slice(-3);
  }

  $('btn-order').addEventListener('click', function () {
    var ids = Object.keys(cart); if (!ids.length) return;
    // validasi stok terakhir sebelum kirim
    for (var k = 0; k < ids.length; k++) {
      var m = menuById(+ids[k]);
      if (!m || m.stock < cart[ids[k]]) { toast('Stok ' + (m ? m.name : 'menu') + ' tidak cukup'); renderAll(); return; }
    }
    var waRaw = $('cust-wa').value.trim(), wa = waNumber(waRaw);
    if (waRaw && !wa) { toast('Nomor WhatsApp tidak valid'); $('cust-wa').focus(); return; }
    var items = ids.map(function (id) {
      var m = menuById(+id); m.stock -= cart[id]; // stok berkurang otomatis
      return { id: m.id, name: m.name, price: m.price, cost: m.cost, qty: cart[id] };
    });
    var name = $('cust-name').value.trim() || 'Tanpa nama';
    var order = {
      id: db.nextId++, no: nextNumber(), name: name, wa: wa, type: $('order-type').value, pay: $('pay-method').value,
      items: items, total: cartTotal(), paid: false, status: 'baru', createdAt: Date.now(), paidAt: null
    };
    db.orders.push(order); save();
    cart = {};
    $('cust-name').value = '';
    $('cust-wa').value = '';
    $('cart-msg').textContent = 'Pesanan terkirim! Nomor antrian kamu: ' + order.no + '. Simpan nomor ini untuk cek status.';
    $('track-no').value = order.no; renderTrack();
    toast('Pesanan ' + order.no + ' diterima');
    renderAll();
  });

  function renderTrack() {
    var no = $('track-no').value.trim().toUpperCase();
    var box = $('track-result');
    if (!no) { box.innerHTML = ''; return; }
    var o = db.orders.filter(function (x) { return x.no === no && dateOf(x.createdAt) === today(); })[0];
    if (!o) { box.innerHTML = '<p class="empty">Nomor tidak ditemukan untuk hari ini.</p>'; return; }
    if (o.status === 'batal') { box.innerHTML = '<p class="empty">Pesanan ' + esc(o.no) + ' dibatalkan.</p>'; return; }
    var cur = STEPS.indexOf(o.status);
    box.innerHTML = '<div class="ticket"><div class="no">' + esc(o.no) + '</div><div><div>' + esc(o.name) +
      ' · ' + rp(o.total) + ' · ' + (o.paid ? 'Lunas' : 'Belum bayar (' + esc(o.pay) + ')') + '</div><div class="steps">' +
      STEPS.map(function (s, i) { return '<span class="step' + (i <= cur ? ' on' : '') + '">' + STEP_LABEL[s] + '</span>'; }).join('') +
      '</div></div></div>';
  }
  $('btn-track').addEventListener('click', renderTrack);
  $('track-no').addEventListener('keydown', function (e) { if (e.key === 'Enter') renderTrack(); });

  // ---------- 2. KASIR ----------
  function todaysOrders() { return db.orders.filter(function (o) { return dateOf(o.createdAt) === today(); }); }

  function renderBoard() {
    var list = todaysOrders();
    $('board').innerHTML = STEPS.map(function (s) {
      var os = list.filter(function (o) { return o.status === s; });
      if (s === 'selesai') os = os.slice(-8);
      return '<div class="col"><h3>' + STEP_LABEL[s] + '<span>' + os.length + '</span></h3>' +
        (os.length ? os.map(orderCard).join('') : '<p class="empty">Kosong</p>') + '</div>';
    }).join('');
  }
  function orderCard(o) {
    var idx = STEPS.indexOf(o.status), next = STEPS[idx + 1];
    var btns = '';
    if (!o.paid) btns += '<button class="btn small primary" data-pay="' + o.id + '">' + (o.pay === 'QRIS' ? 'Bayar QRIS' : 'Terima tunai') + '</button>';
    if (next) btns += '<button class="btn small" data-next="' + o.id + '">→ ' + STEP_LABEL[next] + '</button>';
    if (o.wa && WA_TEXT[o.status]) btns += '<button class="btn small" data-wa="' + o.id + '">Kirim WA</button>';
    if (o.status !== 'selesai') btns += '<button class="btn small danger" data-cancel="' + o.id + '">Batal</button>';
    return '<div class="order"><div class="head"><span>' + esc(o.no) + ' · ' + esc(o.name) + '</span><span>' + rp(o.total) + '</span></div>' +
      '<ul>' + o.items.map(function (i) { return '<li>' + i.qty + '× ' + esc(i.name) + '</li>'; }).join('') + '</ul>' +
      '<div class="meta">' + esc(o.type) + ' · ' + hhmm(o.createdAt) + ' · ' + (o.paid ? '<span class="paid">Lunas ' + esc(o.pay) + '</span>' : '<span class="unpaid">Belum bayar · ' + esc(o.pay) + '</span>') + '</div>' +
      '<div class="actions">' + btns + '</div></div>';
  }
  function orderById(id) { return db.orders.filter(function (o) { return o.id === id; })[0]; }

  $('board').addEventListener('click', function (e) {
    var p = e.target.closest('[data-pay]'), n = e.target.closest('[data-next]'), c = e.target.closest('[data-cancel]'), w = e.target.closest('[data-wa]');
    if (w) sendWa(orderById(+w.dataset.wa));
    if (p) payOrder(+p.dataset.pay);
    if (n) {
      var o = orderById(+n.dataset.next);
      if (o.status === 'siap' && !o.paid) { toast('Selesaikan pembayaran dulu'); return; }
      o.status = STEPS[STEPS.indexOf(o.status) + 1]; save(); renderAll();
      sendWa(o);
    }
    if (c) {
      var oc = orderById(+c.dataset.cancel);
      if (!confirm('Batalkan pesanan ' + oc.no + '? Stok akan dikembalikan.')) return;
      oc.items.forEach(function (i) { var m = menuById(i.id); if (m) m.stock += i.qty; });
      oc.status = 'batal'; oc.paid = false; save(); renderAll();
    }
  });

  var payingId = null;
  function payOrder(id) {
    var o = orderById(id); if (!o) return;
    if (o.pay === 'QRIS') { openQris(o); return; }
    markPaid(o);
  }
  function markPaid(o) { o.paid = true; o.paidAt = Date.now(); save(); toast('Pembayaran ' + o.no + ' tercatat'); renderAll(); }

  function openQris(o) {
    payingId = o.id;
    $('modal-title').textContent = 'QRIS · ' + o.no + ' · ' + o.name;
    $('modal-total').textContent = rp(o.total);
    var img = $('qr-img'), cv = $('qr-canvas');
    img.hidden = true; cv.hidden = false; drawFakeQr(cv, o.no);
    img.onload = function () { img.hidden = false; cv.hidden = true; $('qr-note').textContent = 'Scan QRIS, lalu pastikan notifikasi pembayaran masuk sebelum menekan Tandai Lunas.'; };
    img.onerror = function () { img.hidden = true; cv.hidden = false; };
    img.src = 'img/qris.png?' + Date.now();
    $('modal').hidden = false;
  }
  $('modal-cancel').addEventListener('click', function () { $('modal').hidden = true; payingId = null; });
  $('modal-ok').addEventListener('click', function () {
    var o = orderById(payingId); $('modal').hidden = true; payingId = null; if (o) markPaid(o);
  });
  function drawFakeQr(cv, seed) {
    var ctx = cv.getContext('2d'), n = 25, s = cv.width / n, h = 0, i, x, y;
    for (i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#111';
    function finder(fx, fy) {
      ctx.fillRect(fx * s, fy * s, 7 * s, 7 * s); ctx.fillStyle = '#fff'; ctx.fillRect((fx + 1) * s, (fy + 1) * s, 5 * s, 5 * s);
      ctx.fillStyle = '#111'; ctx.fillRect((fx + 2) * s, (fy + 2) * s, 3 * s, 3 * s);
    }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var inF = (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
      if (inF) continue;
      h = (h * 1664525 + 1013904223) >>> 0;
      if ((h >>> 16) & 1) ctx.fillRect(x * s, y * s, s, s);
    }
    finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  }

  // ---------- 3. STOK ----------
  function renderStok() {
    $('stok-table').querySelector('tbody').innerHTML = db.menu.map(function (m) {
      var low = m.stock <= m.min;
      return '<tr class="' + (low ? 'low' : '') + '"><td>' + esc(m.name) + (m.stock <= 0 ? ' (habis)' : low ? ' (menipis)' : '') + '</td>' +
        '<td><input type="number" min="0" value="' + m.price + '" data-f="price" data-id="' + m.id + '"></td>' +
        '<td><input type="number" min="0" value="' + m.cost + '" data-f="cost" data-id="' + m.id + '"></td>' +
        '<td><button class="btn small" data-st="-1" data-id="' + m.id + '">−</button> <b>' + m.stock + '</b> ' +
        '<button class="btn small" data-st="1" data-id="' + m.id + '">+</button> ' +
        '<button class="btn small" data-st="10" data-id="' + m.id + '">+10</button></td>' +
        '<td><input type="number" min="0" value="' + m.min + '" data-f="min" data-id="' + m.id + '"></td>' +
        '<td><button class="btn small danger" data-del="' + m.id + '">Hapus</button></td></tr>';
    }).join('');
  }
  $('stok-table').addEventListener('click', function (e) {
    var s = e.target.closest('[data-st]'), d = e.target.closest('[data-del]');
    if (s) { var m = menuById(+s.dataset.id); m.stock = Math.max(0, m.stock + +s.dataset.st); save(); renderAll(); }
    if (d && confirm('Hapus menu ini?')) { db.menu = db.menu.filter(function (x) { return x.id !== +d.dataset.del; }); save(); renderAll(); }
  });
  $('stok-table').addEventListener('change', function (e) {
    var f = e.target.dataset.f; if (!f) return;
    var m = menuById(+e.target.dataset.id); m[f] = Math.max(0, +e.target.value || 0); save(); renderAll();
  });
  $('form-add').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, id = db.nextId++;
    db.menu.push({ id: id, name: f.name.value.trim(), price: +f.price.value, cost: +f.cost.value, stock: +f.stock.value, min: +f.min.value });
    save(); f.reset(); f.min.value = 5; toast('Menu ditambahkan'); renderAll();
  });

  // ---------- 4. LAPORAN ----------
  function reportOrders() {
    var day = $('report-date').value || today();
    return db.orders.filter(function (o) { return o.paid && dateOf(o.paidAt) === day; });
  }
  function renderReport() {
    var os = reportOrders(), rev = 0, prof = 0, qty = {}, pay = {};
    os.forEach(function (o) {
      rev += o.total; pay[o.pay] = (pay[o.pay] || 0) + o.total;
      o.items.forEach(function (i) { prof += (i.price - i.cost) * i.qty; qty[i.name] = (qty[i.name] || 0) + i.qty; });
    });
    var stats = [['Pendapatan', rp(rev)], ['Laba kotor', rp(prof)], ['Transaksi', os.length], ['Rata-rata/transaksi', rp(os.length ? rev / os.length : 0)]];
    $('stats').innerHTML = stats.map(function (s) { return '<div class="stat"><small>' + s[0] + '</small><strong>' + s[1] + '</strong></div>'; }).join('');

    var top = Object.keys(qty).sort(function (a, b) { return qty[b] - qty[a]; }).slice(0, 6), mx = top.length ? qty[top[0]] : 1;
    $('top-items').innerHTML = top.length ? top.map(function (n) {
      return '<div class="bar-row"><span>' + esc(n) + '</span><div class="bar"><i style="width:' + (qty[n] / mx * 100) + '%"></i></div><b>' + qty[n] + '</b></div>';
    }).join('') : '<p class="empty">Belum ada penjualan.</p>';

    var pk = Object.keys(pay), pm = rev || 1;
    $('pay-split').innerHTML = pk.length ? pk.map(function (k) {
      return '<div class="bar-row"><span>' + k + '</span><div class="bar"><i style="width:' + (pay[k] / pm * 100) + '%"></i></div><b>' + Math.round(pay[k] / pm * 100) + '%</b></div>';
    }).join('') + '<p class="hint">Tunai ' + rp(pay.Tunai || 0) + ' · QRIS ' + rp(pay.QRIS || 0) + '</p>' : '<p class="empty">Belum ada pembayaran.</p>';

    $('history').querySelector('tbody').innerHTML = os.length ? os.slice().reverse().map(function (o) {
      return '<tr><td>' + esc(o.no) + '</td><td>' + hhmm(o.paidAt) + '</td><td>' + esc(o.name) + '</td><td>' +
        o.items.map(function (i) { return i.qty + '× ' + esc(i.name); }).join(', ') + '</td><td>' + o.pay + '</td><td>' + rp(o.total) + '</td></tr>';
    }).join('') : '<tr><td colspan="6" class="empty">Belum ada transaksi lunas pada tanggal ini.</td></tr>';
  }
  $('report-date').addEventListener('change', renderReport);
  $('btn-csv').addEventListener('click', function () {
    var rows = [['No', 'Tanggal', 'Jam', 'Pelanggan', 'Item', 'Metode', 'Total']];
    reportOrders().forEach(function (o) {
      rows.push([o.no, dateOf(o.paidAt), hhmm(o.paidAt), o.name, o.items.map(function (i) { return i.qty + 'x ' + i.name; }).join('; '), o.pay, o.total]);
    });
    var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'laporan-' + ($('report-date').value || today()) + '.csv'; a.click();
  });
  $('btn-reset').addEventListener('click', function () {
    if (confirm('Hapus semua transaksi dan kembalikan menu contoh?')) { reset(); cart = {}; renderAll(); toast('Data direset'); }
  });

  // ---------- Badge & status jaringan ----------
  function renderBadges() {
    var open = todaysOrders().filter(function (o) { return o.status !== 'selesai' && o.status !== 'batal'; }).length;
    var low = db.menu.filter(function (m) { return m.stock <= m.min; }).length;
    $('badge-kasir').textContent = open; $('badge-kasir').dataset.zero = open ? '0' : '1';
    $('badge-stok').textContent = low; $('badge-stok').dataset.zero = low ? '0' : '1';
  }
  function renderNet() {
    var on = navigator.onLine; $('net').textContent = on ? 'Online' : 'Offline — data tetap tersimpan'; $('net').className = 'net' + (on ? '' : ' off');
  }
  window.addEventListener('online', renderNet); window.addEventListener('offline', renderNet);
  // sinkron antar tab di browser yang sama
  window.addEventListener('storage', function (e) { if (e.key === KEY) { load(); renderAll(); } });

  function renderAll() {
    // bersihkan keranjang dari menu yang sudah dihapus / habis
    Object.keys(cart).forEach(function (id) { var m = menuById(+id); if (!m || m.stock <= 0) delete cart[id]; else if (cart[id] > m.stock) cart[id] = m.stock; });
    renderMenu(); renderCart(); renderTrack(); renderBoard(); renderStok(); renderReport(); renderBadges(); renderNet();
  }

  load();
  $('report-date').value = today();
  renderAll();
})();
