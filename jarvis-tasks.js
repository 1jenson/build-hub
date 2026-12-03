/* JARVIS Mac tasks: ask JARVIS to do something and the Mac does it.
   A task is a row in the signed-in user's private hub_docs (col "jobs"). The jarvis-worker scheduled task on
   the Mac picks it up every 15 minutes, does the work and writes the result back. Anything outward-facing
   (sending, posting, paying, deleting, going live) comes back as "Needs your OK" and only happens after Yes.
   Nothing personal is in this file (the repo is public). JARVIS asks before acting by voice. */
(function () {
  'use strict';
  var subs = [], H = null, tick = null;
  var T = function () { return window.JRT && JRT.tasks; };
  var clip = function (s, n) { return String(s == null ? '' : s).trim().slice(0, n); };
  var bare = function (s) { return String(s || '').replace(/[.!?\s]+$/, ''); };
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  var LBL = { queued: 'In line', working: 'Working', needs_ok: 'Needs your OK', approved: 'Approved', done: 'Done', failed: 'Failed' };
  function ping() { subs.slice().forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  var off = null;
  function hook() { if (!off && T()) off = T().on(ping); if (!tick) tick = setInterval(ping, 60e3); }
  function ok() { return !!(window.JRT && JRT.signedIn && JRT.signedIn() && T()); }
  function list() { return T() ? T().list() : []; }
  function ago(iso) {
    var t = new Date(iso).getTime(); if (!t) return '';
    var m = Math.round((Date.now() - t) / 60e3);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
  }
  /* Worker heartbeat: settings/worker {lastRun} */
  function seen() {
    var w = T() && T().worker(), at = w && w.lastRun, ms = at ? Date.now() - new Date(at).getTime() : Infinity;
    if (!at || !isFinite(ms)) return { t: 'Mac not seen yet', stale: true, tip: 'The Mac worker has not run yet. It runs while the Mac is awake and the Claude app is open.' };
    var stale = ms > 40 * 60e3;
    return { t: (stale ? 'Mac last seen ' : 'Mac seen ') + ago(at), stale: stale, tip: stale ? 'The Mac may be asleep or the Claude app closed. Tasks wait until it is back.' : 'The Mac checks for tasks every 15 minutes.' };
  }
  function undoable(label, fn) { var J = window.JV; if (J) J.A.set({ undo: { label: label, fn: fn } }); }
  function say(t) { var J = window.JV; if (J && J.reply) J.reply(t); else if (window.JRT) JRT.toast(t); }
  function fail(e) { say((e && e.message) || 'That did not save. Check you are signed in.'); }

  /* ---------- actions ---------- */
  function add(text, project) {
    text = clip(text, 500); if (!text) return Promise.resolve(null);
    if (!ok()) { fail(new Error('Sign in to send tasks to the Mac.')); return Promise.resolve(null); }
    return T().add(text, project).then(function (id) {
      undoable('Removed the Mac task.', function () { T().del(id).catch(fail); });
      return id;
    }, function (e) { fail(e); return null; });
  }
  function approve(j) {
    return T().approve(j.id).then(function () { undoable('Took back the OK.', function () { T().restore(j.id, 'needs_ok', j.result).catch(fail); }); }, fail);
  }
  function decline(j) {
    return T().decline(j.id).then(function () { undoable('Put it back to Needs your OK.', function () { T().restore(j.id, 'needs_ok', j.result).catch(fail); }); }, fail);
  }
  function remove(j) {
    var keep = { text: j.text, project: j.project };
    return T().del(j.id).then(function () { undoable('Put the task back.', function () { T().add(keep.text, keep.project).catch(fail); }); }, fail);
  }
  function status() {
    var L = list(), s = seen();
    var n = function (st) { return L.filter(function (j) { return j.status === st; }).length; };
    var need = L.filter(function (j) { return j.status === 'needs_ok'; })[0];
    var bits = [];
    if (n('working')) bits.push(n('working') + ' working');
    if (n('queued') + n('approved')) bits.push((n('queued') + n('approved')) + ' in line');
    if (n('needs_ok')) bits.push(n('needs_ok') + ' waiting for your OK');
    var out = (bits.length ? cap(bits.join(', ')) + '. ' : 'Nothing in line for the Mac. ') + s.t + '.';
    if (need) out += ' It wants to: ' + bare(clip(need.proposal || need.text, 160)) + '. Say “approve the Mac” or “decline the Mac”.';
    return out;
  }

  /* ---------- voice (called by JARVIS's own parser; asks before every change) ---------- */
  function ask(q, fn) { window.JV.A.set({ pending: { kind: 'local', q: q, fn: fn } }); return q; }
  var orig = '';
  function keep(s) { var i = s ? orig.toLowerCase().indexOf(s) : -1; return i < 0 ? s : orig.substr(i, s.length); }
  function handOver(text) {
    var t = cap(clip(keep(text), 300));
    return ask('Hand “' + t + '” to the Mac? Anything that sends, posts, pays or goes live comes back to you first.', function () {
      add(t).then(function (id) { if (id) say('Sent to the Mac. ' + (seen().stale ? 'It will start when the Mac is awake.' : 'It checks every 15 minutes.')); });
      return 'Sending it to the Mac.';
    });
  }
  function local(l, t0) {
    var m;
    if (!window.JV || !T()) return null;
    orig = String(t0 || '').replace(/^(hey |ok |okay )?(jarvis|travis)[, ]+/i, '').replace(/^(please|can you|could you|would you) /i, '').replace(/[.!?]+$/, '').trim();
    if (/^(?:what(?:'|’)?s|what is) (?:the|my) mac (?:doing|up to)$|^mac (?:tasks|status)$|^(?:how(?:'|’)?s|how is) (?:the|my) mac(?: doing| getting on)?$/.test(l)) return ok() ? status() : 'Sign in to see the Mac tasks.';
    if (/^(?:approve|ok|okay|yes to|say yes to) (?:the |my )?mac(?: task)?$/.test(l)) {
      var a = list().filter(function (j) { return j.status === 'needs_ok'; }).pop();
      if (!a) return 'Nothing is waiting for your OK.';
      return ask('Let the Mac do this: ' + bare(clip(a.proposal || a.text, 200)) + '?', function () { approve(a); return 'Approved. The Mac does it on its next run.'; });
    }
    if (/^(?:decline|refuse|reject|no to|say no to) (?:the |my )?mac(?: task)?$/.test(l)) {
      var d = list().filter(function (j) { return j.status === 'needs_ok'; }).pop();
      if (!d) return 'Nothing is waiting for your OK.';
      return ask('Decline “' + clip(d.text, 120) + '”? The Mac will not do it.', function () { decline(d); return 'Declined.'; });
    }
    if ((m = l.match(/^(?:have|get|ask|tell) (?:the mac|my mac|the worker|the computer|jarvis|claude) (?:to )?(.+)$/)) ||
        (m = l.match(/^(?:mac|worker)[:,] ?(.+)$/)) || (m = l.match(/^(?:on (?:the|my) mac|use (?:the|my) mac to)[:,]? (.+)$/))) {
      if (!ok()) return 'Sign in first, then I can hand that to the Mac.';
      return handOver(m[1]);
    }
    return null;
  }
  /* Anything JARVIS cannot do itself: offer it to the Mac */
  function offer(text, lead) {
    orig = String(text || ''); var t = cap(clip(text, 300));
    window.JV.A.set({ pending: { kind: 'local', q: 'Hand “' + t + '” to the Mac?', fn: function () { add(t).then(function (id) { if (id) say('Sent to the Mac.'); }); return 'Sending it to the Mac.'; } } });
    window.JV.reply((lead ? lead + ' ' : '') + 'Shall I hand that to the Mac to do?');
  }

  /* ---------- view ---------- */
  function css() {
    if (document.getElementById('jtk-css')) return;
    var st = document.createElement('style'); st.id = 'jtk-css';
    st.textContent =
      '.jtk .fm{display:flex;gap:8px;min-width:0}.jtk .fm input{flex:1;min-width:0;font-size:16px;min-height:42px}.jtk .fm select{max-width:38%;min-width:0;min-height:42px}' +
      '.jtk .seen{font-size:13px;padding:3px 10px;border-radius:8px;background:rgba(255,255,255,.08);white-space:nowrap}.jtk .seen.stale{background:#5a4a1a}' +
      '.tag.needs_ok{background:#b8860b;color:#111}.tag.failed{background:#6b2424;color:#fff}.tag.approved{background:#2c5a3a;color:#fff}' +
      '.jtk .res{white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;margin:0}.jtk .prop{white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;margin:0;padding:8px 10px;border-radius:10px;background:rgba(184,134,11,.18)}' +
      '.jtk .lk{display:flex;flex-wrap:wrap;gap:6px}.jtk .lk a{font-size:14px;overflow-wrap:anywhere}.jtk .when{font-size:13px;opacity:.7}' +
      '.jtk .sm{min-height:40px}.ckp .jtk .fm input,.ckp .jtk .fm select{min-height:36px;font-size:15px}.ckp .jtk .sm{min-height:32px}' +
      '@media (max-width:560px){.jtk .fm{flex-wrap:wrap}.jtk .fm input{flex:1 1 100%}.jtk .fm select{flex:1 1 0;max-width:none}}';
    document.head.appendChild(st);
  }
  function safeLink(x) {
    var u = typeof x === 'string' ? x : x && (x.u || x.url), t = typeof x === 'string' ? x : x && (x.t || x.label || x.u || x.url);
    u = String(u || ''); if (!/^(https?:\/\/|\.\.?\/)/.test(u)) return null;
    return { u: u, t: clip(t, 80) };
  }
  function setup() {
    if (H || !window.htmPreact) return !!H;
    css();
    var html = htmPreact.html, C = htmPreact.Component;
    var Sub = function () { C.call(this); }; Sub.prototype = Object.create(C.prototype); Sub.prototype.constructor = Sub;
    Sub.prototype.componentDidMount = function () { var me = this; this.f = function () { me.forceUpdate(); }; subs.push(this.f); hook(); };
    Sub.prototype.componentWillUnmount = function () { var f = this.f; subs = subs.filter(function (x) { return x !== f; }); };
    var mk = function (render) { var K = function (p) { Sub.call(this, p); this.state = {}; }; K.prototype = Object.create(Sub.prototype); K.prototype.constructor = K; K.prototype.render = render; return K; };

    function Row(j) {
      var links = (j.links || []).map(safeLink).filter(Boolean);
      var mine = j.status === 'needs_ok';
      return html`<div class="job" key=${j.id}>
        <div class="row sb" style="align-items:flex-start;gap:8px"><span class="gr" style="min-width:0;overflow-wrap:anywhere">${j.text}</span><span class=${'tag ' + j.status}>${LBL[j.status] || j.status}</span></div>
        ${mine && j.proposal ? html`<p class="prop"><b>It wants to:</b> ${j.proposal}</p>` : null}
        ${j.result && !(j.status === 'failed' && j.result === 'declined') ? html`<p class="res">${j.result}</p>` : null}
        ${links.length ? html`<div class="lk">${links.map(function (k) { return html`<a href=${k.u} target="_blank" rel="noopener noreferrer">${k.t}</a>`; })}</div>` : null}
        <div class="row sb wp" style="gap:8px;align-items:center"><span class="when">${j.status === 'failed' && j.result === 'declined' ? 'Declined · ' : ''}${ago(j.updated || j.created)}</span>
          <div class="row wp" style="gap:8px">
            ${mine ? html`<button class="b sm bw" onClick=${function () { approve(j); }}>Yes, do it</button><button class="b sm" onClick=${function () { decline(j); }}>No</button>` : null}
            ${j.status !== 'working' && !mine ? html`<button class="b sm" onClick=${function () { remove(j); }}>Remove</button>` : null}
          </div></div>
      </div>`;
    }
    function Old() {
      var J = window.JV, old = J && J.A && Array.isArray(J.A.jobs) ? J.A.jobs.filter(function (x) { return x && x.t && x.st !== 'working'; }) : [];
      if (!old.length) return null;
      return html`<p class="s">${old.length} older in-page job${old.length === 1 ? '' : 's'}. <button class="b sm" onClick=${function () {
        var keepIt = old.slice(); keepIt.forEach(function (x) { T().add(clip(x.t, 500)).catch(fail); });
        J.A.set({ jobs: J.A.jobs.filter(function (x) { return keepIt.indexOf(x) < 0; }) }); say('Moved ' + keepIt.length + ' to the Mac.');
      }}>Move to the Mac</button></p>`;
    }
    var Panel = mk(function () {
      var me = this, L = list(), s = seen(), P = window.JRT && JRT.hub && JRT.hub.projects ? JRT.hub.projects() : [];
      var head = html`<div class="row sb" style="gap:8px"><h2 class="t">Mac tasks</h2>${ok() ? html`<span class=${'seen' + (s.stale ? ' stale' : '')} title=${s.tip}>${s.t}</span>` : null}</div>`;
      if (!ok()) return html`<section class="p c4 p4 jobs jtk" id="jtk">${head}<p class="m">Sign in with your Command Centre login to send tasks to the Mac.</p></section>`;
      return html`<section class="p c4 p4 jobs jtk" id="jtk">${head}
        <form class="fm" onSubmit=${function (e) { e.preventDefault(); var i = e.target.elements.t, p = e.target.elements.p; var v = i.value.trim(); if (!v) return; add(v, p && p.value).then(function (id) { if (id) { i.value = ''; say('Sent to the Mac.'); } }); }}>
          <input name="t" placeholder="Ask JARVIS to do…" aria-label="Ask JARVIS to do something" maxlength="500" autocomplete="off"/>
          ${P.length ? html`<select name="p" aria-label="Project"><option value="">Any project</option>${P.map(function (x) { return html`<option value=${x.id}>${x.n}</option>`; })}</select>` : null}
          <button class="b bw sm">Send</button></form>
        ${s.stale ? html`<p class="s">${s.tip}</p>` : null}
        <${Old}/>
        <div class="col jl">${L.map(Row)}${L.length ? null : html`<p class="m">Type a task, or say “Mac, tidy the supplier list”. Anything that sends, posts, pays or goes live comes back here for your OK.</p>`}</div>
      </section>`;
    });
    var Chip = mk(function () {
      var L = list(), s = seen(), n = function (st) { return L.filter(function (j) { return j.status === st; }).length; };
      var need = n('needs_ok'), w = n('working') + n('queued') + n('approved');
      return html`<div class="rd ar a4" style="cursor:pointer" onClick=${function () { var e = document.getElementById('jtk'); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}><span class="s">Mac</span><b class="rt">${!ok() ? 'Signed out' : need ? need + ' need your OK' : w ? w + ' in hand' : 'All clear'}</b><span class="m">${ok() ? s.t : ''}</span></div>`;
    });
    H = { html: html, Panel: Panel, Chip: Chip };
    return true;
  }

  window.JTASK = {
    panel: function () { return setup() ? H.html`<${H.Panel}/>` : null; },
    chip: function () { return setup() ? H.html`<${H.Chip}/>` : null; },
    local: local, offer: offer, ok: ok, status: status, add: add,
    /* tasks waiting for the owner's OK, for the home page's "Waiting on you" card */
    waiting: function () { return ok() ? list().filter(function (j) { return j.status === 'needs_ok'; }).map(function (j) { return { t: j.proposal || j.text, y: function () { approve(j); }, x: function () { decline(j); } }; }) : []; },
    watch: function (f) { subs.push(f); hook(); return function () { subs = subs.filter(function (x) { return x !== f; }); }; }
  };
})();
