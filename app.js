/* Latihan ASAS — app.js (tanpa build step, tanpa backend) */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var shuffle = function (a) {
    var x = a.slice();
    for (var i = x.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = x[i]; x[i] = x[j]; x[j] = t;
    }
    return x;
  };
  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  var BENTUK_LABEL = { PG: 'Pilihan Ganda', BS: 'Benar / Salah', TF: 'Benar / Salah', PGK: 'Pilihan Ganda Kompleks', MATCH: 'Menjodohkan', Esai: 'Esai / Uraian', Isian: 'Isian Singkat' };
  var norm = function (s) { return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' '); };

  /* ---------- penyimpanan ---------- */
  function loadJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function saveJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  var store = loadJSON(CFG.storageKey, { answered: {}, bookmarks: [], simHistory: [], lastLatihan: null, simActive: null });
  var settings = loadJSON(CFG.storageKey + ':settings', { theme: 'light', font: 16 });
  function saveStore() { saveJSON(CFG.storageKey, store); }
  function saveSettings() { saveJSON(CFG.storageKey + ':settings', settings); }
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.style.display = 'block';
    clearTimeout(t._h); t._h = setTimeout(function () { t.style.display = 'none'; }, 2600);
  }

  /* ---------- data ---------- */
  var QUESTIONS = [], MATERI = null, CONTOH = [];
  var latihan = { list: [], idx: 0, sessionAns: {} };
  var sim = null, simTimerH = null;

  function fetchJSON(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return r.json(); });
  }

  /* ---------- tema & font ---------- */
  function applySettings() {
    document.documentElement.setAttribute('data-theme', settings.theme);
    var b = $('#themeToggle');
    b.setAttribute('aria-pressed', settings.theme === 'dark' ? 'true' : 'false');
    b.textContent = settings.theme === 'dark' ? '☀️ Terang' : '🌙 Gelap';
    document.documentElement.style.setProperty('--fs', settings.font + 'px');
  }
  $('#themeToggle').addEventListener('click', function () {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
    applySettings(); saveSettings();
  });
  $('#fontDown').addEventListener('click', function () {
    settings.font = Math.max(14, settings.font - 1); applySettings(); saveSettings();
  });
  $('#fontUp').addEventListener('click', function () {
    settings.font = Math.min(20, settings.font + 1); applySettings(); saveSettings();
  });

  /* ---------- tab ---------- */
  $$('nav.tabs button').forEach(function (btn) {
    btn.addEventListener('click', function () { showTab(btn.getAttribute('data-tab')); });
  });
  function showTab(name) {
    $$('nav.tabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === name); });
    $$('.tab').forEach(function (t) { t.classList.toggle('active', t.id === 'tab-' + name); });
    if (name === 'statistik') renderStatistik();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $('#ctaLatihan').addEventListener('click', function () { showTab('latihan'); });
  $('#ctaSimulasi').addEventListener('click', function () { showTab('simulasi'); });

  /* ---------- hitung mundur ---------- */
  var examDate = new Date(CFG.examISO);
  function tickCountdown() {
    var now = new Date();
    var diff = examDate - now;
    var el = $('#countdown');
    if (diff <= 0) {
      el.textContent = diff > -86400000 ? '📝 ASAS hari ini — semangat!' : 'ASAS sudah selesai. Tetap semangat belajar!';
      return;
    }
    var d = Math.floor(diff / 86400000);
    var h = Math.floor(diff % 86400000 / 3600000);
    var m = Math.floor(diff % 3600000 / 60000);
    var s = Math.floor(diff % 60000 / 1000);
    el.textContent = '⏳ ASAS ' + d + ' hari ' + h + ' jam ' + m + ' mnt ' + s + ' dtk lagi';
  }
  setInterval(tickCountdown, 1000);

  /* ---------- beranda ---------- */
  function renderHome() {
    $('#homeInfo').textContent = CFG.homeInfo;
    var ans = store.answered, total = Object.keys(ans).length;
    var benar = Object.keys(ans).filter(function (k) { return ans[k].correct; }).length;
    var acc = total ? Math.round(benar / total * 100) : 0;
    var best = store.simHistory.length ? Math.max.apply(null, store.simHistory.map(function (h) { return h.pct; })) : 0;
    $('#homeStats').innerHTML =
      '<div class="stat"><b>' + QUESTIONS.length + '</b><span>soal latihan</span></div>' +
      '<div class="stat"><b>' + total + '</b><span>soal dijawab</span></div>' +
      '<div class="stat"><b>' + acc + '%</b><span>akurasi latihan</span></div>' +
      '<div class="stat"><b>' + (best ? best + '%' : '—') + '</b><span>skor simulasi terbaik</span></div>';
    var last = store.lastLatihan;
    $('#resumeLine').textContent = last && last.total
      ? 'Terakhir berlatih: ' + last.topik + ' • ' + last.level + ' • soal ' + (last.idx + 1) + ' dari ' + last.total + '.'
      : '';
  }

  /* ---------- latihan ---------- */
  function unique(arr) { return Array.from(new Set(arr)); }
  function populateFilters() {
    var topiks = unique(QUESTIONS.map(function (q) { return q.topik; })).sort();
    var levels = unique(QUESTIONS.map(function (q) { return q.level; }).filter(function (l) { return l; }));
    var bentuks = unique(QUESTIONS.map(function (q) { return q.bentuk; }));
    $('#fTopik').innerHTML = '<option value="">Semua topik</option>' + topiks.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
    $('#fLevel').innerHTML = '<option value="">Semua tingkat</option>' + levels.map(function (l) { return '<option>' + esc(l) + '</option>'; }).join('');
    $('#fBentuk').innerHTML = '<option value="">Semua bentuk</option>' + bentuks.map(function (b) { return '<option value="' + esc(b) + '">' + esc(BENTUK_LABEL[b] || b) + '</option>'; }).join('');
  }
  function correctIndices(q) {
    var idx = [];
    (q.options || []).forEach(function (o, i) { if (o.correct) idx.push(i); });
    return idx;
  }
  function isBookmarked(id) { return store.bookmarks.indexOf(id) !== -1; }
  function toggleBookmark(id) {
    var i = store.bookmarks.indexOf(id);
    if (i === -1) store.bookmarks.push(id); else store.bookmarks.splice(i, 1);
    saveStore();
  }

  $('#btnMulaiLatihan').addEventListener('click', function () {
    var topik = $('#fTopik').value, level = $('#fLevel').value, bentuk = $('#fBentuk').value;
    var onlyBm = $('#fBookmarkOnly').checked;
    var list = QUESTIONS.filter(function (q) {
      return (!topik || q.topik === topik) && (!level || q.level === level) &&
        (!bentuk || q.bentuk === bentuk) && (!onlyBm || isBookmarked(q.id));
    });
    if (!list.length) { toast('Tidak ada soal yang cocok dengan filter.'); return; }
    if ($('#fAcak').checked) list = shuffle(list);
    latihan.list = list; latihan.idx = 0; latihan.sessionAns = {};
    $('#latihanBox').classList.remove('hidden');
    renderLatihan();
    $('#latihanBox').scrollIntoView({ behavior: 'smooth' });
  });
  $('#btnLatihanPrev').addEventListener('click', function () {
    if (latihan.idx > 0) { latihan.idx--; renderLatihan(); }
  });
  $('#btnLatihanNext').addEventListener('click', function () {
    if (latihan.idx < latihan.list.length - 1) { latihan.idx++; renderLatihan(); }
    else { toast('Sudah soal terakhir.'); }
  });
  $('#btnAkhiriLatihan').addEventListener('click', function () {
    store.lastLatihan = { topik: $('#fTopik').value || 'Semua topik', level: $('#fLevel').value || 'Semua tingkat', idx: latihan.idx, total: latihan.list.length };
    saveStore();
    $('#latihanBox').classList.add('hidden');
    renderHome();
    toast('Progres latihan tersimpan.');
  });
  $('#latihanBookmark').addEventListener('click', function () {
    var q = latihan.list[latihan.idx]; if (!q) return;
    toggleBookmark(q.id); renderLatihanBookmark();
    toast(isBookmarked(q.id) ? 'Soal ditandai ⭐' : 'Tanda dihapus.');
  });
  function renderLatihanBookmark() {
    var q = latihan.list[latihan.idx]; if (!q) return;
    var b = $('#latihanBookmark');
    b.textContent = isBookmarked(q.id) ? '★' : '☆';
    b.classList.toggle('on', isBookmarked(q.id));
  }

  function qHeader(q) {
    return '<div class="qhead">' +
      '<span class="chip">' + esc(q.topik) + '</span>' +
      (q.level ? '<span class="pill">' + esc(q.level) + '</span>' : '') +
      '<span class="pill">' + esc(BENTUK_LABEL[q.bentuk] || q.bentuk) + '</span>' +
      '<span class="pill">' + esc(q.id) + '</span></div>';
  }
  function feedbackHTML(q, ok, extra) {
    var h = '<div class="feedback ' + (ok ? 'ok' : 'bad') + '"><b>' + (ok ? '✅ Benar!' : '❌ Belum tepat.') + '</b>' + (extra || '');
    if (q.explanation) h += '<div class="exp"><b>Pembahasan:</b><br>' + esc(q.explanation) + '</div>';
    return h + '</div>';
  }
  function recordAnswer(q, ok) {
    store.answered[q.id] = { correct: !!ok, ts: Date.now() };
    saveStore();
  }

  function renderLatihan() {
    var q = latihan.list[latihan.idx]; if (!q) return;
    $('#latihanPos').textContent = 'Soal ' + (latihan.idx + 1) + ' dari ' + latihan.list.length;
    $('#latihanBar').style.width = ((latihan.idx + 1) / latihan.list.length * 100) + '%';
    renderLatihanBookmark();
    var box = $('#latihanSoal');
    var prev = store.answered[q.id];
    var html = qHeader(q) + '<div class="qstem">' + esc(q.stem) + '</div>';
    if (q.bentuk === 'PG' || q.bentuk === 'BS' || q.bentuk === 'TF') {
      html += '<div class="opts">' + q.options.map(function (o, i) {
        return '<button class="opt" data-i="' + i + '"><span class="key">' + LETTERS[i] + '</span><span>' + esc(o.text) + '</span><span class="mark"></span></button>';
      }).join('') + '</div><div id="latihanFb"></div>';
      box.innerHTML = html;
      var btns = $$('#latihanSoal .opt');
      var answered = !!prev;
      btns.forEach(function (b) {
        var i = +b.getAttribute('data-i');
        if (answered) {
          b.disabled = true;
          if (q.options[i].correct) { b.classList.add('right'); b.querySelector('.mark').textContent = '✓'; }
          else if (prev.choice === i) { b.classList.add('wrong'); b.querySelector('.mark').textContent = '✗'; }
        }
        b.addEventListener('click', function () {
          if (store.answered[q.id]) return;
          var ok = !!q.options[i].correct;
          recordAnswer(q, ok);
          store.answered[q.id].choice = i; saveStore();
          btns.forEach(function (bb, j) {
            bb.disabled = true;
            if (q.options[j].correct) { bb.classList.add('right'); bb.querySelector('.mark').textContent = '✓'; }
            else if (j === i) { bb.classList.add('wrong'); bb.querySelector('.mark').textContent = '✗'; }
          });
          $('#latihanFb').innerHTML = feedbackHTML(q, ok);
        });
      });
      if (answered) $('#latihanFb').innerHTML = feedbackHTML(q, prev.correct);
    } else if (q.bentuk === 'PGK') {
      html += '<p class="small muted">Pilih <b>semua</b> pernyataan yang tepat, lalu tekan Periksa.</p><div class="opts">' +
        q.options.map(function (o, i) {
          return '<button class="opt" data-i="' + i + '"><span class="key">' + LETTERS[i] + '</span><span>' + esc(o.text) + '</span></button>';
        }).join('') + '</div>' +
        '<button class="btn block" id="latihanPeriksa" style="margin-top:12px">Periksa Jawaban</button><div id="latihanFb"></div>';
      box.innerHTML = html;
      var sel = new Set();
      var btns2 = $$('#latihanSoal .opt');
      btns2.forEach(function (b) {
        b.addEventListener('click', function () {
          if (store.answered[q.id]) return;
          var i = +b.getAttribute('data-i');
          if (sel.has(i)) { sel.delete(i); b.classList.remove('sel'); }
          else { sel.add(i); b.classList.add('sel'); }
        });
      });
      var showPGK = function (ok) {
        btns2.forEach(function (bb, j) {
          bb.disabled = true;
          if (q.options[j].correct) bb.classList.add('right');
          else if (sel.has(j)) bb.classList.add('wrong');
        });
        $('#latihanPeriksa').disabled = true;
        $('#latihanFb').innerHTML = feedbackHTML(q, ok,
          '<br><span class="small">Jawaban benar: ' + correctIndices(q).map(function (i) { return LETTERS[i]; }).join(', ') + '</span>');
      };
      if (prev) {
        correctIndices(q).forEach(function (i) { sel.add(i); });
        btns2.forEach(function (bb, j) { if (sel.has(j)) bb.classList.add('sel'); });
        showPGK(prev.correct);
      }
      $('#latihanPeriksa').addEventListener('click', function () {
        if (store.answered[q.id]) return;
        if (!sel.size) { toast('Pilih dulu minimal satu pernyataan.'); return; }
        var ci = correctIndices(q);
        var ok = sel.size === ci.length && ci.every(function (i) { return sel.has(i); });
        recordAnswer(q, ok); showPGK(ok);
      });
    } else if (q.bentuk === 'MATCH') {
      var pairs = q.pairs || [];
      var rights = shuffle(pairs.map(function (p) { return p[1]; }));
      html += '<p class="small muted">Pilih pasangan yang tepat untuk setiap item di kolom kiri.</p>' +
        pairs.map(function (p, i) {
          return '<div class="matchrow"><div class="left">' + esc(p[0]) + '</div>' +
            '<select data-i="' + i + '" aria-label="Pasangan untuk ' + esc(p[0]) + '">' +
            '<option value="">— pilih pasangan —</option>' +
            rights.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') +
            '</select></div>';
        }).join('') +
        '<button class="btn block" id="latihanPeriksa" style="margin-top:6px">Periksa Jawaban</button><div id="latihanFb"></div>';
      box.innerHTML = html;
      var checkMatch = function () {
        var sels = $$('#latihanSoal select');
        var ok = sels.every(function (s, i) { return s.value === pairs[i][1]; });
        return ok;
      };
      var showMatch = function (ok) {
        $$('#latihanSoal select').forEach(function (s, i) {
          s.disabled = true;
          s.style.borderColor = s.value === pairs[i][1] ? 'var(--ok)' : 'var(--bad)';
        });
        $('#latihanPeriksa').disabled = true;
        var extra = '<br><span class="small">Pasangan benar:<br>' +
          pairs.map(function (p) { return esc(p[0]) + ' → ' + esc(p[1]); }).join('<br>') + '</span>';
        $('#latihanFb').innerHTML = feedbackHTML(q, ok, extra);
      };
      if (prev) {
        $$('#latihanSoal select').forEach(function (s, i) {
          var v = prev.correct ? pairs[i][1] : '';
          if (v) s.value = v;
        });
        showMatch(prev.correct);
      }
      $('#latihanPeriksa').addEventListener('click', function () {
        if (store.answered[q.id]) return;
        var sels = $$('#latihanSoal select');
        if (sels.some(function (s) { return !s.value; })) { toast('Lengkapi semua pasangan dulu.'); return; }
        var ok = checkMatch();
        recordAnswer(q, ok); showMatch(ok);
      });
    } else if (q.bentuk === 'Esai') {
      html += '<textarea class="f" id="latihanEsai" placeholder="Tulis jawabanmu di sini…"></textarea>' +
        '<div class="row" style="margin-top:10px"><button class="btn grow" id="latihanLihatPoin">Lihat Poin Jawaban</button></div>' +
        '<div id="latihanPoin" class="hidden" style="margin-top:10px"></div><div id="latihanFb"></div>';
      box.innerHTML = html;
      var poin = q.answer_points || '';
      var showPoin = function () {
        $('#latihanPoin').classList.remove('hidden');
        $('#latihanPoin').innerHTML = '<div class="feedback ok"><b>📋 Poin jawaban:</b><div class="exp">' + esc(poin) + '</div>' +
          '<p class="small" style="margin:10px 0 0">Bandingkan dengan jawabanmu, lalu nilai sendiri:</p>' +
          '<div class="row" style="margin-top:8px"><button class="btn" id="esaiBenar">✅ Saya sudah benar</button>' +
          '<button class="btn ghost" id="esaiSalah">❌ Belum benar</button></div></div>';
        $('#esaiBenar').addEventListener('click', function () { recordAnswer(q, true); afterEsai(true); });
        $('#esaiSalah').addEventListener('click', function () { recordAnswer(q, false); afterEsai(false); });
      };
      var afterEsai = function (ok) {
        $('#latihanFb').innerHTML = '<div class="feedback ' + (ok ? 'ok' : 'bad') + '">' +
          (ok ? '✅ Bagus, lanjutkan!' : '❌ Tidak apa-apa — baca lagi poin jawabannya dan coba soal lain yang sejenis.') + '</div>';
      };
      if (prev) {
        showPoin();
        $('#latihanLihatPoin').disabled = true;
        afterEsai(prev.correct);
      }
      $('#latihanLihatPoin').addEventListener('click', function () {
        if (store.answered[q.id]) return;
        showPoin();
      });
    } else if (q.bentuk === 'Isian') {
      html += '<input class="f" id="latihanIsian" type="text" placeholder="Tulis jawaban singkat…" autocomplete="off">' +
        '<button class="btn block" id="latihanPeriksa" style="margin-top:10px">Periksa Jawaban</button><div id="latihanFb"></div>';
      box.innerHTML = html;
      var checkIsian = function () {
        var v = $('#latihanIsian').value;
        var ok = norm(v) === norm(q.answer);
        recordAnswer(q, ok);
        $('#latihanIsian').disabled = true;
        $('#latihanPeriksa').disabled = true;
        $('#latihanFb').innerHTML = feedbackHTML(q, ok,
          ok ? '' : '<br><span class="small">Jawaban benar: <b>' + esc(q.answer) + '</b></span>');
      };
      if (prev) {
        $('#latihanIsian').value = q.answer;
        $('#latihanIsian').disabled = true;
        $('#latihanPeriksa').disabled = true;
        $('#latihanFb').innerHTML = feedbackHTML(q, prev.correct,
          prev.correct ? '' : '<br><span class="small">Jawaban benar: <b>' + esc(q.answer) + '</b></span>');
      }
      $('#latihanPeriksa').addEventListener('click', function () {
        if (store.answered[q.id]) return;
        if (!$('#latihanIsian').value.trim()) { toast('Tulis dulu jawabanmu.'); return; }
        checkIsian();
      });
      $('#latihanIsian').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') $('#latihanPeriksa').click();
      });
    }
  }

  /* ---------- simulasi ---------- */
  function simPool() { return QUESTIONS.filter(function (q) { return q.bentuk !== 'Esai'; }); }
  function renderSimSetup() {
    var n = CFG.simCount, m = CFG.simMinutes;
    $('#simInfo').textContent = n + ' soal • ' + m + ' menit • soal diacak dari ' + simPool().length + ' soal (semua topik).';
    $('#simRules').innerHTML =
      '<li>Soal esai tidak masuk simulasi karena dinilai mandiri lewat poin jawaban.</li>' +
      '<li>Jawab semua soal, tandai yang ragu-ragu (⚑), lalu tekan "Selesai &amp; Lihat Nilai".</li>' +
      '<li>Nilai dan pembahasan tersimpan di riwayat simulasi.</li>';
    var act = store.simActive;
    if (act && act.endsAt > Date.now()) {
      $('#simResumeNote').innerHTML = 'Ada simulasi yang belum selesai (ronde ' + act.qids.length + ' soal). ' +
        '<button class="btn ghost" id="btnLanjutSim">▶ Lanjutkan Simulasi</button>';
      $('#btnLanjutSim').addEventListener('click', function () { resumeSim(); });
    } else {
      $('#simResumeNote').textContent = '';
      if (act) { store.simActive = null; saveStore(); }
    }
  }
  $('#btnMulaiSimulasi').addEventListener('click', function () {
    var pool = shuffle(simPool());
    var qids = pool.slice(0, CFG.simCount).map(function (q) { return q.id; });
    sim = { qids: qids, answers: {}, flagged: [], idx: 0, startedAt: Date.now(), endsAt: Date.now() + CFG.simMinutes * 60000 };
    store.simActive = sim; saveStore();
    $('#simSetup').classList.add('hidden');
    $('#simHasil').classList.add('hidden');
    $('#simBox').classList.remove('hidden');
    startSimTimer();
    renderSim();
  });
  function resumeSim() {
    sim = store.simActive;
    if (!sim || sim.endsAt <= Date.now()) { store.simActive = null; saveStore(); renderSimSetup(); return; }
    $('#simSetup').classList.add('hidden');
    $('#simHasil').classList.add('hidden');
    $('#simBox').classList.remove('hidden');
    startSimTimer();
    renderSim();
  }
  function startSimTimer() {
    clearInterval(simTimerH);
    var update = function () {
      if (!sim) return;
      var left = sim.endsAt - Date.now();
      if (left <= 0) {
        $('#simTimer').textContent = '00:00';
        submitSim(true);
        return;
      }
      var mm = Math.floor(left / 60000), ss = Math.floor(left % 60000 / 1000);
      var t = (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
      var el = $('#simTimer');
      el.textContent = t;
      el.classList.toggle('low', left < 5 * 60000);
    };
    update();
    simTimerH = setInterval(update, 1000);
  }
  function simQ(i) {
    var id = sim.qids[i];
    return QUESTIONS.find(function (q) { return q.id === id; });
  }
  function renderSim() {
    if (!sim) return;
    var q = simQ(sim.idx);
    $('#simPos').textContent = 'Soal ' + (sim.idx + 1) + ' dari ' + sim.qids.length;
    var flagBtn = $('#simFlag');
    flagBtn.textContent = sim.flagged.indexOf(q.id) !== -1 ? '⚑ Ragu-ragu ✓' : '⚑ Tandai Ragu-ragu';
    var grid = $('#simGrid');
    grid.innerHTML = sim.qids.map(function (id, i) {
      var cls = '';
      if (sim.answers[id] !== undefined) cls += ' done';
      if (sim.flagged.indexOf(id) !== -1) cls += ' flagged';
      if (i === sim.idx) cls += ' current';
      return '<button data-i="' + i + '" class="' + cls + '">' + (i + 1) + '</button>';
    }).join('');
    $$('#simGrid button').forEach(function (b) {
      b.addEventListener('click', function () { sim.idx = +b.getAttribute('data-i'); saveStore(); renderSim(); });
    });
    var box = $('#simSoal');
    var html = qHeader(q) + '<div class="qstem">' + esc(q.stem) + '</div>';
    var ans = sim.answers[q.id];
    if (q.bentuk === 'PG' || q.bentuk === 'BS' || q.bentuk === 'TF') {
      html += '<div class="opts">' + q.options.map(function (o, i) {
        return '<button class="opt' + (ans === i ? ' sel' : '') + '" data-i="' + i + '"><span class="key">' + LETTERS[i] + '</span><span>' + esc(o.text) + '</span></button>';
      }).join('') + '</div>';
      box.innerHTML = html;
      $$('#simSoal .opt').forEach(function (b) {
        b.addEventListener('click', function () {
          sim.answers[q.id] = +b.getAttribute('data-i');
          saveStore(); renderSim();
        });
      });
    } else if (q.bentuk === 'PGK') {
      var selSet = new Set(ans || []);
      html += '<p class="small muted">Pilih <b>semua</b> pernyataan yang tepat.</p><div class="opts">' +
        q.options.map(function (o, i) {
          return '<button class="opt' + (selSet.has(i) ? ' sel' : '') + '" data-i="' + i + '"><span class="key">' + LETTERS[i] + '</span><span>' + esc(o.text) + '</span></button>';
        }).join('') + '</div>';
      box.innerHTML = html;
      $$('#simSoal .opt').forEach(function (b) {
        b.addEventListener('click', function () {
          var i = +b.getAttribute('data-i');
          if (selSet.has(i)) selSet.delete(i); else selSet.add(i);
          sim.answers[q.id] = Array.from(selSet);
          saveStore(); renderSim();
        });
      });
    } else if (q.bentuk === 'MATCH') {
      var pairs = q.pairs || [];
      var rights = shuffle(pairs.map(function (p) { return p[1]; }));
      var cur = ans || {};
      html += '<p class="small muted">Pilih pasangan yang tepat untuk setiap item.</p>' +
        pairs.map(function (p, i) {
          return '<div class="matchrow"><div class="left">' + esc(p[0]) + '</div>' +
            '<select data-i="' + i + '">' +
            '<option value="">— pilih pasangan —</option>' +
            rights.map(function (r) { return '<option' + (cur[i] === r ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') +
            '</select></div>';
        }).join('');
      box.innerHTML = html;
      $$('#simSoal select').forEach(function (s) {
        s.addEventListener('change', function () {
          var cur2 = sim.answers[q.id] || {};
          cur2[+s.getAttribute('data-i')] = s.value;
          sim.answers[q.id] = cur2;
          saveStore(); renderSim();
        });
      });
    } else if (q.bentuk === 'Isian') {
      html += '<input class="f" id="simIsian" type="text" placeholder="Tulis jawaban singkat…" value="' + esc(ans || '') + '" autocomplete="off">';
      box.innerHTML = html;
      $('#simIsian').addEventListener('input', function () {
        sim.answers[q.id] = this.value;
        saveStore();
      });
    }
  }
  $('#simFlag').addEventListener('click', function () {
    if (!sim) return;
    var q = simQ(sim.idx);
    var i = sim.flagged.indexOf(q.id);
    if (i === -1) sim.flagged.push(q.id); else sim.flagged.splice(i, 1);
    saveStore(); renderSim();
  });
  $('#btnSimPrev').addEventListener('click', function () {
    if (sim && sim.idx > 0) { sim.idx--; saveStore(); renderSim(); }
  });
  $('#btnSimNext').addEventListener('click', function () {
    if (sim && sim.idx < sim.qids.length - 1) { sim.idx++; saveStore(); renderSim(); }
  });
  function gradeSimAnswer(q, a) {
    if (a === undefined || a === null || a === '') return false;
    if (q.bentuk === 'PG' || q.bentuk === 'BS' || q.bentuk === 'TF') return !!q.options[a] && !!q.options[a].correct;
    if (q.bentuk === 'PGK') {
      var ci = correctIndices(q);
      return Array.isArray(a) && a.length === ci.length && ci.every(function (i) { return a.indexOf(i) !== -1; });
    }
    if (q.bentuk === 'MATCH') {
      var pairs = q.pairs || [];
      return pairs.every(function (p, i) { return a[i] === p[1]; });
    }
    if (q.bentuk === 'Isian') return norm(a) === norm(q.answer);
    return false;
  }
  function userAnswerText(q, a) {
    if (a === undefined || a === null || a === '') return '<i>tidak dijawab</i>';
    if (q.bentuk === 'PG' || q.bentuk === 'BS' || q.bentuk === 'TF') return esc(LETTERS[a] + '. ' + (q.options[a] ? q.options[a].text : ''));
    if (q.bentuk === 'PGK') return esc(a.map(function (i) { return LETTERS[i]; }).join(', '));
    if (q.bentuk === 'MATCH') return esc((q.pairs || []).map(function (p, i) { return p[0] + ' → ' + (a[i] || '—'); }).join('; '));
    if (q.bentuk === 'Isian') return esc(String(a));
    return '—';
  }
  function correctAnswerText(q) {
    if (q.bentuk === 'PG' || q.bentuk === 'BS' || q.bentuk === 'TF') {
      var ci = correctIndices(q);
      return esc(ci.map(function (i) { return LETTERS[i] + '. ' + q.options[i].text; }).join('; '));
    }
    if (q.bentuk === 'PGK') return esc(correctIndices(q).map(function (i) { return LETTERS[i]; }).join(', '));
    if (q.bentuk === 'MATCH') return esc((q.pairs || []).map(function (p) { return p[0] + ' → ' + p[1]; }).join('; '));
    if (q.bentuk === 'Isian') return esc(q.answer);
    return '—';
  }
  $('#btnSimSubmit').addEventListener('click', function () { submitSim(false); });
  function submitSim(auto) {
    if (!sim) return;
    var unanswered = sim.qids.filter(function (id) { return sim.answers[id] === undefined || sim.answers[id] === '' || (Array.isArray(sim.answers[id]) && !sim.answers[id].length); }).length;
    if (!auto && unanswered > 0 && !confirm('Masih ada ' + unanswered + ' soal belum dijawab. Tetap selesai?')) return;
    clearInterval(simTimerH);
    var score = 0;
    var details = sim.qids.map(function (id) {
      var q = QUESTIONS.find(function (x) { return x.id === id; });
      var ok = gradeSimAnswer(q, sim.answers[id]);
      if (ok) score++;
      return { q: q, a: sim.answers[id], ok: ok };
    });
    var total = sim.qids.length;
    var pct = Math.round(score / total * 100);
    var usedMin = Math.max(1, Math.round((Date.now() - sim.startedAt) / 60000));
    store.simHistory.unshift({ date: new Date().toISOString(), score: score, total: total, pct: pct, minutes: usedMin });
    store.simHistory = store.simHistory.slice(0, 20);
    store.simActive = null; saveStore();
    window._lastSim = { score: score, total: total, pct: pct, minutes: usedMin, date: new Date() };
    $('#simBox').classList.add('hidden');
    $('#simHasil').classList.remove('hidden');
    $('#simSkor').innerHTML =
      '<div class="stat"><b>' + score + '/' + total + '</b><span>soal benar</span></div>' +
      '<div class="stat"><b>' + pct + '%</b><span>nilai</span></div>' +
      '<div class="stat"><b>' + usedMin + ' mnt</b><span>waktu dipakai</span></div>' +
      '<div class="stat"><b>' + (pct >= 80 ? 'Hebat! 🎉' : pct >= 60 ? 'Lumayan 👍' : 'Terus latihan 💪') + '</b><span>penilaian</span></div>';
    $('#simReview').innerHTML = details.map(function (d, i) {
      return '<div class="rev"><div class="qhead"><span class="pill ' + (d.ok ? 'ok' : 'bad') + '">' + (d.ok ? '✅ Benar' : '❌ Salah') + '</span>' +
        '<span class="pill">' + esc(d.q.id) + '</span><span class="pill">' + esc(d.q.topik) + '</span></div>' +
        '<div class="qstem" style="font-size:.95rem">' + (i + 1) + '. ' + esc(d.q.stem) + '</div>' +
        '<p class="small">Jawabanmu: ' + userAnswerText(d.q, d.a) + '<br>Kunci: ' + correctAnswerText(d.q) + '</p>' +
        (d.q.explanation ? '<p class="small muted">Pembahasan: ' + esc(d.q.explanation) + '</p>' : '') + '</div>';
    }).join('');
    $('#simHasil').scrollIntoView({ behavior: 'smooth' });
    renderHome();
    sim = null;
  }
  $('#btnSimUlang').addEventListener('click', function () {
    $('#simHasil').classList.add('hidden');
    $('#simSetup').classList.remove('hidden');
    renderSimSetup();
  });
  $('#btnBagikanSkor').addEventListener('click', function () {
    var s = window._lastSim; if (!s) return;
    shareText('📝 Rekap Simulasi ASAS — ' + CFG.title + '\n' +
      'Nilai: ' + s.score + '/' + s.total + ' (' + s.pct + '%)\n' +
      'Waktu: ' + s.minutes + ' menit\n' +
      'Tanggal: ' + s.date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }));
  });

  /* ---------- materi ---------- */
  function mdInline(s) {
    var e = esc(s);
    e = e.replace(/`([^`]+)`/g, '<code>$1</code>');
    e = e.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return e;
  }
  function renderMateri(filter) {
    var list = $('#materiList');
    var f = (filter || '').toLowerCase();
    var shown = 0;
    var html = '';
    (MATERI.sections || []).forEach(function (sec) {
      var pts = sec.points.filter(function (p) { return !f || p.toLowerCase().indexOf(f) !== -1 || sec.title.toLowerCase().indexOf(f) !== -1; });
      if (!pts.length) return;
      shown++;
      html += '<details class="materi"' + (f ? ' open' : '') + '><summary>' + esc(sec.title) + '</summary><ul>' +
        pts.map(function (p) {
          var t = mdInline(p);
          if (f) {
            var re = new RegExp('(' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
            t = t.replace(re, '<mark>$1</mark>');
          }
          return '<li>' + t + '</li>';
        }).join('') + '</ul></details>';
    });
    list.innerHTML = html || '<p class="muted">Tidak ada materi yang cocok.</p>';
    $('#materiCount').textContent = shown + ' bagian materi' + (f ? ' cocok dengan pencarian.' : '.');
    if (CONTOH.length) {
      $('#contohCard').classList.remove('hidden');
      $('#contohList').innerHTML = CONTOH.map(function (c) {
        return '<details class="materi"><summary>' + esc(c.title) + ' <span class="muted small">(' + esc(c.filename) + ')</span></summary>' +
          '<pre><code>' + esc(c.code) + '</code></pre></details>';
      }).join('');
    }
  }
  $('#materiSearch').addEventListener('input', function () { renderMateri(this.value); });

  /* ---------- statistik ---------- */
  function renderStatistik() {
    var ans = store.answered;
    var ids = Object.keys(ans);
    var benar = ids.filter(function (k) { return ans[k].correct; }).length;
    var acc = ids.length ? Math.round(benar / ids.length * 100) : 0;
    var best = store.simHistory.length ? Math.max.apply(null, store.simHistory.map(function (h) { return h.pct; })) : 0;
    $('#statGrid').innerHTML =
      '<div class="stat"><b>' + ids.length + '</b><span>soal dijawab</span></div>' +
      '<div class="stat"><b>' + acc + '%</b><span>akurasi latihan</span></div>' +
      '<div class="stat"><b>' + store.bookmarks.length + '</b><span>soal ditandai ⭐</span></div>' +
      '<div class="stat"><b>' + store.simHistory.length + '</b><span>simulasi dilakukan</span></div>' +
      '<div class="stat"><b>' + (best ? best + '%' : '—') + '</b><span>skor simulasi terbaik</span></div>' +
      '<div class="stat"><b>' + QUESTIONS.length + '</b><span>total soal tersedia</span></div>';
    var byTopik = {};
    QUESTIONS.forEach(function (q) {
      if (!byTopik[q.topik]) byTopik[q.topik] = { total: 0, benar: 0 };
      if (ans[q.id]) { byTopik[q.topik].total++; if (ans[q.id].correct) byTopik[q.topik].benar++; }
    });
    var rows = Object.keys(byTopik).map(function (t) {
      var b = byTopik[t];
      return { topik: t, total: b.total, benar: b.benar, pct: b.total ? Math.round(b.benar / b.total * 100) : null };
    }).sort(function (a, b) { return (a.pct === null ? 999 : a.pct) - (b.pct === null ? 999 : b.pct); });
    $('#statTopik').innerHTML = rows.map(function (r) {
      return '<div class="topicrow"><span>' + esc(r.topik) + '</span><span>' + (r.pct === null ? 'belum dijawab' : r.benar + '/' + r.total + ' • ' + r.pct + '%') + '</span></div>' +
        (r.pct === null ? '' : '<div class="bar"><i style="width:' + r.pct + '%"></i></div>');
    }).join('');
    var lemah = rows.filter(function (r) { return r.total >= 3; }).slice(0, 3);
    $('#statLemah').textContent = lemah.length
      ? lemah.map(function (r) { return r.topik + ' (' + r.pct + '%)'; }).join(', ') + ' — ulangi latihan pada topik ini.'
      : 'Jawab minimal 3 soal per topik untuk melihat topik terlemah.';
    var bm = store.bookmarks.map(function (id) { return QUESTIONS.find(function (q) { return q.id === id; }); }).filter(Boolean);
    $('#statBookmark').innerHTML = bm.length ? bm.map(function (q) {
      return '<div class="rev"><span class="pill">' + esc(q.id) + '</span> <span class="pill">' + esc(q.topik) + '</span>' +
        '<div class="small" style="margin-top:4px">' + esc(q.stem.length > 120 ? q.stem.slice(0, 120) + '…' : q.stem) + '</div>' +
        '<button class="btn ghost small" data-bm="' + esc(q.id) + '" style="margin-top:6px">Latih soal ini</button></div>';
    }).join('') : '<p class="muted">Belum ada soal yang ditandai. Ketuk ☆ saat berlatih untuk menandai soal sulit.</p>';
    $$('#statBookmark [data-bm]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-bm');
        var q = QUESTIONS.find(function (x) { return x.id === id; });
        latihan.list = [q]; latihan.idx = 0;
        $('#latihanBox').classList.remove('hidden');
        showTab('latihan');
        renderLatihan();
      });
    });
    $('#statSim').innerHTML = store.simHistory.length ? store.simHistory.map(function (h) {
      var d = new Date(h.date);
      return '<div class="rev"><b>' + h.pct + '%</b> (' + h.score + '/' + h.total + ') • ' + h.minutes + ' menit • ' +
        d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' +
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + '</div>';
    }).join('') : '<p class="muted">Belum ada simulasi yang diselesaikan.</p>';
  }
  $('#btnBagikanRekap').addEventListener('click', function () {
    var ans = store.answered;
    var ids = Object.keys(ans);
    var benar = ids.filter(function (k) { return ans[k].correct; }).length;
    var acc = ids.length ? Math.round(benar / ids.length * 100) : 0;
    var best = store.simHistory.length ? Math.max.apply(null, store.simHistory.map(function (h) { return h.pct; })) : 0;
    shareText('📝 Rekap Belajar — ' + CFG.title + '\n' +
      'Soal dijawab: ' + ids.length + ' (benar ' + benar + ', akurasi ' + acc + '%)\n' +
      'Soal ditandai: ' + store.bookmarks.length + '\n' +
      'Simulasi: ' + store.simHistory.length + 'x, skor terbaik ' + (best ? best + '%' : '—') + '\n' +
      'ASAS: ' + CFG.examLabel);
  });
  $('#btnReset').addEventListener('click', function () {
    if (!confirm('Hapus semua progres (jawaban, tanda, riwayat simulasi) di HP ini?')) return;
    store = { answered: {}, bookmarks: [], simHistory: [], lastLatihan: null, simActive: null };
    saveStore();
    renderHome(); renderStatistik(); renderSimSetup();
    toast('Progres dihapus.');
  });

  /* ---------- bagikan ---------- */
  function shareText(text) {
    if (navigator.share) {
      navigator.share({ text: text }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Rekap disalin — tempel di WA/grup kelas.'); }, function () { toast('Gagal menyalin.'); });
    } else {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Rekap disalin.'); } catch (e) { toast('Gagal menyalin.'); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- PWA ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function (e) {
        console.warn('Service worker tidak terdaftar (perlu HTTPS):', e);
      });
    });
  }

  /* ---------- init ---------- */
  applySettings();
  tickCountdown();
  var loads = [fetchJSON('./questions.json'), fetchJSON('./materi.json')];
  if (CFG.hasContoh) loads.push(fetchJSON('./contoh_program.json'));
  Promise.all(loads).then(function (res) {
    QUESTIONS = res[0];
    MATERI = res[1];
    if (CFG.hasContoh) CONTOH = res[2] || [];
    populateFilters();
    renderHome();
    renderMateri('');
    renderSimSetup();
  }).catch(function (e) {
    console.error(e);
    document.body.innerHTML = '<div class="wrap"><div class="card"><h2>Gagal memuat data soal</h2>' +
      '<p>Periksa koneksi, lalu muat ulang halaman. (' + esc(e.message) + ')</p></div></div>';
  });
})();
