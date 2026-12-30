{
const $ = s => document.querySelector(s), view = $('#view'), qBox = $('#q');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fold = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const nf = n => n.toLocaleString('en-GB');
const plural = (n, w) => `${nf(n)} ${w}${n === 1 ? '' : 's'}`;
let I = [], F = [], C = [], R = [], S = [], asof = '';
const GAP = {};                                       // where the unindexed issues are, per publication
let mark = null, markText = '', shown = 0;            // what the wall is highlighting
const slugI = new Map(), slugF = new Map(), slugC = new Map(), slugR = new Map();
const early = (a, b) => I[a].tm - I[b].tm || a - b;
const line = i => 'px'.includes(I[i].seq) ? 'p' : I[i].seq[0] === 'm' ? 'm' : 's';

// ---------- loading
async function load(name, tick) {
  const r = await fetch(`data/${name}.json`); if (!r.ok) throw Error(name);
  const rd = r.body.getReader(), parts = []; let x;
  while (!(x = await rd.read()).done) { parts.push(x.value); tick(x.value.length); }
  return JSON.parse(await new Blob(parts).text());
}
const issueSlug = i => i.seq === 'p' ? `prog-${i.n}` : i.seq === 'x' ? `xmas-${i.n}` : i.seq === 'm5' ? `meg-${i.n}` : i.seq[0] === 'm' ? `meg-${i.seq[1]}-${i.n}` : `issue-${i.n}`;
async function boot() {
  let got = 0; const tick = n => { got += n; $('#capl').textContent = `Loading the index… ${(got / 1e6).toFixed(1)} MB`; };
  const [a, b, c, d, e, m] = await Promise.all(['issues', 'strips', 'creators', 'runs', 'stories', 'meta'].map(n => load(n, tick)));
  I = a.map(([id, seq, n, label, date, yr, ok, dated, tm]) => ({ id, seq, n, label, date, yr, ok, dated, tm, st: [] }));
  F = b.map(([slug, name, aka]) => ({ slug, name, key: ' ' + fold(name + ' ' + aka.join(' ')), runs: [] }));
  C = c.map(([slug, name, aka]) => ({ slug, name, aka, key: ' ' + fold(name + ' ' + aka.join(' ')), st: [] }));
  R = d.map(([f, t, first, last, cut, p0]) => ({ f, t, first, last, cut, p0, st: [] }));
  S = e.map(([i, ty, t, r, f, pg, w, a, c, l, unk]) => ({ i, ty, t, r, f, pg, w, a, c, l, unk }));
  I.forEach((x, k) => { x.slug = issueSlug(x); slugI.set(x.slug, k); });
  F.forEach((x, k) => slugF.set(x.slug, k)); C.forEach((x, k) => slugC.set(x.slug, k));
  S.forEach((s, k) => {
    I[s.i].st.push(k); if (s.r >= 0) R[s.r].st.push(k);
    for (const c of new Set([...s.w, ...s.a, ...s.c, ...s.l])) C[c].st.push(k);
  });
  R.forEach((r, k) => {
    const fs = new Set(r.st.flatMap(x => S[x].f)); fs.forEach(f => F[f].runs.push(k));
    const who = new Set(r.st.flatMap(x => [...S[x].w, ...S[x].a]));
    r.key = ' ' + fold([...[...fs].map(f => F[f].name), r.t, ...new Set(r.st.map(x => S[x].t)), ...[...who].map(c => C[c].name)].join(' '));
  });
  // a run's address is its strip and title; the first issue is added only where that isn't unique
  const dup = {}, base = r => `${F[r.f].slug}-${fold(r.t).replace(/ /g, '-') || I[r.first].slug}`; for (const r of R) dup[base(r)] = (dup[base(r)] || 0) + 1;
  R.forEach((r, k) => { let s = base(r); if (dup[s] > 1) s += '-' + I[r.first].slug; while (slugR.has(s)) s += '-b'; r.slug = s; slugR.set(s, k); });
  asof = new Date(m[0] + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); $('#asof').textContent = asof;
  for (const l of 'pm') {
    const all = I.map((x, i) => i).filter(i => line(i) === l), end = all.findLast(i => I[i].ok), no = all.filter(i => !I[i].ok);
    const mid = no.filter(i => i < end); GAP[l] = { all: no, n: mid.length, a: mid[0], b: mid.at(-1) };
  }
  wallMap(); route(); store();
}

const PARTONLY = /^\(?(part|pt\.?|episode|chapter)\s+[\w-]+\)?$/i, partOnly = s => s.r >= 0 && PARTONLY.test(s.t) && R[s.r].t && fold(R[s.r].t).replace(/^the /, '') !== fold(F[R[s.r].f].name).replace(/^the /, '');
const nearGap = is => ['p', 'm'].some(l => GAP[l].n > 9 && is.some(i => i > GAP[l].a - 80 && i < GAP[l].b + 80));
const gapNote = tail => `<p class="note">${['p', 'm'].filter(l => GAP[l].n).map(l => `${plural(GAP[l].n, l === 'p' ? 'weekly prog' : 'Megazine')} between ${I[GAP[l].a].n} and ${I[GAP[l].b].n}`).join(' and ')} ${GAP.p.n + GAP.m.n === 1 ? 'has' : 'have'} no stories listed yet, ${tail} <a href="#help">Help fill the gap</a></p>`;
// ---------- ranges and names
const seqWord = { p: ['Prog', 'Progs'], x: ['Christmas prog', 'Christmas progs'], m1: ['Megazine Vol. 1', 'Megazine Vol. 1'], m2: ['Megazine Vol. 2', 'Megazine Vol. 2'], m3: ['Megazine Vol. 3', 'Megazine Vol. 3'], m4: ['Megazine Vol. 4', 'Megazine Vol. 4'], m5: ['Megazine', 'Megazine'] };
const nums = (list, link) => { // consecutive issue numbers become ranges
  const out = []; for (const i of list) { const l = out.at(-1); if (l && I[i].n === I[l[1]].n + 1) l[1] = i; else out.push([i, i]); }
  return out.map(([a, b]) => { const t = a === b ? I[a].n : `${I[a].n}–${I[b].n}`; return link ? `<a href="#${I[a].slug}">${t}</a>` : t; }).join(', ');
};
function where(list, link = true) {
  const by = {}; for (const i of [...new Set(list)].sort((a, b) => a - b)) (by[I[i].seq] ??= []).push(i);
  return Object.entries(by).map(([k, l]) => k === 's' ? l.map(i => link ? `<a href="#${I[i].slug}">${esc(I[i].label)}</a>` : esc(I[i].label)).join(', ') : `${seqWord[k][l.length > 1 ? 1 : 0]} ${nums(l, link)}`).join('; ');
}
const each = l => l.map(i => `<a href="#${I[i].slug}">${I[i].n}</a>`).join(' ');
const span = r => r.first === r.last ? `<a href="#${I[r.first].slug}">${esc(I[r.first].label)}</a>` :
  I[r.first].seq === I[r.last].seq && I[r.first].seq !== 's' ? `${seqWord[I[r.first].seq][1]} <a href="#${I[r.first].slug}">${I[r.first].n}</a>–<a href="#${I[r.last].slug}">${I[r.last].n}</a>` :
  `<a href="#${I[r.first].slug}">${esc(I[r.first].label)}</a> to <a href="#${I[r.last].slug}">${esc(I[r.last].label)}</a>`;
const who = (ids, max = 9) => ids.length ? ids.slice(0, max).map(c => `<a href="#by-${C[c].slug}">${esc(C[c].name)}</a>`).join(', ') + (ids.length > max ? ` and ${ids.length - max} more` : '') : '<small>not recorded</small>';
const uniq = (st, k) => { const m = new Map(); for (const x of st) for (const c of S[x][k]) m.set(c, (m.get(c) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
const when = i => I[i].dated ? esc(I[i].date) : I[i].yr ? `about ${I[i].yr}, exact date not recorded` : 'date not recorded';
const cutNote = r => r.cut & 1 ? `Starts earlier: the first episode indexed is part ${r.p0}.` : r.cut & 2 ? 'May continue into issues not yet indexed.' : '';
const stripLink = f => `<a href="#strip-${F[f].slug}">${esc(F[f].name)}</a>`;
const runLink = (k, text) => `<a href="#run-${R[k].slug}">${esc(text || R[k].t || 'Untitled')}</a>`;
function runRow(k, withStrip, st, list) {
  const r = R[k]; st ??= r.st; const own = have.size ? new Set(st.map(x => S[x].i).filter(i => have.has(i))).size : 0, tot = new Set(st.map(x => S[x].i)).size;
  return `<div class="row"><div>${withStrip ? stripLink(r.f) + '<br>' : ''}<b>${runLink(k)}</b>${cutNote(r) && !list ? `<br><small>${cutNote(r)}</small>` : ''}</div>
<div class="num">${list ? where(st.map(x => S[x].i)) : span(r)}<br><small>${plural(st.length, 'episode')}, ${I[r.first].yr || 'year not recorded'}${own ? `, <span class="mine">you have ${own === tot ? 'all' : own + ' of ' + tot}</span>` : ''}</small></div>
<div><small>Script</small> ${who(uniq(st, 'w'), 4)}<br><small>Art</small> ${who(uniq(st, 'a'), 4)}</div></div>`;
}
let more = null;
function rows(items, fn) { // long lists arrive a page at a time
  more = { items, fn, at: 0 }; return `<div id="rows"></div><div class="bar"><button class="btn" id="more" hidden></button></div>`;
}
function page() {
  if (!more || !$('#rows')) return; const { items, fn, at } = more;
  $('#rows').insertAdjacentHTML('beforeend', items.slice(at, at + 100).map(fn).join('')); more.at += 100;
  const left = items.length - more.at, b = $('#more'); b.hidden = left <= 0; b.textContent = `Show ${Math.min(100, left)} more of ${nf(left)}`;
}

// ---------- the wall: every issue of one publication, a column per year
const WALL = { p: { tab: 'Weekly progs', one: 'weekly prog' }, m: { tab: 'Megazine', one: 'Megazine' }, s: { tab: 'Specials', one: 'special or annual' } };
let on = 'p', pick = 'p', hover = -1;                 // the wall showing, and the one last chosen by hand
function wallMap() {
  for (const k in WALL) {
    const W = WALL[k], n = {}, is = I.map((x, i) => i).filter(i => line(i) === k); if (k !== 'p') is.sort(early);
    W.y0 = Math.min(...is.map(i => I[i].yr)); W.cells = []; W.at = new Map();
    for (const i of is) { const c = I[i].yr - W.y0, y = n[c] = (n[c] ?? -1) + 1; W.cells.push([c, y, i]); W.at.set(c + ',' + y, i); }
    W.cols = Math.max(...W.cells.map(c => c[0])) + 1; W.deep = Math.max(...Object.values(n)) + 1;
  }
  draw();
}
const onWall = k => mark ? WALL[k].cells.reduce((n, c) => n + mark.has(c[2]), 0) : 0;
function draw() {
  const W = WALL[on], cv = $('#wall'), w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1; if (!w || !W.cells) return;
  cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.scale(d, d);
  const cw = w / W.cols, ch = (h - 18) / W.deep, gx = Math.min(2, cw * .2), gy = ch > 3.6 ? 1 : .5;
  const partial = mark && have.size && mark !== have;
  for (const [c, y, i] of W.cells) {
    const lit = mark && mark.has(i);
    g.fillStyle = i === hover ? '#ffd9d1' : lit ? (!partial ? '#fff' : have.has(i) ? '#6fe3fb' : 'rgba(255,255,255,.72)') : !I[i].ok ? 'rgba(0,0,0,.09)' : mark ? 'rgba(0,0,0,.24)' : 'rgba(0,0,0,.5)';
    g.fillRect(c * cw, y * ch, cw - gx, ch - gy);
  }
  g.fillStyle = '#fff'; g.font = '500 13px Barlow,sans-serif'; g.textBaseline = 'bottom';
  const step = cw * 5 > 34 ? 5 : 10; for (let y = Math.ceil(W.y0 / step) * step; y < W.y0 + W.cols; y += step) if ((y - W.y0) * cw + 30 < w) g.fillText(y, (y - W.y0) * cw, h);
}
const wallRO = new ResizeObserver(draw); wallRO.observe($('#wall'));
document.fonts?.ready.then(draw);
const at = e => { const W = WALL[on]; if (!W.at) return -1; const b = $('#wall').getBoundingClientRect(), c = Math.floor((e.clientX - b.left) / b.width * W.cols), y = Math.floor((e.clientY - b.top) / (b.height - 18) * W.deep); return W.at.get(c + ',' + y) ?? -1; };
$('#wall').addEventListener('pointermove', e => { const i = at(e); if (i === hover) return; hover = i; draw(); caption(); });
$('#wall').addEventListener('pointerleave', () => { hover = -1; draw(); caption(); });
$('#wall').addEventListener('click', e => { const i = at(e); if (i >= 0) { pick = on; location.hash = I[i].slug; } });
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !WALL.p.cells) return; on = pick = b.dataset.wall; hover = -1; draw(); caption(); });
function caption() {
  const W = WALL[on], n = onWall(on);
  for (const b of $('#tabs').children) { const k = b.dataset.wall, c = onWall(k); b.setAttribute('aria-pressed', k === on); b.innerHTML = `${WALL[k].tab}${mark && mark.size > 1 ? ` <span>${nf(c)}</span>` : ''}`; }
  $('#capl').textContent = hover >= 0 ? `${I[hover].label}, ${I[hover].dated ? I[hover].date : 'about ' + I[hover].yr}${I[hover].ok ? '' : ' (not indexed yet)'}`
    : !mark ? `${on === 's' ? nf(W.cells.length) + ' specials and annuals' : plural(W.cells.length, W.one)}, one column per year. Click one to open it.` : !mark.size && mark === have ? 'Issues you add will light up here.' : mark.size === 1 ? markText : `${markText}: ${on === 's' ? plural(n, 'special') : plural(n, W.one)}`;
  $('#capr').textContent = mark && have.size && mark !== have && W.cells.some(c => mark.has(c[2]) && have.has(c[2])) ? 'Blue: in your collection' : W.cells.some(c => !I[c[2]].ok) ? 'Faint: not indexed yet' : '';
  $('#wall').setAttribute('aria-label', `Every ${W.one}, one column per year`);
}
function setMark(list, text) { // show the chosen wall, unless only another one has matches
  mark = list && (list instanceof Set ? list : new Set(list)); markText = text;
  const n = { p: onWall('p'), m: onWall('m'), s: onWall('s') }; on = !mark?.size || n[pick] ? pick : Object.keys(n).reduce((a, b) => n[b] > n[a] ? b : a);
  draw(); caption();
}

// ---------- page bar: how an issue's story pages divide between strips
const INK = ['#c92a16', '#007a94', '#9a6500', '#6a45b0', '#1f7a45', '#c03a75', '#2f5fd0', '#85532a', '#0b7d6e', '#b8500c'];
function tints(k) {
  const m = new Map(), used = new Set(); for (const i of I[k].st) { const s = S[i]; if (!'st'.includes(s.ty)) continue; let c = (s.f[0] ?? 3) % INK.length, n = 0; while (used.has(c) && n++ < INK.length) c = (c + 1) % INK.length; used.add(c); m.set(s, INK[c]); }
  return m;
}
function plan(k) { // one line per strip, each starting where the one before ended
  const t = [...tints(k)].filter(([s]) => s.pg); if (!t.length) return '';
  const sum = t.reduce((n, [s]) => n + s.pg, 0); let from = 0;
  return `<div class="plan">${t.map(([s, ink]) => { const x = from / sum * 100, w = s.pg / sum * 100; from += s.pg;
    return `<span>${esc(s.f.length ? F[s.f[0]].name : s.t || 'Strip')}</span><span class="track"><i style="margin-left:${x}%;width:${w}%;background:${ink}"></i><small${x + w > 80 ? ` class="in" style="right:${100 - x}%"` : ` style="left:${x + w}%"`}>${s.pg}</small></span>`; }).join('')}
<span></span><small>${plural(Math.round(sum * 10) / 10, 'story page')}, in reading order</small></div>`;
}

// ---------- views
const V = {
  home() {
    setMark(null);
    const last = I.findLastIndex((x, i) => x.seq === 'p' && x.ok), latest = [];
    for (const k of I[last].st) { const s = S[k]; if (s.ty === 's' && s.r >= 0) latest.push(s.r); }
    return `<h2>Find any strip, creator or prog</h2>
<p class="lead">${nf(I.length)} issues and ${nf(S.filter(s => 'st'.includes(s.ty)).length)} story episodes, from prog 1 in 1977 to prog ${I[last].n}, with the Megazine, specials and annuals.</p>
<ul class="try"><li><a href="#strip-brink">Brink, latest run</a></li><li><a href="#by-henry-flint">Henry Flint, all artwork</a></li><li><a href="#prog-500">Prog 500</a></li><li><a href="#collection">Add my collection</a></li></ul>
${GAP.p.n + GAP.m.n ? gapNote('so anything printed only in those won’t show up in a search.') : ''}
<h3>Running in prog ${I[last].n}</h3>${plan(last)}${latest.map(r => runRow(r, true)).join('')}`;
  },
  strips() {
    setMark(null);
    const l = F.map((f, k) => [f, k, f.runs.reduce((n, r) => n + R[r].st.length, 0)]).filter(x => x[2]).sort((a, b) => fold(a[0].name).replace(/^the /, '').localeCompare(fold(b[0].name).replace(/^the /, '')));
    return `<h2>${l.length} strips</h2><p class="sub">With the number of episodes indexed.</p><ul class="cols">${l.map(([f, k, n]) => `<li>${stripLink(k)} <small>${n}</small></li>`).join('')}</ul>`;
  },
  creators() {
    setMark(null);
    const l = C.map((c, k) => [c, k, new Set(c.st.map(x => S[x].i)).size]).filter(x => x[2] > 9).sort((a, b) => b[2] - a[2]);
    return `<h2>Creators</h2><p class="sub">The ${l.length} people credited in ten or more issues, most first. Search finds the rest.</p><ul class="cols">${l.map(([c, k, n]) => `<li>${who([k])} <small>${nf(n)}</small></li>`).join('')}</ul>`;
  },
  strip(k) {
    const f = F[k], all = f.runs.slice().sort((a, b) => early(R[a].first, R[b].first)), is = [...new Set(all.flatMap(r => R[r].st.map(x => S[x].i)))];
    const pr = all.filter(r => line(R[r].first) === 'p'), L = R[pr.length ? pr.reduce((a, b) => R[b].first >= R[a].first ? b : a) : all.at(-1)];
    setMark(is, f.name);
    const one = f.slug === 'one-off-strips', lead = one ? '' : L.first === L.last ? `Most recently in ${span(L)}${L.t ? `, “${runLink(R.indexOf(L))}”` : ''}.` : `The latest run${L.t ? `, “${runLink(R.indexOf(L))}”,` : ''} ${L.cut & 1 ? 'is indexed from' : 'starts in'} <a href="#${I[L.first].slug}"><b>${esc(I[L.first].label.toLowerCase())}</b></a> and ${L.cut & 2 ? 'is indexed up to' : 'ends in'} <a href="#${I[L.last].slug}"><b>${esc(I[L.last].label.toLowerCase())}</b></a>.`;
    const late = nearGap(is);
    const list = () => { let l = all.slice(); if (st.pub) l = l.filter(r => line(R[r].first) === st.pub); if (st.mine) l = l.filter(r => R[r].st.some(x => have.has(S[x].i))); if (!st.old) l.reverse(); return l; };
    const l = list();
    return `<h2>${esc(f.name)}</h2>${lead && `<p class="lead">${lead}</p>`}
<p class="sub">${plural(all.length, one ? 'story' : 'run').replace('storys', 'stories')} indexed. Script: ${who(uniq(all.flatMap(r => R[r].st), 'w'), 5)}. Art: ${who(uniq(all.flatMap(r => R[r].st), 'a'), 5)}.</p>
${late ? gapNote('so some runs may be missing or cut short.') : ''}
<div class="bar"><button class="btn" data-set="old" aria-pressed="${!!st.old}">Oldest first</button>${pubSel(is)}${mineBtn()}</div>
${l.length ? rows(l, r => runRow(r)) : '<p>No runs match these filters.</p>'}`;
  },
  run(k) {
    const r = R[k], eps = r.st.map(x => S[x]), is = [...new Set(eps.map(s => s.i))], f = F[r.f], pages = Math.round(eps.reduce((n, s) => n + s.pg, 0) * 10) / 10;
    setMark(is, r.t || f.name);
    const roles = [['w', 'Script'], ['a', 'Art'], ['c', 'Colours'], ['l', 'Letters']], all = Object.fromEntries(roles.map(([q]) => [q, uniq(r.st, q)])), same = q => eps.every(s => s[q].slice().sort().join() === eps[0][q].slice().sort().join());
    const sib = f.runs.filter(x => R[x].f === r.f).sort((a, b) => early(R[a].first, R[b].first)), at = sib.indexOf(k), nav = (x, w) => x === undefined ? '' : `<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="#run-${R[x].slug}">${w}: ${esc(R[x].t || I[R[x].first].label)}</a>`;
    const got = is.filter(i => have.has(i)), miss = is.filter(i => !have.has(i)), y = [I[r.first].yr, I[r.last].yr], one = f.slug === 'one-off-strips';
    return `<p class="sub" style="margin:0 0 4px">${stripLink(r.f)}</p><h2>${esc(r.t || 'Untitled')}</h2>
<p class="lead">${span(r)}</p><p class="sub">${plural(eps.length, 'episode')}${pages ? `, ${plural(pages, 'page')}` : ''}${y[0] ? `, ${y[0] === y[1] ? y[0] : y[0] + ' to ' + y[1]}` : ''}</p>
${cutNote(r) ? `<p class="note">${cutNote(r)}</p>` : ''}
<p>${roles.filter(([q]) => all[q].length && !(q === 'c' && all.c.join() === all.a.join())).map(([q, w]) => `<small class="lb">${w}</small> ${who(all[q])}`).join('<br>')}</p>
${have.size ? `<p class="mine">${!got.length ? 'None of this run is in your collection.' : miss.length ? `You have ${got.length} of ${is.length} issues.` : 'You have the whole run.'}</p>${got.length && miss.length ? `<p>Missing: ${where(miss)}</p>` : ''}` : ''}
<h3>${eps.length > 1 ? 'Episodes' : 'Episode'}</h3>
${eps.map(s => `<div class="ep"><a href="#${I[s.i].slug}">${esc(I[s.i].label)}</a><div>${esc(s.t || 'Untitled')}${roles.slice(0, 2).filter(([q]) => !same(q)).map(([q, w]) => `<br><small>${w}</small> ${who(s[q])}`).join('')}</div><div class="pg"><small>${s.pg ? plural(s.pg, 'page') : ''}</small>${have.has(s.i) ? '<br><span class="mine">Have it</span>' : ''}</div></div>`).join('')}
${one ? '' : `<div class="bar">${nav(sib[at - 1], 'Previous run')}${nav(sib[at + 1], 'Next run')}</div>`}`;
  },
  by(k) {
    const c = C[k], roles = { a: 'Art', w: 'Script', c: 'Colours', l: 'Letters', v: 'Covers' };
    const has = (s, r) => r === 'v' ? s.ty === 'c' && s.a.includes(k) : s.ty !== 'c' && s[r].includes(k);
    const cnt = Object.fromEntries(Object.keys(roles).map(r => [r, c.st.filter(x => has(S[x], r)).length])), avail = Object.keys(roles).filter(r => cnt[r]);
    if (!avail.includes(st.role)) st.role = avail.slice().sort((a, b) => cnt[b] - cnt[a])[0]; if (!st.role) return V.none();
    let all = c.st.filter(x => has(S[x], st.role)), l = all; const is = [...new Set(all.map(x => S[x].i))];
    if (st.pub) l = l.filter(x => line(S[x].i) === st.pub); if (st.mine) l = l.filter(x => have.has(S[x].i));
    const t = fold(st.t); if (t) l = l.filter(x => hit(' ' + fold([S[x].t, ...S[x].f.map(f => F[f].name)].join(' ')), t));
    const li = [...new Set(l.map(x => S[x].i))], n = q => li.filter(i => line(i) === q).length;
    setMark(li, `${c.name}, ${roles[st.role].toLowerCase()}`);
    const by = new Map(), loose = []; for (const x of l) S[x].r >= 0 && st.role !== 'v' ? (by.get(S[x].r) || by.set(S[x].r, []).get(S[x].r)).push(x) : loose.push(x);
    let rs = [...by].sort((a, b) => early(S[a[1][0]].i, S[b[1][0]].i)); if (!st.old) rs.reverse();
    const parts = [n('p') && plural(n('p'), 'weekly prog'), n('m') && plural(n('m'), 'Megazine'), n('s') && plural(n('s'), 'special or annual').replace('annuals', 'annuals').replace('special or', n('s') > 1 ? 'specials or' : 'special or')].filter(Boolean);
    return `<h2>${esc(c.name)}</h2>${c.aka.length ? `<p class="sub">Also credited as ${esc(c.aka.join(', '))}</p>` : ''}
<div class="bar" role="group" aria-label="Kind of work">${avail.map(r => `<button class="btn" data-role="${r}" aria-pressed="${st.role === r}">${roles[r]} <small>${nf(cnt[r])}</small></button>`).join('')}</div>
<div class="bar"><input type="text" id="t" value="${esc(st.t || '')}" placeholder="Filter by strip or title" aria-label="Filter by strip or title"><button class="btn" data-set="old" aria-pressed="${!!st.old}">Oldest first</button>${pubSel(is)}${mineBtn()}</div>
<p class="lead">${parts.length ? parts.join(', ') : 'Nothing matches these filters'}${st.mine && parts.length ? ' in your collection' : ''}${have.size && !st.mine && li.length ? `. <span class="mine">You have ${nf(li.filter(i => have.has(i)).length)} of these ${nf(li.length)}.</span>` : '.'}</p>
${nearGap(c.st.map(x => S[x].i)) ? gapNote('so these totals may be too low.') : ''}
${loose.length ? `<h3>${st.role === 'v' ? 'Covers' : 'Illustrations, articles and other pages'}</h3><p class="num">${where(loose.map(x => S[x].i))}</p>` : ''}
${rs.length ? (loose.length ? '<h3>Strips</h3>' : '') + rows(rs, ([r, xs]) => runRow(r, true, xs, true)) : ''}`;
  },
  issue(k) {
    const tint = tints(k), x = I[k], own = have.has(k), ln = line(k), near = d => I[k + d] && line(k + d) === ln ? k + d : -1;
    setMark([k], x.label);
    const T = { s: '', c: 'Cover', t: 'Text story', i: 'Illustration', f: 'Article' };
    const card = s => {
      const r = s.r >= 0 && R[s.r], cs = [['w', 'Script'], ['a', 'Art'], ['c', 'Colours'], ['l', 'Letters']].filter(([q]) => (s[q].length || s.unk.includes(q)) && !(q === 'c' && s.c.join() === s.a.join()));
      const foot = s.ty === 'c' ? [] : [s.pg && plural(s.pg, 'page'), r && r.st.length > 1 && `part of the run in ${where([r.first]) === where([r.last]) ? 'this issue' : span(r).replace(/^P/, 'p')}`].filter(Boolean);
      const find = [ln === 'm' ? 'Judge Dredd ' + x.label : ln === 'p' ? '2000 AD ' + x.label : x.label, 'cover', ...s.a.slice(0, 2).map(c => C[c].name)].join(' ');
      const see = s.ty === 'c' ? `<p><small>See it:</small> <a href="https://www.google.com/search?tbm=isch&amp;q=${encodeURIComponent(find)}">image search</a> &nbsp; <a href="https://www.comics.org/issue/${x.id}/">Grand Comics Database</a></p>` : '';
      return `<div class="cr${s.ty === 'c' ? ' cover' : ''}"><h4>${s.ty === 'c' && s.f.length ? 'Cover: ' : ''}${tint.has(s) ? `<span class="dot" style="background:${tint.get(s)}"></span>` : ''}${s.f.map(stripLink).join(', ') || T[s.ty] || 'Strip'}${s.f.length && 'tif'.includes(s.ty) ? ` <small>${T[s.ty].toLowerCase()}</small>` : ''}</h4>${s.r >= 0 && (s.t || r.st.length > 1) ? `<p class="ti">${runLink(s.r, partOnly(s) ? `${r.t}, ${s.t}` : s.t)}</p>` : s.t ? `<p class="ti">${esc(s.t)}</p>` : ''}
${cs.length ? `<p>${cs.map(([q, w]) => `<small>${w}</small> ${who(s[q])}`).join(' &nbsp; ')}</p>` : ''}${foot.length ? `<p><small>${foot.join(', ')}</small></p>` : ''}${partOnly(s) ? `<p><small>Listed at the GCD as just “${esc(s.t)}”; the story name here comes from the rest of the run. <a href="https://www.comics.org/issue/${x.id}/">Add it there</a></small></p>` : ''}${see}</div>`; };
    const L = x.st.map(i => S[i]), main = L.filter(s => 'st'.includes(s.ty)), cov = L.filter(s => s.ty === 'c'), rest = L.filter(s => 'if'.includes(s.ty)), nav = (d, w) => near(d) < 0 ? '' : `<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="#${I[near(d)].slug}">${w}: ${esc(I[near(d)].label)}</a>`;
    return `<h2>${esc(x.label)}</h2><p class="sub">${when(k)}. <a href="https://www.comics.org/issue/${x.id}/">See it at the Grand Comics Database</a></p>
<div class="bar"><button class="btn own" data-own="${k}" aria-pressed="${own}">${own ? 'In my collection' : 'Add to my collection'}</button>${nav(-1, 'Previous')}${nav(1, 'Next')}</div>
${x.ok ? '' : '<p class="note">The stories in this issue haven’t been indexed yet. If you have a copy, you can <a href="https://www.comics.org/issue/' + x.id + '/">add them at the Grand Comics Database</a>. <a href="#help">How it works</a></p>'}
${cov.map(card).join('')}${plan(k)}${main.map(card).join('')}${rest.length ? '<h3>Also inside</h3>' + rest.map(card).join('') : ''}`;
  },
  search(q) {
    const t = fold(q), out = [];
    const m = t.match(/^(prog|p|meg|megazine|issue)?\s*(\d{1,4})$/), isMeg = m && /^meg/.test(m[1] || '');
    if (m) I.forEach((x, k) => { if (x.n === +m[2] && x.seq !== 's' && (!m[1] || (isMeg ? x.seq[0] === 'm' : line(k) === 'p'))) out.push(k); });
    const rank = x => (x.key === ' ' + t ? 0 : x.key.startsWith(' ' + t) ? 1 : 2), top = (A, n) => A.map((x, k) => [x, k, n(x)]).filter(x => x[2] && hit(x[0].key, t)).sort((a, b) => rank(a[0]) - rank(b[0]) || b[2] - a[2]);
    const fs = top(F, f => f.runs.length), cs = top(C, c => c.st.length);
    let rs = R.map((r, k) => k).filter(k => hit(R[k].key, t)); const few = rs.length; rs.sort((a, b) => early(R[b].first, R[a].first));
    const is = [...new Set([...out, ...rs.flatMap(r => R[r].st.map(x => S[x].i))])]; setMark(is, `“${q}”`);
    if (!out.length && !fs.length && !cs.length && !few) return `<h2>Nothing found for “${esc(q)}”</h2><p class="sub">Try fewer words, or a surname. It may also be in an issue that isn’t indexed yet.</p>`;
    return `<h2>Results for “${esc(q)}”</h2>
${out.length ? `<h3>Issues</h3><ul class="try">${out.map(k => `<li><a href="#${I[k].slug}">${esc(I[k].label)}</a></li>`).join('')}</ul>` : ''}
${fs.length ? `<h3>Strips</h3><ul class="try">${fs.slice(0, 12).map(([f, k]) => `<li>${stripLink(k)}</li>`).join('')}</ul>` : ''}
${cs.length ? `<h3>Creators</h3><ul class="try">${cs.slice(0, 12).map(([c, k]) => `<li>${who([k])}</li>`).join('')}</ul>` : ''}
${few ? `<h3>${few === 1 ? '1 story' : nf(few) + ' stories'}, latest first</h3>` + rows(rs, r => runRow(r, true)) : ''}`;
  },
  collection() {
    const c = s => I.reduce((n, x, i) => n + (x.seq === s && have.has(i) ? 1 : 0), 0), tot = s => I.filter(x => x.seq === s).length;
    setMark(have, 'Your collection');
    const hint = { p: '1 to ' + I.findLast(x => x.seq === 'p').n, x: 'Prog 2000 to Prog 2015', m1: '1 to 20', m2: '1 to 83', m3: '1 to 79', m4: '1 to 18', m5: '201 onwards' };
    const sp = I.map((x, i) => [x, i]).filter(x => x[0].seq === 's').sort((a, b) => a[0].label.localeCompare(b[0].label, 'en', { numeric: true }));
    return `<h2>My collection</h2><p class="lead">Type the numbers you own, such as <b>1-500, 520, 1100-1250</b>.</p>
<p class="sub"><span id="saved">${esc(saveMsg)}</span> <button class="aslink" data-backup="go">Back up</button></p>
<div style="margin-top:16px">${Object.entries(LISTS).map(([s, n]) => `<div class="fld"><label for="c-${s}">${n}<small>${hint[s]}</small></label><textarea id="c-${s}" data-seq="${s}" rows="1" spellcheck="false">${esc(text(s))}</textarea><p id="n-${s}">${nf(c(s))} of ${nf(tot(s))}</p></div>`).join('')}</div>
<h3>Specials, annuals and sister titles</h3><div class="cols">${sp.map(([x, i]) => `<label class="tick"><input type="checkbox" data-tick="${i}"${have.has(i) ? ' checked' : ''}><span>${esc(x.label)}</span></label>`).join('')}</div>
<h3>Weekly progs you’re missing</h3><p id="miss" class="num">${missing()}</p>
<h3 id="backuphead" tabindex="-1">Back up or move your collection</h3><p class="sub">Your list is saved only in this browser, and clearing the browser’s data deletes it. Keep a copy somewhere safe, or use one to move your list to another browser or phone.</p>
<div class="bar"><button class="btn" data-backup="copy">Copy as text</button><button class="btn" data-backup="file">Save as a file</button></div>
<div class="fld"><label for="restore">Bring a copy back<small>Paste it here, or choose a file</small></label><textarea id="restore" rows="3" spellcheck="false">${esc(found?.t)}</textarea><p><input type="file" id="restorefile" accept=".txt,text/plain" aria-label="Choose a saved collection file"></p></div>
<div id="backup" role="status">${backupMsg()}</div>`;
  },
  help() {
    setMark([...GAP.p.all, ...GAP.m.all], 'No stories listed yet');
    const mine = [...GAP.p.all, ...GAP.m.all].filter(i => have.has(i)), by = new Map(); S.forEach(s => partOnly(s) && (by.get(s.r) || by.set(s.r, []).get(s.r)).push(s.i));
    const part = [...by].sort((a, b) => early(b[1][0], a[1][0]));
    return `<h2>Help fill the gaps</h2><p class="lead">Every credit here comes from the Grand Comics Database, which volunteers write. Add an issue there and everyone benefits, not just this site.</p>
<ol class="steps"><li>Make a free account at <a href="https://www.comics.org/">comics.org</a>.</li><li>Pick an issue below that you have a copy of, and open its Grand Comics Database page from there.</li><li>Add each story’s title, page count and credits, taken from your copy.</li><li>Once a change is accepted there, it appears here the next time this index updates. It was last updated on ${esc(asof)}.</li></ol>
${mine.length ? `<h3>Ones you have</h3><p class="num">${where(mine)}</p>` : ''}
<h3>Weekly progs with no stories listed</h3><p class="num">${GAP.p.all.length ? each(GAP.p.all) : 'None. Every prog is indexed.'}</p>
<h3>Megazines with no stories listed</h3><p class="num">${GAP.m.all.length ? each(GAP.m.all) : 'None. Every Megazine is indexed.'}</p>
${part.length ? `<h3>Episodes missing their story name</h3><p class="sub">Listed only as “Part Two” or similar. The story name shown is worked out from the rest of the run, so check it against your copy.</p>${part.slice(0, 40).map(([r, is]) => `<div class="row"><div>${stripLink(R[r].f)}<br><b>${runLink(r)}</b></div><div class="num">${where(is)}</div><div></div></div>`).join('')}` : ''}`;
  },
  none: () => (setMark(null), '<h2>That page isn’t here</h2><p class="sub">Search above, or <a href="#home">start again</a>.</p>'),
};
const hit = (key, t) => t.split(' ').every(w => key.includes(' ' + w));
const pubSel = is => { const L = { p: 'Weekly prog', m: 'Megazine', s: 'Specials' }, a = Object.keys(L).filter(p => is.some(i => line(i) === p)); return a.length < 2 ? '' : `<select id="pub" aria-label="Publication"><option value="">All publications</option>${a.map(p => `<option value="${p}"${st.pub === p ? ' selected' : ''}>${L[p]}</option>`).join('')}</select>`; };
const mineBtn = () => have.size ? `<button class="btn own" data-set="mine" aria-pressed="${!!st.mine}">Only in my collection</button>` : '<a href="#collection">Add your collection to filter by it</a>';

// ---------- collection
let have = new Set(), saveMsg = 'Loading your saved collection…', save = null, ready = false;
const text = s => nums(I.map((x, i) => i).filter(i => I[i].seq === s && have.has(i))).replaceAll('–', '-');
const missing = () => { const m = I.map((x, i) => i).filter(i => I[i].seq === 'p' && !have.has(i)); return !m.length ? 'None. You have every one.' : m.length === I.filter(x => x.seq === 'p').length ? 'Add some numbers above and the gaps will be listed here.' : `${plural(m.length, 'prog')}: ${nums(m)}`; };
function parse(s, seq) {
  const map = new Map(); I.forEach((x, i) => x.seq === seq && map.set(x.n, i)); const got = new Set(), bad = [];
  for (const b of s.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean)) {
    const m = b.match(/^#?(\d+)(?:\s*(?:-|–|—|to)\s*#?(\d+))?$/i); if (!m) { bad.push(b); continue; }
    let a = +m[1], z = +(m[2] || m[1]); if (a > z) [a, z] = [z, a]; let any = 0;
    for (const [n, i] of map) if (n >= a && n <= z) { got.add(i); any = 1; } if (!any || !map.has(a) || !map.has(z)) bad.push(b);
  } return { got, bad };
}
const LISTS = { p: 'Weekly progs', x: 'Christmas progs', m1: 'Megazine Vol. 1', m2: 'Megazine Vol. 2', m3: 'Megazine Vol. 3', m4: 'Megazine Vol. 4', m5: 'Megazine' };
const pack = () => ({ ...Object.fromEntries(['p', 'x', 'm1', 'm2', 'm3', 'm4', 'm5'].map(s => [s, text(s)])), s: [...have].filter(i => I[i].seq === 's').map(i => I[i].id) });
function unpack(d) { const h = new Set(); for (const s of ['p', 'x', 'm1', 'm2', 'm3', 'm4', 'm5']) if (d?.[s]) parse(String(d[s]), s).got.forEach(i => h.add(i)); const by = new Map(I.map((x, i) => [x.id, i])); for (const id of d?.s || []) if (by.has(id)) h.add(by.get(id)); return h; }
const say = m => { saveMsg = m; const e = $('#saved'); if (e) e.textContent = m; };
let timer, chain = Promise.resolve();
function changed() { if (!ready) return; undo = null; backupSay = ''; showBackup(); say('Saving…'); clearTimeout(timer); timer = setTimeout(() => { const d = pack(); chain = chain.then(() => save(d)).then(() => say(okMsg)).catch(() => say('Couldn’t save that change. Check your connection, then edit the list again.')); }, 500); }
let okMsg = '';
async function store() {
  const lock = b => { ready = !b; if (location.hash === '#collection') lockUI(); };
  try {
    const db = await window.claude?.use?.('db'), user = await window.claude?.use?.('user'), id = user && await user.id();
    if (db && id) {
      const doc = db.doc(`data/users/${id}/collection`), snap = await doc.get();
      save = d => doc.set(d); okMsg = 'Saved privately to your account. It’s there on any device you’re signed in on.';
      have = unpack(snap.exists ? snap.data() : null); lock(false); say(snap.exists ? okMsg : 'Changes save by themselves, privately to your account.'); refresh(); return;
    }
    let d = null; try { d = JSON.parse(localStorage.getItem('prog-index') || 'null'); } catch {}
    save = async d => localStorage.setItem('prog-index', JSON.stringify(d)); okMsg = 'Saved in this browser only.';
    have = unpack(d); lock(false); say('Changes are saved in this browser only.'); refresh();
  } catch { say('Your saved collection couldn’t be loaded, so changes are turned off. Reload the page to try again.'); }
}
// Backups are plain text, one list or special per line. People keep these, so older ones must always load.
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const backupText = () => [`Prog index collection, ${today()}`, ...Object.entries(LISTS).filter(([s]) => text(s)).map(([s, n]) => `${n}: ${text(s)}`),
  ...[...have].filter(i => I[i].seq === 's').sort((a, b) => a - b).map(i => `Special ${I[i].id}: ${I[i].label}`)].join('\n') + '\n';
function readBackup(t) {
  const names = new Map(Object.entries(LISTS).map(([s, n]) => [fold(n), s])), ids = new Map(I.map((x, i) => [x.id, i])), got = new Set(), bad = []; let seq = '';
  for (const raw of t.split(/\r\n?|\n/)) {
    const l = raw.replace(/^[\s>\uFEFF]+/, '').trim(); if (!l || /^prog index collection/i.test(l)) continue; // email replies add ">"
    const sp = l.match(/^special (\d+)\b/i), m = l.match(/^([^:]+):(.*)$/);
    if (sp) { seq = ''; ids.has(+sp[1]) ? got.add(ids.get(+sp[1])) : bad.push(l); continue; }
    let list = l; if (m) { seq = names.get(fold(m[1])) || ''; list = m[2]; }
    if (!seq || !m && !/^[\d\s,;–—-]+$/.test(l)) { bad.push(l); continue; } // a line of bare numbers carries on the list above, in case an email wrapped it
    const r = parse(list, seq); r.got.forEach(i => got.add(i)); bad.push(...r.bad.map(b => `${LISTS[seq]} ${b}`));
  } return { got, bad, t };
}
let found = null, undo = null, backupSay = '';          // a copy waiting to be brought back, and the list as it was before the last one
function backupMsg() {
  const said = backupSay ? `<p>${esc(backupSay)}</p>` : '';
  if (!found) return `${said}${undo ? '<div class="bar"><button class="btn" data-backup="undo">Undo</button></div>' : ''}`;
  const { got, bad } = found, add = [...got].filter(i => !have.has(i)).length, lose = [...have].filter(i => !got.has(i)).length;
  return `${said}<p><b>${plural(got.size, 'issue')} found${got.size ? add ? `, ${nf(add)} not in your collection yet` : ', all in your collection already' : ''}.</b></p>
${bad.length ? `<p class="bad">Not recognised: ${esc(bad.slice(0, 5).join('; '))}${bad.length > 5 ? ` and ${nf(bad.length - 5)} more` : ''}</p>` : ''}
${got.size && lose ? `<p class="sub">Replacing would remove ${plural(lose, 'issue')} that ${lose === 1 ? 'isn’t' : 'aren’t'} in this copy.</p>` : ''}
<div class="bar">${add ? '<button class="btn own" aria-pressed="true" data-backup="add">Add to my collection</button>' : ''}${got.size && lose ? '<button class="btn" data-backup="replace">Replace my collection</button>' : ''}</div>`;
}
const showBackup = () => { const e = $('#backup'); if (e) e.innerHTML = backupMsg(); };
async function backup(what) {
  if (!ready) return;
  if (what === 'go') { const h = $('#backuphead'); h.focus({ preventScroll: true }); h.scrollIntoView(); return; }
  if (what === 'copy' || what === 'file') {
    const t = backupText();
    if (!have.size) backupSay = 'Your collection is empty, so there’s nothing to copy yet.';
    else if (what === 'copy') { try { await navigator.clipboard.writeText(t); backupSay = `Copied ${plural(have.size, 'issue')}. Paste it into a note or an email to yourself.`; } catch { backupSay = 'Your browser didn’t allow copying. Try “Save as a file” instead.'; } }
    else {
      const d = new Date(), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' }));
      a.download = `prog-index-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); backupSay = `Made a file listing ${plural(have.size, 'issue')}.`;
    }
    showBackup(); return;
  }
  const old = have;
  if (what === 'undo' && undo) { have = undo; changed(); backupSay = 'Put back as it was.'; }
  else if (found && (what === 'add' || what === 'replace')) {
    have = what === 'add' ? new Set([...have, ...found.got]) : new Set(found.got); changed(); undo = old; found = null;
    backupSay = `${what === 'add' ? `Added ${plural(have.size - old.size, 'issue')}` : 'Replaced'}. You now have ${plural(have.size, 'issue')}.`;
  } else return;
  refresh(); (view.querySelector('[data-backup=undo]') || view.querySelector('[data-backup=copy]'))?.focus();
}
const lockUI = () => view.querySelectorAll('textarea,[data-tick],[data-backup],#restorefile').forEach(e => e.disabled = !ready);
const refresh = () => { const y = scrollY; route(true); scrollTo(0, y); };

// ---------- moving about
let st = {}, now = '', typed = '';
function route(keep) {
  if (!I.length) return; const h = decodeURIComponent(location.hash.slice(1)); if (keep !== true && h !== now) { st = {}; } now = h;
  let html; more = null; const m = h.match(/^(strip|by|run)-(.+)$/);
  if (typed && keep === true || typed && !h) html = V.search(typed);
  else if (slugI.has(h)) html = V.issue(slugI.get(h));
  else if (m && m[1] === 'strip' && slugF.has(m[2])) html = V.strip(slugF.get(m[2]));
  else if (m && m[1] === 'run' && slugR.has(m[2])) html = V.run(slugR.get(m[2]));
  else if (m && m[1] === 'by' && slugC.has(m[2])) html = V.by(slugC.get(m[2]));
  else html = !h || h === 'home' ? V.home() : V[h] && ['strips', 'creators', 'collection', 'help'].includes(h) ? V[h]() : V.none();
  view.innerHTML = html; page(); lockUI();
}
addEventListener('hashchange', () => { found = null; backupSay = ''; typed = ''; qBox.value = ''; route(); if (view.getBoundingClientRect().top < 0) view.scrollIntoView(); });
let wait; const search = () => { typed = qBox.value.trim(); route(true); };
qBox.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(search, 160); });
$('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(wait); search(); const t = fold(typed).match(/^(?:prog )?(\d+)$/); if (t && slugI.has('prog-' + t[1])) location.hash = 'prog-' + t[1]; });
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'); if (a && typed && a.getAttribute('href') === location.hash) { typed = ''; qBox.value = ''; route(); }
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'more') page();
  else if (b.dataset.role) { st.role = b.dataset.role; route(true); view.querySelector(`[data-role=${st.role}]`)?.focus(); }
  else if (b.dataset.set) { const k = b.dataset.set; st[k] = !st[k]; refresh(); view.querySelector(`[data-set=${k}]`)?.focus(); }
  else if (b.dataset.backup) backup(b.dataset.backup);
  else if (b.dataset.own && ready) { const i = +b.dataset.own; have.has(i) ? have.delete(i) : have.add(i); changed(); refresh(); view.querySelector('[data-own]')?.focus(); }
});
view.addEventListener('change', async e => {
  if (e.target.id === 'restorefile' && e.target.files[0]) { const t = await e.target.files[0].text(), b = $('#restore'); if (b) { b.value = t; b.dispatchEvent(new Event('input', { bubbles: true })); } }
  if (e.target.id === 'pub') { st.pub = e.target.value; refresh(); $('#pub')?.focus(); }
  if (e.target.dataset.tick) { const i = +e.target.dataset.tick; e.target.checked ? have.add(i) : have.delete(i); changed(); }
});
view.addEventListener('input', e => {
  if (e.target.id === 't') { st.t = e.target.value; const p = e.target.selectionStart; refresh(); const t = $('#t'); t.focus(); t.setSelectionRange(p, p); }
  if (e.target.id === 'restore') { backupSay = ''; found = e.target.value.trim() ? readBackup(e.target.value) : null; showBackup(); }
  const s = e.target.dataset.seq; if (!s) return;
  const { got, bad } = parse(e.target.value, s); I.forEach((x, i) => { if (x.seq === s) got.has(i) ? have.add(i) : have.delete(i); }); changed();
  const n = $('#n-' + s); n.textContent = `${nf(got.size)} of ${nf(I.filter(x => x.seq === s).length)}` + (bad.length ? `. Check: ${bad.slice(0, 4).join(', ')}` : ''); n.className = bad.length ? 'bad' : '';
  $('#miss').innerHTML = missing(); setMark(have, 'Your collection');
});
window.claude?.hot?.snapshot?.(() => ({ q: qBox.value }));
window.claude?.hot?.ready?.(d => { if (d?.q) { qBox.value = d.q; typed = d.q; route(true); } });
boot().catch(() => { $('#capl').textContent = ''; view.innerHTML = '<h2>The index didn’t load</h2><p class="sub">Check your connection and reload the page.</p>'; });
}
