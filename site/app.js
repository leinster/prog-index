{
const $ = s => document.querySelector(s), view = $('#view'), qBox = $('#q');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fold = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const nf = n => n.toLocaleString('en-GB');
const plural = (n, w) => `${nf(n)} ${w}${n === 1 ? '' : 's'}`;
let I = [], F = [], C = [], R = [], S = [], asof = '';
const GAP = {};                                       // where the unindexed issues are, per publication
let mark = null, markText = '', shown = 0;            // what the wall is highlighting
const slugI = new Map(), slugF = new Map(), slugC = new Map();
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
function runRow(k, withStrip, st, list) {
  const r = R[k]; st ??= r.st; const own = have.size ? new Set(st.map(x => S[x].i).filter(i => have.has(i))).size : 0, tot = new Set(st.map(x => S[x].i)).size;
  return `<div class="row"><div>${withStrip ? stripLink(r.f) + '<br>' : ''}<b>${esc(r.t || 'Untitled')}</b>${cutNote(r) && !list ? `<br><small>${cutNote(r)}</small>` : ''}</div>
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

// ---------- the wall of progs
let cells = [], cellAt = new Map(), y0 = 1977, cols = 50, deep = 53;
function wallMap() {
  const n = {}; cells = [];
  I.forEach((x, i) => { if (line(i) !== 'p') return; const c = x.yr - y0; n[c] = (n[c] || 0) + 1; cells.push([c, n[c] - 1, i]); cellAt.set(c + ',' + (n[c] - 1), i); });
  cols = Math.max(...cells.map(c => c[0])) + 1; deep = Math.max(...Object.values(n)); draw();
}
let hover = -1;
function draw() {
  const cv = $('#wall'), w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1; if (!w || !cells.length) return;
  cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.scale(d, d);
  const cw = w / cols, ch = (h - 18) / deep, gx = Math.min(2, cw * .2), gy = ch > 3.6 ? 1 : .5;
  const partial = mark && have.size && mark !== have;
  for (const [c, y, i] of cells) {
    const on = mark && mark.has(i);
    g.fillStyle = on ? (partial && !have.has(i) ? 'rgba(255,255,255,.72)' : '#fff') : !I[i].ok ? 'rgba(0,0,0,.09)' : mark ? 'rgba(0,0,0,.24)' : 'rgba(0,0,0,.5)';
    if (i === hover) g.fillStyle = '#ffd9d1';
    g.fillRect(c * cw, y * ch, cw - gx, ch - gy);
    if (on && partial && have.has(i)) { g.fillStyle = '#6fe3fb'; g.fillRect(c * cw, y * ch, cw - gx, ch - gy); }
  }
  g.fillStyle = '#fff'; g.font = '500 13px Barlow,sans-serif'; g.textBaseline = 'bottom';
  const step = cw * 5 > 34 ? 5 : 10; for (let y = 1980; y <= y0 + cols - 1; y += step) if ((y - y0) * cw + 30 < w) g.fillText(y, (y - y0) * cw, h);
}
const wallRO = new ResizeObserver(draw); wallRO.observe($('#wall'));
document.fonts?.ready.then(draw);
const at = e => { const b = $('#wall').getBoundingClientRect(), c = Math.floor((e.clientX - b.left) / b.width * cols), y = Math.floor((e.clientY - b.top) / (b.height - 18) * deep); return cellAt.get(c + ',' + y) ?? -1; };
$('#wall').addEventListener('pointermove', e => { const i = at(e); if (i === hover) return; hover = i; draw(); caption(); });
$('#wall').addEventListener('pointerleave', () => { hover = -1; draw(); caption(); });
$('#wall').addEventListener('click', e => { const i = at(e); if (i >= 0) location.hash = I[i].slug; });
function caption() {
  $('#capl').textContent = hover >= 0 ? `${I[hover].label}, ${I[hover].dated ? I[hover].date : 'about ' + I[hover].yr}${I[hover].ok ? '' : ' (not indexed yet)'}` : markText;
  $('#capr').textContent = mark && have.size && mark !== have && [...mark].some(i => have.has(i)) ? 'Blue: in your collection' : 'Faint: not indexed yet';
}
function setMark(list, text) {
  mark = list && (list instanceof Set ? list : new Set(list)); markText = text; draw(); caption();
}

// ---------- page bar: how an issue's story pages divide between strips
const INK = ['#c92a16', '#007a94', '#9a6500', '#6a45b0', '#1f7a45', '#c03a75', '#2f5fd0', '#85532a', '#0b7d6e', '#b8500c'];
function tints(k) {
  const m = new Map(), used = new Set(); for (const i of I[k].st) { const s = S[i]; if (!'st'.includes(s.ty)) continue; let c = (s.f[0] ?? 3) % INK.length, n = 0; while (used.has(c) && n++ < INK.length) c = (c + 1) % INK.length; used.add(c); m.set(s, INK[c]); }
  return m;
}
function plan(k, names) {
  const t = [...tints(k)].filter(([s]) => s.pg); if (!t.length) return '';
  const sum = Math.round(t.reduce((n, [s]) => n + s.pg, 0) * 10) / 10, name = s => esc(s.f.length ? F[s.f[0]].name : s.t || 'Strip');
  return `<div class="plan"><div class="seg" role="img" aria-label="${t.map(([s]) => `${name(s)}, ${plural(s.pg, 'page')}`).join('; ')}">${t.map(([s, ink]) => `<span style="flex:${s.pg} 1 0;background:${ink}" title="${name(s)}, ${plural(s.pg, 'page')}">${s.pg / sum > .045 ? s.pg : ''}</span>`).join('')}</div>
<p>${names ? t.map(([s, ink]) => `<span class="k"><span class="dot" style="background:${ink}"></span>${name(s)}</span>`).join('') : `${plural(sum, 'story page')}, in reading order`}</p></div>`;
}

// ---------- views
const progsOnly = l => new Set(l.filter(i => line(i) === 'p'));
const V = {
  home() {
    const p = cells.length, ok = cells.filter(c => I[c[2]].ok).length;
    setMark(null, `${nf(p)} weekly progs, one column per year. Click one to open it.`);
    const last = I.findLastIndex((x, i) => x.seq === 'p' && x.ok), latest = [];
    for (const k of I[last].st) { const s = S[k]; if (s.ty === 's' && s.r >= 0) latest.push(s.r); }
    return `<h2>Find any strip, creator or prog</h2>
<p class="lead">${nf(I.length)} issues and ${nf(S.filter(s => 'st'.includes(s.ty)).length)} story episodes, from prog 1 in 1977 to prog ${I[last].n}, with the Megazine, specials and annuals.</p>
<ul class="try"><li><a href="#strip-brink">Brink, latest run</a></li><li><a href="#by-henry-flint">Henry Flint, all artwork</a></li><li><a href="#prog-500">Prog 500</a></li><li><a href="#collection">Add my collection</a></li></ul>
${GAP.p.n + GAP.m.n ? gapNote('so anything printed only in those won’t show up in a search.') : ''}
<h3>Running in prog ${I[last].n}</h3>${plan(last, true)}${latest.map(r => runRow(r, true)).join('')}`;
  },
  strips() {
    setMark(null, 'Every weekly prog, one column per year.');
    const l = F.map((f, k) => [f, k, f.runs.reduce((n, r) => n + R[r].st.length, 0)]).filter(x => x[2]).sort((a, b) => fold(a[0].name).replace(/^the /, '').localeCompare(fold(b[0].name).replace(/^the /, '')));
    return `<h2>${l.length} strips</h2><p class="sub">With the number of episodes indexed.</p><ul class="cols">${l.map(([f, k, n]) => `<li>${stripLink(k)} <small>${n}</small></li>`).join('')}</ul>`;
  },
  creators() {
    setMark(null, 'Every weekly prog, one column per year.');
    const l = C.map((c, k) => [c, k, new Set(c.st.map(x => S[x].i)).size]).filter(x => x[2] > 9).sort((a, b) => b[2] - a[2]);
    return `<h2>Creators</h2><p class="sub">The ${l.length} people credited in ten or more issues, most first. Search finds the rest.</p><ul class="cols">${l.map(([c, k, n]) => `<li>${who([k])} <small>${nf(n)}</small></li>`).join('')}</ul>`;
  },
  strip(k) {
    const f = F[k], all = f.runs.slice().sort((a, b) => early(R[a].first, R[b].first)), is = [...new Set(all.flatMap(r => R[r].st.map(x => S[x].i)))];
    const pr = all.filter(r => line(R[r].first) === 'p'), L = R[pr.length ? pr.reduce((a, b) => R[b].first >= R[a].first ? b : a) : all.at(-1)];
    const ps = progsOnly(is); setMark(ps, ps.size ? `${f.name}: ${plural(ps.size, 'weekly prog')}` : `${f.name}: not in the weekly prog`);
    const one = f.slug === 'one-off-strips', lead = one ? '' : L.first === L.last ? `Most recently in ${span(L)}${L.t ? `, “${esc(L.t)}”` : ''}.` : `The latest run${L.t ? `, “${esc(L.t)}”,` : ''} ${L.cut & 1 ? 'is indexed from' : 'starts in'} <a href="#${I[L.first].slug}"><b>${esc(I[L.first].label.toLowerCase())}</b></a> and ${L.cut & 2 ? 'is indexed up to' : 'ends in'} <a href="#${I[L.last].slug}"><b>${esc(I[L.last].label.toLowerCase())}</b></a>.`;
    const late = nearGap(is);
    const list = () => { let l = all.slice(); if (st.pub) l = l.filter(r => line(R[r].first) === st.pub); if (st.mine) l = l.filter(r => R[r].st.some(x => have.has(S[x].i))); if (!st.old) l.reverse(); return l; };
    const l = list();
    return `<h2>${esc(f.name)}</h2>${lead && `<p class="lead">${lead}</p>`}
<p class="sub">${plural(all.length, one ? 'story' : 'run').replace('storys', 'stories')} indexed. Script: ${who(uniq(all.flatMap(r => R[r].st), 'w'), 5)}. Art: ${who(uniq(all.flatMap(r => R[r].st), 'a'), 5)}.</p>
${late ? gapNote('so some runs may be missing or cut short.') : ''}
<div class="bar"><button class="btn" data-set="old" aria-pressed="${!!st.old}">Oldest first</button>${pubSel(is)}${mineBtn()}</div>
${l.length ? rows(l, r => runRow(r)) : '<p>No runs match these filters.</p>'}`;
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
    setMark(progsOnly(li), `${c.name}, ${roles[st.role].toLowerCase()}: ${plural(n('p'), 'weekly prog')}`);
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
    setMark(ln === 'p' ? [k] : [], ln === 'p' ? x.label : `${x.label} is outside the weekly run`);
    const T = { s: '', c: 'Cover', t: 'Text story', i: 'Illustration', f: 'Article' };
    const card = s => {
      const r = s.r >= 0 && R[s.r], cs = [['w', 'Script'], ['a', 'Art'], ['c', 'Colours'], ['l', 'Letters']].filter(([q]) => (s[q].length || s.unk.includes(q)) && !(q === 'c' && s.c.join() === s.a.join()));
      const foot = s.ty === 'c' ? [] : [s.pg && plural(s.pg, 'page'), r && r.st.length > 1 && `part of the run in ${where([r.first]) === where([r.last]) ? 'this issue' : span(r).replace(/^P/, 'p')}`].filter(Boolean);
      const find = [ln === 'm' ? 'Judge Dredd ' + x.label : ln === 'p' ? '2000 AD ' + x.label : x.label, 'cover', ...s.a.slice(0, 2).map(c => C[c].name)].join(' ');
      const see = s.ty === 'c' ? `<p><small>See it:</small> <a href="https://www.google.com/search?tbm=isch&amp;q=${encodeURIComponent(find)}">image search</a> &nbsp; <a href="https://www.comics.org/issue/${x.id}/">Grand Comics Database</a></p>` : '';
      return `<div class="cr"><h4>${tint.has(s) ? `<span class="dot" style="background:${tint.get(s)}"></span>` : ''}${s.f.map(stripLink).join(', ') || T[s.ty] || 'Strip'}${s.f.length && 'tif'.includes(s.ty) ? ` <small>${T[s.ty].toLowerCase()}</small>` : ''}</h4>${s.t ? `<p class="ti">${partOnly(s) ? esc(r.t) + ', ' : ''}${esc(s.t)}</p>` : ''}
${cs.length ? `<p>${cs.map(([q, w]) => `<small>${w}</small> ${who(s[q])}`).join(' &nbsp; ')}</p>` : ''}${foot.length ? `<p><small>${foot.join(', ')}</small></p>` : ''}${partOnly(s) ? `<p><small>Listed at the GCD as just “${esc(s.t)}”; the story name here comes from the rest of the run. <a href="https://www.comics.org/issue/${x.id}/">Add it there</a></small></p>` : ''}${see}</div>`; };
    const L = x.st.map(i => S[i]), main = L.filter(s => 'st'.includes(s.ty)), cov = L.filter(s => s.ty === 'c'), rest = L.filter(s => 'if'.includes(s.ty)), nav = (d, w) => near(d) < 0 ? '' : `<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="#${I[near(d)].slug}">${w}: ${esc(I[near(d)].label)}</a>`;
    return `<h2>${esc(x.label)}</h2><p class="sub">${when(k)}. <a href="https://www.comics.org/issue/${x.id}/">See it at the Grand Comics Database</a></p>
<div class="bar"><button class="btn own" data-own="${k}" aria-pressed="${own}">${own ? 'In my collection' : 'Add to my collection'}</button>${nav(-1, 'Previous')}${nav(1, 'Next')}</div>
${x.ok ? '' : '<p class="note">The stories in this issue haven’t been indexed yet. If you have a copy, you can <a href="https://www.comics.org/issue/' + x.id + '/">add them at the Grand Comics Database</a>. <a href="#help">How it works</a></p>'}
${plan(k)}${main.map(card).join('')}${cov.length ? `<h3>${cov.length > 1 ? 'Covers' : 'Cover'}</h3>` + cov.map(card).join('') : ''}${rest.length ? '<h3>Also inside</h3>' + rest.map(card).join('') : ''}`;
  },
  search(q) {
    const t = fold(q), out = [];
    const m = t.match(/^(prog|p|meg|megazine|issue)?\s*(\d{1,4})$/), isMeg = m && /^meg/.test(m[1] || '');
    if (m) I.forEach((x, k) => { if (x.n === +m[2] && x.seq !== 's' && (!m[1] || (isMeg ? x.seq[0] === 'm' : line(k) === 'p'))) out.push(k); });
    const rank = x => (x.key === ' ' + t ? 0 : x.key.startsWith(' ' + t) ? 1 : 2), top = (A, n) => A.map((x, k) => [x, k, n(x)]).filter(x => x[2] && hit(x[0].key, t)).sort((a, b) => rank(a[0]) - rank(b[0]) || b[2] - a[2]);
    const fs = top(F, f => f.runs.length), cs = top(C, c => c.st.length);
    let rs = R.map((r, k) => k).filter(k => hit(R[k].key, t)); const few = rs.length; rs.sort((a, b) => early(R[b].first, R[a].first));
    const is = [...new Set([...out, ...rs.flatMap(r => R[r].st.map(x => S[x].i))])]; setMark(progsOnly(is), `“${q}”: ${plural(progsOnly(is).size, 'weekly prog')}`);
    if (!out.length && !fs.length && !cs.length && !few) return `<h2>Nothing found for “${esc(q)}”</h2><p class="sub">Try fewer words, or a surname. It may also be in an issue that isn’t indexed yet.</p>`;
    return `<h2>Results for “${esc(q)}”</h2>
${out.length ? `<h3>Issues</h3><ul class="try">${out.map(k => `<li><a href="#${I[k].slug}">${esc(I[k].label)}</a></li>`).join('')}</ul>` : ''}
${fs.length ? `<h3>Strips</h3><ul class="try">${fs.slice(0, 12).map(([f, k]) => `<li>${stripLink(k)}</li>`).join('')}</ul>` : ''}
${cs.length ? `<h3>Creators</h3><ul class="try">${cs.slice(0, 12).map(([c, k]) => `<li>${who([k])}</li>`).join('')}</ul>` : ''}
${few ? `<h3>${few === 1 ? '1 story' : nf(few) + ' stories'}, latest first</h3>` + rows(rs, r => runRow(r, true)) : ''}`;
  },
  collection() {
    const c = s => I.reduce((n, x, i) => n + (x.seq === s && have.has(i) ? 1 : 0), 0), tot = s => I.filter(x => x.seq === s).length;
    setMark(have, have.size ? `Your collection: ${plural(progsOnly([...have]).size, 'weekly prog')}` : 'Progs you add will light up here.');
    const FL = [['p', 'Weekly progs', '1 to ' + I.findLast(x => x.seq === 'p').n], ['x', 'Christmas progs', 'Prog 2000 to Prog 2015'], ['m1', 'Megazine Vol. 1', '1 to 20'], ['m2', 'Megazine Vol. 2', '1 to 83'], ['m3', 'Megazine Vol. 3', '1 to 79'], ['m4', 'Megazine Vol. 4', '1 to 18'], ['m5', 'Megazine', '201 onwards']];
    const sp = I.map((x, i) => [x, i]).filter(x => x[0].seq === 's').sort((a, b) => a[0].label.localeCompare(b[0].label, 'en', { numeric: true }));
    return `<h2>My collection</h2><p class="lead">Type the numbers you own, such as <b>1-500, 520, 1100-1250</b>.</p>
<p class="sub" id="saved">${esc(saveMsg)}</p>
<div style="margin-top:16px">${FL.map(([s, n, r]) => `<div class="fld"><label for="c-${s}">${n}<small>${r}</small></label><textarea id="c-${s}" data-seq="${s}" rows="1" spellcheck="false">${esc(text(s))}</textarea><p id="n-${s}">${nf(c(s))} of ${nf(tot(s))}</p></div>`).join('')}</div>
<h3>Specials, annuals and sister titles</h3><div class="cols">${sp.map(([x, i]) => `<label class="tick"><input type="checkbox" data-tick="${i}"${have.has(i) ? ' checked' : ''}><span>${esc(x.label)}</span></label>`).join('')}</div>
<h3>Weekly progs you’re missing</h3><p id="miss" class="num">${missing()}</p>`;
  },
  help() {
    setMark(GAP.p.all, `${plural(GAP.p.all.length, 'weekly prog')} with no stories listed yet`);
    const mine = [...GAP.p.all, ...GAP.m.all].filter(i => have.has(i)), by = new Map(); S.forEach(s => partOnly(s) && (by.get(s.r) || by.set(s.r, []).get(s.r)).push(s.i));
    const part = [...by].sort((a, b) => early(b[1][0], a[1][0]));
    return `<h2>Help fill the gaps</h2><p class="lead">Every credit here comes from the Grand Comics Database, which volunteers write. Add an issue there and everyone benefits, not just this site.</p>
<ol class="steps"><li>Make a free account at <a href="https://www.comics.org/">comics.org</a>.</li><li>Pick an issue below that you have a copy of, and open its Grand Comics Database page from there.</li><li>Add each story’s title, page count and credits, taken from your copy.</li><li>Once a change is accepted there, it appears here the next time this index updates. It was last updated on ${esc(asof)}.</li></ol>
${mine.length ? `<h3>Ones you have</h3><p class="num">${where(mine)}</p>` : ''}
<h3>Weekly progs with no stories listed</h3><p class="num">${GAP.p.all.length ? each(GAP.p.all) : 'None. Every prog is indexed.'}</p>
<h3>Megazines with no stories listed</h3><p class="num">${GAP.m.all.length ? each(GAP.m.all) : 'None. Every Megazine is indexed.'}</p>
${part.length ? `<h3>Episodes missing their story name</h3><p class="sub">Listed only as “Part Two” or similar. The story name shown is worked out from the rest of the run, so check it against your copy.</p>${part.slice(0, 40).map(([r, is]) => `<div class="row"><div>${stripLink(R[r].f)}<br><b>${esc(R[r].t)}</b></div><div class="num">${where(is)}</div><div></div></div>`).join('')}` : ''}`;
  },
  none: () => (setMark(null, ''), '<h2>That page isn’t here</h2><p class="sub">Search above, or <a href="#home">start again</a>.</p>'),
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
const pack = () => ({ ...Object.fromEntries(['p', 'x', 'm1', 'm2', 'm3', 'm4', 'm5'].map(s => [s, text(s)])), s: [...have].filter(i => I[i].seq === 's').map(i => I[i].id) });
function unpack(d) { const h = new Set(); for (const s of ['p', 'x', 'm1', 'm2', 'm3', 'm4', 'm5']) if (d?.[s]) parse(String(d[s]), s).got.forEach(i => h.add(i)); const by = new Map(I.map((x, i) => [x.id, i])); for (const id of d?.s || []) if (by.has(id)) h.add(by.get(id)); return h; }
const say = m => { saveMsg = m; const e = $('#saved'); if (e) e.textContent = m; };
let timer, chain = Promise.resolve();
function changed() { if (!ready) return; say('Saving…'); clearTimeout(timer); timer = setTimeout(() => { const d = pack(); chain = chain.then(() => save(d)).then(() => say(okMsg)).catch(() => say('Couldn’t save that change. Check your connection, then edit the list again.')); }, 500); }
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
const lockUI = () => view.querySelectorAll('textarea,[data-tick]').forEach(e => e.disabled = !ready);
const refresh = () => { const y = scrollY; route(true); scrollTo(0, y); };

// ---------- moving about
let st = {}, now = '', typed = '';
function route(keep) {
  if (!I.length) return; const h = decodeURIComponent(location.hash.slice(1)); if (keep !== true && h !== now) { st = {}; } now = h;
  let html; more = null; const m = h.match(/^(strip|by)-(.+)$/);
  if (typed && keep === true || typed && !h) html = V.search(typed);
  else if (slugI.has(h)) html = V.issue(slugI.get(h));
  else if (m && m[1] === 'strip' && slugF.has(m[2])) html = V.strip(slugF.get(m[2]));
  else if (m && m[1] === 'by' && slugC.has(m[2])) html = V.by(slugC.get(m[2]));
  else html = !h || h === 'home' ? V.home() : V[h] && ['strips', 'creators', 'collection', 'help'].includes(h) ? V[h]() : V.none();
  view.innerHTML = html; page(); lockUI();
}
addEventListener('hashchange', () => { typed = ''; qBox.value = ''; route(); if (view.getBoundingClientRect().top < 0) view.scrollIntoView(); });
let wait; const search = () => { typed = qBox.value.trim(); route(true); };
qBox.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(search, 160); });
$('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(wait); search(); const t = fold(typed).match(/^(?:prog )?(\d+)$/); if (t && slugI.has('prog-' + t[1])) location.hash = 'prog-' + t[1]; });
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'); if (a && typed && a.getAttribute('href') === location.hash) { typed = ''; qBox.value = ''; route(); }
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'more') page();
  else if (b.dataset.role) { st.role = b.dataset.role; route(true); view.querySelector(`[data-role=${st.role}]`)?.focus(); }
  else if (b.dataset.set) { const k = b.dataset.set; st[k] = !st[k]; refresh(); view.querySelector(`[data-set=${k}]`)?.focus(); }
  else if (b.dataset.own && ready) { const i = +b.dataset.own; have.has(i) ? have.delete(i) : have.add(i); changed(); refresh(); view.querySelector('[data-own]')?.focus(); }
});
view.addEventListener('change', e => {
  if (e.target.id === 'pub') { st.pub = e.target.value; refresh(); $('#pub')?.focus(); }
  if (e.target.dataset.tick) { const i = +e.target.dataset.tick; e.target.checked ? have.add(i) : have.delete(i); changed(); }
});
view.addEventListener('input', e => {
  if (e.target.id === 't') { st.t = e.target.value; const p = e.target.selectionStart; refresh(); const t = $('#t'); t.focus(); t.setSelectionRange(p, p); }
  const s = e.target.dataset.seq; if (!s) return;
  const { got, bad } = parse(e.target.value, s); I.forEach((x, i) => { if (x.seq === s) got.has(i) ? have.add(i) : have.delete(i); }); changed();
  const n = $('#n-' + s); n.textContent = `${nf(got.size)} of ${nf(I.filter(x => x.seq === s).length)}` + (bad.length ? `. Check: ${bad.slice(0, 4).join(', ')}` : ''); n.className = bad.length ? 'bad' : '';
  $('#miss').innerHTML = missing(); setMark(have, `Your collection: ${plural(progsOnly([...have]).size, 'weekly prog')}`);
});
window.claude?.hot?.snapshot?.(() => ({ q: qBox.value }));
window.claude?.hot?.ready?.(d => { if (d?.q) { qBox.value = d.q; typed = d.q; route(true); } });
boot().catch(() => { $('#capl').textContent = ''; view.innerHTML = '<h2>The index didn’t load</h2><p class="sub">Check your connection and reload the page.</p>'; });
}
