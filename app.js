/* Split It Pal: split trip expenses with friends, the Indian way.
   Local-first: everything lives in this browser. Trips are shared and merged
   through links, so there is no server and no sign-up. */
(() => {
  'use strict';

  // ---------------------------------------------------------------- constants
  const STORE_KEY = 'splititpal.v1';
  const APP_NAME = 'Split It Pal';

  const CATEGORIES = [
    { id: 'food', label: 'Food', emoji: '🍛' },
    { id: 'stay', label: 'Stay', emoji: '🏨' },
    { id: 'cab', label: 'Cab & auto', emoji: '🛺' },
    { id: 'bike', label: 'Bike rental', emoji: '🛵' },
    { id: 'fuel', label: 'Fuel', emoji: '⛽' },
    { id: 'train', label: 'Train, bus, flight', emoji: '🚆' },
    { id: 'drinks', label: 'Drinks & snacks', emoji: '🥥' },
    { id: 'groceries', label: 'Groceries', emoji: '🛒' },
    { id: 'activity', label: 'Activities', emoji: '🏄' },
    { id: 'tickets', label: 'Tickets & entry', emoji: '🎟️' },
    { id: 'march', label: 'March supplies', emoji: '📣' },
    { id: 'donation', label: 'Donation', emoji: '🐾' },
    { id: 'shopping', label: 'Shopping', emoji: '🛍️' },
    { id: 'other', label: 'Other', emoji: '📌' },
  ];
  const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

  // Guess a category from what people type. First match wins.
  const KEYWORDS = [
    ['bike', /\b(scooty|scooter|bike|activa|two.?wheeler)\b/i],
    ['cab', /\b(cab|taxi|uber|ola|rapido|auto|rickshaw|ride|pilot)\b/i],
    ['train', /\b(train|bus|irctc|kadamba|flight|metro|ferry|volvo|sleeper)\b/i],
    ['stay', /\b(hotel|hostel|stay|airbnb|room|homestay|villa|resort|zostel|dorm|lodge)\b/i],
    ['fuel', /\b(petrol|fuel|diesel|cng)\b/i],
    ['march', /\b(posters?|banners?|placards?|prints?|printouts?|march|signs?|leaflets?|flyers?|megaphone|tape|markers?|chart ?paper|masks?)\b/i],
    ['donation', /\b(donat\w*|sanctuary|shelter|rescue|feeding)\b/i],
    ['groceries', /\b(grocer\w*|dmart|blinkit|zepto|instamart|bigbasket|supermarket|fruits?|veggies|vegetables)\b/i],
    ['drinks', /\b(chai|tea|coffee|juice|coconut|nariyal|water|soda|drinks?|snacks?|smoothie|ice ?cream|sorbet)\b/i],
    ['activity', /\b(kayak\w*|parasail\w*|cruise|trek\w*|surf\w*|div(e|ing)|snorkel\w*|boat|tour|dolphin)\b/i],
    ['tickets', /\b(tickets?|entry|museum|fort|pass|park)\b/i],
    ['shopping', /\b(shop\w*|market|souvenirs?|clothes|t-?shirts?|flea)\b/i],
    ['food', /\b(food|lunch|dinner|breakfast|brunch|thali|cafe|restaurant|pizza|dosa|idli|biryani|vada|pav|meal|zomato|swiggy|bhaji|momos|burger|vegan|shack|maggi|paratha|poha|misal)\b/i],
  ];

  const TRIP_EMOJI = ['🌴', '🏖️', '🐾', '📣', '🚌', '🏕️', '🎉', '🍛', '✈️', '🏠'];
  const SPLIT_TYPES = [
    { id: 'equal', label: 'Equally' },
    { id: 'exact', label: 'Amounts' },
    { id: 'percent', label: '%' },
    { id: 'shares', label: 'Shares' },
  ];
  const MAX_PAISE = 1e9; // ₹1 crore

  const CFG = window.SPLIT_IT_PAL_CONFIG || {};
  const GOOGLE_ID = String(CFG.googleClientId || '').trim();
  const GOOGLE_ON = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(GOOGLE_ID);

  const API = String(CFG.apiUrl || '').trim().replace(/\/+$/, '');
  const API_ON = /^https:\/\/|^http:\/\/localhost/.test(API);
  const SUPER_ADMINS = (Array.isArray(CFG.adminEmails) ? CFG.adminEmails : []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const LOG_ACTS = ['admin.add', 'admin.del', 'trip.create', 'trip.join', 'trip.rename', 'trip.sync', 'google', 'exp.add', 'exp.edit', 'exp.del', 'exp.undo', 'pay.add', 'pay.del', 'pay.undo', 'mem.add', 'mem.edit', 'mem.del'];
  const LOG_KINDS = {
    joins: ['trip.create', 'trip.join', 'google'],
    expenses: ['exp.add', 'exp.edit', 'exp.del', 'exp.undo'],
    payments: ['pay.add', 'pay.del', 'pay.undo'],
    people: ['mem.add', 'mem.edit', 'mem.del', 'google', 'admin.add', 'admin.del'],
  };
  const LOG_ICON = {
    'trip.create': '🎒', 'trip.join': '👋', 'trip.rename': '✏️', 'trip.sync': '🔄', google: '🔐',
    'exp.add': '🧾', 'exp.edit': '✏️', 'exp.del': '🗑️', 'exp.undo': '↩️',
    'pay.add': '💸', 'pay.del': '🗑️', 'pay.undo': '↩️',
    'mem.add': '🙋', 'mem.edit': '✏️', 'mem.del': '🚪', 'admin.add': '⭐', 'admin.del': '☆',
  };
  const LOG_SHARE_LIMIT = 300;

  // -------------------------------------------------------------------- utils
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const now = () => Date.now();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function uid() {
    const a = new Uint8Array(8);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.random() * 256));
    return Array.from(a, (b) => (b % 36).toString(36)).join('') + (Date.now() % 1296).toString(36);
  }
  function isoDate(d) {
    const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return x.toISOString().slice(0, 10);
  }
  const todayISO = () => isoDate(new Date());
  function dateLabel(iso) {
    if (iso === todayISO()) return 'Today';
    const y = new Date();
    y.setDate(y.getDate() - 1);
    if (iso === isoDate(y)) return 'Yesterday';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-IN', opts);
  }
  const shortDate = (iso) => {
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };

  const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 2 });
  /** Format paise as rupees, Indian grouping (₹1,23,456). */
  function fmt(paise) {
    const p = Math.round(paise || 0);
    return (Math.abs(p) % 100 === 0 ? inr0 : inr2).format(p / 100);
  }
  const rupeesStr = (paise) => (paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2));
  const toPaise = (n) => Math.round(n * 100);
  const initials = (name) => (String(name).trim().split(/\s+/).map((w) => Array.from(w)[0] || '').join('').slice(0, 2) || '?').toUpperCase();
  const round2 = (n) => Math.round(n * 100) / 100;

  /** Tiny calculator so "450+320" or "1200/3" works in amount boxes. No eval. */
  function evalAmount(str) {
    const s = String(str ?? '').replace(/[,₹\s]/g, '').replace(/[x×]/gi, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (!s || !/^[0-9+\-*/().]+$/.test(s)) return NaN;
    let i = 0;
    const peek = () => s[i];
    function num() {
      const st = i;
      while (i < s.length && /[0-9.]/.test(s[i])) i++;
      if (st === i) throw 0;
      const v = Number(s.slice(st, i));
      if (!isFinite(v)) throw 0;
      return v;
    }
    function factor() {
      if (peek() === '-') { i++; return -factor(); }
      if (peek() === '+') { i++; return factor(); }
      if (peek() === '(') { i++; const v = expr(); if (s[i] !== ')') throw 0; i++; return v; }
      return num();
    }
    function term() {
      let v = factor();
      while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = factor(); v = op === '*' ? v * r : v / r; }
      return v;
    }
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    try {
      const v = expr();
      return i === s.length && isFinite(v) ? v : NaN;
    } catch (e) { return NaN; }
  }
  const num = (s) => { const v = evalAmount(s); return isNaN(v) ? 0 : v; };
  const isExpression = (s) => /[+\-*/x×÷()]/.test(String(s).replace(/^\s*-/, ''));

  /** Split an integer total by weights so the parts add up exactly (largest remainder). */
  function distribute(total, weights) {
    const sumW = weights.reduce((a, b) => a + b.w, 0);
    if (sumW <= 0 || total <= 0) return {};
    const parts = weights.map((x) => {
      const exact = (total * x.w) / sumW;
      return { id: x.id, v: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    let rem = total - parts.reduce((a, b) => a + b.v, 0);
    const order = [...parts].sort((a, b) => b.frac - a.frac);
    for (let k = 0; rem > 0 && order.length; k = (k + 1) % order.length) { order[k].v++; rem--; }
    const out = {};
    parts.forEach((p) => { if (p.v) out[p.id] = p.v; });
    return out;
  }

  // ------------------------------------------------------------------ storage
  function blankState() {
    return { version: 1, groups: {}, order: [], current: null, me: {}, account: null, settings: { theme: 'auto', simplify: true, hideNudge: false } };
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && typeof s === 'object' && s.groups) {
          const b = blankState();
          return { ...b, ...s, settings: { ...b.settings, ...(s.settings || {}) }, me: s.me || {}, order: Array.isArray(s.order) ? s.order : Object.keys(s.groups) };
        }
      }
    } catch (e) { /* fall through */ }
    return blankState();
  }
  let state = loadState();
  let saveWarned = false;
  function save() {
    if (API_ON && state.current && !syncApplying) markDirty(state.current);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      if (!saveWarned) { saveWarned = true; toast('This browser is not saving data. Download a backup from the Group tab.'); }
    }
  }
  window.addEventListener('storage', (e) => {
    if (e.key === STORE_KEY) { state = loadState(); render(); }
  });

  // ------------------------------------------------------------------- domain
  const live = (arr) => (arr || []).filter((x) => !x.deleted);
  const G = () => state.groups[state.current] || null;
  const members = (g) => live(g.members);
  const member = (g, id) => g.members.find((m) => m.id === id);
  const nameOf = (g, id) => (member(g, id) || {}).name || 'Someone';
  const meOf = (g) => {
    const id = state.me[g.id];
    return id && members(g).some((m) => m.id === id) ? id : null;
  };
  const youOr = (g, id, you = 'You') => (id === meOf(g) ? you : nameOf(g, id));

  /** Who is making this change on this phone: their trip name, plus Google email if signed in. */
  function actor(g) {
    const me = meOf(g);
    const a = state.account;
    return { m: me || '', n: me ? nameOf(g, me) : a ? a.name : 'Someone', e: a ? a.email : '' };
  }
  function logEvent(g, act, ref, d) {
    if (!Array.isArray(g.log)) g.log = [];
    const a = actor(g);
    g.log.push({ id: uid(), at: now(), m: a.m, n: a.n, e: a.e, act, ref: ref || '', d: d || {} });
    if (g.log.length > 3000) g.log.splice(0, g.log.length - 3000);
  }
  // ---- roles. Sign-in is required when a Google Client ID is set; admins come from config + per-trip list.
  const needsSignIn = () => GOOGLE_ON && !(state.account && (!API_ON || state.account.session));
  const myEmail = () => (state.account ? state.account.email.toLowerCase() : '');
  const isSuper = () => !!myEmail() && SUPER_ADMINS.includes(myEmail());
  function isAdmin(g) {
    if (!GOOGLE_ON) return true;
    const e = myEmail();
    return !!e && (SUPER_ADMINS.includes(e) || (g.admins || []).includes(e));
  }
  const adminEmails = (g) => Array.from(new Set([...SUPER_ADMINS, ...(g.admins || [])]));
  function addedByMe(g, ref) {
    const item = g.expenses.find((x) => x.id === ref) || g.payments.find((x) => x.id === ref);
    if (item && item.addedBy) return item.addedBy.toLowerCase() === myEmail();
    const l = (g.log || []).find((x) => x.ref === ref && (x.act === 'exp.add' || x.act === 'pay.add'));
    return !!(l && l.e && l.e.toLowerCase() === myEmail());
  }
  const canChange = (g, ref) => isAdmin(g) || addedByMe(g, ref);
  const canEditMember = (g, id) => isAdmin(g) || id === meOf(g);
  const NO_PERM = 'Only admins, or whoever added it, can change this.';
  function setAdmins(g, list) {
    g.admins = Array.from(new Set(list.map((e) => e.toLowerCase()))).slice(0, 50);
    g.adminsAt = now();
  }

  const sameMap = (x, y) => {
    const a = Object.entries(x || {}).filter(([, v]) => v).sort(), b = Object.entries(y || {}).filter(([, v]) => v).sort();
    return JSON.stringify(a) === JSON.stringify(b);
  };
  function diffExpense(g, a, b) {
    const out = [];
    if (a.desc !== b.desc) out.push(`name “${a.desc}” → “${b.desc}”`);
    if (a.amount !== b.amount) out.push(`amount ${fmt(a.amount)} → ${fmt(b.amount)}`);
    if (a.cat !== b.cat) out.push(`category ${(CAT[b.cat] || CAT.other).label}`);
    if (a.date !== b.date) out.push(`date ${shortDate(a.date)} → ${shortDate(b.date)}`);
    const keys = (o) => Object.keys(o || {}).filter((k) => o[k]).sort().join();
    const scaled = a.amount !== b.amount;
    if (scaled ? keys(a.paid) !== keys(b.paid) : !sameMap(a.paid, b.paid)) out.push(`paid by ${Object.keys(b.paid).map((id) => nameOf(g, id)).join(' & ')}`);
    if (a.split.type !== b.split.type) out.push(`split ${({ equal: 'equally', exact: 'by amounts', percent: 'by %', shares: 'by shares' })[b.split.type]}`);
    else if (scaled ? keys(a.owed) !== keys(b.owed) || (b.split.type !== 'equal' && JSON.stringify(a.split.values) !== JSON.stringify(b.split.values)) : !sameMap(a.owed, b.owed)) out.push('who shares it');
    if ((a.notes || '') !== (b.notes || '')) out.push('note');
    return out.join(', ');
  }
  const logName = (g, l) => (l.m && member(g, l.m) ? nameOf(g, l.m) : l.n || 'Someone');
  const logPic = (g, l) => {
    const m = l.m && member(g, l.m);
    return (m && m.gPic) || '';
  };
  function logText(g, l) {
    const d = l.d || {};
    switch (l.act) {
      case 'trip.create': return `created the trip${d.n ? ` with ${d.n} ${d.n === 1 ? 'person' : 'people'}` : ''}`;
      case 'trip.join': return 'joined the trip';
      case 'trip.rename': return `renamed the trip to ${d.t || ''}`;
      case 'trip.sync': return `synced ${d.n || 0} update${d.n === 1 ? '' : 's'} from a shared link`;
      case 'google': return `signed in with Google${d.t ? ` as ${d.t}` : ''}`;
      case 'exp.add': return `added ${d.t}, ${fmt(d.a)}`;
      case 'exp.edit': return `edited ${d.t}${d.x ? `: ${d.x}` : ''}`;
      case 'exp.del': return `deleted ${d.t}, ${fmt(d.a)}`;
      case 'exp.undo': return `restored ${d.t}`;
      case 'pay.add': return `recorded ${d.f} paid ${d.to} ${fmt(d.a)}${d.x ? `, UPI ref ${d.x}` : ''}`;
      case 'pay.del': return `deleted the payment ${d.f} → ${d.to}, ${fmt(d.a)}`;
      case 'pay.undo': return `restored the payment ${d.f} → ${d.to}`;
      case 'mem.add': return `added ${d.t} to the trip`;
      case 'mem.edit': return d.x || `updated ${d.t}`;
      case 'mem.del': return `removed ${d.t} from the trip`;
      case 'admin.add': return `made ${d.t} an admin`;
      case 'admin.del': return `removed ${d.t} as admin`;
      default: return 'made a change';
    }
  }
  const timeOf = (at) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const whenOf = (at) => `${shortDate(isoDate(new Date(at)))}, ${timeOf(at)}`;

  function newGroup(name, emoji, names) {
    const t = now();
    const g = {
      id: uid(), name, emoji, createdAt: t, metaAt: t,
      members: names.map((n) => ({ id: uid(), name: n, upi: '', phone: '', updatedAt: t })),
      expenses: [], payments: [], log: [], admins: myEmail() ? [myEmail()] : [], adminsAt: t,
    };
    state.groups[g.id] = g;
    state.order = [g.id, ...state.order.filter((x) => x !== g.id)];
    state.current = g.id;
    return g;
  }

  function computeOwed(amount, type, values) {
    const ids = Object.keys(values);
    if (!(amount > 0)) return { owed: {}, error: 'Enter the amount first.' };
    if (type === 'equal') {
      const sel = ids.filter((id) => values[id]);
      if (!sel.length) return { owed: {}, error: 'Pick at least one person to split with.' };
      return { owed: distribute(amount, sel.map((id) => ({ id, w: 1 }))) };
    }
    if (type === 'exact') {
      const owed = {};
      let sum = 0;
      for (const id of ids) {
        const v = toPaise(values[id] || 0);
        if (v < 0) return { owed: {}, error: 'Amounts can’t be negative.' };
        if (v) { owed[id] = v; sum += v; }
      }
      if (sum !== amount) return { owed, error: sum < amount ? `${fmt(amount - sum)} still to assign` : `${fmt(sum - amount)} more than the total`, left: amount - sum };
      return { owed };
    }
    if (type === 'percent') {
      let sum = 0;
      const w = [];
      for (const id of ids) {
        const v = Number(values[id]) || 0;
        if (v < 0) return { owed: {}, error: 'Percentages can’t be negative.' };
        if (v) { w.push({ id, w: v }); sum += v; }
      }
      const owed = distribute(Math.round((amount * Math.min(sum, 100)) / 100), w);
      if (Math.abs(sum - 100) > 0.001) return { owed, error: sum < 100 ? `${round2(100 - sum)}% still to assign` : `${round2(sum - 100)}% over 100%` };
      return { owed: distribute(amount, w) };
    }
    if (type === 'shares') {
      const w = ids.map((id) => ({ id, w: Math.max(0, Number(values[id]) || 0) })).filter((x) => x.w > 0);
      if (!w.length) return { owed: {}, error: 'Give at least one person a share.' };
      return { owed: distribute(amount, w) };
    }
    return { owed: {}, error: 'Unknown split.' };
  }

  /** Net balance per member in paise. Positive = gets money back. */
  function balances(g) {
    const net = {};
    g.members.forEach((m) => (net[m.id] = 0));
    for (const e of live(g.expenses)) {
      for (const [id, p] of Object.entries(e.paid || {})) net[id] = (net[id] || 0) + p;
      for (const [id, o] of Object.entries(e.owed || {})) net[id] = (net[id] || 0) - o;
    }
    for (const p of live(g.payments)) {
      net[p.from] = (net[p.from] || 0) + p.amount;
      net[p.to] = (net[p.to] || 0) - p.amount;
    }
    return net;
  }

  /** Fewest transfers: repeatedly match the biggest debtor with the biggest creditor. */
  function simplify(net) {
    const cred = [], debt = [];
    for (const [id, v] of Object.entries(net)) {
      if (v > 0) cred.push({ id, v });
      else if (v < 0) debt.push({ id, v: -v });
    }
    const out = [];
    let guard = 0;
    while (cred.length && debt.length && guard++ < 1000) {
      cred.sort((a, b) => b.v - a.v);
      debt.sort((a, b) => b.v - a.v);
      const c = cred[0], d = debt[0];
      const x = Math.min(c.v, d.v);
      if (x > 0) out.push({ from: d.id, to: c.id, amount: x });
      c.v -= x; d.v -= x;
      if (!c.v) cred.shift();
      if (!d.v) debt.shift();
    }
    return out;
  }

  /** Who owes whom without simplifying: each person owes the people who paid for them. */
  function pairwise(g) {
    const m = {};
    const add = (a, b, x) => {
      if (a === b || !x) return;
      m[a] = m[a] || {};
      m[a][b] = (m[a][b] || 0) + x;
    };
    for (const e of live(g.expenses)) {
      const total = Object.values(e.paid || {}).reduce((a, b) => a + b, 0);
      if (!total) continue;
      for (const [o, ow] of Object.entries(e.owed || {})) {
        for (const [p, pd] of Object.entries(e.paid || {})) add(o, p, (ow * pd) / total);
      }
    }
    for (const p of live(g.payments)) add(p.to, p.from, p.amount);
    const out = [];
    const ids = g.members.map((x) => x.id);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i], b = ids[j];
        const d = Math.round(((m[a] || {})[b] || 0) - ((m[b] || {})[a] || 0));
        if (d > 0) out.push({ from: a, to: b, amount: d });
        else if (d < 0) out.push({ from: b, to: a, amount: -d });
      }
    }
    return out.sort((x, y) => y.amount - x.amount);
  }

  const transfersFor = (g) => simplify(balances(g));
  const totalSpend = (g) => live(g.expenses).reduce((a, e) => a + e.amount, 0);
  const memberUsed = (g, id) =>
    live(g.expenses).some((e) => (e.paid && e.paid[id]) || (e.owed && e.owed[id])) ||
    live(g.payments).some((p) => p.from === id || p.to === id);

  // ------------------------------------------------------- share links & merge
  const cleanStr = (s, max = 200) => (typeof s === 'string' ? s.slice(0, max) : '');
  const cleanInt = (n) => { const v = Math.round(Number(n)); return Number.isFinite(v) ? v : 0; };
  const cleanId = (s) => (typeof s === 'string' && /^[a-z0-9]{1,40}$/i.test(s) ? s : '');
  function cleanMap(o, ints) {
    const r = {};
    if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) {
        if (!cleanId(k)) continue;
        const n = Number(v);
        if (Number.isFinite(n)) r[k] = ints ? Math.round(n) : n;
      }
    }
    return r;
  }
  function sanitizeGroup(g) {
    if (!g || typeof g !== 'object' || !cleanId(g.id)) throw new Error('This link doesn’t contain a trip.');
    const del = (x) => (x && x.deleted ? { deleted: true } : {});
    return {
      id: g.id,
      name: cleanStr(g.name, 40) || 'Trip',
      emoji: cleanStr(g.emoji, 8) || '🌴',
      createdAt: cleanInt(g.createdAt),
      metaAt: cleanInt(g.metaAt),
      members: (Array.isArray(g.members) ? g.members : []).slice(0, 200).filter((m) => m && cleanId(m.id)).map((m) => ({
        id: m.id, name: cleanStr(m.name, 30) || 'Friend', upi: cleanStr(m.upi, 60), phone: cleanStr(m.phone, 15).replace(/[^0-9+]/g, ''),
        gEmail: cleanStr(m.gEmail, 80), gPic: cleanPic(m.gPic),
        updatedAt: cleanInt(m.updatedAt), ...del(m),
      })),
      expenses: (Array.isArray(g.expenses) ? g.expenses : []).slice(0, 5000).filter((e) => e && cleanId(e.id)).map((e) => ({
        id: e.id, desc: cleanStr(e.desc, 60), amount: Math.max(0, cleanInt(e.amount)),
        cat: CAT[e.cat] ? e.cat : 'other',
        date: /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : todayISO(),
        paid: cleanMap(e.paid, true), owed: cleanMap(e.owed, true),
        split: { type: SPLIT_TYPES.some((t) => t.id === (e.split || {}).type) ? e.split.type : 'equal', values: cleanMap((e.split || {}).values, false) },
        notes: cleanStr(e.notes, 300), createdAt: cleanInt(e.createdAt), updatedAt: cleanInt(e.updatedAt), ...del(e), ...(e.addedBy ? { addedBy: cleanStr(e.addedBy, 80) } : {}),
      })),
      payments: (Array.isArray(g.payments) ? g.payments : []).slice(0, 5000).filter((p) => p && cleanId(p.id)).map((p) => ({
        id: p.id, from: cleanId(p.from), to: cleanId(p.to), amount: Math.max(0, cleanInt(p.amount)),
        date: /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : todayISO(), note: cleanStr(p.note, 120), ...(/^[A-Z0-9]{6,35}$/.test(p.ref || '') ? { ref: p.ref } : {}),
        createdAt: cleanInt(p.createdAt), updatedAt: cleanInt(p.updatedAt), ...del(p), ...(p.addedBy ? { addedBy: cleanStr(p.addedBy, 80) } : {}),
      })),
      admins: (Array.isArray(g.admins) ? g.admins : []).slice(0, 50).map((e) => cleanStr(e, 80).toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+$/.test(e)),
      adminsAt: cleanInt(g.adminsAt),
      rev: cleanInt(g.rev),
      log: (Array.isArray(g.log) ? g.log : []).slice(-3000).filter((l) => l && cleanId(l.id) && LOG_ACTS.includes(l.act)).map((l) => ({
        id: l.id, at: cleanInt(l.at), m: cleanId(l.m), n: cleanStr(l.n, 40), e: cleanStr(l.e, 80), act: l.act, ref: cleanId(l.ref), d: cleanDetail(l.d),
      })),
    };
  }
  function cleanPic(u) {
    return typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\/[^\s"'<>]+$/i.test(u) ? u.slice(0, 400) : '';
  }
  function cleanDetail(d) {
    const r = {};
    if (d && typeof d === 'object') {
      for (const k of ['t', 'a', 'x', 'f', 'to', 'n']) {
        const v = d[k];
        if (typeof v === 'string') r[k] = v.slice(0, 240);
        else if (typeof v === 'number' && Number.isFinite(v)) r[k] = Math.round(v);
      }
    }
    return r;
  }
  /** Drop the bodies of deleted items so links stay short; keep tombstones so deletes sync. */
  function slimGroup(g) {
    const slim = (arr) => arr.map((x) => (x.deleted ? { id: x.id, deleted: true, updatedAt: x.updatedAt } : x));
    return { id: g.id, name: g.name, emoji: g.emoji, createdAt: g.createdAt, metaAt: g.metaAt, admins: g.admins || [], adminsAt: g.adminsAt || 0, members: slim(g.members), expenses: slim(g.expenses), payments: slim(g.payments), log: (g.log || []).slice(-LOG_SHARE_LIMIT) };
  }
  function countIncoming(local, inc) {
    if (!local) return live(inc.expenses).length + live(inc.payments).length;
    let n = 0;
    for (const key of ['members', 'expenses', 'payments']) {
      const idx = new Map(local[key].map((x) => [x.id, x]));
      for (const it of inc[key]) {
        const ex = idx.get(it.id);
        if (!ex ? !it.deleted : (it.updatedAt || 0) > (ex.updatedAt || 0)) n++;
      }
    }
    if ((inc.metaAt || 0) > (local.metaAt || 0)) n++;
    if ((inc.adminsAt || 0) > (local.adminsAt || 0)) n++;
    return n;
  }
  function mergeGroup(local, inc) {
    if (!local) return inc;
    if ((inc.metaAt || 0) > (local.metaAt || 0)) { local.name = inc.name; local.emoji = inc.emoji; local.metaAt = inc.metaAt; }
    if ((inc.adminsAt || 0) > (local.adminsAt || 0)) { local.admins = inc.admins || []; local.adminsAt = inc.adminsAt; }
    for (const key of ['members', 'expenses', 'payments']) {
      const idx = new Map(local[key].map((x, i) => [x.id, i]));
      for (const it of inc[key]) {
        if (!idx.has(it.id)) { local[key].push(it); idx.set(it.id, local[key].length - 1); }
        else {
          const i = idx.get(it.id);
          if ((it.updatedAt || 0) > (local[key][i].updatedAt || 0)) {
            // A tombstone carries no body; keep the old body around in case it is undeleted later.
            local[key][i] = it.deleted ? { ...local[key][i], deleted: true, updatedAt: it.updatedAt } : it;
          }
        }
      }
    }
    if (!Array.isArray(local.log)) local.log = [];
    const seen = new Set(local.log.map((l) => l.id));
    (inc.log || []).forEach((l) => { if (!seen.has(l.id)) { local.log.push(l); seen.add(l.id); } });
    local.log.sort((a, b) => a.at - b.at);
    return local;
  }
  const newLogCount = (local, inc) => {
    if (!local) return (inc.log || []).length;
    const seen = new Set((local.log || []).map((l) => l.id));
    return (inc.log || []).filter((l) => !seen.has(l.id)).length;
  };

  function b64urlEncode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(str) {
    const s = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '==='.slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function encodeGroup(g) {
    const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, g: slimGroup(g) }));
    if (typeof CompressionStream === 'function') {
      try {
        const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
        return 'z' + b64urlEncode(new Uint8Array(buf));
      } catch (e) { /* use plain */ }
    }
    return 'j' + b64urlEncode(bytes);
  }
  async function decodeGroup(code) {
    code = String(code || '').trim();
    const m = code.match(/[#&?]join=([A-Za-z0-9_-]+)/);
    if (m) code = m[1];
    if (!/^[zj][A-Za-z0-9_-]+$/.test(code)) throw new Error('That doesn’t look like a Split It Pal link.');
    let bytes = b64urlDecode(code.slice(1));
    if (code[0] === 'z') {
      if (typeof DecompressionStream !== 'function') throw new Error('This browser is too old to open the link. Update it and try again.');
      bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return sanitizeGroup(data && data.g);
  }
  const baseUrl = () => location.origin + location.pathname;
  const shareUrl = async (g) => (API_ON ? `${baseUrl()}#trip=${g.id}` : `${baseUrl()}#join=${await encodeGroup(g)}`);
  const linkCache = {};
  let linkSeq = 0;
  function refreshLink(g) {
    const seq = ++linkSeq;
    shareUrl(g).then((u) => { if (seq === linkSeq) linkCache[g.id] = u; }).catch(() => {});
  }

  // --------------------------------------------------------------- UPI & text
  const UPI_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,63}$/;
  const asciiOnly = (s) => String(s).replace(/[^\x20-\x7E]/g, '').trim();
  function upiLink(to, paise, g) {
    const params = [
      `pa=${to.upi}`,
      `pn=${encodeURIComponent(asciiOnly(to.name) || 'Friend')}`,
      `am=${(paise / 100).toFixed(2)}`,
      'cu=INR',
      `tn=${encodeURIComponent((asciiOnly(g.name) || 'Trip').slice(0, 30) + ' split')}`,
    ];
    return `upi://pay?${params.join('&')}`;
  }
  const waLink = (text, phone) => {
    const p = String(phone || '').replace(/\D/g, '');
    const intl = p.length === 10 ? '91' + p : p;
    return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  };
  function summaryText(g, link) {
    const ms = members(g);
    const exps = live(g.expenses);
    const total = totalSpend(g);
    const paidBy = {}, share = {};
    exps.forEach((e) => {
      Object.entries(e.paid).forEach(([k, v]) => (paidBy[k] = (paidBy[k] || 0) + v));
      Object.entries(e.owed).forEach(([k, v]) => (share[k] = (share[k] || 0) + v));
    });
    const lines = [`*${g.emoji} ${g.name}*`, `Total spent: ${fmt(total)} across ${exps.length} expense${exps.length === 1 ? '' : 's'}`, ''];
    lines.push('*Who paid what*');
    ms.forEach((m) => lines.push(`${m.name}: paid ${fmt(paidBy[m.id] || 0)}, share ${fmt(share[m.id] || 0)}`));
    const tr = transfersFor(g);
    lines.push('', '*To settle up*');
    if (!tr.length) lines.push('Everyone is settled up 🎉');
    tr.forEach((t) => {
      const to = member(g, t.to) || {};
      lines.push(`${nameOf(g, t.from)} → ${nameOf(g, t.to)}: ${fmt(t.amount)}${to.upi ? ` (UPI: ${to.upi})` : ''}`);
    });
    if (link) lines.push('', `Open the trip: ${link}`);
    return lines.join('\n');
  }

  // ------------------------------------------------------------------- icons
  const svg = (d, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    receipt: (s) => svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5M9.5 16h3"/>', s),
    swap: (s) => svg('<path d="M4 8h14l-4-4M20 16H6l4 4"/>', s),
    chart: (s) => svg('<path d="M4 20h16M7 20v-7M12 20V5M17 20v-10"/>', s),
    people: (s) => svg('<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.8-3.3 3-5.2 5.5-5.2s4.7 1.9 5.5 5.2"/><circle cx="17" cy="9" r="2.5"/><path d="M15.6 14.3c2.3.3 3.9 2 4.6 5"/>', s),
    share: (s) => svg('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>', s),
    plus: (s) => svg('<path d="M12 5v14M5 12h14"/>', s),
    down: (s) => svg('<path d="M6 9l6 6 6-6"/>', s),
    close: (s) => svg('<path d="M6 6l12 12M18 6L6 18"/>', s),
    search: (s) => svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', s),
    chat: (s) => svg('<path d="M4 18.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8z"/>', s),
    copy: (s) => svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', s),
    qr: (s) => svg('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>', s),
    check: (s) => svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', s),
    download: (s) => svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', s),
    clock: (s) => svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', s),
    user: (s) => svg('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1-3.8 3.9-6 7.5-6s6.5 2.2 7.5 6"/>', s),
    next: (s) => svg('<path d="M9 6l6 6-6 6"/>', s),
    pencil: (s) => svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', s),
    upload: (s) => svg('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>', s),
    link: (s) => svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', s),
    exit: (s) => svg('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>', s),
  };
  function avatarHTML(name, pic, size = '') {
    return `<span class="avatar ${size}" aria-hidden="true"><span>${esc(initials(name || '?'))}</span>${pic ? `<img src="${esc(pic)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : ''}</span>`;
  }
  const brandMark = (cls = 'brand-mark') => `<svg class="${cls}" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="120" fill="#1C2147"/><g transform="rotate(-32 256 256)"><path d="M126 242a130 130 0 0 1 260 0z" fill="#F2A900"/><path d="M126 270a130 130 0 0 0 260 0z" fill="#FBFCFE"/></g></svg>`;

  // -------------------------------------------------------------------- toast
  let toastTimer;
  function toast(msg, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    if (action) el.querySelector('button').onclick = () => { hideToast(); action.fn(); };
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 6500 : 2800);
  }
  function hideToast() { $('#toast').classList.remove('show'); }

  // ------------------------------------------------------------------- sheets
  const sheetStack = [];
  let sheetSeq = 0;
  function openSheet({ title, body, foot = '', onMount, replace = false, wide = false }) {
    const id = `sheet-${++sheetSeq}`;
    const inner = `
      <div class="sheet-head"><h2 id="${id}-t">${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${I.close()}</button></div>
      <div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
    let wrap;
    if (replace && sheetStack.length) {
      wrap = sheetStack[sheetStack.length - 1];
      wrap.setAttribute('aria-labelledby', `${id}-t`);
      $('.sheet', wrap).innerHTML = inner;
    } else {
      wrap = document.createElement('div');
      wrap.className = 'sheet-wrap';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-labelledby', `${id}-t`);
      wrap.innerHTML = `<div class="sheet-backdrop" data-close></div><div class="sheet${wide ? ' wide' : ''}">${inner}</div>`;
      wrap._returnFocus = document.activeElement;
      $('#sheets').appendChild(wrap);
      sheetStack.push(wrap);
      document.body.classList.add('locked');
      try { history.pushState({ sheet: sheetStack.length }, ''); } catch (e) { /* ignore */ }
    }
    if (onMount) onMount(wrap);
    const auto = $('[autofocus]', wrap);
    if (auto) auto.focus({ preventScroll: true });
    else $('.sheet-head .icon-btn', wrap).focus({ preventScroll: true });
    return wrap;
  }
  function removeTopSheet() {
    const wrap = sheetStack.pop();
    if (!wrap) return;
    wrap.remove();
    if (!sheetStack.length) document.body.classList.remove('locked');
    if (wrap._returnFocus && document.contains(wrap._returnFocus)) wrap._returnFocus.focus({ preventScroll: true });
  }
  let pendingClose = 0;
  function closeSheet() {
    if (sheetStack.length - pendingClose <= 0) return;
    if (history.state && history.state.sheet) { pendingClose++; history.back(); }
    else removeTopSheet();
  }
  function closeAllSheets() {
    const n = sheetStack.length - pendingClose;
    while (sheetStack.length) removeTopSheet();
    if (n > 0 && history.state && history.state.sheet) { ignorePops += 1; history.go(-n); }
  }
  let ignorePops = 0;
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) { ignorePops--; return; }
    if (pendingClose > 0) pendingClose--;
    if (sheetStack.length) removeTopSheet();
  });
  if (history.state && history.state.sheet) history.replaceState(null, '');
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetStack.length) { e.preventDefault(); closeSheet(); }
  });

  // ------------------------------------------------------------------ helpers
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const slug = (s) => (asciiOnly(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip');
  function qrSvg(text) {
    if (typeof window.qrcode !== 'function') return '<p class="hint">QR code could not load. Use the link instead.</p>';
    try {
      const q = window.qrcode(0, text.length > 600 ? 'L' : 'M');
      q.addData(text, 'Byte');
      q.make();
      return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) {
      return '<p class="hint">This is too long for a QR code. Share the link instead.</p>';
    }
  }

  // ------------------------------------------------------------------- render
  const ui = { tab: 'expenses', search: '', cat: 'all', logKind: 'all', logWho: 'all' };
  const app = $('#app');

  function applyTheme() {
    const t = state.settings.theme;
    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
  }

  function render() {
    applyTheme();
    if (state.current && !state.groups[state.current]) state.current = null;
    if (!state.current && state.order.length) state.current = state.order.find((id) => state.groups[id]) || null;
    if (needsSignIn()) {
      app.innerHTML = renderGate();
      document.title = `Sign in · ${APP_NAME}`;
      renderGoogleButtons(app);
      return;
    }
    const g = G();
    if (!g) {
      app.innerHTML = renderWelcome();
      bindTripForm($('.tripform', app), true, ({ name, emoji, names }) => {
        newGroup(name, emoji, names);
        const g2 = G();
        state.me[g2.id] = g2.members[0].id;
        logEvent(g2, 'trip.create', '', { t: name, n: names.length });
        if (state.account) linkGoogle(g2, g2.members[0].id);
        save();
        ui.tab = 'expenses';
        render();
        toast(`${g2.name} is ready. Add your first expense.`);
      });
      document.title = `${APP_NAME} · trip expenses, sorted`;
      renderGoogleButtons(app);
      return;
    }
    document.title = `${g.name} · ${APP_NAME}`;
    if (!['expenses', 'balances', 'activity', 'group'].includes(ui.tab)) ui.tab = 'expenses';
    const tabs = [
      ['expenses', 'Expenses', I.receipt],
      ['balances', 'Settle up', I.swap],
      ['activity', 'Activity', I.clock],
      ['group', 'Group', I.people],
    ];
    const ms = members(g);
    app.innerHTML = `
      <aside class="rail" aria-label="Trips and sections">
        <div class="brand">${brandMark()}<span class="brand-name">${APP_NAME}</span></div>
        <nav class="rail-section" aria-label="Sections">
          ${tabs.map(([id, label, ic]) => `<button type="button" class="rail-item" data-act="tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${ic(20)}<span class="ri-text">${label}</span></button>`).join('')}
        </nav>
        <div class="rail-section">
          <p class="rail-label">Your trips</p>
          ${state.order.filter((id) => state.groups[id]).map((id) => {
            const t = state.groups[id];
            return `<button type="button" class="rail-item" data-act="select-trip" data-id="${id}" ${id === g.id ? 'aria-current="true"' : ''}><span class="ri-emoji">${esc(t.emoji)}</span><span class="ri-text">${esc(t.name)}</span><span class="ri-meta">${fmt(totalSpend(t))}</span></button>`;
          }).join('')}
          <button type="button" class="rail-item" data-act="new-trip">${I.plus(20)}<span class="ri-text">New trip</span></button>
        </div>
        <div class="rail-section rail-account">
          <button type="button" class="rail-item" data-act="account">${state.account ? avatarHTML(state.account.name, state.account.picture, 'sm') : I.user(20)}<span class="ri-text">${state.account ? esc(state.account.name) : GOOGLE_ON ? 'Sign in with Google' : 'Account'}</span></button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button type="button" class="trip-switch" data-act="switch-trip" aria-label="Switch trip. Current: ${esc(g.name)}">
            <span class="t-emoji" aria-hidden="true">${esc(g.emoji)}</span>
            <span class="t-text"><span class="t-name">${esc(g.name)}</span><span class="t-sub">${ms.length} ${ms.length === 1 ? 'person' : 'people'}<span data-sync>${syncLabel() ? `, ${syncLabel()}` : ''}</span></span></span>
            ${I.down(18)}
          </button>
          ${ms.length >= 2 ? `<button type="button" class="btn marigold top-add" data-act="add-expense">${I.plus(18)}Add expense</button>` : ''}
          <button type="button" class="icon-btn" data-act="share-trip" aria-label="Share trip with friends" title="Share trip">${I.share()}</button>
          <button type="button" class="icon-btn acct-btn" data-act="account" aria-label="${state.account ? `Account, signed in as ${esc(state.account.name)}` : 'Sign in'}" title="${state.account ? esc(state.account.email) : 'Sign in with Google'}">${state.account ? avatarHTML(state.account.name, state.account.picture, 'sm') : I.user()}</button>
        </header>
        <main class="view" id="view">${renderTab(g)}</main>
      </div>
      <nav class="tabbar" aria-label="Sections">
        ${tabs.map(([id, label, ic]) => `<button type="button" data-act="tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${ic(22)}<span>${label}</span></button>`).join('')}
      </nav>
      ${ui.tab === 'expenses' && ms.length >= 2 ? `<button type="button" class="fab" data-act="add-expense">${I.plus(20)}Add expense</button>` : ''}`;
    document.body.classList.toggle('has-fab', ui.tab === 'expenses' && ms.length >= 2);
    bindView(g);
    refreshLink(g);
    renderGoogleButtons(app);
  }

  function renderTab(g) {
    if (ui.tab === 'balances') return renderBalances(g);
    if (ui.tab === 'group') return renderGroupTab(g);
    if (ui.tab === 'activity') return renderActivity(g);
    return renderExpenses(g);
  }

  function renderWelcome() {
    return `
      <div class="welcome">
        <div class="brand">${brandMark()}<span class="brand-name">${APP_NAME}</span></div>
        <h1>Trip ka hisaab, sorted.</h1>
        <p class="lede">Note who paid for what, split it any way you like, and settle up over UPI. Works offline.</p>
        ${GOOGLE_ON || state.account ? `<div class="welcome-acct"><p class="hint">${state.account ? 'Signed in' : 'Sign in so your group sees who added what. Optional.'}</p><div data-account-slot>${accountSlotHTML()}</div></div>` : ''}
        <div class="card">${tripFormHTML({ withMembers: true })}</div>
        <div class="alt">
          <p>Got a trip link from a friend? Just open it and the trip appears here.</p>
          <div class="btn-row"><button type="button" class="btn small" data-act="import-link">Paste a trip link</button><button type="button" class="btn small" data-act="restore">Restore a backup</button></div>
        </div>
      </div>`;
  }

  function tripFormHTML(opts = {}) {
    const emoji = opts.emoji || TRIP_EMOJI[0];
    return `<form class="tripform" novalidate>
      <label class="field"><span>Trip name</span><input name="name" maxlength="40" placeholder="Goa trip" value="${esc(opts.name || '')}" autocomplete="off" ${opts.withMembers ? '' : 'autofocus'}></label>
      <div class="field"><span id="emoji-l">Emoji</span><div class="chips wrap" role="radiogroup" aria-labelledby="emoji-l">${TRIP_EMOJI.map((e) => `<button type="button" class="chip emoji" data-emoji="${e}" role="radio" aria-checked="${e === emoji}">${e}</button>`).join('')}</div></div>
      ${opts.withMembers ? `
        <label class="field"><span>Your name</span><input name="me" maxlength="30" placeholder="Your name" autocomplete="given-name"></label>
        <div class="field"><span>Friends on this trip</span>
          <div class="adder"><input name="friend" maxlength="200" placeholder="Name, or several with commas" enterkeyhint="enter" autocomplete="off" aria-label="Friend's name"><button type="button" class="btn" data-add-friend>Add</button></div>
          <div class="chips wrap" data-friends style="margin-top:8px"></div>
          <p class="hint">You can add more people later.</p>
        </div>` : ''}
      <p class="form-error" data-error role="alert"></p>
      <button type="submit" class="btn primary block">${esc(opts.submit || 'Start trip')}</button>
    </form>`;
  }

  function bindTripForm(form, withMembers, onSubmit) {
    let emoji = $('[data-emoji][aria-checked="true"]', form)?.dataset.emoji || TRIP_EMOJI[0];
    const friends = [];
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-emoji]');
      if (b) {
        emoji = b.dataset.emoji;
        $$('[data-emoji]', form).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      }
      const rm = e.target.closest('[data-rm]');
      if (rm) { friends.splice(Number(rm.dataset.rm), 1); drawFriends(); }
      if (e.target.closest('[data-add-friend]')) addFriends();
    });
    function drawFriends() {
      const box = $('[data-friends]', form);
      if (box) box.innerHTML = friends.map((f, i) => `<button type="button" class="chip" data-rm="${i}" aria-label="Remove ${esc(f)}">${esc(f)}<span class="x" aria-hidden="true">×</span></button>`).join('');
    }
    function addFriends() {
      const inp = form.elements.friend;
      if (!inp) return;
      inp.value.split(/[,\n]/).map((s) => s.trim().slice(0, 30)).filter(Boolean).forEach((n) => {
        if (!friends.some((f) => f.toLowerCase() === n.toLowerCase())) friends.push(n);
      });
      inp.value = '';
      drawFriends();
      inp.focus();
    }
    if (form.elements.friend) {
      form.elements.friend.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addFriends(); }
      });
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('[data-error]', form);
      const name = form.elements.name.value.trim() || 'Goa trip';
      if (!withMembers) return onSubmit({ name, emoji });
      if (form.elements.friend.value.trim()) addFriends();
      const me = form.elements.me.value.trim().slice(0, 30);
      if (!me) { err.textContent = 'Add your name so we know who “you” are.'; form.elements.me.focus(); return; }
      const names = [me, ...friends.filter((f) => f.toLowerCase() !== me.toLowerCase())];
      onSubmit({ name, emoji, names });
    });
  }

  // --- Expenses tab
  function youLine(g, e) {
    const me = meOf(g);
    if (!me) return '';
    const paid = (e.paid || {})[me] || 0, owed = (e.owed || {})[me] || 0;
    if (!paid && !owed) return '<span class="entry-me">not involved</span>';
    const d = paid - owed;
    if (d > 0) return `<span class="entry-me get">you lent ${fmt(d)}</span>`;
    if (d < 0) return `<span class="entry-me owe">you borrowed ${fmt(-d)}</span>`;
    return '<span class="entry-me">your own</span>';
  }
  function payersText(g, e) {
    const ids = Object.keys(e.paid || {});
    const n = Object.keys(e.owed || {}).length;
    const who = ids.length === 1 ? youOr(g, ids[0]) : `${ids.length} people`;
    return `${who} paid for ${n === 1 ? (Object.keys(e.owed)[0] === ids[0] ? 'themselves' : nameOf(g, Object.keys(e.owed)[0])) : n}`;
  }


  function renderExpenses(g) {
    const ms = members(g);
    const me = meOf(g);
    const net = balances(g);
    const exps = live(g.expenses);
    const total = totalSpend(g);
    let you = '';
    if (me) {
      const v = net[me] || 0;
      you = `<div class="s-you">
        <p class="${v > 0 ? 'get' : v < 0 ? 'owe' : ''}">${v > 0 ? `You get back <b>${fmt(v)}</b>` : v < 0 ? `You owe <b>${fmt(-v)}</b>` : 'You’re all settled up'}</p>
        ${v ? '<button type="button" class="btn small" data-act="tab" data-tab="balances">Settle up</button>' : ''}
      </div>`;
    } else if (ms.length) {
      const claimable = ms.filter((m) => !m.gEmail || !state.account || m.gEmail.toLowerCase() === myEmail());
      you = `<div class="s-you whoami"><p>Which one is you?</p>
        <div class="chips wrap">${claimable.map((m) => `<button type="button" class="chip" data-act="set-me" data-id="${m.id}">${esc(m.name)}</button>`).join('')}
        ${state.account ? '<button type="button" class="chip" data-act="add-me">I’m not on the list</button>' : ''}</div></div>`;
    }
    const summary = `<section class="summary" aria-label="Trip summary">
      <div class="s-row">
        <div><p class="s-label">Total spent</p><p class="s-total">${fmt(total)}</p></div>
        ${exps.length ? `<button type="button" class="s-link" data-act="stats">${I.chart(18)}<span>Breakdown</span></button>` : ''}
      </div>
      ${you}
    </section>`;
    if (ms.length < 2) {
      return summary + `<div class="empty"><h3>Add your friends</h3><p>You need at least two people to split.</p><button type="button" class="btn primary" data-act="add-member">${I.plus(18)}Add a person</button></div>`;
    }
    const count = exps.length + live(g.payments).length;
    if (!count) {
      return summary + `<div class="empty"><h3>No expenses yet</h3><p>Tap <b>Add expense</b> below. Everyone’s share is worked out for you.</p></div>`;
    }
    const search = count > 5 ? `<label class="search"><span class="sr-only">Search expenses</span>${I.search(18)}<input type="search" id="q" placeholder="Search" value="${esc(ui.search)}" autocomplete="off" enterkeyhint="search"></label>` : '';
    return summary + search + `<div id="ledger">${renderLedger(g)}</div>`;
  }

  function renderLedger(g) {
    const q = ui.search.trim().toLowerCase();
    const items = [];
    for (const e of live(g.expenses)) {
      if (ui.cat !== 'all' && e.cat !== ui.cat) continue;
      if (q) {
        const hay = [e.desc, e.notes, CAT[e.cat]?.label, ...Object.keys(e.paid).map((id) => nameOf(g, id))].join(' ').toLowerCase();
        if (!hay.includes(q)) continue;
      }
      items.push({ kind: 'e', date: e.date, at: e.createdAt || 0, x: e });
    }
    if (ui.cat === 'all') {
      for (const p of live(g.payments)) {
        if (q && ![nameOf(g, p.from), nameOf(g, p.to), p.note, p.ref, 'payment settle upi'].join(' ').toLowerCase().includes(q)) continue;
        items.push({ kind: 'p', date: p.date, at: p.createdAt || 0, x: p });
      }
    }
    if (!items.length) return `<div class="empty"><h3>Nothing matches</h3><p>Try another word or clear the filter.</p><button type="button" class="btn" data-act="clear-filters">Clear search</button></div>`;
    items.sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
    let html = '<div class="ledger">';
    let cur = null;
    const dayTotals = {};
    items.forEach((it) => { if (it.kind === 'e') dayTotals[it.date] = (dayTotals[it.date] || 0) + it.x.amount; });
    for (const it of items) {
      if (it.date !== cur) {
        cur = it.date;
        html += `<h3 class="ledger-date">${esc(dateLabel(cur))}${dayTotals[cur] ? `<span class="day-total">${fmt(dayTotals[cur])}</span>` : ''}</h3>`;
      }
      if (it.kind === 'e') {
        const e = it.x;
        const c = CAT[e.cat] || CAT.other;
        html += `<button type="button" class="entry" data-act="open-expense" data-id="${e.id}">
          <span class="entry-cat" aria-hidden="true">${c.emoji}</span>
          <span class="entry-main"><span class="entry-title">${esc(e.desc || c.label)}</span><span class="entry-sub">${esc(payersText(g, e))}</span></span>
          <span class="entry-amt"><span class="amt">${fmt(e.amount)}</span>${youLine(g, e)}</span>
        </button>`;
      } else {
        const p = it.x;
        html += `<button type="button" class="entry payment" data-act="open-payment" data-id="${p.id}">
          <span class="entry-cat" aria-hidden="true">💸</span>
          <span class="entry-main"><span class="entry-title">${esc(youOr(g, p.from))} paid ${esc(youOr(g, p.to, 'you'))}</span><span class="entry-sub">${esc(p.ref ? `UPI ref ${p.ref}` : p.note || 'Settle-up payment')}</span></span>
          <span class="entry-amt"><span class="amt">${fmt(p.amount)}</span></span>
        </button>`;
      }
    }
    return html + '</div>';
  }

  // --- Balances tab

  function renderBalances(g) {
    const ms = members(g);
    const net = balances(g);
    const tr = simplify(net);
    const me = meOf(g);
    const cards = tr.length
      ? tr.map((t) => {
          const to = member(g, t.to) || {};
          const data = `data-from="${t.from}" data-to="${t.to}" data-amt="${t.amount}"`;
          return `<div class="transfer">
            <div class="t-top"><p class="t-who"><b>${esc(youOr(g, t.from))}</b> ${t.from === me ? 'pay' : 'pays'} <b>${esc(youOr(g, t.to, 'you'))}</b></p><span class="t-amt">${fmt(t.amount)}</span></div>
            <div class="t-actions">
              ${to.upi ? `<button type="button" class="btn primary" data-act="upi" ${data}>Pay via UPI</button>` : ''}
              <button type="button" class="btn" data-act="settle" ${data}>Mark paid</button>
              <button type="button" class="icon-btn bordered" data-act="remind" ${data} aria-label="Remind ${esc(nameOf(g, t.from))} on WhatsApp" title="Remind on WhatsApp">${I.chat(20)}</button>
            </div>
            ${to.upi ? '' : `<p class="t-note">${t.to === me ? 'Add your UPI ID so friends can pay you in one tap.' : `No UPI ID for ${esc(to.name || '')} yet.`}${canEditMember(g, t.to) ? ` <button type="button" class="linkish" data-act="edit-member" data-id="${t.to}">Add${t.to === me ? '' : ' it'}</button>` : ''}</p>`}
          </div>`;
        }).join('')
      : `<div class="settled"><div class="e-art">🎉</div><h3>All settled up</h3><p>Nobody owes anybody.</p></div>`;
    const maxAbs = Math.max(1, ...ms.map((m) => Math.abs(net[m.id] || 0)));
    const nets = ms.map((m) => {
      const v = net[m.id] || 0;
      const label = v > 0 ? `gets back ${fmt(v)}` : v < 0 ? `owes ${fmt(-v)}` : 'settled';
      return `<button type="button" class="net-row" data-act="open-person" data-id="${m.id}" aria-label="${esc(m.name)} ${label}">
        <span class="net-name">${esc(m.name)}${m.id === me ? ' <span class="tag">You</span>' : ''}<small class="${v > 0 ? 'tone-get' : v < 0 ? 'tone-owe' : ''}">${label}</small></span>
        <span class="net-track">${v ? `<span class="net-bar ${v > 0 ? 'get' : 'owe'}" style="width:${(Math.abs(v) / maxAbs) * 48}%"></span>` : ''}</span>
      </button>`;
    }).join('');
    return `
      <section class="section">
        <div class="section-head"><h2>Who pays whom</h2></div>
        <div class="panel">${cards}</div>
        <div class="btn-row quiet">
          <button type="button" class="btn small ghost" data-act="settle">${I.plus(16)}Record a payment</button>
          <button type="button" class="btn small ghost" data-act="wa-summary">${I.chat(16)}Share summary</button>
        </div>
      </section>
      <section class="section">
        <div class="section-head"><h2>Balances</h2></div>
        <div class="panel">${nets}</div>
      </section>`;
  }

  // --- Stats (opened as a sheet from the summary card)
  function openStats() {
    const g = G();
    openSheet({ title: 'Breakdown', body: renderStats(g) });
  }
  function renderStats(g) {
    const exps = live(g.expenses);
    const ms = members(g);
    if (!exps.length) return '<div class="empty"><h3>No numbers yet</h3><p>Add a few expenses first.</p></div>';
    const total = totalSpend(g);
    const byCat = {}, byDay = {}, paid = {}, share = {};
    exps.forEach((e) => {
      byCat[e.cat] = (byCat[e.cat] || 0) + e.amount;
      byDay[e.date] = (byDay[e.date] || 0) + e.amount;
      Object.entries(e.paid).forEach(([k, v]) => (paid[k] = (paid[k] || 0) + v));
      Object.entries(e.owed).forEach(([k, v]) => (share[k] = (share[k] || 0) + v));
    });
    const days = Object.keys(byDay).sort();
    const biggest = exps.reduce((a, b) => (b.amount > a.amount ? b : a));
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const maxCat = cats[0][1];
    const catBars = cats.map(([id, v]) => {
      const c = CAT[id] || CAT.other;
      const pct = Math.round((v / total) * 100);
      return `<div class="bar-item" data-tip="${esc(c.label)}: ${fmt(v)}, ${pct}% of spend">
        <span class="b-label">${c.emoji} ${esc(c.label)}</span><span class="b-value">${fmt(v)}<small>${pct}%</small></span>
        <span class="b-track"><span class="b-fill" style="width:${(v / maxCat) * 100}%"></span></span>
      </div>`;
    }).join('');
    const maxPerson = Math.max(1, ...ms.map((m) => Math.max(paid[m.id] || 0, share[m.id] || 0)));
    const personBars = ms.map((m) => {
      const p = paid[m.id] || 0, s = share[m.id] || 0;
      return `<div class="bar-item pair" data-tip="${esc(m.name)}: paid ${fmt(p)}, share ${fmt(s)}">
        <span class="b-label">${esc(m.name)}</span><span class="b-value">${fmt(p)}<small>of ${fmt(s)}</small></span>
        <span class="b-track"><span class="b-fill" style="width:${(p / maxPerson) * 100}%"></span><span class="b-fill s2" style="width:${(s / maxPerson) * 100}%"></span></span>
      </div>`;
    }).join('');
    const maxDay = Math.max(...days.map((d) => byDay[d]));
    const dayBars = days.slice().reverse().map((d) => `<div class="bar-item" data-tip="${esc(dateLabel(d))}: ${fmt(byDay[d])}">
        <span class="b-label">${esc(dateLabel(d))}</span><span class="b-value">${fmt(byDay[d])}</span>
        <span class="b-track"><span class="b-fill" style="width:${(byDay[d] / maxDay) * 100}%"></span></span>
      </div>`).join('');
    return `
      <div class="stat-strip">
        <div class="stat"><p class="st-label">Total spend</p><p class="st-value">${fmt(total)}</p><p class="st-sub">${exps.length} expenses</p></div>
        <div class="stat"><p class="st-label">Per person</p><p class="st-value">${fmt(Math.round(total / Math.max(1, ms.length)))}</p><p class="st-sub">${ms.length} people</p></div>
        <div class="stat"><p class="st-label">Per day</p><p class="st-value">${fmt(Math.round(total / days.length))}</p><p class="st-sub">${days.length} day${days.length === 1 ? '' : 's'}</p></div>
      </div>
      <section class="section">
        <div class="section-head"><h2>Where the money went</h2></div>
        <div class="panel"><div class="bars">${catBars}</div></div>
        <p class="hint" style="margin-top:8px">Biggest single spend: ${esc(biggest.desc || CAT[biggest.cat].label)}, ${fmt(biggest.amount)}</p>
      </section>
      <section class="section">
        <div class="section-head"><h2>Paid vs fair share</h2>
          <div class="legend"><span><i style="background:var(--chart-1)"></i>Paid</span><span><i style="background:var(--chart-2)"></i>Share</span></div></div>
        <div class="panel"><div class="bars">${personBars}</div></div>
      </section>
      <section class="section">
        <div class="section-head"><h2>Spend by day</h2></div>
        <div class="panel"><div class="bars">${dayBars}</div></div>
      </section>`;
  }

  // --- Group tab

  function renderGroupTab(g) {
    const ms = members(g);
    const me = meOf(g);
    const t = state.settings.theme;
    const admins = adminEmails(g);
    const row = (act, icon, label, extra = '', cls = '') => `<button type="button" class="menu-row ${cls}" data-act="${act}" ${extra}>${icon}<span>${label}</span></button>`;
    const install = deferredInstall ? row('install', I.download(20), 'Install app') : '';
    return `
      <section class="section">
        <div class="section-head"><h2>People</h2><button type="button" class="btn small" data-act="add-member">${I.plus(18)}Add</button></div>
        <div class="panel">
          ${ms.map((m) => `<button type="button" class="row" data-act="open-person" data-id="${m.id}">
            ${avatarHTML(m.name, m.gPic)}
            <span class="r-main">
              <span class="r-title"><span class="r-name">${esc(m.name)}</span>${m.id === me ? '<span class="tag">You</span>' : ''}${GOOGLE_ON && m.gEmail && admins.includes(m.gEmail.toLowerCase()) ? '<span class="tag soft">Admin</span>' : ''}</span>
              <span class="r-sub">${m.upi ? esc(m.upi) : 'No UPI ID'}</span>
            </span>
            <span class="r-end" aria-hidden="true">${I.next(18)}</span>
          </button>`).join('') || '<p class="hint" style="padding:14px 0">No one here yet.</p>'}
        </div>
      </section>
      <section class="section">
        <button type="button" class="btn primary block" data-act="share-trip">${I.share(18)}Invite friends</button>
        <p class="hint center" style="margin-top:8px">${API_ON ? 'They sign in with Google and see every change live.' : 'Friends open the link to get a copy of this trip.'}</p>
      </section>
      <section class="section">
        <div class="menu">
          ${isAdmin(g) ? row('edit-trip', I.pencil(20), 'Rename trip') : ''}
          ${row('wa-summary', I.chat(20), 'Share summary on WhatsApp')}
          ${row('export-csv', I.download(20), 'Download spreadsheet')}
          ${row('backup', I.download(20), 'Download backup')}
          ${row('restore', I.upload(20), 'Restore a backup')}
          ${API_ON ? '' : row('import-link', I.link(20), 'Open a friend’s link')}
          ${install}
          ${row('new-trip', I.plus(20), 'Start a new trip')}
          ${row('delete-trip', I.exit(20), API_ON ? 'Leave this trip' : 'Delete this trip', '', 'danger')}
        </div>
      </section>
      <section class="section">
        <div class="seg" role="group" aria-label="Theme">
          ${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button type="button" data-act="set-theme" data-v="${v}" aria-pressed="${t === v}">${l}</button>`).join('')}
        </div>
        <p class="hint center" style="margin-top:12px">${API_ON ? 'Saved to the cloud and on this phone.' : 'Saved on this phone only. Download a backup now and then.'}</p>
      </section>`;
  }

  function bindView(g) {
    const q = $('#q');
    if (q) {
      q.addEventListener('input', () => {
        ui.search = q.value;
        $('#ledger').innerHTML = renderLedger(g);
      });
    }
    const who = $('[data-act-change="log-who"]');
    if (who) who.addEventListener('change', () => { ui.logWho = who.value; render(); });
    const sel = $('[data-act-change="set-me"]');
    if (sel) {
      sel.addEventListener('change', () => {
        if (sel.value) state.me[g.id] = sel.value;
        else delete state.me[g.id];
        save();
        render();
      });
    }
  }

  // ------------------------------------------------------------ expense form
  function openExpenseForm(existing, { replace = false } = {}) {
    const g = G();
    const ms = members(g);
    if (ms.length < 2) { openMemberForm(null); toast('Add at least two people to split expenses.'); return; }
    const me = meOf(g);
    const blankVals = () => ({
      equal: Object.fromEntries(ms.map((m) => [m.id, true])),
      exact: {},
      percent: {},
      shares: Object.fromEntries(ms.map((m) => [m.id, '1'])),
    });
    const f = {
      amount: '', desc: '', cat: 'food', catTouched: false, date: todayISO(), notes: '',
      payMode: 'single', payer: me || ms[0].id, paidVals: {}, splitType: 'equal', vals: blankVals(),
    };
    if (existing) {
      const payers = Object.keys(existing.paid);
      Object.assign(f, {
        amount: rupeesStr(existing.amount), desc: existing.desc, cat: existing.cat, catTouched: true,
        date: existing.date, notes: existing.notes || '',
        payMode: payers.length > 1 ? 'multi' : 'single', payer: payers[0] || f.payer,
        paidVals: Object.fromEntries(payers.map((id) => [id, rupeesStr(existing.paid[id])])),
        splitType: existing.split.type,
      });
      const v = existing.split.values || {};
      if (f.splitType === 'equal') f.vals.equal = Object.fromEntries(ms.map((m) => [m.id, !!v[m.id]]));
      else f.vals[f.splitType] = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, f.splitType === 'exact' ? rupeesStr(toPaise(x)) : String(x)]));
    }
    const amountPaise = () => { const v = evalAmount(f.amount); return isNaN(v) ? 0 : toPaise(v); };
    const splitValues = () => {
      const src = f.vals[f.splitType];
      const out = {};
      ms.forEach((m) => {
        out[m.id] = f.splitType === 'equal' ? (src[m.id] ? 1 : 0) : num(src[m.id]);
      });
      return out;
    };

    const body = `<form class="xform" novalidate>
      <label class="amount-field"><span class="rupee" aria-hidden="true">₹</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Amount in rupees" value="${esc(f.amount)}" autofocus></label>
      <p class="calc" data-calc aria-live="polite"></p>
      <label class="field"><span>For</span><input name="desc" maxlength="60" placeholder="Dinner, cab, hostel…" value="${esc(f.desc)}" autocomplete="off" enterkeyhint="done"></label>
      <fieldset class="field"><legend>Paid by</legend>
        <div class="chips wrap" data-payers role="radiogroup" aria-label="Paid by"></div>
        <div data-multi></div>
      </fieldset>
      <fieldset class="field"><legend>Split</legend>
        <div class="seg" role="tablist" aria-label="Split type">${SPLIT_TYPES.map((t) => `<button type="button" role="tab" data-split="${t.id}" aria-selected="${t.id === f.splitType}">${t.label}</button>`).join('')}</div>
        <div data-splitbox></div>
      </fieldset>
      <details class="more" ${existing && (existing.notes || existing.date !== todayISO()) ? 'open' : ''}>
        <summary><span>Category, date, note</span><span class="more-sum" data-more-sum></span></summary>
        <div class="field"><span id="cat-l">Category</span><div class="chips wrap" data-cats role="radiogroup" aria-labelledby="cat-l">${CATEGORIES.map((c) => `<button type="button" class="chip" role="radio" data-cat="${c.id}" aria-checked="${c.id === f.cat}">${c.emoji} ${c.label}</button>`).join('')}</div></div>
        <label class="field"><span>Date</span><input type="date" name="date" value="${esc(f.date)}" max="2100-12-31"></label>
        <label class="field"><span>Note <span class="opt">optional</span></span><textarea name="notes" rows="2" maxlength="300" placeholder="Anything to remember">${esc(f.notes)}</textarea></label>
      </details>
      <p class="form-error" data-error role="alert"></p>
    </form>`;
    const formId = `xform-${now()}`;

    openSheet({
      title: existing ? 'Edit expense' : 'Add expense',
      body: body.replace('<form class="xform"', `<form class="xform" id="${formId}"`),
      foot: `<button type="submit" form="${formId}" class="btn primary block">${existing ? 'Save changes' : 'Save expense'}</button>`,
      replace,
      onMount(wrap) {
        const form = $('form', wrap);
        const el = form.elements;
        const moreSum = () => {
          const c = CAT[f.cat] || CAT.other;
          const box = $('[data-more-sum]', form);
          if (box) box.textContent = `${c.emoji} ${c.label}, ${dateLabel(f.date)}${f.notes.trim() ? ', note' : ''}`;
        };
        form.addEventListener('input', moreSum);
        form.addEventListener('click', () => setTimeout(moreSum));
        setTimeout(moreSum);

        function drawPayers() {
          $('[data-payers]', form).innerHTML =
            ms.map((m) => `<button type="button" class="chip" role="radio" data-payer="${m.id}" aria-checked="${f.payMode === 'single' && f.payer === m.id}">${esc(m.id === me ? `${m.name} (you)` : m.name)}</button>`).join('') +
            `<button type="button" class="chip" role="radio" data-payer="__multi" aria-checked="${f.payMode === 'multi'}">Several people</button>`;
          const box = $('[data-multi]', form);
          if (f.payMode !== 'multi') { box.innerHTML = ''; return; }
          box.innerHTML = `<div class="split-list">${ms.map((m) => `<div class="split-row"><span class="sr-name">${esc(m.name)}</span>
            <span class="sr-input"><span class="sr-unit">₹</span><input data-paid="${m.id}" inputmode="decimal" placeholder="0" value="${esc(f.paidVals[m.id] || '')}" aria-label="${esc(m.name)} paid"></span></div>`).join('')}</div>
            <p class="split-status" data-paystatus></p>`;
          updatePayStatus();
        }
        function updatePayStatus() {
          const st = $('[data-paystatus]', form);
          if (!st) return;
          const amt = amountPaise();
          const sum = ms.reduce((a, m) => a + toPaise(num(f.paidVals[m.id])), 0);
          if (!amt) { st.textContent = 'Enter the total amount above.'; st.className = 'split-status'; return; }
          const left = amt - sum;
          st.textContent = left === 0 ? 'Adds up to the total.' : left > 0 ? `${fmt(left)} still to assign` : `${fmt(-left)} more than the total`;
          st.className = `split-status ${left === 0 ? 'ok' : 'bad'}`;
        }

        function drawSplit() {
          $$('[data-split]', form).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.split === f.splitType)));
          const box = $('[data-splitbox]', form);
          const t = f.splitType;
          const v = f.vals[t];
          let rows = '';
          if (t === 'equal') {
            rows = ms.map((m) => `<button type="button" class="split-row" role="checkbox" data-eq="${m.id}" aria-checked="${!!v[m.id]}">
              <span class="sr-name"><span class="box" aria-hidden="true"></span>${esc(m.name)}</span><span class="sr-amt" data-share="${m.id}"></span></button>`).join('');
            box.innerHTML = `<div class="mini-actions"><button type="button" class="btn small ghost" data-eqall="1">Everyone</button><button type="button" class="btn small ghost" data-eqall="0">No one</button></div><div class="split-list">${rows}</div><p class="split-status" data-status></p>`;
          } else if (t === 'shares') {
            rows = ms.map((m) => `<div class="split-row"><span class="sr-name">${esc(m.name)}<small data-share="${m.id}"></small></span>
              <span class="stepper"><button type="button" data-step="-1" data-id="${m.id}" aria-label="Fewer shares for ${esc(m.name)}">−</button><input data-val="${m.id}" inputmode="decimal" value="${esc(v[m.id] ?? '')}" placeholder="0" aria-label="Shares for ${esc(m.name)}"><button type="button" data-step="1" data-id="${m.id}" aria-label="More shares for ${esc(m.name)}">+</button></span></div>`).join('');
            box.innerHTML = `<p class="hint" style="margin-top:10px">Example: a couple counts as 2 shares, someone who skipped dinner 0.</p><div class="split-list">${rows}</div><p class="split-status" data-status></p>`;
          } else {
            const unit = t === 'percent' ? '%' : '₹';
            rows = ms.map((m) => `<div class="split-row"><span class="sr-name">${esc(m.name)}${t === 'percent' ? `<small data-share="${m.id}"></small>` : ''}</span>
              <span class="sr-input">${t === 'exact' ? `<span class="sr-unit">${unit}</span>` : ''}<input data-val="${m.id}" inputmode="decimal" value="${esc(v[m.id] ?? '')}" placeholder="0" aria-label="${esc(m.name)} ${t === 'percent' ? 'percent' : 'amount'}">${t === 'percent' ? `<span class="sr-unit">${unit}</span>` : ''}</span></div>`).join('');
            box.innerHTML = `<div class="mini-actions"><button type="button" class="btn small ghost" data-fill="1">${t === 'percent' ? 'Split 100% evenly' : 'Fill the rest evenly'}</button></div><div class="split-list">${rows}</div><p class="split-status" data-status></p>`;
          }
          updateSplit();
        }

        function updateSplit() {
          const amt = amountPaise();
          const res = computeOwed(amt, f.splitType, splitValues());
          $$('[data-share]', form).forEach((s) => {
            const id = s.dataset.share;
            const o = (res.owed || {})[id] || 0;
            s.textContent = amt && o ? fmt(o) : f.splitType === 'equal' ? '' : amt ? fmt(0) : '';
          });
          const st = $('[data-status]', form);
          if (st) {
            if (!amt) { st.textContent = 'Enter the amount to see each share.'; st.className = 'split-status'; }
            else if (res.error) { st.textContent = res.error; st.className = 'split-status bad'; }
            else {
              const n = Object.keys(res.owed).length;
              st.textContent = f.splitType === 'equal' ? `${fmt(Math.floor(amt / Math.max(1, n)))}${amt % n ? ' or so' : ''} each, ${n} ${n === 1 ? 'person' : 'people'}` : 'Adds up to the total.';
              st.className = 'split-status ok';
            }
          }
          const calc = $('[data-calc]', form);
          const raw = f.amount.trim();
          if (raw && isExpression(raw)) calc.textContent = amt ? `= ${fmt(amt)}` : 'Check the sum';
          else calc.textContent = raw && !amt && raw !== '0' ? 'Enter a number, like 450 or 450+320' : '';
          updatePayStatus();
        }

        drawPayers();
        drawSplit();

        form.addEventListener('input', (e) => {
          const t = e.target;
          if (t === el.amount) { f.amount = t.value; updateSplit(); }
          else if (t === el.desc) {
            f.desc = t.value;
            if (!f.catTouched) {
              const hit = KEYWORDS.find(([, re]) => re.test(t.value));
              const next = hit ? hit[0] : 'food';
              if (next !== f.cat) {
                f.cat = next;
                $$('[data-cat]', form).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cat === f.cat)));
              }
            }
          } else if (t === el.date) f.date = t.value;
          else if (t === el.notes) f.notes = t.value;
          else if (t.dataset.val) { f.vals[f.splitType][t.dataset.val] = t.value; updateSplit(); }
          else if (t.dataset.paid) { f.paidVals[t.dataset.paid] = t.value; updatePayStatus(); }
        });

        form.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b || !form.contains(b)) return;
          if (b.dataset.cat) {
            f.cat = b.dataset.cat;
            f.catTouched = true;
            $$('[data-cat]', form).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
          } else if (b.dataset.payer) {
            if (b.dataset.payer === '__multi') {
              f.payMode = 'multi';
              if (!Object.values(f.paidVals).some((x) => num(x))) f.paidVals = f.amount ? { [f.payer]: rupeesStr(amountPaise()) } : {};
            } else { f.payMode = 'single'; f.payer = b.dataset.payer; }
            drawPayers();
          } else if (b.dataset.split) {
            f.splitType = b.dataset.split;
            drawSplit();
          } else if (b.dataset.eq) {
            f.vals.equal[b.dataset.eq] = !f.vals.equal[b.dataset.eq];
            b.setAttribute('aria-checked', String(f.vals.equal[b.dataset.eq]));
            updateSplit();
          } else if (b.dataset.eqall) {
            ms.forEach((m) => (f.vals.equal[m.id] = b.dataset.eqall === '1'));
            drawSplit();
          } else if (b.dataset.step) {
            const id = b.dataset.id;
            const cur = num(f.vals.shares[id]);
            f.vals.shares[id] = String(Math.max(0, round2(cur + Number(b.dataset.step))));
            const inp = $(`[data-val="${id}"]`, form);
            if (inp) inp.value = f.vals.shares[id];
            updateSplit();
          } else if (b.dataset.fill) {
            const amt = amountPaise();
            if (f.splitType === 'percent') {
              const parts = distribute(10000, ms.map((m) => ({ id: m.id, w: 1 })));
              ms.forEach((m) => (f.vals.percent[m.id] = String((parts[m.id] || 0) / 100)));
            } else if (amt) {
              const filled = ms.filter((m) => num(f.vals.exact[m.id]) > 0);
              const empty = ms.filter((m) => !(num(f.vals.exact[m.id]) > 0));
              const used = filled.reduce((a, m) => a + toPaise(num(f.vals.exact[m.id])), 0);
              const targets = empty.length ? empty : ms;
              const rest = empty.length ? amt - used : amt;
              if (rest > 0) {
                const parts = distribute(rest, targets.map((m) => ({ id: m.id, w: 1 })));
                targets.forEach((m) => (f.vals.exact[m.id] = rupeesStr(parts[m.id] || 0)));
              }
            } else { toast('Enter the amount first.'); return; }
            drawSplit();
          }
        });

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const err = $('[data-error]', form);
          const fail = (msg, focusEl) => { err.textContent = msg; if (focusEl) focusEl.focus(); };
          const amt = amountPaise();
          if (!(amt > 0)) return fail('Enter how much was spent.', el.amount);
          if (amt > MAX_PAISE) return fail('That’s more than ₹1 crore. Check the amount.', el.amount);
          let paid;
          if (f.payMode === 'single') paid = { [f.payer]: amt };
          else {
            paid = {};
            let sum = 0;
            ms.forEach((m) => { const v = toPaise(num(f.paidVals[m.id])); if (v > 0) { paid[m.id] = v; sum += v; } });
            if (sum !== amt) return fail(`What people paid adds up to ${fmt(sum)}, but the total is ${fmt(amt)}.`);
          }
          const values = splitValues();
          const res = computeOwed(amt, f.splitType, values);
          if (res.error) return fail(`Split: ${res.error}.`);
          const cleanValues = {};
          Object.entries(values).forEach(([k, v]) => { if (v) cleanValues[k] = v; });
          const t = now();
          const desc = f.desc.trim().slice(0, 60) || CAT[f.cat].label;
          const date = /^\d{4}-\d{2}-\d{2}$/.test(f.date) ? f.date : todayISO();
          const rec = {
            id: existing ? existing.id : uid(), desc, amount: amt, cat: f.cat, date,
            paid, owed: res.owed, split: { type: f.splitType, values: cleanValues }, notes: f.notes.trim().slice(0, 300),
            createdAt: existing ? existing.createdAt : t, updatedAt: t,
          };
          if (existing) {
            const i = g.expenses.findIndex((x) => x.id === existing.id);
            const change = diffExpense(g, existing, rec);
            g.expenses[i] = rec;
            if (change) logEvent(g, 'exp.edit', rec.id, { t: desc, x: change });
          } else {
            g.expenses.push(rec);
            logEvent(g, 'exp.add', rec.id, { t: desc, a: amt });
          }
          save();
          closeSheet();
          if (ui.tab !== 'expenses' && !existing) ui.tab = 'expenses';
          render();
          toast(existing ? 'Changes saved' : `Added ${desc}, ${fmt(amt)}`);
        });
      },
    });
  }

  function openExpenseDetail(id) {
    const g = G();
    const e = g.expenses.find((x) => x.id === id && !x.deleted);
    if (!e) return;
    const c = CAT[e.cat] || CAT.other;
    const splitName = { equal: 'split equally', exact: 'split by amounts', percent: 'split by percentage', shares: 'split by shares' }[e.split.type];
    const body = `
      <p class="detail-amt">${fmt(e.amount)}</p>
      <p class="detail-meta">${c.emoji} ${esc(c.label)}, ${esc(dateLabel(e.date))}, ${splitName}</p>
      <div class="detail-list"><h3>Paid by</h3>${Object.entries(e.paid).map(([mid, v]) => `<div class="kv"><span>${esc(nameOf(g, mid))}</span><span>${fmt(v)}</span></div>`).join('')}</div>
      <div class="detail-list"><h3>Each person’s share</h3>${Object.entries(e.owed).sort((a, b) => b[1] - a[1]).map(([mid, v]) => `<div class="kv"><span>${esc(nameOf(g, mid))}${e.split.type === 'shares' ? ` <span class="hint">(${e.split.values[mid]} share${e.split.values[mid] === 1 ? '' : 's'})</span>` : e.split.type === 'percent' ? ` <span class="hint">(${e.split.values[mid]}%)</span>` : ''}</span><span>${fmt(v)}</span></div>`).join('')}</div>
      ${e.notes ? `<div class="note-box">${esc(e.notes)}</div>` : ''}
      ${historyHTML(g, e.id)}
      ${canChange(g, e.id) ? `<div class="btn-row"><button type="button" class="btn primary" data-act="edit-expense" data-id="${e.id}" style="flex:1">Edit</button><button type="button" class="btn danger" data-act="delete-expense" data-id="${e.id}" style="flex:1">Delete</button></div>` : `<p class="hint">${NO_PERM}</p>`}`;
    openSheet({ title: e.desc || c.label, body });
  }

  function historyHTML(g, ref) {
    const hist = (g.log || []).filter((l) => l.ref === ref).sort((a, b) => a.at - b.at);
    if (!hist.length) return '';
    const verb = (l) => ({ 'mem.add': 'added them', 'mem.del': 'removed them', 'admin.add': 'made them admin', 'admin.del': 'removed them as admin', google: 'linked Google account', 'exp.add': 'added it', 'exp.del': 'deleted it', 'exp.undo': 'restored it', 'pay.add': 'recorded it', 'pay.del': 'deleted it', 'pay.undo': 'restored it' }[l.act] || (l.act === 'exp.edit' ? `changed ${(l.d && l.d.x) || 'it'}` : logText(g, l)));
    return `<div class="detail-list"><h3>History</h3>${hist.map((l) => `<div class="hist-row">${avatarHTML(logName(g, l), logPic(g, l), 'sm')}<span><b>${esc(logName(g, l))}</b> ${esc(verb(l))}<br><span class="hint">${esc(whenOf(l.at))}${l.e ? `, ${esc(l.e)}` : ''}</span></span></div>`).join('')}</div>`;
  }

  function softDelete(g, key, id, label) {
    const item = g[key].find((x) => x.id === id);
    if (!item) return;
    const isExp = key === 'expenses';
    const detail = isExp ? { t: item.desc, a: item.amount } : { f: nameOf(g, item.from), to: nameOf(g, item.to), a: item.amount };
    item.deleted = true;
    item.updatedAt = now();
    logEvent(g, isExp ? 'exp.del' : 'pay.del', item.id, detail);
    save();
    closeSheet();
    render();
    toast(`${label} deleted`, {
      label: 'Undo',
      fn: () => {
        delete item.deleted;
        item.updatedAt = now();
        logEvent(g, isExp ? 'exp.undo' : 'pay.undo', item.id, detail);
        save();
        render();
        toast('Restored');
      },
    });
  }

  // ------------------------------------------------------- settle & payments
  function openSettleForm(pre = {}) {
    const g = G();
    const ms = members(g);
    if (ms.length < 2) return toast('Add at least two people first.');
    const me = meOf(g);
    const from = pre.from || me || ms[0].id;
    const to = pre.to || (ms.find((m) => m.id !== from) || ms[0]).id;
    const opts = (sel) => ms.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
    const body = `<form novalidate>
      <div class="callout">Record money that changed hands, by UPI or cash. It counts against what’s owed.</div>
      <label class="field"><span>Who paid</span><select name="from">${opts(from)}</select></label>
      <label class="field"><span>Who received it</span><select name="to">${opts(to)}</select></label>
      <label class="field"><span>Amount</span><input name="amount" inputmode="decimal" value="${pre.amt ? esc(rupeesStr(Number(pre.amt))) : ''}" placeholder="₹0" autocomplete="off" autofocus></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${todayISO()}"></label>
      <label class="field"><span>UPI reference ID (optional)</span><input name="ref" maxlength="35" placeholder="12-digit UPI Ref No. / UTR" inputmode="numeric" autocomplete="off" autocapitalize="characters" spellcheck="false"><span class="hint">Find it in GPay, PhonePe or Paytm under the payment’s details. Makes the payment easy to verify.</span></label>
      <label class="field"><span>Note (optional)</span><input name="note" maxlength="120" placeholder="Paid by GPay" autocomplete="off"></label>
      <p class="form-error" data-error role="alert"></p>
      <button type="submit" class="btn primary block">Record payment</button>
    </form>`;
    openSheet({
      title: 'Record a payment',
      body,
      onMount(wrap) {
        const form = $('form', wrap);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const el = form.elements;
          const err = $('[data-error]', form);
          const amt = toPaise(num(el.amount.value));
          if (el.from.value === el.to.value) { err.textContent = 'Pick two different people.'; return; }
          if (!(amt > 0)) { err.textContent = 'Enter the amount paid.'; el.amount.focus(); return; }
          if (amt > MAX_PAISE) { err.textContent = 'That’s more than ₹1 crore. Check the amount.'; return; }
          const ref = el.ref.value.replace(/\s+/g, '').toUpperCase();
          if (ref && !/^[A-Z0-9]{6,35}$/.test(ref)) { err.textContent = 'The UPI reference should be letters and numbers only, like 412345678901.'; el.ref.focus(); return; }
          const dupe = ref && live(g.payments).find((x) => x.ref === ref);
          if (dupe && !form.dataset.dupeOk) {
            err.textContent = `This UPI reference is already recorded (${nameOf(g, dupe.from)} → ${nameOf(g, dupe.to)}, ${fmt(dupe.amount)}). Tap Record again if it’s really a different payment.`;
            form.dataset.dupeOk = '1';
            return;
          }
          const t = now();
          const pid = uid();
          g.payments.push({ id: pid, from: el.from.value, to: el.to.value, amount: amt, date: el.date.value || todayISO(), note: el.note.value.trim().slice(0, 120), ...(ref ? { ref } : {}), createdAt: t, updatedAt: t });
          logEvent(g, 'pay.add', pid, { f: nameOf(g, el.from.value), to: nameOf(g, el.to.value), a: amt, ...(ref ? { x: ref } : {}) });
          save();
          closeAllSheets();
          render();
          toast(`Recorded: ${nameOf(g, el.from.value)} paid ${nameOf(g, el.to.value)} ${fmt(amt)}`);
        });
      },
    });
  }

  function openPaymentDetail(id) {
    const g = G();
    const p = g.payments.find((x) => x.id === id && !x.deleted);
    if (!p) return;
    openSheet({
      title: 'Payment',
      body: `<p class="detail-amt">${fmt(p.amount)}</p>
        <p class="detail-meta">${esc(nameOf(g, p.from))} paid ${esc(nameOf(g, p.to))}, ${esc(dateLabel(p.date))}</p>
        ${p.ref ? `<div class="kv" style="margin-bottom:14px"><span>UPI reference</span><span>${esc(p.ref)} <button type="button" class="btn small ghost" data-act="copy" data-text="${esc(p.ref)}" aria-label="Copy UPI reference">${I.copy(16)}</button></span></div>` : ''}
        ${p.note ? `<div class="note-box">${esc(p.note)}</div>` : ''}
        ${historyHTML(g, p.id)}
        ${canChange(g, p.id) ? `<button type="button" class="btn danger block" data-act="delete-payment" data-id="${p.id}">Delete payment</button>` : `<p class="hint">${NO_PERM}</p>`}`,
    });
  }

  function openUpi(fromId, toId, amt) {
    const g = G();
    const to = member(g, toId);
    if (!to || !to.upi) return;
    const link = upiLink(to, amt, g);
    const isMobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
    openSheet({
      title: `Pay ${to.name}`,
      body: `<p class="detail-amt" style="text-align:center">${fmt(amt)}</p>
        <p class="qr-caption">${esc(nameOf(g, fromId))} → ${esc(to.name)}</p>
        <div class="qr-box" role="img" aria-label="UPI QR code for paying ${esc(to.name)} ${fmt(amt)}">${qrSvg(link)}</div>
        <p class="qr-caption">Scan with GPay, PhonePe, Paytm or any UPI app${isMobile ? ', or tap the button to open one' : ''}.</p>
        <p class="upi-id">${esc(to.upi)} <button type="button" class="btn small ghost" data-act="copy" data-text="${esc(to.upi)}" aria-label="Copy UPI ID">${I.copy(18)}</button></p>
        <div class="stack">
          ${isMobile ? `<a class="btn marigold block" href="${esc(link)}">Open UPI app</a>` : ''}
          <button type="button" class="btn primary block" data-act="settle" data-from="${fromId}" data-to="${toId}" data-amt="${amt}">I’ve paid, record it</button>
        </div>
        <p class="hint" style="margin-top:12px">If an app refuses the link, scan the QR or pay to the UPI ID by hand.</p>`,
    });
  }

  function remind(fromId, toId, amt) {
    const g = G();
    const from = member(g, fromId) || {};
    const to = member(g, toId) || {};
    const text = `Hi ${from.name}! For ${g.name}, you owe ${to.name} ${fmt(amt)}.${to.upi ? ` UPI: ${to.upi}` : ''} 🙏\n(sent from ${APP_NAME})`;
    window.open(waLink(text, from.phone), '_blank', 'noopener');
  }


  function openPerson(id, { replace = false } = {}) {
    const g = G();
    const m = member(g, id);
    if (!m) return;
    const me = meOf(g);
    let paid = 0, share = 0;
    live(g.expenses).forEach((e) => { paid += e.paid[id] || 0; share += e.owed[id] || 0; });
    const net = balances(g)[id] || 0;
    const tr = simplify(balances(g)).filter((t) => t.from === id || t.to === id);
    const email = (m.gEmail || '').toLowerCase();
    const admin = GOOGLE_ON && !!email && adminEmails(g).includes(email);
    const main = admin && SUPER_ADMINS.includes(email);
    const canAdmin = GOOGLE_ON && isAdmin(g) && !!email && !main && email !== myEmail();
    const claimable = !me && (!email || email === myEmail());
    openSheet({
      title: m.name,
      replace,
      body: `<div class="person-head">${avatarHTML(m.name, m.gPic, 'lg')}
          <p class="tags">${m.id === me ? '<span class="tag">You</span>' : ''}${main ? '<span class="tag soft">Main admin</span>' : admin ? '<span class="tag soft">Admin</span>' : ''}</p>
          <p class="person-bal ${net > 0 ? 'tone-get' : net < 0 ? 'tone-owe' : ''}">${net > 0 ? `Gets back ${fmt(net)}` : net < 0 ? `Owes ${fmt(-net)}` : 'Settled up'}</p></div>
        <div class="detail-list">
          <div class="kv"><span>UPI ID</span><span>${m.upi ? `${esc(m.upi)} <button type="button" class="btn small ghost" data-act="copy" data-text="${esc(m.upi)}" aria-label="Copy UPI ID">${I.copy(16)}</button>` : '<span class="hint">Not added</span>'}</span></div>
          ${m.phone ? `<div class="kv"><span>WhatsApp</span><span>${esc(m.phone)}</span></div>` : ''}
          ${email ? `<div class="kv"><span>Google</span><span class="wrap-any">${esc(email)}</span></div>` : ''}
          <div class="kv"><span>Paid for the group</span><span>${fmt(paid)}</span></div>
          <div class="kv"><span>Their share</span><span>${fmt(share)}</span></div>
          ${tr.map((t) => `<div class="kv"><span>${t.from === id ? `Pays ${esc(nameOf(g, t.to))}` : `Gets from ${esc(nameOf(g, t.from))}`}</span><span class="${t.from === id ? 'tone-owe' : 'tone-get'}">${fmt(t.amount)}</span></div>`).join('')}
        </div>
        <div class="stack">
          ${canEditMember(g, id) ? `<button type="button" class="btn block" data-act="edit-member" data-id="${id}">${I.pencil(18)}Edit details</button>` : ''}
          ${canAdmin ? (admin ? `<button type="button" class="btn block" data-act="remove-admin" data-email="${esc(email)}">Remove admin</button>` : `<button type="button" class="btn block" data-act="make-admin" data-email="${esc(email)}">Make admin</button>`) : ''}
          ${GOOGLE_ON && isAdmin(g) && !email ? '<p class="hint">To make them an admin, add their Gmail in Edit details.</p>' : ''}
          ${claimable ? `<button type="button" class="btn block" data-act="set-me" data-id="${id}">This is me</button>` : ''}
        </div>
        ${historyHTML(g, id)}`,
    });
  }

  // ------------------------------------------------------------------ members
  function openMemberForm(id, { replace = false } = {}) {
    const g = G();
    const m = id ? member(g, id) : null;
    const canDelete = m && !memberUsed(g, m.id);
    openSheet({
      title: m ? `Edit ${m.name}` : 'Add a person',
      replace,
      body: `<form novalidate>
        <label class="field"><span>Name</span><input name="name" maxlength="30" value="${esc(m ? m.name : '')}" placeholder="Name" autocomplete="off" autofocus></label>
        <label class="field"><span>UPI ID <span class="opt">optional</span></span><input name="upi" maxlength="60" value="${esc(m ? m.upi : '')}" placeholder="name@okaxis" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email"></label>
        <label class="field"><span>WhatsApp number <span class="opt">optional</span></span><input type="tel" name="phone" maxlength="15" value="${esc(m ? m.phone : '')}" placeholder="98XXXXXXXX" autocomplete="off"></label>
        ${GOOGLE_ON && isAdmin(g) ? `<label class="field"><span>Gmail <span class="opt">optional</span></span><input type="email" name="gmail" maxlength="80" value="${esc(m ? m.gEmail || '' : '')}" placeholder="friend@gmail.com" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email"><span class="hint">Needed to make them an admin.</span></label>`
          : m && m.gEmail ? `<div class="kv" style="margin-bottom:14px"><span>Google account</span><span>${esc(m.gEmail)}</span></div>` : ''}
        <p class="form-error" data-error role="alert"></p>
        <div class="stack">
          <button type="submit" class="btn primary block">${m ? 'Save' : 'Add person'}</button>
          ${m ? '<button type="button" class="btn ghost block" data-close>Cancel</button>' : ''}
          ${m && !isAdmin(g) ? '' : m ? (canDelete ? `<button type="button" class="btn danger block" data-act="delete-member" data-id="${m.id}">Remove ${esc(m.name)}</button>` : '<p class="hint">People who are part of an expense or payment can’t be removed. Delete or edit those entries first.</p>') : ''}
        </div>
      </form>`,
      onMount(wrap) {
        const form = $('form', wrap);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const el = form.elements;
          const err = $('[data-error]', form);
          const name = el.name.value.trim().slice(0, 30);
          const upi = el.upi.value.trim();
          const phone = el.phone.value.replace(/[^0-9+]/g, '');
          if (!name) { err.textContent = 'Enter a name.'; el.name.focus(); return; }
          if (members(g).some((x) => x.id !== (m && m.id) && x.name.toLowerCase() === name.toLowerCase())) { err.textContent = `There’s already a ${name} on this trip. Add an initial to tell them apart.`; return; }
          if (upi && !UPI_RE.test(upi)) { err.textContent = 'That UPI ID doesn’t look right. It should look like name@bank.'; el.upi.focus(); return; }
          if (phone && phone.replace(/\D/g, '').length < 10) { err.textContent = 'Enter a full phone number, or leave it empty.'; el.phone.focus(); return; }
          const gmail = el.gmail ? el.gmail.value.trim().toLowerCase() : (m ? m.gEmail || '' : '');
          if (gmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gmail)) { err.textContent = 'Enter a full Gmail address, or leave it empty.'; el.gmail.focus(); return; }
          if (gmail && members(g).some((x) => x.id !== (m && m.id) && (x.gEmail || '').toLowerCase() === gmail)) { err.textContent = 'Another person on this trip already uses that Gmail.'; return; }
          const t = now();
          if (m) {
            const changes = [];
            if ((m.gEmail || '').toLowerCase() !== gmail) changes.push(gmail ? `linked ${name} to ${gmail}` : `unlinked ${name}’s Google account`);
            if (m.name !== name) changes.push(`renamed ${m.name} to ${name}`);
            if ((m.upi || '') !== upi) changes.push(upi ? `${m.upi ? 'changed' : 'added'} ${name}’s UPI ID to ${upi}` : `removed ${name}’s UPI ID`);
            if ((m.phone || '') !== phone) changes.push(phone ? `updated ${name}’s WhatsApp number` : `removed ${name}’s WhatsApp number`);
            if ((m.gEmail || '').toLowerCase() !== gmail) { m.gEmail = gmail; if (!gmail) m.gPic = ''; }
            Object.assign(m, { name, upi, phone, updatedAt: t });
            if (changes.length) logEvent(g, 'mem.edit', m.id, { t: name, x: changes.join(', ') });
          } else {
            const nid = uid();
            g.members.push({ id: nid, name, upi, phone, ...(gmail ? { gEmail: gmail } : {}), updatedAt: t });
            logEvent(g, 'mem.add', nid, { t: gmail ? `${name} (${gmail})` : name });
          }
          save();
          render();
          if (m && replace) openPerson(m.id, { replace: true });
          else closeSheet();
          toast(m ? 'Saved' : `${name} added`);
        });
      },
    });
  }

  // ------------------------------------------------------------ trips & share
  function openTripSwitcher() {
    const list = state.order.filter((id) => state.groups[id]);
    openSheet({
      title: 'Your trips',
      body: `<div class="panel">${list.map((id) => {
        const t = state.groups[id];
        const me = meOf(t);
        const v = me ? balances(t)[me] || 0 : null;
        return `<button type="button" class="row" data-act="select-trip" data-id="${id}">
          <span class="avatar" aria-hidden="true" style="font-size:1.3rem">${esc(t.emoji)}</span>
          <span class="r-main"><span class="r-title">${esc(t.name)}${id === state.current ? '<span class="tag">Open</span>' : ''}</span><span class="r-sub">${fmt(totalSpend(t))} spent${v === null ? '' : v > 0 ? `, you get back ${fmt(v)}` : v < 0 ? `, you owe ${fmt(-v)}` : ', you’re settled'}</span></span>
        </button>`;
      }).join('')}</div>
      <div class="stack" style="margin-top:14px"><button type="button" class="btn primary block" data-act="new-trip">${I.plus(18)}New trip</button><button type="button" class="btn block" data-act="import-link">Open a friend’s link</button></div>`,
    });
  }

  function openNewTrip({ replace = false } = {}) {
    openSheet({
      title: 'New trip',
      replace,
      body: tripFormHTML({ withMembers: true }),
      onMount(wrap) {
        bindTripForm($('form', wrap), true, ({ name, emoji, names }) => {
          const g = newGroup(name, emoji, names);
          state.me[g.id] = g.members[0].id;
          logEvent(g, 'trip.create', '', { t: name, n: names.length });
          if (state.account) linkGoogle(g, g.members[0].id);
          save();
          closeAllSheets();
          ui.tab = 'expenses';
          ui.search = '';
          ui.cat = 'all';
          render();
          toast(`${g.name} created`);
        });
      },
    });
  }

  function openEditTrip() {
    const g = G();
    openSheet({
      title: 'Rename trip',
      body: tripFormHTML({ name: g.name, emoji: g.emoji, submit: 'Save' }),
      onMount(wrap) {
        bindTripForm($('form', wrap), false, ({ name, emoji }) => {
          if (g.name !== name || g.emoji !== emoji) logEvent(g, 'trip.rename', '', { t: `${emoji} ${name}` });
          g.name = name;
          g.emoji = emoji;
          g.metaAt = now();
          save();
          closeSheet();
          render();
          toast('Trip renamed');
        });
      },
    });
  }

  async function openShare() {
    const g = G();
    let url;
    try { url = await shareUrl(g); } catch (e) { toast('Couldn’t make a link. Try again.'); return; }
    const canNative = typeof navigator.share === 'function';
    const short = url.length < 2300;
    openSheet({
      title: 'Share trip',
      body: `<p style="margin-bottom:12px">${API_ON ? `Friends who open this link and sign in join <b>${esc(g.name)}</b>. Everyone’s changes sync automatically.` : `Friends who open this link get a copy of <b>${esc(g.name)}</b>. Later, when they share their link back, open it here and their new expenses merge in.`}</p>
        ${short ? `<div class="qr-box" role="img" aria-label="QR code with the trip link">${qrSvg(url)}</div><p class="qr-caption">Sitting together? Let them scan this.</p>` : ''}
        <div class="stack">
          ${canNative ? `<button type="button" class="btn primary block" data-act="native-share">${I.share(18)}Share link</button>` : ''}
          <a class="btn ${canNative ? '' : 'primary'} block" href="${esc(waLink(`${g.emoji} ${g.name} expenses on ${APP_NAME}. Open to see and add: ${url}`))}" target="_blank" rel="noopener">${I.chat(18)}Send on WhatsApp</a>
          <button type="button" class="btn block" data-act="copy" data-text="${esc(url)}">${I.copy(18)}Copy link</button>
        </div>
        <p class="hint" style="margin-top:12px">${API_ON ? 'Everyone who joins sees changes live. Send this link once.' : 'The link holds the whole trip, so send a fresh one after adding expenses.'}</p>`,
      onMount(wrap) {
        const b = $('[data-act="native-share"]', wrap);
        if (b) b.addEventListener('click', async (e) => {
          e.stopPropagation();
          try { await navigator.share({ title: `${g.name} · ${APP_NAME}`, text: `${g.emoji} ${g.name} expenses. Open to see and add:`, url }); } catch (err) { /* cancelled */ }
        });
      },
    });
  }

  async function openImport(code) {
    let inc;
    try { inc = await decodeGroup(code); } catch (e) {
      openSheet({ title: 'Can’t open this link', body: `<p style="margin-bottom:16px">${esc(e && e.message && !/JSON|token|atob|decod/i.test(e.message) ? e.message : 'The link is incomplete or damaged. Ask your friend to share it again, and copy the whole thing.')}</p><button type="button" class="btn primary block" data-close>OK</button>` });
      return;
    }
    const local = state.groups[inc.id];
    const changes = countIncoming(local, inc);
    const ms = live(inc.members);
    const exps = live(inc.expenses);
    if (local && !changes) {
      const extra = newLogCount(local, inc);
      if (extra) mergeGroup(local, inc);
      state.current = inc.id;
      save();
      render();
      toast(extra ? 'Activity log updated' : `${local.name} is already up to date`);
      return;
    }
    const total = exps.reduce((a, e) => a + e.amount, 0);
    openSheet({
      title: local ? `Update ${local.name}` : 'Join this trip',
      body: `<div class="callout"><b>${esc(inc.emoji)} ${esc(inc.name)}</b><br>${ms.length} people, ${exps.length} expenses, ${fmt(total)} spent</div>
        <p style="margin-bottom:14px">${local ? `${changes} new or changed ${changes === 1 ? 'entry' : 'entries'} will merge into your copy. Nothing you added gets removed, except entries someone deleted.` : 'This adds the trip to your phone. You can add expenses and share it back.'}</p>
        ${!local && GOOGLE_ON ? `<div class="field"><span>Sign in (optional)</span><div data-account-slot>${accountSlotHTML()}</div></div>` : ''}
        ${!local && ms.length ? `<div class="field"><span>Which one is you?</span><div class="chips wrap" data-pickme role="radiogroup" aria-label="Which one is you">${ms.map((m) => `<button type="button" class="chip" role="radio" data-me="${m.id}" aria-checked="false">${esc(m.name)}</button>`).join('')}</div></div>` : ''}
        <div class="stack"><button type="button" class="btn primary block" data-confirm>${local ? 'Merge updates' : 'Add trip'}</button><button type="button" class="btn block" data-close>Not now</button></div>`,
      onMount(wrap) {
        let pick = null;
        wrap.addEventListener('click', (e) => {
          const b = e.target.closest('[data-me]');
          if (b) { pick = b.dataset.me; $$('[data-me]', wrap).forEach((x) => x.setAttribute('aria-checked', String(x === b))); }
        });
        $('[data-confirm]', wrap).addEventListener('click', () => {
          const isNew = !state.groups[inc.id];
          state.groups[inc.id] = mergeGroup(state.groups[inc.id], inc);
          const g = state.groups[inc.id];
          state.order = [inc.id, ...state.order.filter((x) => x !== inc.id)];
          state.current = inc.id;
          const a = state.account;
          if (!pick && isNew && a) {
            const match = members(g).find((m) => m.gEmail && m.gEmail.toLowerCase() === a.email.toLowerCase());
            if (match) pick = match.id;
          }
          if (pick) state.me[inc.id] = pick;
          if (isNew) {
            if (pick || a) logEvent(g, 'trip.join', '', {});
            if (a && pick) linkGoogle(g, pick);
          } else logEvent(g, 'trip.sync', '', { n: changes });
          save();
          closeAllSheets();
          ui.tab = 'expenses';
          render();
          toast(local ? 'Trip updated' : `${inc.name} added`);
        });
      },
    });
  }

  function openPasteLink() {
    openSheet({
      title: 'Open a friend’s link',
      body: `<form novalidate><label class="field"><span>Paste the trip link</span><textarea name="link" rows="4" placeholder="https://…#join=…" autocapitalize="off" spellcheck="false" autofocus></textarea></label>
        <p class="form-error" data-error role="alert"></p><button type="submit" class="btn primary block">Open</button></form>`,
      onMount(wrap) {
        const form = $('form', wrap);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const v = form.elements.link.value.trim();
          if (!v) { $('[data-error]', form).textContent = 'Paste the link first.'; return; }
          closeAllSheets();
          setTimeout(() => openImport(v), 60);
        });
      },
    });
  }

  function exportCsv() {
    const g = G();
    const ms = members(g);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const money = (p) => (p ? (p / 100).toFixed(2) : '');
    const head = ['Date', 'Type', 'Description', 'Category', 'Amount (INR)', 'Paid by', ...ms.map((m) => `${m.name} share`), 'Notes'];
    const rows = [head.map(q).join(',')];
    const items = [
      ...live(g.expenses).map((e) => ({ d: e.date, row: [e.date, 'Expense', e.desc, (CAT[e.cat] || CAT.other).label, money(e.amount), Object.entries(e.paid).map(([id, v]) => `${nameOf(g, id)} ${money(v)}`).join('; '), ...ms.map((m) => money(e.owed[m.id] || 0)), e.notes] })),
      ...live(g.payments).map((p) => ({ d: p.date, row: [p.date, 'Payment', `${nameOf(g, p.from)} paid ${nameOf(g, p.to)}`, '', money(p.amount), nameOf(g, p.from), ...ms.map(() => ''), [p.ref ? `UPI ref ${p.ref}` : '', p.note].filter(Boolean).join('; ')] })),
    ].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    items.forEach((it) => rows.push(it.row.map(q).join(',')));
    download(`${slug(g.name)}-expenses.csv`, '﻿' + rows.join('\r\n'), 'text/csv;charset=utf-8');
    toast('Spreadsheet downloaded');
  }

  function backup() {
    const data = { app: 'splititpal', version: 1, exportedAt: new Date().toISOString(), groups: Object.values(state.groups) };
    download(`splititpal-backup-${todayISO()}.json`, JSON.stringify(data, null, 1), 'application/json');
    toast('Backup downloaded');
  }

  function restoreFromFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const groups = Array.isArray(data.groups) ? data.groups : data.g ? [data.g] : [];
        if (!groups.length) throw new Error('empty');
        let n = 0;
        groups.forEach((raw) => {
          const inc = sanitizeGroup(raw);
          state.groups[inc.id] = mergeGroup(state.groups[inc.id], inc);
          if (!state.order.includes(inc.id)) state.order.push(inc.id);
          n++;
        });
        if (!state.current) state.current = state.order[0];
        save();
        closeAllSheets();
        render();
        toast(`Restored ${n} trip${n === 1 ? '' : 's'}`);
      } catch (e) {
        toast('That file isn’t a Split It Pal backup.');
      }
    };
    reader.readAsText(file);
  }

  function confirmDeleteTrip() {
    const g = G();
    openSheet({
      title: API_ON ? `Leave ${g.name}?` : `Delete ${g.name}?`,
      body: `<p style="margin-bottom:16px">${API_ON ? 'The trip disappears from your phone and you stop getting its updates. Everyone else keeps it. To come back, open the invite link again.' : `This removes the trip and its ${live(g.expenses).length} expenses from this phone. Friends keep their own copies.`}</p>
        <div class="stack"><button type="button" class="btn danger block" data-act="delete-trip-yes">${API_ON ? 'Leave trip' : 'Delete trip'}</button><button type="button" class="btn block" data-close>Cancel</button></div>`,
    });
  }


  // ------------------------------------------------------------ Google sign-in
  const inAppBrowser = () => /\bwv\b|FBAN|FBAV|Instagram|Line\//i.test(navigator.userAgent);
  const isDark = () => {
    const t = document.documentElement.getAttribute('data-theme');
    return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  };
  let gisPromise = null;
  function loadGis() {
    if (!GOOGLE_ON) return Promise.reject(new Error('off'));
    if (gisPromise) return gisPromise;
    gisPromise = new Promise((resolve, reject) => {
      const init = () => {
        try {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_ID, callback: onGoogleCredential, auto_select: false,
            cancel_on_tap_outside: true, use_fedcm_for_prompt: true, itp_support: true, context: 'signin',
          });
          resolve();
        } catch (e) { gisPromise = null; reject(e); }
      };
      if (window.google && window.google.accounts && window.google.accounts.id) return init();
      const sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client';
      sc.async = true;
      sc.onload = init;
      sc.onerror = () => { gisPromise = null; sc.remove(); reject(new Error('Google sign-in couldn’t load. Check your internet and try again.')); };
      document.head.appendChild(sc);
    });
    return gisPromise;
  }
  function renderGoogleButtons(root = document) {
    if (!GOOGLE_ON) return;
    const slots = $$('[data-gbtn]:not([data-ready])', root);
    if (!slots.length) return;
    if (inAppBrowser()) {
      slots.forEach((el) => { el.dataset.ready = '1'; el.innerHTML = '<p class="hint">Google sign-in doesn’t work inside this app’s built-in browser. Tap ⋮ and choose “Open in Chrome” (or Safari), then sign in.</p>'; });
      return;
    }
    loadGis().then(() => {
      slots.forEach((el) => {
        if (!document.contains(el) || el.dataset.ready) return;
        el.dataset.ready = '1';
        el.innerHTML = '';
        const w = Math.round(Math.max(200, Math.min(400, el.clientWidth || 300)));
        window.google.accounts.id.renderButton(el, { type: 'standard', theme: isDark() ? 'filled_black' : 'outline', size: 'large', text: el.dataset.gbtn || 'continue_with', shape: 'pill', logo_alignment: 'left', width: w });
      });
    }).catch((e) => {
      slots.forEach((el) => { if (e.message !== 'off') el.innerHTML = `<p class="hint">${esc(e.message)}</p><button type="button" class="btn small" data-act="retry-google">Try again</button>`; });
    });
  }
  function decodeJwt(t) {
    const part = String(t || '').split('.')[1];
    return JSON.parse(new TextDecoder().decode(b64urlDecode(part)));
  }
  function onGoogleCredential(resp) {
    try {
      const c = decodeJwt(resp && resp.credential);
      if (c.aud !== GOOGLE_ID || !c.email || (c.exp && c.exp * 1000 < Date.now() - 300000)) throw new Error('bad token');
      state.account = {
        sub: String(c.sub || ''), email: String(c.email).slice(0, 80).toLowerCase(), name: cleanStr(c.name || c.given_name || c.email, 40),
        given: cleanStr(c.given_name || '', 30), picture: cleanPic(c.picture), at: now(),
      };
      if (API_ON) {
        apiCall('POST', '/auth', { credential: resp.credential }, true)
          .then((r) => { state.account.session = r.token; save(); afterSignIn(); pullAll(); })
          .catch((e) => { state.account = null; toast(`Couldn’t sign in: ${e.message}`); render(); });
        return;
      }
      afterSignIn();
    } catch (e) {
      toast('Google sign-in didn’t work. Try again.');
    }
  }
  function linkGoogle(g, memberId) {
    const a = state.account;
    const m = member(g, memberId);
    if (!a || !m) return false;
    if (m.gEmail && m.gEmail.toLowerCase() !== a.email) { toast(`${m.name} is already linked to another Google account.`); return false; }
    if (m.gEmail === a.email && m.gPic === a.picture) return true;
    const first = !m.gEmail;
    m.gEmail = a.email;
    m.gPic = a.picture;
    m.updatedAt = now();
    if (first) logEvent(g, 'google', m.id, { t: a.email });
    return true;
  }
  function afterSignIn() {
    const a = state.account;
    Object.values(state.groups).forEach((g) => {
      if (!meOf(g)) {
        const match = members(g).find((m) => m.gEmail && m.gEmail.toLowerCase() === a.email);
        if (match) state.me[g.id] = match.id;
      }
    });
    const g = G();
    if (g && meOf(g)) linkGoogle(g, meOf(g));
    save();
    closeAllSheets();
    render();
    const meInput = $('.welcome input[name=me]');
    if (meInput && !meInput.value) meInput.value = a.given || a.name;
    toast(`Signed in as ${a.name}${isSuper() ? ' (admin)' : ''}`);
    if (pendingJoin) { const code = pendingJoin; pendingJoin = null; setTimeout(() => openImport(code), 120); }
    if (pendingTrip) { const id = pendingTrip; pendingTrip = null; setTimeout(() => joinById(id), 300); }
  }
  function signOut() {
    if (API_ON && state.account && state.account.session) apiCall('DELETE', '/auth').catch(() => {});
    try { if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
    state.account = null;
    save();
    closeAllSheets();
    render();
    toast('Signed out');
  }
  function accountSlotHTML() {
    const a = state.account;
    if (a) return `<div class="acct-line">${avatarHTML(a.name, a.picture)}<span class="acct-text"><b>${esc(a.name)}</b><span>${esc(a.email)}</span></span><button type="button" class="btn small ghost" data-act="sign-out">Sign out</button></div>`;
    if (!GOOGLE_ON) return '';
    return '<div class="gslot" data-gbtn="continue_with"><span class="hint">Loading Google sign-in…</span></div>';
  }
  let pendingJoin = null;
  let pendingTrip = null;
  function renderGate() {
    return `<div class="welcome gate">
      <div class="brand">${brandMark()}<span class="brand-name">${APP_NAME}</span></div>
      <h1>${pendingJoin || pendingTrip ? 'You’re invited to a trip.' : 'Trip ka hisaab, sorted.'}</h1>
      <p class="lede">${pendingJoin || pendingTrip ? 'Sign in with Google to open it. Your group will see your name next to anything you add or change.' : 'Sign in with Google to start. Everyone’s name shows next to what they add, edit or delete, so the hisaab stays honest.'}</p>
      <div class="card gate-card"><div class="gslot" data-gbtn="continue_with"><span class="hint">Loading Google sign-in…</span></div>
      <p class="hint">Only your name, email and profile photo are used. Nothing is posted to your Google account.</p></div>
    </div>`;
  }
  function openAccount() {
    const a = state.account;
    if (!a) {
      openSheet({ title: 'Sign in', body: GOOGLE_ON ? `<p style="margin-bottom:14px">Sign in so your group can see who added, edited or deleted each expense.</p>${accountSlotHTML()}` : '<p>Google sign-in isn’t set up yet. The app owner needs to add a Google Client ID in <code>config.js</code>.</p>' });
      renderGoogleButtons();
      return;
    }
    const linked = Object.values(state.groups).map((g) => {
      const m = g.members.find((x) => !x.deleted && x.gEmail && x.gEmail.toLowerCase() === a.email);
      return m ? { t: `${g.emoji} ${g.name}`, as: m.name, admin: isAdmin(g) } : null;
    }).filter(Boolean);
    openSheet({
      title: 'Your account',
      body: `<div class="acct-big">${avatarHTML(a.name, a.picture, 'lg')}<p class="acct-name">${esc(a.name)}</p><p class="hint">${esc(a.email)}</p>${isSuper() ? '<p style="margin-top:6px"><span class="tag">Main admin</span></p>' : ''}</div>
        ${linked.length ? `<div class="detail-list"><h3>Your trips</h3>${linked.map((t) => `<div class="kv"><span>${esc(t.t)}</span><span>${esc(t.as)}${t.admin ? ' <span class="tag">Admin</span>' : ''}</span></div>`).join('')}</div>` : ''}
        <div class="callout">Your name and Google email appear in the activity log next to every change you make.</div>
        <button type="button" class="btn block" data-act="sign-out">Sign out</button>`,
    });
  }

  // ------------------------------------------------------------------ admins
  function renderAdmins(g) {
    const admins = adminEmails(g);
    const me = isAdmin(g);
    const candidates = members(g).filter((m) => m.gEmail && !admins.includes(m.gEmail.toLowerCase()));
    const nameFor = (email) => { const m = members(g).find((x) => x.gEmail && x.gEmail.toLowerCase() === email); return m ? m.name : ''; };
    return `<section class="section">
      <div class="section-head"><h2>Admins</h2><p>${me ? 'You’re an admin' : 'Admins can edit anything'}</p></div>
      <div class="panel">
        ${admins.map((e) => `<div class="row"><span class="avatar" aria-hidden="true">⭐</span><span class="r-main"><span class="r-title">${esc(nameFor(e) || e)}${SUPER_ADMINS.includes(e) ? '<span class="tag">Main admin</span>' : ''}</span><span class="r-sub">${esc(e)}</span></span>
          ${me && !SUPER_ADMINS.includes(e) && e !== myEmail() ? `<button type="button" class="btn small" data-act="remove-admin" data-email="${esc(e)}">Remove</button>` : ''}</div>`).join('')}
      </div>
      ${me ? `${candidates.length ? `<p class="hint" style="margin:12px 0 8px">Make someone an admin (they need to have signed in on this trip):</p><div class="chips wrap">${candidates.map((m) => `<button type="button" class="chip" data-act="make-admin" data-email="${esc(m.gEmail.toLowerCase())}">⭐ ${esc(m.name)}</button>`).join('')}</div>` : ''}
        <form class="adder" data-admin-form style="margin-top:12px"><input name="email" type="email" inputmode="email" autocapitalize="off" placeholder="Or add by Gmail address" aria-label="Gmail address of new admin"><button type="submit" class="btn">Add admin</button></form>` : '<p class="hint" style="margin-top:8px">Everyone can add expenses and edit their own. Only admins can change or delete other people’s entries, edit others’ UPI IDs, remove people or rename the trip.</p>'}
    </section>`;
  }
  function memberAdminHTML(g, m) {
    const email = (m.gEmail || '').toLowerCase();
    const admin = !!email && adminEmails(g).includes(email);
    const main = admin && SUPER_ADMINS.includes(email);
    if (!isAdmin(g)) return admin ? '<p style="margin-bottom:14px"><span class="tag">Admin</span></p>' : '';
    if (!email) return '<p class="hint" style="margin-bottom:14px">Add their Gmail above to be able to make them an admin.</p>';
    return `<div class="kv" style="margin-bottom:14px"><span>Admin ${admin ? '<span class="tag">Yes</span>' : ''}</span><span>${main ? '<span class="hint">Main admin</span>'
      : admin ? `<button type="button" class="btn small" data-act="remove-admin" data-email="${esc(email)}">Remove admin</button>`
      : `<button type="button" class="btn small marigold" data-act="make-admin" data-email="${esc(email)}">Make admin</button>`}</span></div>`;
  }
  function addAdmin(g, email) {
    email = String(email || '').trim().toLowerCase();
    if (!isAdmin(g)) return toast('Only admins can do that.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Enter a full email address.');
    if (adminEmails(g).includes(email)) return toast('Already an admin.');
    setAdmins(g, [...(g.admins || []), email]);
    const m = members(g).find((x) => x.gEmail && x.gEmail.toLowerCase() === email);
    logEvent(g, 'admin.add', m ? m.id : '', { t: m ? `${m.name} (${email})` : email });
    save();
    render();
    if (m && sheetStack.length) openPerson(m.id, { replace: true });
    toast(`${m ? m.name : email} is now an admin`);
  }
  function removeAdmin(g, email) {
    if (!isAdmin(g) || SUPER_ADMINS.includes(email)) return toast('Only admins can do that.');
    setAdmins(g, (g.admins || []).filter((e) => e !== email));
    const m = members(g).find((x) => x.gEmail && x.gEmail.toLowerCase() === email);
    logEvent(g, 'admin.del', m ? m.id : '', { t: m ? `${m.name} (${email})` : email });
    save();
    render();
    if (m && sheetStack.length) openPerson(m.id, { replace: true });
    toast('Admin removed');
  }

  // ---------------------------------------------------------------- activity
  function renderActivity(g) {
    const log = (g.log || []).slice().sort((a, b) => b.at - a.at);
    if (!log.length) return `<div class="empty"><div class="e-art">🕑</div><h3>No activity yet</h3><p>When someone joins the trip or adds, edits or deletes anything, it shows here with their name, Google account and time.</p></div>`;
    const keyOf = (l) => l.m || l.e || l.n;
    const people = [];
    const seen = new Set();
    log.forEach((l) => { const k = keyOf(l); if (k && !seen.has(k)) { seen.add(k); people.push({ k, name: logName(g, l) }); } });
    const joins = [];
    const seenJ = new Set();
    log.slice().reverse().forEach((l) => {
      if ((l.act === 'trip.create' || l.act === 'trip.join') && !seenJ.has(keyOf(l))) { seenJ.add(keyOf(l)); joins.push(l); }
    });
    const kinds = [['all', 'All'], ['joins', 'Joins'], ['expenses', 'Expenses'], ['payments', 'Payments'], ['people', 'People']];
    const rows = log.filter((l) => (ui.logKind === 'all' || LOG_KINDS[ui.logKind].includes(l.act)) && (ui.logWho === 'all' || keyOf(l) === ui.logWho));
    let list = '';
    let day = null;
    rows.forEach((l) => {
      const d = isoDate(new Date(l.at));
      if (d !== day) { day = d; list += `<h3 class="ledger-date">${esc(dateLabel(d))}</h3>`; }
      const target = l.ref && l.act.startsWith('exp.') && g.expenses.find((e) => e.id === l.ref && !e.deleted);
      const open = target ? `button type="button" class="log-row" data-act="open-expense" data-id="${target.id}"` : 'div class="log-row"';
      list += `<${open}>${avatarHTML(logName(g, l), logPic(g, l))}<span class="log-main"><span class="log-text"><b>${esc(logName(g, l))}</b> ${esc(logText(g, l))}</span><span class="log-sub">${esc(timeOf(l.at))}${l.e ? `, ${esc(l.e)}` : ', not signed in'}</span></span><span class="log-icon" aria-hidden="true">${LOG_ICON[l.act] || '•'}</span></${target ? 'button' : 'div'}>`;
    });
    return `
      <section class="section">
        <div class="section-head"><h2>Who joined</h2><p>${joins.length} ${joins.length === 1 ? 'person' : 'people'}</p></div>
        <div class="panel">${joins.map((l) => `<div class="row">${avatarHTML(logName(g, l), logPic(g, l))}<span class="r-main"><span class="r-title">${esc(logName(g, l))}${l.act === 'trip.create' ? '<span class="tag">Created</span>' : ''}</span><span class="r-sub">${esc(whenOf(l.at))}${l.e ? `, ${esc(l.e)}` : ''}</span></span></div>`).join('') || '<p class="hint" style="padding:14px 0">Nobody has joined through a link yet.</p>'}</div>
      </section>
      <section class="section">
        <div class="section-head"><h2>Activity</h2><p>${log.length} change${log.length === 1 ? '' : 's'}</p></div>
        <div class="toolbar">
          <div class="chips scroll" role="group" aria-label="Filter activity">${kinds.map(([id, label]) => `<button type="button" class="chip" data-act="log-kind" data-id="${id}" aria-pressed="${ui.logKind === id}">${label}</button>`).join('')}</div>
          ${people.length > 1 ? `<select data-act-change="log-who" aria-label="Filter by person"><option value="all">Everyone</option>${people.map((p) => `<option value="${esc(p.k)}" ${ui.logWho === p.k ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
        </div>
        <div class="panel">${list || '<p class="hint" style="padding:14px 0">Nothing matches this filter.</p>'}</div>
        <p class="hint" style="margin-top:10px">${API_ON ? 'Every change is checked and saved by the server with the person’s Google account.' : 'Logs travel with the trip link, so you see your friends’ changes after they share their link and you open it.'}</p>
      </section>`;
  }


  // -------------------------------------------------------------- cloud sync
  let syncApplying = false;
  const dirty = new Set();
  const pushing = new Set();
  let pushTimer = null;
  const sync = { status: 'idle', at: 0 };
  function setSync(st) {
    sync.status = st;
    if (st === 'ok') sync.at = now();
    const el = $('[data-sync]');
    if (el) el.textContent = syncLabel() ? `, ${syncLabel()}` : '';
  }
  function syncLabel() {
    if (!API_ON || !state.account) return '';
    return { ok: 'synced', busy: 'syncing…', off: 'offline, will sync', err: 'not synced', idle: '' }[sync.status] || '';
  }
  async function apiCall(method, path, body, noAuth) {
    const headers = { 'Content-Type': 'application/json' };
    if (!noAuth && state.account && state.account.session) headers.Authorization = `Bearer ${state.account.session}`;
    let r;
    try {
      r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { const err = new Error('No internet'); err.offline = true; throw err; }
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && !noAuth) {
      state.account = null;
      syncApplying = true; save(); syncApplying = false;
      render();
      toast('Please sign in again to keep syncing.');
    }
    if (!r.ok) { const err = new Error(data.error || `Error ${r.status}`); err.status = r.status; throw err; }
    return data;
  }
  function markDirty(id) {
    dirty.add(id);
    clearTimeout(pushTimer);
    pushTimer = setTimeout(flush, 700);
  }
  async function flush() {
    if (!API_ON || !state.account || !state.account.session) return;
    for (const id of Array.from(dirty)) {
      if (!state.groups[id]) { dirty.delete(id); continue; }
      if (pushing.has(id)) continue;
      dirty.delete(id);
      pushing.add(id);
      setSync('busy');
      try {
        const r = await apiCall('PUT', `/trips/${id}`, { trip: slimGroup(state.groups[id]) });
        applyServer(r.trip, dirty.has(id));
        if (r.rejected) toast('Some changes were undone: only admins, or whoever added an entry, can change it.');
        setSync('ok');
      } catch (e) {
        dirty.add(id);
        setSync(e.offline ? 'off' : 'err');
        if (e.status === 403 || e.status === 400) dirty.delete(id);
      } finally {
        pushing.delete(id);
      }
    }
    if (dirty.size) { clearTimeout(pushTimer); pushTimer = setTimeout(flush, sync.status === 'off' || sync.status === 'err' ? 8000 : 500); }
  }
  /** Server copy is the truth; keep local edits made while the request was in flight. */
  function applyServer(doc, keepLocal) {
    if (!doc) return;
    let inc;
    try { inc = sanitizeGroup(doc); } catch (e) { return; }
    const local = state.groups[inc.id];
    if (local) {
      // Update in place: open forms hold a reference to this object.
      if (keepLocal) mergeGroup(local, inc);
      else { Object.keys(local).forEach((k) => delete local[k]); Object.assign(local, inc); }
    } else state.groups[inc.id] = inc;
    state.groups[inc.id].rev = doc.rev;
    if (!state.order.includes(inc.id)) state.order.push(inc.id);
    const a = state.account;
    const g = state.groups[inc.id];
    if (a && !meOf(g)) {
      const m = members(g).find((x) => x.gEmail && x.gEmail.toLowerCase() === a.email);
      if (m) state.me[g.id] = m.id;
    }
    syncApplying = true; save(); syncApplying = false;
    if (!sheetStack.length || inc.id !== state.current) render();
    else if (inc.id === state.current) { const v = $('#view'); if (v && G()) { v.innerHTML = renderTab(G()); bindView(G()); } }
  }
  async function pullAll() {
    if (!API_ON || !state.account || !state.account.session) return;
    try {
      setSync('busy');
      const r = await apiCall('GET', '/trips');
      const remote = new Set();
      r.trips.forEach((t) => { remote.add(t.id); applyServer(t, true); });
      Object.keys(state.groups).forEach((id) => { if (!remote.has(id)) markDirty(id); });
      if (!state.current && state.order.length) { state.current = state.order[0]; render(); }
      setSync('ok');
    } catch (e) { setSync(e.offline ? 'off' : 'err'); }
  }
  async function pullCurrent() {
    const g = G();
    if (!API_ON || !g || !state.account || !state.account.session || pushing.has(g.id) || dirty.has(g.id) || document.hidden) return;
    try {
      const r = await apiCall('GET', `/trips/${g.id}?rev=${g.rev || 0}`);
      if (r.trip) applyServer(r.trip, false);
      setSync('ok');
    } catch (e) {
      if (e.status === 404 || e.status === 403) markDirty(g.id);
      else setSync(e.offline ? 'off' : 'err');
    }
  }
  async function joinById(id) {
    if (!API_ON) return;
    try {
      toast('Opening trip…');
      const r = await apiCall('POST', `/trips/${id}/join`);
      const isNew = !state.groups[id];
      applyServer(r.trip, true);
      state.current = id;
      state.order = [id, ...state.order.filter((x) => x !== id)];
      const g = G();
      if (isNew) {
        if (meOf(g)) logEvent(g, 'trip.join', '', {});
        else setTimeout(() => toast('Tap your name on the Expenses tab so the group knows who you are.'), 1500);
      }
      save();
      ui.tab = 'expenses';
      render();
      toast(`${g.name} opened`);
    } catch (e) {
      toast(e.message || 'Couldn’t open the trip.');
    }
  }
  if (API_ON) {
    setInterval(pullCurrent, 12000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { pullCurrent(); flush(); } });
    window.addEventListener('online', () => { flush(); pullCurrent(); });
  }

  // ------------------------------------------------------------------ actions
  const ACTIONS = {
    tab: (d) => { ui.tab = d.tab; render(); window.scrollTo({ top: 0 }); },
    'switch-trip': () => openTripSwitcher(),
    'select-trip': (d) => {
      state.current = d.id;
      save();
      closeAllSheets();
      ui.search = '';
      ui.cat = 'all';
      render();
    },
    'new-trip': () => openNewTrip({ replace: sheetStack.length > 0 }),
    'edit-trip': () => (isAdmin(G()) ? openEditTrip() : toast('Only admins can rename the trip.')),
    account: () => openAccount(),
    'sign-out': () => signOut(),
    'retry-google': () => { $$('[data-gbtn]').forEach((el) => { delete el.dataset.ready; el.innerHTML = '<span class="hint">Loading Google sign-in…</span>'; }); renderGoogleButtons(); },
    'dismiss-nudge': () => { state.settings.hideNudge = true; save(); render(); },
    'log-kind': (d) => { ui.logKind = d.id; render(); },
    'make-admin': (d) => addAdmin(G(), d.email),
    'remove-admin': (d) => removeAdmin(G(), d.email),
    'delete-trip': () => confirmDeleteTrip(),
    'delete-trip-yes': () => {
      const g = G();
      if (API_ON && state.account) apiCall('DELETE', `/trips/${g.id}/access`).catch(() => {});
      delete state.groups[g.id];
      delete state.me[g.id];
      state.order = state.order.filter((x) => x !== g.id);
      state.current = state.order[0] || null;
      save();
      closeAllSheets();
      ui.tab = 'expenses';
      render();
      toast(API_ON ? `You left ${g.name}` : `${g.name} deleted`);
    },
    'add-expense': () => openExpenseForm(null),
    'open-expense': (d) => openExpenseDetail(d.id),
    'edit-expense': (d) => (canChange(G(), d.id) ? openExpenseForm(G().expenses.find((x) => x.id === d.id), { replace: true }) : toast(NO_PERM)),
    'delete-expense': (d) => (canChange(G(), d.id) ? softDelete(G(), 'expenses', d.id, 'Expense') : toast(NO_PERM)),
    'open-payment': (d) => openPaymentDetail(d.id),
    'delete-payment': (d) => (canChange(G(), d.id) ? softDelete(G(), 'payments', d.id, 'Payment') : toast(NO_PERM)),
    settle: (d) => openSettleForm({ from: d.from, to: d.to, amt: d.amt }),
    upi: (d) => openUpi(d.from, d.to, Number(d.amt)),
    remind: (d) => remind(d.from, d.to, Number(d.amt)),
    'set-me': (d) => {
      const g = G();
      const mine = state.account && members(g).find((m) => m.id !== d.id && (m.gEmail || '').toLowerCase() === myEmail());
      if (mine && !isAdmin(g)) { toast(`Your Google account is already linked to ${mine.name}. Ask an admin to change it.`); return; }
      const target = member(g, d.id);
      if (state.account && target && target.gEmail && target.gEmail.toLowerCase() !== myEmail()) { toast(`${target.name} is linked to another Google account.`); return; }
      state.me[g.id] = d.id;
      if (state.account) linkGoogle(g, d.id);
      const already = (g.log || []).some((l) => (l.act === 'trip.join' || l.act === 'trip.create') && (l.m === d.id || (l.e && l.e === myEmail())));
      if (!already) logEvent(g, 'trip.join', '', {});
      save();
      closeAllSheets();
      render();
      toast(`Got it, you’re ${nameOf(g, d.id)}`);
    },
    'add-member': () => openMemberForm(null),
    'edit-member': (d) => (canEditMember(G(), d.id) ? openMemberForm(d.id, { replace: sheetStack.length > 0 }) : toast('Only admins can edit other people’s details.')),
    'delete-member': (d) => {
      const g = G();
      const m = member(g, d.id);
      if (!m || memberUsed(g, m.id) || !isAdmin(g)) return;
      m.deleted = true;
      m.updatedAt = now();
      logEvent(g, 'mem.del', m.id, { t: m.name });
      if (state.me[g.id] === m.id) delete state.me[g.id];
      save();
      closeSheet();
      render();
      toast(`${m.name} removed`);
    },
    'open-person': (d) => openPerson(d.id),
    stats: () => openStats(),
    'add-me': () => {
      const g = G();
      const a = state.account;
      if (!g || !a) return;
      const taken = (n) => members(g).some((m) => m.name.toLowerCase() === n.toLowerCase());
      let name = (a.given || a.name || 'Me').slice(0, 30);
      if (taken(name)) name = (a.name || name).slice(0, 30);
      if (taken(name)) name = `${name.slice(0, 27)} ${a.email[0].toUpperCase()}`;
      const id = uid();
      g.members.push({ id, name, upi: '', phone: '', gEmail: a.email, gPic: a.picture, updatedAt: now() });
      state.me[g.id] = id;
      logEvent(g, 'mem.add', id, { t: `${name} (${a.email})` });
      logEvent(g, 'trip.join', '', {});
      save();
      render();
      toast(`Added you as ${name}`);
    },
    'toggle-simplify': () => { state.settings.simplify = !state.settings.simplify; save(); render(); },
    'cat-filter': (d) => { ui.cat = d.id; render(); },
    'clear-filters': () => { ui.search = ''; ui.cat = 'all'; render(); },
    'share-trip': () => openShare(),
    'import-link': () => openPasteLink(),
    'wa-summary': () => {
      const g = G();
      let link = linkCache[g.id] || '';
      if (link.length > 3000) link = '';
      window.open(waLink(summaryText(g, link)), '_blank', 'noopener');
    },
    'export-csv': () => exportCsv(),
    backup: () => backup(),
    restore: () => $('#restore-file').click(),
    'set-theme': (d) => { state.settings.theme = d.v; save(); render(); },
    install: async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      try { await deferredInstall.userChoice; } catch (e) { /* ignore */ }
      deferredInstall = null;
      render();
    },
    copy: async (d) => toast((await copyText(d.text)) ? 'Copied' : 'Couldn’t copy. Long-press to copy instead.'),
  };

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { e.preventDefault(); closeSheet(); return; }
    const t = e.target.closest('[data-act]');
    if (!t || t.tagName === 'SELECT') return;
    const fn = ACTIONS[t.dataset.act];
    if (fn) { e.preventDefault(); fn(t.dataset, t, e); }
  });

  document.addEventListener('submit', (e) => {
    const f = e.target.closest && e.target.closest('[data-admin-form]');
    if (!f) return;
    e.preventDefault();
    addAdmin(G(), f.elements.email.value);
  });

  $('#restore-file').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) restoreFromFile(file);
    e.target.value = '';
  });

  // Hover tooltip for chart marks (desktop; touch users get the visible labels).
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tip);
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { tip.classList.remove('show'); return; }
    tip.textContent = t.dataset.tip;
    const x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14);
    const y = Math.max(8, e.clientY - tip.offsetHeight - 12);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.classList.add('show');
  });

  // ------------------------------------------------------------- PWA & boot
  let deferredInstall = null;
  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (ui.tab === 'group') render();
  });
  window.addEventListener('appinstalled', () => { deferredInstall = null; toast('Installed. Find Split It Pal on your home screen.'); });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              toast('A new version is ready', { label: 'Reload', fn: () => location.reload() });
            }
          });
        });
      }).catch(() => { /* offline support is a bonus */ });
    });
  }

  function handleHash() {
    const t = location.hash.match(/trip=([a-z0-9]{1,40})/i);
    if (t) {
      try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      if (needsSignIn()) { pendingTrip = t[1]; render(); return; }
      joinById(t[1]);
      return;
    }
    const m = location.hash.match(/join=([A-Za-z0-9_-]+)/);
    if (!m) return;
    const code = m[1];
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    if (needsSignIn()) { pendingJoin = code; render(); return; }
    openImport(code);
  }
  window.addEventListener('hashchange', handleHash);

  render();
  handleHash();
  if (API_ON && state.account && state.account.session) pullAll();
  if (needsSignIn() && !inAppBrowser()) {
    setTimeout(() => loadGis().then(() => { try { window.google.accounts.id.prompt(); } catch (e) { /* ignore */ } }).catch(() => {}), 900);
  }

  // Exposed for automated tests only.
  window.__sip = { flush, pullAll, onGoogleCredential, isAdmin, evalAmount, distribute, computeOwed, simplify, pairwise, balances, mergeGroup, sanitizeGroup, encodeGroup, decodeGroup, get state() { return state; } };
})();
