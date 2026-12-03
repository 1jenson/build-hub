/* JARVIS side-business tools: idea vault, 30-day test, money board, client pipeline, weekly ship,
   content plan and the Night Shift link. Shown in the Business tab and as a small card on Core.
   Data: the signed-in user's private hub_docs row jarvis/biztools, with localStorage as the offline copy.
   Nothing personal is in this file (the repo is public). JARVIS asks before acting by voice, every change
   can be undone, and nothing here posts, sends or spends. */
(function () {
  'use strict';
  var KEY = 'jt.biztools';
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  var arr = function (x) { return Array.isArray(x) ? x : []; };
  var obj = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = function (d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
  var today = function () { return ymd(new Date()); };
  var parse = function (s) { var p = String(s || '').split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); };
  var addD = function (s, n) { var d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  var diffD = function (a, b) { return Math.round((parse(b) - parse(a)) / 864e5); };
  var monday = function (s) { var d = parse(s || today()); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return ymd(d); };
  var nice = function (s) { return s ? parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
  var gbp = function (n) { n = +n || 0; return (n < 0 ? '-£' : '£') + Math.abs(Math.round(n)).toLocaleString('en-GB'); };
  var newId = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var clip = function (s, n) { return String(s == null ? '' : s).trim().slice(0, n); };
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(/[£,\s]/g, '')); return isFinite(n) ? n : null; };
  var setNum = function (v) { var n = num(v); return n === null ? '' : n; };

  /* ---------- store ---------- */
  function norm(d) {
    d = obj(d); var m = obj(d.money);
    return {
      v: 1, at: typeof d.at === 'string' ? d.at : '',
      ideas: arr(d.ideas).filter(function (x) { return x && x.t; }).slice(0, 300),
      tests: arr(d.tests).filter(function (x) { return x && x.t; }).slice(0, 60),
      money: { goal: clip(m.goal, 200), hours: setNum(m.hours), target: setNum(m.target), entries: arr(m.entries).filter(function (x) { return x && x.a; }).slice(-2000) },
      leads: arr(d.leads).filter(function (x) { return x && x.n; }).slice(0, 500),
      ships: obj(d.ships), posts: arr(d.posts).filter(function (x) { return x && x.d; }).slice(-1500)
    };
  }
  var D = norm(lsGet(KEY)), ref = null, subs = [];
  function ping() { subs.slice().forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  function persist() { lsSet(KEY, D); if (ref) ref.set(D).catch(function () { }); ping(); if (window.JRT && JRT.rewrite) JRT.rewrite(); }
  function save(label, fn) {
    var snap = JSON.stringify(D); fn(D); D.at = new Date().toISOString(); persist();
    var J = window.JV;
    if (J && label) J.A.set({ undo: { label: label, fn: function () { D = norm(JSON.parse(snap)); D.at = new Date().toISOString(); persist(); } } });
    return label;
  }
  function connect() {
    if (!window.claude) return;
    window.claude.use('db').then(function (db) {
      if (!db) return;
      ref = db.doc('jarvis/biztools');
      ref.onSnapshot(function (s) {
        var r = s.exists ? norm(s.data()) : null;
        if (r && r.at > D.at) { D = r; lsSet(KEY, D); ping(); if (window.JRT && JRT.rewrite) JRT.rewrite(); }
        else if (D.at && (!r || D.at > r.at)) ref.set(D).catch(function () { });
      }, function () { });
    });
  }
  connect();

  /* ---------- businesses (from the hub; one plain slot when signed out) ---------- */
  function bizs() {
    var J = window.JV, G = J && J.BIZ && J.BIZ.g && J.BIZ.g.length ? J.BIZ.g : null;
    return G ? G.map(function (g, i) { return { id: g.id, n: g.n, i: i }; }) : [{ id: 'main', n: 'My business', i: -1 }];
  }
  function bizOf(id) { var L = bizs(); return L.filter(function (b) { return b.id === id; })[0] || null; }
  function bizName(id) { var b = bizOf(id); return b ? b.n : (id === 'main' ? 'My business' : 'Other'); }
  function curBiz() { var J = window.JV, L = bizs(); return (J && J.BIZ && L[J.BIZ.sel]) || L[0]; }
  function bizIn(s) { var J = window.JV; if (!s || !J || !J.bizFind || !J.BIZ.g.length) return null; var n = J.bizFind(String(s).toLowerCase()); return n >= 0 ? bizs()[n] : null; }
  /* JARVIS hours: evenings given to a business (the evening log) times that day's business block */
  function hoursMonth(b) {
    var J = window.JV; if (!J || !J.lgv || !J.dk || !b || b.i < 0) return 0;
    var now = new Date(), h = 0;
    for (var d = 1; d <= now.getDate(); d++) {
      var dt = new Date(now.getFullYear(), now.getMonth(), d, 12);
      if (J.lgv('b', J.dk(dt)) !== b.i + 1) continue;
      h += J.dayb((dt.getDay() + 6) % 7).filter(function (x) { return x[6] === 'biz'; }).reduce(function (a, x) { return a + (x[1] - x[0]); }, 0);
    }
    return Math.round(h * 10) / 10;
  }

  /* ---------- 1. ideas ---------- */
  var CRIT = [['c', 'Low start cost', 1], ['h', 'Few hours needed', 1], ['f', 'Fits my skills', 1.5], ['q', 'Fast first £', 1.5], ['z', 'Size of prize', 1]];
  function score(i) {
    var s = obj(i.s), t = 0, w = 0, n = 0;
    CRIT.forEach(function (c) { var v = +s[c[0]] || 0; if (v) { t += v * c[2]; n++; } w += 5 * c[2]; });
    return n ? Math.round(t / w * 100) : null;
  }
  var ranked = function (st) { return D.ideas.filter(function (i) { return (i.st || 'new') === st || (st === 'new' && i.st === 'promoted'); }).sort(function (a, b) { return (score(b) || -1) - (score(a) || -1); }); };
  var ideaById = function (id) { return D.ideas.filter(function (i) { return i.id === id; })[0]; };
  function addIdea(t) { t = cap(clip(t, 140)); if (!t) return 'I did not catch the idea.'; return save('Added “' + t + '” to the idea vault. Score it in Business.', function (d) { d.ideas.unshift({ id: newId(), t: t, s: {}, st: 'new', at: today() }); }); }
  function setIdea(id, st) {
    var i = ideaById(id); if (!i) return 'I could not find that idea.';
    if (st === 'promoted') {
      if (D.tests.some(function (x) { return x.id === id && !x.end; })) return '“' + i.t + '” is already on a 30-day test.';
      return save('Promoted “' + i.t + '”. Its 30-day test starts today.', function (d) {
        d.ideas.forEach(function (x) { if (x.id === id) x.st = 'promoted'; });
        d.tests.unshift({ id: id, t: i.t, start: today(), offer: '', talks: [], price: '', priceAt: '', sale: '', end: '' });
      });
    }
    return save((st === 'parked' ? 'Parked “' : st === 'killed' ? 'Killed “' : 'Brought back “') + i.t + '”.', function (d) { d.ideas.forEach(function (x) { if (x.id === id) x.st = st; }); });
  }

  /* ---------- 2. 30-day test ---------- */
  function lastStep(x) { var l = x.start; [x.offer, x.priceAt, x.sale].concat(arr(x.talks).map(function (y) { return y.d; })).forEach(function (d) { if (d && d > l) l = d; }); return l; }
  function nextStep(x) { return !x.offer ? 'write the one-page offer' : arr(x.talks).length < 10 ? 'log conversation ' + (arr(x.talks).length + 1) + ' of 10' : !x.price ? 'set the price' : 'make the first sale, or kill it'; }
  var testDay = function (x) { return Math.max(1, diffD(x.start, today()) + 1); };
  var activeTests = function () { return D.tests.filter(function (x) { return !x.end; }); };
  function editTest(id, label, fn) { return save(label, function (d) { d.tests.forEach(function (x) { if (x.id === id && !x.end) fn(x); }); }); }
  function endTest(id, how) {
    var x = D.tests.filter(function (y) { return y.id === id && !y.end; })[0]; if (!x) return '';
    return save(how === 'sold' ? 'First sale for “' + x.t + '”. Well done.' : 'Killed the test for “' + x.t + '”.', function (d) {
      d.tests.forEach(function (y) { if (y.id === id && !y.end) { y.end = how; if (how === 'sold') y.sale = today(); y.endAt = today(); } });
      d.ideas.forEach(function (i) { if (i.id === id) i.st = how === 'sold' ? 'promoted' : 'killed'; });
    });
  }

  /* ---------- 3. money ---------- */
  var thisMonth = function () { return today().slice(0, 7); };
  function monthBy(b) {
    var m = thisMonth(), inc = 0, cost = 0;
    D.money.entries.forEach(function (e) { if (e.d && e.d.slice(0, 7) === m && (!b || e.b === b)) { if (e.k === 'cost') cost += +e.a || 0; else inc += +e.a || 0; } });
    return { inc: inc, cost: cost, net: inc - cost };
  }
  function addEntry(k, a, b, note) {
    a = num(a); if (!a || a <= 0) return 'I did not catch the amount.';
    b = b || curBiz().id;
    return save('Added ' + gbp(a) + ' ' + (k === 'cost' ? 'cost' : 'income') + ' for ' + bizName(b) + '.', function (d) { d.money.entries.push({ id: newId(), k: k === 'cost' ? 'cost' : 'inc', a: Math.round(a * 100) / 100, b: b, n: clip(note, 80), d: today() }); });
  }
  function moneyLine() {
    var t = monthBy(null), tg = D.money.target;
    return 'This month: ' + gbp(t.inc) + ' in, ' + gbp(t.cost) + ' out, ' + gbp(t.net) + ' net' + (tg !== '' ? ', against a target of ' + gbp(tg) + '.' : '. No monthly target is set yet.');
  }

  /* ---------- 4. clients ---------- */
  var STAGES = ['lead', 'contacted', 'quoted', 'won', 'lost'];
  var openLeads = function () { return D.leads.filter(function (x) { return x.st !== 'won' && x.st !== 'lost'; }).sort(function (a, b) { return String(a.fu || '9999').localeCompare(String(b.fu || '9999')); }); };
  function addLead(o) {
    var n = cap(clip(o.n, 80)); if (!n) return 'I did not catch who the lead is.';
    return save('Logged the lead “' + n + '”' + (o.fu ? ', follow up ' + nice(o.fu) : '') + '.', function (d) {
      d.leads.unshift({ id: newId(), n: n, b: o.b || curBiz().id, v: setNum(o.v), offer: clip(o.offer, 60), st: 'lead', next: clip(o.next, 120) || 'First contact', fu: o.fu || '', at: today(), won: '' });
    });
  }
  function editLead(id, label, fn) { return save(label, function (d) { d.leads.forEach(function (x) { if (x.id === id) fn(x); }); }); }
  function dueFollowUps() { var t = today(); return openLeads().filter(function (x) { return x.fu && x.fu <= t; }); }

  /* ---------- 5. ship one thing a week ---------- */
  var wk = function () { return monday(); };
  var shipOf = function (b, w) { return obj(obj(D.ships[b])[w || wk()]); };
  function setShip(b, t) { t = clip(t, 120); return save(t ? 'This week’s ship for ' + bizName(b) + ': ' + t + '.' : 'Cleared this week’s ship for ' + bizName(b) + '.', function (d) { var s = d.ships[b] = obj(d.ships[b]); s[wk()] = Object.assign({}, obj(s[wk()]), { t: t }); }); }
  function tickShip(b, on) { return save((on ? 'Shipped for ' : 'Unticked the ship for ') + bizName(b) + '.', function (d) { var s = d.ships[b] = obj(d.ships[b]); s[wk()] = Object.assign({}, obj(s[wk()]), { done: !!on, at: on ? today() : '' }); }); }
  function streak(b) { var w = wk(), n = 0; if (!shipOf(b, w).done) w = addD(w, -7); while (shipOf(b, w).done && n < 300) { n++; w = addD(w, -7); } return n; }
  function shipScore() { var L = bizs(), named = 0, done = 0; L.forEach(function (b) { var s = shipOf(b.id); if (s.t) named++; if (s.done) done++; }); return { named: named, done: done, all: L.length }; }

  /* ---------- 6. content plan ---------- */
  var PST = ['idea', 'drafted', 'posted'];
  var TPL = [
    ['Tip', function (i, b) { return 'Quick tip: ' + i + '. Save this one for later. ' + b; }],
    ['Before and after', function (i, b) { return 'Before and after: ' + i + '. What do you think? ' + b; }],
    ['Behind the scenes', function (i, b) { return 'Behind the scenes at ' + b + ': ' + i + '.'; }],
    ['Question', function (i, b) { return 'Question for you: ' + i + '? Tell us below. ' + b; }],
    ['Offer', function (i, b) { return i + '. Message ' + b + ' to find out more.'; }]
  ];
  var postOf = function (b, d) { return D.posts.filter(function (p) { return p.b === b && p.d === d; })[0]; };
  function setPost(b, d, o, label) { return save(label || 'Updated the post for ' + nice(d) + '.', function (x) { var p = x.posts.filter(function (y) { return y.b === b && y.d === d; })[0]; if (!p) { p = { id: newId(), b: b, d: d, i: '', st: 'idea', cap: '' }; x.posts.push(p); } Object.assign(p, o); }); }

  /* ---------- 7. Night Shift ---------- */
  function addNight(t, b) {
    t = cap(clip(t, 200)); if (!t) return Promise.resolve('I did not catch the job.');
    if (!window.JRT || !JRT.signedIn || !JRT.signedIn()) return Promise.resolve('Sign in first, so the job can go on the hub list.');
    return JRT.hub.addItem(t, b || curBiz().id).then(function (id) {
      var J = window.JV; if (J) J.A.set({ undo: { label: 'Night Shift job', fn: function () { JRT.hub.delItem(id).then(ping, function () { }); } } });
      ping(); return 'Added “' + t + '” for Night Shift. It follows its usual rules: no spending, sending or live changes.';
    }, function (e) { return 'I could not add that to the hub: ' + ((e && e.message) || 'no connection') + '.'; });
  }
  function nightLine() {
    var n = window.JRT && JRT.hub && JRT.hub.night(); if (!n) return 'There is no Night Shift report yet.';
    return 'Night Shift, ' + nice(n.date) + ': ' + (n.summary || (n.status === 'running' ? 'still running.' : 'no summary yet.')) + (n.needs.length ? ' ' + n.needs.length + ' need you.' : '');
  }

  /* ---------- reminders (pushed by the hub's hub-push function; dated items fire once) ---------- */
  function pushes(on) {
    if (on && on.biz === false) return [];
    var L = [], t = today(), now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    var at = function (date, m, title, body, tag) { L.push({ d: (parse(date).getDay() + 6) % 7, m: m, date: date, title: clip(title, 80), body: clip(body, 200), url: './jarvis.html?jarvis=biz', tag: tag }); };
    openLeads().filter(function (x) { return x.fu && x.fu >= t && diffD(t, x.fu) <= 14; }).slice(0, 30).forEach(function (x) {
      at(x.fu, 9 * 60, 'Follow up: ' + x.n, (x.next || 'Next step') + (x.v !== '' ? ' · ' + gbp(x.v) : '') + ' · ' + bizName(x.b), 'jv-fu');
    });
    activeTests().slice(0, 5).forEach(function (x) {
      var d = addD(lastStep(x), 3); if (d < t || (d === t && nowM >= 750)) d = nowM < 750 ? t : addD(t, 1);
      at(d, 12 * 60 + 30, '30-day test: ' + x.t, 'No step done in 3 days. Day ' + Math.min(30, testDay(x) + diffD(t, d)) + ' of 30. Next: ' + nextStep(x) + '.', 'jv-test');
    });
    L.push({ d: 0, m: 9 * 60, title: 'Ship one thing this week', body: 'Name this week’s ship for each business.', url: './jarvis.html?jarvis=biz', tag: 'jv-ship' });
    var fri = addD(wk(), 4), sc = shipScore();
    if (fri > t || (fri === t && nowM < 17 * 60)) at(fri, 17 * 60, 'Ship score: ' + sc.done + ' of ' + (sc.named || sc.all), sc.named ? 'Tick what shipped this week.' : 'No ships named this week. Name one for Monday.', 'jv-shipf');
    at(addD(fri, 7), 17 * 60, 'Ship score', 'Tick what shipped this week.', 'jv-shipf');
    return L;
  }

  /* ---------- voice (called first by JARVIS's own parser; asks before every change) ---------- */
  function ask(q, fn) { window.JV.A.set({ pending: { kind: 'local', q: q, fn: fn } }); return q; }
  function cut(s, re) { return s.replace(re, ' ').replace(/\s+/g, ' ').trim(); }
  function bizTail(s) { var m = s.match(/\s+(?:for|from|on|in)\s+(.+)$/), b = m && bizIn(m[1]); return b ? { b: b, s: s.slice(0, m.index).trim() } : { b: null, s: s }; }
  function amount(s) { var m = s.match(/(?:£\s?(\d[\d,]*(?:\.\d+)?)(k)?|\b(\d[\d,]*(?:\.\d+)?)(k)?\s*(?:pounds|quid)\b)/); if (!m) return null; var v = +String(m[1] || m[3]).replace(/,/g, ''); if (m[2] || m[4]) v *= 1000; return { v: v, s: cut(s, new RegExp('(?:worth |at |of |for |costing )?' + m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))) }; }
  /* JARVIS lowercases what you say; keep(s) gets the original casing back for names and titles */
  var orig = '';
  function keep(s) { var i = s ? orig.toLowerCase().indexOf(s) : -1; return i < 0 ? s : orig.substr(i, s.length); }
  function local(l, t0) {
    var m, x, b, a;
    if (!window.JV) return null;
    orig = String(t0 || '').replace(/^(hey |ok |okay )?(jarvis|travis)[, ]+/i, '').replace(/[.!?]+$/, '').trim();
    if ((m = l.match(/^(?:new|add(?: an?)?|log(?: an?)?) (?:business )?idea[:,]? (.+)$/)) || (m = l.match(/^idea[:,] (.+)$/))) {
      var t = cap(clip(keep(m[1]), 140)); return ask('Add the idea “' + t + '” to your vault?', function () { return addIdea(t); });
    }
    if ((m = l.match(/^(promote|park|kill|bring back) (?:the )?idea[:,]? (.+)$/))) {
      var L = D.ideas.map(function (i) { return { t: i.t, id: i.id }; }), k = window.JV.findIn ? window.JV.findIn(L, m[2]) : -1; if (k < 0) return 'I could not find that idea in the vault.';
      var st = { promote: 'promoted', park: 'parked', kill: 'killed', 'bring back': 'new' }[m[1]], id = L[k].id;
      return ask(cap(m[1]) + ' “' + L[k].t + '”?' + (st === 'promoted' ? ' That starts its 30-day test today.' : ''), function () { return setIdea(id, st); });
    }
    if ((m = l.match(/^(?:log|add|new)(?: a| new)? (?:lead|client)[:,]? (.+)$/))) {
      a = amount(m[1]); x = bizTail(a ? a.s : m[1]); b = x.b || curBiz();
      var o = { n: cap(keep(x.s)), v: a ? a.v : '', b: b.id, fu: addD(today(), 1), next: 'First contact' };
      if (!o.n) return 'Who is the lead?';
      return ask('Log the lead “' + o.n + '”' + (a ? ' worth ' + gbp(a.v) : '') + ' for ' + b.n + ', follow up tomorrow?', function () { return addLead(o); });
    }
    if ((m = l.match(/^(?:add|log) (?:an? )?(income|sale|cost|expense)[:,]? (.+)$/)) || (m = l.match(/^(?:add|log) (.+?) (income|sales?|cost|costs|expense)(.*)$/)) || (m = l.match(/^(?:i )?(earned|made|got paid|sold)\s(.+)$/))) {
      var kind = /cost|expense/.test(m[1] + ' ' + (m[2] || '')) ? 'cost' : 'inc', rest = /income|sale|cost|expense/.test(m[1]) ? m[2] + (m[3] || '') : m[1] + ' ' + (m[3] || '');
      if (/^(earned|made|got paid|sold)$/.test(m[1])) rest = m[2];
      a = amount(rest) || (function () { var q = rest.match(/\b(\d[\d,]*(?:\.\d+)?)\b/); return q ? { v: +q[1].replace(/,/g, ''), s: cut(rest, new RegExp('\\b' + q[1] + '\\b')) } : null; })();
      if (!a || !a.v) return null;
      x = bizTail(a.s); b = x.b || curBiz(); var note = keep(cut(x.s, /^(?:from|for|on)\s+/));
      return ask('Add ' + gbp(a.v) + ' ' + (kind === 'cost' ? 'cost' : 'income') + ' for ' + b.n + (note ? ' (' + note + ')' : '') + '?', function () { return addEntry(kind, a.v, b.id, note); });
    }
    if ((m = l.match(/^(?:set )?(?:this week.?s|my|the weekly) ship(?: for (.+?))?(?: is|:| to|,)? (.+)$/)) && !/^(score|streak)$/.test(m[2])) {
      b = (m[1] && bizIn(m[1])) || curBiz(); var sh = cap(clip(keep(m[2]), 120));
      return ask('Set this week’s ship for ' + b.n + ': ' + sh + '?', function () { return setShip(b.id, sh); });
    }
    if ((m = l.match(/^(?:i )?shipped(?: it| this week.?s ship| the ship)?(?: for (.+))?$/)) || (m = l.match(/^tick(?: off)? (?:this week.?s |the )?ship(?: for (.+))?$/))) {
      b = (m[1] && bizIn(m[1])) || curBiz();
      return ask('Tick this week’s ship for ' + b.n + (shipOf(b.id).t ? ' (' + shipOf(b.id).t + ')' : '') + '?', function () { return tickShip(b.id, true); });
    }
    if (/^(?:what.?s )?(?:the |my )?ship (?:score|streak)$/.test(l)) { var sc = shipScore(); return 'This week: ' + sc.done + ' shipped of ' + sc.named + ' named, across ' + sc.all + ' businesses.'; }
    if ((m = l.match(/^(?:tonight,? (?:do|can you do|work on|please do)|night shift,? (?:tonight,? )?(?:do|work on|please do)|for night shift)[:,]? (.+)$/))) {
      x = bizTail(m[1]); b = x.b || curBiz(); var job = cap(clip(keep(x.s), 200));
      return ask('Add “' + job + '” to the hub list for Night Shift tonight (' + b.n + ')?', function () { addNight(job, b.id).then(function (r) { window.JV.reply(r); }); return 'Adding it now.'; });
    }
    if (/^(?:what did night shift do|night shift report|read (?:me )?(?:the )?night shift report|how did night shift go|overnight report)/.test(l)) return nightLine();
    if (/^(?:how.?s|how is|what.?s) (?:the |my )?(?:side )?(?:business )?(?:money|income)(?: this month)?$|^money this month$/.test(l)) return moneyLine();
    if (/^(?:who (?:do i|should i) follow up|follow.?ups?(?: today)?|any follow.?ups)/.test(l)) { var f = dueFollowUps(); return f.length ? 'Follow up with ' + f.slice(0, 4).map(function (y) { return y.n + ' (' + y.next + ')'; }).join(', ') + '.' : 'No follow-ups are due.'; }
    return null;
  }

  /* ---------- UI ---------- */
  var H = null, TABS = [['ideas', 'Ideas'], ['test', '30-day test'], ['money', 'Money'], ['clients', 'Clients'], ['ship', 'Ship'], ['content', 'Content'], ['night', 'Night Shift']];
  var tab = lsGet('jt.biztab') || 'ideas', wantTab = null;
  function css() {
    if (document.getElementById('jbz-css')) return;
    var st = document.createElement('style'); st.id = 'jbz-css';
    st.textContent = '.jbz{display:flex;flex-direction:column;gap:12px;min-width:0}.jbz .tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px;flex:none}.jbz .tabs::-webkit-scrollbar{display:none}' +
      '.jbz .tabs button{flex:none;min-height:36px;padding:0 12px;border-radius:99px;border:0;background:rgba(255,255,255,.08);color:inherit;font:inherit;font-size:14px;cursor:pointer}.jbz .tabs button[aria-pressed=true]{background:#fff;color:#0b0c14}' +
      '.jbz .bd{display:flex;flex-direction:column;gap:10px;min-height:0;min-width:0}.jbz .fm{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.jbz .fm>*{min-width:0}' +
      '.jbz input,.jbz select,.jbz textarea{font:inherit;font-size:16px;color:inherit;background:rgba(0,0,0,.3);border:0;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16);border-radius:12px;min-height:40px;padding:0 12px;min-width:0}' +
      '.jbz textarea{padding:10px 12px;min-height:72px;width:100%;resize:vertical}.jbz select{padding-right:8px}.jbz input[type=date]{min-width:140px}.jbz .gw{flex:1 1 180px}.jbz .w8{width:96px}' +
      '.jbz .ln{display:flex;flex-direction:column;gap:6px;padding:10px 0;border-top:1px solid rgba(255,255,255,.1)}.jbz .ln:first-child{border-top:0}.jbz .rw{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}.jbz .rw.sb{justify-content:space-between}' +
      '.jbz .sc{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:28px;border-radius:99px;background:var(--acc,#4f7fe0);color:#fff;font-weight:600;font-size:14px;padding:0 8px}.jbz .sc.o{background:rgba(255,255,255,.12)}' +
      '.jbz .dots{display:flex;gap:4px}.jbz .dots button{width:32px;height:32px;border-radius:9px;border:0;background:rgba(255,255,255,.08);color:inherit;font:inherit;font-size:13px;cursor:pointer}.jbz .dots button.on{background:var(--acc,#4f7fe0);color:#fff}' +
      '.jbz .crit{display:grid;grid-template-columns:minmax(120px,1fr) auto;gap:6px 10px;align-items:center}.jbz .sm2{min-height:34px;padding:0 12px;font-size:14px}.jbz .ov{color:#ffb4a8}.jbz .ok2{color:#9fe0b0}' +
      '.jbz .grid7{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:8px}.jbz .cell{min-width:0;display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:14px;background:rgba(255,255,255,.05)}.jbz .cell input,.jbz .cell select,.jbz .cell textarea{min-width:0;max-width:100%;width:100%;font-size:14px;min-height:36px}' +
      '.jbz .st3{border:0;border-radius:99px;min-height:30px;padding:0 10px;font:inherit;font-size:13px;cursor:pointer;background:rgba(255,255,255,.1);color:inherit}.jbz .st3.drafted{background:#5a4a1a}.jbz .st3.posted{background:#1d4a2c}.jbz .st3.won{background:#1d4a2c}.jbz .st3.lost{background:#4a1d1d}' +
      '.jbz .bar{height:8px;border-radius:9px;background:rgba(255,255,255,.1);overflow:hidden}.jbz .bar i{display:block;height:100%;background:var(--acc,#4f7fe0)}' +
      '.jbz .tbl{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(4,minmax(0,1fr));gap:6px 10px;font-size:14px}.jbz .tbl b{font-weight:600}.jbz .k{font-size:13px;opacity:.75}' +
      '.jbzc{cursor:pointer}.jbzc .rw{display:flex;gap:8px;align-items:baseline;justify-content:space-between;min-width:0}.jbzc .rw span:last-child{text-align:right}' +
      '@media (max-width:700px){.jbz .tbl{grid-template-columns:minmax(0,1.2fr) repeat(2,minmax(0,1fr))}.jbz .tbl .hm{display:none}.jbz .crit{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  }
  function setup() {
    if (H || !window.htmPreact) return !!H;
    css();
    var html = htmPreact.html, C = htmPreact.Component;
    var Sub = function () { C.call(this); }; Sub.prototype = Object.create(C.prototype); Sub.prototype.constructor = Sub;
    Sub.prototype.componentDidMount = function () { var me = this; this.f = function () { me.forceUpdate(); }; subs.push(this.f); };
    Sub.prototype.componentWillUnmount = function () { var f = this.f; subs = subs.filter(function (x) { return x !== f; }); };
    var mk = function (render) { var K = function (p) { Sub.call(this, p); this.state = {}; }; K.prototype = Object.create(Sub.prototype); K.prototype.constructor = K; K.prototype.render = render; return K; };
    var val = function (e) { return e.target.value; };
    var BizSel = function (v, on) { var L = bizs(); return L.length > 1 ? html`<select value=${v} aria-label="Business" onChange=${function (e) { on(val(e)); }}>${L.map(function (b) { return html`<option value=${b.id}>${b.n}</option>`; })}</select>` : null; };
    var NCB = function (t) { return html`<span class="ncb">${t}</span>`; };

    function Ideas(me) {
      var f = me.state.f || 'new', L = ranked(f), open = me.state.open;
      var cnt = function (s) { return ranked(s).length; };
      var J = window.JV, old = J && J.HOME && J.HOME() ? (J.HOME().state.me || []).filter(function (m) { return m && m.d === 'idea' && m.t && !D.ideas.some(function (i) { return i.t === m.t; }); }) : [];
      return html`<div class="bd">
        <form class="fm" onSubmit=${function (e) { e.preventDefault(); var i = e.target.elements.t; if (i.value.trim()) { addIdea(i.value); i.value = ''; } }}><input class="gw" name="t" placeholder="New idea, or say “JARVIS, new idea: …”" aria-label="New idea" maxlength="140"/><button class="b bw sm2">Add</button></form>
        <div class="rw">${[['new', 'Active'], ['parked', 'Parked'], ['killed', 'Killed']].map(function (x) { return html`<button class="st3" aria-pressed=${f === x[0]} style=${f === x[0] ? 'background:#fff;color:#0b0c14' : ''} onClick=${function () { me.setState({ f: x[0] }); }}>${x[1]} ${cnt(x[0])}</button>`; })}</div>
        ${old.length && f === 'new' ? html`<p class="s">${old.length} idea${old.length === 1 ? '' : 's'} in your old Idea lab. <button class="b sm2" onClick=${function () { save('Copied ' + old.length + ' ideas from the Idea lab.', function (d) { old.forEach(function (m) { d.ideas.push({ id: newId(), t: cap(clip(m.t, 140)), s: {}, st: 'new', at: today() }); }); }); }}>Copy them here</button></p>` : null}
        ${L.length ? null : html`<p class="m">${f === 'new' ? 'No ideas yet. Add one, then score it 1 to 5 on each line.' : 'None.'}</p>`}
        ${L.map(function (i, n) {
          var s = score(i), isO = open === i.id;
          return html`<div class="ln"><div class="rw sb"><button class="rw" style="border:0;background:none;color:inherit;font:inherit;padding:0;text-align:left;cursor:pointer;flex:1 1 200px" aria-expanded=${isO} onClick=${function () { me.setState({ open: isO ? null : i.id }); }}><span class=${'sc' + (s === null ? ' o' : '')}>${s === null ? '–' : s}</span><span><b>${f === 'new' ? n + 1 + '. ' : ''}${i.t}</b>${i.st === 'promoted' ? html` <span class="s">on test</span>` : null}</span></button>
            <span class="rw">${f === 'new' ? html`${i.st !== 'promoted' ? html`<button class="b sm2" onClick=${function () { setIdea(i.id, 'promoted'); }}>Promote</button>` : null}<button class="b sm2" onClick=${function () { setIdea(i.id, 'parked'); }}>Park</button><button class="b sm2" onClick=${function () { setIdea(i.id, 'killed'); }}>Kill</button>` : html`<button class="b sm2" onClick=${function () { setIdea(i.id, 'new'); }}>Bring back</button>`}</span></div>
            ${isO ? html`<div class="crit">${CRIT.map(function (c) { var v = +obj(i.s)[c[0]] || 0; return html`<span class="m">${c[1]}${c[2] > 1 ? ' (counts 1.5×)' : ''}</span><span class="dots">${[1, 2, 3, 4, 5].map(function (k) { return html`<button class=${v === k ? 'on' : ''} aria-label=${c[1] + ' ' + k} aria-pressed=${v === k} onClick=${function () { save('Scored “' + i.t + '”.', function (d) { d.ideas.forEach(function (y) { if (y.id === i.id) { y.s = obj(y.s); y.s[c[0]] = v === k ? 0 : k; } }); }); }}>${k}</button>`; })}</span>`; })}</div><p class="s">5 is best on every line. The total is out of 100.</p>` : null}</div>`;
        })}</div>`;
    }

    function Test(me) {
      var L = activeTests(), done = D.tests.filter(function (x) { return x.end; }).slice(0, 5);
      if (!L.length) return html`<div class="bd"><p class="m">No test running. Promote an idea in Ideas to start a 30-day test.</p>${done.map(function (x) { return html`<p class="s">${x.t}: ${x.end === 'sold' ? 'first sale ' + nice(x.sale) : 'killed ' + nice(x.endAt)}.</p>`; })}</div>`;
      return html`<div class="bd">${L.map(function (x) {
        var d = testDay(x), idle = diffD(lastStep(x), today()), talks = arr(x.talks);
        return html`<div class="ln"><div class="rw sb"><b>${x.t}</b><span class=${d > 30 ? 'ov' : 'm'}>Day ${Math.min(d, 99)} of 30 · ${nice(x.start)} to ${nice(addD(x.start, 29))}</span></div>
          <div class="bar"><i style=${{ width: Math.min(100, d / 30 * 100) + '%' }}></i></div>
          ${idle >= 3 ? html`<p class="ov">No step done for ${idle} days. Next: ${nextStep(x)}.</p>` : html`<p class="s">Next: ${nextStep(x)}.</p>`}
          <label class="rw"><input type="checkbox" checked=${!!x.offer} onChange=${function (e) { var on = e.target.checked; editTest(x.id, on ? 'Ticked the one-page offer.' : 'Unticked the offer.', function (y) { y.offer = on ? today() : ''; }); }}/> One-page offer written ${x.offer ? html`<span class="s">${nice(x.offer)}</span>` : null}</label>
          <div class="rw"><span>${talks.length >= 10 ? '✓ ' : ''}Conversations: <b>${talks.length}</b> of 10</span>
            <form class="fm" onSubmit=${function (e) { e.preventDefault(); var w = e.target.elements.w; editTest(x.id, 'Logged a conversation.', function (y) { y.talks = arr(y.talks).concat([{ d: today(), w: clip(w.value, 60) }]); }); w.value = ''; }}><input name="w" placeholder="Who (optional)" aria-label="Who you spoke to" style="width:160px"/><button class="b sm2">+ Log one</button></form>
            ${talks.length ? html`<button class="b sm2" onClick=${function () { editTest(x.id, 'Removed the last conversation.', function (y) { y.talks = arr(y.talks).slice(0, -1); }); }}>Remove last</button>` : null}</div>
          ${talks.length ? html`<p class="s">${talks.slice(-5).map(function (t) { return (t.w || 'Someone') + ' (' + nice(t.d) + ')'; }).join(', ')}</p>` : null}
          <form class="fm" onSubmit=${function (e) { e.preventDefault(); var p = e.target.elements.p.value; editTest(x.id, p ? 'Set the price.' : 'Cleared the price.', function (y) { y.price = clip(p, 40); y.priceAt = p ? today() : ''; }); }}><span>${x.price ? '✓ ' : ''}Price</span><input name="p" value=${x.price} placeholder="e.g. £295 once" aria-label="Price" style="width:160px"/><button class="b sm2">Set</button></form>
          <div class="rw"><span class="m">First sale, or kill it, by ${nice(addD(x.start, 29))}.</span><button class="b bw sm2" onClick=${function () { endTest(x.id, 'sold'); }}>First sale</button><button class="b sm2" onClick=${function () { endTest(x.id, 'killed'); }}>Kill it</button></div></div>`;
      })}</div>`;
    }

    function Money(me) {
      var M = D.money, L = bizs(), t = monthBy(null), ed = me.state.ed || (M.goal === '' && M.hours === '' && M.target === ''), b = me.state.b || curBiz().id;
      return html`<div class="bd">
        ${ed ? html`<form class="ln" onSubmit=${function (e) { e.preventDefault(); var el = e.target.elements; save('Saved your money setup.', function (d) { d.money.goal = clip(el.g.value, 200); d.money.hours = setNum(el.h.value); d.money.target = setNum(el.t.value); }); me.setState({ ed: false }); }}>
          <b>Setup</b><p class="s">Fill these in yourself. JARVIS leaves them blank until you do.</p>
          <label class="col" style="gap:4px"><span class="m">12-month goal</span><input name="g" value=${M.goal} placeholder="In your words" maxlength="200"/></label>
          <div class="fm"><label class="col" style="gap:4px"><span class="m">Side-business hours a week</span><input name="h" class="w8" inputmode="decimal" value=${M.hours}/></label><label class="col" style="gap:4px"><span class="m">Monthly side-income target (£)</span><input name="t" class="w8" inputmode="decimal" value=${M.target}/></label></div>
          <div class="rw"><button class="b bw sm2">Save</button>${M.goal || M.hours !== '' || M.target !== '' ? html`<button type="button" class="b sm2" onClick=${function () { me.setState({ ed: false }); }}>Cancel</button>` : null}</div></form>`
          : html`<div class="ln"><div class="rw sb"><span class="m">12-month goal: <b>${M.goal || 'Not set'}</b></span><button class="b sm2" onClick=${function () { me.setState({ ed: true }); }}>Edit</button></div><span class="m">${M.hours !== '' ? M.hours + ' hours a week' : 'Hours a week not set'} · ${M.target !== '' ? 'target ' + gbp(M.target) + ' a month' : 'monthly target not set'}</span></div>`}
        <div class="ln"><div class="rw sb"><b>This month</b><span class="n" style="font-size:22px">${gbp(t.net)}${M.target !== '' ? html`<span class="s"> of ${gbp(M.target)}</span>` : null}</span></div>
          ${M.target !== '' ? html`<div class="bar"><i style=${{ width: Math.max(0, Math.min(100, t.net / (M.target || 1) * 100)) + '%' }}></i></div>` : null}
          <div class="tbl"><span class="k">Business</span><span class="k">In</span><span class="k">Out</span><span class="k hm">Hours</span><span class="k hm">£/hour</span>${L.map(function (x) { var m = monthBy(x.id), h = hoursMonth(x); return html`<b>${x.n}</b><span>${gbp(m.inc)}</span><span>${gbp(m.cost)}</span><span class="hm">${h ? h + 'h' : '–'}</span><span class="hm">${h ? gbp(m.net / h) : '–'}</span>`; })}</div>
          <p class="s">Hours are the evenings you gave each business in JARVIS this month, times your business block.</p></div>
        <form class="fm" onSubmit=${function (e) { e.preventDefault(); var el = e.target.elements; var r = addEntry(el.k.value, el.a.value, b, el.n.value); if (/^Added/.test(r)) { el.a.value = ''; el.n.value = ''; } else window.JRT && JRT.toast(r); }}>
          <select name="k" aria-label="Income or cost"><option value="inc">Income</option><option value="cost">Cost</option></select><input name="a" class="w8" inputmode="decimal" placeholder="£" aria-label="Amount"/>${BizSel(b, function (v) { me.setState({ b: v }); })}<input name="n" class="gw" placeholder="Note (optional)" aria-label="Note" maxlength="80"/><button class="b bw sm2">Add</button></form>
        ${D.money.entries.slice(-6).reverse().map(function (e) { return html`<div class="rw sb"><span class="m">${nice(e.d)} · ${bizName(e.b)}${e.n ? ' · ' + e.n : ''}</span><span class="rw"><b class=${e.k === 'cost' ? 'ov' : 'ok2'}>${e.k === 'cost' ? '−' : '+'}${gbp(e.a)}</b><button class="b sm2" aria-label="Remove" onClick=${function () { save('Removed an entry.', function (d) { d.money.entries = d.money.entries.filter(function (y) { return y.id !== e.id; }); }); }}>×</button></span></div>`; })}
        <div class="rw">${NCB('Bank not connected')}${NCB('Stripe not connected')}<span class="s">Entries are typed in by you.</span></div></div>`;
    }

    function Clients(me) {
      var P = (window.JRT && JRT.hub && JRT.hub.prices()) || [], L = openLeads(), t = today(), b = me.state.b || curBiz().id, add = me.state.add;
      var won = D.leads.filter(function (x) { return x.st === 'won' && (x.won || '').slice(0, 7) === thisMonth(); });
      var pipe = L.reduce(function (a, x) { return a + (+x.v || 0); }, 0);
      return html`<div class="bd">
        <div class="rw sb"><span class="m">${STAGES.map(function (s) { return cap(s) + ' ' + D.leads.filter(function (x) { return x.st === s; }).length; }).join(' · ')}</span><span class="m">Open ${gbp(pipe)} · won this month ${gbp(won.reduce(function (a, x) { return a + (+x.v || 0); }, 0))}</span></div>
        ${add ? html`<form class="ln" onSubmit=${function (e) { e.preventDefault(); var el = e.target.elements; var r = addLead({ n: el.n.value, b: b, v: el.v.value, offer: el.o ? el.o.options[el.o.selectedIndex].text : '', next: el.x.value, fu: el.f.value }); if (/^Logged/.test(r)) me.setState({ add: false }); else window.JRT && JRT.toast(r); }}>
            <div class="fm"><input name="n" class="gw" placeholder="Who" aria-label="Lead name" maxlength="80" required/>${BizSel(b, function (v) { me.setState({ b: v }); })}</div>
            <div class="fm">${P.length ? html`<select name="o" aria-label="Offer" onChange=${function (e) { var p = P[e.target.selectedIndex - 1]; if (p) e.target.form.elements.v.value = p.v; }}><option value="">Offer (from your price list)</option>${P.map(function (p) { return html`<option>${p.n} · ${gbp(p.v)}${p.mo ? '/mo' : ''}${p.from ? ' · ' + p.from : ''}</option>`; })}</select>` : html`<span class="s">No price list found in the hub.</span>`}<input name="v" class="w8" inputmode="decimal" placeholder="£ value" aria-label="Value"/></div>
            <div class="fm"><input name="x" class="gw" placeholder="Next action" aria-label="Next action" value="First contact" maxlength="120"/><input name="f" type="date" aria-label="Follow-up date" value=${addD(t, 1)}/></div>
            <div class="rw"><button class="b bw sm2">Save lead</button><button type="button" class="b sm2" onClick=${function () { me.setState({ add: false }); }}>Cancel</button></div></form>`
          : html`<div class="rw"><button class="b bw sm2" onClick=${function () { me.setState({ add: true }); }}>Log a lead</button><span class="s">Or say “JARVIS, log a lead …”</span></div>`}
        ${L.length ? null : html`<p class="m">No open leads.</p>`}
        ${L.map(function (x) {
          var od = x.fu && x.fu < t, due = x.fu && x.fu === t;
          return html`<div class="ln"><div class="rw sb"><b>${x.n}</b><span class="m">${bizName(x.b)}${x.v !== '' ? ' · ' + gbp(x.v) : ''}${x.offer ? ' · ' + x.offer.split(' · ')[0] : ''}</span></div>
            <div class="fm"><select value=${x.st} aria-label="Stage" onChange=${function (e) { var s = e.target.value; editLead(x.id, cap(x.n) + ' is now ' + s + '.', function (y) { y.st = s; y.won = s === 'won' ? today() : ''; }); }}>${STAGES.map(function (s) { return html`<option value=${s}>${cap(s)}</option>`; })}</select>
              <input class="gw" value=${x.next} aria-label="Next action" onChange=${function (e) { var v = clip(e.target.value, 120); editLead(x.id, 'Updated the next action.', function (y) { y.next = v; }); }}/>
              <input type="date" value=${x.fu} aria-label="Follow-up date" onChange=${function (e) { var v = e.target.value; editLead(x.id, 'Follow-up moved to ' + nice(v) + '.', function (y) { y.fu = v; }); }}/></div>
            ${od || due ? html`<span class=${od ? 'ov' : 'ok2'}>${od ? 'Follow-up was due ' + nice(x.fu) : 'Follow up today'}</span>` : null}</div>`;
        })}
        ${won.length ? html`<p class="s">Won this month: ${won.map(function (x) { return x.n; }).join(', ')}. Add the money in Money when it lands.</p>` : null}</div>`;
    }

    function Ship(me) {
      var sc = shipScore(), mon = wk();
      return html`<div class="bd"><div class="rw sb"><span class="m">Week of ${nice(mon)}. Name it Monday, tick it Friday.</span><b>${sc.done} of ${sc.named || sc.all} shipped</b></div>
        ${bizs().map(function (b) { var s = shipOf(b.id), k = streak(b.id); return html`<div class="ln"><div class="rw sb"><b>${b.n}</b><span class="m">${k ? k + ' week streak' : 'No streak yet'}</span></div>
          <div class="fm"><input type="checkbox" checked=${!!s.done} aria-label=${'Shipped for ' + b.n} disabled=${!s.t} onChange=${function (e) { tickShip(b.id, e.target.checked); }} style="width:24px;min-height:24px"/><input class="gw" value=${s.t || ''} placeholder="This week I will ship…" aria-label=${'This week’s ship for ' + b.n} maxlength="120" onChange=${function (e) { setShip(b.id, e.target.value); }}/></div></div>`; })}
        <p class="s">The Friday alert shows the score. Say “JARVIS, this week’s ship is …” or “I shipped it”.</p></div>`;
    }

    function Content(me) {
      var b = me.state.b || curBiz().id, off = me.state.w || 0, mon = addD(wk(), off * 7), bn = bizName(b), ed = me.state.ed;
      var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return addD(mon, i); });
      return html`<div class="bd"><div class="fm">${BizSel(b, function (v) { me.setState({ b: v, ed: null }); })}<button class="st3" onClick=${function () { me.setState({ w: off - 1, ed: null }); }} aria-label="Previous week">‹</button><span class="m">Week of ${nice(mon)}</span><button class="st3" onClick=${function () { me.setState({ w: off + 1, ed: null }); }} aria-label="Next week">›</button>${NCB('AI drafting not connected')}</div>
        <div class="grid7">${days.map(function (d) { var p = postOf(b, d) || { i: '', st: 'idea', cap: '' }; return html`<div class="cell"><span class="s">${nice(d)}</span><input value=${p.i} placeholder="Post idea" aria-label=${'Post idea for ' + nice(d)} maxlength="140" onChange=${function (e) { setPost(b, d, { i: clip(e.target.value, 140) }); }}/>
          <div class="rw"><button class=${'st3 ' + p.st} onClick=${function () { setPost(b, d, { st: PST[(PST.indexOf(p.st) + 1) % 3] }, 'Post for ' + nice(d) + ' marked ' + PST[(PST.indexOf(p.st) + 1) % 3] + '.'); }} aria-label=${'Status ' + p.st + ', tap to change'}>${cap(p.st)}</button>${p.i ? html`<button class="st3" onClick=${function () { me.setState({ ed: ed === d ? null : d }); }}>Caption</button>` : null}</div></div>`; })}</div>
        ${ed && postOf(b, ed) ? (function () { var p = postOf(b, ed); return html`<div class="ln"><b>Caption for ${nice(ed)}</b><div class="rw">${TPL.map(function (x) { return html`<button class="st3" onClick=${function () { setPost(b, ed, { cap: x[1](p.i.replace(/[.!?]+$/, ''), bn) }, 'Caption drafted from a template.'); }}>${x[0]}</button>`; })}</div>
          <textarea aria-label="Caption" maxlength="600" value=${p.cap} onChange=${function (e) { setPost(b, ed, { cap: clip(e.target.value, 600) }); }}></textarea>
          <div class="rw"><button class="b sm2" onClick=${function () { if (navigator.clipboard) navigator.clipboard.writeText(p.cap || '').then(function () { window.JRT && JRT.toast('Caption copied.'); }); }}>Copy</button><span class="s">JARVIS never posts. Copy it and post it yourself.</span></div></div>`; })() : null}</div>`;
    }

    function Night(me) {
      var h = window.JRT && JRT.hub, n = h && h.night(), ours = h ? h.ours() : [], signed = window.JRT && JRT.signedIn && JRT.signedIn(), b = me.state.b || curBiz().id;
      return html`<div class="bd">
        <div class="ln"><div class="rw sb"><b>Last report</b><span class="m">${n ? nice(n.date) + (n.status ? ' · ' + n.status : '') : ''}</span></div>
          ${n ? html`<p>${n.summary || 'No summary yet.'}</p><span class="m">${n.built} built · ${n.needs.length} need${n.needs.length === 1 ? 's' : ''} you</span>${n.needs.slice(0, 4).map(function (t) { return html`<span class="s">• ${t}</span>`; })}` : html`<p class="m">${signed ? 'No report yet.' : 'Sign in to see the report.'}</p>`}</div>
        <form class="fm" onSubmit=${function (e) { e.preventDefault(); var i = e.target.elements.t, v = i.value; if (!v.trim()) return; addNight(v, b).then(function (r) { window.JRT && JRT.toast(r); if (/^Added/.test(r)) i.value = ''; }); }}>
          <input name="t" class="gw" placeholder="Tonight, do…" aria-label="Job for Night Shift tonight" maxlength="200"/>${BizSel(b, function (v) { me.setState({ b: v }); })}<button class="b bw sm2" disabled=${!signed}>Add for tonight</button></form>
        <p class="s">Jobs go on the hub list. Night Shift picks them up when its switch is on, and keeps to its rules: no spending, sending or live changes.</p>
        ${ours.map(function (x) { return html`<div class="rw sb"><span>${x.t}</span><button class="b sm2" onClick=${function () { if (h) h.delItem(x.id).then(ping, function () { }); }}>Remove</button></div>`; })}</div>`;
    }

    var VIEWS = { ideas: Ideas, test: Test, money: Money, clients: Clients, ship: Ship, content: Content, night: Night };
    var Panel = mk(function (p) {
      var me = this; if (wantTab) { tab = wantTab; wantTab = null; }
      if (!VIEWS[tab]) tab = 'ideas';
      return html`<section class=${'p ar a3 jbz ' + (p.c || '')} id="jbz"><div class="rw sb"><h2 class="t">Side-business tools</h2><span class="s">${activeTests().length ? 'Test day ' + testDay(activeTests()[0]) + ' · ' : ''}${dueFollowUps().length} follow-up${dueFollowUps().length === 1 ? '' : 's'} due</span></div>
        <div class="tabs" role="tablist">${TABS.map(function (x) { return html`<button role="tab" aria-pressed=${tab === x[0]} aria-selected=${tab === x[0]} onClick=${function () { tab = x[0]; lsSet('jt.biztab', tab); me.forceUpdate(); }}>${x[1]}</button>`; })}</div>
        ${VIEWS[tab](me)}</section>`;
    });
    var Card = mk(function (p) {
      var t = monthBy(null), M = D.money, f = openLeads().filter(function (x) { return x.fu; })[0], sc = shipScore(), x = activeTests()[0];
      var go = function (k) { return function () { open(k); }; };
      return html`<section class=${'p ar a3 jbzc ' + (p.c || '')} onClick=${go('money')}><div class="row sb"><h2 class="t">Side business</h2><span class="s">This month</span></div>
        <div class="rw"><span class="m">Net</span><span><b class="n">${gbp(t.net)}</b>${M.target !== '' ? html`<span class="s"> of ${gbp(M.target)}</span>` : html`<span class="s"> · set a target</span>`}</span></div>
        <div class="rw"><span class="m">Follow-up</span><span>${f ? f.n + ' · ' + (f.fu <= today() ? 'today' : nice(f.fu)) : 'None'}</span></div>
        <div class="rw"><span class="m">Ship</span><span>${sc.done} of ${sc.named || sc.all} this week</span></div>
        ${x ? html`<div class="rw"><span class="m">Test</span><span>${x.t.slice(0, 28)} · day ${testDay(x)}</span></div>` : null}</section>`;
    });
    H = { html: html, Panel: Panel, Card: Card };
    return true;
  }
  function open(k) {
    if (k) { tab = k; wantTab = k; lsSet('jt.biztab', k); }
    if (location.hash !== '#ventures') location.hash = 'ventures';
    ping();
    setTimeout(function () { var e = document.querySelector('.sub:not([hidden]) #jbz') || document.getElementById('jbz'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120);
  }

  window.JBIZ = {
    panel: function (c) { return setup() ? H.html`<${H.Panel} c=${c}/>` : null; },
    card: function (c) { return setup() ? H.html`<${H.Card} c=${c}/>` : null; },
    local: local, pushes: pushes, open: open,
    data: function () { return JSON.parse(JSON.stringify(D)); }
  };
})();
