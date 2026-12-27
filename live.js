// Đồng bộ real time qua Firebase Realtime Database (chỉ dùng cho bản PWA).
// Firebase chỉ giữ: tín hiệu "có thay đổi" và số mục đã chọn/thiếu của từng phần việc.
// Họ tên, danh sách mục và ghi chú vẫn chỉ nằm trong Google Sheet.
(function () {
  var DB_URL = "https://pccc-kv1-97db1-default-rtdb.asia-southeast1.firebasedatabase.app";
  var SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
  var FAST_MS = 4000;    // khi Firebase chưa nối được: hỏi máy chủ như cũ
  var SLOW_MS = 30000;   // khi Firebase đang nối: chỉ hỏi dự phòng
  var db = null, connected = false, timer = null, pingTimer = null;
  var live = {}, lastSlots = null, lastSent = "";

  function key(plate) { return plate.replace(/[.#$\[\]\/ ]/g, "_"); }
  function slotNo(nguoi) {
    for (var i = 0; i < ASSIGNMENT.length; i++) if (ASSIGNMENT[i].nguoi === nguoi) return i;
    return -1;
  }
  function quiet(p) { if (p && p.catch) p.catch(function () {}); }

  // Hỏi máy chủ định kỳ; ẩn ứng dụng thì ngừng
  function schedule() {
    clearInterval(timer);
    timer = setInterval(function () { if (!document.hidden) refresh(); }, connected ? SLOW_MS : FAST_MS);
  }
  schedule();
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });

  // Số trực tiếp đè lên số từ máy chủ, chỉ với ô đã có tên và đúng ngày hôm nay
  var drawSlots = window.renderSlots;
  function draw() {
    if (!lastSlots) return;
    drawSlots(lastSlots.map(function (s) {
      var v = live[slotNo(s.nguoi)];
      if (!v || !s.ten || v.day !== localDay() || v.total !== s.total) return s;
      return Object.assign({}, s, { done: v.done, missing: v.missing });
    }));
  }
  window.renderSlots = function (slots) { lastSlots = slots; draw(); };

  // Mỗi lần chọn Đủ/Thiếu: gửi ngay số đếm, không chờ bấm Xác nhận
  var saveDraft = window.writeDraft;
  window.writeDraft = function () {
    saveDraft();
    var i = slotNo(NGUOI);
    if (!db || i < 0 || !slotMine || !items.length) return;
    var v = {
      day: localDay(),
      done: items.filter(function (x) { return x.status; }).length,
      total: items.length,
      missing: items.filter(function (x) { return x.status === "thieu"; }).length
    };
    var sig = i + JSON.stringify(v);
    if (sig === lastSent) return;
    lastSent = sig;
    quiet(db.ref("live/" + key(PLATE) + "/" + i).set(v));
  };

  function ping(plate) {
    if (db) quiet(db.ref("ping/" + key(plate)).set(firebase.database.ServerValue.TIMESTAMP));
  }
  function clearSlot(plate, nguoi) {
    var i = slotNo(nguoi);
    lastSent = "";
    if (db && i >= 0) quiet(db.ref("live/" + key(plate) + "/" + i).remove());
  }

  // Sau khi máy chủ lưu xong (tên, xác nhận, mở khoá, bảo trì) thì báo các máy khác tải lại
  var WRITES = {
    setRoster: function (a) { clearSlot(a[0], a[1]); ping(a[0]); },
    confirmCheck: function (a) { ping(a[0]); },
    adminMoKhoaTen: function (a) { clearSlot(a[0], a[1]); ping(a[0]); },
    adminDatBaoTri: function () {
      ["BKS 15CD-000.04", "BKS 15A-006.81", "BKS 15A-007.04"].forEach(ping);
    }
  };
  var base = google.script.run;
  function wrap(ok, fail) {
    var r = {
      withSuccessHandler: function (f) { return wrap(f, fail); },
      withFailureHandler: function (f) { return wrap(ok, f); }
    };
    ["getState", "setRoster", "setItem", "confirmCheck", "adminDangNhap", "adminDatBaoTri", "adminMoKhoaTen"].forEach(function (fn) {
      r[fn] = function () {
        var args = arguments;
        var t = base.withSuccessHandler(function (data) {
          if (WRITES[fn]) WRITES[fn](args);
          if (ok) ok(data);
        }).withFailureHandler(fail);
        t[fn].apply(t, args);
      };
    });
    return r;
  }
  google.script.run = wrap(null, null);

  function start() {
    firebase.initializeApp({ databaseURL: DB_URL });
    db = firebase.database();
    db.ref(".info/connected").on("value", function (s) { connected = !!s.val(); schedule(); });
    db.ref("live/" + key(PLATE)).on("value", function (s) { live = s.val() || {}; draw(); }, function () {});
    db.ref("ping/" + key(PLATE)).on("value", function () {
      clearTimeout(pingTimer);                 // gộp các tín hiệu dồn dập
      pingTimer = setTimeout(refresh, 300);
    }, function () { connected = false; schedule(); });
  }
  function load(src, next) {
    var s = document.createElement("script");
    s.src = src;
    s.onload = next;               // tải lỗi thì vẫn chạy kiểu hỏi 4 giây
    document.head.appendChild(s);
  }
  load(SDK + "firebase-app-compat.js", function () { load(SDK + "firebase-database-compat.js", start); });
})();
