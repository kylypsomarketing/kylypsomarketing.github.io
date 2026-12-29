/* Kylypso app shell — iisang code para sa public website (/) at sa Staff app (/staff/). */
  /* ⬇️ PALITAN ITO ng /exec link ng Apps Script web app mo */
  var APP_URL = 'https://script.google.com/macros/s/AKfycbzZxRFKd7UZJlJh4vtJ5UlaRxBKVRDkss9xOgeYnDSAQkT2vSyNPu2VppmzD6FmpS8b/exec';

  /* PINTO: '' = public website (customer) · 'staff' = Staff app (kylypsomarketing.github.io/staff/). Itinatakda ng page bago i-load ang file na ito. */
  var CFG = window.CPS_SHELL || {};
  var DOOR = CFG.door === 'staff' ? 'staff' : '';
  var BASE = DOOR === 'staff' ? '../' : './';
  /* Magkahiwalay ang login ng dalawang pinto sa iisang phone (hal. naka-login ang empleyado sa Staff app, customer sa website) */
  var TOKEN_KEY = DOOR === 'staff' ? 'cps_staff_token' : 'cps_shell_token', VIEW_KEY = DOOR === 'staff' ? 'cps_staff_view' : 'cps_shell_view';
  var TOKEN_RE = /^[a-f0-9]{32,80}$/;
  var frame = document.getElementById('app');

  function storeGet() { try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function storeClear() { try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  /* Ang login token ay itinatabi dito sa shell para hindi mawala ang "Stay logged in" sa phone */
  window.addEventListener('message', function (e) {
    var fromGoogle = /^https:\/\/([a-z0-9-]+\.)*googleusercontent\.com$/.test(e.origin) || e.origin === 'https://script.google.com';
    if (!fromGoogle || !e.data || typeof e.data !== 'object') return;
    if (e.data.cps === 'token' && TOKEN_RE.test(String(e.data.token))) {
      storeClear();
      try { (e.data.remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, e.data.token); } catch (x) {}
    } else if (e.data.cps === 'logout') {
      storeClear();
    } else if (e.data.cps === 'view' && /^[A-Za-z0-9]{1,30}$/.test(String(e.data.v || ''))) {
      /* huling screen (login / home / page) → pagbukas ulit ng app, doon din */
      try { localStorage.setItem(VIEW_KEY, String(e.data.v)); } catch (x) {}
    } else if (e.data.cps === 'enablePush') {
      pushStart(true);
    } else if (e.data.cps === 'recStart') {
      recStart(e);
    } else if (e.data.cps === 'recStop') {
      recStop(!!e.data.send);
    } else if (e.data.cps === 'geoStart') {
      geoStart(e);
    } else if (e.data.cps === 'geoStop') {
      geoStop();
    } else if (e.data.cps === 'camOpen') {
      camOpen(e);
    } else if (e.data.cps === 'camClose') {
      camClose(!!e.data.off);
    } else if (e.data.cps === 'waCreate' || e.data.cps === 'waGet') {
      waRun(e);
    } else if (e.data.cps === 'saveImage') {
      saveImage(e.data);
    } else if (e.data.cps === 'openUrl') {
      openUrl(e);
    } else if (e.data.cps === 'appReady') {
      hideSplash();
    }
  });
  function reply(src, origin, msg) { try { src.postMessage(msg, origin); } catch (x) {} }
  function hideSplash() { frame.classList.add('ready'); var sp = document.getElementById('splash'); if (sp) sp.style.display = 'none'; }

  /* ── GPS: dito kinukuha (labas ng Google iframe), dahil hinaharang ng Google ang location sa loob ng Apps Script ── */
  var geo = { id: null, src: null, origin: '' };
  function geoStart(e) {
    geo.src = e.source; geo.origin = e.origin;
    reply(geo.src, geo.origin, { cps: 'geoAck' });
    if (!navigator.geolocation) { reply(geo.src, geo.origin, { cps: 'geoErr', code: 0 }); return; }
    if (geo.id != null) return;   /* tumatakbo na: ang bagong source na lang ang padadalhan */
    geo.id = navigator.geolocation.watchPosition(function (p) {
      var c = p.coords;
      reply(geo.src, geo.origin, { cps: 'geo', lat: c.latitude, lng: c.longitude, acc: c.accuracy, hd: c.heading, sp: c.speed });
    }, function (err) {
      reply(geo.src, geo.origin, { cps: 'geoErr', code: err && err.code != null ? err.code : 2 });
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
  function geoStop() { if (geo.id != null && navigator.geolocation) navigator.geolocation.clearWatch(geo.id); geo.id = null; }

  /* ── CAMERA: live camera (face attendance, kiosk, litrato ng delivery sa laptop) ── */
  var cam = { stream: null, src: null, origin: '', keep: false, facing: '', max: 1280, timer: null, busy: false };
  function camEl() {
    var box = document.getElementById('camBox');
    if (box) return box;
    box = document.createElement('div'); box.id = 'camBox';
    box.innerHTML = '<div id="camTitle"></div><video id="camVid" autoplay playsinline muted></video><div id="camCount"></div>' +
      '<div id="camBar"><button type="button" id="camCancel">Cancel</button><button type="button" id="camShot" aria-label="Take photo"></button><span style="width:84px"></span></div>';
    document.body.appendChild(box);
    document.getElementById('camCancel').onclick = function () { camStopTimer(); camHide(); if (!cam.keep) camStop(); reply(cam.src, cam.origin, { cps: 'camCancel' }); };
    document.getElementById('camShot').onclick = camSnap;
    return box;
  }
  function camStopTimer() { clearInterval(cam.timer); cam.timer = null; var c = document.getElementById('camCount'); if (c) c.textContent = ''; }
  function camHide() { var b = document.getElementById('camBox'); if (b) b.style.display = 'none'; }
  function camStop() { camStopTimer(); if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam.stream = null; cam.facing = ''; var v = document.getElementById('camVid'); if (v) v.srcObject = null; }
  function camOpen(e) {
    var d = e.data;
    cam.src = e.source; cam.origin = e.origin;
    reply(cam.src, cam.origin, { cps: 'camAck' });   /* agad: para hindi lumipat sa file picker habang hinihintay ang "Allow" */
    cam.keep = !!d.keep; cam.max = Math.max(320, Math.min(2560, Number(d.max) || 1280)); cam.busy = false;
    var facing = d.facing === 'user' ? 'user' : 'environment';
    var box = camEl();
    document.getElementById('camTitle').textContent = String(d.title || '📸 Camera').slice(0, 80);
    document.getElementById('camVid').style.transform = facing === 'user' ? 'scaleX(-1)' : '';
    box.style.display = 'flex';
    var countdown = Math.max(0, Math.min(10, Math.round(Number(d.countdown) || 0)));
    var ready = function () {
      if (!countdown) return;
      var n = countdown, c = document.getElementById('camCount');
      camStopTimer(); c.textContent = n;
      cam.timer = setInterval(function () { n--; if (n <= 0) { camStopTimer(); camSnap(); } else c.textContent = n; }, 1000);
    };
    if (cam.stream && cam.facing === facing && cam.stream.getVideoTracks().some(function (t) { return t.readyState === 'live'; })) { ready(); return; }
    camStop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camHide(); reply(cam.src, cam.origin, { cps: 'camErr', name: 'nosupport' }); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false }).then(function (st) {
      cam.stream = st; cam.facing = facing;
      var v = document.getElementById('camVid'); v.srcObject = st;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      if (v.readyState >= 2) ready(); else v.onloadeddata = function () { v.onloadeddata = null; ready(); };
    }).catch(function (err) {
      camHide(); camStop();
      reply(cam.src, cam.origin, { cps: 'camErr', name: (err && err.name) || 'error' });
    });
  }
  function camSnap() {
    var v = document.getElementById('camVid');
    if (cam.busy || !v || !v.videoWidth) return;
    cam.busy = true; camStopTimer();
    var sc = Math.min(1, cam.max / Math.max(v.videoWidth, v.videoHeight));
    var c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    var url = c.toDataURL('image/jpeg', 0.85);
    camHide(); if (!cam.keep) camStop();
    reply(cam.src, cam.origin, { cps: 'camPhoto', dataUrl: url });
  }
  function camClose(off) { camStopTimer(); camHide(); if (off || !cam.keep) camStop(); }

  /* ── FINGERPRINT / FACE UNLOCK ng phone (WebAuthn: gumagana lang sa sariling website, hindi sa loob ng Google) ── */
  function b64uEnc(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function b64uDec(str) { str = String(str || '').replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; var s = atob(str), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
  function waRun(e) {
    var d = e.data, src = e.source, origin = e.origin;
    var err = function (x) { reply(src, origin, { cps: 'waErr', name: (x && x.name) || String(x || 'error') }); };
    if (!window.PublicKeyCredential || !navigator.credentials) return err('nosupport');
    try {
      if (d.cps === 'waCreate') {
        var uid = String(d.user || 'user').slice(0, 60), nm = String(d.name || uid).slice(0, 60);
        navigator.credentials.create({ publicKey: {
          challenge: rnd(32), rp: { name: 'Kylypso Marketing' },
          user: { id: new TextEncoder().encode(uid), name: nm, displayName: nm },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
          timeout: 60000, attestation: 'none'
        } }).then(function (c) { reply(src, origin, { cps: 'waCreated', id: c.id || b64uEnc(c.rawId) }); }, err);
      } else {
        var ids = (Array.isArray(d.ids) ? d.ids : []).slice(0, 20).map(function (k) { return { type: 'public-key', id: b64uDec(k) }; });
        navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: ids, userVerification: 'required', timeout: 60000 } })
          .then(function (c) { reply(src, origin, { cps: 'waOk', id: c.id || b64uEnc(c.rawId) }); }, err);
      }
    } catch (x) { err(x); }
  }

  /* ── SAVE IMAGE (schedule, costing, price monitoring): bawal mag-download sa loob ng Google iframe, kaya dito ── */
  function saveImage(d) {
    var url = String(d.dataUrl || ''), name = String(d.name || 'image.png').replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'image.png';
    var m = /^data:(image\/(png|jpeg));base64,/.exec(url); if (!m) return;
    if (!/\.(png|jpe?g)$/i.test(name)) name += m[2] === 'png' ? '.png' : '.jpg';
    var dl = function () { var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 1000); };
    if (isIOS() && navigator.canShare) {   /* iPhone: share sheet → "Save Image" (napupunta sa Photos) */
      fetch(url).then(function (r) { return r.blob(); }).then(function (b) {
        var f = new File([b], name, { type: m[1] });
        if (navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});
        dl();
      }).catch(dl);
    } else dl();
  }

  /* ── mailto: / tel: / sms: links galing sa system ── */
  function openUrl(e) {
    var u = String(e.data.url || '');
    if (!/^(mailto|tel|sms):[^\s<>"]{1,500}$/i.test(u)) return;
    reply(e.source, e.origin, { cps: 'openUrlOk' });
    location.href = u;
  }

  /* ── VOICE RECORD: dito ginagawa (labas ng Google iframe) dahil hinaharang ng Google ang mikropono sa loob ng Apps Script ── */
  var rec = null;
  function recReply(r, msg) { try { r.src.postMessage(msg, r.origin); } catch (x) {} }
  function recStart(e) {
    if (rec) return;
    var r = { src: e.source, origin: e.origin, chunks: [], t0: 0, send: false, mime: '', stream: null, mr: null, guard: null };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      recReply(r, { cps: 'recState', state: 'error', msg: 'Hindi suportado ng device na ito ang voice record.' }); return;
    }
    rec = r;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (rec !== r) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'], mt = '';
      for (var i = 0; i < types.length; i++) { if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) { mt = types[i]; break; } }
      var mr = mt ? new MediaRecorder(stream, { mimeType: mt }) : new MediaRecorder(stream);
      r.stream = stream; r.mr = mr; r.mime = (mr.mimeType || mt || 'audio/mp4'); r.t0 = Date.now();
      mr.ondataavailable = function (ev) { if (ev.data && ev.data.size) r.chunks.push(ev.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        clearTimeout(r.guard);
        if (rec === r) rec = null;
        if (!r.send) return;
        var base = r.mime.split(';')[0], dur = Math.round((Date.now() - r.t0) / 1000);
        var blob = new Blob(r.chunks, { type: base });
        if (dur < 1 || blob.size < 500) return;
        var fr = new FileReader();
        fr.onload = function () { recReply(r, { cps: 'recDone', dataUrl: String(fr.result), mime: base, dur: dur }); };
        fr.readAsDataURL(blob);
      };
      mr.start();
      r.guard = setTimeout(function () { recStop(true); }, 125000);   /* pangkaligtasan: hindi lalampas ng 2 minuto */
      recReply(r, { cps: 'recState', state: 'started' });
    }).catch(function (err) {
      if (rec === r) rec = null;
      recReply(r, { cps: 'recState', state: 'error', msg: (err && err.name) ? '(' + err.name + ')' : '' });
    });
  }
  function recStop(send) {
    var r = rec; if (!r || !r.mr) { if (r && !send) rec = null; return; }
    r.send = !!send;
    try { r.mr.stop(); } catch (x) { try { r.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (y) {} rec = null; }
  }

  var FCM_KEY = 'cps_fcm', FCM_RE = /^[A-Za-z0-9_\-:.]{20,500}$/, ROOM_RE = /^[\w:.|@\-]{1,80}$/;
  var pendingRoom = '';
  try { var _q = new URLSearchParams(location.search).get('room') || ''; if (ROOM_RE.test(_q)) pendingRoom = _q; } catch (e) {}
  function fcmGet() { try { return localStorage.getItem(FCM_KEY) || ''; } catch (e) { return ''; } }

  function buildUrl() {
    var p = [], t = storeGet(), f = fcmGet();
    if (TOKEN_RE.test(t)) p.push('t=' + t);
    var v = ''; try { v = localStorage.getItem(VIEW_KEY) || ''; } catch (x) {}
    if (/^[A-Za-z0-9]{1,30}$/.test(v)) p.push('v=' + v);
    if (DOOR === 'staff') p.push('d=staff');
    if (FCM_RE.test(f)) p.push('f=' + encodeURIComponent(f));
    if (pendingRoom) p.push('r=' + encodeURIComponent(pendingRoom));
    return p.length ? APP_URL + (APP_URL.indexOf('?') > -1 ? '&' : '?') + p.join('&') : APP_URL;
  }

  function showMsg(html) {
    var box = document.getElementById('offline');
    box.querySelector('div').innerHTML = html;
    box.querySelector('button').style.display = 'none';
    box.style.display = 'flex';
  }

  function load() {
    if (APP_URL.indexOf('PASTE_') === 0) { showMsg('<b>Kulang pa ang setup.</b><br>Ilagay ang /exec link ng Apps Script sa <code>APP_URL</code> sa index.html.'); return; }
    if (!navigator.onLine) {
      var box = document.getElementById('offline');
      box.querySelector('div').innerHTML = '<b>Walang internet.</b><br>Kailangan ng connection para magamit ang system.';
      box.querySelector('button').style.display = '';
      box.style.display = 'flex';
      return;
    }
    document.getElementById('offline').style.display = 'none';
    frame.onload = function () { hideSplash(); frameLoaded = true; setTimeout(function () { pushStart(false); }, 1500); };
    frame.src = buildUrl();
    pendingRoom = '';
  }
  window.addEventListener('online', load);

  /* ── PUSH NOTIFICATIONS (Firebase Cloud Messaging) ── */
  var frameLoaded = false, messaging = null, fbReady = null, pushReloads = 0;
  var FB_VER = '10.12.2';
  function pushConfigured() {
    var c = self.FIREBASE_CONFIG, k = self.FIREBASE_VAPID_KEY;
    return !!(c && c.apiKey && String(c.apiKey).indexOf('PASTE_') !== 0 && k && String(k).indexOf('PASTE_') !== 0);
  }
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function isStandalone() { return navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches); }
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }

  function pushBar(msg, showGo) {
    var bar = document.getElementById('pushBar');
    if (!msg) { bar.style.display = 'none'; return; }
    document.getElementById('pushMsg').innerHTML = msg;
    document.getElementById('pushGo').style.display = showGo ? '' : 'none';
    bar.style.display = 'flex';
  }
  document.getElementById('pushX').onclick = function () { try { localStorage.setItem('cps_push_dismiss', String(Date.now())); } catch (e) {} pushBar(''); };
  document.getElementById('pushGo').onclick = function () { pushAsk(); };
  function dismissedRecently() { try { return Date.now() - Number(localStorage.getItem('cps_push_dismiss') || 0) < 3 * 86400000; } catch (e) { return false; } }

  function ensureFirebase() {
    if (fbReady) return fbReady;
    fbReady = loadScript('https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-app-compat.js')
      .then(function () { return loadScript('https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-messaging-compat.js'); })
      .then(function () {
        if (!firebase.apps.length) firebase.initializeApp(self.FIREBASE_CONFIG);
        return Promise.resolve(firebase.messaging.isSupported()).then(function (ok) {
          if (!ok) throw new Error('unsupported');
          messaging = firebase.messaging();
        });
      });
    return fbReady;
  }

  function pushToken() {
    return ensureFirebase()
      .then(function () { return navigator.serviceWorker.ready; })
      .then(function (reg) { return messaging.getToken({ vapidKey: self.FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg }); })
      .then(function (tok) {
        if (tok && FCM_RE.test(tok) && tok !== fcmGet()) {
          try { localStorage.setItem(FCM_KEY, tok); } catch (e) {}
          if (frameLoaded && pushReloads < 2) { pushReloads++; load(); }   /* i-reload nang isang beses para maipasa ang token sa system */
        }
      }).catch(function () {});
  }

  function pushAsk() {
    pushBar('');
    Notification.requestPermission().then(function (p) { if (p === 'granted') pushToken(); }).catch(function () {});
  }

  function pushStart(userInitiated) {
    if (!pushConfigured() || !('Notification' in window) || !('serviceWorker' in navigator)) return;
    if (isIOS() && !isStandalone()) {
      if (userInitiated || !dismissedRecently()) pushBar('Para sa notifications sa iPhone: pindutin ang <b>Share</b> → <b>Add to Home Screen</b>, tapos buksan ang app mula sa Home Screen.', false);
      return;
    }
    var perm = Notification.permission;
    if (perm === 'granted') { pushToken(); return; }
    if (perm === 'denied') { if (userInitiated) pushBar('Naka-block ang notifications. I-allow sa Settings ng phone para sa app na ito.', false); return; }
    if (userInitiated || !dismissedRecently()) pushBar('🔔 I-on ang notifications para may pop-up ang mga bagong mensahe at order.', true);
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE }).catch(function () {});
    /* para sa notification: kapag sarado ang app, bubuksan ang tamang pinto (website o Staff app) */
    try { if (window.caches) caches.open('cps-door').then(function (c) { return c.put(BASE + '__door', new Response(DOOR || 'public')); }).catch(function () {}); } catch (e) {}
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data && ev.data.cps === 'openRoom' && ROOM_RE.test(String(ev.data.room || ''))) { pendingRoom = ev.data.room; load(); }
    });
  }
  load();
