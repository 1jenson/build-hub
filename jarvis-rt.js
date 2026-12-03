/* JARVIS on the Command Centre: the web runtime for jarvis.html.
   It stands in for the claude.ai artifact runtime: sign-in and storage are Supabase (table hub_docs, row-level security),
   businesses are read live from the hub's own projects, items, budgets and nights, voice is the browser's own.
   No personal data lives in this file: labels and business groups come from the signed-in user's private rows. */
(function () {
  var CFG = window.BH_CFG || {};
  /* WHOOP sends the browser back as #whoop-connected or #whoop-error: note it, then open the Body page */
  var whoopBack = (/^#whoop-(connected|error)$/.exec(location.hash) || [])[1] || '';
  if (whoopBack) try { history.replaceState(null, '', location.pathname + location.search + '#body'); } catch (e) { }
  var ready = !!(CFG.url && CFG.key && window.supabase);
  var sb = ready ? window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'bh.auth', detectSessionInUrl: true } }) : null;
  var T = 'hub_docs', uid = null, t0 = Date.now();
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function plain(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  /* ---------- labels: generic here, the real words come from the private jarvis/profile row ---------- */
  var JL0 = { work: 'Work', gym: 'the gym', gymn: 'Gym', q: 'Slip', qd: 'had a slip today', q0: 'Clean day', ql: 'slips', qno: '\\b(clean day|no slips?)\\b', qyes: '\\b(slipped|had a slip)\\b', about: 'runs several small businesses in the evenings' };
  var JL = window.JL = Object.assign({}, JL0, lsGet('jt.labels') || {});
  JL.re = function (k) { try { return new RegExp(JL[k]); } catch (e) { return new RegExp(JL0[k]); } };
  function takeProfile(p) {
    if (!plain(p)) return;
    var n = {}; Object.keys(JL0).forEach(function (k) { if (typeof p[k] === 'string' && p[k].length < 300) n[k] = p[k]; });
    var was = JSON.stringify(lsGet('jt.labels') || {}), now = JSON.stringify(n);
    if (was === now) return;
    lsSet('jt.labels', n);
    /* labels are read when the page starts: reload once, early, so the right words show */
    if (Date.now() - t0 < 9000) location.reload();
  }

  /* ---------- storage: one row per JARVIS record, under hub_docs col 'jarvis' ---------- */
  var rows = {}, watch = {}, chan = null, bizW = [], bizT = null;
  function snap(id, fromCache) { var d = rows[id]; return { exists: d !== undefined, data: function () { return clone(d); }, metadata: { fromCache: !!fromCache, hasPendingWrites: false } }; }
  function emit(id) { (watch[id] || []).forEach(function (w) { try { w.cb(snap(id)); } catch (e) { console.error(e); } }); }
  function fetchRow(id) {
    return sb.from(T).select('data').eq('col', 'jarvis').eq('id', id).maybeSingle().then(function (r) {
      if (r.error) throw { code: 'unavailable', message: r.error.message };
      if (r.data) rows[id] = r.data.data; else delete rows[id];
      return snap(id);
    });
  }
  function put(id, data) {
    return sb.from(T).upsert({ owner: uid, col: 'jarvis', id: id, data: data, updated_at: new Date().toISOString() }, { onConflict: 'owner,col,id' })
      .then(function (r) { if (r.error) throw { code: 'unavailable', message: r.error.message }; });
  }
  function jdoc(id) {
    return {
      onSnapshot: function (cb, err) {
        var w = { cb: cb, err: err }; (watch[id] = watch[id] || []).push(w);
        fetchRow(id).then(function (s) { cb(s); }, function (e) { if (err) err(e); });
        return function () { watch[id] = (watch[id] || []).filter(function (x) { return x !== w; }); };
      },
      get: function () { return fetchRow(id); },
      set: function (d) { d = clone(d); rows[id] = d; return put(id, d); },
      /* only the changed keys travel, and the server merges them into data.k so two devices never wipe each other */
      update: function (d) {
        d = clone(d) || {};
        if (plain(d.k) && Object.keys(d).every(function (k) { return k === 'k' || k === 'v'; })) {
          return sb.rpc('jarvis_merge_k', { p_id: id, p_k: d.k }).then(function (r) { if (r.error) throw { code: 'unavailable', message: r.error.message }; rows[id] = r.data; });
        }
        return fetchRow(id).then(function () { var m = Object.assign({}, rows[id] || {}, d); rows[id] = m; return put(id, m); });
      }
    };
  }

  /* ---------- businesses: built live from the hub ---------- */
  var hub = { projects: {}, items: {}, budgets: {}, nights: {} };
  function cap1(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function buildBiz() {
    var P = hub.projects, G = rows.groups && Array.isArray(rows.groups.groups) ? rows.groups.groups : null, used = {};
    var pids = Object.keys(P).sort(function (a, b) { return (P[a].order || 0) - (P[b].order || 0); });
    if (!G) G = pids.map(function (id) { return { id: id, n: P[id].name || id, projects: [id] }; });
    var groups = G.filter(plain).map(function (g) {
      var ps = (Array.isArray(g.projects) ? g.projects : []).filter(function (id) { return P[id]; });
      ps.forEach(function (id) { used[id] = 1; });
      return { g: g, ps: ps };
    });
    var rest = pids.filter(function (id) { return !used[id]; });
    if (rest.length) groups.push({ g: { id: 'other', n: 'Other projects', pri: 2 }, ps: rest });
    var out = groups.map(function (x) {
      var g = x.g, inG = {}; x.ps.forEach(function (id) { inG[id] = 1; });
      var its = Object.keys(hub.items).map(function (k) { return Object.assign({ _id: k }, hub.items[k]); }).filter(function (i) {
        return inG[i.project] && i.kind === 'todo' && !i.done && typeof i.text === 'string' && i.text.trim();
      }).sort(function (a, b) {
        return (b.waiting ? 1 : 0) - (a.waiting ? 1 : 0) || String(a.due || '9999').localeCompare(String(b.due || '9999')) || (a.order || 0) - (b.order || 0);
      });
      var first = true;
      return {
        id: String(g.id || x.ps[0] || 'g').slice(0, 24), n: g.n || (P[x.ps[0]] || {}).name || 'Business', al: Array.isArray(g.al) ? g.al : [],
        st: g.st || '', s: g.s || '', pri: typeof g.pri === 'number' ? g.pri : 3, why: g.why || '', money: g.money || '', leads: g.leads || '',
        pr: x.ps.map(function (id) { return { n: P[id].name || id, st: cap1(P[id].status), s: P[id].summary || '' }; }),
        it: its.slice(0, 60).map(function (i) {
          var k = i.waiting ? (first ? 'next' : 'wait') : 'claude'; if (i.waiting) first = false;
          return { i: String(i._id).replace(/[^\w-]/g, '').slice(-16), t: i.text.trim(), p: (P[i.project] || {}).name || '', k: k, due: typeof i.due === 'string' ? i.due.slice(0, 10) : '', cost: false };
        })
      };
    });
    var bud = Object.keys(hub.budgets).map(function (k) { return hub.budgets[k]; }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).map(function (b) {
      var pre = b.pre || '', suf = b.suf || '', u = +b.used || 0, t = +b.total || 0;
      return { n: b.label || 'Budget', t: pre + u + ' of ' + pre + t + suf, p: t ? Math.max(0, Math.min(100, Math.round(u / t * 100))) : 0 };
    });
    var nk = Object.keys(hub.nights).sort(function (a, b) { return String(hub.nights[b].date || b).localeCompare(String(hub.nights[a].date || a)); })[0], nt = nk ? hub.nights[nk] : null;
    var night = nt ? { s: String(nt.summary || nt.status || ''), it: (Array.isArray(nt.needs) ? nt.needs : nt.needs ? [nt.needs] : []).map(function (y) { return typeof y === 'string' ? y : (y && (y.text || y.t)) || ''; }) } : null;
    return { groups: out, at: new Date().toISOString(), bud: bud, night: night };
  }
  function pushBiz() { clearTimeout(bizT); bizT = setTimeout(function () { var d = buildBiz(), s = { exists: true, data: function () { return clone(d); }, metadata: { fromCache: false } }; bizW.forEach(function (cb) { try { cb(s); } catch (e) { console.error(e); } }); }, 250); }
  function loadHub() {
    return Promise.all([
      sb.from(T).select('col,id,data').in('col', ['projects', 'budgets', 'nights']),
      sb.from(T).select('col,id,data').eq('col', 'items').not('data->>done', 'eq', 'true')
    ]).then(function (rs) {
      if (rs[0].error || rs[1].error) throw rs[0].error || rs[1].error;
      hub = { projects: {}, items: {}, budgets: {}, nights: {} };
      rs[0].data.concat(rs[1].data).forEach(function (r) { hub[r.col][r.id] = r.data; });
      pushBiz();
    });
  }
  var bizDoc = { onSnapshot: function (cb, err) { bizW.push(cb); loadHub().catch(function (e) { if (err) err({ code: 'unavailable', message: e && e.message }); }); return function () { bizW = bizW.filter(function (x) { return x !== cb; }); }; } };

  /* ---------- Mac tasks: rows in col "jobs", done by the jarvis-worker scheduled task on the Mac ---------- */
  var jobs = {}, worker = null, jobW = [];
  function jobPing() { jobW.forEach(function (cb) { try { cb(); } catch (e) { console.error(e); } }); }
  function loadJobs() {
    if (!uid) return Promise.resolve();
    return Promise.all([
      sb.from(T).select('id,data').eq('col', 'jobs').order('updated_at', { ascending: false }).limit(30),
      sb.from(T).select('data').eq('col', 'settings').eq('id', 'worker').maybeSingle()
    ]).then(function (rs) {
      if (rs[0].error) throw rs[0].error;
      jobs = {}; (rs[0].data || []).forEach(function (r) { if (plain(r.data)) jobs[r.id] = r.data; });
      worker = rs[1] && rs[1].data && plain(rs[1].data.data) ? rs[1].data.data : null;
      jobPing();
    });
  }
  function jobList() {
    return Object.keys(jobs).map(function (k) { var j = jobs[k]; return { id: k, text: String(j.text || ''), status: String(j.status || 'queued'), created: j.created || '', updated: j.updated || j.created || '', result: String(j.result || ''), proposal: String(j.proposal || ''), links: Array.isArray(j.links) ? j.links.slice(0, 8) : [], project: j.project || '' }; })
      .sort(function (a, b) { return String(b.created).localeCompare(String(a.created)); });
  }
  function jobSet(id, patch) {
    var j = jobs[id]; if (!j) return Promise.reject(new Error('That task is gone.'));
    var d = {}; Object.keys(j).forEach(function (k) { d[k] = j[k]; }); Object.keys(patch).forEach(function (k) { d[k] = patch[k]; });
    d.updated = new Date().toISOString();
    return sb.from(T).update({ data: d, updated_at: d.updated }).eq('col', 'jobs').eq('id', id).then(function (r) { if (r.error) throw r.error; jobs[id] = d; jobPing(); });
  }
  var tasks = {
    list: jobList,
    worker: function () { return worker; },
    on: function (cb) { jobW.push(cb); if (uid) loadJobs().catch(function () { }); return function () { jobW = jobW.filter(function (x) { return x !== cb; }); }; },
    add: function (text, project) {
      if (!uid) return Promise.reject(new Error('Sign in first.'));
      var id = 'jb-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), now = new Date().toISOString();
      var d = { text: String(text).trim().slice(0, 500), status: 'queued', created: now, updated: now, result: '', links: [], src: 'jarvis' };
      if (project) d.project = String(project).slice(0, 40);
      return sb.from(T).insert({ owner: uid, col: 'jobs', id: id, data: d, updated_at: now }).then(function (r) { if (r.error) throw r.error; jobs[id] = d; jobPing(); return id; });
    },
    approve: function (id) { return jobSet(id, { status: 'approved', approvedAt: new Date().toISOString() }); },
    decline: function (id) { return jobSet(id, { status: 'failed', result: 'declined' }); },
    restore: function (id, status, result) { return jobSet(id, { status: status, result: result || '' }); },
    del: function (id) { return sb.from(T).delete().eq('col', 'jobs').eq('id', id).then(function (r) { if (r.error) throw r.error; delete jobs[id]; jobPing(); }); }
  };

  /* ---------- WHOOP: rows in col "whoop" ("latest" and "day-YYYY-MM-DD"), written only by the whoop edge function ---------- */
  var whoop = {}, whoopW = [];
  function whoopPing() { whoopW.forEach(function (cb) { try { cb(); } catch (e) { console.error(e); } }); }
  function loadWhoop() {
    if (!uid) return Promise.resolve();
    return sb.from(T).select('id,data').eq('col', 'whoop').order('id', { ascending: false }).limit(40).then(function (r) {
      if (r.error) throw r.error;
      whoop = {}; (r.data || []).forEach(function (x) { if (plain(x.data)) whoop[x.id] = x.data; });
      whoopPing();
    });
  }
  function whoopCall(route) {
    var no = { ok: false, status: 'signed_out', message: 'Sign in first.' };
    if (!sb || !uid) return Promise.resolve(no);
    return sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session; if (!s) return no;
      return fetch(CFG.url + '/functions/v1/whoop/' + route, { method: 'POST', headers: { Authorization: 'Bearer ' + s.access_token, apikey: CFG.key, 'Content-Type': 'application/json' }, body: '{}' })
        .then(function (res) { return res.json().catch(function () { return { ok: false, status: 'error' }; }); });
    }).catch(function () { return { ok: false, status: 'offline', message: 'Could not reach the server. Check the connection.' }; });
  }
  var whoopApi = {
    latest: function () { return whoop.latest || null; },
    days: function (n) { return Object.keys(whoop).filter(function (k) { return k.indexOf('day-') === 0; }).sort().slice(-(n || 14)).map(function (k) { return whoop[k]; }); },
    on: function (cb) { whoopW.push(cb); return function () { whoopW = whoopW.filter(function (x) { return x !== cb; }); }; },
    start: function () {
      return whoopCall('start').then(function (d) {
        if (d && d.ok && /^https:\/\/api\.prod\.whoop\.com\//.test(d.url || '')) { location.assign(d.url); return d; }
        toast((d && d.message) || 'WHOOP could not start. Try again in a minute.'); return d || {};
      });
    },
    sync: function () { return whoopCall('sync').then(function (d) { return loadWhoop().catch(function () { }).then(function () { return d; }); }); },
    disconnect: function () { return whoopCall('disconnect').then(function (d) { if (d && d.ok) { whoop = {}; whoopPing(); } return d || {}; }); }
  };

  function live() {
    if (chan) sb.removeChannel(chan);
    chan = sb.channel('jarvis-' + uid).on('postgres_changes', { event: '*', schema: 'public', table: T, filter: 'owner=eq.' + uid }, function (p) {
      var row = p.eventType === 'DELETE' ? p.old : p.new; if (!row || !row.col) return;
      if (row.col === 'jarvis') {
        if (p.eventType === 'DELETE') delete rows[row.id]; else rows[row.id] = row.data;
        if (row.id === 'groups') pushBiz(); if (row.id === 'profile') takeProfile(row.data);
        emit(row.id); return;
      }
      if (row.col === 'whoop') { if (p.eventType === 'DELETE') delete whoop[row.id]; else if (plain(row.data)) whoop[row.id] = row.data; whoopPing(); return; }
      if (row.col === 'jobs') { if (p.eventType === 'DELETE') delete jobs[row.id]; else if (plain(row.data)) jobs[row.id] = row.data; jobPing(); return; }
      if (row.col === 'settings' && row.id === 'worker') { worker = p.eventType === 'DELETE' ? null : row.data; jobPing(); return; }
      if (hub[row.col]) {
        if (p.eventType === 'DELETE' || (row.col === 'items' && row.data && row.data.done)) delete hub[row.col][row.id]; else hub[row.col][row.id] = row.data;
        pushBiz();
      }
    }).subscribe();
  }
  document.addEventListener('visibilitychange', function () { if (uid && document.visibilityState === 'visible') { loadHub().catch(function () { }); loadJobs().catch(function () { }); loadWhoop().catch(function () { }); if (chan && chan.state !== 'joined') live(); } });

  var db = {
    doc: function (path) {
      var p = String(path).split('/'), id = p[p.length - 1];
      if (id === 'biz') return bizDoc;
      return jdoc(id.replace(/[^\w-]/g, '').slice(0, 40) || 'misc');
    }
  };
  var resolveDb, dbP = new Promise(function (r) { resolveDb = r; });
  var user = { id: function () { return Promise.resolve(uid); }, can: function () { return true; } };
  window.claude = { use: function (n) { return n === 'db' ? dbP : n === 'user' ? dbP.then(function () { return user; }) : Promise.resolve(null); } };

  /* ---------- sign-in (same login as the Command Centre) ---------- */
  var gate, mode = 'in';
  function $g(s) { return gate.querySelector(s); }
  function msg(t, ok) { var m = $g('#bg-msg'); m.textContent = t || ''; m.className = 'bg-msg' + (ok ? ' ok' : ''); }
  function setMode(m) {
    mode = m;
    $g('#bg-h').textContent = m === 'reset' ? 'Reset password' : m === 'new' ? 'Choose a new password' : 'Sign in';
    $g('#bg-email').parentNode.hidden = m === 'new'; $g('#bg-pass').parentNode.hidden = m === 'reset';
    $g('#bg-go').textContent = m === 'reset' ? 'Send reset link' : m === 'new' ? 'Save password' : 'Sign in';
    $g('#bg-alt').innerHTML = m === 'in' ? '<button type="button" data-m="reset">Forgot password</button><a href="./">Back to the hub</a>' : m === 'new' ? '' : '<button type="button" data-m="in">Back to sign in</button>';
    msg('');
  }
  function showGate(m) {
    if (!gate) {
      gate = document.createElement('div'); gate.id = 'bh-gate';
      gate.innerHTML = '<form id="bg-f" autocomplete="on" novalidate><img src="icon-192.png" alt="" width="84" height="84"><div class="bg-tag">Command Centre</div><h1>JARVIS</h1><h2 id="bg-h">Sign in</h2>' +
        '<label>Email<input id="bg-email" type="email" inputmode="email" autocomplete="username" required></label>' +
        '<label>Password<input id="bg-pass" type="password" minlength="8" autocomplete="current-password" required></label>' +
        '<button id="bg-go" type="submit">Sign in</button><p id="bg-msg" class="bg-msg" role="status"></p><div id="bg-alt" class="bg-alt"></div>' +
        '<p class="bg-msg ok">Or carry on without signing in: JARVIS keeps everything on this device.</p><button type="button" class="bh-out" id="bg-skip" style="align-self:center">Use on this device only</button></form>';
      document.body.appendChild(gate);
      $g('#bg-alt').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
      $g('#bg-skip').addEventListener('click', function () { gate.hidden = true; lsSet('jt.local', 1); resolveDb(null); });
      $g('#bg-f').addEventListener('submit', submit);
    }
    setMode(m || 'in'); gate.hidden = false;
    if (!ready) { msg('Not connected to the database.'); $g('#bg-go').disabled = true; }
  }
  function submit(e) {
    e.preventDefault();
    var em = $g('#bg-email').value.trim(), pw = $g('#bg-pass').value, go = $g('#bg-go'), r, here = location.origin + location.pathname;
    if (mode !== 'new' && !/.+@.+\..+/.test(em)) return msg('Enter your email.');
    if (mode !== 'reset' && pw.length < 8) return msg('Password needs at least 8 characters.');
    go.disabled = true; msg('Working…', true);
    if (mode === 'in') r = sb.auth.signInWithPassword({ email: em, password: pw });
    else if (mode === 'reset') r = sb.auth.resetPasswordForEmail(em, { redirectTo: here });
    else r = sb.auth.updateUser({ password: pw });
    r.then(function (res) {
      go.disabled = false;
      if (res.error) return msg(res.error.message);
      if (mode === 'reset') return msg('Reset link sent. Check your email.', true);
      if (mode === 'new') gate.hidden = true;
    }, function (err) { go.disabled = false; msg((err && err.message) || 'Something went wrong.'); });
  }
  function signedIn(s) {
    if (!s || !s.user) return;
    var first = !uid; uid = s.user.id; try { localStorage.removeItem('jt.local'); } catch (e) { } if (gate && mode !== 'new') gate.hidden = true;
    if (!first) return;
    var open = function () {
      live(); loadJobs().catch(function () { }); loadWhoop().catch(function () { });
      sb.from(T).select('id,data').eq('col', 'jarvis').in('id', ['groups', 'profile', 'reminders']).then(function (r) {
        (r.data || []).forEach(function (x) { rows[x.id] = x.data; });
        if (rows.profile) takeProfile(rows.profile);
        resolveDb(db); writeReminders();
      }, function () { resolveDb(db); });
    };
    if (window.BH_lock) BH_lock.after(open); else open();
  }
  function start() {
    if (whoopBack) setTimeout(function () { toast(whoopBack === 'connected' ? 'WHOOP connected. Your numbers are on the Body page.' : 'WHOOP did not connect. Try Connect WHOOP again on the Body page.'); }, 600);
    if (!ready) return showGate();
    sb.auth.onAuthStateChange(function (ev, s) {
      if (ev === 'PASSWORD_RECOVERY') showGate('new');
      if (ev === 'SIGNED_OUT') { location.replace(location.pathname); return; }
      if (s) signedIn(s);
    });
    sb.auth.getSession().then(function (r) { var s = r.data && r.data.session; if (s) signedIn(s); else if (/type=recovery/.test(location.hash)) return; else if (lsGet('jt.local')) resolveDb(null); else showGate('in'); });
  }

  /* ---------- alerts: push through the hub's own hub-push function ---------- */
  function toast(t) { var e = document.getElementById('toast'); if (!e) return; e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; }, 4200); }
  var canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  function curSub() { return canPush ? navigator.serviceWorker.ready.then(function (r) { return r.pushManager.getSubscription(); }) : Promise.resolve(null); }
  function b64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function fn(body) { return sb.functions.invoke('hub-push', { body: body }).then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function pushOn() {
    if (!uid) return Promise.reject(new Error('Sign in first.'));
    if (!canPush) return Promise.reject(new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone, add the hub to your Home Screen first (Share, then Add to Home Screen) and open JARVIS from there.' : 'This browser cannot show alerts.'));
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Alerts were not allowed. You can allow them in your settings.');
      return fn({ action: 'key' });
    }).then(function (d) {
      return navigator.serviceWorker.ready.then(function (r) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(d.key) }); });
    }).then(function (sub) {
      return sb.from('hub_push_subs').upsert({ owner: uid, endpoint: sub.endpoint, sub: sub.toJSON(), ua: navigator.userAgent.slice(0, 200) }, { onConflict: 'owner,endpoint' })
        .then(function (r) { if (r.error) throw r.error; return fn({ action: 'test' }); });
    });
  }
  function pushOff() { return curSub().then(function (s) { if (!s) return; return s.unsubscribe().then(function () { return sb.from('hub_push_subs').delete().eq('endpoint', s.endpoint); }); }); }

  var KINDS = [['brief', 'Morning brief', 'When your day starts'], ['training', 'Training', '15 minutes before each session'], ['blocks', 'Every block', 'As each part of the day starts'], ['bedtime', 'Bedtime', 'Screens off, log the day'], ['biz', 'Business', 'Follow-ups, 30-day test nudges, Monday and Friday ship']];
  function prefs() { var r = rows.reminders && plain(rows.reminders.on) ? rows.reminders.on : null; return Object.assign({ brief: true, training: true, blocks: false, bedtime: true, biz: true }, lsGet('jt.alerts') || {}, r || {}); }
  function schedule(on) {
    var J = window.JV; if (!J) return [];
    var L = [], hm = J.hm, mins = function (h) { return Math.round(h * 60); };
    for (var wd = 0; wd < 7; wd++) {
      var B = J.dayb(wd); if (!B.length) continue;
      B.forEach(function (b, i) {
        var bed = /^Screens off/.test(b[2]), gym = b[7] === 'g';
        if (i === 0 && on.brief) L.push({ d: wd, m: mins(b[0]), title: 'Morning brief', body: J.sessTitle(wd) + '. Tap for your day.', url: './jarvis.html?jarvis=brief', tag: 'jv-brief' });
        if (gym && on.training) L.push({ d: wd, m: Math.max(0, mins(b[0]) - 15), title: 'Training at ' + hm(b[0]), body: b[2] + (b[5] ? '. ' + b[5] : ''), url: './jarvis.html?jarvis=next', tag: 'jv-train' });
        if (bed && on.bedtime) L.push({ d: wd, m: mins(b[0]), title: 'Screens off', body: b[5] || 'Log the day, then bed.', url: './jarvis.html?jarvis=night', tag: 'jv-bed' });
        if (on.blocks && i > 0 && !gym && !bed) L.push({ d: wd, m: mins(b[0]), title: 'Now: ' + b[2], body: b[5] || 'Until ' + hm(b[1]), url: './jarvis.html?jarvis=next', tag: 'jv-block' });
      });
    }
    if (window.JBIZ) try { L = L.concat(JBIZ.pushes(on)); } catch (e) { console.error(e); }
    return L;
  }
  function writeReminders() {
    if (!uid || !window.JV) return;
    var on = prefs(), d = { tz: 'Europe/London', on: on, list: schedule(on) };
    var old = rows.reminders ? JSON.stringify({ tz: rows.reminders.tz, on: rows.reminders.on, list: rows.reminders.list }) : '';
    if (old === JSON.stringify(d)) return;
    d.at = new Date().toISOString(); rows.reminders = d; put('reminders', d).catch(function () { });
  }

  var sheet = null;
  function alerts() {
    var root = document.querySelector('.root') || document.body;
    if (sheet) { sheet.remove(); sheet = null; return; }
    sheet = document.createElement('section'); sheet.className = 'p jv-al'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Alerts');
    var on = prefs();
    sheet.innerHTML = '<div class="row sb"><h2 class="t">Alerts</h2><button class="b sm" data-x>Close</button></div>' +
      '<p class="m">Push alerts from JARVIS on this device. They use the same switch as the hub’s morning alert.</p>' +
      '<div class="jv-alr"><span id="jv-st" class="m">Checking…</span><button class="b bw" id="jv-tg">Turn on</button><button class="b" id="jv-ts" hidden>Test</button></div>' +
      KINDS.map(function (k) { return '<label class="jv-alk"><input type="checkbox" data-k="' + k[0] + '"' + (on[k[0]] ? ' checked' : '') + '><span><b>' + k[1] + '</b><span class="s">' + k[2] + '</span></span></label>'; }).join('') +
      (uid ? '' : '<div class="jv-alr"><span class="m">Sign in to get alerts and your businesses.</span><button class="b bw" data-signin>Sign in</button></div>');
    root.appendChild(sheet);
    var st = sheet.querySelector('#jv-st'), tg = sheet.querySelector('#jv-tg'), ts = sheet.querySelector('#jv-ts');
    function label() { curSub().then(function (s) { st.textContent = s ? 'On for this device' : 'Off on this device'; tg.textContent = s ? 'Turn off' : 'Turn on'; ts.hidden = !s; }, function () { st.textContent = 'Not available here'; }); }
    label();
    sheet.addEventListener('click', function (e) {
      if (e.target.closest('[data-x]')) return alerts();
      if (e.target.closest('[data-signin]')) { try { localStorage.removeItem('jt.local'); } catch (er) { } return location.reload(); }
      if (e.target === tg) { tg.disabled = true; curSub().then(function (s) { return s ? pushOff().then(function () { toast('Alerts off on this device.'); }) : pushOn().then(function () { writeReminders(); toast('Alerts on. A test is on its way.'); }); }).catch(function (er) { toast((er && er.message) || 'Could not change alerts.'); }).then(function () { tg.disabled = false; label(); }); }
      if (e.target === ts) fn({ action: 'test' }).then(function (d) { toast(d && d.sent ? 'Test alert sent.' : 'No alert sent. Turn alerts off and on.'); }, function (er) { toast(er.message || 'Test failed.'); });
    });
    sheet.addEventListener('change', function (e) {
      var k = e.target.dataset.k; if (!k) return; var p = prefs(); p[k] = e.target.checked; lsSet('jt.alerts', p);
      if (rows.reminders) rows.reminders.on = p; writeReminders();
    });
  }
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet) alerts(); });

  /* ---------- Siri and widgets: URL actions, always through the ask-first flow ---------- */
  var q = new URLSearchParams(location.search), act = q.get('jarvis'), said = (q.get('say') || '').trim().slice(0, 300);
  function whenReady(f, n) { n = n || 0; var J = window.JV; if (J && J.CAP.ready) return f(J); if (n < 60) setTimeout(function () { whenReady(f, n + 1); }, 100); }
  function urlActions() {
    if (!act && !said) return;
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { }
    whenReady(function (J) {
      var A = J.A, ask = function (q2, text) { A.set({ heard: text, pending: { kind: 'local', q: q2, fn: function () { setTimeout(function () { J.say(text); }, 0); return 'On it.'; } } }); J.reply(q2); };
      if (said) return ask('From Siri: “' + said + '”. Shall I do that?', said);
      if (act === 'listen') return A.toggleTalk();
      if (act === 'brief') return J.say('Brief me');
      if (act === 'next') return J.say('What’s next?');
      if (act === 'night') return J.say('Night log');
      if (act === 'water') return ask('Log a glass of water?', 'Drank a glass of water');
      if (act === 'tasks') { var el = document.getElementById('jtk'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (act === 'biz') { if (location.hash !== '#ventures') location.hash = 'ventures'; if (window.JBIZ) JBIZ.open('clients'); }
    });
  }

  /* ---------- side-business tools (jarvis-biz.js): hub price list, Night Shift items and report ---------- */
  function prices() {
    var out = [], P = hub.projects;
    Object.keys(hub.items).forEach(function (k) {
      var i = hub.items[k]; if (!i || i.kind !== 'note' || !/pric|fee/i.test(String(i.text || '')) || typeof i.detail !== 'string') return;
      var from = (P[i.project] || {}).name || i.project || '';
      i.detail.split(/\.\s+/).forEach(function (seg) {
        var m = seg.match(/^\s*([^£]{0,60}?)\s*£\s?([\d,]+)(?:\s*(?:to|-|–)\s*£\s?([\d,]+))?\s*(once|one-off|\/mo|a month|per month)?/i);
        if (!m) return; var n = m[1].replace(/[:,]+$/, '').trim(), v = +m[2].replace(/,/g, '');
        if (!n || n.length < 2 || !v) return;
        out.push({ n: n.slice(0, 40), v: v, mo: /mo|month/i.test(m[4] || ''), from: String(from).slice(0, 40) });
      });
    });
    return out.slice(0, 40);
  }
  function night() {
    var ks = Object.keys(hub.nights).sort(); var n = ks.length ? hub.nights[ks[ks.length - 1]] : null; if (!plain(n)) return null;
    var t = function (y) { return typeof y === 'string' ? y : (y && (y.text || y.t)) || ''; };
    return { date: String(n.date || ks[ks.length - 1]).slice(0, 10), status: String(n.status || ''), summary: String(n.summary || ''), built: Array.isArray(n.built) ? n.built.length : 0, needs: (Array.isArray(n.needs) ? n.needs : []).map(t).filter(Boolean).slice(0, 8) };
  }
  function projOf(gid) {
    var G = rows.groups && Array.isArray(rows.groups.groups) ? rows.groups.groups : [];
    var g = G.filter(function (x) { return plain(x) && x.id === gid; })[0];
    if (g && Array.isArray(g.projects) && g.projects[0]) return g.projects[0];
    return hub.projects[gid] ? gid : 'command-centre';
  }
  function addItem(text, gid) {
    if (!uid) return Promise.reject(new Error('Sign in first.'));
    var id = 'jv-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var data = { kind: 'todo', text: String(text).slice(0, 200), detail: 'Added from JARVIS for Night Shift.', project: projOf(gid), waiting: false, done: false, src: 'jarvis', created: new Date().toISOString() };
    return sb.from(T).insert({ owner: uid, col: 'items', id: id, data: data, updated_at: data.created }).then(function (r) { if (r.error) throw r.error; hub.items[id] = data; pushBiz(); return id; });
  }
  function delItem(id) { return sb.from(T).delete().eq('col', 'items').eq('id', id).then(function (r) { if (r.error) throw r.error; delete hub.items[id]; pushBiz(); }); }
  function ours() { return Object.keys(hub.items).filter(function (k) { var i = hub.items[k]; return i && i.src === 'jarvis' && !i.done; }).map(function (k) { return { id: k, t: hub.items[k].text, at: hub.items[k].created }; }); }
  var rwT = null;
  function rewrite() { clearTimeout(rwT); rwT = setTimeout(writeReminders, 1500); }

  window.JRT = { schedule: schedule, alerts: alerts, toast: toast, rewrite: rewrite, signedIn: function () { return !!uid; },
    hub: { prices: prices, night: night, addItem: addItem, delItem: delItem, ours: ours, projects: function () { return Object.keys(hub.projects).map(function (k) { return { id: k, n: String((hub.projects[k] || {}).name || k).slice(0, 40) }; }).sort(function (a, b) { return a.n.localeCompare(b.n); }); } }, tasks: tasks, whoop: whoopApi,
    ready: function () { urlActions(); if (uid) writeReminders(); }, signOut: function () { if (sb) sb.auth.signOut(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
