/* Warteg Mahasiswa OS — HTML + CSS + JavaScript biasa (tanpa framework).
   Data disimpan di Firebase Realtime Database, jadi sinkron antar perangkat. */
(function () {
  'use strict';

  // ---------- Firebase ----------
  firebase.initializeApp({
    apiKey: "AIzaSyA6pjSw9CXfDfJwqxpQWSqUmPrn4KaeJ9c",
    authDomain: "warteg-ca7be.firebaseapp.com",
    databaseURL: "https://warteg-ca7be-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "warteg-ca7be",
    storageBucket: "warteg-ca7be.firebasestorage.app",
    messagingSenderId: "193986488101",
    appId: "1:193986488101:web:3467eb145640a26d1adccc"
  });
  var auth = firebase.auth(), root = firebase.database().ref();

  var SEED_MENU = [
    ['Nasi Putih', 4000, 1500, 40, 10], ['Ayam Goreng', 10000, 6500, 20, 5], ['Telur Dadar', 4000, 2500, 25, 6],
    ['Tempe Orek', 3000, 1500, 30, 8], ['Sayur Lodeh', 3000, 1500, 25, 6], ['Lele Goreng', 9000, 6000, 12, 4],
    ['Tahu Goreng', 2000, 1000, 30, 8], ['Es Teh', 3000, 800, 35, 10]
  ];
  var STEPS = ['baru', 'diproses', 'siap', 'selesai'];
  var STEP_LABEL = { baru: 'Baru', diproses: 'Diproses', siap: 'Siap diambil', selesai: 'Selesai' };

  // salinan data dari server
  var db = { menu: [], orders: [] };
  var menuRaw = {}, modal = {}, ordersRaw = {};
  var isAdmin = false, connected = false;

  function fail(e) {
    toast(e && e.code && String(e.code).toUpperCase().indexOf('PERMISSION') >= 0
      ? 'Akses ditolak. Cek Rules database.' : 'Gagal menyimpan. Cek koneksi.');
    console.error(e);
  }
  function write(changes) { return root.update(changes).catch(fail); }

  function rebuild() {
    db.menu = Object.keys(menuRaw).map(function (k) {
      var m = menuRaw[k];
      return { id: k, name: String(m.name), price: +m.price || 0, stock: +m.stock || 0, min: +m.min || 0, cost: +modal[k] || 0 };
    });
    db.orders = Object.keys(ordersRaw).map(function (k) { return clean(k, ordersRaw[k]); })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
  }
  // data pesanan berasal dari HP pelanggan: rapikan, dan harga pesanan baru selalu diambil dari menu
  function clean(key, r) {
    var fresh = r.status === 'baru';
    var items = Object.keys(r.items || {}).map(function (k) {
      var i = r.items[k], m = menuById(i.id), q = Math.max(1, Math.floor(+i.qty) || 1);
      if (fresh && m) return { id: m.id, name: m.name, price: m.price, cost: m.cost, qty: q };
      return { id: String(i.id), name: String(i.name), price: +i.price || 0, cost: +i.cost || 0, qty: q };
    });
    return {
      id: key, no: String(r.no), name: String(r.name), wa: waNumber(r.wa || ''), type: String(r.type),
      pay: r.pay === 'Tunai' ? 'Tunai' : 'QRIS', items: items,
      total: items.reduce(function (s, i) { return s + i.price * i.qty; }, 0),
      paid: !!r.paid, paidAt: r.paidAt || null, status: r.status, createdAt: +r.createdAt || 0
    };
  }
  // simpan perubahan pesanan + status yang bisa dilihat pelanggan
  function orderChanges(o, extra, changes) {
    var path = 'orders/' + o.id + '/', track = 'track/' + dateOf(o.createdAt) + '/' + o.no + '/';
    changes = changes || {};
    changes[path + 'items'] = o.items;
    changes[path + 'total'] = o.total;
    Object.keys(extra).forEach(function (k) {
      changes[path + k] = extra[k];
      if (k === 'status' || k === 'paid') changes[track + k] = extra[k];
    });
    changes[track + 'total'] = o.total;
    return changes;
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
    // buka aplikasi WhatsApp langsung (tanpa tab baru), jadi cukup login sekali di aplikasinya
    window.location.href = 'whatsapp://send?phone=' + o.wa + '&text=' + encodeURIComponent(msg);
  }

  // ---------- Tab & login ----------
  var wanted = null;
  function showView(name) {
    if (name !== 'pesan' && !isAdmin) { wanted = name; $('login').hidden = false; return; }
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.view === name); });
    renderAll();
  }
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (b) showView(b.dataset.view);
  });
  $('login-cancel').addEventListener('click', function () { $('login').hidden = true; wanted = null; });
  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    $('login-msg').textContent = 'Memeriksa...';
    auth.signInWithEmailAndPassword($('login-email').value.trim(), $('login-pass').value)
      .catch(function () { $('login-msg').textContent = 'Email atau password salah.'; });
  });
  $('btn-logout').addEventListener('click', function () { auth.signOut(); });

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
        '<button class="btn small" data-add="' + esc(m.id) + '"' + (out ? ' disabled' : '') + '>+ Tambah</button></div>';
    }).join('');
  }
  $('menu-grid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]'); if (!b) return;
    changeQty(b.dataset.add, 1);
  });
  function changeQty(id, d) {
    var m = menuById(id); if (!m) return;
    var q = (cart[id] || 0) + d;
    if (q > m.stock) { toast('Stok ' + m.name + ' hanya ' + m.stock); q = m.stock; }
    if (q <= 0) delete cart[id]; else cart[id] = q;
    renderCart();
  }
  function cartTotal() {
    return Object.keys(cart).reduce(function (s, id) { var m = menuById(id); return s + (m ? m.price * cart[id] : 0); }, 0);
  }
  function renderCart() {
    var ids = Object.keys(cart);
    $('cart-items').innerHTML = ids.length ? ids.map(function (id) {
      var m = menuById(id);
      return '<div class="cart-row"><span class="nm">' + esc(m.name) + '</span><div class="qty">' +
        '<button data-dec="' + id + '">−</button><span>' + cart[id] + '</span><button data-inc="' + id + '">+</button></div>' +
        '<span>' + rp(m.price * cart[id]) + '</span></div>';
    }).join('') : '<p class="empty">Belum ada pesanan. Pilih menu di sebelah kiri.</p>';
    $('cart-total').textContent = rp(cartTotal());
    $('btn-order').disabled = !ids.length || sending;
  }
  $('cart-items').addEventListener('click', function (e) {
    var i = e.target.closest('[data-inc]'), d = e.target.closest('[data-dec]');
    if (i) changeQty(i.dataset.inc, 1); if (d) changeQty(d.dataset.dec, -1);
  });

  var sending = false;
  $('btn-order').addEventListener('click', function () {
    var ids = Object.keys(cart); if (!ids.length || sending) return;
    for (var k = 0; k < ids.length; k++) {
      var m = menuById(ids[k]);
      if (!m || m.stock < cart[ids[k]]) { toast('Stok ' + (m ? m.name : 'menu') + ' tidak cukup'); renderAll(); return; }
    }
    var waRaw = $('cust-wa').value.trim(), wa = waNumber(waRaw);
    if (waRaw && !wa) { toast('Nomor WhatsApp tidak valid'); $('cust-wa').focus(); return; }
    if (!connected) { toast('Tidak ada koneksi internet'); return; }
    var items = ids.map(function (id) {
      var m = menuById(id); return { id: m.id, name: m.name, price: m.price, qty: cart[id] };
    });
    var order = {
      name: $('cust-name').value.trim() || 'Tanpa nama', wa: wa, type: $('order-type').value, pay: $('pay-method').value,
      items: items, total: cartTotal(), paid: false, status: 'baru', createdAt: Date.now()
    };
    var day = today();
    sending = true; renderCart();
    root.child('counter/' + day).transaction(function (n) { return (n || 0) + 1; }).then(function (res) {
      order.no = 'A-' + ('00' + res.snapshot.val()).slice(-3);
      var changes = {};
      changes['orders/' + root.child('orders').push().key] = order;
      changes['track/' + day + '/' + order.no] = { name: order.name, total: order.total, pay: order.pay, paid: false, status: 'baru' };
      return root.update(changes);
    }).then(function () {
      cart = {};
      $('cust-name').value = ''; $('cust-wa').value = '';
      $('cart-msg').textContent = 'Pesanan terkirim! Nomor antrian kamu: ' + order.no + '. Simpan nomor ini untuk cek status.';
      $('track-no').value = order.no; watchTrack();
      toast('Pesanan ' + order.no + ' diterima');
    }).catch(fail).then(function () { sending = false; renderCart(); });
  });
  // pelanggan memantau status secara langsung
  var trackRef = null, trackData = null, trackNo = '';
  function watchTrack() {
    var no = $('track-no').value.trim().toUpperCase();
    if (trackRef) trackRef.off();
    trackRef = null; trackData = null; trackNo = '';
    if (/^A-\d{3}$/.test(no)) {
      trackRef = root.child('track/' + today() + '/' + no);
      trackRef.on('value', function (snap) { trackData = snap.val(); trackNo = no; renderTrack(); }, fail);
    } else if (no) { trackNo = no; }
    renderTrack();
  }
  function renderTrack() {
    var box = $('track-result'), o = trackData;
    if (!trackNo) { box.innerHTML = ''; return; }
    if (!o) { box.innerHTML = '<p class="empty">Nomor tidak ditemukan untuk hari ini.</p>'; return; }
    if (o.status === 'batal') { box.innerHTML = '<p class="empty">Pesanan ' + esc(trackNo) + ' dibatalkan.</p>'; return; }
    var cur = STEPS.indexOf(o.status);
    box.innerHTML = '<div class="ticket"><div class="no">' + esc(trackNo) + '</div><div><div>' + esc(o.name) +
      ' · ' + rp(o.total) + ' · ' + (o.paid ? 'Lunas' : 'Belum bayar (' + esc(o.pay) + ')') + '</div><div class="steps">' +
      STEPS.map(function (s, i) { return '<span class="step' + (i <= cur ? ' on' : '') + '">' + STEP_LABEL[s] + '</span>'; }).join('') +
      '</div></div></div>';
  }
  $('btn-track').addEventListener('click', watchTrack);
  $('track-no').addEventListener('keydown', function (e) { if (e.key === 'Enter') watchTrack(); });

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
    if (!o.paid) btns += '<button class="btn small primary" data-pay="' + esc(o.id) + '">' + (o.pay === 'QRIS' ? 'Bayar QRIS' : 'Terima tunai') + '</button>';
    if (next) btns += '<button class="btn small" data-next="' + esc(o.id) + '">→ ' + STEP_LABEL[next] + '</button>';
    if (o.wa && WA_TEXT[o.status]) btns += '<button class="btn small" data-wa="' + esc(o.id) + '">Kirim WA</button>';
    if (o.status !== 'selesai') btns += '<button class="btn small danger" data-cancel="' + esc(o.id) + '">Batal</button>';
    return '<div class="order"><div class="head"><span>' + esc(o.no) + ' · ' + esc(o.name) + '</span><span>' + rp(o.total) + '</span></div>' +
      '<ul>' + o.items.map(function (i) { return '<li>' + i.qty + '× ' + esc(i.name) + '</li>'; }).join('') + '</ul>' +
      '<div class="meta">' + esc(o.type) + ' · ' + hhmm(o.createdAt) + ' · ' + (o.paid ? '<span class="paid">Lunas ' + esc(o.pay) + '</span>' : '<span class="unpaid">Belum bayar · ' + esc(o.pay) + '</span>') + '</div>' +
      '<div class="actions">' + btns + '</div></div>';
  }
  function orderById(id) { return db.orders.filter(function (o) { return o.id === id; })[0]; }

  $('board').addEventListener('click', function (e) {
    var p = e.target.closest('[data-pay]'), n = e.target.closest('[data-next]'), c = e.target.closest('[data-cancel]'), w = e.target.closest('[data-wa]');
    if (w) sendWa(orderById(w.dataset.wa));
    if (p) payOrder(p.dataset.pay);
    if (n) {
      var o = orderById(n.dataset.next);
      if (o.status === 'siap' && !o.paid) { toast('Selesaikan pembayaran dulu'); return; }
      var changes = {};
      if (o.status === 'baru') { // stok berkurang saat pesanan mulai diproses
        var need = {};
        o.items.forEach(function (i) { need[i.id] = (need[i.id] || 0) + i.qty; });
        for (var id in need) {
          var m = menuById(id);
          if (!m || m.stock < need[id]) { toast('Stok ' + (m ? m.name : 'menu') + ' tidak cukup'); return; }
          changes['menu/' + id + '/stock'] = m.stock - need[id];
        }
      }
      o.status = STEPS[STEPS.indexOf(o.status) + 1];
      sendWa(o);
      write(orderChanges(o, { status: o.status }, changes));
    }
    if (c) {
      var oc = orderById(c.dataset.cancel);
      if (!confirm('Batalkan pesanan ' + oc.no + '?')) return;
      var back = {};
      if (oc.status !== 'baru') oc.items.forEach(function (i) {
        var m = menuById(i.id); if (m) back['menu/' + i.id + '/stock'] = m.stock += i.qty;
      });
      write(orderChanges(oc, { status: 'batal', paid: false }, back));
    }
  });

  var payingId = null;
  function payOrder(id) {
    var o = orderById(id); if (!o) return;
    if (o.pay === 'QRIS') { openQris(o); return; }
    markPaid(o);
  }
  function markPaid(o) {
    write(orderChanges(o, { paid: true, paidAt: Date.now() })).then(function () { toast('Pembayaran ' + o.no + ' tercatat'); });
  }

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
        '<td><input type="number" min="0" value="' + m.price + '" data-f="price" data-id="' + esc(m.id) + '"></td>' +
        '<td><input type="number" min="0" value="' + m.cost + '" data-f="cost" data-id="' + esc(m.id) + '"></td>' +
        '<td><button class="btn small" data-st="-1" data-id="' + esc(m.id) + '">−</button> <b>' + m.stock + '</b> ' +
        '<button class="btn small" data-st="1" data-id="' + esc(m.id) + '">+</button> ' +
        '<button class="btn small" data-st="10" data-id="' + esc(m.id) + '">+10</button></td>' +
        '<td><input type="number" min="0" value="' + m.min + '" data-f="min" data-id="' + esc(m.id) + '"></td>' +
        '<td><button class="btn small danger" data-del="' + esc(m.id) + '">Hapus</button></td></tr>';
    }).join('');
  }
  $('stok-table').addEventListener('click', function (e) {
    var s = e.target.closest('[data-st]'), d = e.target.closest('[data-del]');
    if (s) {
      var by = +s.dataset.st;
      root.child('menu/' + s.dataset.id + '/stock').transaction(function (n) { return Math.max(0, (n || 0) + by); }).catch(fail);
    }
    if (d && confirm('Hapus menu ini?')) {
      var gone = {}; gone['menu/' + d.dataset.del] = null; gone['modal/' + d.dataset.del] = null; write(gone);
    }
  });
  $('stok-table').addEventListener('change', function (e) {
    var f = e.target.dataset.f; if (!f) return;
    var id = e.target.dataset.id, c = {};
    c[f === 'cost' ? 'modal/' + id : 'menu/' + id + '/' + f] = Math.max(0, +e.target.value || 0);
    write(c);
  });
  $('form-add').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, id = 'm' + Date.now(), c = {};
    c['menu/' + id] = { name: f.name.value.trim(), price: +f.price.value, stock: +f.stock.value, min: +f.min.value };
    c['modal/' + id] = +f.cost.value;
    write(c); f.reset(); f.min.value = 5; toast('Menu ditambahkan');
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
    var csv = rows.map(function (r) { return r.map(function (c) { var v = String(c); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'laporan-' + ($('report-date').value || today()) + '.csv'; a.click();
  });
  function seedChanges() {
    var menu = {}, cost = {};
    SEED_MENU.forEach(function (r, i) {
      menu['m' + (i + 1)] = { name: r[0], price: r[1], stock: r[3], min: r[4] };
      cost['m' + (i + 1)] = r[2];
    });
    return { menu: menu, modal: cost };
  }
  $('btn-reset').addEventListener('click', function () {
    if (!confirm('Hapus SEMUA transaksi di semua perangkat dan kembalikan menu contoh?')) return;
    var c = seedChanges(); c.orders = null; c.track = null; c.counter = null;
    write(c).then(function () { cart = {}; renderAll(); toast('Data direset'); });
  });

  // ---------- Badge & status jaringan ----------
  function renderBadges() {
    var open = todaysOrders().filter(function (o) { return o.status !== 'selesai' && o.status !== 'batal'; }).length;
    var low = db.menu.filter(function (m) { return m.stock <= m.min; }).length;
    $('badge-kasir').textContent = open; $('badge-kasir').dataset.zero = open ? '0' : '1';
    $('badge-stok').textContent = low; $('badge-stok').dataset.zero = low ? '0' : '1';
  }
  function renderNet() {
    var on = connected; $('net').textContent = on ? 'Online' : 'Menghubungkan...'; $('net').className = 'net' + (on ? '' : ' off');
  }
  root.child('.info/connected').on('value', function (s) { connected = s.val() === true; renderNet(); });
  root.child('menu').on('value', function (s) { menuRaw = s.val() || {}; rebuild(); renderAll(); }, fail);

  var known = null;
  function watchAdmin() {
    root.child('modal').on('value', function (s) { modal = s.val() || {}; rebuild(); renderAll(); }, fail);
    root.child('orders').on('value', function (s) {
      ordersRaw = s.val() || {};
      var fresh = Object.keys(ordersRaw).filter(function (k) { return known && !known[k]; });
      known = {}; Object.keys(ordersRaw).forEach(function (k) { known[k] = 1; });
      rebuild(); renderAll();
      if (fresh.length) toast('Pesanan baru: ' + ordersRaw[fresh[0]].no);
    }, fail);
  }
  auth.onAuthStateChanged(function (user) {
    root.child('modal').off(); root.child('orders').off();
    isAdmin = false; modal = {}; ordersRaw = {}; known = null;
    $('btn-logout').hidden = !user;
    if (!user) { rebuild(); showView('pesan'); return; }
    // hanya akun yang UID-nya tercantum di Rules yang bisa membaca 'modal'
    root.child('modal').once('value').then(function (s) {
      isAdmin = true; $('login').hidden = true; $('login-msg').textContent = ''; $('login-pass').value = '';
      if (!s.exists()) write(seedChanges());
      watchAdmin();
      if (wanted) { var w = wanted; wanted = null; showView(w); }
    }).catch(function () {
      $('login-msg').textContent = 'Akun ini belum terdaftar sebagai kasir. UID: ' + user.uid;
      $('login').hidden = false;
    });
  });

  function renderAll() {
    // bersihkan keranjang dari menu yang sudah dihapus / habis
    if (db.menu.length) Object.keys(cart).forEach(function (id) { var m = menuById(id); if (!m || m.stock <= 0) delete cart[id]; else if (cart[id] > m.stock) cart[id] = m.stock; });
    renderMenu(); renderCart(); renderTrack(); renderBoard(); renderStok(); renderReport(); renderBadges(); renderNet();
  }

  $('report-date').value = today();
  renderAll();
})();
