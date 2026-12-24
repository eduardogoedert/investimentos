{
'use strict';
// ---------- estado ----------
// armazenamento: no app hospedado, as chaves de SYNC também vão para a nuvem
const SYNC = ['manuais', 'edits', 'exig', 'alvo', 'meus', 'faixas', 'proj', 'despesa', 'hist', 'fechos', 'bens', 'acomp', 'avisos', 'nomes'];
const LS = {
  getItem: k => localStorage.getItem(k),
  // toda gravação passa por aqui: é o único ponto que alimenta o Histórico (nenhuma tela registra por conta própria)
  setItem: (k, v) => { v = String(v); let ant = null; try { ant = localStorage.getItem(k); } catch (_) {} localStorage.setItem(k, v); try { if (k !== 'hist' && k !== 'fechos' && k !== 'avisos' && k !== 'nomes' && SYNC.includes(k) && ant !== v) histReg(k, ant, v); } catch (_) {} if (LS.sobe && SYNC.includes(k)) { if (k === 'manuais') manReg(ant, v); LS.sobe(k, v); } },
  sobe: null,
};
// ---------- lançamentos na nuvem: um registro para cada um ----------
// Em `_man`, cada lançamento é um campo próprio, com a assinatura do conteúdo como nome: dois aparelhos lançando ao mesmo tempo somam em vez de um
// apagar o outro. Valor = "ordem|lançamento"; vazio = excluído. O que ainda não subiu fica em `manOps`, neste aparelho, até a nuvem confirmar.
const manH = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return 'm' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
const manMapa = txt => { let l = []; try { l = JSON.parse(txt || '[]'); } catch (_) {} const m = new Map(), n = {}; for (const x of Array.isArray(l) ? l : []) { const j = JSON.stringify(x), h = manH(j); n[h] = (n[h] || 0) + 1; m.set(n[h] > 1 ? h + '_' + n[h] : h, j); } return m; };
const manOps = () => { try { return JSON.parse(localStorage.getItem('manOps') || '{}') || {}; } catch (_) { return {}; } };
const manVal = (t, i, j) => String(t).padStart(13, '0') + '.' + String(i).padStart(5, '0') + '|' + j;
function manReg(ant, v) {
  const a = manMapa(ant), b = manMapa(v), o = manOps(), t = Date.now(); let i = 0;
  for (const [k, j] of b) if (!a.has(k)) o[k] = manVal(t, i++, j);
  for (const k of a.keys()) if (!b.has(k)) o[k] = '';
  localStorage.setItem('manOps', JSON.stringify(o));
}
// junta o que veio da nuvem com o que falta subir; devolve a lista nova em texto, ou null se nada mudou. `extra` = campos a gravar na nuvem
function manJunta(rem, local) {
  const extra = {}, ops = manOps(), velho = typeof rem._man === 'object' && rem._man ? null : rem.manuais ?? local, sig = typeof rem.manuais === 'string' ? manH(rem.manuais) : '';
  let base = rem._man || {};
  // primeira vez (lista única antiga) ou aparelho com versão antiga do app que ainda gravou na lista única: traz o que faltar
  if (velho != null || (sig && sig !== rem._manL)) { const nv = {}; let i = 0; for (const [k, j] of manMapa(velho ?? rem.manuais)) { if (!(k in base)) nv[k] = manVal(velho != null ? 0 : Date.now(), i, j); i++; } extra._man = nv; extra._manL = sig; base = { ...base, ...nv }; }
  if (Object.keys(ops).length) extra._man = { ...(extra._man || {}), ...ops };
  const ef = { ...base, ...ops }, at = manMapa(local), ks = Object.keys(ef).filter(k => ef[k]);
  const txt = ks.length === at.size && ks.every(k => at.has(k)) ? null : '[' + ks.map(k => ef[k]).sort().map(x => x.slice(x.indexOf('|') + 1)).join(',') + ']';
  return { txt, extra: Object.keys(extra).length ? extra : null };
}
function manEnvia(campos) {
  const o = manOps(), env = campos || (Object.keys(o).length ? { _man: o } : null); if (!env || !NV) return;
  NV.F.setDoc(NV.rAj, env, { merge: true }).then(() => { const r = manOps(); for (const k in o) if (r[k] === o[k]) delete r[k]; localStorage.setItem('manOps', JSON.stringify(r)); }).catch(() => toast('Não foi possível salvar na nuvem.'));
}
let D = null; let DEB = null, DEBH = {}, DEB_P = null, IDX = null; // debêntures (arquivos do robô)                 // dados importados
// ---------- histórico: registro central ----------
const HIST = { pend: [], t: 0, mudo: false, fixo: null, quem: 'Você' };
const hJ = (x, pad) => { if (x == null || x === '') return pad; try { return JSON.parse(x); } catch (_) { return x; } };
const hEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const hObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const hLista = () => { const l = hJ(localStorage.getItem('hist'), []); return Array.isArray(l) ? l : []; };
function histReg(k, ant, v) {
  if (HIST.mudo) return;
  const P = HIST.pend;
  if (k === 'manuais') {
    const a = hJ(ant, []), b = hJ(v, []); if (!Array.isArray(a) || !Array.isArray(b)) return;
    const ra = a.map(x => JSON.stringify(x));
    for (const it of b) { const t = JSON.stringify(it), i = ra.indexOf(t); if (i >= 0) { ra.splice(i, 1); continue; } const j = P.findIndex(o => o.c === k && o.m === '-' && JSON.stringify(o.it) === t); if (j >= 0) P.splice(j, 1); else P.push({ c: k, m: '+', it }); }
    for (const t of ra) { const j = P.findIndex(o => o.c === k && o.m === '+' && JSON.stringify(o.it) === t); if (j >= 0) P.splice(j, 1); else P.push({ c: k, m: '-', it: JSON.parse(t) }); }
  } else {
    const desce = p => p.length === 0 || (p.length === 1 && (k === 'edits' || k === 'meus' || k === 'bens' || (k === 'proj' && (p[0] === 'emp' || p[0] === 'meu'))));
    const dif = (x, y, p) => {
      if (desce(p) && (hObj(x) || hObj(y)) && (x == null || hObj(x)) && (y == null || hObj(y))) { for (const q of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) dif((x || {})[q], (y || {})[q], [...p, q]); return; }
      if (hEq(x, y)) return;
      const j = P.findIndex(o => o.c === k && !o.m && hEq(o.p, p));
      if (j >= 0) { const o = P[j]; if (y === undefined) delete o.d; else o.d = y; if (hEq(o.a, o.d)) P.splice(j, 1); return; }
      const o = { c: k, p }; if (x !== undefined) o.a = x; if (y !== undefined) o.d = y;
      if (k === 'edits') { try { const id = p[0], it = id.startsWith('rf') ? D.rendaFixa[+id.slice(2)] : D.outros[+id.slice(2)]; if (it) o.n = { nome: id.startsWith('rf') ? it.tipo || it.nome : it.nome, saldo: it.tipo === 'saldo', conta: it.conta }; if (!('a' in o)) { const b0 = HIST.base?.[id.slice(0, 2)]?.[+id.slice(2)]?.[p[1]]; if (b0 !== undefined) o.b = b0; } } catch (_) {} }
      P.push(o);
    };
    dif(hJ(ant, undefined), hJ(v, undefined), []);
  }
  clearTimeout(HIST.t); HIST.t = setTimeout(histFecha, 900);
}
// escritas em sequência viram uma entrada só
function histFecha() {
  clearTimeout(HIST.t); const ops = HIST.pend.splice(0); const fixo = HIST.fixo; HIST.fixo = null; if (!ops.length) return null;
  try {
    const e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), q: HIST.quem, n: ops.length, ops: ops.slice(0, 400) };
    if (ops.length > 400) e.par = true; if (fixo) { e.tf = fixo.t; e.df = fixo.d; }
    let l = [e, ...hLista()].slice(0, 50), txt = JSON.stringify(l);
    while (txt.length > 250000 && l.length > 1) { l.pop(); txt = JSON.stringify(l); }
    LS.setItem('hist', txt); try { atuTopo(); } catch (_) {}
    if (D && location.hash === '#historico' && !dlg.open) mostrar();
    return e.id;
  } catch (_) { return null; }
}
addEventListener('pagehide', () => { try { histFecha(); } catch (_) {} });
let conta = 'tudo';
const HOJE = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const MES_ATUAL = HOJE.slice(0, 7);
// contas: vêm dos dados (D.contas); os nomes de exibição são escolhidos em Ajustes (chave 'nomes', sincronizada).
// Sem nome escolhido, aparecem como Conta 1, Conta 2... e Exterior; as contas estrangeiras são as de moeda USD ou EUR nos dados (não depende do nome).
let CONTAS = {}, CUSD = null, CEUR = null, EXTRA = null, ENC = new Set();
const NOMES = () => { try { const o = JSON.parse(LS.getItem('nomes') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_) { return {}; } };
const nomeExtra = () => String(NOMES()._extra || '').trim() || 'Outra carteira';
const CAT = {
  acoes: { nome: 'Ações', emoji: '📈', cor: '#1f3d5c' },
  fiis: { nome: 'FIIs', emoji: '🏢', cor: '#5b8cc0' },
  rf: { nome: 'Renda fixa', emoji: '🏦', cor: '#a9c4e2' },
  exterior: { nome: 'Exterior', emoji: '🌎', cor: '#d08a2e' },
  caixa: { nome: 'Caixa', emoji: '💵', cor: '#8a94a6' },
  poupanca: { nome: 'Poupança', emoji: '🐷', cor: '#b7bfcc' },
  emprestimos: { nome: 'Empréstimos', emoji: '🤝', cor: '#c9cfd9' },
};
const ORDEM = ['acoes', 'fiis', 'rf', 'exterior', 'caixa', 'poupanca', 'emprestimos'];
const COR_RENDA = { acoes: '#2f7de1', fiis: '#00b89c', eua: '#b146c2', rf: '#d98c1f', valor: '#2f7de1', receber: '#a9c3ea' };

// ---------- formatos ----------
const fBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fUSD = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fQ = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const fP = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fEUR = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
// moedas: cada conta tem a sua (BRL, USD ou EUR); cada ativo do exterior tem a moeda da conta em que foi comprado.
// Os campos herdados com "USD" no nome (precoUSD, custoUSD, valorUSD, usdLiq, usd) guardam valores na moeda estrangeira da conta.
const MO = { BRL: { f: fBRL, s: 'R$', n: 'real' }, USD: { f: fUSD, s: 'US$', n: 'dólar' }, EUR: { f: fEUR, s: '€', n: 'euro' } };
const moC = c => D?.contas?.find(x => x.id === c)?.moeda || 'BRL';
const estr = c => moC(c) !== 'BRL';
const moA = t => { const a = D.ativos[t]; return a?.classe === 'exterior' ? a.moeda || 'USD' : 'BRL'; };
const fxDe = mo => (mo === 'EUR' ? D.cotacoes.eurbrl || 6.3 : mo === 'USD' ? D.cotacoes.usdbrl || 5.5 : 1);
const fMo = mo => v => (MO[mo] || MO.BRL).f.format(v || 0);
const ixMo = mo => (mo === 'EUR' ? 'eur' : 'usd');
const autoMo = mo => (mo === 'EUR' ? D.cotacoes.eurAuto : D.cotacoes.usdAuto);
let USDF = false, emUSD = false;
const R = v => (USDF ? (MO[USDF] || MO.USD).f : fBRL).format(v || 0);
const fN = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const N = v => fN.format(v || 0);
const RG = v => { const t = R(v), i = t.lastIndexOf(','); return i < 0 ? t : `${t.slice(0, i)}<i class="cts">${t.slice(i)}</i>`; };
const fCam = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4, maximumFractionDigits: 4 });
const P = v => (isFinite(v) ? fP.format(v) : '—');
const Ps = v => (isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + fP.format(Math.abs(v)) : '—');
// cabeçalho: quando os dados automáticos foram atualizados e quando alguém mexeu por último
function atuTopo() { const el = document.getElementById('atu'); if (!el || !D) return; const dh = t => { const x = new Date(t); if (isNaN(x)) return ''; const p = n => String(n).padStart(2, '0'); return `${p(x.getDate())}/${p(x.getMonth() + 1)} ${p(x.getHours())}:${p(x.getMinutes())}`; };
  const a = D.mercado?.geradoEm ? dh(D.mercado.geradoEm) : '', u = hLista().find(e => e.ts), m = u ? dh(u.ts) : '';
  el.innerHTML = (a ? `<span><i>Dados</i>${a}</span>` : '') + (m ? `<span><i>Edição</i>${m}</span>` : ''); }
const DCOT = () => { const d = D.cotacoes.data; if (d && d.length > 10) { const x = new Date(d); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')} às ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; } return dBR(d || D.geradoEm).slice(0, 5); };
const varDia = t => { const v = D.cotacoes.var?.[t]; return v == null || !isFinite(v) ? '' : ` <span class="pil ${sinal(v) || 'zero'}">${Ps(v)}</span>`; };
// variação do dia no estilo de home broker: seta, diferença em valor e percentual
const varHB = (t, usd) => { const v = D.cotacoes.var?.[t]; if (v == null || !isFinite(v)) return '<span class="hbv mut">sem variação hoje</span>'; const p = usd ? D.cotacoes.usd[t] : precoBRL(t), dif = p - p / (1 + v); const f = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' }); return `<span class="hbv ${v > 1e-7 ? 'pos' : v < -1e-7 ? 'neg' : 'mut'}">${v > 1e-7 ? '▲' : v < -1e-7 ? '▼' : '•'} ${f.format(dif)} <b>${Ps(v)}</b></span>`; };
const sinal = v => (v > 0.0000001 ? 'pos' : v < -0.0000001 ? 'neg' : 'mut');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mBR = m => `${MESES[+m.slice(5, 7) - 1]}/${m.slice(2, 4)}`;
const filtro = c => conta === 'tudo' || c === conta;
const addMes = (m, n) => { let [a, b] = m.split('-').map(Number); b += n; while (b > 12) { b -= 12; a++; } while (b < 1) { b += 12; a--; } return `${a}-${String(b).padStart(2, '0')}`; };

// ---------- motor de posição ----------
function posicoes(ate) {
  const pos = new Map();
  const get = (c, t) => { const k = c + '|' + t; if (!pos.has(k)) pos.set(k, { conta: c, ticker: t, qtd: 0, custo: 0, fiscal: 0, custoUSD: 0, realizado: 0, movs: [], vendas: [] }); return pos.get(k); };
  const ls = [...D.lancamentos].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (rank(a) - rank(b)));
  for (const l of ls) {
    if (ate && l.data > ate) break;
    const p = get(l.conta, l.ticker); p.movs.push(l);
    const usd = l.precoUSD != null;
    const unit = usd ? l.precoUSD * l.cambio : l.preco;
    if (l.tipo === 'compra' || l.tipo === 'subscricao' || l.tipo === 'bonificacao') {
      const c = l.qtd * (unit || 0) + (l.precoPago != null ? 0 : l.taxas || 0); // lançada no app: as taxas já estão dentro do preço
      p.qtd += l.qtd; p.custo += c; p.fiscal += l.tipo === 'bonificacao' ? l.qtd * (l.custoFiscal || 0) : c; if (usd) p.custoUSD += l.qtd * l.precoUSD;
    } else if (l.tipo === 'venda') {
      const pm = p.qtd ? p.custo / p.qtd : 0; const pmU = p.qtd ? p.custoUSD / p.qtd : 0;
      const pmF = p.qtd ? p.fiscal / p.qtd : 0;
      p.vendas.push({ data: l.data, qtd: l.qtd, valor: l.qtd * unit, lucro: l.qtd * (unit - pm), lucroFiscal: l.qtd * (unit - pmF) - (l.taxas || 0) });
      p.realizado += l.qtd * (unit - pm) - (l.taxas || 0); p.fiscal -= pmF * l.qtd; p.custo -= pm * l.qtd; p.custoUSD -= pmU * l.qtd; p.qtd -= l.qtd;
    } else if (l.tipo === 'desdobramento' || l.tipo === 'grupamento') {
      p.qtd = l.qtdApos || p.qtd * l.fator;
    } else if (l.tipo === 'conversao') {
      const q = get(l.conta, l.para); q.qtd += l.qtdPara; q.custo += p.custo; q.fiscal += p.fiscal; q.realizado += p.realizado;
      q.movs.push({ ...l, ticker: l.para, tipo: 'entrada', de: l.ticker });
      p.qtd = 0; p.custo = 0; p.fiscal = 0;
    }
  }
  return [...pos.values()];
}
const rank = l => (['desdobramento', 'grupamento', 'conversao'].includes(l.tipo) ? 0 : 1);

// quantidade no fim de cada mês, por conta e ativo, em unidades de hoje (desdobramentos e conversões aplicados para trás)
function posHist() {
  const ls = [...D.lancamentos].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (rank(a) - rank(b))); const meses = [], q = new Map(); if (!ls.length) return { meses, q };
  for (let m = ls[0].data.slice(0, 7); m <= MES_ATUAL; m = addMes(m, 1)) meses.push(m);
  const N = meses.length, ix = new Map(meses.map((m, i) => [m, i])), cur = new Map(), arr = k => { if (!q.has(k)) q.set(k, new Array(N).fill(0)); return q.get(k); };
  const poe = (k, i, v) => { cur.set(k, v); arr(k).fill(v, i); };
  for (const l of ls) { const i = ix.get(l.data.slice(0, 7)); if (i == null) break; const k = l.conta + '|' + l.ticker, a = cur.get(k) || 0;
    if (l.tipo === 'compra' || l.tipo === 'subscricao' || l.tipo === 'bonificacao') poe(k, i, a + l.qtd);
    else if (l.tipo === 'venda') poe(k, i, Math.max(0, a - l.qtd));
    else if (l.tipo === 'desdobramento' || l.tipo === 'grupamento') { const n = l.qtdApos || a * l.fator, f = a ? n / a : 1, v = arr(k); for (let j = 0; j < i; j++) v[j] *= f; poe(k, i, n); }
    else if (l.tipo === 'conversao') { const k2 = l.conta + '|' + l.para, f = a ? l.qtdPara / a : 0, v = arr(k), w = arr(k2); for (let j = 0; j < i; j++) { w[j] += v[j] * f; v[j] = 0; } poe(k, i, 0); poe(k2, i, (cur.get(k2) || 0) + l.qtdPara); } }
  return { meses, q };
}
// série mensal de um conjunto de ativos a preço de hoje (contas do seletor)
function seriePos(tickers) {
  const { meses, q } = posHist(), T = new Set(tickers), por = new Map();
  for (const [k, v] of q) { const [c, t] = k.split('|'); if (!T.has(t) || !filtro(c)) continue; const o = por.get(t) || new Array(meses.length).fill(0); v.forEach((x, j) => (o[j] += x)); por.set(t, o); }
  let ini = meses.findIndex((_, j) => [...por.values()].some(o => o[j] > 0)); if (ini < 0) ini = meses.length;
  return { meses: meses.slice(ini), por: new Map([...por].map(([t, o]) => [t, o.slice(ini)])) };
}
// áreas empilhadas: uma faixa contínua por série, o topo é o total
function areas(el, dados, series, resumo) {
  const pn = painel(el), N = dados.length; let sel = N - 1;
  const mostra = () => { pn.innerHTML = celulas(resumo(dados[sel], dados[sel - 1])); }; mostra();
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W) return;
    const pad = { l: CALHA + 2, r: 8, t: 10, b: 20 }, max = teto(Math.max(1, ...dados.map(d => series.reduce((a, k) => a + d[k], 0))));
    const dx = (W - pad.l - pad.r) / (N - 1), x = i => pad.l + i * dx, y = v => (H - pad.b) - (v / max) * (H - pad.t - pad.b);
    const gr = grade(0, max, y, W); let s = gr.l; const base = new Array(N).fill(0);
    for (const k of series) { const topo = dados.map((d, i) => base[i] + d[k]); const a = topo.findIndex((v, i) => v > base[i]); if (a < 0) continue; const i0 = Math.max(0, a - 1);
      let p = ''; for (let i = i0; i < N; i++) p += `${i === i0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(topo[i]).toFixed(1)}`; for (let i = N - 1; i >= i0; i--) p += `L${x(i).toFixed(1)},${y(base[i]).toFixed(1)}`;
      s += `<path d="${p}Z" fill="${(resumo.cores || COR_RENDA)[k] || 'var(--navy2)'}" stroke="var(--card)" stroke-width=".6" stroke-linejoin="round"/>`; topo.forEach((v, i) => (base[i] = v)); }
    const pulaAno = Math.max(1, Math.ceil((N / 12) * 34 / (W - pad.l - pad.r)));
    dados.forEach((d, i) => { if (!d.mes.endsWith('-01')) return; if (i) s += `<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${pad.t}" y2="${H - pad.b}" stroke="currentColor" stroke-width="1" stroke-dasharray="2 4" style="opacity:.28"/>`; if (+d.mes.slice(0, 4) % pulaAno === 0) s += `<text x="${x(i) + 2}" y="${H - 5}" text-anchor="start" font-size="10" fill="currentColor" style="stroke:none;opacity:.6">${d.mes.slice(0, 4)}</text>`; });
    s += `<line x1="${x(sel)}" x2="${x(sel)}" y1="${y(base[sel]) - 4}" y2="${H - pad.b}" stroke="var(--ink)" stroke-width="1.5"/><circle cx="${x(sel)}" cy="${y(base[sel])}" r="4.5" fill="var(--ink)" stroke="var(--card)" stroke-width="2"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img">${s}${gr.t}</svg>`;
    const vai = e => { const r = el.getBoundingClientRect(), i = Math.max(0, Math.min(N - 1, Math.round((e.clientX - r.left - pad.l) / dx))); if (i !== sel) { sel = i; draw(); mostra(); } };
    el.firstChild.addEventListener('pointerdown', vai); el.firstChild.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') vai(e); });
  };
  new ResizeObserver(draw).observe(el);
}
function precoBRL(t) {
  const a = D.ativos[t] || {};
  if (a.classe === 'exterior') return (D.cotacoes.usd[t] || 0) * fxDe(moA(t));
  return D.cotacoes.brl[t] || 0;
}

// ---------- consolidação para a conta escolhida ----------
function carteira() {
  const itens = [];
  const porTk = new Map();
  for (const p of posicoes()) {
    if (p.qtd <= 0.0000001 || !filtro(p.conta)) continue;
    const a = D.ativos[p.ticker] || {};
    const cat = a.classe === 'acao' ? 'acoes' : a.classe === 'fii' ? 'fiis' : a.classe === 'exterior' ? 'exterior' : 'acoes';
    const valor = p.qtd * precoBRL(p.ticker);
    if (!porTk.has(p.ticker)) { const it = { id: p.ticker, nome: p.ticker, desc: a.setor || '', cat, qtd: 0, custo: 0, fiscal: 0, valor: 0, custoUSD: 0, valorUSD: 0, contas: {}, movs: [] }; porTk.set(p.ticker, it); itens.push(it); }
    const it = porTk.get(p.ticker);
    if (cat === 'exterior') { it.custoUSD += p.custoUSD; it.valorUSD += p.qtd * (D.cotacoes.usd[p.ticker] || 0); } it.qtd += p.qtd; it.custo += p.custo; it.fiscal += p.fiscal; it.valor += valor; it.contas[p.conta] = { qtd: p.qtd, custo: p.custo, valor }; it.movs.push(...p.movs);
  }
  D.rendaFixa.forEach((r, i) => {
    if (!filtro(r.conta)) return;
    const cu = r.aporte - (r.amort || 0); // amortizações recebidas devolvem capital e reduzem o custo
    itens.push({ id: 'rf' + i, nome: r.tipo === 'Debênture' ? r.nome : r.tipo, desc: `${r.indexador === 'SELIC' ? 'Selic' : 'IPCA + ' + (r.taxa != null ? fP.format(r.taxa) : '?')} · vence ${dBR(r.vencimento).slice(3)}`, cat: 'rf', qtd: null, custo: cu, valor: r.valorLiquido, contas: { [r.conta]: { custo: cu, valor: r.valorLiquido } }, rf: r, movs: [] });
  });
  D.outros.forEach((o, i) => {
    if (!filtro(o.conta)) return;
    const cat = o.tipo === 'emprestimo' ? 'emprestimos' : o.tipo === 'poupanca' ? 'poupanca' : 'caixa';
    const vv = o.valor + (o === saldoItem(o.conta) ? cxAdj(o.conta, o.cxTs || 0) : 0);
    itens.push({ id: 'ou' + i, nome: o.nome, desc: estr(o.conta) && o === saldoItem(o.conta) ? `${fMo(moC(o.conta))(saldoME(o.conta))} em ${MO[moC(o.conta)].n}` : CONTAS[o.conta], cat, qtd: null, custo: vv, valor: vv, contas: { [o.conta]: { custo: vv, valor: vv } }, outro: o, movs: [] });
  });
  { const ar = aReceber(HOJE); if (ar.tot > 0.005) itens.push({ id: 'arec', nome: 'Proventos a receber', desc: 'pagamento a vir', cat: 'caixa', qtd: null, custo: ar.tot, valor: ar.tot, contas: {}, movs: [], arec: true }); }
  const cats = {};
  for (const it of itens) { const c = cats[it.cat] ||= { valor: 0, custo: 0, itens: [] }; c.valor += it.valor; c.custo += it.custo; c.itens.push(it); }
  for (const c of Object.values(cats)) c.itens.sort((a, b) => b.valor - a.valor);
  const total = itens.reduce((s, i) => s + i.valor, 0);
  const investido = ['acoes', 'fiis', 'rf', 'exterior', 'caixa'].reduce((s, k) => s + (cats[k]?.valor || 0), 0);
  const varAtivos = ['acoes', 'fiis', 'rf', 'exterior'].reduce((s, k) => s + (cats[k] ? cats[k].valor - cats[k].custo : 0), 0);
  const custoAtivos = ['acoes', 'fiis', 'rf', 'exterior'].reduce((s, k) => s + (cats[k]?.custo || 0), 0);
  return { itens, cats, total, investido, varAtivos, custoAtivos };
}

// ---------- renda (proventos) ----------
function rendaMensal() {
  const m = new Map();
  const add = (mes, k, v) => { if (!m.has(mes)) m.set(mes, { mes, acoes: 0, fiis: 0, eua: 0, rf: 0, receber: 0, rA: 0, rF: 0, rE: 0 }); m.get(mes)[k] += v; };
  for (const p of D.proventos) { if (!filtro(p.conta) || !p.dataPgto) continue; if (p.dataPgto > HOJE) { add(p.dataPgto.slice(0, 7), 'receber', p.liquido); add(p.dataPgto.slice(0, 7), p.ext ? 'rE' : D.ativos[p.ticker]?.classe === 'fii' ? 'rF' : 'rA', p.liquido); } else add(p.dataPgto.slice(0, 7), p.ext ? 'eua' : D.ativos[p.ticker]?.classe === 'fii' ? 'fiis' : 'acoes', p.liquido); }
  for (const f of D.rendimentosFII) if (filtro(f.conta)) add(f.mes, 'fiis', fiiVal(f));
  for (const x of fiiEstMes()) if (filtro(x.conta)) { add(MES_ATUAL, 'receber', x.v); add(MES_ATUAL, 'rF', x.v); }
  if (filtro(CUSD)) for (const r of D.rendaMensal) if (r.usaBRL) add(r.mes, 'eua', r.usaBRL);
  const arr = [...m.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1));
  arr.forEach(r => (r.total = r.acoes + r.fiis + r.eua + r.rf));
  return arr;
}
function media12(arr, ate) {
  const ini = addMes(ate, -11);
  return arr.filter(r => r.mes >= ini && r.mes <= ate).reduce((s, r) => s + r.total, 0) / 12;
}

function serieMedia12(r, ate) {
  const h = []; if (r.length) { let m = addMes(r[0].mes, 11); while (m <= ate) { h.push({ mes: m, valor: media12(r, m), rot: m.slice(0, 4) }); m = addMes(m, 1); } }
  h.forEach((x, i) => (x.a12 = h[i - 12]?.valor)); return h;
}
const resMedia = d => [[mBR(d.mes), R(d.valor)], ['Variação 1 ano', d.a12 ? `<span class="${sinal(d.valor / d.a12 - 1)}">${Ps(d.valor / d.a12 - 1)}</span>` : '—'], ['Em 12 meses', N(d.valor * 12)]];
// ---------- evolução (fechamentos) ----------
function evolucao() {
  const m = new Map();
  for (const f of fechs()) { if (!filtro(f.conta)) continue; const r = m.get(f.mes) || { mes: f.mes, valor: 0, aporte: 0 }; r.valor += f.valor; r.aporte += f.aporte; if (f.est) r.est = true; if (f.aj) r.aj = (r.aj || 0) + f.aj; m.set(f.mes, r); }
  return [...m.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1));
}

// fonte de dados que passou de um dia útil sem responder ao robô: aviso discreto no Início e na Carteira
function atrasos() {
  const M = D.mercado; if (!M?.geradoEm) return []; const agora = Date.now();
  const horas = t => { let h = 0; for (let x = new Date(t).getTime(); x < agora && h < 200; x += 36e5) if (![0, 6].includes(new Date(x).getDay())) h++; return h; };
  if (horas(M.geradoEm) > 26) return [['Cotações', M.geradoEm]];
  const usa = cl => Object.values(D.ativos).some(a => a.classe === cl), eur = Object.values(D.ativos).some(a => a.moeda === 'EUR'), F = M.frescor || {};
  return [['Ações', 'b3', usa('acao')], ['FIIs', 'fiis', usa('fii')], ['Exterior', 'exterior', usa('exterior')], ['Europa', 'europa', eur], ['Proventos', 'agenda', true], ['Proventos do exterior', 'agendaExt', usa('exterior')], ['CDI e IPCA', 'bcb', D.rendaFixa.length > 0], ['Dólar', 'dolar', usa('exterior')]]
    .filter(([, k, ok]) => ok && F[k] && horas(F[k]) > 30).map(([n, k]) => [n, F[k]]);
}
const avAtraso = () => { const L = atrasos(); return L.length ? `<p class="nota atraso">⚠️ Sem atualizar: ${L.map(([n, d]) => `${n} desde ${dBR(dLoc(new Date(d).getTime())).slice(0, 5)}`).join(' · ')}</p>` : ''; };
let evoPer = 'tudo';
// evolução dia a dia do último mês: posições de cada dia × cotação daquele dia (arquivo de cotações do robô) + renda fixa na curva + caixa de hoje
// proventos com data-ex já passada e ainda não pagos ("a receber") e os que já caíram no caixa: a partir da data-ex o provento
// é do investidor, então a queda da cotação nesse dia não é perda e o pagamento depois não é ganho
function provEvs(conta, ini = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)) { const o = [], ok = k => (conta ? k === conta : filtro(k));
  for (const p of D.proventos) if (ok(p.conta) && p.dataCom && p.dataPgto >= ini && p.liquido > 0) o.push({ t: p.ticker, conta: p.conta, com: p.dataCom, pag: p.dataPgto, v: p.liquido });
  const cache = new Map(), pos = d => { if (!cache.has(d)) cache.set(d, posicoes(d)); return cache.get(d); };
  for (const e of D.mercado?.agenda || []) { if (D.ativos[e.t]?.classe !== 'fii' || !(e.pag >= ini) || !(e.valor > 0) || !e.com) continue;
    for (const q of pos(e.com)) if (q.ticker === e.t && q.qtd > 0 && ok(q.conta) && !o.some(x => x.t === e.t && x.conta === q.conta && (x.pag === e.pag || x.com === e.com))) o.push({ t: e.t, conta: q.conta, com: e.com, pag: e.pag, v: q.qtd * e.valor }); }
  return o; }
const clsDe = t => { const c = D.ativos[t]?.classe; return c === 'fii' ? 'fiis' : c === 'exterior' ? 'exterior' : 'acoes'; };
// a receber na data d (data-com antes de d, pagamento depois de d), por classe; o pago até CX_INI já está no saldo importado
function aReceber(d, evs = provEvs()) { const r = { acoes: 0, fiis: 0, exterior: 0, tot: 0 }; for (const e of evs) if (e.com < d && e.pag > d && e.pag > CX_INI) { r[clsDe(e.t)] += e.v; r.tot += e.v; } return r; }
// proventos que entraram no caixa depois da data d (em reais), por classe
function provCx(conta) { const o = [];
  for (const c of Object.keys(CONTAS).filter(k => (conta ? k === conta : filtro(k)))) for (const m of cxMovs(c, saldoItem(c)?.cxTs || 0)) if (/^(Dividendo|JCP|Rendimento|Amortização|Provento) /.test(m.n)) o.push({ d: m.d, k: clsDe(m.n.split(' ').pop()), v: estr(c) ? m.v * fxDe(moC(c)) : m.v });
  return o; }
function pagosCxApos(d, l = provCx()) { const r = { acoes: 0, fiis: 0, exterior: 0, tot: 0 }; for (const m of l) if (m.d > d) { r[m.k] += m.v; r.tot += m.v; } return r; }
// câmbio diário (PTAX) de uma moeda até a data; e fator de um ativo do exterior: cotação histórica (na moeda da fonte) para reais
const fxDia = () => { const T = { USD: D.mercado?.indices?.usdDia || {}, EUR: D.mercado?.indices?.eurDia || {} }, K = { USD: Object.keys(T.USD).sort(), EUR: Object.keys(T.EUR).sort() };
  return (d, mo) => { let v = 0; for (const k of K[mo] || []) { if (k > d) break; v = T[mo][k]; } return v || fxDe(mo); }; };
const qmo = t => D.mercado?.exterior?.[t]?.moeda || 'USD';
const qA = (t, d, fxD) => fxD(d, qmo(t));
async function evoDiaria(c, usd, base) {
  const H = await cotHist(); if (!H) return [];
  const ini = MES_ATUAL + '-01'; // mês de calendário: parte do fechamento do mês anterior
  const ds = new Set(); for (const i of c.itens) { const o = (i.cat === 'exterior' ? H.ext : H.b3)?.[i.id]; if (i.cat !== 'exterior' && o) for (const d in o.d) if (d >= ini && d < HOJE) ds.add(d); }
  const dias = [...ds].sort(), fxD = fxDia();
  const ate = (tab, d) => { if (!tab) return 0; if (tab[d] > 0) return tab[d]; let v = 0, kd = ''; for (const k in tab) if (k <= d && k > kd && tab[k] > 0) { kd = k; v = tab[k]; } return v; };
  const cx = Object.keys(CONTAS).filter(filtro).reduce((t, k) => t + D.outros.filter(o => o.conta === k && o.tipo === 'saldo').reduce((s, o) => s + (o === saldoItem(k) ? saldoDe(k) : o.valor), 0), 0);
  const evs = provEvs(), pcx = provCx();
  const pts = dias.map(d => { let v = cx + aReceber(d, evs).tot - pagosCxApos(d, pcx).tot; const q = usd ? fxD(d, usd) : 1;
    for (const p of posicoes(d)) { if (!filtro(p.conta) || !(p.qtd > 1e-7)) continue;
      if (D.ativos[p.ticker]?.classe === 'exterior') v += p.qtd * (ate(H.ext?.[p.ticker]?.d, d) || D.cotacoes.usd[p.ticker] || 0) * qA(p.ticker, d, fxD);
      else v += p.qtd * (ate(H.b3?.[p.ticker]?.d, d) || precoBRL(p.ticker) || 0); }
    for (const r of D.rendaFixa) if (filtro(r.conta)) v += rfLiqEm(r, d);
    return { d, v: usd ? v / q : v }; });
  if (base) { const u = new Date(ini + 'T12:00:00Z'); u.setUTCDate(0); pts.unshift({ d: u.toISOString().slice(0, 10), v: base.v }); }
  pts.push({ d: HOJE, v: usd ? c.investido / fxDe(usd) : c.investido, apT: base?.ap, ajT: base?.aj });
  return pts;
}
function serieEvo(c) {
  const ev = evolucao(); const s = ev.map(x => ({ ...x, rot: x.mes.slice(0, 4) }));
  if (s.length && s[s.length - 1].mes < MES_ATUAL) s.push({ mes: MES_ATUAL, valor: c.investido, aporte: aportesTab().filter(x => x.pos).reduce((t, x) => t + x.v, 0), est: aportesTab().some(x => x.pos && x.est), hoje: true, rot: MES_ATUAL.slice(0, 4) });
  return s;
}
// ---------- componentes ----------
const tela = document.getElementById('tela');
const semMov = matchMedia('(prefers-reduced-motion: reduce)');
// o número conta do último valor mostrado nesta tela para o novo; na primeira vez, do zero
const VISTO = {};
function contaAnim(el) {
  const fim = +el.dataset.v, k0 = location.hash + '|' + conta, de = VISTO[k0] ?? 0, t0 = performance.now(), dur = k0 in VISTO ? 800 : 380;
  if (semMov.matches || Math.abs(fim - de) < 0.005) { VISTO[k0] = fim; el.innerHTML = RG(fim); return; }
  const passo = t => { if (!el.isConnected) return; const k = Math.max(0, Math.min(1, (t - t0) / dur)), v = de + (fim - de) * (1 - Math.pow(1 - k, 3)); VISTO[k0] = k < 1 ? v : fim; el.innerHTML = RG(VISTO[k0]); if (k < 1) requestAnimationFrame(passo); };
  el.innerHTML = RG(de); requestAnimationFrame(passo);
}
const jaAnimou = new Set();
function painel(el) { const p = document.createElement('div'); p.className = 'resumo'; el.after(p); return p; }
const celulas = pares => pares.map(([r, v], i) => `<div><small>${esc(r)}</small>${i ? `<span class="num">${v}</span>` : `<b class="num">${v}</b>`}</div>`).join('');
document.addEventListener('pointerdown', e => { if (!e.target.closest('.bar')) document.querySelectorAll('.bar.apaga').forEach(b => b.classList.remove('apaga')); });

const curto2 = v => { const f = (x, u) => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + u; return v >= 1e6 ? f(v / 1e6, ' mi') : v >= 1e3 ? Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil' : String(Math.round(v)); };
const curto = v => v >= 1e6 ? (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : v >= 1e3 ? (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil' : String(v);
const CALHA = 58;
function teto(max) { const bruto = max / 4, pot = Math.pow(10, Math.floor(Math.log10(bruto || 1))); const passo = [1, 2, 2.5, 5, 10].map(m => m * pot).find(p => p >= bruto) || pot; return Math.ceil((max * 1.02) / passo) * passo; }
function grade(min, max, y, W, moe = 'R$') {
  const bruto = (max - min) / 4, pot = Math.pow(10, Math.floor(Math.log10(bruto || 1))); const passo = [1, 2, 2.5, 5, 10].map(m => m * pot).find(p => p >= bruto) || pot;
  let l = '', t = ''; for (let v = Math.ceil(min / passo) * passo; v <= max * 1.001; v += passo) { l += `<line x1="${CALHA}" x2="${W}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--linha);stroke-width:1"/>`; t += `<text x="${CALHA - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="10" style="fill:var(--mut);stroke:none">${v ? moe + ' ' + curto(v) : moe + ' 0'}</text>`; }
  return { l, t };
}
function barras(el, dados, series, resumo, ini = -1) {
  const pn = painel(el); let sel = ini >= 0 ? ini : dados.length - 1;
  const mostra = () => { if (dados[sel]) pn.innerHTML = celulas(resumo(dados[sel], dados[sel - 1])); };
  mostra();
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W) return;
    const anim = !jaAnimou.has(el.id); jaAnimou.add(el.id);
    const pad = { l: CALHA + 2, r: 2, t: 8, b: 20 };
    const max = teto(Math.max(1, ...dados.map(d => series.reduce((s, k) => s + d[k], 0))));
    const bw = (W - pad.l - pad.r) / dados.length;
    const y = v => (H - pad.b) - (v / max) * (H - pad.t - pad.b);
    const gr = grade(0, max, y, W, resumo.usd ? (MO[resumo.usd] || MO.USD).s : 'R$'); let s = gr.l;
    const passoRot = Math.ceil(dados.length / Math.max(4, Math.floor((W - CALHA) / 40)));
    let ultRot = -99;
    const fino = bw < 9, vao = fino ? 0 : 1.5;
    const atraso = Math.min(22, 500 / dados.length);
    dados.forEach((d, i) => {
      let base = 0; const x = pad.l + i * bw + bw * (fino ? 0.08 : 0.16), w = bw * (fino ? 0.84 : 0.68);
      s += `<g class="bar${i === sel ? ' sel' : ''}" data-i="${i}"><rect x="${pad.l + i * bw}" y="0" width="${bw}" height="${H}" fill="transparent" style="stroke:none"/><g class="col" style="animation-delay:${Math.round(i * atraso)}ms">`;
      for (const k of series) { const v = d[k]; if (!v) continue; const y1 = y(base + v), y0 = y(base); s += `<rect x="${x}" y="${y1}" width="${w}" height="${Math.max(0.5, y0 - y1 - vao)}" style="stroke:none;fill:${(resumo.cores || COR_RENDA)[k] || 'var(--navy2)'}"/>`; base += v; }
      if (base) s += `<rect class="borda" x="${x - 1.5}" y="${y(base) - 1.5}" width="${w + 3}" height="${y(0) - y(base) + 1.5}" rx="3" style="fill:none;stroke:var(--ink);stroke-width:2.5"/>`;
      s += '</g>';
      if (d.rot && (i % passoRot === 0 || d.forca) && x - ultRot > 26 && (ultRot = x)) s += `<text x="${x + w / 2}" y="${H - 5}" text-anchor="middle" font-size="10" fill="currentColor" style="stroke:none;opacity:.6">${esc(d.rot)}</text>`;
      s += '</g>';
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" class="${anim ? 'anim' : ''}">${s}${gr.t}</svg>`;
    el.querySelectorAll('.bar').forEach(b => b.addEventListener('pointerdown', () => {
      el.querySelectorAll('.bar').forEach(o => o.classList.toggle('sel', o === b));
      sel = +b.dataset.i; mostra();
    }));
  };
  new ResizeObserver(draw).observe(el);
}
function linha(el, dados, resumo) {
  const pn = painel(el); let sel = dados.length - 1;
  const mostra = () => { if (dados[sel]) pn.innerHTML = celulas(resumo(dados[sel], dados[sel - 1])); };
  mostra();
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || dados.length < 2) return;
    const anim = !jaAnimou.has(el.id); jaAnimou.add(el.id);
    const pad = { l: CALHA + 2, r: 8, t: 10, b: 20 };
    const max = teto(Math.max(...dados.map(d => d.valor))), min = 0;
    const x = i => pad.l + i * (W - pad.l - pad.r) / (dados.length - 1);
    const y = v => (H - pad.b) - ((v - min) / (max - min || 1)) * (H - pad.t - pad.b);
    const pts = dados.map((d, i) => `${x(i).toFixed(1)},${y(d.valor).toFixed(1)}`);
    let s = `<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d5784" stop-opacity=".3"/><stop offset="1" stop-color="#2d5784" stop-opacity="0"/></linearGradient></defs>`;
    const gr = grade(min, max, y, W, resumo.usd ? (MO[resumo.usd] || MO.USD).s : 'R$'); s += gr.l;
    s += `<path d="M${pts.join('L')}L${x(dados.length - 1)},${H - pad.b}L${x(0)},${H - pad.b}Z" fill="url(#ga)" style="stroke:none"/>`;
    s += `<path class="ln" d="M${pts.join('L')}" stroke="var(--navy2)" stroke-width="2.2" fill="none" pathLength="1" stroke-dasharray="1"/>`;
    dados.forEach((d, i) => { if (i && d.mes.endsWith('-01')) { const xs = (x(i) - (x(i) - x(i - 1)) / 2).toFixed(1); s += `<line x1="${xs}" x2="${xs}" y1="${pad.t}" y2="${H - pad.b}" stroke="currentColor" stroke-width="1" stroke-dasharray="2 4" style="opacity:.28"/>`; } });
    const pulaAno = Math.max(1, Math.ceil((dados.length / 12) * 34 / (W - pad.l - pad.r)));
    dados.forEach((d, i) => { if (d.mes.endsWith('-01') && +d.mes.slice(0, 4) % pulaAno === 0 && x(i) + 24 > W) s += `<text x="${W - 1}" y="${H - 5}" text-anchor="end" font-size="10" fill="currentColor" style="stroke:none;opacity:.6">${esc(d.rot)}</text>`; else if (d.mes.endsWith('-01') && +d.mes.slice(0, 4) % pulaAno === 0) s += `<text x="${x(i)}" y="${H - 5}" text-anchor="start" font-size="10" fill="currentColor" style="stroke:none;opacity:.6">${esc(d.rot)}</text>`; });
    const bw = (W - pad.l - pad.r) / dados.length;
    dados.forEach((d, i) => { s += `<g class="pt" data-i="${i}"><rect x="${x(i) - bw / 2}" y="0" width="${bw}" height="${H}" fill="transparent" style="stroke:none"/></g>`; });
    s += gr.t;
    s += `<circle id="mk" r="5" fill="var(--navy2)" stroke="var(--card)" stroke-width="2" cx="${x(sel)}" cy="${y(dados[sel].valor)}"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" class="${anim ? 'anim' : ''}">${s}</svg>`;
    const mk = el.querySelector('#mk');
    el.querySelectorAll('.pt').forEach(g => g.addEventListener('pointerdown', () => {
      sel = +g.dataset.i; mk.setAttribute('cx', x(sel)); mk.setAttribute('cy', y(dados[sel].valor)); mostra();
    }));
  };
  new ResizeObserver(draw).observe(el);
}
const resRenda = d => [[mBR(d.mes) + (d.prev ? ' prev.' : ''), R(d.total)], ['Ações', N(d.acoes)], ['FIIs', N(d.fiis)], d.receber ? ['A receber', N(d.receber)] : d.rf > 0 ? ['Exterior · RF', N(d.eua) + ' · ' + N(d.rf)] : ['Exterior', N(d.eua)]];
// gráficos em dólar (só com o seletor em Exterior): cada mês convertido pelo dólar daquele mês
const fxMes = (m, mo = 'USD') => { const hoje = fxDe(mo); if (m >= MES_ATUAL) return hoje; const o = D.mercado?.indices?.[ixMo(mo)]?.[m]; if (o > 1) return o; if (mo !== 'USD') return hoje; const r = D.rendaMensal.find(x => x.mes === m && x.usaUSD > 0 && x.usaBRL > 0); if (r) return r.usaBRL / r.usaUSD; const l = D.lancamentos.filter(x => x.cambio > 1 && x.data.slice(0, 7) <= m).pop(); return l ? l.cambio : hoje; };
const cvUSD = (rows, mo = 'USD') => rows.map(x => { const q = fxMes(x.mes, mo), o = { ...x }; for (const k of ['acoes', 'fiis', 'eua', 'rf', 'total', 'receber', 'valor', 'aporte']) if (typeof o[k] === 'number') o[k] /= q; return o; });
const comUSD = (f, mo = 'USD') => Object.assign((...a) => { USDF = mo; try { return f(...a); } finally { USDF = false; } }, { usd: mo });
const btUSD = (on, mo = 'USD') => (on ? `<button class="mini" data-usd type="button">${emUSD ? 'Ver em R$' : 'Ver em ' + MO[mo].s}</button>` : '');
document.addEventListener('click', e => { if (!e.target.closest?.('[data-usd]')) return; e.preventDefault(); emUSD = !emUSD; const y = scrollY; mostrar(); scrollTo(0, y); });
const resEvo = (d, a) => { const g = a ? d.valor - a.valor - d.aporte - (d.aj || 0) : null, sg = v => (v == null ? '—' : `<span class="${sinal(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${N(Math.abs(v))}</span>`), pc = v => (v == null || !(a.valor > 0) ? '—' : `<span class="${sinal(v)}">${Ps(v / a.valor)}</span>`), ap = (d.aporte < 0 ? 'Resgate' : 'Aporte') + (d.est && d.aporte ? ' estimado' : ''), apos = d.hoje && a ? (a.mes === addMes(MES_ATUAL, -1) ? ' no mês' : ' após ' + mBR(a.mes)) : ''; return [[d.hoje ? 'Hoje' : mBR(d.mes), R(d.valor)], [ap + apos, N(Math.abs(d.aporte))], ['Variação líq.' + apos, sg(g)], ['Variação líq. em %', pc(g)]]; };

const PALETA = ['#2f7de1', '#00b89c', '#b146c2', '#e0a100', '#e5484d', '#7cb518', '#9a6b3f', '#3bb0c9', '#f2777a', '#8f5bd6', '#5b6b8c', '#9aa59d'];
function rosca(el, itens) {
  let its = itens.filter(i => i.valor > 0).sort((a, b) => b.valor - a.valor);
  const nItens = its.length;
  const total = its.reduce((t, i) => t + i.valor, 0) || 1; let ac = 0, sel = -1;
  const arcos = its.map((i, k) => { const p = (i.valor / total) * 100, o = ac; ac += p; return `<circle class="fatia" data-k="${k}" cx="21" cy="21" r="15.915" fill="none" style="stroke:${PALETA[k % PALETA.length]};stroke-width:6.5;stroke-linecap:butt" stroke-dasharray="${Math.max(0, p - 0.6)} ${100 - Math.max(0, p - 0.6)}" stroke-dashoffset="${25 - o}"/>`; }).join('');
  // rótulo ao lado das fatias maiores (5% ou mais), com linha-guia; as pequenas ficam só na legenda
  let acr = 0; let rots = its.map((i, k) => { const p = i.valor / total, m = acr + p / 2; acr += p; const t = 2 * Math.PI * m - Math.PI / 2; return { k, p, cx: Math.cos(t), sy: Math.sin(t), dir: Math.cos(t) >= 0, nome: i.nome.length > 11 ? (/ \d{4}$/.test(i.nome) ? i.nome.replace(/^Tesouro /, '').slice(0, 11) : i.nome.slice(0, 10) + '…') : i.nome }; }).filter(r => r.p >= 0.05);
  for (const lado of [true, false]) { const l = rots.filter(r => r.dir === lado).sort((a, b) => b.p - a.p); l.slice(4).forEach(r => (r.fora = true)); }
  rots = rots.filter(r => !r.fora);
  for (const lado of [true, false]) { const l = rots.filter(r => r.dir === lado).sort((a, b) => a.sy - b.sy); l.forEach(r => (r.y = 21 + r.sy * 23)); for (let n = 1; n < l.length; n++) if (l[n].y - l[n - 1].y < 8.4) l[n].y = l[n - 1].y + 8.4; if (l.length && l[0].y < 1) { const d = 1 - l[0].y; l.forEach(r => (r.y += d)); } const sobra = l.length ? l[l.length - 1].y - 41.5 : 0; if (sobra > 0) { l[l.length - 1].y = 41.5; for (let n = l.length - 2; n >= 0; n--) if (l[n + 1].y - l[n].y < 8.4) l[n].y = l[n + 1].y - 8.4; } }
  const guias = rots.map(r => { const x1 = 21 + r.cx * 19.6, y1 = 21 + r.sy * 19.6, x2 = 21 + r.cx * 21.6, y2 = 21 + r.sy * 21.6, xk = r.dir ? Math.max(x2, 42.6) : Math.min(x2, -0.6), xt = r.dir ? 45.5 : -3.5; return `<g class="rg" data-k="${r.k}"><path d="M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}L${xk.toFixed(2)} ${r.y.toFixed(2)}L${xt} ${r.y.toFixed(2)}" fill="none" style="stroke:${PALETA[r.k % PALETA.length]}"/><text x="${r.dir ? 46.5 : -4.5}" y="${(r.y - 0.4).toFixed(2)}" text-anchor="${r.dir ? 'start' : 'end'}" class="rn">${esc(r.nome)}</text><text x="${r.dir ? 46.5 : -4.5}" y="${(r.y + 3.5).toFixed(2)}" text-anchor="${r.dir ? 'start' : 'end'}" class="rp">${P(r.p)}</text></g>`; }).join('');
  const comRot = new Set(rots.map(r => r.k)), resto = its.map((i, k) => [i, k]).filter(([, k]) => !comRot.has(k));
  el.innerHTML = `<div class="rosca-g rot"><svg viewBox="-25 -4 92 50" role="img" class="${jaAnimou.has(el.id) ? '' : 'anim'}">${arcos}${guias}</svg><div class="rosca-c"><small></small><b class="num"></b><span class="num"></span></div></div>
    ${resto.length ? `<ul class="rosca-l${resto.some(([i]) => i.nome.replace(/^Tesouro /, '').length > 8) ? ' c2' : ''}">${resto.map(([i, k]) => `<li data-k="${k}"><i style="background:${PALETA[k % PALETA.length]}"></i><span>${esc(i.nome.length > 15 && / \d{4}$/.test(i.nome) ? i.nome.replace(/^Tesouro /, '') : i.nome)}</span><b class="num">${P(i.valor / total)}</b></li>`).join('')}</ul>` : ''}`;
  jaAnimou.add(el.id);
  const c = el.querySelector('.rosca-c');
  const mostra = () => { const i = its[sel]; c.children[0].textContent = i ? i.nome : 'Total'; c.children[1].textContent = i ? P(i.valor / total) : 'R$ ' + curto2(total); c.children[2].textContent = i ? R(i.valor) : nItens + (nItens === 1 ? ' item' : ' itens');
    el.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('apaga', sel >= 0 && +x.dataset.k !== sel)); };
  el.querySelectorAll('[data-k]').forEach(x => x.addEventListener('click', () => { sel = sel === +x.dataset.k ? -1 : +x.dataset.k; mostra(); }));
  mostra();
}

// ---------- telas ----------
const V = {};
let modoRenda = 'mes'; try { modoRenda = LS.getItem('modoRenda') === 'media' ? 'media' : 'mes'; } catch (_) {}
const exigPad = () => { try { const v = JSON.parse(LS.getItem('exig') || '{}')._pad; return v > 0 && v < 1 ? v : 0.15; } catch (_) { return 0.15; } };
V.ajustes = () => {
  const c = carteira(), pad = exigPad(), rot = t => `<div class="mut" style="font-size:12.5px;font-weight:600;margin-bottom:5px">${t}</div>`;
  tela.innerHTML = `${cardNomes()}${c.investido ? cardAloc(c) : ''}
  <section class="card"><h2>Análise</h2>${rot('Régua das ações incluídas')}
    <div class="seg" id="ajEx">${[0.15, 0.12, 0.1].map(e => `<button data-e="${e}" class="${Math.abs(pad - e) < 1e-6 ? 'on' : ''}">${P(e).replace(',00', '')}</button>`).join('')}</div></section>
  ${cardAvisos()}
  ${cardCopia()}
  <section class="card"><h2>Tela</h2>${rot('Barra de seções')}
    <div class="seg" id="ajNav"><button data-k="cima" class="${navEmbaixo ? '' : 'on'}">Em cima</button><button data-k="baixo" class="${navEmbaixo ? 'on' : ''}">Embaixo</button></div></section>`;
  tela.querySelector('#edAl')?.addEventListener('click', editarFaixas);
  requestAnimationFrame(() => tela.querySelectorAll('.aloc .trilho i').forEach(i => (i.style.width = i.dataset.w + '%')));
  tela.querySelectorAll('#ajEx button').forEach(b => b.addEventListener('click', () => { const v = +b.dataset.e, ex = (() => { try { return JSON.parse(LS.getItem('exig') || '{}'); } catch (_) { return {}; } })(); ex._pad = v; try { LS.setItem('exig', JSON.stringify(ex)); } catch (_) {} for (const t in D.indicadores) if (D.indicadores[t].incluida && !(t in ex)) D.indicadores[t].exigencia = v; V.ajustes(); toast('Salvo'); }));
  ligaAvisos(); ligaNomes(); ligaCopia();
  tela.querySelectorAll('#ajNav button').forEach(b => b.addEventListener('click', () => { navEmbaixo = b.dataset.k === 'baixo'; try { LS.setItem('navPos', navEmbaixo ? 'baixo' : 'cima'); } catch (_) {} document.body.classList.toggle('nav-cima', !navEmbaixo); marca(); V.ajustes(); }));
};
// ---------- cópia de segurança ----------
// arquivo único com a base e tudo o que foi feito no app. Uma por semana vai sozinha para a nuvem (4 em rodízio) ou, sem permissão, fica no aparelho
const COP_NOMES = ['copia0', 'copia1', 'copia2', 'copia3', 'copiaAntes'];
const copiaTxt = () => { histFecha(); const aj = {}; for (const k of SYNC) { const v = localStorage.getItem(k); if (k !== 'hist' && v != null) aj[k] = v; } return JSON.stringify({ app: 'investimentos', versao: 1, em: new Date().toISOString(), base: JSON.parse(RAWJ), ajustes: aj }); };
const copiaLe = txt => { const c = JSON.parse(txt); if (c.app !== 'investimentos' || !c.base?.contas || !c.base.ativos || !c.base.lancamentos || !hObj(c.ajustes)) throw new Error('formato'); return c; };
const copiaAp = n => new Request('copias/' + n);
const comPrazo = p => Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error('prazo')), 12000))]); // sem internet, a gravação na nuvem nunca responde
async function copiaGrava(n) {
  const json = copiaTxt(), em = new Date().toISOString();
  if (NV && navigator.onLine && json.length < 900000) try { await comPrazo(NV.F.setDoc(NV.doc(n), { json, em })); return 'nuvem'; } catch (_) {}
  const c = await caches.open('copias'); await c.put(copiaAp(n), new Response(json, { headers: { 'x-em': em } })); return 'aparelho';
}
async function copiaLista() {
  const out = []; let c = null; try { c = await caches.open('copias'); } catch (_) {}
  await Promise.all(COP_NOMES.map(async n => {
    if (NV) try { const s = await NV.F.getDoc(NV.doc(n)); if (s.exists()) out.push({ n, em: s.data().em, onde: 'nuvem', txt: async () => s.data().json }); } catch (_) {}
    try { const r = await c?.match(copiaAp(n)); if (r) out.push({ n, em: r.headers.get('x-em'), onde: 'aparelho', txt: () => r.text() }); } catch (_) {}
  }));
  return out.filter(x => x.em).sort((a, b) => (a.em < b.em ? 1 : -1));
}
const copUlt = () => { const l = [localStorage.getItem('copiaEm') || '', NV?.rem?._copiaEm || ''].sort(); return l[1] || null; };
async function copiaSemanal() {
  if (!NV || !RAWJ || !navigator.onLine || diasDe(copUlt()?.slice(0, 10) || '2000-01-01', HOJE) < 7) return;
  const onde = await copiaGrava('copia' + (Math.floor(Date.now() / 6048e5) % 4)), em = new Date().toISOString();
  if (onde === 'nuvem') { NV.rem._copiaEm = em; NV.F.setDoc(NV.rAj, { _copiaEm: em }, { merge: true }).catch(() => {}); } else localStorage.setItem('copiaEm', em);
}
async function copiaRestaura(txt) {
  const c = copiaLe(txt); await copiaGrava('copiaAntes'); // a situação de agora fica guardada, para poder voltar
  const base = JSON.stringify(c.base);
  if (NV && base !== RAWJ) { if (base.length > 900000) throw new Error('tamanho'); await comPrazo(NV.F.setDoc(NV.rDados, { json: base, em: NV.F.serverTimestamp() })); localStorage.setItem(CACHE, base); }
  histFecha(); HIST.fixo = { t: 'Cópia de segurança restaurada', d: 'de ' + hQuando(new Date(c.em).getTime()) };
  for (const k of SYNC) { if (k === 'hist') continue; const v = c.ajustes[k] ?? (k === 'manuais' ? '[]' : k === 'despesa' ? '' : '{}'), at = localStorage.getItem(k); if (at === v || (at == null && !(k in c.ajustes))) continue; LS.setItem(k, v); }
  histFecha(); RAWJ = base; fechar(); reinicia(); toast('Cópia restaurada');
}
function abrirRestaura() {
  dlg.innerHTML = `<div class="form"><h3>Restaurar cópia</h3><ul class="lista comp" id="cpL"><li class="fixo"><span class="n mut">Procurando cópias…</span></li></ul><div class="erro" id="msg"></div>
    <div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><label class="mini cpArq">Escolher arquivo<input type="file" id="cpA" accept=".json,application/json" hidden></label></div></div>`;
  const msg = dlg.querySelector('#msg'); dlg.querySelector('#cx').onclick = fechar;
  const vai = async txt => { try { const c = copiaLe(txt); if (!confirm(`Voltar para a cópia de ${hQuando(new Date(c.em).getTime())}?\n\nO que foi lançado ou alterado depois dela sai do app. A situação de agora fica guardada e pode ser restaurada aqui.`)) return; msg.textContent = 'Restaurando…'; await copiaRestaura(txt); } catch (e) { msg.textContent = e?.message === 'formato' || e instanceof SyntaxError ? 'Este arquivo não é uma cópia do app.' : 'Não foi possível restaurar. Nada foi perdido; tente de novo.'; } };
  dlg.querySelector('#cpA').onchange = async e => { const f = e.target.files[0]; if (f) vai(await f.text()); };
  dlg.showModal();
  copiaLista().then(L => { const ul = dlg.querySelector('#cpL'); if (!ul) return; ul.innerHTML = L.length ? L.map((x, i) => `<li data-i="${i}" role="button"><span class="n">${hQuando(new Date(x.em).getTime())}</span><span class="v mut">${x.n === 'copiaAntes' ? 'antes de restaurar' : x.onde === 'nuvem' ? 'na nuvem' : 'neste aparelho'} ›</span></li>`).join('') : '<li class="fixo"><span class="n mut">Nenhuma cópia automática ainda</span></li>';
    ul.querySelectorAll('li[data-i]').forEach(li => (li.onclick = async () => vai(await L[+li.dataset.i].txt()))); });
}
const cardCopia = () => { const u = copUlt(); return `<section class="card"><h2>Cópia de segurança <span>${u ? 'automática ' + dBR(dLoc(new Date(u).getTime())).slice(0, 5) : 'semanal'}</span></h2><div class="nm-add"><button type="button" class="mini" id="cpB">Baixar cópia</button><button type="button" class="mini" id="cpR">Restaurar</button></div></section>`; };
const ligaCopia = () => {
  tela.querySelector('#cpB').addEventListener('click', () => { try { const u = URL.createObjectURL(new Blob([copiaTxt()], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = `investimentos-copia-${HOJE}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); toast('Cópia baixada'); } catch (_) { toast('Não foi possível gerar a cópia.'); } });
  tela.querySelector('#cpR').addEventListener('click', abrirRestaura);
};
// contas: nomes, moeda, inclusão, remoção e encerramento (chave 'nomes', sincronizada; nada disso entra no código)
// nomes._contas guarda as contas criadas no app; nomes._enc, as encerradas (somem do seletor e do Lançar, mas o histórico continua no Tudo)
const contaUsada = id => [D.lancamentos, D.proventos, D.rendaFixa, D.outros, D.aportes].some(l => (l || []).some(x => x && x.conta === id)) || ['manuais', 'edits', 'fechos', 'bens'].some(k => (LS.getItem(k) || '').includes(`"${id}`));
const NOME_MO = { BRL: '· em reais', USD: '· em dólar', EUR: '· em euro' };
const cardNomes = () => { const nm = NOMES(), abertas = D.contas.filter(c => !ENC.has(c.id)).length;
  const acao = (c, i) => (i > 0 && c._app && !contaUsada(c.id) ? ['x', 'Remover'] : ENC.has(c.id) ? ['r', 'Reabrir'] : abertas > 1 && contaUsada(c.id) ? ['e', 'Encerrar'] : null);
  const cp = (k, rot, ph, dica, ac) => `<label${ac?.[0] === 'r' ? ' class="nm-enc"' : ''}><span class="nm-r"><span>${rot}${dica ? ` <span class="mut" style="font-weight:400">${dica}</span>` : ''}</span>${ac ? `<a href="#" class="nm-a nm-${ac[0]}" data-x="${esc(k)}" data-a="${ac[0]}">${ac[1]}</a>` : ''}</span><input data-n="${esc(k)}" maxlength="24" value="${esc(nm[k] || '')}" placeholder="${esc(ph)}" autocomplete="off"></label>`;
  return `<section class="card nomes"><h2>Contas</h2><div class="form">${D.contas.map((c, i) => cp(c.id, `Conta ${i + 1}`, CONTAS[c.id], NOME_MO[c.moeda || 'BRL'] + (ENC.has(c.id) ? ' · encerrada' : ''), acao(c, i))).join('')}
  <div class="nm-add"><button type="button" class="mini" data-m="BRL">+ Conta em reais</button>${CUSD ? '' : '<button type="button" class="mini" data-m="USD">+ Conta em dólar</button>'}${CEUR ? '' : '<button type="button" class="mini" data-m="EUR">+ Conta em euro</button>'}</div>
  ${EXTRA ? cp('_extra', 'Outra carteira', 'Outra carteira', '· fora do Tudo') : ''}${cp('_sub', 'Subtítulo no topo', 'nenhum', '')}</div>
  <p class="mut" style="font-size:12px;margin:8px 0 0">${abertas < 2 ? 'Com uma conta só, o seletor de contas fica escondido. ' : ''}Encerrar tira a conta do seletor e do Lançar, mas o histórico dela continua nos gráficos, no Tudo e no IR. Os nomes ficam só na sua conta na nuvem, não no código do app.</p></section>`; };
const salvaNomes = (nm, msg) => { try { LS.setItem('nomes', JSON.stringify(nm)); } catch (_) {} montaContas(); toast(msg || 'Salvo'); };
const ligaNomes = () => {
  tela.querySelectorAll('.nomes input').forEach(i => i.addEventListener('change', () => { const nm = NOMES(), v = i.value.trim(); if (v) nm[i.dataset.n] = v; else delete nm[i.dataset.n]; salvaNomes(nm); }));
  tela.querySelectorAll('.nm-add button').forEach(b => b.addEventListener('click', () => {
    const nm = NOMES(), l = Array.isArray(nm._contas) ? nm._contas : [], id = 'c' + Date.now().toString(36);
    // a conta padrão de quem começou do zero passa a ficar guardada, para não mudar de lugar
    if (D.contas.length === 1 && D.contas[0].id === 'c1' && D.contas[0]._app && !l.some(x => x.id === 'c1')) l.push({ id: 'c1', moeda: 'BRL' });
    l.push({ id, moeda: b.dataset.m }); nm._contas = l; salvaNomes(nm, 'Conta criada'); V.ajustes();
    requestAnimationFrame(() => tela.querySelector(`.nomes input[data-n="${id}"]`)?.focus());
  }));
  tela.querySelectorAll('.nm-a').forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); const id = a.dataset.x, ac = a.dataset.a, nm = NOMES(), enc = new Set(Array.isArray(nm._enc) ? nm._enc : []);
    if (ac === 'x') { if (contaUsada(id) || !confirm(`Remover ${CONTAS[id]}?`)) return; nm._contas = (nm._contas || []).filter(x => x.id !== id); delete nm[id]; enc.delete(id); }
    else if (ac === 'e') { const p = posicoes().filter(x => x.conta === id && x.qtd > 1e-7).length, cx = estr(id) ? saldoME(id) : saldoDe(id);
      if (!confirm(`Encerrar ${CONTAS[id]}?${p || Math.abs(cx) > 0.5 ? `\n\nAinda há ${p ? p + (p === 1 ? ' ativo' : ' ativos') : ''}${p && Math.abs(cx) > 0.5 ? ' e ' : ''}${Math.abs(cx) > 0.5 ? 'saldo em caixa' : ''} nela: continuam contando no Tudo.` : ''}`)) return; enc.add(id); }
    else enc.delete(id);
    nm._enc = [...enc]; if (!nm._enc.length) delete nm._enc;
    if (enc.has(conta) || ac === 'x' && conta === id) { conta = 'tudo'; try { LS.setItem('conta', 'tudo'); } catch (_) {} }
    salvaNomes(nm, ac === 'x' ? 'Conta removida' : ac === 'e' ? 'Conta encerrada' : 'Conta reaberta'); V.ajustes();
  }));
};
// ---------- notificações: preferências (sincronizadas), resumo para o robô e inscrição do aparelho (Web Push) ----------
const AV = { get: () => { try { const o = JSON.parse(LS.getItem('avisos') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_) { return {}; } }, set: o => { try { LS.setItem('avisos', JSON.stringify(o)); } catch (_) {} } };
const AV_ESC = [[0, 'Não'], ['cart', 'Carteira'], ['ac', '+ Acompanh.']], AV_SN = [[0, 'Não'], [1, 'Sim']];
const AV_TIPOS = [['prov', '💰 Proventos do dia', [[0, 'Não'], ['dia', 'Todo dia'], ['sem', 'Semanal']]], ['anuA', '📢 Provento anunciado: ações', AV_SN], ['anuF', '📢 Provento anunciado: FIIs', AV_SN], ['res', '📄 Resultado divulgado', AV_ESC], ['atr', '🎯 Preço atrativo', AV_ESC], ['metas', '🏆 Marcos de patrimônio', AV_SN], ['fech', '📅 Fechamento do mês', AV_SN], ['evt', '🔔 Desdobramento ou bonificação', AV_SN], ['var', '📉 Variação forte no dia', [[0, 'Não'], [0.05, '5%'], [0.08, '8%'], [0.1, '10%']]]];
let NV = null; // nuvem: { F, rAj, rem } depois da entrada
const avId = () => { let i = localStorage.getItem('avisoId'); if (!i) { i = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); localStorage.setItem('avisoId', i); } return i; };
const avIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const avInstalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function avSub() { try { const r = await navigator.serviceWorker?.getRegistration(); return r ? await r.pushManager.getSubscription() : null; } catch (_) { return null; } }
// estado deste aparelho: sem (não suporta), ios (falta instalar), local (sem nuvem), cfg (envio ainda sem chave), neg (bloqueado), off, on
async function avEstado() {
  if (!NV) return 'local';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return avIOS() && !avInstalado() ? 'ios' : 'sem';
  if (!NV.rem?._vapidPub) return 'cfg';
  if (Notification.permission === 'denied') return 'neg';
  const s = await avSub(); return s && Notification.permission === 'granted' && NV.rem?._subs?.[avId()] ? 'on' : 'off';
}
function cardAvisos() { const a = AV.get(), rot = t => `<div class="mut" style="font-size:12.5px;font-weight:600;margin:12px 0 5px">${t}</div>`;
  return `<section class="card" id="cAv"><h2>Notificações</h2><div id="avAp" class="avAp"></div>
    ${AV_TIPOS.map(([k, n, ops]) => rot(n) + `<div class="seg" data-av="${k}">${ops.map(([v, r]) => `<button data-v="${v}" class="${String(a[k] || 0) === String(v) ? 'on' : ''}">${r}</button>`).join('')}</div>`).join('')}</section>`; }
async function avAparelho() { const el = tela.querySelector('#avAp'); if (!el) return; const e = await avEstado();
  const T = { local: 'Disponível no app publicado.', sem: 'Este navegador não recebe notificações.', ios: 'No iPhone, adicione o app à Tela de Início (Compartilhar › Adicionar à Tela de Início) e abra por lá.', cfg: 'Envio ainda não configurado.', neg: 'Notificações bloqueadas nos ajustes do aparelho.' };
  el.innerHTML = e === 'on' ? `<span><b>✓</b> Ativas neste aparelho</span><span><button class="mini" id="avT" type="button">Testar</button> <button class="mini" id="avD" type="button">Desativar</button></span>`
    : e === 'off' ? `<button class="botao" id="avL" type="button">Ativar neste aparelho</button>` : `<span class="mut">${T[e]}</span>`;
  el.querySelector('#avL')?.addEventListener('click', avAtivar); el.querySelector('#avD')?.addEventListener('click', avDesativar);
  el.querySelector('#avT')?.addEventListener('click', () => { NV.F.setDoc(NV.rAj, { _teste: Date.now() }, { merge: true }).then(() => toast('Teste pedido: chega na próxima rodada do robô'), () => toast('Não foi possível pedir o teste.')); });
}
const b64Bytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const avRotulo = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Navegador'; };
const avGrava = s => NV.F.setDoc(NV.rAj, { _subs: { [avId()]: JSON.stringify({ ...s.toJSON(), ap: avRotulo(), em: HOJE }) } }, { merge: true }).then(() => { NV.rem._subs = { ...(NV.rem._subs || {}), [avId()]: JSON.stringify(s.toJSON()) }; });
async function avAtivar() {
  try {
    if ((await Notification.requestPermission()) !== 'granted') { avAparelho(); return; }
    const reg = await navigator.serviceWorker.ready, k = b64Bytes(NV.rem._vapidPub);
    let s = await reg.pushManager.getSubscription();
    if (s && s.options?.applicationServerKey && new Uint8Array(s.options.applicationServerKey).join() !== k.join()) { await s.unsubscribe(); s = null; }
    s ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
    await avGrava(s); sobeVigia(true); toast('Notificações ativas neste aparelho');
  } catch (_) { toast('Não foi possível ativar as notificações.'); }
  avAparelho();
}
async function avDesativar() {
  try { const s = await avSub(); if (s) await s.unsubscribe(); await NV.F.setDoc(NV.rAj, { _subs: { [avId()]: NV.F.deleteField() } }, { merge: true }); if (NV.rem._subs) delete NV.rem._subs[avId()]; toast('Notificações desativadas neste aparelho'); } catch (_) { toast('Não foi possível desativar.'); }
  avAparelho();
}
function ligaAvisos() {
  avAparelho();
  tela.querySelectorAll('#cAv [data-av] button').forEach(b => b.addEventListener('click', () => { const k = b.closest('[data-av]').dataset.av, a = AV.get(), v = b.dataset.v, n = +v;
    if (v === '0') delete a[k]; else a[k] = isNaN(n) ? v : n; AV.set(a); b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); sobeVigia(true); }));
}
// resumo da carteira para o robô decidir os avisos com o app fechado (fica no Firestore, nunca no repositório)
function vigia() {
  const c0 = conta; conta = 'tudo';
  try {
    const c = carteira(), q = {}, p = {}, x = {}, r2 = v => Math.round(v * 100) / 100;
    for (const it of c.itens) { if (it.cat === 'acoes' || it.cat === 'fiis') { q[it.id] = +it.qtd.toFixed(6); p[it.id] = precoBRL(it.id); } else if (it.cat === 'exterior') { const f = fxDe(qmo(it.id)); x[it.id] = [+it.qtd.toFixed(6), +(precoBRL(it.id) / f).toFixed(6), f]; } }
    aplicaAcomp(); const ac = ACOMP.get(), meus = new Set(c.itens.filter(i => i.cat === 'acoes').map(i => i.id)), teto = {}, tac = {}, acl = [];
    for (const t of Object.keys(D.indicadores)) { let i = null, s = null; try { i = indic(t); } catch (_) {} if (!i) continue; const meu = meus.has(t);
      if (!meu && (ac[t] === 0 || !(i.teto || ac[t] === 1))) continue; if (!meu) acl.push(t); if (!(i.teto > 0)) continue;
      try { s = estrat(t).sit; } catch (_) {} if (s !== 'fora') (meu ? teto : tac)[t] = r2(i.teto); }
    const mc = escada(ESC_PATR, c.investido).d.filter(o => o.v > c.investido).slice(0, 3).map(o => [o.v, o.nome]);
    const lim = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10), pm = new Map();
    for (const o of provFuturos()) if (o.dataPgto <= lim && o.liquido > 0) { const k = o.dataPgto + '|' + o.ticker; pm.set(k, (pm.get(k) || 0) + o.liquido); }
    const ev = evolucao(), ini = ev.filter(e => e.mes < MES_ATUAL).pop(), dep = e => ini && e.mes > ini.mes && e.mes <= MES_ATUAL;
    const m = ini ? { mes: MES_ATUAL, ini: r2(ini.valor), ap: r2(aportesTab().filter(dep).reduce((t, e) => t + e.v, 0)), aj: r2(ev.filter(dep).reduce((t, e) => t + (e.aj || 0), 0)) } : null;
    return { v: 1, em: new Date().toISOString(), q, p, x, fx: D.cotacoes.usdbrl || 0, patr: r2(c.investido), mc, teto, tac, ac: acl, prov: [...pm].map(([k, v]) => [...k.split('|'), r2(v)]), m };
  } finally { conta = c0; }
}
let VIG_T = 0, VIG_U = 0;
function sobeVigia(ja) {
  clearTimeout(VIG_T); if (!NV || !D) return;
  if (!ja && Date.now() - VIG_U < 60e3) return;
  VIG_T = setTimeout(async () => { try {
    if (!Object.values(AV.get()).some(Boolean)) return; VIG_U = Date.now();
    const v = vigia(), k = JSON.stringify({ ...v, em: 0, p: 0, fx: 0, patr: Math.round(v.patr / 1000), x: Object.keys(v.x).map(t => t + v.x[t][0]) });
    if (k === localStorage.getItem('vigiaK') && Date.now() - (+localStorage.getItem('vigiaT') || 0) < 20 * 3600e3) return;
    await NV.F.setDoc(NV.rAj, { _vigia: JSON.stringify(v) }, { merge: true }); localStorage.setItem('vigiaK', k); localStorage.setItem('vigiaT', String(Date.now()));
    // a inscrição do aparelho pode ser renovada pelo navegador: mantém a da nuvem igual
    const s = await avSub(), id = avId(); if (s && NV.rem?._subs?.[id] && !NV.rem._subs[id].includes(s.endpoint)) avGrava(s);
  } catch (_) {} }, ja ? 300 : 4000);
}
const AL = [['rf', 'rendaFixa'], ['acoes', 'acoes'], ['fiis', 'fiis'], ['exterior', 'exterior'], ['caixa', 'caixa']];
function cardAloc(c) { const alvo = D.alocacaoAlvo, base = c.investido || 1, al = AL; return `<section class="card">
      <h2>Alocação <button class="mini" id="edAl">Editar faixas</button></h2>
      <div class="aloc">${(() => { const esc0 = Math.min(1, 1.12 * Math.max(...al.map(([k, a]) => Math.max(alvo[a][2], (c.cats[k]?.valor || 0) / base)))) || 1; const pc = x => Math.min(100, x / esc0 * 100);
        return al.map(([k, a]) => { const v = c.cats[k]?.valor || 0, f = v / base, [mi, id, ma] = alvo[a]; const st = f < mi - 1e-9 ? 'baixo' : f > ma + 1e-9 ? 'alto' : 'ok';
        return `<div><div class="l"><span>${CAT[k].emoji} ${CAT[k].nome}</span><span class="num"><span class="mut">hoje</span> <b class="${st}">${P(f)}</b></span></div><div class="trilho"><i class="${st}" data-w="${pc(f)}"></i><s style="left:${pc(mi)}%"></s><s style="left:${pc(ma)}%"></s><u style="left:${pc(id)}%"></u></div><div class="alv num"><span><s></s>mínimo ${P0(mi)}</span><span><u></u>ideal ${P0(id)}</span><span><s></s>máximo ${P0(ma)}</span></div></div>`; }).join(''); })()}</div>
      <div class="leg"><span><i class="ok"></i>Na faixa</span><span><i class="baixo"></i>Abaixo</span><span><i class="alto"></i>Acima</span></div>
    </section>`; }
function editarFaixas() { const al = AL;
    const A = D.alocacaoAlvo, pc = v => String(Math.round(v * 1000) / 10).replace('.', ',');
    dlg.innerHTML = `<form class="form" id="fA" method="dialog"><h3>Faixas de alocação</h3>
      <div class="g4 rot"><span></span><span>Mínimo %</span><span>Ideal %</span><span>Máximo %</span></div>
      ${al.map(([k, a]) => `<div class="g4"><span>${CAT[k].emoji} ${CAT[k].nome}</span>${[0, 1, 2].map(i => `<input name="${a}${i}" inputmode="decimal" value="${pc(A[a][i])}" aria-label="${CAT[k].nome} ${['mínimo', 'ideal', 'máximo'][i]}">`).join('')}</div>`).join('')}
      <div class="erro" id="msg"></div><div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Salvar</button></div></form>`;
    dlg.querySelector('#cx').onclick = fechar;
    dlg.querySelector('#fA').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), o = {}; for (const [, a] of al) { o[a] = [0, 1, 2].map(i => parseFloat(String(f.get(a + i)).replace(',', '.')) / 100); if (!(o[a][0] >= 0 && o[a][1] >= o[a][0] && o[a][2] >= o[a][1] && o[a][2] <= 1)) { dlg.querySelector('#msg').textContent = 'Use mínimo, ideal e máximo em ordem crescente'; return; } }
      const ant = D.alocacaoAlvo; const grava = x => { D.alocacaoAlvo = x; try { LS.setItem('alvo', JSON.stringify(x)); } catch (_) {} };
      grava({ ...ant, ...o }); fechar(); mostrar(); toast('Salvo', () => { grava(ant); mostrar(); }); };
    dlg.showModal();
}
// Início: o que acontece hoje (pagamentos, data-com, maiores variações) e, em dia parado, o próximo provento
function provFuturos() { const o = D.proventos.filter(p => filtro(p.conta) && p.dataPgto >= HOJE).map(p => ({ ...p }));
  for (const e of D.mercado?.agenda || []) { if (D.ativos[e.t]?.classe !== 'fii' || !(e.pag >= HOJE) || !(e.valor > 0) || !e.com) continue; for (const p of posicoes(e.com)) if (p.ticker === e.t && p.qtd > 0 && filtro(p.conta) && !o.some(x => x.ticker === e.t && x.conta === p.conta && x.dataPgto === e.pag)) o.push({ ticker: e.t, dataPgto: e.pag, dataCom: e.com, conta: p.conta, tipo: 'rendimento', liquido: p.qtd * e.valor, qtdBase: p.qtd, valorUnit: e.valor }); }
  return o.sort((a, b) => (a.dataPgto < b.dataPgto ? -1 : 1)); }
function cardHoje(c) {
  const em = t => (D.ativos[t]?.classe === 'fii' ? '🏢' : D.ativos[t]?.classe === 'exterior' ? '🌎' : '📈');
  // proventos: hoje ou, não havendo, o próximo dia com recebimento; a lista aberta junta as contas e traz ativo, valor e data
  const fut = provFuturos(), pg = fut.filter(p => p.dataPgto === HOJE), px = fut.find(p => p.dataPgto > HOJE), alvo = pg.length ? pg : px ? fut.filter(p => p.dataPgto === px.dataPgto) : [];
  const jun = new Map(); for (const p of fut) { const k = p.dataPgto + '|' + p.ticker, o = jun.get(k) || { t: p.ticker, d: p.dataPgto, v: 0, u: 0, ext: p.ext, conta: p.conta, est: p.dtEst || p.dtRol }; o.v += p.liquido; o.u += p.usdLiq || 0; jun.set(k, o); }
  const lp = [...jun.values()].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : b.v - a.v)).slice(0, 12);
  const cP = alvo.length ? `<div class="bloq" data-ex="pv" role="button" aria-expanded="false"><div class="rot">💰 ${pg.length ? 'Pago hoje' : 'Próximo'}</div><div class="v num">${RG(alvo.reduce((t, p) => t + p.liquido, 0))}</div><div class="s num">${pg.length ? '' : dBR(px.dataPgto).slice(0, 5) + (alvo.every(p => p.dtEst || p.dtRol) ? ' est. · ' : ' · ')}${new Set(alvo.map(p => p.ticker)).size === 1 ? esc(alvo[0].ticker) : new Set(alvo.map(p => p.ticker)).size + ' ativos'}</div><div class="s3">ver lista <i>▾</i></div></div>` : '';
  const pP = alvo.length ? `<div class="dobraEvo" data-px="pv"><div><div class="pxin"><div class="colh"><span>Ativo</span><span>Valor · data</span></div><ul class="lista comp">${lp.map(o => `<li data-id="${esc(o.t)}"><span class="n">${em(o.t)} ${esc(o.t)}</span><span class="v num">${vProv({ ext: o.ext }, o.u, o.v)} <small class="mut">${o.d === HOJE ? 'hoje' : dBR(o.d).slice(0, 5) + (o.est ? ' est.' : '')}</small></span></li>`).join('')}</ul></div></div></div>` : '';
  // resultados: o último divulgado; aberto, os últimos (tocar abre o documento) e os próximos com data estimada
  const RS = D.mercado?.resultados || {}, dd = d => Math.round((new Date(HOJE) - new Date(d)) / 864e5), quando = d => { const n = dd(d); return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : n < 7 ? `há ${n} dias` : dBR(d).slice(0, 5); };
  const ac = c.itens.filter(i => i.cat === 'acoes' && RS[i.id]).map(i => ({ t: i.id, ...RS[i.id] })), ult = ac.filter(r => r.d).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 8), prx = ac.filter(r => r.pd >= HOJE).sort((a, b) => (a.pd < b.pd ? -1 : 1)).slice(0, 8);
  const cR = ult.length ? `<div class="bloq" data-ex="rs" role="button" aria-expanded="false"><div class="rot">📊 Último resultado</div><div class="v">${esc(ult[0].t)}${dd(ult[0].d) <= 2 ? ' <span class="pil pos">novo</span>' : ''}</div><div class="s num">${quando(ult[0].d)}</div><div class="s3">ver lista <i>▾</i></div></div>` : '';
  const pR = ult.length ? `<div class="dobraEvo" data-px="rs"><div><div class="pxin"><div class="colh"><span>Últimos</span><span>Divulgado</span></div><ul class="lista comp">${ult.map(r => `<li data-doc="${esc(r.l || '')}" data-t="${esc(r.t)}"><span class="n">📊 ${esc(r.t)} <small class="mut">abrir ↗</small></span><span class="v num">${quando(r.d)}</span></li>`).join('')}</ul>${prx.length ? `<div class="colh" style="margin-top:12px"><span>Próximos</span><span>Data prevista</span></div><ul class="lista comp">${prx.map(r => `<li data-id="${esc(r.t)}"><span class="n">📆 ${esc(r.t)}</span><span class="v num">~${dBR(r.pd).slice(0, 5)}</span></li>`).join('')}</ul>` : ''}</div></div></div>` : '';
  return cP || cR ? `<section class="card sec" id="cHoje"><h2>Meus ativos</h2><div class="duo ma">${cP}${cR}</div>${pP}${pR}</section>` : '';
}
// a CVM entrega o PDF com o tipo errado (text/html), e o celular o abre como texto: o app baixa o arquivo e o reapresenta como PDF
async function abrirDoc(url, t) { if (!/^https?:\/\//.test(url)) return; url = url.replace(/^http:/, 'https:');
  const movel = matchMedia('(pointer:coarse)').matches, w = movel ? null : window.open('', '_blank'); toast('Abrindo o resultado de ' + t + '…');
  try { const r = await fetch(url); if (!r.ok) throw 0; const b = await r.arrayBuffer(); if (new TextDecoder('latin1').decode(b.slice(0, 5)) !== '%PDF-') throw 0;
    const u = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })); setTimeout(() => URL.revokeObjectURL(u), 120000);
    if (w) w.location.href = u; else { const a = document.createElement('a'); a.href = u; a.download = `${t} resultado.pdf`; a.target = '_blank'; document.body.append(a); a.click(); a.remove(); }
  } catch (_) { if (w) w.location.href = url; else window.open(url, '_blank', 'noopener'); } }
// variação do dia no card do Início: a mesma conta do gráfico de Evolução (1 mês), do patrimônio financeiro inteiro.
// Agora menos o último fechamento antes de hoje (cotações de fechamento do histórico, dólar PTAX do dia, renda fixa na curva),
// com as quantidades de hoje, para compras e vendas do dia não virarem ganho ou perda. Caixa entra igual nos dois lados.
// fechamento de um ativo do exterior na data, na moeda da fonte. Cotação que não é de depois da data (fonte parada ou bolsa de lá fechada)
// já é o próprio fechamento: sem isso, a alta do último pregão conhecido voltaria todo dia como ganho de hoje
function fechoExt(H, t, d) {
  const x = D.mercado?.exterior?.[t], tab = H?.ext?.[t]?.d || {}; let v = 0, kd = ''; for (const k in tab) if (k <= d && k > kd && tab[k] > 0) { kd = k; v = tab[k]; }
  if (x?.dia && x.preco > 0) { if (x.dia <= d && x.dia >= kd) return x.preco; if (x.dia > d && kd < d && x.anterior > 0) return x.anterior; }
  return v;
}
function varDoDia(c, H) {
  if (!H) return null; const UD = D.mercado?.indices?.usdDia || {}, kUD = Object.keys(UD).sort(), fxD = fxDia();
  const ate = (tab, d) => { let v = 0, kd = ''; for (const k in tab || {}) if (k <= d && k > kd && tab[k] > 0) { kd = k; v = tab[k]; } return v; };
  let prev = ''; for (const i of c.itens) { if (i.qtd == null || i.cat === 'exterior') continue; for (const d in H.b3?.[i.id]?.d || {}) if (d < HOJE && d > prev) prev = d; }
  if (!prev) return null; const uPrev = ate(UD, prev) || D.cotacoes.usdbrl || 0;
  let d = 0; const PT = { acoes: { d: 0, a: 0 }, fiis: { d: 0, a: 0 }, rf: { d: 0, a: 0 }, exterior: { d: 0, a: 0 } };
  for (const i of c.itens) { if (i.qtd == null || !(i.qtd > 0)) continue;
    const f = i.cat === 'exterior' ? fechoExt(H, i.id, prev) * (qmo(i.id) === 'USD' ? uPrev : fxD(prev, qmo(i.id))) : ate(H.b3?.[i.id]?.d, prev); if (!(f > 0)) continue;
    const k = i.cat in PT ? i.cat : 'acoes'; d += i.valor - i.qtd * f; PT[k].d += i.valor - i.qtd * f; PT[k].a += i.qtd * f; }
  { const evs = provEvs(), a0 = aReceber(prev, evs), a1 = aReceber(HOJE, evs), pg = pagosCxApos(prev); for (const k of ['acoes', 'fiis', 'exterior']) { const x = a1[k] - a0[k] + pg[k]; d += x; PT[k].d += x; } }
  if (c.cats.rf) { let a = 0; for (const r of D.rendaFixa) if (filtro(r.conta)) a += rfLiqEm(r, prev); if (isFinite(a) && a > 0) { d += c.cats.rf.valor - a; PT.rf = { d: c.cats.rf.valor - a, a }; } }
  const ontem = kUD.filter(k => k < HOJE).pop(), util = ![0, 6].includes(new Date(HOJE + 'T12:00:00Z').getUTCDay());
  const partes = [['acoes', 'Ações', '📈'], ['fiis', 'FIIs', '🏢'], ['rf', 'Renda fixa', '🏦'], ['exterior', 'Exterior', '🌎']].filter(([k]) => PT[k].a > 0).map(([k, n, e]) => ({ k, n, e, d: PT[k].d, p: PT[k].d / PT[k].a }));
  return { d, partes, p: c.investido - d > 0 ? d / (c.investido - d) : 0, prev, rot: util && prev === ontem ? 'hoje' : 'desde ' + dBR(prev).slice(0, 5) };
}
const pilV = x => `<span class="pil ${sinal(x.d)}">${x.d > 0 ? '+' : ''}${R(x.d)} · ${Ps(x.p)}</span>`;
// modo privacidade: olhinho discreto no card principal do Início; borra os valores em todas as telas (fica só neste aparelho, fora da nuvem e do Histórico)
const OLHO = `<button type="button" class="olho" aria-label="Esconder valores"><svg viewBox="0 0 24 24" aria-hidden="true"><g class="aberto"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></g><g class="fechado"><path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></g></svg></button>`;
const privLiga = raiz => raiz.querySelectorAll('.olho').forEach(b => { const marca = () => { const on = document.documentElement.classList.contains('priv'); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Mostrar valores' : 'Esconder valores'); }; marca();
  b.addEventListener('click', e => { e.stopPropagation(); const on = !document.documentElement.classList.contains('priv'); document.documentElement.classList.toggle('priv', on); try { localStorage.setItem('priv', on ? '1' : '0'); } catch (_) {} marca(); }); });
// liquidez: o que dá para sacar já (caixa das contas, Tesouro Selic e poupança); proventos a receber ficam de fora
const liquidez = c => { const caixa = (c.cats.caixa?.itens || []).filter(i => !i.arec).reduce((t, i) => t + i.valor, 0), selic = (c.cats.rf?.itens || []).filter(i => i.rf?.indexador === 'SELIC').reduce((t, i) => t + i.valor, 0), poup = c.cats.poupanca?.valor || 0;
  const partes = [['💵', 'Caixa', caixa], ['🏦', 'Tesouro Selic', selic], ['🐷', 'Poupança', poup]].filter(p => p[2] > 0.5).map(([e, n, v]) => ({ e, n, v })); return { tot: caixa + selic + poup, partes }; };
const pilDia = x => `<button type="button" class="vdBt" aria-expanded="false">${pilV(x)}<small>${x.rot}</small><i class="seta">▾</i></button><div class="dobraEvo vdPx"><div><ul class="vdL">${x.partes.map(p => `<li>${pilV(p)}<span>${p.e} ${p.n}</span></li>`).join('')}</ul></div></div>`;
V.inicio = () => {
  const c = carteira(); const r = rendaMensal(); const ult = addMes(MES_ATUAL, -1);
  const med = media12(r, ult); const medAnt = media12(r, addMes(ult, -12));
  const rent = c.custoAtivos ? c.varAtivos / c.custoAtivos : 0;
  const ytd = (() => { const ev = evolucao(), ano = MES_ATUAL.slice(0, 4); const ini = ev.filter(x => x.mes < ano + '-01').pop(); if (!ini) return null;
    const ap = aportesTab().filter(x => x.mes.startsWith(ano)).reduce((t, x) => t + x.v, 0), g = c.investido - ini.valor - ap - ev.filter(x => x.mes.startsWith(ano)).reduce((t, x) => t + (x.aj || 0), 0), b = ini.valor + ap / 2; return { ano, g, p: b > 0 ? g / b : 0, ap }; })();
  const mesR = (() => { const ev = evolucao(), ini = ev.filter(x => x.mes < MES_ATUAL).pop(); if (!ini) return null; const dep = x => x.mes > ini.mes && x.mes <= MES_ATUAL;
    const ap = aportesTab().filter(dep).reduce((t, x) => t + x.v, 0), g = c.investido - ini.valor - ap - ev.filter(dep).reduce((t, x) => t + (x.aj || 0), 0), b = ini.valor + ap / 2; return { g, p: b > 0 ? g / b : 0, ap, ini: ini.valor, iniRot: mBR(ini.mes), rot: ini.mes === ult ? 'Em ' + mBR(MES_ATUAL) : 'Após ' + mBR(ini.mes) }; })();
  const pm = r.find(x => x.mes === MES_ATUAL) || { total: 0, receber: 0, fiis: 0 };
  // FIIs do mês em curso: o total digitado é previsão; só conta como recebido o que os fundos já pagaram
  const fiiPago = (() => { let t = 0; for (const e of D.mercado?.agenda || []) { if (D.ativos[e.t]?.classe !== 'fii' || !e.pag?.startsWith(MES_ATUAL) || e.pag > HOJE || !(e.valor > 0) || !e.com) continue; for (const p of posicoes(e.com)) if (p.ticker === e.t && p.qtd > 0 && filtro(p.conta)) t += p.qtd * e.valor; } return t; })();
  const aRec = pm.receber + Math.max(0, (pm.fiis || 0) - fiiPago), evoAb = localStorage.getItem('evoAb') === '1';
  const podeU = estr(conta), moV = moC(conta), U = podeU && emUSD, rC = U ? cvUSD(r, moV) : r, wr = f => (U ? comUSD(f, moV) : f);
  const ult12 = rC.filter(x => x.mes > addMes(ult, -12) && x.mes <= MES_ATUAL).map(x => ({ ...x, rot: mBR(x.mes).slice(0, 3) }));
  const sgv = v => (v > 0 ? '+' : v < 0 ? '−' : '') + N(Math.abs(v));
  const anoA = ytd ? anosEvo().get(ytd.ano) : null;
  const pxRA = anoA ? `<div class="dobraEvo" data-px="ra"><div><div class="pxin"><div class="colh"><span>Mês</span><span>Variação sem o aporte</span></div><ul class="lista comp">${anoA.ms.slice().reverse().map(m => `<li class="fixo"><span class="n">${m.rot === 'hoje' ? mBR(MES_ATUAL) : m.rot}</span><span class="v num ${sinal(m.g)}">${sgv(m.g)} · ${Ps(m.p)}</span></li>`).join('')}</ul><button class="mini pxbt" type="button" data-ir="anos">Ano a ano, com aportes</button></div></div></div>` : '';
  const pxRM = mesR ? `<div class="dobraEvo" data-px="rm"><div><div class="pxin"><ul class="conta4 num"><li><span>Fechamento de ${mesR.iniRot}</span><b>${R(mesR.ini)}</b></li><li><span>${mesR.ap < 0 ? 'Resgates' : 'Aportes'}</span><b>${sgv(mesR.ap)}</b></li><li><span>Variação sem o aporte</span><b class="${sinal(mesR.g)}">${sgv(mesR.g)}</b></li><li class="tot"><span>Hoje</span><b>${R(c.investido)}</b></li></ul></div></div></div>` : '';
  const m12 = r.filter(x => x.mes > addMes(ult, -12) && x.mes <= ult);
  const pxPA = `<div class="dobraEvo" data-px="pa"><div><div class="pxin"><ul class="meses2 num">${m12.map(x => `<li><span>${mBR(x.mes)}</span><b>${N(x.total)}</b></li>`).join('')}</ul><button class="mini pxbt" type="button" data-ir="prov">Ver Proventos</button></div></div></div>`;
  const liq = liquidez(c);
  tela.innerHTML = `
  <div class="colunas"><div>
    ${cardEventos()}
    <section class="card heroi">
      <div class="rot">Investimentos${OLHO}</div>
      <div class="total num" data-v="${c.investido.toFixed(2)}">${RG(c.investido)}</div>
      ${podeU && fxDe(moV) > 0 ? `<div class="emusd num"><small>Em ${MO[moV].n}</small><b>${fMo(moV)(c.investido / fxDe(moV))}</b><span>${MO[moV].n} a ${fCam.format(fxDe(moV))}${autoMo(moV) ? ' · agora' : ''}</span></div>` : ''}
      <div class="hoje num" id="vDia"></div>
      <div class="sub"><span class="mut">Patrimônio total <b class="num">${R(c.total)}</b></span><button type="button" class="evoBt" id="evoBt" aria-expanded="${evoAb}">Evolução <i>▾</i></button></div>
    </section>${avAtraso()}${cardRetro()}
    <div class="dobraEvo${evoAb ? ' aberta' : ''}" id="dobraEvo"><div><section class="card"><h2${podeU ? ' class="h2l"' : ''}>Evolução<span class="abas evoP" id="evoP">${[['tudo', 'Início'], ['1a', 'Ano'], ['1m', 'Mês']].map(([k, n]) => `<button type="button" data-k="${k}" class="${k === evoPer ? 'on' : ''}">${n}</button>`).join('')}</span><span class="h2bt">${btUSD(podeU, moV)}<button class="mini" id="btAnos" type="button">🔍 Detalhes</button></span></h2><div id="gEvoW"><div class="fig baixa" id="gEvo"></div></div></section></div></div>
    <section class="card sec"><h2>Resultado</h2><div class="duo ma">
      ${ytd ? `<div class="bloq t-${sinal(ytd.g)}" data-ex="ra" role="button" aria-expanded="false"><div class="rot">Em ${ytd.ano}</div><div class="v num ${sinal(ytd.g)}">${RG(ytd.g)}</div><div class="s num ${sinal(ytd.g)}">${Ps(ytd.p)} no ano</div><div class="s3 num">Aportes ${Rc(ytd.ap)}</div></div>` : `<div class="bloq t-${sinal(c.varAtivos)}"><div class="rot">Valorização</div><div class="v num ${sinal(c.varAtivos)}">${RG(c.varAtivos)}</div><div class="s num ${sinal(rent)}">${Ps(rent)} sobre custo</div></div>`}
      ${mesR ? `<div class="bloq t-${sinal(mesR.g)}" data-ex="rm" role="button" aria-expanded="false"><div class="rot">${mesR.rot}</div><div class="v num ${sinal(mesR.g)}">${RG(mesR.g)}</div><div class="s num ${sinal(mesR.g)}">${Ps(mesR.p)}</div><div class="s3 num">Aportes ${Rc(mesR.ap)}</div></div>` : ''}
    </div>${pxRA}${pxRM}</section>
    <section class="card sec"><h2>Proventos</h2><div class="duo ma">
      <div class="bloq" data-ex="pa" role="button" aria-expanded="false"><div class="rot">Média por mês</div><div class="v num">${RG(med)}</div><div class="s num ${sinal(med - medAnt)}">${medAnt ? Ps(med / medAnt - 1) + ' em 1 ano' : '—'}</div><div class="s3">últimos 12 meses</div></div>
      <div class="bloq" data-ex="pm" role="button" aria-expanded="false"><div class="rot">Em ${mBR(MES_ATUAL)}</div><div class="v num">${RG(pm.total + pm.receber)}</div><div class="s num">${aRec > 0.5 ? (aRec >= 1000 ? 'R$ ' + curto(aRec) : 'R$ ' + Math.round(aRec).toLocaleString('pt-BR')) + ' a receber' : 'recebidos'}</div><div class="s3">🔍 por ativo</div></div>
    </div>${pxPA}<div class="dobraEvo" data-px="pm"><div><div class="pxin" id="pxPM"></div></div></div></section>
    ${cardHoje(c)}
  </div><div>
    <section class="card">
      <h2>Por categoria</h2>
      ${(() => { const li = k => { const x = c.cats[k]; const sec = ['caixa', 'poupanca', 'emprestimos'].includes(k); const v = sec ? null : x.valor / x.custo - 1;
        return `<li data-g="${sec ? 'outros' : k}"><span class="n">${CAT[k].emoji} ${CAT[k].nome}</span><span class="v num">${R(x.valor)}</span><span class="d num">${x.itens.length} ${x.itens.length === 1 ? 'item' : 'itens'} · ${P(x.valor / (sec && k !== 'caixa' ? c.total : c.investido))} do total</span><span class="p num ${v == null ? 'mut' : sinal(v)}"></span></li>`; };
        const inv = ['acoes', 'fiis', 'rf', 'exterior', 'caixa'].filter(k => c.cats[k]), fora = ['poupanca', 'emprestimos'].filter(k => c.cats[k]);
        return `<ul class="lista">${inv.map(li).join('')}</ul>${fora.length ? `</section><section class="card"><h2>Fora dos investimentos <b class="num">${R(fora.reduce((t, k) => t + c.cats[k].valor, 0))}</b></h2><ul class="lista">${fora.map(li).join('')}</ul>` : ''}`; })()}
    </section>
    ${liq.tot > 0.5 ? `<section class="card"><details class="rec"><summary><h2>Liquidez <b class="num">${R(liq.tot)}</b></h2></summary><ul class="lista">${liq.partes.map(p => `<li class="fixo"><span class="n">${p.e} ${p.n}</span><span class="v num">${R(p.v)}</span><span class="d num">${P(p.v / liq.tot)} da liquidez</span></li>`).join('')}</ul></details></section>` : ''}
  </div></div>`;
  contaAnim(tela.querySelector('.total'));
  cotHist().then(H => { const el = tela.querySelector('#vDia'), x = varDoDia(c, H); if (!el) return; if (x) { el.innerHTML = pilDia(x); el.classList.add('ok'); el.style.setProperty('--pw', Math.max(...[...el.querySelectorAll('.pil')].map(x => x.offsetWidth)) + 'px'); const b = el.querySelector('.vdBt'); b.addEventListener('click', () => { const ab = el.querySelector('.vdPx').classList.toggle('aberta'); b.setAttribute('aria-expanded', ab); }); } else el.remove(); });
  requestAnimationFrame(() => tela.querySelectorAll('.trilho i').forEach(i => (i.style.width = i.dataset.w + '%')));
  { let se = serieEvo(c); if (U) se = cvUSD(se, moV);
    // período: desde o início (fechamentos mensais, eixo do zero), 1 ano (últimos 12 fechamentos) ou 1 mês (dia a dia, recalculado com as cotações de cada dia)
    const desEvo = () => { const w = tela.querySelector('#gEvoW'); if (!w) return; w.innerHTML = `<div class="fig baixa" id="gEvo${evoPer === 'tudo' ? '' : '-' + evoPer}"></div>`; const g = w.firstChild;
      if (evoPer === 'tudo') linha(g, se, wr(resEvo));
      else if (evoPer === '1a') cotGraf(g, se.filter(x => x.mes >= (+HOJE.slice(0, 4) - 1) + '-12').map(x => ({ d: x.hoje ? HOJE : x.mes + '-28', m: x.mes, v: x.valor, ap: x.aporte || 0, aj: x.aj || 0 })), U && moV, true, false, 'ano');
      else { const u = se[se.length - 1], a = se[se.length - 2], base = a ? { v: a.valor, ap: u.aporte || 0, aj: u.aj || 0 } : null; cotGraf(g, [], U && moV, false, false, 'mês'); evoDiaria(c, U && moV, base).then(pts => { if (g.isConnected && evoPer === '1m') cotGraf(g, pts, U && moV, false, false, 'mês'); }); } };
    if (se.length > 1) { desEvo(); tela.querySelectorAll('#evoP button').forEach(b => b.addEventListener('click', () => { evoPer = b.dataset.k; tela.querySelectorAll('#evoP button').forEach(x => x.classList.toggle('on', x === b)); desEvo(); })); } else tela.querySelector('#gEvo').closest('section').remove(); }
  privLiga(tela);
  tela.querySelector('#btRetro')?.addEventListener('click', () => abrirRetro(retroAno()).catch(() => toast('Não foi possível abrir a retrospectiva.')));
  tela.querySelector('#btAnos')?.addEventListener('click', abrirAnos);
  tela.querySelector('#evoBt').addEventListener('click', e => { const ab = tela.querySelector('#dobraEvo').classList.toggle('aberta'); e.currentTarget.setAttribute('aria-expanded', ab); try { localStorage.setItem('evoAb', ab ? '1' : '0'); } catch (_) {} });
  tela.querySelectorAll('[data-ir]').forEach(d => d.addEventListener('click', () => { if (d.dataset.ir === 'anos') abrirAnos(); else location.hash = 'proventos'; }));
  tela.querySelectorAll('li[data-g]').forEach(li => li.addEventListener('click', () => { catSel = li.dataset.g; location.hash = 'carteira'; }));
  tela.querySelectorAll('#cHoje li[data-id]').forEach(li => li.addEventListener('click', () => (location.hash = 'ativo-' + li.dataset.id)));
  tela.querySelectorAll('#cHoje li[data-doc]').forEach(li => li.addEventListener('click', () => abrirDoc(li.dataset.doc, li.dataset.t)));
  tela.querySelectorAll('.sec .bloq[data-ex]').forEach(d => d.addEventListener('click', async () => { const k = d.dataset.ex, sec = d.closest('.sec');
    if (k === 'pm') { const el = sec.querySelector('#pxPM'); if (el && !el.dataset.ok) { el.dataset.ok = 1; catProv = 'tudo'; el.innerHTML = await detProvHTML(MES_ATUAL); await new Promise(r => requestAnimationFrame(r)); } }
    sec.querySelectorAll('[data-px]').forEach(p => { const ab = p.dataset.px === k && !p.classList.contains('aberta'); p.classList.toggle('aberta', ab); sec.querySelector(`[data-ex="${p.dataset.px}"]`)?.setAttribute('aria-expanded', ab); }); }));
};

let catSel = 'geral';
const abertas = new Set(), recC = new Set();
let modoComp = 'ativos';
const GRUPOS = [['acoes', 'Ações', '📈', ['acoes']], ['fiis', 'FIIs', '🏢', ['fiis']], ['rf', 'Renda fixa', '🏦', ['rf']], ['exterior', 'Exterior', '🌎', ['exterior']], ['outros', 'Outros', '🗂️', ['caixa', 'poupanca', 'emprestimos']]];
// Carteira > Renda fixa: cupons (juros) e amortizações das debêntures, separados dos proventos
// quanto vence em cada ano: valor de hoje dos títulos, com os anos sem vencimento à mostra; tocar a barra lista os títulos do ano
function cardVenc(c, rcS, rcH) {
  return (c.cats.rf?.itens || []).filter(i => i.rf?.vencimento).length > 1 ? `<section class="${rcS('ven')}" id="cVen">${rcH('ven', 'Vencimentos <span>valor de hoje</span>')}<div class="fig" id="gVen-${conta}"></div><ul class="lista comp" id="venL"></ul></div></div></section>` : '';
}
function ligaVenc(c) {
  const g = tela.querySelector('#cVen .fig'); if (!g) return; const its = c.cats.rf.itens.filter(i => i.rf?.vencimento), tot = its.reduce((t, i) => t + i.valor, 0), por = new Map();
  for (const i of its) { const a = i.rf.vencimento.slice(0, 4); if (!por.has(a)) por.set(a, []); por.get(a).push(i); }
  const as = [...por.keys()].sort(), d = []; for (let a = +as[0]; a <= +as[as.length - 1]; a++) { const l = por.get(String(a)) || []; d.push({ mes: a + '-12', rot: String(a), rf: l.reduce((t, i) => t + i.valor, 0), l }); }
  const ul = tela.querySelector('#venL'); const res = x => { const l = x.l.slice().sort((p, q) => (p.rf.vencimento < q.rf.vencimento ? -1 : p.rf.vencimento > q.rf.vencimento ? 1 : q.valor - p.valor));
    ul.innerHTML = l.map(i => `<li data-id="${esc(i.id)}"><span class="n">${esc(i.nome)} <small class="mut">${dBR(i.rf.vencimento).slice(0, 5)}</small></span><span class="v num">${R(i.valor)}</span></li>`).join(''); ul.querySelectorAll('li').forEach(li => li.addEventListener('click', () => (location.hash = 'ativo-' + li.dataset.id)));
    return [[x.rot, R(x.rf)], ['Da renda fixa', P(tot ? x.rf / tot : 0)], ['Títulos', String(l.length)]]; }; res.cores = { rf: 'var(--navy2)' };
  barras(g, d, ['rf'], res, d.findIndex(x => x.rot >= HOJE.slice(0, 4) && x.rf > 0));
}
function cardCupons(rcS, rcH) {
  const rs = D.rendaFixa.map((r, i) => [r, i]).filter(([r]) => r.debAuto && filtro(r.conta)); if (!rs.length) return '';
  const rec = [], prox = []; for (const [r, i] of rs) { for (const e of r.evs || []) rec.push({ ...e, k: r.debK, id: 'rf' + i }); for (const e of r.prox || []) prox.push({ ...e, k: r.debK, id: 'rf' + i }); }
  const lim = addMes(MES_ATUAL, -12) + '-31', ja = rec.filter(e => e.d > lim), jur = ja.filter(e => e.t === 'J' || e.t === 'P').reduce((t, e) => t + e.v, 0), amo = ja.filter(e => e.t !== 'J' && e.t !== 'P').reduce((t, e) => t + e.v, 0);
  const junta = l => { const m = new Map(); for (const e of l) { const k = e.d + '|' + e.k, o = m.get(k) || { d: e.d, k: e.k, id: e.id, ts: [], v: 0 }; o.ts.push(DEB_TP[e.t] || e.t); o.v += e.v || 0; m.set(k, o); } return [...m.values()]; };
  const nomeT = ts => [...new Set(ts)].map((t, i) => (i ? t.toLowerCase() : t)).join(' e ');
  const pr = junta(prox).sort((a, b) => (a.d < b.d ? -1 : 1)), rc = junta(rec).sort((a, b) => (a.d < b.d ? 1 : -1));
  const li = (o, fut) => `<li data-id="${o.id}"><span class="n">${esc(o.k)}</span><span class="v num${fut ? ' mut' : ''}">${fut ? '⏳ a receber' : R(o.v)}</span><span class="d">${nomeT(o.ts)} · ${dBR(o.d)}</span>${fut ? '<span class="p num mut">valor sai no dia</span>' : ''}</li>`;
  return `<section class="${rcS('cup')}" id="cCup">${rcH('cup', 'Cupons e amortizações <span>debêntures</span>')}
    <div class="kv"><div>Cupons (12 m)<b class="num">${R(jur)}</b></div><div>Amortizações (12 m)<b class="num">${R(amo)}</b></div></div>
    ${pr.length ? `<div class="colh"><span>Próximos</span><span></span></div><ul class="lista">${pr.map(o => li(o, true)).join('')}</ul>` : ''}
    <div class="colh"><span>Recebidos</span><span>${rc.length}</span></div><ul class="lista">${rc.slice(0, 8).map(o => li(o)).join('')}</ul>
    ${rc.length > 8 ? `<details class="rec"><summary class="mut">Ver todos (${rc.length})</summary><ul class="lista">${rc.slice(8).map(o => li(o)).join('')}</ul></details>` : ''}
    <p class="notaRF">Pagamentos por título, do SND, desde a compra. Cupons são juros; amortizações devolvem parte do capital e reduzem o custo do título. Ficam fora de Proventos e entram no caixa da conta.</p></div></div></section>`;
}
V.carteira = () => {
  const c = carteira();
  const gs = GRUPOS.map(([id, nome, e, ks]) => ({ id, nome, e, ks: ks.filter(k => c.cats[k]), valor: ks.reduce((t, k) => t + (c.cats[k]?.valor || 0), 0) })).filter(g => g.ks.length);
  if (catSel !== 'geral' && !gs.some(g => g.id === catSel)) catSel = 'geral';
  const mostra = catSel === 'geral' ? ORDEM : gs.find(g => g.id === catSel).ks;
  const grupoSel = gs.find(g => g.id === catSel); const temSeg = ['acoes', 'fiis', 'rf', 'exterior'].includes(catSel);
  const compItens = (() => { if (!grupoSel) return ['acoes', 'fiis', 'rf', 'exterior', 'caixa'].filter(k => c.cats[k]).map(k => ({ nome: CAT[k].nome, valor: c.cats[k].valor }));
    const its = grupoSel.ks.flatMap(k => c.cats[k].itens); if (!temSeg || modoComp === 'ativos') { // renda fixa: compras do mesmo título do Tesouro (espécie e vencimento iguais) viram uma fatia só
      const g = new Map(); for (const i of its) { const tes = i.rf && /^Tesouro/.test(i.nome); const nome = tes ? (i.rf.indexador === 'SELIC' ? 'Tesouro Selic ' : i.rf.indexador === 'IPCA' ? 'Tesouro IPCA ' : 'Tesouro Pré ') + (i.rf.vencimento || '').slice(0, 4) : i.rf && i.nome === 'CDB' ? `CDB ${(i.rf.vencimento || '').slice(0, 4)}` : i.nome; g.set(nome, (g.get(nome) || 0) + i.valor); }
      return [...g].map(([nome, valor]) => ({ nome, valor })); }
    const m = new Map(); for (const i of its) { const s = (i.rf ? (i.rf.indexador === 'SELIC' ? 'Selic' : i.rf.indexador === 'PRE' ? 'Prefixado' : i.rf.indexador + ' +') : i.desc) || 'Sem segmento'; m.set(s, (m.get(s) || 0) + i.valor); } return [...m].map(([nome, valor]) => ({ nome, valor })); })();
  const rcH = (k, t) => `<h2 class="rc" data-rc="${k}" role="button" aria-expanded="${!recC.has(k)}">${t}<i class="seta">▾</i></h2><div class="dobraEvo${recC.has(k) ? '' : ' aberta'}"><div>`, rcS = k => `card${recC.has(k) ? ' fechado' : ''}`;
  const comp = `<section class="${rcS('comp')}">${rcH('comp', 'Composição')}${temSeg ? `<div class="abas" id="modoC"><button data-m="ativos" class="${modoComp === 'ativos' ? 'on' : ''}">${catSel === 'rf' ? 'Títulos' : 'Ativos'}</button><button data-m="seg" class="${modoComp === 'seg' ? 'on' : ''}">${catSel === 'rf' ? 'Indexador' : 'Segmento'}</button></div>` : ''}<div class="rosca" id="gComp-${catSel}-${modoComp}"></div></div></div></section>`;
  const depois = `${['acoes', 'fiis', 'exterior'].includes(catSel) ? `<section class="${rcS('pos')}" id="cPosC">${rcH('pos', 'Posições <span>a preço de hoje</span>')}<div class="fig alta" id="gPosC-${catSel}-${conta}"></div><div class="leg legp" id="legP"></div></div></div></section>` : ''}${catSel === 'fiis' ? cardEsperados(fiisEsperados()) : ''}${catSel === 'rf' ? cardVenc(c, rcS, rcH) + cardCupons(rcS, rcH) : ''}`;
  const comAl = false; // a alocação foi para Ajustes
  tela.innerHTML = `<div class="chips" id="chips"><button data-g="geral" class="${catSel === 'geral' ? 'on' : ''}"><small>Resumo</small><b>Geral</b></button>${gs.map(g => `<button data-g="${g.id}" class="${g.id === catSel ? 'on' : ''}"><small>${g.e} ${g.nome}</small><b class="num">${curto2(g.valor)}</b></button>`).join('')}</div>` + `<div class="colunas"><div>${comp}</div><div>` +
  mostra.filter(k => c.cats[k]).map(k => { const x = c.cats[k];
    const geral = catSel === 'geral', fechado = geral ? !abertas.has(k) : recC.has('l' + k), fr = x.valor / (c.investido || 1);
    return `<section class="card${fechado ? ' fechado' : ''}"><div class="grupo dobra" data-k="${k}" role="button" aria-expanded="${!fechado}"><span class="t"><span>${CAT[k].emoji}</span>${CAT[k].nome}</span><span class="num"><b>${R(x.valor)}</b>${['poupanca', 'emprestimos'].includes(k) ? '' : ` <span class="mut">${P(fr)}</span>`}<i class="seta">▾</i></span></div>
    <div class="dobraEvo${fechado ? '' : ' aberta'}"><div>
    ${k === 'exterior' ? [...new Set(x.itens.map(i => moA(i.id)))].map(mo => `<div class="l2" style="margin:0 0 6px"><span class="num"><b>${fMo(mo)(x.itens.filter(i => moA(i.id) === mo).reduce((t, i) => t + i.valorUSD, 0))}</b></span><span class="mut num">${MO[mo].n[0].toUpperCase() + MO[mo].n.slice(1)} ${fCam.format(fxDe(mo))}${autoMo(mo) ? ' · agora' : ''}</span></div>`).join('') : ''}
    ${k === 'rf' ? `<div class="colh"><span>Taxa · vencimento</span><span>Valor · valorização</span></div>` : { acoes: 1, fiis: 1, exterior: 1 }[k] ? `<div class="colh"><span>Ativo</span><span>Preço médio · valorização</span></div>` : ''}
    <ul class="lista">${x.itens.map(it => { const v = ['caixa', 'poupanca', 'emprestimos'].includes(k) ? null : it.valor / it.custo - 1;
      const det = k === 'exterior' ? `${fQ.format(it.qtd)} · ${fMo(moA(it.id))(it.valorUSD)}` : it.qtd != null ? `${fQ.format(it.qtd)} · PM ${R(it.custo / it.qtd)}` : k === 'rf' ? it.desc.replace(' vence ', ' ') : it.desc;
      const multi = conta === 'tudo' && Object.keys(it.contas).length > 1 ? ' · 2 contas' : '';
      const cot = it.qtd == null ? '' : k === 'exterior' ? fMo(moA(it.id))(D.cotacoes.usd[it.id] || 0) : R(precoBRL(it.id));
      if (cot) return `<li class="hb" data-id="${esc(it.id)}"><span class="n">${esc(it.nome)}${multi ? `<small>${multi.slice(3)}</small>` : ''}</span><span class="p num mut">PM ${k === 'exterior' ? fMo(moA(it.id))(it.qtd ? it.custoUSD / it.qtd : 0) : R(it.custo / it.qtd)} · <b class="${sinal(v)}">${Ps(v)}</b></span><span class="painel num"><span><small>${k === 'fiis' ? 'Cotas' : 'Quantidade'}</small><b>${fQ.format(it.qtd)}</b></span><span><small>Cotação</small><b>${cot}</b>${varHB(it.id, k === 'exterior')}</span><span><small>Valor hoje</small><b>${R(it.valor)}</b>${k === 'exterior' ? `<i>${fMo(moA(it.id))(it.valorUSD)}</i>` : ''}</span></span></li>`;
      return `<li data-id="${esc(it.id)}"><span class="n">${esc(it.nome)}</span><span class="v num">${R(it.valor)}</span><span class="d">${esc(det)}${multi}</span><span class="p num ${v == null ? 'mut' : sinal(v)}">${v == null ? '' : Ps(v)}</span>${cot ? `<span class="cq num"><small>Cotação</small><b>${cot}</b>${varHB(it.id, k === 'exterior')}</span>` : ''}</li>`; }).join('')}</ul></div></div></section>`; }).join('') + depois + `${comAl ? cardAloc(c) : ''}<p class="nota">Cotações de ${DCOT()}${D.cotacoes.aoVivo ? '' : ' · planilha'}</p>${avAtraso()}</div></div>`;
  rosca(tela.querySelector('.rosca'), compItens); ligaVenc(c);
  tela.querySelector('#edAl')?.addEventListener('click', editarFaixas);
  requestAnimationFrame(() => tela.querySelectorAll('.aloc .trilho i').forEach(i => (i.style.width = i.dataset.w + '%')));
  const gpc = tela.querySelector('#cPosC .fig'); if (gpc) { const its = grupoSel.ks.flatMap(k => c.cats[k].itens).filter(i => i.qtd > 0), pr = new Map(its.map(i => [i.id, i.valor / i.qtd])), sp = seriePos(its.map(i => i.id));
    const PL = ['#2f7de1', '#00b89c', '#b146c2', '#e0a100', '#e5484d', '#7cb518', '#9a6b3f', '#3bb0c9', '#f2777a', '#8f5bd6', '#1f3d5c', '#f08c3a', '#c2c94e', '#6fd0b5'], top = its.slice().sort((a, b) => b.valor - a.valor).slice(0, PL.length).map(i => i.id), ser = its.length > PL.length ? [...top, 'Demais'] : top, cores = Object.fromEntries(ser.map((t, j) => [t, t === 'Demais' ? '#9aa59d' : PL[j]]));
    const sd = sp.meses.map((m, j) => { const d = { mes: m, rot: m.slice(0, 4), total: 0, Demais: 0 }; for (const t of top) d[t] = 0; for (const [t, o] of sp.por) { const v = o[j] * (pr.get(t) || 0); d.total += v; if (t in d && t !== 'Demais') d[t] = v; else d.Demais += v; } return d; });
    const leg = tela.querySelector('#legP'), res = d => { leg.innerHTML = ser.map(t => `<span><i style="background:${cores[t]}"></i>${esc(t)} <b class="num">${curto2(d[t])}</b></span>`).join(''); return [[d.mes === MES_ATUAL ? 'Hoje' : mBR(d.mes), R(d.total)]]; }; res.cores = cores;
    if (sd.length > 2) areas(gpc, sd, ser, res); else gpc.closest('section').remove(); }
  tela.querySelectorAll('#modoC button').forEach(b => b.addEventListener('click', () => { modoComp = b.dataset.m; const y = scrollY; V.carteira(); scrollTo(0, y); }));
  tela.querySelectorAll('.dobra').forEach(g => g.addEventListener('click', () => { const k = g.dataset.k, geral = catSel === 'geral', S = geral ? abertas : recC, q = geral ? k : 'l' + k; S.has(q) ? S.delete(q) : S.add(q); const ab = geral ? S.has(q) : !S.has(q), sec = g.parentNode; sec.classList.toggle('fechado', !ab); sec.querySelector('.dobraEvo')?.classList.toggle('aberta', ab); g.setAttribute('aria-expanded', ab); }));
  tela.querySelectorAll('h2[data-rc]').forEach(h => h.addEventListener('click', () => { const k = h.dataset.rc; recC.has(k) ? recC.delete(k) : recC.add(k); const ab = !recC.has(k), sec = h.parentNode; sec.classList.toggle('fechado', !ab); sec.querySelector('.dobraEvo')?.classList.toggle('aberta', ab); h.setAttribute('aria-expanded', ab); }));
  tela.querySelectorAll('#chips button').forEach(b => b.addEventListener('click', () => { catSel = b.dataset.g; V.carteira(); }));
  tela.querySelectorAll('li[data-id]').forEach(li => { if (!li.closest('#venL')) li.addEventListener('click', () => { if (li.dataset.id !== 'arec') location.hash = 'ativo-' + li.dataset.id; }); });
};

// ---------- tela do ativo: nome, histórico de cotação ----------
const titulo = t => String(t || '').toLowerCase().replace(/(^|[\s\-\/(])([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase()).replace(/ (De|Do|Da|Dos|Das|E|Em) /g, m => m.toLowerCase()).replace(/\s+S\.?\s?\/?\s?a\.?$/i, '').replace(/\bFii\b/g, 'FII').replace(/^Bco /, 'Banco ').replace(/^Cia /, 'Companhia ').trim();
function nomeAtivo(id) { const M = D.mercado || {}; if (M.nomes?.[id]) return titulo(M.nomes[id]);
  const fn = M.fiis?.[id]?.nome; if (fn && fn.length > 22) return titulo(fn.replace(/\s*[-–]?\s*\(?\bFUNDO\s+DE\s+INVESTIMENTO.*$/i, '').replace(/\s*[-–]\s*FII\b.*$/i, '').replace(/\s+RESPONSABILIDADE LIMITADA$/i, ''));
  if (M.fiis?.[id]) return '';
  const b = M.acoes?.[id]?.nome; if (b) { let x = ' ' + b + ' '; for (let i = 0; i < 6; i++) x = x.replace(/ (ON|PN|PNA|PNB|PNC|UNT|CI|ER|N1|N2|NM|EJ|ED|EDJ|EB|ES|EG|ATZ|MA|MB|M2|DRN|DR[1-3]|A|B) $/, ' '); return titulo(x.trim()); }
  return M.exterior?.[id]?.nome || ''; }
let COTH = null; const cotHist = () => (COTH ||= fetch('cothist.json').then(r => (r.ok ? r.json() : null)).catch(() => null));
function serieCot(H, id, ext, hoje) { const o = ext ? H?.ext?.[id] : H?.b3?.[id]; if (!o) return null; const aj = ext ? [] : H.aj?.[id] || [], fat = d => aj.reduce((f, [da, k]) => (d < da ? f * k : f), 1);
  const dia = Object.entries(o.d || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => ({ d, v: v * fat(d) })), mes = Object.entries(o.m || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).filter(([m]) => m < MES_ATUAL).map(([m, v]) => ({ d: m + '-28', m, v: v * fat(m + '-31') }));
  if (hoje > 0) { if (!dia.length || dia[dia.length - 1].d < HOJE) dia.push({ d: HOJE, v: hoje }); else dia[dia.length - 1].v = hoje; mes.push({ d: HOJE, m: MES_ATUAL, v: hoje }); }
  return { dia, mes }; }
// cotações ao longo do dia (arquivo do robô, um ponto por atualização); relido a cada 5 minutos
let INTRA = null, INTRA_T = 0;
function intraDia() { if (!INTRA || Date.now() - INTRA_T > 3e5) { INTRA_T = Date.now(); INTRA = fetch('intradia.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null); } return INTRA; }
function cotGraf(el, pts, usd, mensal, intr, rotPer) { el._d = { pts, usd, mensal, intr, rotPer }; if (!el._pn) el._pn = painel(el); const f = v => (usd ? fMo(usd === true ? 'USD' : usd)(v) : R(v));
  const draw = () => { const { pts, mensal, intr, rotPer } = el._d, W = el.clientWidth, H = el.clientHeight; if (!W) return; if (pts.length < 2) { el.innerHTML = `<p class="vazio">${intr ? 'O gráfico do dia aparece depois das primeiras atualizações do pregão.' : 'Sem histórico para este período.'}</p>`; el._pn.innerHTML = ''; return; }
    let sel = pts.length - 1; const vs = pts.map(p => p.v), mn0 = Math.min(...vs), mx0 = Math.max(...vs), fol = (mx0 - mn0) * 0.12 || mx0 * 0.02, mn = Math.max(0, mn0 - fol), mx = mx0 + fol, pad = { l: CALHA + 2, r: 10, t: 10, b: 20 };
    const x = i => pad.l + i * (W - pad.l - pad.r) / (pts.length - 1), y = v => (H - pad.b) - ((v - mn) / (mx - mn || 1)) * (H - pad.t - pad.b), sobe = pts[pts.length - 1].v >= pts[0].v, cor = sobe ? 'var(--pos)' : 'var(--neg)';
    const p = pts.map((q, i) => `${x(i).toFixed(1)},${y(q.v).toFixed(1)}`); let s = `<defs><linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sobe ? '#1f9d55' : '#d23b30'}" stop-opacity=".22"/><stop offset="1" stop-color="${sobe ? '#1f9d55' : '#d23b30'}" stop-opacity="0"/></linearGradient></defs>`;
    for (let k = 0; k <= 3; k++) { const v = mn + (mx - mn) * k / 3; s += `<line x1="${CALHA}" x2="${W}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--linha);stroke-width:1"/><text x="${CALHA - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="10" style="fill:var(--mut);stroke:none">${mx0 >= 1e5 ? curto2(v) : N(v)}</text>`; }
    s += `<path d="M${p.join('L')}L${x(pts.length - 1)},${H - pad.b}L${x(0)},${H - pad.b}Z" fill="url(#gc)" style="stroke:none"/><path d="M${p.join('L')}" stroke="${cor}" stroke-width="2" fill="none" stroke-linejoin="round"/>`;
    const rotD = q => (q.t ? q.t : mensal ? mBR(q.m || q.d.slice(0, 7)) : dBR(q.d).slice(0, 5)); [0, Math.floor((pts.length - 1) / 2), pts.length - 1].forEach((i, k) => { s += `<text x="${x(i)}" y="${H - 5}" text-anchor="${k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}" font-size="10" fill="currentColor" style="stroke:none;opacity:.6">${rotD(pts[i])}</text>`; });
    s += `<line id="mkl" x1="${x(sel)}" x2="${x(sel)}" y1="${pad.t}" y2="${H - pad.b}" stroke="currentColor" stroke-width="1" style="opacity:.25"/><circle id="mk" r="4.5" fill="${cor}" stroke="var(--card)" stroke-width="2" cx="${x(sel)}" cy="${y(pts[sel].v)}"/><rect id="toq" x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H}" fill="transparent" style="stroke:none"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
    const mk = el.querySelector('#mk'), mkl = el.querySelector('#mkl'), mostra = () => { const q = pts[sel], v0 = pts[0].v, dv = q.v / v0 - 1; mk.setAttribute('cx', x(sel)); mk.setAttribute('cy', y(q.v)); mkl.setAttribute('x1', x(sel)); mkl.setAttribute('x2', x(sel));
      if (rotPer) { el._pn.classList.add('evo4'); const sg = v => `<span class="num ${sinal(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${N(Math.abs(v))}</span>`, rot = q.d === HOJE ? 'Hoje' : mensal ? mBR(q.m || q.d.slice(0, 7)) : dBR(q.d); let c2, c3, c4;
        if (q.ap != null || q.apT != null) { let ap = q.apT ?? 0, aj = q.ajT ?? 0; if (q.apT == null) for (let i = 1; i <= sel; i++) { ap += pts[i].ap; aj += pts[i].aj; } const g = q.v - v0 - ap - aj; c2 = [(ap < 0 ? 'Resgates' : 'Aportes') + ' no ' + rotPer, `<span class="num">${N(Math.abs(ap))}</span>`]; c3 = ['Variação líq. no ' + rotPer, sg(g)]; c4 = ['Variação líq. em %', `<span class="num ${sinal(g)}">${Ps(g / v0)}</span>`]; }
        else { c2 = ['Variação com aportes', sg(q.v - v0)]; c3 = ['Mín. · máx. no ' + rotPer, `<span class="num">${curto2(mn0)} · ${curto2(mx0)}</span>`]; c4 = ['Variação em %', `<span class="num ${sinal(dv)}">${Ps(dv)}</span>`]; }
        el._pn.innerHTML = `<div><small>${rot}</small><b class="num">${f(q.v)}</b></div>` + [c2, c3, c4].map(c => `<div><small>${c[0]}</small>${c[1]}</div>`).join(''); return; }
      el._pn.innerHTML = `<div><small>${q.t ? (q.ant ? 'Fech. anterior' : dBR(q.d).slice(0, 5) + ' ' + q.t) : q.d === HOJE ? 'Hoje' : mensal ? mBR(q.m || q.d.slice(0, 7)) : dBR(q.d)}</small><b class="num">${f(q.v)}</b></div><div><small>${rotPer || (intr ? 'No dia' : 'No período')}</small><span class="num ${sinal(dv)}">${Ps(dv)}</span></div>${mx0 >= 1e5 ? '' : `<div><small>Mín. · máx.</small><span class="num">${ mx0 >= 100 ? fQ.format(Math.round(mn0)) + ' · ' + fQ.format(Math.round(mx0)) : N(mn0) + ' · ' + N(mx0)}</span></div>`}`; };
    const toca = e => { const r = el.getBoundingClientRect(), px = (e.clientX - r.left - pad.l) / (W - pad.l - pad.r); sel = Math.max(0, Math.min(pts.length - 1, Math.round(px * (pts.length - 1)))); mostra(); };
    const tq = el.querySelector('#toq'); tq.addEventListener('pointerdown', toca); tq.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') toca(e); }); mostra(); };
  el._draw = draw; if (!el._ro) { el._ro = new ResizeObserver(() => el._draw()); el._ro.observe(el); } else draw(); }
let perCot = '1A';
V.ativo = id => {
  const c = carteira(); const it = c.itens.find(i => i.id === id);
  if (!it) { location.hash = 'carteira'; return; }
  const dA = it.rf?.debAuto, v = dA ? it.valor + it.rf.amort + it.rf.juros - it.rf.aporte : it.valor - it.custo, base = dA ? it.rf.aporte : it.custo; // debênture: ganho total, com o que já pagou
  const pgFut = new Set((D.mercado?.agenda || []).filter(e => e.t === it.id && e.pag > HOJE).map(e => e.pag.slice(0, 7)));
  const prov = provDe(it.id).filter(p => filtro(p.conta) && p.dataPgto && p.dataPgto <= HOJE && !(p.rep && pgFut.has(p.mes))).sort((a, b) => (a.dataPgto < b.dataPgto ? -1 : 1));
  let pend = provDe(it.id).filter(p => filtro(p.conta) && p.dataPgto > HOJE);
  // FII anunciado em mês que já tem total digitado: aparece aqui como a receber, sem entrar na soma (o total do mês já o contém)
  if (D.ativos[it.id]?.classe === 'fii') for (const e of D.mercado?.agenda || []) { if (e.t !== it.id || !(e.pag > HOJE) || !(e.valor > 0) || !e.com) continue; for (const p of posicoes(e.com)) if (p.ticker === e.t && p.qtd > 0 && filtro(p.conta) && !pend.some(x => x.conta === p.conta && x.dataPgto === e.pag)) pend.push({ dataPgto: e.pag, conta: p.conta, tipo: 'rendimento', liquido: p.qtd * e.valor, qtdBase: p.qtd, valorUnit: e.valor }); }
  pend.sort((a, b) => (a.dataPgto < b.dataPgto ? -1 : 1));
  const p12 = prov.filter(p => p.dataPgto > addMes(MES_ATUAL, -12) + '-31').reduce((s, p) => s + p.liquido, 0);
  const ptot = prov.reduce((s, p) => s + p.liquido, 0);
  const NOMEMOV = { compra: 'Compra', venda: 'Venda', subscricao: 'Subscrição', bonificacao: 'Bonificação', desdobramento: 'Desdobramento', grupamento: 'Grupamento', conversao: 'Conversão', entrada: 'Incorporação' };
  const movs = it.movs.filter(m => filtro(m.conta)).sort((a, b) => (a.data < b.data ? 1 : -1));
  const contas = Object.entries(it.contas);
  const rv = it.qtd != null && ['acoes', 'fiis', 'exterior'].includes(it.cat), nmA = rv ? nomeAtivo(it.id) : '', Ma = D.mercado?.acoes?.[it.id], Mf = D.mercado?.fiis?.[it.id], Hh = D.mercado?.hist?.[it.id], Rs = D.mercado?.resultados?.[it.id];
  const kv = (r, v, c) => (v == null || v === '' ? '' : `<div>${r}<b class="num${c ? ' ' + c : ''}">${v}</b></div>`), nn = (v, f) => (v == null || !isFinite(v) || v === 0 ? null : f(v));
  const ind = it.cat === 'acoes' && Ma ? [kv('P/L', nn(Ma.pl, N)), kv('P/L médio 5 anos', nn(Hh?.plMedio, N)), kv('P/VP', nn(Ma.pvp, N)), kv('DY 12 meses', nn(Ma.dy, P)), kv('ROE', nn(Ma.roe, P)), kv('ROE médio 5 anos', nn(Hh?.roeMedio, P)), kv('Margem líquida', nn(Ma.margemLiq, P)), kv('Dív. líq./EBIT', nn(Ma.dlEbit, N)), kv('Lucro por ação', nn(Ma.lpa, R)), kv('Valor patr. por ação', nn(Ma.vpa, R)), kv('Cresc. receita 5 anos', nn(Ma.cresc5a, Ps)), kv('Patrimônio líquido', nn(Ma.patrimonio, v => 'R$ ' + curto(v)))].join('')
    : it.cat === 'fiis' && Mf ? [kv('Segmento', Mf.segmento ? esc(Mf.segmento) : null), kv('P/VP', nn(Mf.pvp, N)), kv('DY 12 meses', nn(Mf.dy, P)), kv('Valor patr. por cota', nn(Mf.vpCota, R)), kv('Vacância', Mf.vacancia != null ? P(Mf.vacancia) : null), kv('Cotistas', nn(Mf.cotistas, v => fQ.format(v))), kv('Patrimônio', nn(Mf.patrimonio, v => 'R$ ' + curto(v))), kv('Liquidez diária', nn(Mf.liquidez, v => 'R$ ' + curto(v)))].join('') : '';
  const pAno = new Map(); for (const p of prov) { const a = (p.dataPgto || p.mes || '').slice(0, 4); pAno.set(a, (pAno.get(a) || 0) + p.liquido); } const pAnos = [...pAno].sort((a, b) => (a[0] < b[0] ? 1 : -1)), pMax = Math.max(1, ...pAnos.map(x => x[1]));
  const lPv = [...pend.slice().reverse(), ...prov.slice().reverse()], edPv = p => D.proventos.includes(p) && podeEditar('proventos', p);
  tela.innerHTML = `
  <div class="cab"><button class="voltar" id="volta">‹ Carteira</button><span class="mut">${CAT[it.cat].emoji} ${CAT[it.cat].nome}</span>${it.outro || it.rf ? '<button class="voltar" id="edita" style="margin-left:auto">Editar</button>' : ''}</div>
  <section class="card">
    <h2${it.rf ? ' class="h2q"' : ''}>${esc(it.nome)} <span>${esc(it.desc)}</span></h2>
    ${nmA && nmA.toLowerCase() !== String(it.nome).toLowerCase() ? `<div class="nomeA">${esc(nmA)}</div>` : ''}
    <div class="total num" data-v="${it.valor.toFixed(2)}">${RG(it.valor)}</div>
    <div class="sub num">${it.outro ? '' : `<span class="${sinal(v)}">${R(v)} · ${Ps(base ? v / base : 0)}</span>`}${it.rf ? `<span class="mut">${it.rf.ir > 0 ? 'líquido de IR' : 'isento de IR'}</span>` : ''}${it.cat === 'exterior' ? `<b>${fMo(moA(it.id))(it.valorUSD)}</b>` : ''}</div>
    ${it.qtd != null ? `<div class="cotbox num"><span class="rot">Cotação</span><b>${it.cat === 'exterior' ? fMo(moA(it.id))(D.cotacoes.usd[it.id] || 0) : R(precoBRL(it.id))}</b>${varHB(it.id, it.cat === 'exterior')}<span class="q">${D.cotacoes.var?.[it.id] != null ? `Fech. anterior ${it.cat === 'exterior' ? fMo(moA(it.id))(D.cotacoes.usd[it.id] / (1 + D.cotacoes.var[it.id])) : R(precoBRL(it.id) / (1 + D.cotacoes.var[it.id]))} · ` : ''}${it.cat === 'exterior' && D.mercado?.exterior?.[it.id]?.dia < HOJE ? 'pregão de ' + dBR(D.mercado.exterior[it.id].dia).slice(0, 5) : DCOT()}</span></div>` : ''}
  </section>
  ${rv ? `<section class="card" id="cCot"><h2>Cotação${it.cat === 'exterior' ? ' <span>em dólar</span>' : ''}</h2><div class="abas" id="perC">${['Dia', '1M', '1A', '5A'].map(k => `<button data-k="${k}" class="${k === perCot ? 'on' : ''}">${k}</button>`).join('')}</div><div class="fig" id="gCot-${esc(it.id)}"></div></section>` : ''}
  ${it.cat === 'exterior' ? `<section class="card"><h2>Em ${MO[moA(it.id)].n} <span>${MO[moA(it.id)].n[0].toUpperCase() + MO[moA(it.id)].n.slice(1)} ${fCam.format(fxDe(moA(it.id)))}${autoMo(moA(it.id)) ? ' · agora' : ''}</span></h2><div class="kv">
    <div>Cotação<b class="num">${fMo(moA(it.id))(D.cotacoes.usd[it.id] || 0)}</b></div><div>Preço médio<b class="num">${fMo(moA(it.id))(it.qtd ? it.custoUSD / it.qtd : 0)}</b></div><div>Câmbio médio<b class="num">${fCam.format(it.custoUSD ? it.custo / it.custoUSD : 0)}</b></div>
    <div>Custo<b class="num">${fMo(moA(it.id))(it.custoUSD)}</b></div><div>Resultado<b class="num ${sinal(it.valorUSD - it.custoUSD)}">${fMo(moA(it.id))(it.valorUSD - it.custoUSD)}</b></div><div>Retorno<b class="num ${sinal(it.valorUSD - it.custoUSD)}">${P(it.custoUSD ? it.valorUSD / it.custoUSD - 1 : 0)}</b></div>
  </div></section>` : ''}
  ${it.rf ? rfCard(it.rf) : ''}
  ${it.outro && it.outro === saldoItem(it.outro.conta) ? cxExtrato(it.outro) : ''}
  <section class="card"${it.outro ? ' hidden' : ''}>${it.cat === 'exterior' ? '<h2>Em real</h2>' : rv ? '<h2>Minha posição</h2>' : it.rf ? '<h2>O título</h2>' : ''}<div class="kv">
    ${it.qtd != null ? `<div>Quantidade<b class="num">${fQ.format(it.qtd)}</b></div><div>Preço médio<b class="num">${R(it.custo / it.qtd)}</b></div>` : ''}
    <div>Custo<b class="num">${R(it.custo)}</b></div>
    ${it.fiscal && Math.abs(it.fiscal - it.custo) > 1 ? `<div>PM fiscal<b class="num">${R(it.fiscal / it.qtd)}</b></div>` : ''}
    ${it.qtd != null ? `<div>Proventos 12m<b class="num">${R(p12)}</b></div><div>Yield on cost<b class="num">${P(it.custo ? p12 / it.custo : 0)}</b></div><div>Proventos recebidos<b class="num">${R(ptot)}</b></div><div>Retorno total<b class="num ${sinal(v + ptot)}">${Ps(it.custo ? (v + ptot) / it.custo : 0)}</b></div>` : ''}
    ${it.rf ? `<div>Aplicação<b>${dBR(it.rf.dataAplic)}</b></div><div>Vencimento<b>${dBR(it.rf.vencimento)}</b></div><div>${it.rf.taxaEm ? 'Taxa da emissão' : 'Taxa contratada'}<b class="num">${it.rf.indexador === 'SELIC' ? 'Selic' : it.rf.taxa != null ? (it.rf.indexador === 'IPCA' ? 'IPCA + ' : it.rf.indexador === 'CDI' ? 'CDI + ' : '') + fP.format(it.rf.taxa) : 'não informada'}</b></div>${it.rf.debK ? `<div>Código<b>${esc(it.rf.debK)}${it.rf.deb ? '' : ' <i class="mut">(encontrado)</i>'}</b></div>` : ''}${it.rf.debQ ? `<div>Quantidade<b class="num">${fQ.format(it.rf.debQ)}${it.rf.debQest ? ' <i class="mut">(estimada)</i>' : ''}</b></div><div>Preço na curva<b class="num">${R(DEB.pu[it.rf.debK])}</b></div>` : ''}${it.rf.mtm ? `<div>Taxa de mercado hoje<b class="num">${it.rf.indexador === 'IPCA' ? 'IPCA + ' : it.rf.indexador === 'SELIC' ? 'Selic + ' : ''}${fP.format(it.rf.mtm.taxa)}</b></div>` : ''}${it.rf.rating ? `<div>Rating<b>${esc(it.rf.rating)}</b></div>` : ''}` : ''}
  </div></section>
  ${rv ? `<section class="card" id="cInd"><h2>Indicadores</h2><div class="kv">${ind}<div id="m52a"></div><div id="m52b"></div></div></section>` : ''}
  ${Rs && it.cat === 'acoes' ? `<section class="card"><h2>Resultados</h2><ul class="lista comp">${Rs.d ? `<li data-doc="${esc(Rs.l || '')}" role="button"><span class="n">Último${Rs.ref ? ' · ' + Math.ceil(+Rs.ref.slice(5, 7) / 3) + 'T' + Rs.ref.slice(2, 4) : ''}</span><span class="v num">${dBR(Rs.d)} <i class="mut">›</i></span></li>` : ''}${Rs.pd ? `<li class="fixo"><span class="n">Próximo${Rs.pr ? ' · ' + esc(Rs.pr) : ''}</span><span class="v num mut">~${dBR(Rs.pd)}</span></li>` : ''}</ul></section>` : ''}
  ${contas.length > 1 ? `<section class="card contas"><h2>Por conta</h2>${contas.map(([k, x]) => `<div class="l"><span>${CONTAS[k]}${x.qtd != null ? ' · ' + fQ.format(x.qtd) : ''}</span><span class="num">${R(x.valor)}</span></div><div class="trilho"><i data-w="${(x.valor / it.valor) * 100}"></i></div>`).join('')}</section>` : ''}
  ${it.qtd != null && movs.length ? `<section class="card" id="cPos"><h2>Posição <span>a preço de hoje</span></h2><div class="fig" id="gPos-${esc(it.id)}"></div></section>` : ''}
  ${movs.length ? `<section class="card"><details class="rec"><summary><h2>Movimentos <span>${movs.length}</span></h2></summary><ul class="lista">${movs.map((m, i) => `<li ${podeEditar('lancamentos', m) ? `data-mv="${i}" role="button"` : 'class="fixo"'}><span class="n">${NOMEMOV[m.tipo] || m.tipo}${m.tipo === 'conversao' ? ' → ' + esc(m.para) : m.tipo === 'entrada' ? ' de ' + esc(m.de) : ''}</span><span class="v num">${m.tipo === 'conversao' ? fQ.format(m.qtd) + ' → ' + fQ.format(m.qtdPara) : m.tipo === 'entrada' ? '+' + fQ.format(m.qtdPara) : m.qtdApos ? '→ ' + fQ.format(m.qtdApos) : m.fator ? '×' + m.fator : (m.tipo === 'venda' ? '−' : '+') + fQ.format(m.qtd)}</span><span class="d">${dBR(m.data)} · ${CONTAS[m.conta]}</span><span class="p num mut">${m.precoUSD != null ? fMo(moA(it.id))(m.precoUSD) : m.preco ? R(m.preco) : ''}</span></li>`).join('')}</ul></details></section>` : ''}
  ${prov.length + pend.length ? `<section class="card">${pAnos.length ? `<h2>Proventos por ano <span>recebidos</span></h2><div class="contas pano">${pAnos.map(([a, v]) => `<div class="l"><span>${a}</span><span class="num">${R(v)}</span></div><div class="trilho"><i data-w="${(v / pMax) * 100}"></i></div>`).join('')}</div>` : ''}<details class="rec"><summary><h2>Proventos <span>${prov.length}${pend.length ? ' · ' + pend.length + ' a receber' : ''}</span></h2></summary><ul class="lista pvL">${lPv.map((p, i) => `<li ${edPv(p) ? `data-pv="${i}" role="button"` : 'class="fixo"'}><span class="n">${{ dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento' }[p.tipo]}</span><span class="v num">${vProv(p)}</span><span class="d">${p.dataPgto > HOJE ? '⏳ a receber em ' : ''}${p.rep ? mBR(p.mes) : dBR(p.dataPgto) + (p.dtEst || p.dtRol ? ' (estimada)' : '')} · ${CONTAS[p.conta]}</span><span class="p num mut">${p.est ? 'estimado pela sobra do mês' : p.rep ? 'parte do total do mês' : p.ext && p.usdLiq > 0 ? fQ.format(p.qtdBase) + ' × ' + fMo(moC(p.conta))(p.usdLiq / p.qtdBase) + ' líq.' : fQ.format(p.qtdBase) + ' × ' + R(p.valorUnit)}</span></li>`).join('')}</ul></details></section>` : ''}`;
  contaAnim(tela.querySelector('.total'));
  tela.querySelectorAll('li[data-mv]').forEach(li => li.addEventListener('click', () => abrirEdicao('lancamentos', movs[+li.dataset.mv])));
  tela.querySelectorAll('li[data-pv]').forEach(li => li.addEventListener('click', () => abrirEdicao('proventos', lPv[+li.dataset.pv])));
  if (it.outro) { const ms = cxMovs(it.outro.conta, it.outro.cxTs || 0); tela.querySelectorAll('li[data-cx]').forEach(li => li.addEventListener('click', () => { const m = ms[+li.dataset.cx]; abrirEdicao(m.em, m.o); })); }
  tela.querySelector('li[data-doc]')?.addEventListener('click', e => abrirDoc(e.currentTarget.dataset.doc, it.id));
  const gc = tela.querySelector('#cCot .fig'); if (gc) { const ext = it.cat === 'exterior', mx = ext && qmo(it.id), hoje = ext ? precoBRL(it.id) / fxDe(mx) : precoBRL(it.id);
    cotHist().then(H => { if (!gc.isConnected) return; const S = serieCot(H, it.id, ext, hoje); if (!S) { gc.closest('section').remove(); tela.querySelector('#m52a')?.remove(); tela.querySelector('#m52b')?.remove(); return; }
      const corte = n => { const d = new Date(HOJE + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
      const des = () => { const k = perCot; if (k === 'Dia') { cotGraf(gc, [], mx, false, true); intraDia().then(I => { if (!gc.isConnected || perCot !== 'Dia') return; const o = I?.[ext ? 'ext' : 'b3'], a = o?.p?.[it.id], pts = []; if (a) { o.h.forEach((h, i) => { if (a[i] > 0) pts.push({ d: o.dia, t: h, v: a[i] }); });
          // primeiro ponto: fechamento do pregão anterior, para a variação do dia bater com a da cotação
          const ant = S.dia.filter(p => p.d < o.dia).pop(); if (ant && pts.length) pts.unshift({ d: ant.d, t: 'ant.', ant: true, v: ant.v }); } cotGraf(gc, pts, mx, false, true); }); }
        else if (k === '5A') cotGraf(gc, S.mes, mx, true); else cotGraf(gc, S.dia.filter(p => p.d >= corte(k === '1M' ? 31 : 365)), mx, false); };
      tela.querySelectorAll('#perC button').forEach(b => b.addEventListener('click', () => { perCot = b.dataset.k; tela.querySelectorAll('#perC button').forEach(x => x.classList.toggle('on', x === b)); des(); })); des();
      const a52 = S.dia.filter(p => p.d >= corte(365)).map(p => p.v), f = v => (ext ? fMo(mx)(v) : R(v)); if (a52.length > 20) { const a = tela.querySelector('#m52a'), b = tela.querySelector('#m52b'); if (a) a.innerHTML = `Mínima 52 semanas<b class="num">${f(Math.min(...a52))}</b>`; if (b) b.innerHTML = `Máxima 52 semanas<b class="num">${f(Math.max(...a52))}</b>`; } }); }
  requestAnimationFrame(() => tela.querySelectorAll('.trilho i').forEach(i => (i.style.width = i.dataset.w + '%')));
  tela.querySelector('#volta').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = 'carteira'));
  tela.querySelector('#edita')?.addEventListener('click', () => editar(it));
  const gp = tela.querySelector('#cPos .fig'); if (gp) { const sp = seriePos([it.id]), o = sp.por.get(it.id) || [], pr = it.qtd ? it.valor / it.qtd : 0, un = it.cat === 'fii' ? 'Cotas' : 'Quantidade';
    const sd = sp.meses.map((m, j) => ({ mes: m, rot: m.slice(0, 4), q: o[j], valor: o[j] * pr }));
    if (sd.length > 2 && pr > 0) linha(gp, sd, (d, a) => [[mBR(d.mes), R(d.valor)], [un, fQ.format(d.q)], ['No mês', a && d.q !== a.q ? (d.q > a.q ? '+' : '−') + fQ.format(Math.abs(d.q - a.q)) : '—']]); else gp.closest('section').remove(); }
};

let periodoRenda = 24, visP = 'media';
// FIIs: esperado por mês = último rendimento por cota × cotas de hoje (estimativa)
const fiisEsperados = () => carteira().itens.filter(i => i.cat === 'fiis' && i.qtd > 0).map(i => { const evs = (D.mercado?.agenda || []).filter(e => e.t === i.id && e.tipo === 'RENDIMENTO' && e.valor > 0).sort((a, b) => (a.com < b.com ? 1 : -1)); const f = D.mercado?.fiis?.[i.id]; const u = evs[0] ? evs[0].valor : f?.dy > 0 ? (f.dy * precoBRL(i.id)) / 12 : 0; return { t: i.id, q: i.qtd, u, v: u * i.qtd, ref: evs[0] ? 'data-com ' + dBR(evs[0].com).slice(0, 5) : 'pela média de 12 meses' }; }).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
const cardEsperados = esp => esp.length ? `<section class="card"><details class="rec"><summary><h2>Previsão dos FIIs <span>por mês</span> <b class="num">${R(esp.reduce((t, x) => t + x.v, 0))}</b></h2></summary><div class="colh"><span>Último rendimento × cotas</span><span>Estimativa</span></div><ul class="lista">${esp.map(x => `<li data-id="${esc(x.t)}"><span class="n">🏢 ${esc(x.t)}</span><span class="v num">${R(x.v)}</span><span class="d">${fQ.format(x.q)} cotas × ${R(x.u)}</span><span class="p mut">${x.ref}</span></li>`).join('')}</ul></details></section>` : '';
// provento do exterior: em dólar, com o real estimado entre parênteses
const vProv = (p, u = p.usdLiq, v = p.liquido) => (p.ext && u > 0 ? `${fMo(p.conta ? moC(p.conta) : 'USD')(u)} <small class="mut" style="font-weight:500">(${fBRL.format(v)})</small>` : R(v));
let catProv = 'tudo', recMes = true, recAno = false;
let modoPA = '12', buscaPA = ''; // Proventos > Por ativo: '12', 'acum' ou o ano ('2026'); busca por código ou nome
document.addEventListener('toggle', e => { if (e.target.id === 'dMes') recMes = e.target.open; else if (e.target.id === 'dAno') recAno = e.target.open; }, true);
// FIIs fundo a fundo: o total do mês (planilha) é mantido e repartido pelo rendimento por cota de cada fundo × cotas na data-com
const FII_SPL = { BCFF11: ['2023-12-01', 8], XPSF11: ['2022-05-15', 10], GGRC11: ['2024-03-15', 10] }; // desdobramentos que as quantidades importadas já trazem embutidos
let FIIW = null, FIIREP = [];
const provDe = t => [...D.proventos, ...FIIREP, ...EXTREP].filter(p => p.ticker === t);
// exterior: o total mensal em dólar que veio da planilha é repartido entre os ativos pelo dividendo por ação de cada um (exthist.json, 30% retido)
let EXTW = null, EXTREP = [];
async function pesosEXT() {
  if (EXTW) return EXTW;
  const r = await fetch('exthist.json'); if (!r.ok) throw 0; const H = (await r.json()).ativos || {};
  const W = new Map(), cache = new Map(), pos = d => { if (!cache.has(d)) cache.set(d, new Map(posicoes(d).map(p => [p.conta + '|' + p.ticker, p]))); return cache.get(d); };
  const ext = Object.keys(D.ativos).filter(t => D.ativos[t].classe === 'exterior'), q = (t, d) => pos(d).get(CUSD + '|' + t)?.qtd || 0;
  for (const t of ext) for (const [com, pag, v] of H[t] || []) { const n = q(t, com); if (!(n > 0 && v > 0)) continue; const mes = (pag || com).slice(0, 7); if (!W.has(mes)) W.set(mes, new Map()); const m = W.get(mes); m.set(t, (m.get(t) || 0) + n * v * 0.7); }
  EXTREP = []; W.est = new Set();
  for (const rm of D.rendaMensal) { if (!(rm.usaUSD > 0) || rm.mes > MES_ATUAL) continue;
    const w = new Map(W.get(rm.mes) || []); let tw = [...w.values()].reduce((a, x) => a + x, 0);
    // ativo em carteira que a fonte ainda não cobre nesse mês: fica com a sobra do total (estimado)
    const sem = ext.filter(t => (!H[t]?.length || H[t][0][0].slice(0, 7) >= rm.mes) && !w.has(t) && q(t, rm.mes + '-01') > 0), sobra = rm.usaUSD - tw;
    if (sem.length && sobra > 0.005) { const tq = sem.reduce((a, t) => a + q(t, rm.mes + '-01'), 0); for (const t of sem) { w.set(t, sobra * q(t, rm.mes + '-01') / tq); W.est.add(rm.mes + '|' + t); } tw += sobra; }
    if (!(tw >= rm.usaUSD * 0.5)) continue; W.set(rm.mes, w);
    for (const [t, x] of w) EXTREP.push({ ticker: t, conta: CUSD, dataPgto: rm.mes + '-01', mes: rm.mes, liquido: rm.usaBRL * x / tw, usdLiq: rm.usaUSD * x / tw, ext: true, tipo: 'dividendo', rep: true, est: W.est.has(rm.mes + '|' + t) }); }
  W.rep = new Set(EXTREP.map(p => p.mes));
  return (EXTW = W);
}
async function pesosFII() {
  if (FIIW) return FIIW;
  const r = await fetch('fiihist.json'); if (!r.ok) throw 0; const H = (await r.json()).fiis || {};
  const W = new Map(), cache = new Map(), pos = d => { if (!cache.has(d)) cache.set(d, new Map(posicoes(d).map(p => [p.conta + '|' + p.ticker, p]))); return cache.get(d); };
  const evs = t => { const o = []; let ant = ''; for (let [com, pag, v, tp] of H[t] || []) { if (tp === 'A' || !(v > 0)) continue; const ch = com + '|' + v; if (ch === ant) continue; ant = ch; if (FII_SPL[t] && com < FII_SPL[t][0]) v /= FII_SPL[t][1]; o.push([com, (pag || com).slice(0, 7), v]); } return o; };
  const soma = (k, t, x) => { if (!W.has(k)) W.set(k, new Map()); const m = W.get(k); m.set(t, (m.get(t) || 0) + x); };
  for (const t in D.ativos) { if (D.ativos[t].classe !== 'fii') continue; for (const [com, mes, v] of evs(t)) for (const c of Object.keys(CONTAS)) { const q = pos(com).get(c + '|' + t)?.qtd || 0; if (q > 0) soma(mes + '|' + c, t, q * v); } }
  // sobra persistente (meses seguidos em que o total digitado supera a reconstrução): procura o fundo, fora da base, cujo rendimento por cota a reproduz
  const res = new Map(), porC = new Map();
  for (const f of D.rendimentosFII) { if (f.auto || !f.valor) continue; const w = W.get(f.mes + '|' + f.conta), d = f.valor - (w ? [...w.values()].reduce((a, x) => a + x, 0) : 0); const o = res.get(f.mes) || { s: 0, d: 0 }; o.s += f.valor; o.d += d; res.set(f.mes, o); porC.set(f.mes + '|' + f.conta, d); }
  W.ok = new Set([...res].filter(([, o]) => o.d <= o.s * 0.15).map(([m]) => m)); // meses em que a fonte cobre o total digitado
  const meses = [...res.keys()].sort(); let run = [], melhor = [];
  for (const m of meses) { const o = res.get(m); if (o.d > 25 && o.d > o.s * 0.01 && (!run.length || addMes(run[run.length - 1], 1) === m)) run.push(m); else { if (run.length > melhor.length) melhor = run; run = o.d > 25 && o.d > o.s * 0.01 ? [m] : []; } }
  if (run.length > melhor.length) melhor = run;
  if (melhor.length >= 6) { const y = melhor.map(m => res.get(m).d), yy = y.reduce((a, x) => a + x * x, 0); let top = null;
    for (const t in H) { if (D.ativos[t]) continue; const pm = {}; for (const [, mes, v] of evs(t)) pm[mes] = (pm[mes] || 0) + v; const x = melhor.map(m => pm[m] || 0), xx = x.reduce((a, v) => a + v * v, 0); if (!xx) continue; const q = x.reduce((a, v, i) => a + v * y[i], 0) / xx, e = y.reduce((a, v, i) => a + (v - q * x[i]) ** 2, 0) / yy; if (q >= 1 && (!top || e < top.e)) top = { t, q, e, x }; }
    if (top && top.e < 0.1) { const cs = Object.keys(CONTAS), sc = c => melhor.reduce((a, m) => a + (porC.get(m + '|' + c) || 0), 0), c = cs.sort((a, b) => sc(b) - sc(a))[0]; melhor.forEach((m, i) => { if (top.x[i] > 0 && W.has(m + '|' + c)) soma(m + '|' + c, top.t + ' (estimado)', top.q * top.x[i]); }); } }
  FIIREP = [];
  for (const f of D.rendimentosFII) { if (f.auto || !f.valor || f.mes > MES_ATUAL) continue; const w = W.get(f.mes + '|' + f.conta), tw = w ? [...w.values()].reduce((a, x) => a + x, 0) : 0; if (!w || !W.ok.has(f.mes) || tw < f.valor * 0.5) continue;
    for (const [t, x] of w) if (D.ativos[t]) FIIREP.push({ ticker: t, conta: f.conta, dataPgto: f.mes + '-01', mes: f.mes, liquido: f.valor * x / tw, tipo: 'rendimento', rep: true }); }
  return (FIIW = W);
}
async function detProvHTML(pref) { return (await detProvDados(pref)).html; }
async function detProvDados(pref) {
  let W = null; try { W = await pesosFII(); } catch (_) {}
  try { await pesosEXT(); } catch (_) {}
  const TP = { dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento' }, g = new Map();
  const porAno = pref.length < 7, add = (nome, emoji, dt, v, fut, usd, mo = 'USD') => { const k = nome + '|' + (porAno ? '' : dt) + '|' + (fut ? 1 : 0), o = g.get(k) || { nome, emoji, dt, v: 0, usd: 0, n: 0, fut: !!fut, mo }; o.v += v; o.n++; if (usd) o.usd += usd; g.set(k, o); };
  const quer = c => catProv === 'tudo' || catProv === c;
  for (const p of D.proventos) { if (!filtro(p.conta) || !p.dataPgto || !p.dataPgto.startsWith(pref)) continue; const fii = D.ativos[p.ticker]?.classe === 'fii'; if (!quer(p.ext ? 'exterior' : fii ? 'fiis' : 'acoes')) continue; const fut = p.dataPgto > HOJE;
    add(p.ticker, p.ext ? '🌎' : fii ? '🏢' : '📈', (p.dtRol ? 'sem data' : dBR(p.dataPgto).slice(0, 5) + (p.dtEst ? ' est.' : '')), p.liquido, fut, p.ext ? p.usdLiq : 0, moC(p.conta)); }
  let rep = false, repX = false;
  if (quer('fiis')) { const porF = new Map();
    for (const f of D.rendimentosFII) { if (!(filtro(f.conta) && f.mes.startsWith(pref) && f.mes <= MES_ATUAL && f.valor)) continue;
      const w = W?.get(f.mes + '|' + f.conta), tw = w ? [...w.values()].reduce((t, x) => t + x, 0) : 0;
      if (!w || !W.ok.has(f.mes) || tw < f.valor * 0.5) { // mês em curso: o total digitado é previsão; mostra fundo a fundo o que já foi anunciado (pago ou a receber) e deixa o resto como previsto
        if (f.mes === MES_ATUAL) { let s = 0; const fv = fiiVal(f); const ja = new Set(); for (const e of D.mercado?.agenda || []) { if (D.ativos[e.t]?.classe !== 'fii' || !e.pag?.startsWith(f.mes) || !(e.valor > 0) || !e.com) continue; const q = posicoes(e.com).find(p => p.ticker === e.t && p.conta === f.conta)?.qtd || 0; if (q > 0) { add(e.t, '🏢', dBR(e.pag).slice(0, 5), q * e.valor, e.pag > HOJE); s += q * e.valor; ja.add(e.t); } }
          // fundos que ainda não anunciaram: a sobra do total previsto é repartida pelo último rendimento de cada um × cotas (estimativa)
          if (fv - s > 1) { const ps = posicoes(HOJE).filter(p => p.conta === f.conta && p.qtd > 0 && D.ativos[p.ticker]?.classe === 'fii' && !ja.has(p.ticker)).map(p => { const ev = (D.mercado?.agenda || []).filter(e => e.t === p.ticker && e.tipo === 'RENDIMENTO' && e.valor > 0).sort((a, b) => (a.com < b.com ? 1 : -1))[0], m = D.mercado?.fiis?.[p.ticker]; return [p.ticker, p.qtd * (ev ? ev.valor : m?.dy > 0 ? m.dy * precoBRL(p.ticker) / 12 : 0)]; }).filter(x => x[1] > 0), tp = ps.reduce((t, x) => t + x[1], 0);
            if (tp > 0) for (const [t, w] of ps) add(t, '🏢', 'estimado', (fv - s) * w / tp, true); else add('Outros FIIs', '🏢', 'previsto', fv - s, true); } continue; }
        add('FIIs, total', '🏢', mBR(f.mes), f.valor); continue; }
      rep = true; for (const [t, x] of w) { const k = t + '|' + f.conta; porF.set(k, (porF.get(k) || 0) + f.valor * x / tw); } }
    for (const [k, v] of porF) add(k.split('|')[0], '🏢', porAno ? '' : mBR(pref), v); }
  if (quer('fiis') && MES_ATUAL.startsWith(pref)) for (const x of fiiEstMes()) if (filtro(x.conta)) add(x.t, '🏢', 'estimado', x.v, true);
  if (quer('exterior') && filtro(CUSD)) for (const r of D.rendaMensal) if (r.usaBRL && r.mes.startsWith(pref) && r.mes <= MES_ATUAL) { if (EXTW?.rep.has(r.mes)) { repX = true; for (const p of EXTREP) if (p.mes === r.mes) add(p.ticker, '🌎', mBR(p.mes), p.liquido, false, p.usdLiq); } else add('Exterior, total', '🌎', mBR(r.mes), r.usaBRL, false, r.usaUSD); }
  const L = [...g.values()], rec = L.filter(o => !o.fut).sort((a, b) => b.v - a.v), pen = L.filter(o => o.fut).sort((a, b) => (a.dt < b.dt ? -1 : a.dt > b.dt ? 1 : b.v - a.v)), som = l => l.reduce((t, o) => t + o.v, 0);
  const col = (tit, l) => `<div class="colp"><div class="cab"><small>${tit}</small><b class="num">${fBRL.format(som(l))}</b></div>${l.length ? `<ul>${l.map(o => `<li><span class="n">${esc(o.nome)}</span><span class="v num">${N(o.v)}</span><span class="d num">${[porAno ? '' : esc(o.dt), o.usd > 0 ? fMo(o.mo)(o.usd) : ''].filter(Boolean).join(' · ')}</span></li>`).join('')}</ul>` : '<p class="vazio">—</p>'}</div>`;
  return { L, rec: som(rec), pen: som(pen), html: L.length ? `<div class="duasp${pen.length ? '' : ' uma'}">${col('Recebido', rec)}${pen.length ? col('A receber', pen) : ''}</div>` : '<p class="vazio">Nenhum provento neste período.</p>' };
}
async function abrirDetProv(pref, rotulo) {
  dlg.innerHTML = `<div class="form"><h3>Proventos de ${esc(rotulo)}</h3>
    ${await detProvHTML(pref)}
    <div class="acoes" style="grid-template-columns:1fr"><button type="button" class="no" id="cx">Fechar</button></div></div>`;
  dlg.querySelector('#cx').onclick = fechar; dlg.showModal(); dlg.scrollTop = 0; dlg.querySelectorAll('*').forEach(x => { if (x.scrollTop) x.scrollTop = 0; });
}
V.proventos = () => {
  const KP = { acoes: 'acoes', fiis: 'fiis', exterior: 'eua', rf: 'rf' }, kp = KP[catProv], CLP = { acoes: 'acao', fiis: 'fii' }[catProv];
  const daCat = t => catProv === 'tudo' || (D.ativos[t]?.classe === 'exterior' ? catProv === 'exterior' : CLP ? (D.ativos[t]?.classe === 'fii' ? 'fii' : 'acao') === CLP : false);
  let r = rendaMensal(); const ult = addMes(MES_ATUAL, -1);
  if (kp) { r = r.map(x => ({ mes: x.mes, acoes: 0, fiis: 0, eua: 0, rf: 0, receber: 0, rA: 0, rF: 0, rE: 0, [kp]: x[kp], total: x[kp], ...(kp === 'acoes' ? { rA: x.rA } : kp === 'fiis' ? { rF: x.rF } : kp === 'eua' ? { rE: x.rE } : {}) })); const i0 = r.findIndex(x => x.total > 0); r = i0 < 0 ? [] : r.slice(i0); }
  // FIIs: esperado por mês = último rendimento por cota × cotas de hoje (estimativa)
  const esp = catProv === 'tudo' || catProv === 'fiis' ? fiisEsperados() : [];
  const espTot = esp.reduce((t, x) => t + x.v, 0);
  const ano = MES_ATUAL.slice(0, 4);
  const noAno = r.filter(x => x.mes.startsWith(ano)).reduce((s, x) => s + x.total, 0);
  const anoAnt = r.filter(x => x.mes.startsWith(String(+ano - 1)) && x.mes.slice(5) <= MES_ATUAL.slice(5)).reduce((s, x) => s + x.total, 0);
  const receber = D.proventos.filter(p => filtro(p.conta) && p.dataPgto > HOJE && daCat(p.ticker)).sort((a, b) => (a.dataPgto < b.dataPgto ? -1 : 1));
  if (periodoRenda < 0) periodoRenda = 24; const porAno = visP === 'ano', media = visP === 'media'; const ini = periodoRenda > 0 ? addMes(MES_ATUAL, -periodoRenda + 1) : '0';
  const longo = periodoRenda === 0 || periodoRenda > 24;
  const podeU = estr(conta) || (catProv === 'exterior' && !!CUSD), moV = estr(conta) ? moC(conta) : 'USD', U = podeU && emUSD, wr = f => (U ? comUSD(f, moV) : f);
  const h12 = serieMedia12(r, ult);
  const u12 = h12[h12.length - 1];
  const serie = r.filter(x => x.mes >= ini && x.mes <= MES_ATUAL).map(x => (x.mes === MES_ATUAL && (x.rA || x.rF || x.rE) ? { ...x, acoes: x.acoes + x.rA, fiis: x.fiis + x.rF, eua: x.eua + x.rE, total: x.total + x.rA + x.rF + x.rE, prev: x.rA + x.rF + x.rE, receber: 0 } : x)).map(x => ({ ...x, rot: longo ? (x.mes.endsWith('-01') ? x.mes.slice(0, 4) : '') : mBR(x.mes).slice(0, 3), forca: longo }));
  // ranking por ativo (12m)
  const rk = new Map(); const lim = addMes(MES_ATUAL, -12) + '-31';
  for (const p of [...D.proventos, ...FIIREP, ...EXTREP]) if (filtro(p.conta) && p.dataPgto > lim && p.dataPgto <= HOJE && daCat(p.ticker)) rk.set(p.ticker, (rk.get(p.ticker) || 0) + p.liquido);
  const rank = [...rk.entries()].sort((a, b) => b[1] - a[1]), rkT = rank.reduce((t, x) => t + x[1], 0) || 1;
  const rkA = new Map(), limA = addMes(MES_ATUAL, -24) + '-31'; for (const p of [...D.proventos, ...FIIREP, ...EXTREP]) if (filtro(p.conta) && p.dataPgto > limA && p.dataPgto <= lim && daCat(p.ticker)) rkA.set(p.ticker, (rkA.get(p.ticker) || 0) + p.liquido);
  const posV = new Map(carteira().itens.filter(i => i.qtd > 0).map(i => [i.id, i.valor]));
  const hjP = (() => { const fut = provFuturos().filter(p => daCat(p.ticker)), pg = fut.filter(p => p.dataPgto === HOJE), px = fut.find(p => p.dataPgto > HOJE), alvo = pg.length ? pg : px ? fut.filter(p => p.dataPgto === px.dataPgto) : []; if (!alvo.length) return null;
    const jun = new Map(); for (const p of fut) { const k = p.dataPgto + '|' + p.ticker, o = jun.get(k) || { t: p.ticker, d: p.dataPgto, v: 0, u: 0, ext: p.ext, conta: p.conta, est: p.dtEst || p.dtRol }; o.v += p.liquido; o.u += p.usdLiq || 0; jun.set(k, o); }
    return { tot: fut.reduce((t, p) => t + p.liquido, 0), hoje: !!pg.length, d: alvo[0].dataPgto, v: alvo.reduce((t, p) => t + p.liquido, 0), t: alvo[0].ticker, nt: new Set(alvo.map(p => p.ticker)).size, est: alvo.every(p => p.dtEst || p.dtRol), lista: [...jun.values()].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : b.v - a.v)) }; })();
  const anual = new Map(); for (const x of r) { if (x.mes > MES_ATUAL) continue; const a = x.mes.slice(0, 4); anual.set(a, (anual.get(a) || 0) + x.total); }
  tela.innerHTML = `
  <div class="abas" id="catP" style="margin-bottom:12px">${[['tudo', 'Tudo'], ['acoes', 'Ações'], ['fiis', 'FIIs'], ['exterior', 'Exterior']].map(([k, n]) => `<button data-k="${k}" class="${k === catProv ? 'on' : ''}">${n}</button>`).join('')}</div>
  <div class="duo">
    ${hjP ? `<div class="destaque" id="pHj" data-ex="phj" role="button" aria-expanded="false"><div class="rot">💰 ${hjP.hoje ? 'Hoje' : 'Próximo'} <i>▾</i></div><div class="v num">${RG(hjP.v)}</div><div class="s num mut">${hjP.hoje ? '' : dBR(hjP.d).slice(0, 5) + (hjP.est ? ' est. · ' : ' · ')}${hjP.nt === 1 ? esc(hjP.t) : hjP.nt + ' ativos'}</div></div>` : `<div class="destaque"><div class="rot">💰 Próximo</div><div class="v num">—</div><div class="s mut">nada anunciado</div></div>`}
    <div class="destaque" id="pMes" data-ex="pmes" role="button" aria-expanded="false"><div class="rot">Em ${mBR(MES_ATUAL)} <i>▾</i></div><div class="v num" id="pMesV">—</div><div class="s num mut" id="pMesS"></div></div>
  </div>
    ${hjP ? `<div class="dobraEvo dobraP" id="pHjPx"><div><section class="card" style="margin:0"><div class="colh"><span>A receber</span><span class="num">${R(hjP.tot)}</span></div><ul class="lista comp">${hjP.lista.map(o => `<li data-id="${esc(o.t)}"><span class="n">${D.ativos[o.t]?.classe === 'fii' ? '🏢' : D.ativos[o.t]?.classe === 'exterior' ? '🌎' : '📈'} ${esc(o.t)}</span><span class="v num">${vProv({ ext: o.ext }, o.u, o.v)} <small class="mut">${o.d === HOJE ? 'hoje' : dBR(o.d).slice(0, 5) + (o.est ? ' est.' : '')}</small></span></li>`).join('')}</ul></section></div></div>` : ''}
    <div class="dobraEvo dobraP" id="pMesPx"><div><section class="card" style="margin:0"><div id="pMesIn"></div></section></div></div>
  <div class="colunas"><div>
  <section class="card"><h2>Proventos${btUSD(podeU, moV)}</h2>
    <div class="abas" id="visP">${[['media', 'Média 12 m'], ['mes', 'Mês a mês'], ['ano', 'Por ano']].map(([k, n]) => `<button data-k="${k}" class="${k === visP ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${visP === 'mes' ? `<div class="abas" id="per">${[12, 24, 60, 0].map(n => `<button data-n="${n}" class="${n === periodoRenda ? 'on' : ''}">${n === 0 ? 'Tudo' : n === 60 ? '5 anos' : n + ' meses'}</button>`).join('')}</div>` : ''}
    <div class="fig" id="gR"></div>${kp || media ? '' : `<div class="leg"><span><i style="background:${COR_RENDA.acoes}"></i>Ações</span><span><i style="background:${COR_RENDA.fiis}"></i>FIIs</span><span><i style="background:${COR_RENDA.eua}"></i>Exterior</span>${porAno ? `<span><i style="background:${COR_RENDA.receber}"></i>A receber</span>` : ''}</div>`}<div class="bensAc" id="pAc">${media ? '' : '<button class="mini" id="btDet" type="button">🔍 Discriminar</button>'}<button class="mini" id="pMed" type="button" aria-expanded="false">📋 Histórico <i>▾</i></button></div>
    <div class="dobraEvo" id="pHistPx"><div><div style="padding-top:10px"><div class="colh"><span>Ano · média por mês</span><span>Recebido</span></div><div class="anos">${(() => { const ys = new Map(); for (const x of r) { if (x.mes > MES_ATUAL || !(x.total > 0)) continue; const a = x.mes.slice(0, 4); if (!ys.has(a)) ys.set(a, []); ys.get(a).push(x); }
      return [...ys].reverse().map(([a, ms]) => { const t = ms.reduce((q, x) => q + x.total, 0), nm = a === ano ? +MES_ATUAL.slice(5) : 12 - (+ms[0].mes.slice(5) - 1) * (a === [...ys.keys()][0] ? 1 : 0);
        return `<details${a === ano ? ' open' : ''}><summary><span class="n">${a}</span><span class="v num"${a === ano ? ' id="pHAnoV"' : ''}>${R(t)}</span><span class="d num"${a === ano ? ` id="pHAnoM" data-nm="${nm}"` : ''}>média ${R(t / Math.max(1, nm))}</span><span class="p"></span></summary><ul class="lista">${ms.slice().reverse().map(x => `<li class="fixo" data-mes="${x.mes}" role="button"><span class="n">${mBR(x.mes)}${x.mes === MES_ATUAL ? ' <small class="mut">até hoje</small>' : ''}</span><span class="v num"><span${x.mes === MES_ATUAL ? ' id="pHMesV"' : ''}>${N(x.total)}</span> <i class="mut">›</i></span></li>`).join('')}</ul></details>`; }).join(''); })()}</div></div></div>
  </section>
  </div><div>
  ${cardEsperados(esp)}
  ${cardPA(rank, rkT, rkA, posV, [...new Set([...[...anual].filter(([, v]) => v > 0).map(([a]) => a), ano])].sort().reverse())}
  </div></div>`;
  let selP = null; const btDet = tela.querySelector('#btDet'); const cap = f => (d, a) => { selP = d; if (btDet) btDet.textContent = '🔍 Discriminar · ' + (porAno ? d.rot : mBR(d.mes)); return f(d, a); };
  { const cM = tela.querySelector('#pMes'), px = tela.querySelector('#pMesPx'); detProvDados(MES_ATUAL).then(d => { if (!cM.isConnected) return; cM.querySelector('#pMesV').innerHTML = RG(d.rec + d.pen); cM.querySelector('#pMesS').textContent = d.pen > 0.5 ? (d.pen >= 1000 ? 'R$ ' + curto(d.pen) : 'R$ ' + Math.round(d.pen).toLocaleString('pt-BR')) + ' a receber' : 'recebidos';
       tela.querySelector('#pMesIn').innerHTML = d.html;
      // mês em curso: o total de FIIs digitado é previsão; aqui vale só o que já foi recebido
      const cur = r.find(x => x.mes === MES_ATUAL)?.total || 0, na = noAno - cur + d.rec, q = (id, f) => { const el = tela.querySelector(id); if (el) f(el); };
      q('#pHMesV', el => (el.textContent = N(d.rec))); q('#pHAnoV', el => (el.textContent = R(na))); q('#pHAnoM', el => (el.textContent = 'média ' + R(na / Math.max(1, +el.dataset.nm)))); q('#pAnoV', el => (el.textContent = R(na))); q('#pAnoS', el => { if (anoAnt) { el.textContent = Ps(na / anoAnt - 1) + ' vs ' + (+ano - 1); el.className = 'num ' + sinal(na - anoAnt); } }); });
    cM.addEventListener('click', () => { const ab = !px.classList.contains('aberta'); px.classList.toggle('aberta', ab); cM.setAttribute('aria-expanded', ab); });
    const cH = tela.querySelector('#pMed'), ph = tela.querySelector('#pHistPx'); cH.addEventListener('click', () => { const ab = !ph.classList.contains('aberta'); ph.classList.toggle('aberta', ab); cH.setAttribute('aria-expanded', ab); });
    const cJ = tela.querySelector('#pHj'), pj = tela.querySelector('#pHjPx'); cJ?.addEventListener('click', () => { const ab = !pj.classList.contains('aberta'); pj.classList.toggle('aberta', ab); cJ.setAttribute('aria-expanded', ab); }); pj?.querySelectorAll('li[data-id]').forEach(li => li.addEventListener('click', () => (location.hash = 'ativo-' + li.dataset.id)));
    ph.querySelectorAll('li[data-mes]').forEach(li => li.addEventListener('click', () => abrirDetProv(li.dataset.mes, mBR(li.dataset.mes)))); }
  btDet?.addEventListener('click', () => selP && abrirDetProv(porAno ? selP.rot : selP.mes, porAno ? selP.rot : mBR(selP.mes)));
  if (media) barras(tela.querySelector('#gR'), (U ? serieMedia12(cvUSD(r, moV), ult) : h12).map(x => ({ ...x, rot: x.mes.endsWith('-01') ? x.rot : '', forca: true })), ['valor'], wr(resMedia));
  else if (porAno) { const m = new Map(); const anoH = MES_ATUAL.slice(0, 4); for (const x of (U ? cvUSD(r, moV) : r).filter(x => x.mes <= anoH + '-12')) { const a = x.mes.slice(0, 4), o = m.get(a) || { mes: a + '-12', rot: a, forca: true, acoes: 0, fiis: 0, eua: 0, rf: 0, total: 0, receber: 0, n: 0 }; o.receber += x.receber || 0; if (x.mes > MES_ATUAL) { m.set(a, o); continue; } o.acoes += x.acoes; o.fiis += x.fiis; o.eua += x.eua; o.rf += x.rf || 0; o.total += x.total; o.n = a === MES_ATUAL.slice(0, 4) ? +MES_ATUAL.slice(5) : 12; m.set(a, o); }
    barras(tela.querySelector('#gR'), [...m.values()].sort((x, y) => (x.rot < y.rot ? -1 : 1)), kp ? [kp] : ['acoes', 'fiis', 'eua', 'rf', 'receber'], wr(cap((d, a) => [[d.rot, R(d.total)], ['Por mês', N(d.total / d.n)], d.receber > 0 ? ['A receber no ano', N(d.receber)] : d.n < 12 ? ['Ano em curso', d.n + ' meses'] : ['Sobre ' + (a ? a.rot : '—'), a && a.total > 0 ? `<span class="${sinal(d.total - a.total)}">${Ps(d.total / a.total - 1)}</span>` : '—']]))); }
  else barras(tela.querySelector('#gR'), U ? cvUSD(serie, moV) : serie, kp ? [kp] : ['acoes', 'fiis', 'eua', 'rf'], wr(cap(kp ? d => [[mBR(d.mes), R(d.total)]] : resRenda)));
  tela.querySelectorAll('#catP button').forEach(b => b.addEventListener('click', () => { catProv = b.dataset.k; V.proventos(); }));
  tela.querySelectorAll('#per button').forEach(b => b.addEventListener('click', () => { periodoRenda = +b.dataset.n; const y = scrollY; V.proventos(); scrollTo(0, y); }));
  tela.querySelectorAll('#visP button').forEach(b => b.addEventListener('click', () => { visP = b.dataset.k; const y = scrollY; V.proventos(); scrollTo(0, y); }));
  tela.querySelectorAll('li[data-id]').forEach(li => li.addEventListener('click', () => { if (li.dataset.id !== 'arec') location.hash = 'ativo-' + li.dataset.id; }));
  ligaPA(posV);
};
// Proventos > Por ativo: 12 meses (com comparação e rendimento sobre a posição de hoje), um ano escolhido ou o acumulado desde o início; os anos e o acumulado usam o mesmo cálculo do detalhe do período (Discriminar), por isso a soma bate com o gráfico
const semAc = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const emoPA = t => (D.ativos[t]?.classe === 'fii' ? '🏢' : D.ativos[t]?.classe === 'exterior' ? '🌎' : '📈');
const liPA = (t, nome, emoji, v, d, p) => `<li${D.ativos[t] ? ` data-id="${esc(t)}"` : ' class="fixo"'} data-q="${esc(semAc((nome + ' ' + (D.ativos[t] ? nomeAtivo(t) || '' : '')).toUpperCase()))}"><span class="n">${emoji} ${esc(nome)}</span><span class="v num">${R(v)}</span><span class="d num">${d}</span><span class="p num mut">${p}</span></li>`;
function cardPA(rank, rkT, rkA, posV, anos) {
  if (modoPA !== '12' && modoPA !== 'acum' && !anos.includes(modoPA)) modoPA = anos[0] || '12';
  if (!rank.length && !anos.length) return '';
  const fe = recC.has('pAt'), ano = /^\d{4}$/.test(modoPA);
  const lista = modoPA === '12' ? (rank.length ? rank.map(([t, v]) => { const vp = posV.get(t), a0 = rkA.get(t) || 0; return liPA(t, t, emoPA(t), v, `${P(v / rkT)}${a0 > 0 ? ` · <span class="${sinal(v - a0)}">${Ps(v / a0 - 1)}</span> em 1 ano` : ''}`, vp ? P(v / vp) + ' a.a.' : 'vendido'); }).join('') : '<li class="fixo"><span class="d">Nenhum provento nos últimos 12 meses.</span></li>') : '<li class="fixo"><span class="d">Calculando…</span></li>';
  return `<section class="card${fe ? ' fechado' : ''}" id="pAt"><h2 class="rc" data-rc="pAt" role="button" aria-expanded="${!fe}">Por ativo<i class="seta">▾</i></h2><div class="dobraEvo${fe ? '' : ' aberta'}"><div>
    <div class="abas" id="paM">${[['12', '12 meses'], ['ano', 'Por ano'], ['acum', 'Acumulado']].map(([k, n]) => `<button data-k="${k}" class="${(k === 'ano' ? ano : k === modoPA) ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${ano ? `<div class="abas grade4" id="paA" style="grid-template-columns:repeat(${Math.ceil(anos.length / Math.ceil(anos.length / 5))},minmax(0,1fr))">${anos.map(a => `<button data-k="${a}" class="${a === modoPA ? 'on' : ''}">${a}</button>`).join('')}</div>` : ''}
    <input class="buscaPA" id="paQ" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="characters" placeholder="🔍 Buscar ativo" value="${esc(buscaPA)}">
    <div class="colh"><span>Ativo · %${ano ? ' · vs ' + (+modoPA - 1) + (modoPA === MES_ATUAL.slice(0, 4) && MES_ATUAL.slice(5) !== '12' ? ' até ' + mBR(MES_ATUAL).slice(0, 3) : '') : ' do total'}</span><span>${modoPA === '12' ? 'Recebido · rende hoje' : `Recebido <span class="num" id="paT"></span>`}</span></div>
    <ul class="lista" id="paL">${lista}</ul></div></div></section>`;
}
function ligaPA(posV) {
  const sec = tela.querySelector('#pAt'); if (!sec) return; const ul = sec.querySelector('#paL'), q = sec.querySelector('#paQ');
  const re = () => { const y = scrollY; V.proventos(); scrollTo(0, y); };
  sec.querySelector('h2[data-rc]').addEventListener('click', e => { const h = e.currentTarget; recC.has('pAt') ? recC.delete('pAt') : recC.add('pAt'); const ab = !recC.has('pAt'); sec.classList.toggle('fechado', !ab); sec.querySelector('.dobraEvo').classList.toggle('aberta', ab); h.setAttribute('aria-expanded', ab); });
  sec.querySelectorAll('#paM button').forEach(b => b.addEventListener('click', () => { const k = b.dataset.k; if (k === 'ano' ? /^\d{4}$/.test(modoPA) : k === modoPA) return; modoPA = k === 'ano' ? HOJE.slice(0, 4) : k; re(); }));
  sec.querySelectorAll('#paA button').forEach(b => b.addEventListener('click', () => { modoPA = b.dataset.k; re(); }));
  const filtra = () => { const s = semAc(q.value.trim().toUpperCase()); buscaPA = q.value; let n = 0; ul.querySelectorAll('li[data-q]').forEach(li => { const ok = !s || li.dataset.q.includes(s); li.hidden = !ok; if (ok) n++; }); let nada = ul.querySelector('.nadaPA'); if (!n && ul.querySelector('li[data-q]')) { if (!nada) { nada = document.createElement('li'); nada.className = 'fixo nadaPA'; nada.innerHTML = '<span class="d">Nenhum ativo encontrado.</span>'; ul.append(nada); } } else nada?.remove(); };
  q.addEventListener('input', filtra); q.addEventListener('keydown', e => { if (e.key === 'Enter') q.blur(); });
  const liga = () => ul.querySelectorAll('li[data-id]').forEach(li => li.addEventListener('click', () => (location.hash = 'ativo-' + li.dataset.id)));
  if (modoPA === '12') { filtra(); return; }
  const anoSel = /^\d{4}$/.test(modoPA) ? modoPA : null, ant = anoSel ? String(+anoSel - 1) : null, cat = catProv, mo = modoPA;
  const junta = d => { const m = new Map(); for (const o of d?.L || []) { const t = o.nome, x = m.get(t) || { t, emoji: o.emoji, v: 0, pen: 0 }; if (o.fut) x.pen += o.v; else x.v += o.v; m.set(t, x); } return m; };
  const anosT = [...new Set(D.proventos.map(p => p.dataPgto || '').concat(D.rendimentosFII.map(f => f.mes)).map(x => x.slice(0, 4)))].filter(a => /^\d{4}$/.test(a) && a <= MES_ATUAL.slice(0, 4)).sort();
  // ano em curso: compara com o mesmo período do ano anterior (jan até o mês de hoje), não com o ano inteiro
  const mesesAnt = anoSel === MES_ATUAL.slice(0, 4) ? Array.from({ length: +MES_ATUAL.slice(5) }, (_, i) => ant + '-' + String(i + 1).padStart(2, '0')) : [ant];
  Promise.all(anoSel ? [detProvDados(anoSel), Promise.all(mesesAnt.map(m => detProvDados(m))).then(ds => ({ L: ds.flatMap(d => d.L) }))] : [detProvDados(''), ...anosT.map(a => detProvDados(a).then(d => [a, d]))]).then(([d0, ...outros]) => {
    if (!ul.isConnected || modoPA !== mo || catProv !== cat) return;
    const m = junta(d0), tot = [...m.values()].reduce((s, x) => s + x.v, 0) || 1, cmp = anoSel ? junta(outros[0]) : null, desde = new Map();
    if (!anoSel) for (const [a, d] of outros) for (const o of d.L) if (!o.fut && o.v > 0 && !desde.has(o.nome)) desde.set(o.nome, a);
    const L = [...m.values()].filter(x => x.v > 0.005 || x.pen > 0.005).sort((a, b) => b.v - a.v || b.pen - a.pen);
    const tEl = sec.querySelector('#paT'); if (tEl) tEl.textContent = R(d0.rec);
    ul.innerHTML = L.length ? L.map(x => { const t = x.t.replace(/ \(estimado\)$/, ''), a0 = cmp?.get(x.t)?.v || 0, fora = D.ativos[t] && !posV.has(t);
      const dd = [P(x.v / tot), anoSel ? (a0 > 0 ? `<span class="${sinal(x.v - a0)}">${Ps(x.v / a0 - 1)}</span>` : x.v > 0 ? 'novo' : '') : desde.has(x.t) ? 'desde ' + desde.get(x.t) : ''].filter(Boolean).join(' · ');
      return x.v > 0.005 ? liPA(t, x.t, x.emoji, x.v, dd, x.pen > 0.005 ? '+ ' + R(x.pen) + ' a receber' : fora ? 'vendido' : '') : liPA(t, x.t, x.emoji, 0, 'nada recebido ainda', '+ ' + R(x.pen) + ' a receber').replace(/<span class="v num">[^<]*<\/span>/, '<span class="v num mut">—</span>'); }).join('') : `<li class="fixo"><span class="d">Nenhum provento ${anoSel ? 'em ' + anoSel : 'registrado'}.</span></li>`;
    liga(); filtra(); });
}

// ano a ano, com os meses de cada ano recolhidos; reúne o que antes estava em "Mês a mês", "Fechamento por ano" e "Aportes"
function anosEvo() { const ev = serieEvo(carteira()), anos = new Map();
  ev.forEach((x, i) => { const a = x.mes.slice(0, 4), ant = ev[i - 1]; const o = anos.get(a) || { ano: a, aporte: 0, ganho: 0, ini: ant ? ant.valor : x.valor - x.aporte, fim: 0, ms: [] }; o.aporte += x.aporte; if (x.est && x.aporte) o.est = true; const g = ant ? x.valor - ant.valor - x.aporte - (x.aj || 0) : null; o.ganho += g || 0; o.fim = x.valor; if (ant) o.ms.push({ mes: x.mes, rot: x.hoje ? 'hoje' : mBR(x.mes), est: x.est, aporte: x.aporte, g, p: ant.valor > 0 ? g / ant.valor : 0 }); anos.set(a, o); });
  return anos; }
function abrirAnos() {
  const anos = anosEvo(), D2 = destinoAno(), nomeC = { acoes: 'Ações', fiis: 'FIIs', exterior: 'Exterior', rf: 'Renda fixa' };
  const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + N(Math.abs(v)), ap = (v, e) => (v ? (v < 0 ? 'resgate ' : e ? 'aporte estimado ' : 'aporte ') + N(Math.abs(v)) : 'sem aporte');
  dlg.innerHTML = `<div class="form"><h3>Evolução ano a ano</h3><div class="colh"><span>Aporte</span><span>Variação sem o aporte</span></div><div class="anos">${[...anos.values()].reverse().map(o => { const d = D2.get(o.ano), dt = d ? d.acoes + d.fiis + d.exterior + d.rf : 0;
    return `<details><summary><span class="n">${o.ano}</span><span class="v num">${R(o.fim)}</span><span class="d num">${ap(o.aporte, o.est)}</span><span class="p num ${sinal(o.ganho)}">${sg(o.ganho)} · ${Ps((o.ini + o.aporte / 2) > 0 ? o.ganho / (o.ini + o.aporte / 2) : 0)}</span></summary>
      ${dt > 0 ? `<p class="dest mut num">Compras: ${Object.keys(nomeC).filter(k => d[k] > 0).map(k => `${nomeC[k]} ${P0(d[k] / dt)}`).join(' · ')}</p>` : ''}
      <ul class="lista">${o.ms.slice().reverse().map(m => `<li class="fixo"><span class="n">${m.rot}</span><span class="v num ${sinal(m.g)}">${sg(m.g)} · ${Ps(m.p)}</span><span class="d num">${ap(m.aporte, m.est)}</span></li>`).join('')}</ul></details>`; }).join('')}</div><div class="acoes" style="grid-template-columns:1fr"><button type="button" class="no" id="cx">Fechar</button></div></div>`;
  dlg.querySelector('#cx').onclick = fechar; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}
V.evolucao = () => { location.replace('#inicio'); };

// ---------- metas ----------
let IPCA = { 2020: 0.0452, 2021: 0.1006, 2022: 0.0579, 2023: 0.0462, 2024: 0.0483, 2025: 0.0426 };
const NIV = {
  patr: [1e5, 2.5e5, 5e5, 1e6, 1.5e6, 2e6, 3e6, 4e6, 5e6, 6e6, 7.5e6, 1e7, 1.25e7, 1.5e7, 2e7, 2.5e7, 3e7, 4e7, 5e7],
  renda: [500, 1000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 60000, 75000, 100000, 125000, 150000, 200000, 250000],
  aporte: [2.5e5, 5e5, 1e6, 1.5e6, 2e6, 3e6, 4e6, 5e6, 7.5e6, 1e7], seq: [3, 6, 12, 24, 36, 60, 120],
  qtd: [100, 1000, 5000, 10000, 25000, 50000, 100000, 250000], livre: [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2],
};
// ---------- marcos: patamares com nome, só sobem; a escada fica guardada e a tela mostra o atingido e o próximo ----------
const ESC_PATR = [[0, 'Cofrinho vazio'], [1e3, 'Cofrinho quebrado'], [2.5e3, 'Pé-de-meia'], [5e3, 'iPhone à vista'], [10e3, 'Fusca restaurado'], [15e3, 'Mochilão pela Europa'], [25e3, 'Moto zero'], [35e3, 'Ano sabático'], [50e3, 'Carro popular à vista'], [75e3, 'Caixa de bodega'],
  [100e3, 'Seis dígitos'], [150e3, 'Caminhonete do agro'], [200e3, 'Porsche de segunda mão'], [250e3, 'Quarto de milhão'], [300e3, 'Herdeiro de padaria'], [400e3, 'Tesouro de pirata'], [500e3, 'Meio milhão'], [600e3, 'Lancha de fim de semana'], [750e3, 'Casa na praia'], [900e3, 'Na porta do milhão'],
  [1e6, 'Milionário'], [1.25e6, 'Barão do café'], [1.5e6, 'Ferrari na garagem'], [1.75e6, 'Comendador'], [2e6, 'Bimilionário'], [2.25e6, 'Mecenas do Renascimento'], [2.5e6, 'Senhor de engenho'], [2.75e6, 'Sócio do escritório'], [3e6, 'Trimilionário'], [3.25e6, 'Coronel do sertão'],
  [3.5e6, 'Helicóptero particular'], [3.75e6, 'Iate de 60 pés'], [4e6, 'Tetramilionário'], [4.5e6, 'Campeão olímpico patrocinado'], [5e6, 'Pentamilionário'], [5.5e6, 'Rei do gado'], [6e6, 'Industrial dos anos 20'], [6.5e6, 'Galã da novela das nove'], [7e6, 'Fazenda no cerrado'], [7.5e6, 'Mansão no condomínio'],
  [8e6, 'Craque de 1970'], [9e6, 'Banqueiro do interior'], [10e6, 'Decamilionário'], [11e6, 'Jatinho executivo'], [12.5e6, 'Dono de franquia nacional'], [15e6, 'Colecionador de arte'], [17.5e6, 'Sertanejo no auge'], [20e6, 'Vinte milhões'], [25e6, 'Rei da soja'], [30e6, 'Ultra-rico'],
  [40e6, 'Atacante da Premier League'], [50e6, 'Cinquenta milhões'], [75e6, 'Dono de clube de futebol'], [100e6, 'Centimilionário'], [150e6, 'Barão de Mauá'], [250e6, 'Magnata da mídia'], [500e6, 'Meio bilhão'], [1e9, 'Bilionário'], [10e9, 'Capa da Forbes'], [100e9, 'Rei Midas'], [1e12, 'Mansa Musa']];
const ESC_RENDA = [[0, 'Sem renda passiva'], [50, 'Cafezinho pago'], [100, 'Mesada'], [250, 'Conta de luz paga'], [500, 'Feira do mês'], [750, 'Plano de saúde pago'], [1000, 'Aluguel de quitinete'], [1250, 'Estagiário'], [1621, 'Salário mínimo'], [2000, 'Operador de caixa'],
  [2500, 'Motorista de aplicativo'], [3000, 'Técnico de enfermagem'], [3500, 'Soldado da PM'], [4000, 'Bancário'], [5000, 'Isento do IR'], [6000, 'Professor da rede estadual'], [7000, 'Engenheiro júnior'], [8475, 'Aposentado no teto'], [9000, 'Gerente de agência'], [10000, 'Dez mil por mês'],
  [11000, 'Piloto de avião'], [12000, 'Médico plantonista'], [13000, 'Dentista de bairro'], [14000, 'Engenheiro sênior'], [15000, 'Coronel do Exército'], [16500, 'Gerente de multinacional'], [18000, 'Comandante de voo'], [20000, 'Vinte mil por mês'], [22500, 'Delegado federal'], [25000, 'Top 1% do Brasil'],
  [27500, 'Juiz de direito'], [30000, 'Diretor comercial'], [33000, 'Promotor de justiça'], [36000, 'Cirurgião renomado'], [40000, 'Desembargador'], [46366, 'Ministro do STF'], [50000, 'Cinquenta mil por mês'], [55000, 'Presidente de estatal'], [60000, 'Jogador da Série A'], [70000, 'Diretor de banco'],
  [80000, 'Cantor de sucesso'], [90000, 'Executivo-chefe'], [100000, 'Cem mil por mês'], [125000, 'Âncora do telejornal'], [150000, 'Técnico da seleção'], [200000, 'Estrela da novela'], [300000, 'Craque do Brasileirão'], [500000, 'Meio milhão por mês'], [1e6, 'Milhão mensal'], [5e6, 'Salário de Neymar']];
const ESC_APORTE = [[0, 'Semente na mão'], [1e3, 'Primeiro tijolo'], [5e3, 'Formiguinha'], [10e3, 'Porquinho cheio'], [25e3, 'Poupador de carteirinha'], [50e3, 'Disciplina de monge'], [75e3, 'Cigarra arrependida'], [100e3, 'Cem mil semeados'], [150e3, 'Lavoura plantada'], [200e3, 'Pedreiro do futuro'],
  [250e3, 'Quarto de milhão do bolso'], [300e3, 'Mestre de obras'], [400e3, 'Juros compostos em ação'], [500e3, 'Meio milhão semeado'], [600e3, 'Fiel escudeiro'], [700e3, 'Maratonista'], [800e3, 'Operário padrão'], [900e3, 'Quase um milhão do bolso'], [1e6, 'Milhão do próprio suor'], [1.1e6, 'Formiga rainha'],
  [1.2e6, 'Arquiteto do patrimônio'], [1.3e6, 'Construtor de catedral'], [1.4e6, 'Benjamin Franklin'], [1.5e6, 'Um milhão e meio semeado'], [1.6e6, 'Agricultor de dividendos'], [1.7e6, 'Lenhador incansável'], [1.8e6, 'Guardião do cofre'], [1.9e6, 'Fazedor de pirâmide'], [2e6, 'Dois milhões semeados'], [2.2e6, 'Engenheiro do aqueduto'],
  [2.4e6, 'Muralha da China'], [2.6e6, 'Monge de Shaolin'], [2.8e6, 'Bandeirante'], [3e6, 'Três milhões semeados'], [3.5e6, 'Sísifo vitorioso'], [4e6, 'Hércules'], [5e6, 'Cinco milhões semeados'], [7.5e6, 'Atlas'], [10e6, 'Dez milhões semeados']];
// independência: metade da média de proventos de 12 meses sobre R$ 50 mil por mês (a outra metade fica para a inflação); o marco é medido em dias livres por mês
const INDEP = 50000;
const ESC_INDEP = [...Array.from({ length: 30 }, (_, k) => k + 1).map(d => [d, { 1: 'Um dia livre por mês', 2: 'Dois dias livres', 4: 'Feriadão todo mês', 7: 'Uma semana livre', 10: 'Um terço do mês livre', 14: 'Duas semanas livres', 15: 'Meio mês livre', 21: 'Três semanas livres', 25: 'Só falta o fim do mês', 29: 'Um dia de trabalho por mês', 30: 'Independente' }[d] || d + ' dias livres']), [36, 'Independente com sobra'], [45, 'Independente e generoso'], [60, 'Herança garantida']];
const fGr = v => v >= 1e12 ? 'R$ ' + N(v / 1e12) + ' tri' : v >= 1e9 ? 'R$ ' + N(v / 1e9) + ' bi' : v >= 1e6 ? 'R$ ' + N(v / 1e6) + ' mi' : 'R$ ' + fI.format(Math.round(v));
function escada(lista, atual) {
  const d = lista.map(([v, nome]) => ({ v, nome })).sort((a, b) => a.v - b.v);
  let i = 0; d.forEach((x, k) => { if (atual >= x.v) i = k; });
  return { d, i, eu: d[i], prox: d[i + 1] || null, atual };
}
const Rc = v => (v >= 1e5 ? 'R$ ' + curto(v) : R(v).replace(',00', ''));
const P0 = v => Math.round(v * 100) + '%';
const fI = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const despesa = () => { try { return +LS.getItem('despesa') || 0; } catch (_) { return 0; } };
function trilhas() {
  const r = rendaMensal(), ev = evolucao(), c = carteira();
  const hist = []; let m = r.length ? r[0].mes : MES_ATUAL; while (m < MES_ATUAL) { hist.push({ mes: m, v: media12(r, m) }); m = addMes(m, 1); }
  const renda = hist.length ? hist[hist.length - 1].v : 0;
  const apTot = (ev.length ? ev[0].valor - ev[0].aporte : 0) + aportesTab().reduce((t, x) => t + x.v, 0);
  const dias = (0.5 * renda / INDEP) * 30;
  const M = [
    { id: 'patr', e: '🏛️', nome: 'Patrimônio', E: escada(ESC_PATR, c.investido), val: fGr(c.investido), falta: x => fGr(x.v - c.investido) },
    { id: 'renda', e: '💰', nome: 'Renda', E: escada(ESC_RENDA, renda), val: R(renda) + ' por mês', falta: x => R(x.v - renda) },
    { id: 'indep', e: '🕊️', nome: 'Independência', E: escada(ESC_INDEP, dias), val: `${(Math.floor(dias * 10) / 10).toLocaleString('pt-BR')} de 30 dias pagos`, falta: () => R(Math.max(0, INDEP * 2 - renda)), w: Math.min(100, (dias / 30) * 100) },
    { id: 'aporte', e: '🌱', nome: 'Aportes', E: escada(ESC_APORTE, apTot), val: fGr(apTot) + ' aportados', falta: x => fGr(x.v - apTot) },
  ];
  return { renda, hist, patr: c.investido, desp: despesa(), M, apTot };
}
// ---------- conquistas: medalhas pontuais, com data ----------
const COR_T = { ouro: 'url(#ouro)', prata: 'url(#prata)', bronze: 'url(#bronze)' };
const medalha = (txt, tier) => { const t = tier === true ? 'ouro' : tier; return `<svg viewBox="0 0 48 48"><path d="M16 2h6l4 12h-6zM32 2h-6l-4 12h6z" fill="${t ? '#2d5784' : '#9aa59d'}"/><circle cx="24" cy="30" r="15" fill="${t ? COR_T[t] : '#b9c2bb'}"/><circle cx="24" cy="30" r="11.5" fill="none" style="stroke:rgb(255 255 255 / .55);stroke-width:1.5"/><text x="24" y="34.5" text-anchor="middle" font-size="${String(txt).length > 3 ? 8.5 : String(txt).length > 2 ? 9.5 : 12}" font-weight="800" fill="${t ? '#12233a' : '#fff'}">${txt}</text></svg>`; };
const MED_AP = [['bronze', 5000], ['prata', 10000], ['ouro', 20000]];
const kc = v => (v >= 1e6 ? N(v / 1e6).replace(',00', '') + 'mi' : Math.round(v / 1000) + 'k');
function conquistas() {
  const F = [], fam = (id, e, nome) => { const o = { id, e, nome, ok: [], prox: null }; F.push(o); return o; }, tierN = k => (k >= 6 ? 'ouro' : k >= 3 ? 'prata' : 'bronze');
  const put = (f, o, q) => { if (q) f.ok.push({ ...o, q }); else if (!f.prox) f.prox = o; };
  // aportes do mês: bronze, prata e ouro
  const apM = new Map(); for (const x of aportesTab()) apM.set(x.mes, (apM.get(x.mes) || 0) + x.v);
  const meses = [...apM.keys()].sort(), fA = fam('ap', '🌱', 'Aporte do mês');
  for (const m of meses) { const v = apM.get(m), t = [...MED_AP].reverse().find(([, l]) => v >= l)?.[0]; if (t) fA.ok.push({ id: 'ap-' + m, tier: t, txt: kc(MED_AP.find(x => x[0] === t)[1]), nome: 'Aporte ' + NT[t].toLowerCase(), sub: R(v), q: m }); }
  fA.resumo = MED_AP.map(([t]) => [t, fA.ok.filter(x => x.tier === t).length]).reverse();
  // meses seguidos com aporte
  let sq = 0; const fez = {}, N_SQ = [3, 6, 9, 12, 18, 24, 36, 48, 60]; for (const m of meses) { sq = apM.get(m) > 0 ? sq + 1 : 0; for (const n of N_SQ) if (sq >= n && !fez[n]) fez[n] = m; }
  const fS = fam('seq', '🔥', 'Meses seguidos aportando'); N_SQ.forEach((n, k) => put(fS, { id: 'seq-' + n, tier: tierN(k), txt: n, nome: n + ' meses seguidos', sub: 'com aporte' }, fez[n]));
  fS.atual = sq; { let a = 0; fS.max = 0; for (const m of meses) { a = apM.get(m) > 0 ? a + 1 : 0; fS.max = Math.max(fS.max, a); } }
  // proventos no mês e no ano
  const r = rendaMensal().filter(x => x.mes <= MES_ATUAL), fM = fam('pm', '💰', 'Proventos num mês');
  [1000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000].forEach((v, k) => put(fM, { id: 'pm-' + v, tier: tierN(k / 1.5), txt: kc(v), nome: Rc(v) + ' num mês', sub: 'proventos' }, r.find(x => x.total >= v)?.mes));
  const anos = new Map(); for (const x of r) anos.set(x.mes.slice(0, 4), (anos.get(x.mes.slice(0, 4)) || 0) + x.total);
  const ay = [...anos].sort(), fY = fam('pa', '🗓️', 'Proventos num ano');
  [10e3, 25e3, 50e3, 75e3, 100e3, 150e3, 200e3, 250e3, 300e3, 400e3, 500e3, 750e3, 1e6].forEach((v, k) => put(fY, { id: 'pa-' + v, tier: tierN(k / 1.5), txt: kc(v), nome: Rc(v) + ' num ano', sub: 'proventos' }, ay.find(([, t]) => t >= v)?.[0]));
  // recordes de proventos (cada recorde batido é uma medalha)
  const fR = fam('rec', '🏆', 'Recordes de proventos'); let rec = 0; for (const x of r) if (x.mes < MES_ATUAL && x.total > rec * 1.0001) { if (rec > 0) fR.ok.push({ id: 'rec-m-' + x.mes, tier: 'ouro', txt: '★', nome: 'Recorde no mês', sub: R(x.total), q: x.mes }); rec = x.total; }
  let ra = 0; for (const [a, t] of ay) if (a < MES_ATUAL.slice(0, 4) && t > ra) { if (ra > 0) fR.ok.push({ id: 'rec-a-' + a, tier: 'ouro', txt: '★', nome: 'Recorde no ano', sub: Rc(t), q: a }); ra = t; }
  fR.prox = { id: 'rec-p', txt: '★', nome: 'Novo recorde no mês', sub: 'acima de ' + R(rec) };
  // quanto cada empresa já pagou
  const fE = fam('emp', '🏢', 'Quanto cada ativo já pagou'), porT = new Map();
  for (const p of [...D.proventos, ...FIIREP, ...EXTREP].filter(p => filtro(p.conta) && p.dataPgto && p.dataPgto <= HOJE).sort((a, b) => (a.dataPgto < b.dataPgto ? -1 : 1))) { const o = porT.get(p.ticker) || { s: 0, q: {} }; o.s += p.liquido; for (const v of [5e3, 10e3, 25e3, 50e3, 100e3, 250e3]) if (o.s >= v && !o.q[v]) o.q[v] = p.dataPgto.slice(0, 7); porT.set(p.ticker, o); }
  for (const [t, o] of porT) for (const [k, v] of [5e3, 10e3, 25e3, 50e3, 100e3, 250e3].entries()) if (o.q[v]) fE.ok.push({ id: 'emp-' + t + '-' + v, tier: tierN(k * 1.5), txt: kc(v), nome: (D.ativos[t]?.classe === 'exterior' ? '🌎 ' : '') + t, sub: Rc(v) + ' recebidos', q: o.q[v] });
  // rentabilidade: anos acima de IPCA + 6% e melhor ano
  const fT = fam('rent', '🚀', 'Rentabilidade'), ev = evolucao(), an = new Map(); ev.forEach((x, i) => { const a = x.mes.slice(0, 4), ant = ev[i - 1]; const o = an.get(a) || { ap: 0, g: 0, ini: ant ? ant.valor : x.valor - x.aporte }; o.ap += x.aporte; o.g += ant ? x.valor - ant.valor - x.aporte : 0; an.set(a, o); });
  let melhor = -1e9; for (const [a, o] of [...an].sort()) { if (a >= MES_ATUAL.slice(0, 4)) continue; const ret = o.g / ((o.ini + o.ap / 2) || 1), bate = IPCA[a] != null && ret >= (1 + IPCA[a]) * 1.06 - 1, rec2 = ret > melhor; if (rec2) melhor = ret; if (bate || rec2) fT.ok.push({ id: 'rent-' + a, tier: bate && rec2 ? 'ouro' : rec2 ? 'prata' : 'bronze', txt: "'" + a.slice(2), nome: rec2 ? 'Melhor ano até então' : 'Acima de IPCA + 6%', sub: P(ret), q: a }); }
  fT.prox = { id: 'rent-p', txt: "'" + MES_ATUAL.slice(2, 4), nome: 'Acima de IPCA + 6%', sub: 'em ' + MES_ATUAL.slice(0, 4) };
  // alocação dentro das faixas
  const fB = fam('bal', '⚖️', 'Carteira balanceada'); { const c = carteira(), A = D.alocacaoAlvo, base = c.investido || 1; const dentro = AL.every(([k, a]) => { const f = (c.cats[k]?.valor || 0) / base; return f >= A[a][0] - 1e-9 && f <= A[a][2] + 1e-9; }); put(fB, { id: 'bal-' + MES_ATUAL, tier: 'prata', txt: '⚖', nome: 'Todas as classes na faixa', sub: 'alocação' }, dentro ? MES_ATUAL : null); }
  for (const f of F) { f.n = f.ok.length; f.best = ['seq', 'pm', 'pa'].includes(f.id) ? f.ok[f.ok.length - 1] : f.id === 'emp' ? [...f.ok].sort((x, y) => +y.id.split('-').pop() - +x.id.split('-').pop() || (x.q < y.q ? 1 : -1))[0] : null; }
  for (const f of F) f.ok.sort((a, b) => (a.q < b.q ? 1 : a.q > b.q ? -1 : 0));
  const ok = F.flatMap(f => f.ok.map(x => ({ ...x, fam: f.id }))).sort((a, b) => (a.q < b.q ? 1 : a.q > b.q ? -1 : 0));
  return { F, ok, apM };
}
const NT = { bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro' };
const qBR = q => (q.length === 4 ? q : mBR(q));
// ---------- retrospectiva do ano: telas em sequência, de 15/12 a 31/01, sempre com todas as contas ----------
const retroAno = () => { const m = MES_ATUAL.slice(5), d = +HOJE.slice(8); return m === '12' && d >= 15 ? MES_ATUAL.slice(0, 4) : m === '01' ? String(+MES_ATUAL.slice(0, 4) - 1) : null; };
const cardRetro = () => { const a = retroAno(); return a && evolucao().some(x => x.mes < a + '-01') ? `<button type="button" class="card retroBt" id="btRetro"><span>✨</span><b>Retrospectiva ${a}</b><i>›</i></button>` : ''; };
async function retroDados(a) {
  const c0 = conta; conta = 'tudo';
  try {
    const ant = String(+a - 1), y = anosEvo().get(a), r = rendaMensal(), pm = Array.from({ length: 12 }, (_, i) => { const m = a + '-' + String(i + 1).padStart(2, '0'); return { m, v: m <= MES_ATUAL ? r.find(x => x.mes === m)?.total || 0 : 0, rot: MESES[i] }; });
    if (a === MES_ATUAL.slice(0, 4)) { const d = await detProvDados(MES_ATUAL); conta = 'tudo'; pm[+MES_ATUAL.slice(5) - 1].v = d.rec; } // mês em curso: só o que já caiu
    const apM = new Map(); for (const x of aportesTab()) if (x.mes.startsWith(a)) apM.set(x.mes, (apM.get(x.mes) || 0) + x.v);
    const ap = pm.map(x => ({ rot: x.rot, v: apM.get(x.m) || 0 })), fim = a + '-12-31', rk = new Map(); for (const p of [...D.proventos, ...FIIREP, ...EXTREP]) if (p.dataPgto?.startsWith(a) && p.dataPgto <= HOJE) rk.set(p.ticker, (rk.get(p.ticker) || 0) + p.liquido);
    const H = await cotHist(); conta = 'tudo'; const de = new Set(posicoes(ant + '-12-31').filter(p => p.qtd > 1e-7).map(p => p.ticker)), vr = [];
    for (const t of new Set(posicoes(fim).filter(p => p.qtd > 1e-7 && de.has(p.ticker)).map(p => p.ticker))) { const ext = D.ativos[t]?.classe === 'exterior', S = serieCot(H, t, ext, ext ? D.cotacoes.usd[t] : precoBRL(t))?.mes; if (!S) continue;
      const i = S.filter(x => x.m <= ant + '-12').pop(), l = S.filter(x => x.m.startsWith(a)); if (i?.m === ant + '-12' && l.length) vr.push({ t, p: l[l.length - 1].v / i.v - 1, s: [i.v, ...l.map(x => x.v)] }); }
    vr.sort((x, z) => z.p - x.p);
    const peso = { rec: 5, pa: 4, seq: 3, pm: 3, emp: 2, ap: 1, rent: 5 }, viu = new Set(), md = conquistas().ok.filter(x => x.q.startsWith(a) && x.fam !== 'bal').sort((x, z) => (peso[z.fam] || 0) - (peso[x.fam] || 0) || (x.q < z.q ? 1 : -1)).filter(x => { const k = x.fam + (x.fam === 'emp' ? x.nome : x.fam === 'rec' ? x.id.slice(0, 5) : ''); if (viu.has(k)) return false; viu.add(k); return true; }).slice(0, 4), nMd = conquistas().ok.filter(x => x.q.startsWith(a) && x.fam !== 'bal').length;
    const soma = l => l.reduce((t, x) => t + x.v, 0), pt = soma(pm), pA = r.filter(x => x.mes.startsWith(ant) && x.mes.slice(5) <= (a === MES_ATUAL.slice(0, 4) ? MES_ATUAL.slice(5) : '12')).reduce((t, x) => t + x.total, 0);
    return { a, y, pm, pt, pA, ap, apT: soma(ap), rk: [...rk].sort((x, z) => z[1] - x[1]).slice(0, 3), vr, md, nMd, ate: a === MES_ATUAL.slice(0, 4) };
  } finally { conta = c0; }
}
async function abrirRetro(a) {
  if (document.querySelector('.retro')) return; await Promise.all([pesosFII().catch(() => {}), pesosEXT().catch(() => {})]); const d = await retroDados(a), y = d.y; if (!y) return;
  const maior = l => l.reduce((x, z) => (z.v > x.v ? z : x), l[0]), sg = v => (v > 0 ? '+' : v < 0 ? '−' : ''), RM = v => 'R$ ' + (Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' milhões' : Math.round(Math.abs(v)).toLocaleString('pt-BR')), cta = (v, pre = '') => `<div class="rGr num" data-c="${v}" data-p="${pre}">${pre}${RM(v)}</div>`;
  const NM = { jan: 'janeiro', fev: 'fevereiro', mar: 'março', abr: 'abril', mai: 'maio', jun: 'junho', jul: 'julho', ago: 'agosto', set: 'setembro', out: 'outubro', nov: 'novembro', dez: 'dezembro' };
  const cols = (l, top) => { const mx = Math.max(1, ...l.map(x => Math.abs(x.v))), neg = l.some(x => x.v < 0), alt = v => ((Math.abs(v) / mx) * (neg ? 50 : 100)).toFixed(1); return `<div class="rCol${neg ? ' ng' : ''}">${l.map((x, i) => `<span class="${x === top ? 'top' : ''}${x.v < 0 ? ' neg' : ''}"><u><i style="height:${alt(x.v)}%;animation-delay:${200 + i * 55}ms"></i></u><small>${x.rot[0]}</small></span>`).join('')}</div>`; };
  const traço = v => { const mn = Math.min(...v), mx = Math.max(...v), P = v.map((q, i) => `${((i / (v.length - 1)) * 300).toFixed(1)},${(112 - ((q - mn) / (mx - mn || 1)) * 100).toFixed(1)}`); return `<svg class="rLn" viewBox="-4 0 312 124" aria-hidden="true"><path pathLength="1" d="M${P.join('L')}"/><circle r="5" cx="${P[P.length - 1].split(',')[0]}" cy="${P[P.length - 1].split(',')[1]}"/></svg>`; };
  const aj = y.fim - y.ini - y.aporte - y.ganho, g = y.ganho, base = y.ini + y.aporte / 2, ms = y.ms.map(m => ({ rot: MESES[+m.mes.slice(5, 7) - 1], v: m.g || 0 })), mm = maior(ms), pr = ms.reduce((x, z) => (z.v < x.v ? z : x), ms[0]), apTop = maior(d.ap), pTop = maior(d.pm), nAp = d.ap.filter(x => x.v > 0).length, dias = d.ate ? Math.max(1, diasDe(a + '-01-01', HOJE) + 1) : 365, em = t => ({ fii: '🏢', exterior: '🌎' }[D.ativos[t]?.classe] || '📈');
  const T = [
    `<div class="rAno">${a.split('').map((x, i) => `<b style="animation-delay:${150 + i * 110}ms">${x}</b>`).join('')}</div><p class="rTx">O seu ano em investimentos</p>${d.ate ? `<p class="rNt">até ${+HOJE.slice(8)} de ${NM[MESES[+HOJE.slice(5, 7) - 1]]}</p>` : ''}`,
    `<p class="rTx">O seu patrimônio investido foi de<br><b class="num">${RM(y.ini)}</b> para</p>${cta(y.fim)}${traço([y.ini, ...y.ms.reduce((l, m) => [...l, l[l.length - 1] + m.aporte + (m.g || 0)], [y.ini]).slice(1)])}<p class="rTx"><b class="num">${sg(y.fim - y.ini)}${RM(y.fim - y.ini)}</b> no ano</p>${Math.abs(aj) >= 1000 ? `<p class="rNt num" style="white-space:normal">inclui ${sg(aj)}${RM(aj)} de acerto<br>na passagem da planilha para o app</p>` : ''}`,
    ...(d.apT > 0 ? [`<p class="rTx">Você aportou</p>${cta(d.apT)}${cols(d.ap, apTop)}<p class="rTx">em <b>${nAp} ${nAp === 1 ? 'mês' : 'meses'}</b>. O maior foi ${NM[apTop.rot]}, com <b class="num">${RM(apTop.v)}</b></p>`] : []),
    `<p class="rTx">Descontados os aportes, a carteira ${g >= 0 ? 'rendeu' : 'perdeu'}</p>${cta(g, sg(g))}<p class="rTx"><b class="num">${Ps(base > 0 ? g / base : 0)}</b> no ano</p>${cols(ms, mm)}<p class="rTx">Melhor mês: ${NM[mm.rot]}, <b class="num">${sg(mm.v)}${RM(mm.v)}</b>${pr.v < 0 ? `<br>Mais difícil: ${NM[pr.rot]}, <b class="num">−${RM(pr.v)}</b>` : ''}</p>`,
    `<p class="rTx">Em proventos, você recebeu</p>${cta(d.pt)}<p class="rTx"><b class="num">R$ ${N(d.pt / dias)}</b> por dia</p>${cols(d.pm, pTop)}<p class="rTx">${d.pA > 0 && !d.ate ? `<b class="num">${Ps(d.pt / d.pA - 1)}</b> sobre ${+a - 1}<br>` : ''}Melhor mês: ${NM[pTop.rot]}, <b class="num">${RM(pTop.v)}</b></p>`,
    ...(d.rk.length === 3 ? [`<p class="rTx">Quem mais pagou você</p><ol class="rPod">${d.rk.map(([t, v], i) => `<li style="animation-delay:${250 + i * 220}ms">${medalha(i + 1 + 'º', ['ouro', 'prata', 'bronze'][i])}<span><b>${em(t)} ${esc(t)}</b><small class="num">${RM(v)}</small></span></li>`).join('')}</ol>`] : []),
    ...(d.vr.length && d.vr[0].p > 0 ? [`<p class="rTx">A sua maior alta foi</p><div class="rGr">${em(d.vr[0].t)} ${esc(d.vr[0].t)}</div><div class="rPc">${Ps(d.vr[0].p)}</div>${traço(d.vr[0].s)}<p class="rTx">na cotação, sem contar proventos${d.vr[2]?.p > 0 ? `<br>Depois, ${esc(d.vr[1].t)} (${Ps(d.vr[1].p)}) e ${esc(d.vr[2].t)} (${Ps(d.vr[2].p)})` : ''}</p>`] : []),
    ...(d.md.length ? [`<p class="rTx">Você conquistou <b>${d.nMd} ${d.nMd === 1 ? 'medalha' : 'medalhas'}</b></p><div class="rMed">${d.md.map((m, i) => `<div style="animation-delay:${250 + i * 180}ms">${medalha(m.txt, m.tier)}<b>${esc(m.nome)}</b><small class="num">${esc(String(m.sub).replace(/,\d\d$/, ''))}</small></div>`).join('')}</div>`] : []),
    `<p class="rTx">${a} em uma tela</p><ul class="rRes">${[['Patrimônio', RM(y.fim)], ['Aportes', RM(d.apT)], ['Rendimento', sg(g) + RM(g)], ['Proventos', RM(d.pt)]].map(([n, v], i) => `<li style="animation-delay:${150 + i * 130}ms"><span>${n}</span><b class="num">${v}</b></li>`).join('')}</ul><p class="rTx">Que venha ${+a + 1}.</p><button type="button" class="rDe">Ver de novo</button>`,
  ];
  const el = document.createElement('div'); el.className = 'retro'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Retrospectiva ' + a); el.tabIndex = -1;
  el.innerHTML = `<div class="rBar">${T.map(() => '<i><u></u></i>').join('')}</div><button type="button" class="rX" aria-label="Fechar">✕</button><div class="rPal" aria-live="polite"></div>`; document.body.append(el); document.body.style.overflow = 'hidden'; el.focus();
  const foco = document.getElementById('btRetro'), pal = el.querySelector('.rPal'), bs = [...el.querySelectorAll('.rBar i')], DUR = 6500; let i = -1, t = 0, ult = 0, pausa = false, raf = 0;
  const tira = () => { cancelAnimationFrame(raf); removeEventListener('keydown', tec); removeEventListener('popstate', tira); document.body.style.overflow = ''; el.classList.add('out'); setTimeout(() => el.remove(), semMov.matches ? 0 : 220); foco?.focus?.({ preventScroll: true }); }, sai = () => history.back(); // o voltar do aparelho também fecha
  const vai = k => { if (k < 0) k = 0; if (k >= T.length) return sai(); i = k; t = 0; bs.forEach((b, j) => { b.firstChild.style.transform = `scaleX(${j < i ? 1 : 0})`; }); pal.innerHTML = `<div class="rSl">${T[i]}</div>`; pal.querySelector('.rDe')?.addEventListener('click', e => { e.stopPropagation(); vai(0); });
    const c = pal.querySelector('[data-c]'); if (c && !semMov.matches) { const v = +c.dataset.c, t0 = performance.now(), p = q => { if (!c.isConnected) return; const z = Math.min(1, Math.max(0, (q - t0 - 150) / 1100)), e = 1 - Math.pow(1 - z, 3); c.textContent = c.dataset.p + RM(v * e); if (z < 1) requestAnimationFrame(p); }; requestAnimationFrame(p); } };
  const roda = q => { const dt = Math.min(100, q - (ult || q)); ult = q; if (!pausa && document.visibilityState === 'visible' && i < T.length - 1) { t += dt; bs[i].firstChild.style.transform = `scaleX(${Math.min(1, t / DUR)})`; if (t >= DUR) vai(i + 1); } raf = requestAnimationFrame(roda); };
  const tec = e => { if (e.key === 'Escape') sai(); else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); vai(i + 1 < T.length ? i + 1 : i); } else if (e.key === 'ArrowLeft') vai(i - 1); };
  let pd = 0; el.addEventListener('pointerdown', () => { pausa = true; pd = performance.now(); }); el.addEventListener('pointercancel', () => (pausa = false));
  el.addEventListener('pointerup', e => { pausa = false; if (e.target.closest('button')) return; if (performance.now() - pd > 350) return; if (e.clientX < innerWidth * 0.3) vai(i - 1); else if (i < T.length - 1) vai(i + 1); });
  el.querySelector('.rX').onclick = sai; addEventListener('keydown', tec); history.pushState({ retro: a }, ''); addEventListener('popstate', tira); vai(0); if (semMov.matches) bs[0].firstChild.style.transform = 'scaleX(1)'; else raf = requestAnimationFrame(roda);
}
// comemora uma vez cada marco ou conquista nova (só neste aparelho)
function celebra() {
  try { const T = trilhas(), C = conquistas(), agora = { m: Object.fromEntries(T.M.map(x => [x.id, x.E.i])), c: C.ok.map(x => x.id) }, ant = JSON.parse(localStorage.getItem('metasVisto') || 'null');
    localStorage.setItem('metasVisto', JSON.stringify(agora)); if (!ant) return;
    const nm = T.M.filter(x => x.E.i > (ant.m[x.id] ?? 99)).map(x => x.E.eu.nome), nc = C.ok.filter(x => !ant.c.includes(x.id) && x.fam !== 'bal').map(x => x.nome + (x.fam === 'emp' ? ' · ' + x.sub : ''));
    const tudo = [...nm, ...nc]; if (tudo.length) toast('🎉 ' + tudo[0] + (tudo.length > 1 ? ` e mais ${tudo.length - 1}` : ''));
  } catch (_) {}
}
V.metas = () => {
  if (!FIIW || !EXTW) Promise.all([pesosFII().catch(() => {}), pesosEXT().catch(() => {})]).then(() => { if (location.hash === '#metas') { const y = scrollY; V.metas(); scrollTo(0, y); } });
  const T = trilhas(), C = conquistas(), apAg = C.apM.get(MES_ATUAL) || 0, pxAp = MED_AP.find(([, v]) => apAg < v);
  tela.innerHTML = `
  <div class="colunas"><div>
  ${T.M.map(x => { const E = x.E, w = x.w != null ? Math.max(2, x.w) : E.prox ? Math.max(2, Math.min(100, ((E.atual - E.eu.v) / (E.prox.v - E.eu.v)) * 100)) : 100;
    return `<section class="card marco"><div class="grupo"><span class="t"><span>${x.e}</span>${x.nome}</span><span class="mut num">nível ${E.i + 1}</span></div>
      <div class="mNome">${esc(E.eu.nome)}</div>${x.frase ? `<div class="mFr">${x.frase}</div>` : ''}<div class="trilho ouro"><i data-w="${w}"></i></div>
      <div class="l2"><span class="num">${x.val}</span>${E.prox ? `<span class="mut num">faltam ${x.falta(E.prox)}</span>` : ''}</div>
      ${E.prox ? `<div class="mProx">Próximo: <b>${esc(E.prox.nome)}</b></div>` : ''}</section>`; }).join('')}
  </div><div>
  <section class="card"><h2>Aporte de ${mBR(MES_ATUAL)} <b class="num">${R(apAg)}</b></h2>
    <div class="medalhas m3">${MED_AP.map(([t, v]) => `<div class="med ${apAg >= v ? '' : 'off'}">${medalha(kc(v), apAg >= v ? t : null)}<div class="t">${NT[t]}</div><div class="s num">${apAg >= v ? 'conquistada' : 'faltam ' + Rc(v - apAg)}</div></div>`).join('')}</div>
    ${pxAp ? `<div class="trilho ouro" style="margin-top:10px"><i data-w="${Math.min(100, (apAg / pxAp[1]) * 100)}"></i></div>` : ''}</section>
  <section class="card" id="cConq"><h2>Conquistas <span>${C.ok.length}</span></h2>
    <div class="colh"><span>Mais recentes</span><span></span></div>
    <div class="medalhas m3">${C.ok.slice(0, 3).map(x => `<div class="med">${medalha(x.txt, x.tier)}<div class="t">${esc(x.nome)}</div><div class="s num">${esc(x.sub)} · ${qBR(x.q)}</div></div>`).join('')}</div>
    <div class="fams">${C.F.map(f => { const b = f.best || f.ok[0], sub = f.id === 'seq' ? `${f.atual} ${f.atual === 1 ? 'mês' : 'meses'} agora · recorde ${f.max}` : f.id === 'ap' ? f.resumo.map(([t, n]) => `${NT[t]} ${n}`).join(' · ') : f.id === 'emp' ? `${new Set(f.ok.map(x => x.nome)).size} ativos · maior: ${b ? b.nome + ' ' + Rc(+b.id.split('-').pop()) : '—'}` : b ? `${esc(b.nome)} · ${qBR(b.q)}` : f.prox ? 'próxima: ' + esc(f.prox.nome) : '—';
      const lst = f.id === 'ap' ? f.ok.slice(0, 12) : f.ok;
      return `<details class="fam"><summary><span class="fM">${(m => medalha(String(m).length > 3 ? '' : m, b ? b.tier : null))(b ? b.txt : f.prox?.txt || '')}</span><span class="fT"><b>${f.e} ${esc(f.nome)}</b><small>${sub}</small></span><span class="fN num">${f.n}</span></summary>
        <div class="medalhas">${lst.map(x => `<div class="med">${medalha(x.txt, x.tier)}<div class="t">${esc(x.nome)}</div><div class="s num">${esc(x.sub)} · ${qBR(x.q)}</div></div>`).join('')}${f.prox ? `<div class="med off">${medalha(f.prox.txt, null)}<div class="t">${esc(f.prox.nome)}</div><div class="s">${esc(f.prox.sub)}</div></div>` : ''}</div>${f.id === 'ap' && f.ok.length > 12 ? `<p class="mut" style="font-size:12px;margin:8px 2px 0">Os 12 mais recentes de ${f.ok.length}</p>` : ''}</details>`; }).join('')}</div></section>
  <section class="card" id="irProj" style="cursor:pointer"><div class="grupo"><span class="t"><span>🔭</span>Projeções</span><span class="mut">cenários e datas ›</span></div></section>
  </div></div>`;
  tela.querySelector('#irProj').addEventListener('click', () => (location.hash = 'projecoes'));
  requestAnimationFrame(() => tela.querySelectorAll('.trilho i').forEach(i => (i.style.width = i.dataset.w + '%')));
};


// ---------- projeções ----------
const CEN = {
  cons: { nome: 'Conservador', ipca: 5, selic: 9, rfReal: 4.5, dolar: 3, ext: 5, fiiReal: -1, ajuste: -3, tetoG: 9, longo: 1 },
  base: { nome: 'Base', ipca: 4, selic: 10, rfReal: 6, dolar: 4, ext: 7, fiiReal: 0, ajuste: 0, tetoG: 12, longo: 2 },
  otim: { nome: 'Otimista', ipca: 3.5, selic: 10.5, rfReal: 7, dolar: 5, ext: 9, fiiReal: 1, ajuste: 2, tetoG: 15, longo: 3 },
};
const HIP = [['ipca', 'Inflação (IPCA) % a.a.'], ['selic', 'Selic % a.a.'], ['rfReal', 'Renda fixa nova: IPCA + %'], ['dolar', 'Dólar % a.a.'], ['ext', 'Exterior em US$ % a.a.'], ['fiiReal', 'Cota dos FIIs acima do IPCA %'], ['ajuste', 'Ajuste no crescimento das empresas (p.p.)'], ['tetoG', 'Teto de crescimento das empresas %'], ['longo', 'Crescimento no longo prazo: IPCA + %']];
const PJ0 = { cen: 'base', aporte: 25000, reaj: 0, reinv: true, dest: 'alvo', mult: false, multAnos: 5, idade: 65, real: true, meu: null, emp: {} };
let PJ = { ...PJ0 };
const lePJ = () => { try { PJ = { ...PJ0, ...JSON.parse(LS.getItem('proj') || '{}') }; } catch (_) {} if (!PJ.emp || typeof PJ.emp !== 'object') PJ.emp = {}; if (!CEN[PJ.cen] && PJ.cen !== 'meu') PJ.cen = 'base'; };
const gravaPJ = () => { try { LS.setItem('proj', JSON.stringify(PJ)); } catch (_) {} };
const hip = k => ({ ...(k === 'meu' ? { ...CEN.base, ...(PJ.meu || {}), nome: 'Meu' } : CEN[k]), aporte: PJ.aporte, reaj: PJ.reaj, reinv: PJ.reinv, mesmo: PJ.reinv && PJ.dest === 'mesmo', mult: !!PJ.mult, multAnos: Math.max(1, +PJ.multAnos || 5) });
const idadeEm = m => { const n = D.perfil?.nasc; return n ? +m.slice(0, 4) - +n.slice(0, 4) - (m.slice(5) < n.slice(5) ? 1 : 0) : null; };
// crescimento de cada empresa: ROE médio (CVM) × parcela do lucro que fica na empresa
function empProj(t, H) {
  const x = indic(t), m = D.mercado?.acoes?.[t], h = D.mercado?.hist?.[t];
  const preco = precoBRL(t) || 0, ipca = H.ipca / 100, gLong = (1 + ipca) * (1 + H.longo / 100) - 1;
  const nH = h?.roe ? Math.min(5, Object.keys(h.roe).length) : 0;
  let roe = null, fonte;
  if (x?.roeM > 0 && Object.values(h?.roe || {}).filter(r => r < 0).length < 2) { roe = x.roeM; fonte = `Retorno típico de ${Object.keys(h?.roe || {}).length} anos (mediana, CVM)`; }
  else if (h?.roeMedio > 0) { roe = h.roeMedio; fonte = `ROE médio de ${nH} anos (CVM)`; }
  else if ((x?.roe ?? m?.roe) > 0) { roe = x?.roe ?? m.roe; fonte = 'ROE atual (sem histórico na CVM)'; }
  let payout = x?.payout ?? (m?.dy > 0 && m?.pl > 0 ? m.dy * m.pl : null); const semPay = payout == null;
  payout = semPay ? 0.5 : Math.max(0, Math.min(1, payout));
  const lpa = (x?.lpa ?? m?.lpa) > 0 ? (x?.lpa ?? m.lpa) : null;
  const payG = x?.payHist ?? payout; // parte distribuída típica dos últimos 5 anos, a mesma da Análise
  const man = PJ.emp[t]; let g, bruto = null;
  if (man != null && isFinite(man)) { g = man / 100; fonte = 'Definido por você'; }
  else {
    if (roe != null) bruto = Math.min(roe > 0.4 ? 0.05 : 0.12, roe * (1 - payG));
    else if (x?.cagrLucro != null) { bruto = x.cagrLucro; fonte = 'Crescimento do lucro (planilha)'; }
    else { bruto = gLong - H.ajuste / 100; fonte = 'Sem dados: longo prazo'; }
    g = Math.max(-0.05, Math.min(H.tetoG / 100, bruto + H.ajuste / 100));
  }
  const dy = m?.dy ?? x?.dyAtual ?? 0;
  const dpa0 = lpa ? lpa * payout : preco * dy;
  const plH = lpa && preco ? preco / lpa : null, hp = D.mercado?.hist?.[t], pm = hp?.plMedio > 0 ? { medio: hp.plMedio, pl: hp.pl } : null, plMed = pm?.medio > 0 ? pm.medio : x?.plMedio > 0 ? x.plMedio : null;
  const plRef = pm && hp.plAtual > 0 ? hp.plAtual : plH; // com histórico da CVM/B3, compara pelo mesmo método (lucro do último balanço anual)
  const rM = H.mult && plRef > 0 && plMed ? Math.max(0.4, Math.min(2.5, plMed / plRef)) : 1;
  // lucro: parte do último balanço anual e caminha até o meio do caminho entre ele e o lucro normal (mesma estimativa da Análise), no prazo da volta à média
  const lpaIni = x?.refAno && x.lpaUlt > 0 ? x.lpaUlt : lpa, nPrej = Object.values(h?.lucro || {}).filter(v => v < 0).length, rL = man == null && nPrej < 2 && x?.refAno && x.lpaUlt > 0 && x.lpaRef > 0 && x.lpaN > 0 ? Math.max(0.8, Math.min(1.3, x.lpaMeio / x.lpaUlt)) : 1;
  return { t, roe, payout, payG, semPay, lpa: lpaIni, rL, refAno: x?.refAno || null, lpaN: x?.lpaN ?? null, preco, plMed, plFonte: pm?.medio > 0 ? 'média de ' + Object.keys(pm.pl).length + ' anos' : plMed ? 'média da planilha' : null, plAnos: pm?.pl || null, rM, nM: H.multAnos, plRef, plRefAno: pm && hp.plAtual > 0 ? hp.plAtualAno : null, pl: plH, g, bruto, gLong, dpa0, fonte, manual: man != null && isFinite(man), anos: h?.roe || null };
}
const gAno = (e, k) => (k <= 5 ? e.g : k >= 15 ? e.gLong : e.g + ((e.gLong - e.g) * (k - 5)) / 10);
const fatG = (e, anos) => { let f = 1; for (let k = 1; k <= anos; k++) f *= 1 + gAno(e, k); return f * Math.pow(e.rL, Math.min(anos, e.nM) / e.nM); };
const fatP = (e, anos) => fatG(e, anos) * Math.pow(e.rM, Math.min(anos, e.nM) / e.nM); // preço: lucro × caminho do P/L até a média
function simula(H, c, meses) {
  const mm = r => Math.pow(1 + r, 1 / 12) - 1;
  const ipca = H.ipca / 100, selic = H.selic / 100, DYX = 0.015;
  const esp = new Map(fiisEsperados().map(x => [x.t, x.u]));
  const ac = c.itens.filter(i => i.cat === 'acoes' && i.qtd > 0).map(i => { const e = empProj(i.id, H); return { e, q: i.qtd, p: e.preco, d: e.dpa0 }; });
  const fi = c.itens.filter(i => i.cat === 'fiis' && i.qtd > 0).map(i => { const p = i.valor / i.qtd, u = esp.get(i.id), dy = D.mercado?.fiis?.[i.id]?.dy; return { q: i.qtd, p, y: u > 0 && p > 0 ? (u * 12) / p : dy > 0 ? dy : 0.09 }; });
  let cambio = D.cotacoes.usdbrl || 5.5;
  const ex = c.itens.filter(i => i.cat === 'exterior' && i.valor > 0).map(i => ({ usd: i.valor / cambio }));
  let rf = c.itens.filter(i => i.cat === 'rf' && i.valor > 0).map(i => { const r = i.rf, tx = r.taxa;
    const a = r.indexador === 'IPCA' ? (1 + ipca) * (1 + (tx ?? 0.06)) - 1 : r.indexador === 'SELIC' ? selic : r.indexador === 'CDI' ? (tx > 0.3 ? selic * tx : selic + (tx || 0)) : tx ?? selic;
    return { v: i.valor, k: mm(a) * (r.ir > 0 ? 0.85 : 1), venc: (r.vencimento || '9999-12').slice(0, 7) }; });
  let pool = c.cats.caixa?.valor || 0; const kPool = mm((1 + ipca) * (1 + H.rfReal / 100) - 1) * 0.85;
  const A = D.alocacaoAlvo || {}, alvo = { rf: (A.rendaFixa?.[1] ?? 0.4) + (A.caixa?.[1] || 0), acoes: A.acoes?.[1] ?? 0.3, fiis: A.fiis?.[1] ?? 0.2, exterior: A.exterior?.[1] ?? 0.1 };
  if (!ac.length) alvo.acoes = 0; if (!fi.length) alvo.fiis = 0; if (!ex.length) alvo.exterior = 0;
  const sw = alvo.rf + alvo.acoes + alvo.fiis + alvo.exterior || 1; for (const k in alvo) alvo[k] /= sw;
  const kFii = mm((1 + ipca) * (1 + H.fiiReal / 100) - 1), kExt = mm(H.ext / 100 - DYX), kFx = mm(H.dolar / 100);
  const soma = () => ({ rf: rf.reduce((s, r) => s + r.v, pool), acoes: ac.reduce((s, a) => s + a.q * a.p, 0), fiis: fi.reduce((s, f) => s + f.q * f.p, 0), exterior: ex.reduce((s, e) => s + e.usd, 0) * cambio });
  const M = [], provs = []; let mes = MES_ATUAL, apAc = 0;
  for (let n = 1; n <= meses; n++) {
    mes = addMes(mes, 1); const k = Math.ceil(n / 12); const pv = { acoes: 0, fiis: 0, eua: 0 };
    for (const a of ac) { const f = Math.pow(1 + gAno(a.e, k), 1 / 12) * (n <= a.e.nM * 12 ? Math.pow(a.e.rL, 1 / (a.e.nM * 12)) : 1); a.p *= f * (n <= a.e.nM * 12 ? Math.pow(a.e.rM, 1 / (a.e.nM * 12)) : 1); a.d *= f; const v = (a.q * a.d) / 12; pv.acoes += v; if (H.mesmo && a.p > 0) a.q += v / a.p; }
    for (const f of fi) { f.p *= 1 + kFii; const v = (f.q * f.p * f.y) / 12; pv.fiis += v; if (H.mesmo) f.q += v / f.p; }
    cambio *= 1 + kFx; for (const e of ex) { e.usd *= 1 + kExt; const v = (e.usd * DYX) / 12; pv.eua += v * cambio; if (H.mesmo) e.usd += v; }
    for (const r of rf) r.v *= 1 + r.k;
    pool *= 1 + kPool; rf = rf.filter(r => (r.venc <= mes ? ((pool += r.v), false) : true));
    const prov = pv.acoes + pv.fiis + pv.eua;
    const ap = H.aporte * Math.pow((1 + ipca) * (1 + H.reaj / 100), k - 1); apAc += ap;
    const novo = ap + (H.reinv && !H.mesmo ? prov : 0);
    const S = soma(), tot = S.rf + S.acoes + S.fiis + S.exterior + novo;
    const falta = {}; let sf = 0; for (const c2 in alvo) { falta[c2] = Math.max(0, alvo[c2] * tot - S[c2]); sf += falta[c2]; }
    const parte = c2 => (sf > 0 ? falta[c2] / sf : alvo[c2]) * novo;
    pool += parte('rf');
    let x = parte('acoes'); if (x > 0 && S.acoes > 0) for (const a of ac) a.q += ((x * (a.q * a.p)) / S.acoes) / a.p;
    x = parte('fiis'); if (x > 0 && S.fiis > 0) for (const f of fi) f.q += ((x * (f.q * f.p)) / S.fiis) / f.p;
    x = parte('exterior'); if (x > 0 && S.exterior > 0) for (const e of ex) e.usd *= 1 + x / S.exterior;
    provs.push(pv); const ult = provs.slice(-12), falt = 12 - ult.length;
    const med = kk => (ult.reduce((s, p) => s + p[kk], 0) + falt * provs[0][kk]) / 12;
    const F = soma();
    M.push({ mes, n, defl: Math.pow(1 + ipca, n / 12), patr: F.rf + F.acoes + F.fiis + F.exterior, cls: F, prov: med('acoes') + med('fiis') + med('eua'), pc: { acoes: med('acoes'), fiis: med('fiis'), eua: med('eua') }, ap, apAc });
  }
  return M;
}
const quando = (M, campo, alvo) => M.find(x => x[campo] / x.defl >= alvo) || null;
let pjAba = 'patr', pjTodos = false;
V.projecoes = () => {
  lePJ();
  const T = trilhas(), c = carteira(), nasc = D.perfil?.nasc;
  const idHoje = idadeEm(MES_ATUAL) ?? 39;
  const mesesAte = id => Math.max(12, (id - idHoje) * 12 - (nasc ? ((+MES_ATUAL.slice(5) - +nasc.slice(5) + 12) % 12) : 0));
  const LIM = mesesAte(100);
  const H = hip(PJ.cen), Mx = simula(H, c, LIM);
  const S3 = { cons: PJ.cen === 'cons' ? Mx : simula(hip('cons'), c, LIM), base: PJ.cen === 'base' ? Mx : simula(hip('base'), c, LIM), otim: PJ.cen === 'otim' ? Mx : simula(hip('otim'), c, LIM) };
  const nAlvo = Math.min(LIM, mesesAte(PJ.idade)), fim = Mx[nAlvo - 1];
  const dv = (v, x) => (PJ.real ? v / x.defl : v);
  const un = PJ.real ? 'em valores de hoje' : 'em valores da época';
  const anos = []; let ant = { patr: c.investido, apAc: 0 };
  Mx.slice(0, nAlvo).forEach((x, i) => { if (x.mes.endsWith('-12') || i === nAlvo - 1) { const a = +x.mes.slice(0, 4); anos.push({ ...x, ano: a, id: idadeEm(x.mes), apAno: x.apAc - ant.apAc, rend: x.patr - ant.patr - (x.apAc - ant.apAc) }); ant = x; } });
  const serieP = [{ mes: MES_ATUAL.slice(0, 4) + '-06', rot: 'Hoje', valor: c.investido, hoje: true }, ...anos.map(x => ({ mes: x.ano + (x.ano % 5 === 0 ? '-01' : '-06'), rot: String(x.ano), valor: dv(x.patr, x), x }))];
  const serieR = anos.map(x => ({ rot: String(x.ano), acoes: dv(x.pc.acoes, x), fiis: dv(x.pc.fiis, x), eua: dv(x.pc.eua, x), x }));
  const E = escada(pjAba === 'patr' ? ESC_PATR : ESC_RENDA, pjAba === 'patr' ? T.patr : T.renda), campo = pjAba === 'patr' ? 'patr' : 'prov';
  let deg = E.d.slice(E.i + 1).map(d => ({ d, q: quando(Mx, campo, d.v) })); const corte = deg.findIndex(o => !o.q); if (corte >= 0) deg = deg.slice(0, corte + 1);
  if (!pjTodos) { let u = 0; deg = deg.filter(o => (o.d.v >= u * 1.15 || !o.q ? ((u = o.d.v), true) : false)).slice(0, 8); }
  const dist = m => { const k = (+m.slice(0, 4) - +MES_ATUAL.slice(0, 4)) * 12 + (+m.slice(5) - +MES_ATUAL.slice(5)); return k < 12 ? `em ${k} ${k === 1 ? 'mês' : 'meses'}` : `em ${Math.floor(k / 12)} ${k < 24 ? 'ano' : 'anos'}${k % 12 ? ' e ' + (k % 12) + ' m' : ''}`; };
  const marcos = [...[5e6, 1e7, 2e7, 5e7, 1e8].filter(v => v > T.patr).slice(0, 4).map(v => ['patr', v, '🏛️ R$ ' + curto(v)]), ...[20e3, 30e3, 50e3, 100e3, 200e3, 500e3].filter(v => v > T.renda).slice(0, 4).map(v => ['prov', v, '💰 ' + curto(v) + '/mês']), ...(T.desp > 0 && T.renda < T.desp ? [['prov', T.desp, '🏖️ Proventos pagam a despesa']] : [])];
  const cel = (M, cp, v) => { const q = quando(M, cp, v); return q ? `<span class="num"><b>${q.mes.slice(0, 4)}</b><small>${idadeEm(q.mes)} anos</small></span>` : '<span class="num mut"><b>—</b><small>100+</small></span>'; };
  const emps = c.itens.filter(i => i.cat === 'acoes' && i.qtd > 0).map(i => ({ i, e: empProj(i.id, H) })).sort((a, b) => b.i.valor - a.i.valor);
  const dyE = e => (e.preco > 0 ? e.dpa0 / e.preco : 0), gM = e => Math.pow(e.rM, 1 / e.nM) - 1, gL = e => Math.pow(e.rL, 1 / e.nM) - 1, gV = e => (1 + e.g) * (1 + gL(e)) * (1 + gM(e)) / (PJ.real ? 1 + H.ipca / 100 : 1) - 1, rotInf = PJ.real ? 'acima da inflação' : 'com a inflação';
  const dfl = n => (PJ.real ? Math.pow(1 + H.ipca / 100, n) : 1);
  const pct1 = v => (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + pct1(Math.abs(v));
  const nv = v => String(v).replace('.', ',');
  tela.innerHTML = `
  <div class="seg" id="pjCen" style="margin-bottom:8px">${['cons', 'base', 'otim', 'meu'].map(k => `<button data-k="${k}" class="${PJ.cen === k ? 'on' : ''}">${k === 'meu' ? 'Meu' : CEN[k].nome}</button>`).join('')}</div>
  <div class="abas" id="pjReal" style="margin-bottom:12px"><button data-k="1" class="${PJ.real ? 'on' : ''}">Em valores de hoje</button><button data-k="0" class="${PJ.real ? '' : 'on'}">Em valores da época</button></div>
  <div class="duo">
    <div class="destaque"><div class="rot">Patrimônio aos ${PJ.idade}</div><div class="v num">${fGr(dv(fim.patr, fim))}</div><div class="s mut num">hoje ${fGr(c.investido)}</div></div>
    <div class="destaque"><div class="rot">Proventos/mês aos ${PJ.idade}</div><div class="v num">${fGr(dv(fim.prov, fim))}</div><div class="s mut num">hoje ${fGr(T.renda)}</div></div>
  </div>
  <section class="card"><details class="rec" id="pjHip"${PJ.hipAberta ? ' open' : ''}><summary><h2>Hipóteses <span>toque para editar</span></h2></summary>
    <div class="form pjf" style="padding:0">
      <div class="g2"><label>Aporte mensal R$<input data-p="aporte" inputmode="decimal" value="${N(PJ.aporte)}"></label><label>Aporte cresce acima do IPCA %<input data-p="reaj" inputmode="decimal" value="${nv(PJ.reaj)}"></label></div>
      <div class="g2"><label>Projetar até a idade<input data-p="idade" inputmode="numeric" value="${PJ.idade}"></label></div>
      <label>Preço das ações<div class="seg" id="pjMu"><button type="button" data-k="0" class="${PJ.mult ? '' : 'on'}">P/L de hoje mantido</button><button type="button" data-k="1" class="${PJ.mult ? 'on' : ''}">Volta ao P/L médio</button></div></label>
      ${PJ.mult ? `<div class="g2"><label>Prazo da volta (anos)<input data-p="multAnos" inputmode="numeric" value="${PJ.multAnos}"></label><span class="mut" style="font-size:12px;align-self:center">${emps.filter(o => o.e.plMed && o.e.plRef).length} de ${emps.length} empresas têm P/L médio</span></div>` : ''}
      <label>Proventos: reinvestir em<div class="seg" id="pjRe">${[['alvo', 'Alocação'], ['mesmo', 'Mesmo ativo'], ['nao', 'Gastar']].map(([k, n]) => `<button type="button" data-k="${k}" class="${(PJ.reinv ? PJ.dest : 'nao') === k ? 'on' : ''}">${n}</button>`).join('')}</div></label>
      <div class="rot" style="margin-top:6px">Cenário ${esc(H.nome)}${PJ.cen === 'meu' ? '' : ' · ao editar, vira o seu'}</div>
      <div class="g2">${HIP.map(([k, r]) => `<label>${r}<input data-h="${k}" inputmode="decimal" value="${nv(H[k])}"></label>`).join('')}</div>
      ${PJ.cen === 'meu' ? '<button class="mini" id="pjZera" type="button">Voltar o meu cenário ao Base</button>' : ''}
    </div></details>
    <div class="l2 mut num" id="pjRes" style="flex-wrap:wrap;gap:2px 10px;white-space:normal;font-size:12.5px;margin-top:6px"><span>Aporte ${fGr(PJ.aporte)} por mês · IPCA ${nv(H.ipca)}%</span><span>${PJ.mult ? 'P/L volta à média em ' + PJ.multAnos + ' anos' : 'P/L de hoje mantido'}</span><span>Proventos: ${!PJ.reinv ? 'gastos' : PJ.dest === 'mesmo' ? 'reinvestidos no mesmo ativo' : 'reinvestidos na alocação'}</span></div>
  </section>
  <section class="card"><h2>Patrimônio até ${fim.mes.slice(0, 4)} <span>${un}</span></h2><div class="fig" id="gPJ"></div></section>
  <section class="card"><h2>Proventos por mês <span>${un}</span></h2><div class="fig" id="gPR"></div>
    <div class="leg">${[['acoes', 'Ações'], ['fiis', 'FIIs'], ['eua', 'Exterior']].map(([k, n]) => `<span><i style="background:${COR_RENDA[k]}"></i>${n}</span>`).join('')}</div></section>
  <section class="card"><h2>Quando chego lá <span>cenário ${esc(H.nome.toLowerCase())}</span></h2>
    <div class="abas" id="pjAba"><button data-k="patr" class="${pjAba === 'patr' ? 'on' : ''}">Patrimônio</button><button data-k="renda" class="${pjAba === 'renda' ? 'on' : ''}">Proventos</button></div>
    <ul class="lista esc" style="margin-top:8px">${deg.map(o => `<li class="fixo falta"><span class="n">○ ${esc(o.d.nome)}</span><span class="v num">${o.q ? mBR(o.q.mes) : 'depois dos 100'}</span><span class="d num">${fGr(o.d.v)}${pjAba === 'renda' ? ' por mês' : ''}${o.q ? ` · aos ${idadeEm(o.q.mes)}` : ''}</span><span class="p mut num">${o.q ? dist(o.q.mes) : ''}</span></li>`).join('') || '<li class="fixo"><span class="n">Topo da escada</span></li>'}</ul>
    <button class="mini" id="pjMais" style="margin-top:8px">${pjTodos ? 'Mostrar só os principais' : 'Ver todos os degraus'}</button>
    <p class="vazio" style="margin-top:8px;font-size:11.5px">Os degraus estão em dinheiro de hoje; a comparação já desconta a inflação.</p></section>
  ${marcos.length ? `<section class="card"><h2>Nos três cenários <span>ano e idade</span></h2>
    <div class="tri cab"><span></span><span>Conserv.</span><span>Base</span><span>Otimista</span></div>
    ${marcos.map(([cp, v, r]) => `<div class="tri"><span>${r}</span>${cel(S3.cons, cp, v)}${cel(S3.base, cp, v)}${cel(S3.otim, cp, v)}</div>`).join('')}</section>` : ''}
  ${emps.length ? `<section class="card"><h2>Empresas <span>lucro, preço e proventos</span></h2>
    <div class="colh"><span>Valorização + proventos</span><span>Ao ano, ${rotInf}</span></div>
    <ul class="lista">${emps.map(({ i, e }) => { const d0 = i.qtd * e.dpa0, d10 = (d0 * fatG(e, 10)) / dfl(10); return `<li data-e="${esc(i.id)}"><span class="n">${CAT.acoes.emoji} ${esc(i.id)}${e.manual ? '<small>manual</small>' : ''}</span><span class="v num ${sinal(gV(e) + dyE(e))}">${sg(gV(e) + dyE(e))}</span><span class="d num">${sg(gV(e))} val. · ${pct1(dyE(e))} prov.</span><span class="p mut num">${d0 > 0 ? `${fGr(d0)} → ${fGr(d10).replace('R$ ', '')}` : 'sem proventos'}</span></li>`; }).join('')}</ul>
    <p class="vazio" style="margin-top:8px;font-size:11.5px">Valores por ano da posição de hoje; à direita, os proventos de hoje → daqui a 10 anos. Toque numa empresa para ver ano a ano ou definir o seu crescimento.</p></section>` : ''}
  <section class="card"><details class="rec"><summary><h2>Como é calculado</h2></summary><div class="notas">
    <p><b>Inflação.</b> O ROE é medido em reais correntes, então o crescimento de cada empresa já inclui a inflação. Em "valores de hoje" a tela desconta o IPCA do cenário dos valores e dos percentuais; em "valores da época" mostra tudo cheio.</p>
    <p><b>Ações.</b> Mesmo método da Análise. O lucro por ação parte do último balanço anual e cresce pelo retorno típico da empresa (mediana de até 10 anos, balanços na CVM) vezes a parte do lucro que ela não distribui. Se esse lucro está fora do patamar da empresa (o valor do meio entre o último ano, o lucro típico dos últimos 5 anos e o lucro normal), ele caminha até lá em 5 anos (ou no prazo da volta à média), e preço e proventos acompanham; o ajuste é limitado a 30% para cima e 20% para baixo, e não vale para empresa com dois ou mais anos de prejuízo. Vale cheio por 5 anos e depois converge, até o 15º ano, para o crescimento de longo prazo. O preço acompanha o lucro (P/L de hoje mantido) e o provento é o lucro vezes o payout.</p>
    <p><b>Volta ao P/L médio (opcional).</b> O P/L de cada ação caminha do nível de hoje até a mediana dos últimos anos no prazo escolhido e depois fica nela. O P/L de cada ano é o preço de dezembro (ajustado por desdobramentos) vezes o número de ações de hoje, dividido pelo lucro do ano na CVM. A mudança é limitada a 2,5 vezes para cima e 0,4 para baixo. Só o preço muda; os proventos seguem o lucro.</p>
    <p><b>FIIs.</b> Rendimento atual por cota mantido como percentual do preço; a cota acompanha a inflação mais o ajuste do cenário.</p>
    <p><b>Renda fixa.</b> Cada título rende a taxa contratada até o vencimento (IR de 15% sobre o ganho, exceto isentos). No vencimento o dinheiro é reaplicado em IPCA + a taxa do cenário. Debênture sem taxa cadastrada entra como IPCA + 6%.</p>
    <p><b>Exterior.</b> Retorno em dólar do cenário (1,5% dele em dividendos) e variação do dólar.</p>
    <p><b>Aportes.</b> O aporte mensal é corrigido pela inflação a cada ano. Aportes vão para a classe mais abaixo do ideal da sua alocação, comprando os mesmos ativos de hoje. Proventos reinvestidos seguem o mesmo caminho ou, se você escolher, compram mais do próprio ativo que pagou.</p>
    <p><b>Limites.</b> Projeção não é previsão: não há crises, cortes de dividendos nem troca de ativos. Proventos sem imposto. Empresas sem histórico na CVM usam o ROE atual, e isso aparece no detalhe de cada uma.</p></div></details></section>`;
  linha(tela.querySelector('#gPJ'), serieP, (d, a) => d.hoje ? [['Hoje', R(d.valor)], ['Idade', idHoje + ' anos']] : [[`${d.x.ano} · ${d.x.id} anos`, fGr(d.valor)], ['Aportes no ano', fI.format(dv(d.x.apAno, d.x))], ['Rendeu no ano', fI.format(dv(d.x.rend, d.x))]]);
  barras(tela.querySelector('#gPR'), serieR, ['acoes', 'fiis', 'eua'], d => [[`${d.x.ano} · ${d.x.id} anos`, 'R$ ' + fI.format(d.acoes + d.fiis + d.eua)], ['Ações', fI.format(d.acoes)], ['FIIs', fI.format(d.fiis)], ['Exterior', fI.format(d.eua)]]);
  const re = () => { const y = scrollY; V.projecoes(); scrollTo(0, y); };
  const num = x => parseFloat(String(x).replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  tela.querySelectorAll('#pjCen button').forEach(b => b.addEventListener('click', () => { PJ.cen = b.dataset.k; if (PJ.cen === 'meu' && !PJ.meu) { PJ.meu = {}; PJ.hipAberta = true; } gravaPJ(); re(); }));
  tela.querySelectorAll('#pjReal button').forEach(b => b.addEventListener('click', () => { PJ.real = b.dataset.k === '1'; gravaPJ(); re(); }));
  tela.querySelectorAll('#pjRe button').forEach(b => b.addEventListener('click', () => { PJ.reinv = b.dataset.k !== 'nao'; if (PJ.reinv) PJ.dest = b.dataset.k; gravaPJ(); re(); }));
  tela.querySelectorAll('#pjMu button').forEach(b => b.addEventListener('click', () => { PJ.mult = b.dataset.k === '1'; gravaPJ(); re(); }));
  tela.querySelectorAll('#pjAba button').forEach(b => b.addEventListener('click', () => { pjAba = b.dataset.k; re(); }));
  tela.querySelector('#pjMais').addEventListener('click', () => { pjTodos = !pjTodos; re(); });
  tela.querySelector('#pjHip').addEventListener('toggle', e => { PJ.hipAberta = e.target.open; gravaPJ(); });
  tela.querySelector('#pjZera')?.addEventListener('click', () => { PJ.meu = {}; gravaPJ(); re(); });
  tela.querySelectorAll('input[data-p]').forEach(i => i.addEventListener('change', () => { const v = num(i.value), k = i.dataset.p; const ok = k === 'aporte' ? v >= 0 && v < 1e7 : k === 'multAnos' ? v >= 1 && v <= 20 : k === 'idade' ? v > idHoje && v <= 100 : v >= -20 && v <= 30; if (!isFinite(v) || !ok) { toast('Valor fora do intervalo'); re(); return; } PJ[k] = k === 'idade' || k === 'multAnos' ? Math.round(v) : v; gravaPJ(); re(); }));
  tela.querySelectorAll('input[data-h]').forEach(i => i.addEventListener('change', () => { const v = num(i.value); if (!isFinite(v) || v < -20 || v > 40) { toast('Valor fora do intervalo'); re(); return; } const b = {}; for (const [k] of HIP) b[k] = H[k]; b[i.dataset.h] = v; PJ.meu = b; PJ.cen = 'meu'; gravaPJ(); re(); }));
  tela.querySelectorAll('li[data-e]').forEach(li => li.addEventListener('click', () => {
    const t = li.dataset.e, { i, e } = emps.find(o => o.i.id === t);
    const lin = n => { const f = fatG(e, n) / dfl(n); return `<div class="g4"><span>${n ? n + (n === 1 ? ' ano' : ' anos') : 'Hoje'}</span><span class="num">${e.lpa ? N(e.lpa * f) : '—'}</span><span class="num">${N((e.preco * fatP(e, n)) / dfl(n))}</span><span class="num">${N(i.qtd * e.dpa0 * f)}</span></div>`; };
    dlg.innerHTML = `<form class="form" id="fE" method="dialog"><h3>${esc(t)} <small class="mut" style="font-weight:500;font-size:13px">${un}</small></h3>
      <div class="g4 rot"><span></span><span>Lucro</span><span>Preço</span><span>Proventos</span></div>${[0, 1, 5, 10, 20].map(lin).join('')}
      <div class="notas"><p><b>Retorno esperado ${pct1(gV(e) + dyE(e))} ao ano, ${rotInf}</b>: ${sg(gV(e))} de valorização da ação mais ${pct1(dyE(e))} de proventos sobre o preço de hoje.${PJ.real ? ` Com a inflação de ${nv(H.ipca)}%, a valorização é de ${pct1((1 + e.g) * (1 + gL(e)) * (1 + gM(e)) - 1)} ao ano.` : ''}</p>${e.rL !== 1 ? `<p>O lucro de ${e.refAno} está ${e.rL > 1 ? 'abaixo' : 'acima'} do patamar da empresa (o valor do meio entre o último ano, o lucro recente de 5 anos e o normal): a volta a esse patamar ${e.rL > 1 ? 'soma' : 'tira'} ${pct1(Math.abs(gL(e)))} ao ano no lucro, no preço e nos proventos durante ${e.nM} anos.</p>` : ''}<p>${e.plMed && e.plRef ? `P/L hoje ${N(e.plRef)}${e.plRefAno ? ' (preço de agora sobre o lucro de ' + e.plRefAno + ')' : ''}, ${e.plFonte} ${N(e.plMed)}${e.plAnos ? ' (' + Object.entries(e.plAnos).map(([a, v]) => `${a}: ${N(v)}`).join(', ') + ')' : ''}. ${H.mult ? `A volta à média ${e.rM >= 1 ? 'soma' : 'tira'} ${pct1(Math.abs(gM(e)))} ao ano no preço durante ${e.nM} anos.` : 'A volta à média está desligada nas hipóteses.'}` : 'Sem P/L médio para esta empresa: o P/L de hoje é mantido.'}</p><p>${esc(e.fonte)}${e.roe != null && !e.manual ? `: ${pct1(e.roe)} × ${P0(1 - e.payG)} retido = ${pct1(e.bruto)}` : ''}${!e.manual && Math.abs(e.g - (e.bruto ?? e.g)) > 1e-9 ? `, ajustado para ${pct1(e.g)} pelo cenário` : ''}. Payout ${P0(e.payout)}${e.semPay ? ' (padrão, sem dado)' : ''}.${e.anos ? ' ROE por ano: ' + Object.entries(e.anos).map(([a, v]) => `${a} ${P0(v)}`).join(', ') + '.' : ''}</p></div>
      <label>Meu crescimento % a.a., com a inflação (vazio = automático)<input name="g" inputmode="decimal" value="${e.manual ? nv(PJ.emp[t]) : ''}" placeholder="${nv(Math.round(e.g * 1000) / 10)}"></label>
      <div class="erro" id="msg"></div><div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Salvar</button></div></form>`;
    dlg.querySelector('#cx').onclick = fechar;
    dlg.querySelector('#fE').onsubmit = ev => { ev.preventDefault(); const s = String(new FormData(ev.target).get('g')).trim(); const ant = PJ.emp[t];
      if (!s) delete PJ.emp[t]; else { const v = num(s); if (!isFinite(v) || v < -30 || v > 40) { dlg.querySelector('#msg').textContent = 'Use um percentual entre −30 e 40'; return; } PJ.emp[t] = v; }
      gravaPJ(); fechar(); re(); toast('Salvo', () => { if (ant == null) delete PJ.emp[t]; else PJ.emp[t] = ant; gravaPJ(); re(); }); };
    dlg.showModal();
  }));
};

// ---------- análise (indicadores e preço teto) ----------
const MEUS = { get: () => { try { return JSON.parse(LS.getItem('meus') || '{}'); } catch (_) { return {}; } }, set: v => { try { LS.setItem('meus', JSON.stringify(v)); } catch (_) {} } };
// dividendos por ação de cada ano (ano da data-com): de 2024 em diante vêm dos anúncios (acoeshist.json do robô), ajustados por desdobramentos e bonificações; antes disso valem os anos já conferidos da planilha
let DIVH = null, DIVH_P = null;
const divHist = () => (DIVH_P ||= Promise.all([fetch('acoeshist.json').then(r => (r.ok ? r.json() : null)).catch(() => null), cotHist()]).then(([a, c]) => { DIVH = { ev: a?.acoes || {}, aj: c?.aj || {} }; }));
function divAnosDe(t, plan) {
  const ev = DIVH?.ev?.[t]; if (!ev?.length) return { ...(plan || {}) };
  const aj = DIVH.aj[t] || [], bon = (D.mercado?.eventos || []).filter(e => e.tipo === 'BONIFICACAO' && e.t === t.slice(0, 4) && e.fator > 0 && e.fator < 100), s = {};
  for (const [com, , v] of ev) { let f = 1; for (const [d, k] of aj) if (com < d) f *= k; for (const b of bon) if (com <= b.com) f /= 1 + b.fator / 100; const a = com.slice(0, 4); s[a] = (s[a] || 0) + v * f; }
  let fp = 1; for (const [d, k] of aj) if (d > '2024-06-30') fp *= k; for (const b of bon) fp /= 1 + b.fator / 100; // a planilha já trazia os desdobramentos até meados de 2024
  const out = {}; for (const a of new Set([...Object.keys(plan || {}), ...Object.keys(s)])) { const v = a >= '2024' ? s[a] ?? plan?.[a] : plan?.[a] != null ? plan[a] * fp : s[a]; if (v > 0) out[a] = v; }
  return out;
}
function indic(t) {
  const meu = MEUS.get()[t] || {};
  const x = D.indicadores[t]; if (!x) return null;
  const m = D.mercado?.acoes?.[t];
  const preco = precoBRL(t) || m?.preco || x.preco || 0;
  const lpaPlan = x.lucroM && x.acoes ? (x.lucroM * 1e6 / x.acoes) * (x.unit || 1) : null;
  const lpaAuto = m?.lpa > 0 ? m.lpa : lpaPlan;
  const lpa = meu.lpa > 0 ? meu.lpa : lpaAuto;
  const payAuto = m?.dy > 0 && m?.pl > 0 ? m.dy * m.pl : null; const payout = payAuto ?? x.payout;
  const divAnos = divAnosDe(t, x.divAnos), divs = Object.keys(divAnos).filter(a => a < HOJE.slice(0, 4)).sort().slice(-3).map(a => divAnos[a]); const divMed = divs.length ? divs.reduce((a, b) => a + b, 0) / divs.length : null; // média dos 3 últimos anos fechados
  // lucro estimado para o ano que vem; lucro normal = retorno médio histórico (CVM) × patrimônio por ação
  const hh = D.mercado?.hist?.[t], roeM = (() => { const v = Object.keys(hh?.roe || {}).filter(a => hh.lucro?.[a]).map(a => hh.roe[a]).sort((a, b) => a - b), k = v.length; return k >= 3 && v.filter(r => r < 0).length < 2 ? (k % 2 ? v[(k - 1) / 2] : (v[k / 2 - 1] + v[k / 2]) / 2) : hh?.roeMedio10 ?? hh?.roeMedio ?? null; })(), /* retorno típico: mediana dos anos, para um ano fora da curva não pesar */ nAc0 = m?.patrimonio > 0 && m?.vpa > 0 ? m.patrimonio / m.vpa / 1e6 : null;
  const payAnos = {}; if (DIVH?.ev?.[t] && nAc0 && hh?.lucro) for (const a of Object.keys(hh.lucro).filter(a => hh.lucro[a] > 0 && a < HOJE.slice(0, 4)).sort().slice(-5)) payAnos[a] = Math.min(1.5, ((divAnos[a] || 0) * nAc0) / hh.lucro[a]);
  const pvs = Object.values(payAnos).sort((a, b) => a - b), payHist = pvs.length >= 3 ? Math.min(1, pvs.length % 2 ? pvs[(pvs.length - 1) / 2] : (pvs[pvs.length / 2 - 1] + pvs[pvs.length / 2]) / 2) : null;
  const payC = payHist ?? (payout != null ? Math.max(0, Math.min(1, payout)) : null);
  const gRet = roeM > 0 ? Math.min(roeM > 0.4 ? 0.05 : 0.12, roeM * (1 - (payC ?? 0.5))) : null, /* retorno acima de 40% sobre o patrimônio (empresa de pouco capital) não serve para medir crescimento: freio de 5% */ lpaN = roeM > 0 && m?.vpa > 0 ? roeM * m.vpa : null, nAc = m?.patrimonio > 0 && m?.vpa > 0 ? m.patrimonio / m.vpa / 1e6 : null;
  // ponto de partida: lucro do último balanço anual fechado (CVM, o mesmo das barras); sem ele, o lucro de 12 meses da fonte de cotações
  const anosL = hh?.lucro ? Object.keys(hh.lucro).filter(a => hh.lucro[a]).sort() : [], refAno = anosL.length ? anosL[anosL.length - 1] : null, lpaUlt = refAno && nAc ? hh.lucro[refAno] / nAc : null;
  // lucro recente: o lucro típico dos últimos 5 anos (mediana), com cada ano trazido ao nível do último pelo crescimento da empresa; um ano fora da curva, inclusive o último, não pesa
  const nRec = Math.min(5, anosL.length), gAj = Math.max(0, Math.min(0.1, gRet ?? 0)), rec = anosL.slice(-5).map(a => (hh.lucro[a] > 0 ? hh.lucro[a] * Math.pow(1 + gAj, refAno - a) : hh.lucro[a])).sort((a, b) => a - b);
  const lpaRef = lpaUlt == null ? lpaAuto ?? null : nRec >= 3 ? (nRec % 2 ? rec[(nRec - 1) / 2] : (rec[nRec / 2 - 1] + rec[nRec / 2]) / 2) / nAc : lpaUlt;
  // patamar do lucro: o valor do meio entre o último ano, o lucro recente (5 anos) e o lucro normal; a estimativa soma um ano de crescimento (retorno típico × parte do lucro que fica na empresa)
  const lpaMeio = !lpaN ? null : lpaUlt != null && lpaRef != null ? [Math.max(0, lpaUlt), Math.max(0, lpaRef), lpaN].sort((a, b) => a - b)[1] : lpaRef != null ? (Math.max(0, lpaRef) + lpaN) / 2 : lpaN, lpaProx = lpaMeio ? lpaMeio * (1 + gRet) : null;
  const lpaBase = meu.lpa > 0 ? meu.lpa : lpaProx ?? lpa;
  const tetoAuto = (lpaProx ?? lpaAuto) ? (lpaProx ?? lpaAuto) / x.exigencia : null; const teto = meu.teto > 0 ? meu.teto : lpaBase ? lpaBase / x.exigencia : null;
  const mcap = x.acoes && preco ? (x.acoes / (x.unit || 1)) * preco : null;
  return { ...x, divAnos, t, preco, lpa, teto, margem: teto && preco ? teto / preco - 1 : null, lpaP: lpa && preco ? lpa / preco : null,
    auto: !!m, roe: m?.roe ?? x.roe, dividaEbit: m?.dlEbit ?? x.dividaEbit ?? null, lpaPlan, dyAtual: m?.dy ?? null,
    pl: lpa && preco ? preco / lpa : null, pvp: m?.pvp ?? (mcap && x.plM ? mcap / (x.plM * 1e6) : null),
    meu, lpaAuto, tetoAuto, roeM, gRet, lpaN, lpaMeio, lpaProx, payC, payHist, payAnos, vpa: m?.vpa ?? null, nAc, lpaRef, lpaUlt, nRec, refAno: refAno && nAc ? refAno : null, lpaBase, baseP: lpaBase && preco ? lpaBase / preco : null, payout, payAuto: payAuto != null, dyProj: lpa && payout != null && preco ? (lpa * payout) / preco : null, bazin: divMed ? divMed / 0.06 : null, divMed };
}
// a estratégia em quatro perguntas: lucra sempre? o lucro cresce? o preço está atrativo? qual lucro esperar (lucro normal = retorno médio × patrimônio)?
function estrat(t) {
  const x = indic(t), m = D.mercado?.acoes?.[t], HI = D.mercado?.hist || {}, h = HI[t] || (/3[2-5]$/.test(t) ? HI[t.slice(0, 4) + '3'] : null); // recibo de ação estrangeira (BDR): usa os balanços da empresa de mesmo código
  const luc = { ...(h?.lucroSemPL || {}), ...(h?.lucro || {}) }; for (const a in luc) if (!luc[a]) delete luc[a]; /* lucro zerado na fonte = dado ausente */ const anos = Object.keys(luc).sort(), vs = anos.map(a => luc[a]), n = anos.length - 1;
  const prej = vs.filter(v => v < 0).length, quedas = vs.filter((v, i) => i && v < vs[i - 1]).length;
  const sit = anos.length < 3 ? 'sem' : prej === 0 ? 'ok' : prej === 1 && anos.length >= 4 ? 'obs' : 'fora';
  // tendência do período inteiro, resistente a um ano fora da curva: mediana do ritmo anual entre todos os pares de anos (Theil-Sen sobre o logaritmo do lucro)
  let cagr = null; if (vs.filter(v => v > 0).length >= 3) { const r = []; for (let i = 0; i < n; i++) for (let j = i + 1; j <= n; j++) if (vs[i] > 0 && vs[j] > 0) r.push(Math.log(vs[j] / vs[i]) / (anos[j] - anos[i])); r.sort((a, b) => a - b); const k = r.length; cagr = Math.exp(k % 2 ? r[(k - 1) / 2] : (r[k / 2 - 1] + r[k / 2]) / 2) - 1; }
  const altas = vs.filter((v, i) => i && v > vs[i - 1]).length;
  const nRoe = h?.roe ? (h.roeMedio10 ? Object.keys(h.roe).length : Math.min(5, Object.keys(h.roe).length)) : 0;
  return { t, x, anos, luc, vs, prej, quedas, altas, sit, cagr, nRoe, dy: m?.dy ?? null };
}
const SIT = { ok: '✓ Passa', obs: '● Observação', fora: '✕ Fora', sem: '? Sem histórico' };
// acompanhamento: ações que o usuário inclui (1) ou retira (0) da lista; as da planilha valem por padrão
const ACOMP = { get: () => { try { const o = JSON.parse(LS.getItem('acomp') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_) { return {}; } }, set: v => { try { LS.setItem('acomp', JSON.stringify(v)); } catch (_) {} } };
function aplicaAcomp() { const a = ACOMP.get(); for (const t in a) if (a[t] === 1 && !D.indicadores[t] && D.mercado?.acoes?.[t]) D.indicadores[t] = { exigencia: exigPad(), incluida: true }; }
function incluirAcomp() {
  const ja = new Set(Object.keys(D.indicadores).filter(t => ACOMP.get()[t] !== 0)), todas = Object.keys(D.mercado?.acoes || {}).filter(t => !ja.has(t)).map(t => ({ t, n: nomeAtivo(t) || '' , l: D.mercado.acoes[t].liq2m || 0 }));
  dlg.innerHTML = `<form class="form" method="dialog"><h3>Incluir ação</h3><label>Código ou nome<input id="acQ" autocomplete="off" autocapitalize="characters" placeholder="Ex.: WEGE3 ou Weg"></label><ul class="lista" id="acR"></ul><div class="acoes"><button type="button" class="no" id="cx">Fechar</button></div></form>`;
  const q = dlg.querySelector('#acQ'), r = dlg.querySelector('#acR');
  const lista = () => { const s = q.value.trim().toUpperCase(); const L = (s ? todas.filter(o => o.t.startsWith(s) || o.n.toUpperCase().includes(s)) : todas).sort((a, b) => (s && b.t.startsWith(s) ? 1 : 0) - (s && a.t.startsWith(s) ? 1 : 0) || b.l - a.l).slice(0, 8);
    r.innerHTML = L.length ? L.map(o => `<li data-t="${esc(o.t)}" role="button"><span class="n">📈 ${esc(o.t)}</span><span class="v mut" style="font-weight:500">incluir</span><span class="d">${esc(o.n)}</span><span class="p"></span></li>`).join('') : '<li class="fixo"><span class="d">Nenhuma ação encontrada com esse código ou nome.</span></li>'; };
  q.addEventListener('input', lista); lista();
  r.addEventListener('click', ev => { const li = ev.target.closest('li[data-t]'); if (!li) return; const t = li.dataset.t, a = ACOMP.get(), ant = a[t]; a[t] = 1; ACOMP.set(a); aplicaAcomp(); abaAnalise = 'acomp'; fechar(); mostrar();
    toast(t + ' incluída no acompanhamento', () => { const b = ACOMP.get(); if (ant == null) delete b[t]; else b[t] = ant; ACOMP.set(b); if (D.indicadores[t]?.incluida && ant !== 1) delete D.indicadores[t]; mostrar(); }); });
  dlg.querySelector('#cx').onclick = fechar; dlg.showModal(); q.focus();
}
function retirarAcomp(t) { const a = ACOMP.get(), ant = a[t]; a[t] = 0; ACOMP.set(a); location.hash = 'analise'; toast(t + ' retirada do acompanhamento', () => { const b = ACOMP.get(); if (ant == null) delete b[t]; else b[t] = ant; ACOMP.set(b); mostrar(); }); }
let abaAnalise = 'carteira';
V.analise = () => {
  const c = carteira(); const meus = new Set(c.itens.filter(i => i.cat === 'acoes').map(i => i.id));
  aplicaAcomp(); const ac = ACOMP.get();
  const todos = Object.keys(D.indicadores).map(indic).filter(x => x && (x.teto || ac[x.t] === 1 || meus.has(x.t))).map(x => ({ ...x, e: estrat(x.t) }));
  const ord = { ok: 0, obs: 1, sem: 2, fora: 3 };
  const lista = todos.filter(x => (abaAnalise === 'carteira' ? meus.has(x.t) : !meus.has(x.t) && ac[x.t] !== 0)).sort((a, b) => ord[a.e.sit] - ord[b.e.sit] || (b.margem ?? -9) - (a.margem ?? -9));
  const passam = lista.filter(x => x.e.sit === 'ok'), abaixo = lista.filter(x => x.margem > 0 && x.e.sit !== 'fora');
  tela.innerHTML = `
  <div class="duo">
    <div class="destaque"><div class="rot">Lucram sempre</div><div class="v">${passam.length} de ${lista.length}</div><div class="s mut">${abaAnalise === 'carteira' ? 'na carteira' : 'acompanhadas'}</div></div>
    <div class="destaque"><div class="rot">Abaixo do teto</div><div class="v">${abaixo.length} de ${lista.length}</div><div class="s mut">${abaixo[0] ? 'melhor: ' + esc(abaixo.slice().sort((a, b) => b.margem - a.margem)[0].t) : 'nenhuma agora'}</div></div>
  </div>
  <section class="card">
    <div class="abas" id="abA"><button data-a="carteira" class="${abaAnalise === 'carteira' ? 'on' : ''}">Carteira</button><button data-a="acomp" class="${abaAnalise !== 'carteira' ? 'on' : ''}">Acompanhamento</button></div>
    <ul class="lista">${lista.map(x => `<li data-id="${esc(x.t)}"><span class="n">📈 ${esc(x.t)}</span><span class="v num">${R(x.preco)}</span><span class="d num">${SIT[x.e.sit]}${x.e.anos.length ? ' · ' + (x.e.anos.length - x.e.prej) + ' de ' + x.e.anos.length + ' anos' : ''}<br>${x.teto ? `LPA/P ${x.meu.lpa > 0 ? 'meu' : x.lpaProx ? 'estimado' : '12 m'} ${P(x.baseP)}` : 'Sem lucro para o teto'}</span><span class="p num"><span class="${sinal(x.margem)}">${x.margem == null ? '' : x.margem > 0 ? 'margem ' + Ps(x.margem) : P(-x.margem) + ' acima'}</span>${x.teto ? `<br><span class="mut">${x.meu.teto > 0 ? 'meu teto' : x.meu.lpa > 0 ? 'meu teto' : 'teto'} ${R(x.teto)}</span>` : ''}</span></li>`).join('')}</ul>
    ${abaAnalise === 'carteira' ? '' : `<div class="bensAc"><button type="button" class="botao" id="acNovo">Incluir ação</button></div>`}
  </section>`;
  tela.querySelector('#acNovo')?.addEventListener('click', incluirAcomp);
  tela.querySelectorAll('#abA button').forEach(b => b.addEventListener('click', () => { abaAnalise = b.dataset.a; V.analise(); }));
  tela.querySelectorAll('li[data-id]').forEach(li => li.addEventListener('click', () => (location.hash = 'indicador-' + li.dataset.id)));
};
const baseEd = {};
V.indicador = t => {
  aplicaAcomp(); const x = indic(t); if (!x) { location.hash = 'analise'; return; }
  const ok = (v, bom, ruim, inv) => v == null ? '' : (inv ? (v <= bom ? 'pos' : v >= ruim ? 'neg' : '') : (v >= bom ? 'pos' : v <= ruim ? 'neg' : ''));
  const modoB = baseEd[t] || (x.meu.teto > 0 ? 'teto' : x.meu.lpa > 0 ? 'lpa' : 'auto');
  const linha = (n, v, cls = '') => `<div><span>${n}</span><span class="num ${cls}">${v}</span></div>`;
  const pct = v => (v == null ? '—' : P(v));
  const big = v => (v == null ? '—' : Math.abs(v) >= 1e9 ? 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi' : 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi'); const r2 = v => (v == null ? '—' : R(v)); const n2 = v => (v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  tela.innerHTML = `
  <div class="cab"><button class="voltar" id="volta">‹ Análise</button><span class="mut">${{ LL: 'Lucro líquido', LLA: 'Lucro líquido ajustado' }[x.criterio] || ''}</span></div>
  ${(() => { const e = estrat(t), mi = v => (Math.abs(v) >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: Math.abs(v) >= 10000 ? 1 : 2, maximumFractionDigits: Math.abs(v) >= 10000 ? 1 : 2 }) + ' bi' : 'R$ ' + Math.round(v).toLocaleString('pt-BR') + ' mi'), pa = (q, r, d, x2 = '') => `<div class="passo${x2 ? ' exp' : ''}"${x2 ? ' role="button" tabindex="0" aria-expanded="false"' : ''}><b>${q}</b><span>${r}</span><p>${d}</p>${x2}</div>`, na = e.anos.length, ex = P(x.exigencia).replace(',00', '');
    // quadradinhos ano a ano: toque abre o valor logo abaixo
    const tira = (its, leg, fmt, teto) => { if (!its.length) return ''; const col = `grid-template-columns:repeat(${Math.max(5, its.length)},1fr)`, mx = Math.min(teto || Infinity, Math.max(...its.map(i => Math.abs(i.v))) || 1), temNeg = its.some(i => i.v < 0);
      return `<div class="tira" style="${col}">${its.map(i => `<span class="${i.c}"><i>${i.s}</i><small>${i.a.slice(2)}</small></span>`).join('')}</div><div class="tiraG"><div><div class="tiraB${temNeg ? ' cn' : ''}" style="${col}">${its.map(i => `<span class="${i.v < 0 ? 'neg' : 'pos'}"><em>${fmt(i.v)}</em><b style="height:${Math.max(2, Math.round((Math.min(Math.abs(i.v), mx) / mx) * 38))}px"></b></span>`).join('')}</div><p>${leg}</p></div></div>`; };
    const mxL = Math.max(0, ...e.vs.map(Math.abs)), bi = mxL >= 1000, fL = v => { const u = bi ? v / 1000 : v, a = Math.abs(u); return (u < 0 ? '−' : '') + a.toLocaleString('pt-BR', { maximumFractionDigits: bi ? (a < 10 ? 2 : 1) : 0 }); };
    const t1 = tira(e.anos.map(a => ({ a, v: e.luc[a], s: e.luc[a] < 0 ? '✕' : '✓', c: e.luc[a] < 0 ? 'neg' : 'pos' })), `Lucro de cada ano, em R$ ${bi ? 'bilhões' : 'milhões'}`, fL);
    const t2 = tira(e.anos.slice(1).map((a, i) => { const v = e.vs[i + 1], v0 = e.vs[i], d = v0 > 0 ? Math.max(-1, Math.min(9.99, v / v0 - 1)) * 100 : v > v0 ? 100 : -100; return { a, v: d, s: v > v0 ? '▲' : v < v0 ? '▼' : '＝', c: v > v0 ? 'pos' : v < v0 ? 'neg' : '' }; }), 'Variação do lucro sobre o ano anterior, em %', v => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) > 300 ? '300+' : Math.round(Math.abs(v))), 100);
    const rb = x.meu.lpa > 0 ? 'Meu lucro' : x.lpaProx ? 'Lucro estimado ano que vem' : 'Lucro atual';
    return `<section class="card" id="cEst"><h2>${esc(t)} <span>Minha estratégia</span></h2>
    ${pa('1. Lucra sempre?', SIT[e.sit], na ? `${na - e.prej} de ${na} anos com lucro${e.prej ? ' · prejuízo em ' + e.anos.filter(a => e.luc[a] < 0).join(', ') : ''}` : 'Sem balanços na CVM', t1)}
    ${pa('2. O lucro cresce?', e.cagr == null ? '—' : `<span class="num ${sinal(e.cagr)}">${Ps(e.cagr)} ao ano</span>`, (na > 1 ? `Tendência de ${e.anos[0]} a ${e.anos[na - 1]} · subiu em ${e.altas} de ${na - 1} anos` : 'Sem histórico') + (e.dy > 0 ? ` · proventos ${P(e.dy)}` : ''), t2)}
    ${(() => { const tot = !!x.nAc, f = v => (tot ? mi(v * x.nAc) : r2(v)), rows = x.meu.lpa > 0 ? [[x.refAno ? 'Último ano (' + x.refAno + ')' : 'Hoje (12 meses)', x.lpaUlt ?? x.lpaRef, 0], ['Meu lucro', x.meu.lpa, 1]] : x.lpaProx ? (x.refAno ? [['Último ano (' + x.refAno + ')', x.lpaUlt, 0], [x.nRec >= 3 ? 'Recente (' + x.nRec + ' anos)' : 'Recente', x.lpaRef, 0], ['Normal (' + e.nRoe + ' anos)', x.lpaN, 0], ['Estimado', x.lpaProx, 1]] : [['Hoje (12 meses)', x.lpaRef, 0], ['Normal', x.lpaN, 0], ['Estimado', x.lpaProx, 1]]) : [['Hoje (12 meses)', x.lpa, 1]], vr = rows.filter(r => r[1] > 0), mxr = Math.max(...vr.map(r => r[1]), 1e-9);
      return pa('3. Quanto deve lucrar?', x.lpaBase ? `<span class="num">${f(x.lpaBase)}</span>` : '—', !x.lpaBase ? 'Sem lucro para estimar' : `${tot ? r2(x.lpaBase) + ' por ação · ' : ''}${x.meu.lpa > 0 ? 'lucro informado por você' : x.lpaProx ? 'estimativa para o ano que vem' : 'sem histórico: vale o lucro de 12 meses'}`,
        vr.length ? `<div class="tiraG"><div><div class="hb">${(() => { const auto = x.lpaProx && !(x.meu.lpa > 0), im = auto ? vr.findIndex(r => !r[2] && Math.abs(r[1] - x.lpaMeio) < 1e-9) : -1; return vr.map((r, k) => `${r[2] && auto && x.lpaMeio ? `<p class="hbS">${im >= 0 ? 'O do meio' : 'O meio do caminho'}: <b class="num">${f(x.lpaMeio)}</b> + ${P(x.gRet)} de crescimento em um ano</p>` : ''}<div class="${r[2] ? 'dest' : k === im ? 'meio' : ''}"><span>${r[0]}${k === im ? ' ◂' : ''}</span><i><b style="width:${Math.max(3, Math.round((r[1] / mxr) * 100))}%"></b></i><em class="num">${f(r[1])}</em></div>`).join(''); })()}</div>${x.lpaProx && !(x.meu.lpa > 0) ? `<p class="nt">${x.refAno && x.nRec >= 3 ? `Recente é o lucro típico dos últimos ${x.nRec} anos, já no nível de ${x.refAno}; um ano fora da curva não pesa. ` : ''}Normal é o retorno típico (${P(x.roeM)}) sobre o patrimônio de hoje. O estimado é ${x.refAno ? 'o valor do meio entre os três' : 'o meio do caminho entre os dois'}, mais um ano de crescimento: retorno típico vezes a parte do lucro que a empresa retém${x.payHist != null ? ` (${P0(1 - x.payHist)}, pelo que ela distribuiu nos últimos 5 anos)` : ''}.</p>` : ''}</div></div>` : ''); })()}
    ${(() => { if (x.baseP == null || !x.teto) return pa('4. O preço está atrativo?', '—', 'Sem lucro para comparar'); const exg = x.exigencia, esc2 = Math.max(0.3, x.baseP * 1.15, exg * 1.6), passa = x.baseP >= exg;
      return pa('4. O preço está atrativo?', `${passa ? '✓ Sim' : '✕ Ainda não'}`, `A cada R$ 100 em ações, a empresa lucra <b class="num">${R(x.baseP * 100)}</b> por ano. A tua régua pede <b class="num">${R(exg * 100)}</b>. Preço teto <b class="num">${r2(x.teto)}</b>.`,
        `<div class="tiraG"><div><div class="reg"><div class="regT"><b class="${passa ? 'ok' : ''}" style="width:${Math.min(100, (x.baseP / esc2) * 100).toFixed(1)}%"></b><u style="left:${((exg / esc2) * 100).toFixed(1)}%"></u></div><div class="regL"><span style="left:${Math.min(88, Math.max(12, (x.baseP / esc2) * 100)).toFixed(1)}%" class="v num">${P(x.baseP)}</span></div><div class="regL r"><span style="left:${((exg / esc2) * 100).toFixed(1)}%">régua ${ex}</span></div></div>
        <div class="tres"><div><small>Preço hoje</small><b class="num">${r2(x.preco)}</b></div><div><small>Preço teto</small><b class="num">${r2(x.teto)}</b></div><div><small>${x.margem > 0 ? 'Margem' : 'Acima do teto'}</small><b class="num ${sinal(x.margem)}">${x.margem > 0 ? Ps(x.margem) : P(-x.margem)}</b></div></div><p class="nt">Preço teto é o preço em que o lucro ${x.meu.lpa > 0 ? 'informado' : x.lpaProx ? 'estimado' : 'de hoje'} rende exatamente ${ex}.</p></div></div>`); })()}
    ${x.lpaProx ? `<details class="comoCalc"><summary>Como foi calculado</summary><div class="ind">
      ${linha('Lucro 12 meses', r2(x.lpa))}${linha('Lucro recente', r2(x.lpaRef))}
      ${linha(`Retorno ${e.nRoe} anos`, pct(x.roeM))}${linha('Patrimônio/ação', r2(x.vpa))}
      ${linha('Lucro normal', r2(x.lpaN))}${linha(x.payC == null ? 'Retido (padrão)' : x.payHist != null ? 'Retido (5 anos)' : 'Lucro retido', P0(1 - (x.payC ?? 0.5)))}
      ${linha('Cresc. da empresa', pct(x.gRet))}${linha('Com recompra', pct(x.gRet + (x.lpaN / x.preco) * (x.payC ?? 0.5)))}
    </div></details>` : ''}
    </section>
`; })()}
  <section class="card"><h2>Ajustes <span>${esc(t)}</span></h2>
    <div><div class="mut" style="font-size:12.5px;font-weight:600;margin-bottom:5px">Minha régua: quanto o lucro deve render sobre o preço</div>
    <div class="seg" id="ex">${[0.15, 0.12].map(e => `<button data-e="${e}" class="${Math.abs(x.exigencia - e) < 1e-6 ? 'on' : ''}">${P(e).replace(',00', '')}</button>`).join('')}${(() => { const outro = ![0.15, 0.12].some(e => Math.abs(x.exigencia - e) < 1e-6); return `<label class="segIn${outro ? ' on' : ''}"><input id="exOutro" inputmode="decimal" placeholder="outro" aria-label="Outra régua, em %" value="${outro ? N(x.exigencia * 100).replace(/,00$/, '') : ''}"><span>%</span></label>`; })()}</div></div>
    <div style="margin-top:10px"><div class="mut" style="font-size:12.5px;font-weight:600;margin-bottom:5px">Lucro usado na conta</div>
    <div class="seg" id="base">${[['auto', 'Estimado'], ['lpa', 'Meu lucro'], ['teto', 'Meu teto']].map(([k, n]) => `<button data-b="${k}" class="${modoB === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${modoB === 'auto' ? '' : `<div class="form" style="padding:8px 0 0"><div class="g2"><label>${modoB === 'lpa' ? 'Lucro por ação (LPA)' : 'Preço teto'}<input id="meuV" inputmode="decimal" placeholder="0,00" value="${x.meu[modoB] ? N(x.meu[modoB]) : ''}"></label><label>Automático<input disabled value="${N(modoB === 'lpa' ? x.lpaProx ?? x.lpaAuto : x.tetoAuto)}"></label></div></div>`}</div>
    ${carteira().itens.some(i => i.id === t && i.qtd > 0) ? '' : `<div class="bensAc"><button type="button" class="mini" id="acSai">Retirar do acompanhamento</button></div>`}
  </section>
  <section class="card"><h2>Indicadores <span>${x.meu.teto > 0 ? 'meu teto' : x.meu.lpa > 0 ? 'meu lucro' : x.auto ? 'automático · ' + DCOT() : 'planilha'}</span></h2><div class="ind">
    ${linha(x.meu.lpa > 0 ? 'Meu LPA' : 'LPA 12 m', r2(x.lpa))}${linha(x.meu.lpa > 0 ? 'Meu LPA/P' : 'LPA/P 12 m', pct(x.lpaP), ok(x.lpaP, 0.15, 0.08))}
    ${linha('P/L', n2(x.pl))}${linha('P/L médio', n2(x.plMedio))}
    ${linha('P/VP', n2(x.pvp))}${linha('P/VP médio', n2(x.pvpMedio))}
    ${linha('DY projetado', pct(x.dyProj), ok(x.dyProj, 0.06, 0.05 - 1e-9))}${linha(x.payAuto ? 'Payout 12m' : 'Payout planilha', pct(x.payout))}
    ${linha('Teto Bazin', r2(x.bazin))}${linha('Div. médio 3a', r2(x.divMed))}
    ${linha('Dív/Ebit', n2(x.dividaEbit), ok(x.dividaEbit, 2, 3, true))}${linha('Dív. líquida', x.dlM == null ? '—' : big(x.dlM * 1e6))}
    ${linha('ROE', pct(x.roe))}${linha('Cresc. lucro', pct(estrat(t).cagr))}
  </div></section>
  <section class="card"><h2>Dividendos por ação <span>por ano da data-com</span></h2><div class="ind">${Object.entries(x.divAnos || {}).sort().reverse().slice(0, 6).map(([a, v]) => linha(a === HOJE.slice(0, 4) ? a + ' parcial' : a, r2(v))).join('')}</div></section>`;
  tela.querySelector('#volta').addEventListener('click', () => (location.hash = 'analise'));
  tela.querySelector('#acSai')?.addEventListener('click', () => retirarAcomp(t));
  tela.querySelectorAll('.passo.exp').forEach(ps => { const ab = () => ps.setAttribute('aria-expanded', ps.classList.toggle('ab')); ps.addEventListener('click', ab); ps.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ab(); } }); });
  const gravaMeu = v => { const m = MEUS.get(); if (v) m[t] = v; else delete m[t]; MEUS.set(m); };
  tela.querySelectorAll('#base button').forEach(b => b.addEventListener('click', () => { baseEd[t] = b.dataset.b; if (b.dataset.b === 'auto') gravaMeu(null); V.indicador(t); }));
  tela.querySelector('#meuV')?.addEventListener('change', e => { const v = parseFloat(e.target.value.replace(/\./g, '').replace(',', '.')); gravaMeu(v > 0 ? { [modoB]: v } : null); V.indicador(t); });
  const gravaEx = v => { D.indicadores[t].exigencia = v; try { const m = JSON.parse(LS.getItem('exig') || '{}'); m[t] = v; LS.setItem('exig', JSON.stringify(m)); } catch (_) {} V.indicador(t); };
  tela.querySelectorAll('#ex button').forEach(b => b.addEventListener('click', () => gravaEx(+b.dataset.e)));
  tela.querySelector('#exOutro')?.addEventListener('change', ev => { const v = parseFloat(String(ev.target.value).replace(/\./g, '').replace(',', '.')); if (v >= 1 && v <= 50) gravaEx(Math.round(v * 100) / 10000); else { toast('Use um percentual entre 1 e 50'); V.indicador(t); } });
};


// ---------- outra carteira, de terceiro (fora do Tudo; nome escolhido em Ajustes) ----------
V.extra = () => {
  const M = EXTRA; if (!M) { location.hash = 'inicio'; return; }
  const liq = M.itens.reduce((t, i) => t + i.valorLiquido, 0), ap = M.itens.reduce((t, i) => t + i.aporte, 0), tot = liq + M.caixa;
  tela.innerHTML = `
  <section class="card heroi"><div class="rot">${esc(nomeExtra())}</div><div class="total num" data-v="${tot.toFixed(2)}">${RG(tot)}</div><div class="sub"><span class="mut">Aplicado <b class="num">${R(ap)}</b></span></div></section>
  <div class="duo">
    <div class="destaque"><div class="rot">Retirada ${P(M.retirada)}</div><div class="v num">${RG(tot * M.retirada)}</div><div class="s mut">por mês</div></div>
    <div class="destaque t-${sinal(liq - ap)}"><div class="rot">Resultado</div><div class="v num ${sinal(liq - ap)}">${RG(liq - ap)}</div><div class="s num ${sinal(liq - ap)}">${P(ap ? liq / ap - 1 : 0)}</div></div>
  </div>
  <section class="card"><div class="grupo"><span class="t"><span>🏦</span>Renda fixa</span><span class="num"><b>${R(liq)}</b></span></div>
  <ul class="lista">${M.itens.slice().sort((a, b) => b.valorLiquido - a.valorLiquido).map(i => `<li class="fixo"><span class="n">${esc(i.nome)} ${i.vencimento.slice(0, 4)}</span><span class="v num">${R(i.valorLiquido)}</span><span class="d">${esc(String(i.taxa).replace('SELIC', 'Selic'))} · ${dBR(i.vencimento).slice(3)}</span><span class="p num ${sinal(i.valorLiquido - i.aporte)}">${Ps(i.valorLiquido / i.aporte - 1)}</span></li>`).join('')}
  <li class="fixo"><span class="n">💵 Caixa</span><span class="v num">${R(M.caixa)}</span></li></ul></section>`;
  contaAnim(tela.querySelector('.total'));
};

// ---------- IR (apoio à declaração) ----------
let titularIR = null, anoIR = String(+MES_ATUAL.slice(0, 4) - (+MES_ATUAL.slice(5) < 12 ? 1 : 0));
V.ir = () => {
  titularIR ||= (D.contas.find(c => String(c.titular || '').split(' ')[0] === HIST.quem) || D.contas.find(c => !estr(c.id)) || D.contas[0]).titular;
  const contasT = D.contas.filter(c => c.titular === titularIR).map(c => c.id);
  const fim = `${anoIR}-12-31`, fimAnt = `${+anoIR - 1}-12-31`;
  const pos = posicoes(fim).filter(p => contasT.includes(p.conta));
  const ant = new Map(posicoes(fimAnt).filter(p => contasT.includes(p.conta)).map(p => [p.conta + '|' + p.ticker, p]));
  const linhasBens = {};
  const addBem = (g, nome, desc, vAnt, vAtu) => { if (Math.abs(vAnt) < 0.005 && Math.abs(vAtu) < 0.005) return; (linhasBens[g] ||= []).push({ nome, desc, vAnt, vAtu }); };
  const chaves = new Set([...pos.map(p => p.conta + '|' + p.ticker), ...ant.keys()]);
  const porK = new Map(pos.map(p => [p.conta + '|' + p.ticker, p]));
  for (const k of chaves) {
    const [ct, t] = k.split('|'); const a = ant.get(k), b = porK.get(k); const cl = D.ativos[t]?.classe;
    const g = cl === 'fii' ? 'FIIs' : cl === 'exterior' ? 'Exterior' : 'Ações';
    const q = b?.qtd || 0;
    addBem(g, t, `${fQ.format(q)} ${cl === 'fii' ? 'cotas' : cl === 'exterior' ? 'unid.' : 'ações'} · ${D.contas.find(c => c.id === ct)?.corretora || CONTAS[ct] || ''}`, a && a.qtd > 1e-9 ? a.fiscal : 0, q > 1e-9 ? b.fiscal : 0);
  }
  for (const r of D.rendaFixa) {
    if (!contasT.includes(r.conta)) continue;
    // custo em 31/12: o aplicado menos o capital já devolvido (amortizações) até a data
    const dev = d => (r.evs || []).filter(e => /[AVR]/.test(e.t) && e.d <= d).reduce((s, e) => s + e.v, 0), custo = d => (r.dataAplic <= d && r.vencimento > d ? Math.max(0, r.aporte - dev(d)) : 0);
    addBem('Renda fixa', r.tipo === 'Debênture' ? r.nome : r.tipo, dev(fim) > 0.005 ? `Aplicado ${R(r.aporte)}` : `Aplicado em ${dBR(r.dataAplic)}`, custo(fimAnt), custo(fim));
  }
  const ano = x => x && x.startsWith(anoIR);
  const prov = D.proventos.filter(p => !p.ext && contasT.includes(p.conta) && ano(p.dataPgto) && p.dataPgto <= HOJE);
  const agrupa = arr => { const m = new Map(); for (const p of arr) { const o = m.get(p.ticker) || { t: p.ticker, liq: 0, bruto: 0 }; o.liq += p.liquido; o.bruto += p.bruto || p.liquido; m.set(p.ticker, o); } return [...m.values()].sort((a, b) => b.liq - a.liq); };
  const divs = agrupa(prov.filter(p => p.tipo !== 'jcp')), jcp = agrupa(prov.filter(p => p.tipo === 'jcp'));
  const fii = D.rendimentosFII.filter(f => contasT.includes(f.conta) && f.mes.startsWith(anoIR)).reduce((s, f) => s + f.valor, 0);
  // exterior: meses da planilha mais os proventos automáticos e lançados no app, já pagos, por moeda da conta
  const eua = contasT.filter(estr).map(c => { const mo = moC(c), o = { mo, v: 0, brl: 0 };
    if (c === CUSD) for (const r of D.rendaMensal) if (ano(r.mes)) { o.v += r.usaUSD || 0; o.brl += r.usaBRL || 0; }
    for (const p of D.proventos) if (p.ext && p.conta === c && ano(p.dataPgto) && p.dataPgto <= HOJE) { o.v += p.usdLiq || 0; o.brl += p.liquido || 0; } return o; });
  const vendas = []; for (const p of pos) for (const v of p.vendas) if (ano(v.data)) vendas.push({ ...v, t: p.ticker, cl: D.ativos[p.ticker]?.classe });
  const vm = new Map(); for (const v of vendas) { const m = v.data.slice(0, 7); const o = vm.get(m) || { mes: m, acoes: 0, lucroAcoes: 0, lucroFii: 0, lucroExt: 0 }; if (v.cl === 'fii') o.lucroFii += v.lucroFiscal; else if (v.cl === 'exterior') o.lucroExt += v.lucroFiscal; else { o.acoes += v.valor; o.lucroAcoes += v.lucroFiscal; } vm.set(m, o); }
  const soma = (arr, k) => arr.reduce((s, x) => s + x[k], 0);
  const anos = [...new Set(D.lancamentos.map(l => l.data.slice(0, 4)))].filter(a => a >= '2019' && a <= MES_ATUAL.slice(0, 4)).sort().reverse();
  tela.innerHTML = `
  <section class="card">
    <div class="seg" id="tit">${[...new Set(D.contas.map(c => c.titular))].map(t => `<button data-t="${esc(t)}" class="${t === titularIR ? 'on' : ''}">${esc(t) || 'Titular'}</button>`).join('')}</div>
    <div class="abas" id="anoIR" style="margin:10px 0 0">${anos.slice(0, 5).map(a => `<button data-a="${a}" class="${a === anoIR ? 'on' : ''}">${a}</button>`).join('')}</div>
  </section>
  <div class="colunas"><div>
  <section class="card"><h2>Bens e direitos <span>custo em 31/12</span></h2>
    ${Object.entries(linhasBens).map(([g, ls]) => `<div class="grupo menor" style="margin-top:8px"><span class="t">${{ 'Ações': '📈', 'FIIs': '🏢', 'Renda fixa': '🏦', 'Exterior': '🌎' }[g]} ${g}</span><span class="num mut">${R(soma(ls, 'vAtu'))}</span></div>
    <ul class="lista">${ls.sort((a, b) => b.vAtu - a.vAtu).map(l => `<li class="fixo"><span class="n">${esc(l.nome)}</span><span class="v num">${R(l.vAtu)}</span><span class="d num">${esc(l.desc)}</span><span class="p num mut">${+anoIR - 1}: ${R(l.vAnt)}</span></li>`).join('')}</ul>`).join('') || '<p class="vazio">Sem bens</p>'}
  </section></div><div>
  <section class="card"><h2>Isentos <b class="num">${R(soma(divs, 'liq') + fii)}</b></h2><ul class="lista">
    <li class="fixo"><span class="n">🏢 Rendimentos de FIIs</span><span class="v num">${R(fii)}</span></li>
    ${divs.map(d => `<li class="fixo"><span class="n">📈 ${esc(d.t)}</span><span class="v num">${R(d.liq)}</span><span class="d">Dividendos</span></li>`).join('')}</ul></section>
  <section class="card"><h2>Tributação exclusiva <b class="num">${R(soma(jcp, 'liq'))}</b></h2>${jcp.length ? `<ul class="lista">${jcp.map(d => `<li class="fixo"><span class="n">📈 ${esc(d.t)}</span><span class="v num">${R(d.liq)}</span><span class="d">JCP líquido</span><span class="p num mut">bruto ${R(d.bruto)}</span></li>`).join('')}</ul>` : '<p class="vazio">Nada no ano</p>'}</section>
  ${eua.length ? `<section class="card"><h2>Exterior <b class="num">${R(soma(eua, 'brl'))}</b></h2><ul class="lista">${eua.map(x => `<li class="fixo"><span class="n">🌎 Dividendos</span><span class="v num">${fMo(x.mo)(x.v)}</span><span class="d">líquidos de retenção na fonte</span></li>`).join('')}</ul></section>` : ''}
  <section class="card"><h2>Vendas</h2>${vm.size ? `<ul class="lista">${[...vm.values()].map(o => `<li class="fixo"><span class="n">${mBR(o.mes)}</span><span class="v num ${sinal(o.lucroAcoes + o.lucroFii + o.lucroExt)}">${R(o.lucroAcoes + o.lucroFii + o.lucroExt)}</span><span class="d num">Ações vendidas ${R(o.acoes)}${o.acoes > 20000 ? ' · acima de R$ 20 mil' : o.acoes ? ' · isento' : ''}</span><span class="p num mut">${o.lucroFii ? 'FIIs ' + R(o.lucroFii) : ''}</span></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma venda no ano</p>'}</section>
  </div></div>`;
  tela.querySelectorAll('#tit button').forEach(b => b.addEventListener('click', () => { titularIR = b.dataset.t; V.ir(); }));
  tela.querySelectorAll('#anoIR button').forEach(b => b.addEventListener('click', () => { anoIR = b.dataset.a; V.ir(); }));
};

// ---------- histórico: textos, tela e reversão ----------
const H_TIPOS = [['tudo', 'Tudo'], ['cv', 'Negócios'], ['ap', 'Aportes'], ['pv', 'Proventos'], ['rf', 'Renda fixa'], ['ct', 'Contas'], ['mt', 'Metas'], ['aj', 'Ajustes']];
const H_MOV = { compra: ['Compra', 'a'], venda: ['Venda', 'a'], subscricao: ['Subscrição', 'a'], bonificacao: ['Bonificação', 'a'], desdobramento: ['Desdobramento', 'o'], grupamento: ['Grupamento', 'o'], conversao: ['Conversão', 'a'] };
const H_CAMPO = { valor: 'valor', valorLiquido: 'líquido', valorBruto: 'bruto', nome: 'nome', tipo: 'nome', conta: 'conta', aporte: 'aporte mensal', reaj: 'reajuste', cen: 'cenário', reinv: 'reinvestir', dest: 'destino', mult: 'volta ao P/L médio', multAnos: 'prazo do P/L', idade: 'idade', real: 'em dinheiro de hoje', rendaFixa: 'Renda fixa', acoes: 'Ações', fiis: 'FIIs', exterior: 'Exterior', caixa: 'Caixa' };
const H_OCULTO = new Set(['cxTs', 'ref', 'valorUSD', '_b', '_l', 'ts']);
const hVal = (v, campo) => v === undefined || v === null || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'sim' : 'não') : Array.isArray(v) ? v.map(x => (typeof x === 'number' && Math.abs(x) <= 1 ? fN1(x * 100) + '%' : hVal(x))).join(' / ') : typeof v === 'number' ? (/valor|aporte|despesa/i.test(campo || '') ? R(v) : fQ.format(v)) : typeof v === 'object' ? '…' : campo === 'conta' ? CONTAS[v] || String(v) : String(v);
const fN1 = x => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(x);
const hAnt = o => ('a' in o ? o.a : o.b);
const hMud = (ops, i) => ops.filter(o => !H_OCULTO.has(o.p[i]) && !hEq(hAnt(o), o.d)).slice(0, 2).map(o => `${o.p[i] === 'valor' ? '' : (H_CAMPO[o.p[i]] || o.p[i]) + ' '}${hVal(hAnt(o), o.p[i])} → ${hVal(o.d, o.p[i])}`).join(' · ');
// uma mudança lógica = uma operação em manuais, ou todos os campos alterados de um mesmo item
function hPartes(e) {
  const out = [], grupos = new Map();
  for (const o of e.ops || []) {
    if (o.m) { const x = o.it?.o || {}, em = o.it?.em, cria = o.m === '+', fim = g => (cria ? (x.origem === 'detectado' ? 'aplicad' : 'lançad') : 'excluíd') + g;
      if (em === 'lancamentos') { const [nm, g] = H_MOV[x.tipo] || ['Movimento', 'o'], ev = !['compra', 'venda', 'subscricao'].includes(x.tipo);
        out.push({ pr: 0, k: ev ? 'aj' : 'cv', t: `${nm} ${fim(g)}`, d: [x.ticker, ev ? (x.tipo === 'bonificacao' ? '+' + fQ.format(x.qtd) : x.tipo === 'conversao' ? '→ ' + x.para : x.fator >= 1 ? 'cada 1 vira ' + fQ.format(x.fator) : 'cada ' + fQ.format(+(1 / x.fator).toFixed(4)) + ' viram 1') : `${fQ.format(x.qtd)} × ${x.precoUSD != null ? fMo(x.moeda || moC(x.conta))(x.precoUSD) : fBRL.format(x.preco || 0)}`, CONTAS[x.conta]].filter(Boolean).join(' · ') }); }
      else if (em === 'aportes') out.push({ pr: 3, k: 'ap', t: `${x.valor < 0 ? 'Resgate' : 'Aporte'} ${fim('o')}`, d: [CONTAS[x.conta], fBRL.format(Math.abs(x.valor || 0)), x.usd ? fMo(moC(x.conta))(x.usd) : '', x.mes ? mBR(x.mes) : x.data ? dBR(x.data) : ''].filter(Boolean).join(' · ') });
      else if (em === 'proventos') out.push({ pr: 2, k: 'pv', t: `Provento ${fim('o')}`, d: [x.ticker, fBRL.format(x.liquido || 0), CONTAS[x.conta], x.dataPgto ? dBR(x.dataPgto) : ''].filter(Boolean).join(' · ') });
      else if (em === 'rendaFixa') out.push({ pr: 1, k: 'rf', t: `Aplicação ${fim('a')}`, d: [x.nome || x.tipo, fBRL.format(x.aporte || 0), CONTAS[x.conta]].filter(Boolean).join(' · ') });
      else if (em === 'outros') out.push({ pr: 4, k: 'ct', t: `Item ${cria ? 'criado' : 'excluído'}`, d: [x.nome, fBRL.format(x.valor || 0), CONTAS[x.conta]].filter(Boolean).join(' · ') });
      else if (em === 'corrProv') { const [t, c] = String(x.k || '').split('|'); out.push({ pr: 3, k: 'pv', t: cria ? 'Provento corrigido' : 'Correção desfeita', d: [t, CONTAS[c], x.del ? 'linha repetida' : x.set?.conta ? 'conta' : x.set?.dataPgto ? 'data de pagamento' : 'valor'].filter(Boolean).join(' · ') }); }
      else if (em === 'corrLanc') { const [d, c, t, tp] = String(x.k || '').split('|'), nm = ED_NOME[tp] || 'Lançamento'; out.push({ pr: 0, k: 'cv', t: `${nm}: ${cria ? (x.del ? 'excluída da planilha' : 'corrigida') : 'correção desfeita'}`, d: [t, CONTAS[c], dBR(d)].filter(Boolean).join(' · ') }); }
      else if (em === 'ignorados') { const [t, c, tp] = String(x.k || '').split('|'); out.push({ pr: 5, k: 'aj', t: cria ? 'Evento ignorado' : 'Evento reaberto', d: [EV_NOME[tp] || tp, t, CONTAS[c]].filter(Boolean).join(' · ') }); }
      else out.push({ pr: 5, k: 'aj', t: `Registro ${cria ? 'criado' : 'excluído'}`, d: em || '' });
      continue; }
    const g = o.c === 'edits' || o.c === 'meus' || o.c === 'bens' || o.c === 'exig' || o.c === 'acomp' || o.c === 'alvo' ? o.c + '|' + o.p[0] : o.c === 'proj' && o.p[0] === 'emp' ? 'proj|emp|' + o.p[1] : o.c;
    if (!grupos.has(g)) { grupos.set(g, []); out.push({ g }); } grupos.get(g).push(o);
  }
  return out.map(x => { if (!x.g) return x; const ops = grupos.get(x.g), o = ops[0], c = o.c;
    if (c === 'edits') { const rf = String(o.p[0]).startsWith('rf'), n = ops.find(y => y.n)?.n || {}; return { pr: 4, k: rf ? 'rf' : 'ct', t: rf ? 'Renda fixa editada' : n.saldo ? 'Saldo ajustado' : 'Item editado', d: [n.nome, (u => (u && typeof u.d === 'number' ? `${typeof hAnt(u) === 'number' ? fUSD.format(hAnt(u)) + ' → ' : ''}${fUSD.format(u.d)}` : hMud(ops, 1)))(ops.find(y => y.p[1] === 'valorUSD'))].filter(Boolean).join(' · ') }; }
    if (c === 'bens') return { pr: 4, k: 'ct', t: ops.every(y => !('a' in y)) ? 'Bem adicionado' : ops.every(y => !('d' in y)) ? 'Bem excluído' : 'Bem editado', d: hMud(ops, 1) };
    if (c === 'acomp') return { pr: 6, k: 'aj', t: o.d === 1 ? 'Ação incluída no acompanhamento' : 'Ação retirada do acompanhamento', d: String(o.p[0]) };
    if (c === 'exig') return { pr: 6, k: 'aj', t: 'Retorno exigido alterado', d: `${o.p[0] === '_pad' ? 'Régua padrão' : o.p[0]} · ${hVal(o.a != null && o.a <= 1 ? [o.a] : o.a)} → ${hVal(o.d != null && o.d <= 1 ? [o.d] : o.d)}` };
    if (c === 'meus') return { pr: 6, k: 'aj', t: ops.every(y => !('d' in y)) ? 'Indicador voltou ao automático' : 'Indicador ajustado', d: [o.p[0], hMud(ops, 1)].filter(Boolean).join(' · ') };
    if (c === 'alvo') return { pr: 6, k: 'mt', t: 'Faixa de alocação alterada', d: `${H_CAMPO[o.p[0]] || o.p[0]} · ${hVal(o.a)} → ${hVal(o.d)}` };
    if (c === 'faixas') return { pr: 6, k: 'mt', t: 'Faixas de aporte alteradas', d: hMud(ops, 0) };
    if (c === 'despesa') return { pr: 6, k: 'mt', t: 'Despesa mensal alterada', d: `${hVal(+o.a || undefined, 'despesa')} → ${hVal(+o.d || undefined, 'despesa')}` };
    if (c === 'proj') return o.p[0] === 'emp' ? { pr: 7, k: 'aj', t: 'Crescimento da empresa ajustado', d: `${o.p[1]} · ${hVal(o.a)} → ${hVal(o.d)}` } : { pr: 7, k: 'aj', t: 'Projeção ajustada', d: hMud(ops, o.p[0] === 'meu' && o.p.length > 1 ? 1 : 0) };
    return { pr: 8, k: 'aj', t: 'Ajuste alterado', d: c };
  });
}
// o texto é recalculado das operações a cada exibição; só títulos fixados pela própria ação usam o texto salvo
function hTexto(e) {
  const ps = hPartes(e); const tipos = new Set(ps.map(p => p.k));
  const pri = [...ps].sort((a, b) => a.pr - b.pr)[0];
  if (e.tf) return { k: pri?.k, t: e.tf, d: e.df || '', tipos };
  if (!ps.length) return { t: 'Alteração', d: '', tipos };
  const iguais = ps.every(p => p.t === pri.t);
  return { k: pri.k, t: ps.length === 1 ? pri.t : iguais ? `${pri.t} ×${ps.length}` : `${pri.t} +${ps.length - 1} ${ps.length === 2 ? 'alteração' : 'alterações'}`, d: pri.d, tipos };
}
const hCor = q => (['var(--navy2)', '#b0702a'][[...String(q)].reduce((a, c) => a + c.charCodeAt(0), 0) % 2]);
const H_EMOJI = { cv: '📈', ap: '💰', pv: '💵', rf: '🏦', ct: '💼', mt: '🏆', aj: '⚙️' };
const hQuando = ts => { const d = new Date(ts), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
let hFiltro = 'tudo';
V.historico = () => {
  const todos = hLista(), L = todos.map(e => ({ e, x: hTexto(e) })).filter(o => hFiltro === 'tudo' || o.x.tipos.has(hFiltro));
  tela.innerHTML = `
  <section class="card hist">
    <div class="abas" id="fH">${H_TIPOS.map(([k, n]) => `<button data-k="${k}" class="${k === hFiltro ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${L.length ? `<ul class="lista">${L.map(({ e, x }) => `<li data-h="${esc(e.id)}" class="${e.rev ? 'rev' : ''}" tabindex="0"><span class="n">${H_EMOJI[x.k] || '⚙️'} ${esc(x.t)}</span><span class="v" style="color:${hCor(e.q)}">${esc(e.q || '')}</span><span class="d">${esc(x.d) || '&nbsp;'}</span><span class="p num mut">${e.rev ? 'revertida · ' : ''}${hQuando(e.ts)}</span></li>`).join('')}</ul>` : `<p class="vazio">${todos.length ? 'Nada neste filtro' : 'Nenhuma alteração ainda'}</p>`}</section>`;
  tela.querySelectorAll('#fH button').forEach(b => b.addEventListener('click', () => { hFiltro = b.dataset.k; const y = scrollY; V.historico(); scrollTo(0, y); }));
  tela.querySelectorAll('[data-h]').forEach(li => li.addEventListener('click', () => abrirHist(li.dataset.h)));
};
// ---------- bens: patrimônio não financeiro (imóveis, terrenos, veículos...), preenchido por quem usa ----------
const BENS = { get: () => { try { const o = JSON.parse(LS.getItem('bens') || '{}'); return hObj(o) ? o : {}; } catch (_) { return {}; } }, set: v => { try { LS.setItem('bens', JSON.stringify(v)); } catch (_) {} } };
const B_TIPO = { imovel: ['🏠', 'Imóvel'], terreno: ['🌳', 'Terreno'], veiculo: ['🚗', 'Veículo'], empresa: ['🏢', 'Empresa'], outro: ['📦', 'Outro'] };
const bemVal = b => (+b.cheio || 0) * (b.parte == null ? 1 : +b.parte);
const pctB = v => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
let bensVis = 'pat'; const bensFech = new Set();
V.bens = () => {
  const B = BENS.get(), L = Object.entries(B).map(([id, b]) => ({ id, ...b, valor: bemVal(b) })).sort((a, b) => b.valor - a.valor), tot = L.reduce((s, b) => s + b.valor, 0);
  const c0 = conta; conta = 'tudo'; let fin = 0; try { fin = carteira().total; } finally { conta = c0; }
  const grupos = new Map(); for (const b of L) { const g = b.grupo || 'Sem grupo'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(b); }
  const umG = grupos.size === 1 && grupos.has('Sem grupo');
  const li = b => `<li data-b="${esc(b.id)}" tabindex="0"><span class="n">${(B_TIPO[b.tipo] || B_TIPO.outro)[0]} ${esc(b.nome)}</span><span class="v num">${R(b.valor)}</span><span class="d">${b.parte != null && b.parte < 1 ? `${pctB(b.parte)} de ${R(b.cheio)}` : (B_TIPO[b.tipo] || B_TIPO.outro)[1]}</span><span class="p num mut">${P(tot ? b.valor / tot : 0)}</span></li>`;
  tela.innerHTML = !L.length ? `
  <section class="card"><h2>Bens</h2><p class="vazio">Aqui entra o que você tem fora dos investimentos: imóveis, terrenos, veículos, participação em empresa. Você informa o valor que estima e a sua parte em cada bem, e o app soma tudo aos investimentos para mostrar o patrimônio completo.</p>
    <div class="bensAc"><button type="button" class="botao" id="bNovo">Adicionar bem</button><label class="mini">Trazer de arquivo<input type="file" id="bArq" accept=".json,application/json" hidden></label></div></section>` : `
  <div class="duo"><div class="destaque"><div class="rot">Bens</div><div class="v num">${RG(tot)}</div><div class="s mut">${L.length} ${L.length === 1 ? 'bem' : 'bens'}</div></div>
    <div class="destaque"><div class="rot">Patrimônio</div><div class="v num">${RG(tot + fin)}</div><div class="s mut">bens + investimentos</div></div></div>
  <section class="card"><h2>Composição</h2><div class="abas" id="bVis"><button data-k="pat" class="${bensVis === 'pat' ? 'on' : ''}">Patrimônio</button><button data-k="bens" class="${bensVis === 'bens' ? 'on' : ''}">Bem a bem</button></div><div class="rosca" id="bRosca"></div></section>
  ${[...grupos].map(([g, l]) => { const s = l.reduce((x, b) => x + b.valor, 0), ab = !bensFech.has(g); return `<section class="card${ab ? '' : ' fechado'}"><h2 class="rc" data-bg="${esc(g)}" role="button" tabindex="0">${esc(umG ? 'Meus bens' : g)} <span class="num">${R(s)}</span><i class="seta">${ab ? '▾' : '▸'}</i></h2><div class="dobraEvo${ab ? ' aberta' : ''}"><div><ul class="lista bensL">${l.map(li).join('')}</ul></div></div></section>`; }).join('')}
  <div class="bensAc"><button type="button" class="botao" id="bNovo">Adicionar bem</button></div>
  <p class="notaRF">Valores estimados por você, sem atualização automática. Os bens não entram no Patrimônio total do Início, nos resultados nem na alocação. Investimentos: ${R(fin)}, todas as contas.</p>`;
  const novo = tela.querySelector('#bNovo'); if (novo) novo.onclick = () => editarBem(null);
  const arq = tela.querySelector('#bArq'); if (arq) arq.onchange = async () => { try { const j = JSON.parse(await arq.files[0].text()), l = Array.isArray(j) ? j : j.bens; if (!Array.isArray(l) || !l.length) throw 0; const m = BENS.get(); let n = 0; for (const x of l) { if (!x || !x.nome || !(+x.cheio > 0)) continue; m['b' + Date.now().toString(36) + (n++)] = { nome: String(x.nome).slice(0, 60), tipo: B_TIPO[x.tipo] ? x.tipo : 'outro', cheio: +x.cheio, parte: x.parte > 0 && x.parte <= 1 ? +x.parte : 1, ...(x.grupo ? { grupo: String(x.grupo).slice(0, 30) } : {}), em: HOJE }; } if (!n) throw 0; HIST.fixo = { t: 'Bens trazidos de arquivo', d: n + ' itens' }; BENS.set(m); mostrar(); toast(n + ' bens trazidos'); } catch (_) { toast('Arquivo não reconhecido'); } };
  if (!L.length) return;
  const des = () => rosca(tela.querySelector('#bRosca'), bensVis === 'bens' ? L.map(b => ({ nome: b.nome, valor: b.valor })) : [{ nome: 'Financeiro', valor: fin }, ...Object.entries(B_TIPO).map(([k, [, n]]) => ({ nome: n === 'Imóvel' ? 'Imóveis' : n === 'Outro' ? 'Outros bens' : n + 's', valor: L.filter(b => (B_TIPO[b.tipo] ? b.tipo : 'outro') === k).reduce((s, b) => s + b.valor, 0) }))]);
  des(); tela.querySelectorAll('#bVis button').forEach(b => b.addEventListener('click', () => { bensVis = b.dataset.k; tela.querySelectorAll('#bVis button').forEach(x => x.classList.toggle('on', x === b)); tela.querySelector('#bRosca').id = 'bRosca'; des(); }));
  tela.querySelectorAll('h2[data-bg]').forEach(h => h.addEventListener('click', () => { const g = h.dataset.bg, s = h.parentNode, ab = bensFech.has(g); ab ? bensFech.delete(g) : bensFech.add(g); s.classList.toggle('fechado', !ab); s.querySelector('.dobraEvo').classList.toggle('aberta', ab); h.querySelector('.seta').textContent = ab ? '▾' : '▸'; }));
  tela.querySelectorAll('[data-b]').forEach(l => l.addEventListener('click', () => editarBem(l.dataset.b)));
};
function editarBem(id) {
  const m = BENS.get(), b = id ? m[id] : null, n = x => parseFloat(String(x ?? '').replace(/[^\d.,]/g, '').replace(/\./g, '').replace(',', '.'));
  const gs = [...new Set(Object.values(m).map(x => x.grupo).filter(Boolean))];
  dlg.innerHTML = `<form class="form" id="fB" method="dialog"><h3>${b ? 'Editar bem' : 'Adicionar bem'}</h3>
    <label>Nome<input name="nome" required maxlength="60" value="${esc(b?.nome || '')}" placeholder="Ex.: Apartamento da praia"></label>
    <div class="g2"><label>Tipo<select name="tipo">${Object.entries(B_TIPO).map(([k, [e, t]]) => `<option value="${k}" ${k === (b?.tipo || 'imovel') ? 'selected' : ''}>${e} ${t}</option>`).join('')}</select></label><label>Grupo (opcional)<input name="grupo" maxlength="30" list="bGs" value="${esc(b?.grupo || '')}" placeholder="Ex.: Família"><datalist id="bGs">${gs.map(g => `<option value="${esc(g)}">`).join('')}</datalist></label></div>
    <div class="g2"><label>Valor do bem inteiro<input name="cheio" inputmode="decimal" required value="${b ? N(b.cheio) : ''}"></label><label>Minha parte (%)<input name="parte" inputmode="decimal" required value="${b ? (b.parte * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '100'}"></label></div>
    <div class="vivo"><div><small>Minha parte vale</small><b class="num" id="bV">—</b></div></div>
    <div class="erro" id="msg"></div>
    ${b ? '<button type="button" class="mini" id="bDel" style="color:var(--neg);align-self:flex-start">Excluir este bem</button>' : ''}<div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Salvar</button></div></form>`;
  const f = dlg.querySelector('#fB'), le = () => { const d = new FormData(f); return { cheio: n(d.get('cheio')), parte: n(d.get('parte')) / 100, d }; };
  const vivo = () => { const x = le(); dlg.querySelector('#bV').textContent = x.cheio > 0 && x.parte > 0 && x.parte <= 1 ? R(x.cheio * x.parte) : '—'; };
  f.addEventListener('input', vivo); vivo();
  dlg.querySelector('#cx').onclick = fechar;
  const del = dlg.querySelector('#bDel'); if (del) del.onclick = () => { const mm = BENS.get(), ant = mm[id]; delete mm[id]; HIST.fixo = { t: 'Bem excluído', d: `${ant.nome} · ${fBRL.format(bemVal(ant))}` }; BENS.set(mm); fechar(); mostrar(); toast('Bem excluído', () => { const z = BENS.get(); z[id] = ant; HIST.fixo = { t: 'Bem restaurado', d: ant.nome }; BENS.set(z); mostrar(); }); };
  f.onsubmit = e => { e.preventDefault(); const x = le(), nome = String(x.d.get('nome')).trim(), msg = dlg.querySelector('#msg');
    if (!nome) { msg.textContent = 'Informe o nome'; return; } if (!(x.cheio > 0)) { msg.textContent = 'Valor inválido'; return; } if (!(x.parte > 0 && x.parte <= 1)) { msg.textContent = 'A parte deve ficar entre 0 e 100%'; return; }
    const g = String(x.d.get('grupo') || '').trim(), novo = { nome, tipo: x.d.get('tipo'), cheio: x.cheio, parte: +x.parte.toFixed(6), ...(g ? { grupo: g } : {}), em: HOJE };
    const mm = BENS.get(), k = id || 'b' + Date.now().toString(36), ant = mm[k];
    const mud = ant ? [ant.nome !== nome ? 'nome' : '', bemVal(ant) !== bemVal(novo) ? `${fBRL.format(bemVal(ant))} → ${fBRL.format(bemVal(novo))}` : '', (ant.grupo || '') !== g ? 'grupo' : '', ant.tipo !== novo.tipo ? 'tipo' : ''].filter(Boolean).join(' · ') : fBRL.format(bemVal(novo));
    if (ant && !mud) { fechar(); return; }
    HIST.fixo = { t: ant ? 'Bem editado' : 'Bem adicionado', d: [nome, mud].filter(Boolean).join(' · ') }; mm[k] = novo; BENS.set(mm); fechar(); mostrar(); toast('Salvo');
  };
  dlg.showModal();
}
// plano de reversão: operações de trás para frente, comparando o estado atual com o "antes" e o "depois" guardados
function hPlano(e) {
  const est = {}, le = c => (c in est ? est[c] : (est[c] = hJ(localStorage.getItem(c), c === 'manuais' ? [] : undefined)));
  let acoes = 0, conflito = false, sumiu = 0;
  for (const o of [...(e.ops || [])].reverse()) {
    if (o.m) { const l = le('manuais'), t = JSON.stringify(o.it), i = l.findIndex(x => JSON.stringify(x) === t);
      if (o.m === '+') { if (i >= 0) { l.splice(i, 1); acoes++; } else sumiu++; } else if (i < 0) { l.push(o.it); acoes++; }
      continue; }
    let raiz = le(o.c);
    if (!o.p.length) { if (hEq(raiz, o.a)) continue; if (!hEq(raiz, o.d)) conflito = true; est[o.c] = o.a; acoes++; continue; }
    if (!hObj(raiz)) raiz = est[o.c] = {};
    let pai = raiz; for (const q of o.p.slice(0, -1)) { if (!hObj(pai[q])) pai[q] = {}; pai = pai[q]; }
    const k = o.p[o.p.length - 1], cur = pai[k]; if (hEq(cur, o.a)) continue; if (!hEq(cur, o.d)) conflito = true;
    if ('a' in o) pai[k] = o.a; else delete pai[k]; acoes++;
  }
  // itens que ficaram vazios depois de tirar o último campo não devem sobrar
  for (const c of ['edits', 'meus', 'bens']) if (hObj(est[c])) for (const k in est[c]) if (hObj(est[c][k]) && !Object.keys(est[c][k]).length) delete est[c][k];
  return { est, acoes, conflito, sumiu };
}
function abrirHist(id) {
  const e = hLista().find(x => x.id === id); if (!e) return;
  const x = hTexto(e), pl = hPlano(e);
  const motivo = e.rev ? 'Já revertida' : e.par ? 'Alteração grande demais' : !(e.ops || []).length ? 'Registro incompleto' : pl.acoes ? '' : pl.sumiu ? 'O item não existe mais' : 'Nada a reverter';
  let passo = 0;
  dlg.innerHTML = `<div class="form"><h3>${esc(x.t)}</h3>${x.d ? `<p class="hd">${esc(x.d)}</p>` : ''}
    <div class="vivo"><div><small>Quem</small><b style="color:${hCor(e.q)}">${esc(e.q || '—')}</b></div><div><small>Quando</small><b class="num">${hQuando(e.ts)}</b></div><div><small>Itens</small><b class="num">${e.n || (e.ops || []).length}</b></div></div>
    <div class="erro" id="msg">${motivo || (pl.conflito ? 'Houve alteração posterior nos mesmos dados' : '')}</div>
    <div class="acoes"><button type="button" class="no" id="cx">Fechar</button><button type="button" class="ok" id="rv" ${motivo ? 'disabled' : ''}>${pl.conflito && !motivo ? 'Reverter mesmo assim' : 'Reverter'}</button></div></div>`;
  dlg.querySelector('#cx').onclick = fechar;
  dlg.querySelector('#rv').onclick = ev => {
    if (pl.conflito && !passo) { passo = 1; ev.target.textContent = 'Confirmar'; return; }
    try {
      histFecha(); const p = hPlano(e); HIST.fixo = { t: 'Revertido: ' + x.t, d: x.d };
      for (const c in p.est) { const v = p.est[c]; LS.setItem(c, v === undefined ? (c === 'manuais' ? '[]' : c === 'despesa' ? '' : '{}') : typeof v === 'string' ? v : JSON.stringify(v)); }
      histFecha();
      const l = hLista(), o = l.find(y => y.id === e.id); if (o) { o.rev = true; LS.setItem('hist', JSON.stringify(l)); }
      fechar(); reinicia(); toast('Alteração revertida');
    } catch (_) { HIST.fixo = null; dlg.querySelector('#msg').textContent = 'Não foi possível reverter. Tente de novo.'; }
  };
  dlg.showModal();
}
// ---------- lançamento rápido ----------
const dlg = document.getElementById('dlg');
const MAN = { get: () => { try { return JSON.parse(LS.getItem('manuais') || '[]'); } catch (_) { return []; } }, set: v => { try { LS.setItem('manuais', JSON.stringify(v)); } catch (_) {} } };
// mês em curso: o total de FIIs digitado é previsão. Quando todos os fundos da conta já anunciaram o rendimento, vale a soma anunciada.
const FIIVC = new Map();
function fiiVal(f) { if (f.mes !== MES_ATUAL || f.auto || !f.valor) return f.valor; const k = f.conta + '|' + (D.mercado?.geradoEm || ''); if (FIIVC.has(k)) return FIIVC.get(k);
  let s = 0; const ja = new Set(); for (const e of D.mercado?.agenda || []) { if (D.ativos[e.t]?.classe !== 'fii' || !e.pag?.startsWith(f.mes) || !(e.valor > 0) || !e.com) continue; const q = posicoes(e.com).find(p => p.ticker === e.t && p.conta === f.conta)?.qtd || 0; if (q > 0) { s += q * e.valor; ja.add(e.t); } }
  const falta = posicoes(HOJE).some(p => p.conta === f.conta && p.qtd > 0 && D.ativos[p.ticker]?.classe === 'fii' && !ja.has(p.ticker)), v = s > 0 && !falta ? s : Math.max(f.valor, s); FIIVC.set(k, v); return v; }
// mês em curso sem total digitado: fundos que ainda não anunciaram entram como estimativa (último rendimento × cotas de hoje)
function fiiEstMes() { if (FIIVC.has('est')) return FIIVC.get('est'); const ag = D.mercado?.agenda || [], ja = new Set(ag.filter(e => e.pag?.startsWith(MES_ATUAL) && e.valor > 0).map(e => e.t)), l = [];
  for (const p of posicoes(HOJE)) { if (!(p.qtd > 0) || D.ativos[p.ticker]?.classe !== 'fii' || ja.has(p.ticker) || temMesFII(MES_ATUAL, p.conta)) continue; const ev = ag.filter(e => e.t === p.ticker && e.tipo === 'RENDIMENTO' && e.valor > 0).sort((a, b) => (a.com < b.com ? 1 : -1))[0], m = D.mercado?.fiis?.[p.ticker], u = ev ? ev.valor : m?.dy > 0 ? m.dy * precoBRL(p.ticker) / 12 : 0; if (u > 0) l.push({ t: p.ticker, conta: p.conta, v: u * p.qtd }); }
  FIIVC.set('est', l); return l; }
const temMesFII = (mes, conta) => D.rendimentosFII.some(f => f.mes === mes && f.conta === conta && !f.auto);
function aplicaManuais() { D.ignorados = []; D.corrProv = []; D.corrLanc = []; const vistos = new Set(); for (const m of MAN.get()) { if (!D[m.em]) continue; if (m.o) Object.defineProperty(m.o, '_m', { value: JSON.stringify(m.o) }); /* texto original, para achar o registro ao editar */ if (m.em === 'corrProv') { const kk = JSON.stringify(m.o); if (vistos.has(kk)) continue; vistos.add(kk); } const k = m.o && m.o.auto; if (k) { if (vistos.has(k)) continue; vistos.add(k); if (D.ativos[m.o.ticker]?.classe === 'fii' && temMesFII((m.o.dataPgto || '').slice(0, 7), m.o.conta)) continue; } if (m.em === 'lancamentos' && m.o.ticker && !D.ativos[m.o.ticker]) { D.ativos[m.o.ticker] = { classe: m.o.classe || (m.o.precoUSD != null ? 'exterior' : /11$/.test(m.o.ticker) ? 'fii' : 'acao'), setor: '', ...(m.o.moeda ? { moeda: m.o.moeda } : {}) }; if (m.o.precoUSD != null) D.cotacoes.usd[m.o.ticker] ||= m.o.precoUSD; else if (m.o.preco) D.cotacoes.brl[m.o.ticker] ||= m.o.preco; } D[m.em].push(m.o); } 
  // correções de proventos anotados (conferência com os anúncios): cada uma vale para uma linha da base, achada pela assinatura
  for (const c of D.corrProv) { if (!c.k || c.k[0] === '#') continue; const i = D.proventos.findIndex(p => !p._c && provK(p) === c.k); if (i < 0) continue; if (c.del) D.proventos.splice(i, 1); else Object.assign(D.proventos[i], c.set, { _c: 1, _k0: c.k }, c.set && ('dataPgto' in c.set || c.set.dtEst) ? { _k: c.k } : {}); }
  for (const c of D.corrLanc) { const i = D.lancamentos.findIndex(l => !l._k0 && l._m == null && lancK(l) === c.k); if (i < 0) continue; if (c.del) D.lancamentos.splice(i, 1); else { const l = { ...D.lancamentos[i], ...c.set, _k0: c.k }; for (const k in l) if (l[k] === null) delete l[k]; D.lancamentos[i] = l; } }
  jcpAliq(); rolaEst(); }
// provento com data só estimada não vira recebido quando a data chega: enquanto a fonte não confirmar, fica a receber no fim do mês em curso
function rolaEst() { for (const p of D.proventos) if (p.dtEst && p.dataPgto <= HOJE) { p.dtRol = p.dtRol || p.dataPgto; p.dataPgto = fimMes(MES_ATUAL); } }
const lancK = l => [l.data, l.conta, l.ticker, l.tipo, l.qtd ?? '', l.precoUSD ?? l.preco ?? '', l.fator ?? '', l.para ?? ''].join('|');
const provK = p => [p.ticker, p.conta, p.dataCom, p.dataPgto, p.tipo, (+p.bruto || 0).toFixed(2)].join('|');
// conferência única dos proventos de ações anotados com os anúncios (acoeshist.json, mercado inteiro): linha repetida, conta errada, valor diferente do anunciado e anunciado sem anotação
// provento anotado com pagamento futuro: se o anúncio existe mas a fonte não traz data de pagamento, a data anotada é estimativa de quem anotou
let DTEST = null;
async function datasEst() {
  const lim = new Date(new Date(HOJE).getTime() - 400 * 864e5).toISOString().slice(0, 10);
  const cand = D.proventos.filter(p => !p.auto && !(p.fixo && p.dataPgto <= HOJE) && !p.ext && p.dataCom && p.dataCom >= lim && p.dataPgto && D.ativos[p.ticker]?.classe === 'acao'); if (!cand.length) return;
  if (!DTEST) { const r = await fetch('acoeshist.json'); if (!r.ok) return; DTEST = (await r.json()).acoes || {}; }
  const perto = (a, b) => Math.abs(new Date(a) - new Date(b)) <= 3 * 864e5, marcas = [], trocas = []; let mud = false;
  for (const p of cand) {
    // anúncios do mesmo provento: mesma data-com (±3 dias) e mesmo valor por ação (±2%), na agenda do dia, nos antigos ainda não pagos (datas) e no histórico
    const ev = [...(D.mercado?.agenda || []).filter(e => e.t === p.ticker && e.com && perto(e.com, p.dataCom) && e.valor > 0).map(e => [e.com, e.pag, e.valor]), ...(D.mercado?.datas || []).filter(e => e.t === p.ticker && perto(e.com, p.dataCom)).map(e => [e.com, e.pag, e.valor]), ...(DTEST[p.ticker] || []).filter(e => perto(e[0], p.dataCom))].filter(e => p.fixo || !(p.valorUnit > 0) || Math.abs(e[2] - p.valorUnit) / p.valorUnit < 0.02);
    if (!ev.length) continue;
    // editado à mão e ainda a receber: a data oficial também vale, desde que não haja dúvida sobre qual é
    if (p.fixo && new Set(ev.map(e => e[1]).filter(Boolean)).size !== 1) continue;
    const of = ev.map(e => e[1]).find(Boolean);
    // anunciado, mas sem data de pagamento na fonte: a data anotada é estimativa; a marca fica guardada para valer também depois que a data passar
    if (!of) { if (p.dataPgto > HOJE && !p.dtEst) { marcas.push({ em: 'corrProv', o: { k: provK(p), set: { dtEst: true } } }); p._k = provK(p); p.dtEst = true; p._c = 1; mud = true; } continue; }
    // a fonte tem data: vale a dela, na mesma linha, sempre que for diferente (primeira definição ou mudança posterior)
    if (of !== p.dataPgto && (p._k || p.dataPgto > HOJE || of > HOJE)) { const de = p.dtRol || p.dataPgto, est = !!p.dtEst; trocas.push({ k: p._k || provK(p), of, de, est, t: p.ticker }); p._k = p._k || provK(p); Object.assign(p, { dataPgto: of, _c: 1 }); delete p.dtEst; delete p.dtRol; mud = true; }
    else if (p.dtEst && of === (p.dtRol || p.dataPgto)) { trocas.push({ k: p._k, of, de: of, est: true, t: p.ticker }); p.dataPgto = of; delete p.dtEst; delete p.dtRol; mud = true; }
  }
  if (marcas.length) { HIST.mudo = true; try { MAN.set([...MAN.get(), ...marcas]); } finally { HIST.mudo = false; } }
  if (trocas.length) { const ks = new Set(trocas.map(x => x.k));
    HIST.fixo = { t: trocas.length > 1 ? 'Datas de pagamento atualizadas' : trocas[0].est ? 'Data de pagamento confirmada' : 'Data de pagamento alterada', d: trocas.map(x => `${x.t} · ${x.de === x.of ? dBR(x.of).slice(0, 5) : dBR(x.de).slice(0, 5) + ' → ' + dBR(x.of).slice(0, 5)}`).join(' · ') };
    // a troca é só da data: valor corrigido ou editado antes na mesma linha continua valendo
    const velha = m => m.em === 'corrProv' && ks.has(m.o?.k) && !!m.o.set, L = MAN.get(), de = k => { const { dtEst, ...x } = L.filter(m => velha(m) && m.o.k === k).reduce((a, m) => ({ ...a, ...m.o.set }), {}); return x; };
    MAN.set([...L.filter(m => !velha(m)), ...trocas.map(x => ({ em: 'corrProv', o: { k: x.k, set: { ...de(x.k), dataPgto: x.of } } }))]); }
  if (mud) { rolaEst(); if (!dlg.open) mostrar(); }
}
async function corrigeProv() {
  if (localStorage.getItem('corrProvV') || MAN.get().some(m => m.em === 'corrProv')) return;
  const r = await fetch('acoeshist.json'); if (!r.ok) return; const H = (await r.json()).acoes || {}; if (MAN.get().some(m => m.em === 'corrProv')) return;
  const TP = { DIVIDENDO: 'dividendo', 'JRS CAP PROP': 'jcp' }, dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5, itens = [], cache = new Map(), pos = (t, c, d) => { if (!cache.has(d)) cache.set(d, posicoes(d)); return cache.get(d).find(p => p.ticker === t && p.conta === c)?.qtd || 0; };
  const base = D.proventos.filter(p => !p.auto && !p.ext && D.ativos[p.ticker]?.classe === 'acao' && p.dataCom && p.dataPgto <= HOJE), contas = [...new Set(D.lancamentos.map(l => l.conta))], vistos = new Set(), fica = [];
  for (const p of base) { const k = provK(p) + '|' + p.valorUnit + '|' + p.qtdBase; if (vistos.has(k)) { itens.push({ em: 'corrProv', o: { k: provK(p), del: true } }); continue; } vistos.add(k); fica.push(p); }
  for (const p of fica) { const set = {}; let conta = p.conta;
    if (!(pos(p.ticker, p.conta, p.dataCom) > 0)) { const o = contas.filter(c => c !== p.conta && pos(p.ticker, c, p.dataCom) > 0); if (o.length === 1) { set.conta = conta = o[0]; } }
    const evs = (H[p.ticker] || []).filter(e => e[0] === p.dataCom && TP[e[3]] === p.tipo), e = evs.slice().sort((x, y) => Math.abs(x[2] - p.valorUnit) - Math.abs(y[2] - p.valorUnit))[0], rz = e && p.valorUnit > 0 ? p.valorUnit / e[2] : 1;
    if (e && Math.abs(rz - 1) > 0.008 && rz > 0.7 && rz < 1.4 && Math.abs(p.qtdBase * e[2] - p.bruto) > 1) { const b = +(p.qtdBase * e[2]).toFixed(2); Object.assign(set, { valorUnit: e[2], bruto: b, liquido: p.tipo === 'jcp' ? +(b * kJCP(e[1] || e[0])).toFixed(2) : b }); }
    if (Object.keys(set).length) { itens.push({ em: 'corrProv', o: { k: provK(p), set } }); p._nc = conta; } }
  for (const t in H) { if (D.ativos[t]?.classe !== 'acao') continue; for (const e of H[t]) { if (!TP[e[3]] || e[0] < '2018-11-01' || e[0] >= CX_INI || !e[1] || e[1] > HOJE) continue; if (fica.some(p => p.ticker === t && dias(p.dataCom, e[0]) <= 6)) continue;
    for (const c of contas) { const q = pos(t, c, e[0]); if (!(q > 0)) continue; const b = +(q * e[2]).toFixed(2); itens.push({ em: 'proventos', o: { auto: 'corr|' + t + '|' + c + '|' + e[0] + '|' + e[3], dataCom: e[0], dataPgto: e[1], conta: c, ticker: t, tipo: TP[e[3]], valorUnit: e[2], qtdBase: q, bruto: b, liquido: TP[e[3]] === 'jcp' ? +(b * kJCP(e[1] || e[0])).toFixed(2) : b, origem: 'Anunciado' } }); } } }
  localStorage.setItem('corrProvV', '1');
  if (itens.length) { HIST.fixo = { t: 'Proventos conferidos com os anúncios', d: itens.length + ' correções' }; MAN.set([...MAN.get(), ...itens]); }
  HIST.mudo = true; try { MAN.set([...MAN.get(), { em: 'corrProv', o: { k: '#feito' } }]); } finally { HIST.mudo = false; }
  if (itens.length) { reinicia(); mostrar(); }
  return itens;
}
// proventos anunciados que o robô trouxe: entram sozinhos para os ativos que estavam na carteira na data-com
// IR retido no JCP: 15% até 2025, 17,5% para pagamentos a partir de 01/01/2026 (LC 224/2025), mesmo se declarado em 2025
// a base da planilha calculou todo JCP com 15%: os pagos de 2026 em diante passam a 17,5% (só quem está com 15% exato)
function jcpAliq() { for (const p of D.proventos) { if (p.tipo !== 'jcp' || p.ext || !(p.bruto > 0) || !(p.liquido > 0)) continue; const k = kJCP(p.dataPgto || p.dataCom); if (k !== 0.85 && Math.abs(p.liquido / p.bruto - 0.85) < 0.002) p.liquido = +(p.bruto * k).toFixed(2); } }
const kJCP = d => (d && d >= '2026-01-01' ? 0.825 : 0.85);
function autoProventos(M) {
  if (!Array.isArray(M.agenda) || !M.agenda.length) return;
  const TIPO = { 'DIVIDENDO': 'dividendo', 'JRS CAP PROPRIO': 'jcp', 'RENDIMENTO': 'rendimento' };
  const cache = new Map(); const pos = d => { if (!cache.has(d)) cache.set(d, new Map(posicoes(d).map(p => [p.conta + '|' + p.ticker, p]))); return cache.get(d); };
  const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;
  const guardar = []; const man = MAN.get(); const jaMan = new Set(man.map(m => m.o && m.o.auto).filter(Boolean));
  const cand = new Map(); // anúncios que valem para cada conta e ativo
  for (const e of M.agenda) {
    const at = D.ativos[e.t], tipo = TIPO[e.tipo]; if (!at || !tipo || !e.com || !(e.valor > 0)) continue;
    const fii = at.classe === 'fii', ext = at.classe === 'exterior'; if (!!e.usd !== ext) continue;
    const emo = e.mo || 'USD', ret = emo === 'USD' ? 0.7 : 1; // ETFs europeus (Irlanda, Luxemburgo) não retêm imposto de quem não mora lá
    if (ext && (!e.pag || (emo === 'USD' && D.rendaMensal.some(r => r.mes === e.pag.slice(0, 7) && r.usaBRL > 0)))) continue; // mês que a planilha já trouxe fechado
    for (const c of Object.keys(CONTAS)) {
      const q = pos(e.com).get(c + '|' + e.t)?.qtd || 0; if (!(q > 0)) continue;
      if (fii && (!e.pag || temMesFII(e.pag.slice(0, 7), c))) continue;
      const g = c + '|' + e.t; if (!cand.has(g)) cand.set(g, []); cand.get(g).push({ e, c, q, tipo, ext, emo, ret, key: [e.t, c, e.tipo, e.com, e.pag, e.valor].join('|') });
    }
  }
  // cada provento anotado responde por um anúncio só: dois do mesmo tipo e data-com (valores ou parcelas diferentes) entram os dois
  const perto = (a, b) => Math.abs(a - b) / b < 0.02;
  for (const L of cand.values()) {
    const { c, e: { t } } = L[0], P = D.proventos.filter(p => p.ticker === t && p.conta === c), usados = new Set();
    const casa = f => { for (const x of L) { if (x.ok) continue; const p = P.find(p => !usados.has(p) && f(p, x)); if (p) { usados.add(p); x.ok = true; } } };
    casa((p, x) => p.auto === x.key);
    casa((p, x) => p.tipo === x.tipo && p.dataCom === x.e.com && perto(p.valorUnit, x.e.valor) && p.dataPgto === x.e.pag);
    casa((p, x) => p.tipo === x.tipo && p.dataCom === x.e.com && perto(p.valorUnit, x.e.valor));
    // anotado à mão: a data-com pode faltar ou ser aproximada
    casa((p, x) => !p.auto && p.tipo === x.tipo && perto(p.valorUnit, x.e.valor) && (!p.dataCom || p.dataCom === p.dataPgto || dias(p.dataCom, x.e.com) <= 20) && (!p.dataPgto || !x.e.pag || dias(p.dataPgto, x.e.pag) <= 45));
    // anotado à mão com a soma de vários anúncios da mesma data-com: responde por todos; com outro valor, por um
    for (const p of P) { if (p.auto || usados.has(p)) continue; const g = L.filter(x => !x.ok && x.tipo === p.tipo && x.e.com === p.dataCom); if (!g.length) continue;
      if (perto(p.valorUnit, g.reduce((s, x) => s + x.e.valor, 0))) g.forEach(x => (x.ok = true)); else g[0].ok = true; usados.add(p); }
  }
  for (const L of cand.values()) for (const { e, c, q, tipo, ext, emo, ret, key, ok } of L) {
      if (ok) continue;
      const fx = ext ? fxMes(e.pag.slice(0, 7), emo) : 1, bruto = q * e.valor * fx;
      // exterior: 30% de imposto retido nos EUA (ações e ETFs americanos), convertido pelo câmbio do mês do pagamento; em conta de outra moeda, convertido para ela
      const o = { dataCom: e.com, dataPgto: e.pag, conta: c, ticker: e.t, tipo, valorUnit: e.valor * fx, qtdBase: q, bruto, liquido: ext ? bruto * ret : tipo === 'jcp' ? bruto * kJCP(e.pag || e.com) : bruto, origem: 'Automático', auto: key, ...(ext ? { ext: true, usdLiq: (q * e.valor * ret * fx) / (estr(c) ? fxMes(e.pag.slice(0, 7), moC(c)) : fx) } : {}) };
      D.proventos.push(o);
      if (e.pag && e.pag <= HOJE && !jaMan.has(key)) guardar.push({ em: 'proventos', o });
  }
  if (guardar.length) { HIST.mudo = true; try { MAN.set([...man, ...guardar]); } finally { HIST.mudo = false; } }
}
// eventos societários que o robô detectou (B3 ou salto de cotação): o app propõe e só aplica com a confirmação
const EV_INI = '2026-12-04', EV_NOME = { DESDOBRAMENTO: 'Desdobramento', GRUPAMENTO: 'Grupamento', BONIFICACAO: 'Bonificação' }, EV_CLS = { ACNOR: '3', ACNPR: '4', ACNPA: '5', ACNPB: '6', CDAM: '11' };
function eventosPend() {
  const evs = D.mercado?.eventos; if (!Array.isArray(evs)) return [];
  const ign = new Set((D.ignorados || []).map(x => x.k)), out = [], vistos = new Set(), cache = new Map();
  const pos = d => { if (!cache.has(d)) cache.set(d, new Map(posicoes(d).map(p => [p.conta + '|' + p.ticker, p]))); return cache.get(d); };
  const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;
  for (const e of [...evs].sort((a, b) => (a.fonte === 'b3' ? 0 : 1) - (b.fonte === 'b3' ? 0 : 1))) {
    if (!(e.com >= EV_INI) || !EV_NOME[e.tipo]) continue;
    const cls = e.fonte === 'b3' ? EV_CLS[(e.isin || '').slice(6, 11)] : null; if (e.tipo === 'BONIFICACAO' && e.emitido && e.isin && e.emitido !== e.isin) continue;
    const ts = e.fonte === 'b3' ? Object.keys(D.ativos).filter(t => t.length >= 5 && t.startsWith(e.t) && D.ativos[t].classe !== 'exterior' && (!cls || t.slice(4) === cls)) : D.ativos[e.t] ? [e.t] : [];
    const d = new Date(e.com + 'T12:00:00'); d.setDate(d.getDate() + 1); const ex = d.toISOString().slice(0, 10);
    for (const t of ts) for (const c of Object.keys(CONTAS)) {
      const q = pos(e.com).get(c + '|' + t)?.qtd || 0; if (!(q > 0)) continue;
      const grupo = e.tipo === 'BONIFICACAO' ? 'b' : 's', v = [t, c, grupo].join('|');
      if ([...vistos].some(x => x.startsWith(v + '|') && dias(x.split('|')[3], e.com) <= 7)) continue; vistos.add(v + '|' + e.com);
      const k = [t, c, e.tipo, e.com].join('|'); if (ign.has(k)) continue;
      if (D.lancamentos.some(l => l.ticker === t && l.conta === c && (grupo === 'b' ? l.tipo === 'bonificacao' : l.tipo === 'desdobramento' || l.tipo === 'grupamento') && dias(l.data, ex) <= 30)) continue;
      const mult = e.tipo === 'BONIFICACAO' ? null : e.mult || (e.tipo === 'DESDOBRAMENTO' ? 1 + e.fator / 100 : e.fator);
      const extra = e.tipo === 'BONIFICACAO' ? Math.floor(q * e.fator / 100 + 1e-9) : 0; if (e.tipo === 'BONIFICACAO' ? !(extra > 0) : !(mult > 0) || Math.abs(mult - 1) < 1e-9) continue;
      out.push({ k, t, c, tipo: e.tipo, com: e.com, ex, q, depois: mult ? Math.floor(q * mult + 1e-9) : q + extra, mult, extra, pct: e.fator, b3: e.fonte === 'b3' });
    }
  }
  return out.filter(x => filtro(x.c));
}
const fProp = m => m >= 1 ? `cada 1 vira ${fQ.format(+m.toFixed(4))}` : `cada ${fQ.format(+(1 / m).toFixed(4))} viram 1`;
const cardEventos = () => { const L = eventosPend(); return L.length ? `<section class="card evs"><h2>Confirmar <span>${L.length === 1 ? 'evento detectado' : L.length + ' eventos detectados'}</span></h2>${L.map(x => `<div class="ev"><div class="l"><b>${EV_NOME[x.tipo]} de ${esc(x.t)}</b><span class="mut">${CONTAS[x.c]}</span></div><div class="mut">${x.mult ? fProp(x.mult) : fQ.format(+(+x.pct).toFixed(4)) + '% em ações novas'} · a partir de ${dBR(x.ex)}</div><div class="num">${fQ.format(x.q)} → <b>${fQ.format(x.depois)}</b></div><div class="mut fo">${x.b3 ? 'Fonte: B3' : 'Detectado pelo salto da cotação. Confira antes de aplicar.'}</div><div class="acoes"><button type="button" class="no" data-evn="${esc(x.k)}">Ignorar</button><button type="button" class="ok" data-evs="${esc(x.k)}">Aplicar</button></div></div>`).join('')}</section>` : ''; };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-evs],[data-evn]'); if (!b) return;
  const sim = b.dataset.evs != null, x = eventosPend().find(y => y.k === (sim ? b.dataset.evs : b.dataset.evn)); if (!x) return;
  const grava = (itens, txt) => { for (const { em, o } of itens) D[em].push(o); MAN.set([...MAN.get(), ...itens]);
    const desfaz = () => { const m = MAN.get(); for (const { em, o } of itens) { const i = D[em].indexOf(o); if (i >= 0) D[em].splice(i, 1); const j = m.findIndex(y => JSON.stringify(y.o) === JSON.stringify(o)); if (j >= 0) m.splice(j, 1); } MAN.set(m); mostrar(); };
    mostrar(); toast(txt, desfaz); };
  if (!sim) return grava([{ em: 'ignorados', o: { k: x.k } }], 'Ignorado');
  if (x.mult) return grava([{ em: 'lancamentos', o: { data: x.ex, conta: x.c, ticker: x.t, tipo: x.mult > 1 ? 'desdobramento' : 'grupamento', fator: x.mult, qtdApos: x.depois, origem: 'detectado' } }], 'Aplicado');
  dlg.innerHTML = `<form class="form" method="dialog"><h3>Bonificação de ${esc(x.t)}</h3><div class="vivo"><div><small>Ações novas</small><b class="num">${fQ.format(x.extra)}</b></div><div><small>Total depois</small><b class="num">${fQ.format(x.depois)}</b></div></div>
    <label>Custo fiscal por ação<input name="p" inputmode="decimal" placeholder="0,00" autocomplete="off"></label><p class="vazio" style="font-size:11.5px">Valor informado pela empresa no aviso, usado só no IR. Pode ficar em branco.</p>
    <div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Aplicar</button></div></form>`;
  dlg.querySelector('#cx').onclick = fechar;
  dlg.querySelector('form').onsubmit = ev => { ev.preventDefault(); const p = parseFloat(String(new FormData(ev.target).get('p') || '0').replace(/\./g, '').replace(',', '.')) || 0; fechar(); grava([{ em: 'lancamentos', o: { data: x.ex, conta: x.c, ticker: x.t, tipo: 'bonificacao', qtd: x.extra, preco: 0, custoFiscal: p, origem: 'detectado' } }], 'Aplicado'); };
  dlg.showModal();
});
function cxExtrato(o) {
  const c = o.conta, usd = estr(c), ms = cxMovs(c, o.cxTs || 0), fm = usd ? fMo(moC(c)) : R, base = usd ? o.valorUSD ?? o.valor / fxDe(moC(c)) : o.valor, desde = o.cxTs ? dLoc(o.cxTs) : CX_INI, ent = ms.filter(m => m.v > 0).reduce((t, m) => t + m.v, 0), sai = ms.filter(m => m.v < 0).reduce((t, m) => t - m.v, 0);
  return `<section class="card"><h2>Extrato do caixa <span>desde ${dBR(desde)}</span></h2>
    <div class="kv"><div>Saldo informado<b class="num">${fm(base)}</b></div><div>Saldo agora<b class="num">${fm(base + ent - sai)}</b></div><div>Entradas<b class="num">${fm(ent)}</b></div><div>Saídas<b class="num">${fm(sai)}</b></div></div>
    ${ms.length ? `<div class="colh" style="margin-top:16px"><span>Movimentos</span><span>Valor</span></div><ul class="lista">${ms.map((m, i) => `<li ${m.o && podeEditar(m.em, m.o) ? `data-cx="${i}" role="button"` : 'class="fixo"'}><span class="n">${esc(m.n)}</span><span class="v num">${m.v >= 0 ? '+' : '−'} ${fm(Math.abs(m.v))}</span><span class="d">${dBR(m.d).slice(0, 5)}${m.q ? ' · ' + fQ.format(m.q) + ' cotas × ' + R(m.u) : ''}</span></li>`).join('')}</ul>` : `<p class="vazio">Nenhum movimento desde ${dBR(desde)}</p>`}</section>`;
}
// caixa da conta = saldo informado + aportes − compras + vendas lançados depois dele
const CX_INI = '2026-12-06';
const dLoc = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let FIIH = null, FIIH_P = null;
const fiiHist = () => (FIIH_P ||= fetch('fiihist.json').then(r => (r.ok ? r.json() : null)).then(j => { FIIH = j?.fiis || {}; }).catch(() => { FIIH = {}; }));
// rendimentos de FII pagos em mês cujo total foi digitado (planilha): esse total não passa pelo caixa, então cada fundo entra aqui pelas cotas da data-com
function fiiCx(c, ini) {
  const o = [], vis = new Set(), cache = new Map(), pos = d => { if (!cache.has(d)) cache.set(d, new Map(posicoes(d).map(p => [p.conta + '|' + p.ticker, p]))); return cache.get(d); };
  const evs = []; for (const e of D.mercado?.agenda || []) if (D.ativos[e.t]?.classe === 'fii') evs.push([e.t, e.com, e.pag, e.valor, /^AMORT/.test(e.tipo) ? 'A' : 'R']);
  if (FIIH) for (const t in FIIH) if (D.ativos[t]?.classe === 'fii') for (const [com, pag, v, tp] of FIIH[t]) evs.push([t, com, pag, v, tp === 'A' ? 'A' : 'R']);
  for (const [t, com, pag, v, tp] of evs) {
    if (!com || !pag || !(v > 0) || pag <= ini || pag > HOJE) continue; const k = t + '|' + com + '|' + tp; if (vis.has(k)) continue; vis.add(k);
    if (!temMesFII(pag.slice(0, 7), c)) continue; // mês sem total digitado: o rendimento já entra como provento automático
    if (D.proventos.some(p => p.ticker === t && p.conta === c && p.dataCom === com)) continue;
    const q = pos(com).get(c + '|' + t)?.qtd || 0; if (q > 0) o.push({ d: pag, n: (tp === 'A' ? 'Amortização ' : 'Rendimento ') + t, v: q * v, q, u: v });
  }
  return o;
}
// o que mexeu no caixa da conta desde o último saldo informado (no Exterior, em dólar), do mais novo ao mais antigo
function cxMovs(c, desde = 0) {
  const usd = estr(c), fx = fxDe(moC(c)), o = [], TP = { dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento' };
  for (const a of D.aportes) if (a.conta === c && (a.ts || 0) > desde) o.push({ d: a.data || dLoc(a.ts), n: 'Aporte', em: 'aportes', o: a, v: usd ? a.usd ?? a.valor / (a.cambio || fx) : a.valor });
  for (const l of D.lancamentos) if (l.cx && l.conta === c && (l.ts || 0) > desde && (!usd || l.precoUSD != null)) o.push({ d: l.data, n: (l.tipo === 'venda' ? 'Venda ' : 'Compra ') + l.ticker, em: 'lancamentos', o: l, v: (l.tipo === 'venda' ? 1 : -1) * l.qtd * (usd ? l.precoUSD : l.precoUSD != null ? l.precoUSD * l.cambio : l.preco) });
  if (!usd) for (const r of D.rendaFixa) if (r.cx && r.conta === c && (r.ts || 0) > desde) o.push({ d: r.dataAplic || dLoc(r.ts), n: 'Aplicação ' + (r.nome || r.tipo || ''), v: -r.aporte });
  // proventos pagos entram no caixa a partir de CX_INI (os anteriores já estão no saldo importado) ou do dia seguinte ao último ajuste manual do saldo
  const d0 = desde ? dLoc(desde) : CX_INI, ini = d0 > CX_INI ? d0 : CX_INI;
  for (const p of D.proventos) if (p.conta === c && p.dataPgto > ini && p.dataPgto <= HOJE && (!usd || p.ext)) o.push({ d: p.dataPgto, n: (TP[p.tipo] || 'Provento') + ' ' + p.ticker, v: usd ? p.usdLiq || 0 : p.liquido });
  if (!usd) o.push(...fiiCx(c, ini), ...debCx(c, ini));
  return o.sort((x, y) => (x.d < y.d ? 1 : x.d > y.d ? -1 : 0));
}
// caixa das contas estrangeiras, na moeda da conta
const cxAdjME = (c, desde = 0) => cxMovs(c, desde).reduce((t, m) => t + m.v, 0);
const saldoME = c => { const o = saldoItem(c), fx = fxDe(moC(c)); return (o ? o.valorUSD ?? o.valor / fx : 0) + cxAdjME(c, o?.cxTs || 0); };
const cxAdj = (c, desde = 0) => {
  if (estr(c)) { const o = saldoItem(c), fx = fxDe(moC(c)); return o ? ((o.valorUSD ?? o.valor / fx) + cxAdjME(c, desde)) * fx - o.valor : 0; }
  return cxMovs(c, desde).reduce((t, m) => t + m.v, 0);
};
const saldoItem = c => D.outros.find(x => x.conta === c && x.tipo === 'saldo');
const saldoDe = c => { const o = saldoItem(c); return (o?.valor || 0) + cxAdj(c, o?.cxTs || 0); };
// aportes por mês e conta: fechamentos da planilha + aportes lançados nos meses seguintes
function aportesTab() {
  const F = fechs(), ult = {}; for (const f of F) if (!ult[f.conta] || f.mes > ult[f.conta]) ult[f.conta] = f.mes;
  const linhas = [];
  for (const f of F) if (filtro(f.conta) && f.aporte) linhas.push({ mes: f.mes, conta: f.conta, v: f.aporte, est: f.est });
  // depois do último mês fechado (o mês em curso): aportes lançados, ou a estimativa enquanto não houver nenhum
  for (const c of Object.keys(CONTAS)) { if (!filtro(c)) continue; let m = ult[c] ? addMes(ult[c], 1) : MES_ATUAL; for (; m <= MES_ATUAL; m = addMes(m, 1)) { const a = aporteMes(c, m); if (a.v) linhas.push({ mes: m, conta: c, v: a.v, est: a.est, pos: true }); } }
  return linhas;
}
// ---------- fechamentos automáticos: depois do último mês da planilha, o app fecha cada mês sozinho ----------
// valor = posições no fim do mês × cotação do último pregão (B3 e exterior, arquivo do robô) + renda fixa na curva naquela data + caixa
let FECHOS = null; const FCACHE = new Map();
const fimMes = m => `${m}-${new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()}`;
// renda fixa: do bruto ao líquido (tabela regressiva do IR sobre o rendimento)
function rfCard(r) {
  if (r.debAuto) return debCard(r);
  const pIR = v => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const ganho = r.valorBruto - r.aporte, isento = !(r.ir > 0), imp = isento ? 0 : Math.max(0, ganho) * r.ir, dd = r.dataAplic ? diasDe(r.dataAplic, HOJE) : null, tes = /tesouro/i.test(r.nome + ' ' + r.tipo);
  const prox = isento || dd == null ? null : [180, 360, 720].find(x => dd <= x), dProx = prox ? new Date(new Date(r.dataAplic).getTime() + (prox + 1) * 864e5).toISOString().slice(0, 10) : null;
  const nota = isento ? 'Isento de imposto de renda para pessoa física' + (/deb/i.test(r.tipo + r.nome) ? ' (debênture incentivada).' : '.')
    : prox ? `Alíquota de ${pIR(r.ir)} até ${dBR(dProx)}; a partir daí cai para ${pIR(faixaIR(prox + 1))}.` : 'Já está na menor alíquota (15%), por ter mais de 720 dias.';
  const L = (t, v, c) => `<li${c ? ` class="${c}"` : ''}><span>${t}</span><b class="num">${v}</b></li>`;
  return `<section class="card" id="cRF"><h2>Do bruto ao líquido <span>hoje</span></h2><ul class="conta4">
    ${L('Valor aplicado', R(r.aporte))}${L('Rendimento bruto', `<span class="${sinal(ganho)}">${ganho >= 0 ? '+' : '−'}${R(Math.abs(ganho))}</span>`)}${L('Valor bruto', R(r.valorBruto))}
    ${L(isento ? 'Imposto de renda (isento)' : `Imposto de renda (${pIR(r.ir)})`, isento ? R(0) : '−' + R(imp))}
    ${L('Valor líquido', R(r.valorLiquido), 'tot')}</ul>
    <p class="notaRF">${nota}${!isento && dd != null && dd < 30 ? ' Resgate antes de 30 dias também paga IOF, não incluído aqui.' : ''} Valores na curva, isto é, levando o título até o vencimento${r.autoDesde ? '' : ' (último valor informado)'}.</p>
    ${r.mtm && Math.abs(r.mtm.liquido - r.valorLiquido) > 1 ? `<ul class="conta4 mtm">${L('Se vendesse hoje, bruto', R(r.mtm.bruto))}${L('Se vendesse hoje, líquido', R(r.mtm.liquido), 'tot')}</ul><p class="notaRF">Estimativa pela taxa de mercado de ${dBR(r.mtm.data)} (${esc(r.mtm.titulo)}).</p>` : ''}
    ${tes ? `<p class="notaRF">Taxa de custódia da B3: 0,20% ao ano sobre o valor do título (cerca de ${R(r.valorBruto * 0.002)} por ano neste), cobrada à parte, em janeiro e julho ou no resgate. Não está descontada acima.${r.indexador === 'SELIC' ? ' No Tesouro Selic, os primeiros R$ 10 mil são isentos.' : ''}</p>` : ''}
  </section>`;
}
// debênture identificada: o que foi aplicado, o que já voltou e o que vale hoje; pagamentos recebidos e próximos
function debCard(r) {
  const L = (t, v, c) => `<li${c ? ` class="${c}"` : ''}><span>${t}</span><b class="num">${v}</b></li>`, isento = !(r.ir > 0);
  const ganho = r.valorLiquido + r.amort + r.juros - r.aporte, evs = r.evs.slice().reverse();
  const por = new Map(); for (const e of evs) { const x = por.get(e.d) || { d: e.d, ts: [], v: 0 }; x.ts.push(DEB_TP[e.t] || e.t); x.v += e.v; por.set(e.d, x); }
  const prox = new Map(); for (const e of r.prox) { const x = prox.get(e.d) || []; x.push(DEB_TP[e.t] || e.t); prox.set(e.d, x); }
  const nomeT = ts => [...new Set(ts)].join(' e ').toLowerCase().replace(/^./, c => c.toUpperCase());
  return `<section class="card" id="cRF"><h2>Aplicado e recebido <span>${r.debK}</span></h2><ul class="conta4">
    ${L('Valor aplicado', R(r.aporte))}${r.amort ? L('Capital devolvido (amortizações)', '+' + R(r.amort)) : ''}${L((r.evs.some(e => e.t === 'P') ? 'Cupons e prêmios recebidos' : 'Cupons recebidos') + (isento ? '' : ', líquidos'), '+' + R(r.juros))}
    ${L('Valor hoje, na curva', R(r.valorLiquido))}${L('Ganho total', `<span class="${sinal(ganho)}">${ganho >= 0 ? '+' : '−'}${R(Math.abs(ganho))} · ${Ps(r.aporte ? ganho / r.aporte : 0)}</span>`, 'tot')}</ul>
    <p class="notaRF">${isento ? 'Isento de imposto de renda (debênture incentivada). ' : ''}Valor na curva = ${r.debQest ? 'quantidade estimada' : 'quantidade'} × preço unitário do título no SND em ${dBR(DEB.d)}, que já desconta o que foi pago. Os pagamentos vêm do SND, por título, desde a sua compra.${r.debQest ? ' Confira a quantidade no extrato da corretora e, se for diferente, corrija em Editar.' : ''}</p>
    ${r.mtm && Math.abs(r.mtm.liquido - r.valorLiquido) > 1 ? `<ul class="conta4 mtm">${L('Se vendesse hoje', R(r.mtm.liquido), 'tot')}</ul><p class="notaRF">Preço indicativo da ANBIMA de ${dBR(r.mtm.data)}, com taxa de mercado de IPCA + ${fP.format(r.mtm.taxa)}.</p>` : ''}
  </section>
  <section class="card"><details class="rec"${prox.size ? ' open' : ''}><summary><h2>Pagamentos <span>${por.size} recebidos${prox.size ? ' · ' + prox.size + ' previsto' + (prox.size > 1 ? 's' : '') : ''}</span></h2></summary><ul class="lista">
    ${[...prox].map(([d, ts]) => `<li class="fixo"><span class="n">${nomeT(ts)}</span><span class="v num mut">⏳ a receber</span><span class="d">${dBR(d)}</span><span class="p num mut">valor sai no dia</span></li>`).join('')}
    ${[...por.values()].map(x => `<li class="fixo"><span class="n">${nomeT(x.ts)}</span><span class="v num">${R(x.v)}</span><span class="d">${dBR(x.d)}</span></li>`).join('')}
  </ul></details></section>`;
}
const faixaIR = dd => (dd <= 180 ? 0.225 : dd <= 360 ? 0.2 : dd <= 720 ? 0.175 : 0.15), diasDe = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
function rfLiqEm(r, b) {
  if (r.dataAplic && r.dataAplic > b) return 0;
  { const v = debLiqEm(r, b); if (v != null) return v; }
  const B0 = r._b ?? r.valorBruto, L0 = r._l ?? r.valorLiquido, I = D.mercado?.indices; if (!I?.ipca || !I?.cdi) return L0;
  const ult = Object.keys(I.ipca).sort().slice(-3).map(k => I.ipca[k]), ipcaPad = ult.reduce((x, y) => x + y, 0) / (ult.length || 1), cdiPad = Math.pow(1 + (I.selic || 0.1), 1 / 12) - 1;
  const doInicio = !r.ref && r.dataAplic && (r.origem === 'manual' || (r.taxa != null && r.indexador !== 'SELIC' && r.indexador !== 'CDI' && !/deb/i.test(r.tipo + ' ' + r.nome)));
  const a = r.ref || (doInicio ? r.dataAplic : D.rfRef || '2026-09-25'), fim = r.vencimento && r.vencimento < b ? r.vencimento : b;
  if (!(a < fim)) return doInicio ? r.aporte : L0;
  const anos = (new Date(fim) - new Date(a)) / 864e5 / 365.25, tx = r.taxa || 0;
  const f = r.indexador === 'IPCA' ? fatorIdx(I.ipca, a, fim, ipcaPad) * Math.pow(1 + tx, anos) : r.indexador === 'SELIC' ? fatorIdx(I.cdi, a, fim, cdiPad) : r.indexador === 'CDI' ? (tx > 0.3 ? fatorIdx(I.cdi, a, fim, cdiPad, tx) : fatorIdx(I.cdi, a, fim, cdiPad) * Math.pow(1 + tx, anos)) : Math.pow(1 + tx, anos);
  if (!doInicio && !r.ref && r.ir > 0 && r.dataAplic && r.aporte > 0) { const br = B0 * f; return br - Math.max(0, br - r.aporte) * faixaIR(diasDe(r.dataAplic, fim)); }
  if (!doInicio) return L0 + (B0 * f - B0) * (1 - (r.ir || 0));
  const dd = (new Date(fim) - new Date(r.dataAplic)) / 864e5, ir = r.ir > 0 ? (dd <= 180 ? 0.225 : dd <= 360 ? 0.2 : dd <= 720 ? 0.175 : 0.15) : 0, bruto = r.aporte * f;
  return bruto - Math.max(0, bruto - r.aporte) * ir;
}
function fechoAuto(c, m) {
  const F = FECHOS?.meses?.[m]; if (!F || !D.mercado?.indices) return null;
  const fim = fimMes(m); let v = 0;
  for (const p of posicoes(fim)) { if (p.conta !== c || p.qtd <= 1e-7) continue;
    if (D.ativos[p.ticker]?.classe === 'exterior') { const qm = F.usd?.[p.ticker] ? qmo(p.ticker) : moA(p.ticker), px = F.usd?.[p.ticker] || D.cotacoes.usd[p.ticker] || 0; v += p.qtd * px * fxMes(m, qm); }
    else v += p.qtd * (F.b3?.[p.ticker] || precoBRL(p.ticker) || 0); }
  for (const r of D.rendaFixa) if (r.conta === c) v += rfLiqEm(r, fim);
  for (const o of D.outros) if (o.conta === c && o.tipo !== 'emprestimo' && o.tipo !== 'poupanca') v += fim < CX_INI || o !== saldoItem(c) ? o.valor : saldoDe(c);
  // proventos com data-ex até o fim do mês e pagamento depois contam como a receber; os pagos depois do fim do mês saem do caixa
  // (o caixa usado é o de hoje); antes de CX_INI o saldo importado já traz o que foi pago até lá
  if (m >= '2026-10') { const ev = provEvs(c, fim); v += aReceber(fim, ev).tot; if (fim >= CX_INI) v -= pagosCxApos(fim, provCx(c)).tot; }
  return v;
}
// aporte do mês: o que foi lançado; sem lançamento, estimativa = compras e aplicações − vendas − proventos recebidos (nunca negativa)
function aporteMes(c, m) {
  const man = D.aportes.filter(a => a.conta === c && a.data.slice(0, 7) === m); if (man.length) return { v: man.reduce((t, a) => t + a.valor, 0), est: false };
  let s = 0;
  for (const l of D.lancamentos) { if (l.conta !== c || l.data.slice(0, 7) !== m) continue; const u = l.precoUSD != null ? l.precoUSD * l.cambio : l.preco; if (l.tipo === 'compra' || l.tipo === 'subscricao') s += l.qtd * (u || 0); else if (l.tipo === 'venda') s -= l.qtd * (u || 0); }
  for (const r of D.rendaFixa) if (r.conta === c) { if ((r.dataAplic || '').slice(0, 7) === m) s += r.aporte; if ((r.vencimento || '').slice(0, 7) === m) s -= r.valorLiquido; }
  for (const p of D.proventos) if (p.conta === c && (p.dataPgto || '').slice(0, 7) === m && p.dataPgto <= HOJE) s -= p.liquido;
  for (const f of D.rendimentosFII) if (f.conta === c && f.mes === m) s -= fiiVal(f);
  for (const r of D.rendaFixa) if (r.conta === c && r.debAuto) for (const e of r.evs || []) if (e.d.slice(0, 7) === m) s -= e.v; // juros e amortizações de debêntures
  if (c === CUSD) for (const r of D.rendaMensal) if (r.mes === m && r.usaBRL) s -= r.usaBRL;
  return { v: Math.max(0, Math.round(s * 100) / 100), est: true };
}
// fechamentos da planilha + meses fechados pelo app; os mais antigos que três meses ficam guardados e não mudam mais
function fechs() {
  const k0 = [D.lancamentos.length, D.rendaFixa.length, D.aportes.length, D.proventos.length, FECHOS ? FECHOS.em : 0, D.mercado ? D.mercado.geradoEm : 0, HIST.pend.length, localStorage.getItem('edits')?.length || 0, DEB ? DEB.d : 0].join('|');
  if (FCACHE.get('k') === k0) return FCACHE.get('v');
  const out = [...D.fechamentos], ult = {}; for (const f of D.fechamentos) if (!ult[f.conta] || f.mes > ult[f.conta]) ult[f.conta] = f.mes;
  let guard = {}; try { guard = JSON.parse(LS.getItem('fechos') || '{}') || {}; } catch (_) {} let mudou = false;
  for (const c of Object.keys(ult)) { let prim = true; for (let m = addMes(ult[c], 1); m < MES_ATUAL; m = addMes(m, 1)) {
    const k = c + '|' + m; let v = guard[k]; if (!(v > 0)) { v = fechoAuto(c, m); if (v == null) break; if (m < addMes(MES_ATUAL, -3)) { guard[k] = Math.round(v * 100) / 100; mudou = true; } }
    const a = aporteMes(c, m), o = { mes: m, conta: c, valor: v, aporte: a.v, est: a.est, auto: true };
    // troca de método (aj2: refeito quando as debêntures passaram a valer pela curva do SND): o último mês da planilha veio do extrato do banco e os seguintes são calculados pelo app; a diferença entre os dois métodos naquele mês não é ganho nem perda
    if (prim) { prim = false; const kA = (DEB ? 'aj2|' : 'aj|') + c; let aj = guard[kA]; if (typeof aj !== 'number') { const va = fechoAuto(c, ult[c]), vp = D.fechamentos.find(f => f.conta === c && f.mes === ult[c])?.valor; if (va != null && vp > 0) { aj = Math.round((va - vp) * 100) / 100; if (DEB) { guard[kA] = aj; mudou = true; } } } if (aj) o.aj = aj; }
    out.push(o);
  } }
  if (mudou) try { LS.setItem('fechos', JSON.stringify(guard)); } catch (_) {}
  FCACHE.set('k', k0); FCACHE.set('v', out); return out;
}

function destinoAno() {
  const m = new Map(); const add = (a, k, v) => { const o = m.get(a) || { acoes: 0, fiis: 0, exterior: 0, rf: 0 }; o[k] += v; m.set(a, o); };
  for (const l of D.lancamentos) { if (!filtro(l.conta) || !['compra', 'subscricao'].includes(l.tipo)) continue; const cl = D.ativos[l.ticker]?.classe; add(l.data.slice(0, 4), cl === 'fii' ? 'fiis' : cl === 'exterior' ? 'exterior' : 'acoes', l.qtd * (l.precoUSD != null ? l.precoUSD * l.cambio : l.preco)); }
  for (const r of D.rendaFixa) if (filtro(r.conta) && r.dataAplic) add(r.dataAplic.slice(0, 4), 'rf', r.aporte);
  return m;
}
function festa(titulo, sub, cels, depois) {
  const F = { R: v => R(v), Q: v => fQ.format(Math.round(v)), P: v => P(v), U: v => fUSD.format(v), E: v => fEUR.format(v) };
  dlg.innerHTML = `<div class="festa"><svg class="chk" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><path d="M15 27l8 8 14-16"/></svg><h3>${esc(titulo)}</h3><div class="mut">${esc(sub)}</div>
    <div class="vivo">${cels.map(([r, de, para, f]) => `<div><small>${esc(r)}</small><b class="num" data-de="${de}" data-para="${para}" data-f="${f}">${f === 'Q' ? fQ.format(para) : F[f](para)}</b></div>`).join('')}</div>
    <button class="ok" type="button">Pronto</button></div>`;
  const t0 = performance.now(), dur = 900, els = [...dlg.querySelectorAll('[data-para]')];
  if (!semMov.matches) { const passo = t => { const k = Math.min(1, (t - t0 - 250) / dur), e = k <= 0 ? 0 : 1 - Math.pow(1 - k, 3); for (const el of els) el.textContent = k >= 1 && el.dataset.f === 'Q' ? fQ.format(+el.dataset.para) : F[el.dataset.f](+el.dataset.de + (+el.dataset.para - +el.dataset.de) * e); if (k < 1 && dlg.querySelector('.festa')) requestAnimationFrame(passo); }; requestAnimationFrame(passo); }
  let feito = false; const fim = () => { if (feito) return; feito = true; fechar(); depois(); };
  dlg.querySelector('.ok').onclick = fim; setTimeout(() => dlg.querySelector('.festa') && fim(), 3600);
}
function abrirLancar(ini) {
  let tipo = ini || null, sub = 'bonificacao', ct = conta === 'tudo' ? ctPad() : conta, pago = 'aporte';
  const TIPOS = [['acao', '📈', 'Ação'], ['fii', '🏢', 'FII'], ['exterior', '🌎', 'Exterior'], ['rf', '🏦', 'Renda fixa'], ['aporte', '💵', 'Aporte'], ['provento', '💰', 'Provento'], ['venda', '↩️', 'Venda'], ['outros', '⚙️', 'Outros']];
  const n = x => parseFloat(String(x ?? '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  const campo = (rot, nome, extra = 'inputmode="decimal" required placeholder="0,00"') => `<label>${rot}<input name="${nome}" ${extra}></label>`;
  const menu = () => {
    dlg.innerHTML = `<div class="form"><h3>O que você quer lançar?</h3><div class="tipos">${TIPOS.filter(([k]) => k !== 'exterior' || ctEst()).map(([k, e, r]) => `<button type="button" data-k="${k}"><span>${e}</span>${r}</button>`).join('')}</div><div class="acoes" style="grid-template-columns:1fr"><button type="button" class="no" id="cx">Fechar</button></div></div>`;
    dlg.querySelectorAll('.tipos button').forEach(b => b.onclick = () => { tipo = b.dataset.k; if (tipo === 'exterior') { if (!estr(ct) || ENC.has(ct)) ct = ctEst(); } else if ((estr(ct) && (tipo === 'acao' || tipo === 'fii')) || ENC.has(ct)) ct = ctPad(); render(); });
    dlg.querySelector('#cx').onclick = fechar;
  };
  const render = () => {
    if (!tipo) return menu();
    const T = TIPOS.find(x => x[0] === tipo), compra = ['acao', 'fii', 'exterior'].includes(tipo), usd = tipo === 'exterior' || (tipo === 'venda' && estr(ct)), mo = moC(ct), sM = MO[mo].s, nM = MO[mo].n, NM = nM[0].toUpperCase() + nM.slice(1), fx0 = fxDe(mo), uF = mo === 'EUR' ? 'E' : 'U';
    const k = tipo === 'outros' ? sub : tipo;
    const contas = Object.entries(CONTAS).filter(([x]) => !ENC.has(x) && (tipo === 'exterior' ? estr(x) : tipo === 'acao' || tipo === 'fii' ? !estr(x) : true));
    const cl = { acao: 'acao', fii: 'fii', exterior: 'exterior' }[tipo];
    const lista = compra ? [...new Set([...Object.keys(D.ativos).filter(t => D.ativos[t].classe === cl), ...Object.keys((tipo === 'acao' ? D.mercado?.acoes : tipo === 'fii' ? D.mercado?.fiis : Object.fromEntries(Object.entries(D.mercado?.exterior || {}).filter(([, x]) => (x.moeda || 'USD') === mo))) || {})])].sort() : Object.keys(D.ativos).sort();
    const meus = posicoes().filter(p => p.conta === ct && p.qtd > 1e-7).map(p => p.ticker).sort();
    const pagoCom = `<label>Pago com<div class="seg" id="sP"><button type="button" data-k="aporte" class="${pago === 'aporte' ? 'on' : ''}">Aporte novo</button><button type="button" data-k="caixa" class="${pago === 'caixa' ? 'on' : ''}">Caixa da conta</button></div></label>`;
    const corpo = {
      compra: `<label>Ativo<input name="t" list="dlT" style="text-transform:uppercase" required autocomplete="off" placeholder="${tipo === 'acao' ? 'ITSA4' : tipo === 'fii' ? 'HGLG11' : mo === 'EUR' ? 'VWCE' : 'VT'}"></label><div class="info" id="inf"></div>
        <div class="g2">${campo('Quantidade', 'q', 'inputmode="decimal" required placeholder="0"')}${campo(`Preço pago${usd ? ' ' + sM : ' R$'}`, 'p')}</div>
        <div class="g2">${usd ? campo(NM + ' pago R$', 'cb', `inputmode="decimal" required value="${String((fx0 || 0).toFixed(4)).replace('.', ',')}"`) : campo('Taxas R$ (opcional)', 'tx', 'inputmode="decimal" placeholder="0,00"')}<label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div>${pagoCom}`,
      venda: `<label>Ativo<select name="t" required>${meus.map(t => `<option>${esc(t)}</option>`).join('') || '<option value="">Nenhum ativo nesta conta</option>'}</select></label><div class="info" id="inf"></div>
        <div class="g2">${campo('Quantidade', 'q', 'inputmode="decimal" required placeholder="0"')}${campo(`Preço de venda${usd ? ' ' + sM : ' R$'}`, 'p')}</div>
        <div class="g2">${usd ? campo(NM + ' do dia R$', 'cb', `inputmode="decimal" required value="${String((fx0 || 0).toFixed(4)).replace('.', ',')}"`) : '<span></span>'}<label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div>`,
      rf: `<div class="g2"><label>Tipo<select name="rt">${['Tesouro IPCA+', 'Tesouro Selic', 'Tesouro Prefixado', 'CDB', 'LCI/LCA', 'Debênture', 'CRI/CRA', 'Outro'].map(x => `<option>${x}</option>`).join('')}</select></label><label>Nome<input name="t" required autocomplete="off" placeholder="Tesouro IPCA+ 2035"></label></div>
        <div class="g2"><label>Indexador<select name="ix"><option>IPCA</option><option value="SELIC">Selic</option><option>CDI</option><option value="PRE">Prefixado</option></select></label>${campo('Taxa % a.a.', 'tx', 'inputmode="decimal" placeholder="0,00"')}</div>
        <div class="g2">${campo('Valor aplicado R$', 'v')}${campo('Vencimento', 'venc', 'type="date" required')}</div>
        <div class="g2"><label>Data da aplicação<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label><span></span></div>${pagoCom}`,
      aporte: estr(ct) ? `<div class="g2">${campo('Enviado R$', 'v')}<label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div><div class="g2">${campo('Cotação efetiva R$', 'cbE', 'inputmode="decimal" placeholder="0,0000"')}${campo('Recebido ' + sM, 'vu', 'inputmode="decimal" placeholder="0,00"')}</div><div class="info">Preencha a cotação efetiva ou o valor recebido em ${nM}: o app calcula o outro.</div>` : `<div class="g2">${campo('Valor R$', 'v')}<label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div>`,
      provento: `<div class="g2"><label>Ativo<input name="t" list="dlT" style="text-transform:uppercase" required autocomplete="off"></label><label>Data do pagamento<input name="d" type="date" value="${HOJE}" required></label></div>
        <div class="g2"><label>Tipo<select name="pt"><option value="dividendo">Dividendo</option><option value="jcp">JCP</option><option value="rendimento">Rendimento</option></select></label>${campo('Valor líquido ' + (estr(ct) ? sM : 'R$'), 'v')}</div>`,
      bonificacao: `<div class="g2"><label>Ativo<input name="t" list="dlT" style="text-transform:uppercase" required autocomplete="off"></label><label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div><div class="g2">${campo('Quantidade', 'q', 'inputmode="decimal" required')}${campo('Custo fiscal', 'p')}</div>`,
      desdobramento: `<div class="g2"><label>Ativo<input name="t" list="dlT" style="text-transform:uppercase" required autocomplete="off"></label><label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div><div class="g2">${campo('Cada 1 vira', 'f', 'inputmode="decimal" required placeholder="10"')}<span></span></div>`,
      grupamento: `<div class="g2"><label>Ativo<input name="t" list="dlT" style="text-transform:uppercase" required autocomplete="off"></label><label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div><div class="g2">${campo('Cada 1 era', 'f', 'inputmode="decimal" required placeholder="10"')}<span></span></div>`,
      conversao: `<div class="g2"><label>Ativo<input name="t" list="dlT" style="text-transform:uppercase" required autocomplete="off"></label><label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div><div class="g2">${campo('Novo ativo', 'para', 'required autocomplete="off" style="text-transform:uppercase"')}${campo('Nova quantidade', 'q', 'inputmode="decimal" required')}</div>`,
      outro: `<div class="g2"><label>Nome<input name="t" required autocomplete="off"></label><label>Tipo<select name="ot"><option value="saldo">Caixa</option><option value="poupanca">Poupança</option><option value="emprestimo">Empréstimo</option></select></label></div><div class="g2">${campo('Valor', 'v')}<label>Data<input name="d" type="date" value="${HOJE}" max="${HOJE}" required></label></div>`,
    }[compra ? 'compra' : k];
    dlg.innerHTML = `<form class="form" id="fL" method="dialog">
      <h3><button type="button" class="volta" id="vt" aria-label="Voltar">‹</button>${T[1]} ${tipo === 'venda' || tipo === 'outros' || tipo === 'aporte' || tipo === 'provento' ? T[2] : 'Comprar ' + (tipo === 'rf' ? 'renda fixa' : T[2])}</h3>
      ${tipo === 'outros' ? `<label>Evento<select id="sS">${[['bonificacao', 'Bonificação'], ['desdobramento', 'Desdobramento'], ['grupamento', 'Grupamento'], ['conversao', 'Troca de ativo'], ['outro', 'Saldo ou empréstimo']].map(([x, r]) => `<option value="${x}" ${x === sub ? 'selected' : ''}>${r}</option>`).join('')}</select></label>` : ''}
      ${contas.length > 1 ? `<label>Conta<div class="seg" id="sC">${contas.map(([x, r]) => `<button type="button" data-k="${x}" class="${x === ct ? 'on' : ''}">${r}</button>`).join('')}</div></label>` : ''}
      ${corpo}
      <datalist id="dlT">${lista.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
      <div class="vivo" id="vivo" hidden></div>
      <div class="erro" id="msg"></div>
      <div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Lançar</button></div>
    </form>`;
    const fm = dlg.querySelector('#fL'), g = nm => fm.elements[nm]?.value, vivo = dlg.querySelector('#vivo'), inf = dlg.querySelector('#inf');
    const cel = (r, v, s) => `<div><small>${r}</small><b class="num">${v}</b>${s ? `<i class="num">${s}</i>` : ''}</div>`;
    const cotDe = t => (tipo === 'exterior' || D.ativos[t]?.classe === 'exterior' ? (D.mercado?.exterior?.[t]?.preco > 0 ? (D.mercado.exterior[t].preco * fxDe(D.mercado.exterior[t].moeda || 'USD')) / fx0 : D.cotacoes.usd[t]) : D.mercado?.acoes?.[t]?.preco || D.mercado?.fiis?.[t]?.preco || D.cotacoes.brl[t]) || 0;
    let ultT = '', autoU = null;
    const calc = ev => {
      if (ev?.target?.name === 'cbE' && ev.type === 'input') autoU = 'vu'; else if (ev?.target?.name === 'vu' && ev.type === 'input') autoU = 'cbE';
      const t = String(g('t') || '').trim().toUpperCase(), q = n(g('q')), p = n(g('p')), cb = usd ? n(g('cb')) : 1, tx = n(g('tx')) || 0, v = n(g('v'));
      const pos = posicoes().find(x => x.conta === ct && x.ticker === t), tem = pos?.qtd || 0, cst = pos?.custo || 0;
      const fm$ = usd ? fMo(mo) : R; const c = carteira(), inv = c.investido || 1;
      if (inf && (compra || tipo === 'venda')) { const cq = cotDe(t);
        if (t !== ultT) { ultT = t; if (compra && cq > 0 && !g('p')) fm.elements.p.value = N(cq); }
        inf.innerHTML = t ? `${cq > 0 ? `Cotação <b class="num">${fm$(cq)}</b>` : compra && !lista.includes(t) && t.length >= 4 ? 'Ativo novo' : ''}${tem > 0 ? ` · você tem <b class="num">${fQ.format(tem)}</b> a PM <b class="num">${R(cst / tem)}</b>` : compra && cq > 0 ? ' · primeira compra nesta conta' : ''}` : ''; }
      let h = '';
      if (compra && q > 0 && p > 0) { const tot = q * p * cb + (usd ? 0 : tx), todo = c.itens.find(i => i.id === t)?.valor || 0;
        h = cel('Total da compra', R(tot), usd ? fMo(mo)(q * p) : tx ? 'com taxas' : '') + cel('Quantidade', fQ.format(tem + q), tem ? 'era ' + fQ.format(tem) : 'posição nova') + cel('Preço médio', R((cst + tot) / (tem + q)), tem ? 'era ' + R(cst / tem) : '') + cel('Na carteira', P((todo + q * p * cb) / (inv + (pago === 'aporte' ? tot : 0))), 'era ' + P(todo / inv));
      } else if (tipo === 'venda' && q > 0 && p > 0 && tem > 0) { const tot = q * p * cb, res = tot - (cst / tem) * q;
        h = cel('Total da venda', R(tot), usd ? fMo(mo)(q * p) : '') + cel('Resultado', `<span class="${sinal(res)}">${R(res)}</span>`, Ps(res / ((cst / tem) * q || 1))) + cel('Sobra', fQ.format(Math.max(0, tem - q)), 'de ' + fQ.format(tem)) + (usd ? cel('Caixa em ' + nM, fMo(mo)(saldoME(ct) + q * p), 'era ' + fMo(mo)(saldoME(ct))) : cel('Caixa da conta', R(saldoDe(ct) + tot), 'era ' + R(saldoDe(ct))));
      } else if (tipo === 'rf' && v > 0) { const venc = g('venc'), d = g('d'), a = venc > d ? (new Date(venc) - new Date(d)) / 864e5 / 365.25 : 0, taxa = (n(g('tx')) || 0) / 100, ix = g('ix');
        const aa = ix === 'IPCA' ? 1.04 * (1 + taxa) - 1 : ix === 'SELIC' ? (D.mercado?.indices?.selic || 0.1) : ix === 'CDI' ? (taxa > 0.3 ? (D.mercado?.indices?.selic || 0.1) * taxa : (D.mercado?.indices?.selic || 0.1) + taxa) : taxa;
        h = cel('Aplicado', R(v), '') + cel('Prazo', a ? a.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' anos' : '—', venc ? 'até ' + dBR(venc) : '') + (a ? cel('No vencimento', R(v * Math.pow(1 + aa, a)), ix === 'IPCA' ? 'bruto, com IPCA de 4%' : ix === 'PRE' ? 'bruto' : 'bruto, com a Selic de hoje') : '') + cel('Renda fixa na carteira', P(((c.cats.rf?.valor || 0) + v) / (inv + (pago === 'aporte' ? v : 0))), 'era ' + P((c.cats.rf?.valor || 0) / inv));
      } else if (tipo === 'aporte' && estr(ct)) { const cb2 = n(g('cbE')), vu = n(g('vu')), fx = fx0;
        if (v > 0 && autoU !== 'cbE' && cb2 > 1) { fm.elements.vu.value = N(v / cb2); autoU = 'vu'; } else if (v > 0 && autoU !== 'vu' && vu > 0) { fm.elements.cbE.value = (v / vu).toFixed(4).replace('.', ','); autoU = 'cbE'; }
        const us = n(g('vu')), ce = n(g('cbE')), cu = saldoME(ct);
        if (v > 0 && us > 0 && ce > 1) h = cel('Caixa em ' + nM, fMo(mo)(cu + us), 'era ' + fMo(mo)(cu)) + cel('Cotação efetiva', 'R$ ' + ce.toFixed(4).replace('.', ','), fx > 1 ? `${Ps(ce / fx - 1)} sobre o comercial` : '') + (fx > 1 ? cel('Custo do câmbio', R(v - us * fx), 'spread e IOF, frente a R$ ' + fx.toFixed(4).replace('.', ',')) : '') + cel('Aportado em ' + (g('d') || HOJE).slice(0, 4), R(aportesTab().filter(x => x.conta === ct && x.mes.startsWith((g('d') || HOJE).slice(0, 4))).reduce((t, x) => t + x.v, 0) + v), 'nesta conta');
      } else if (tipo === 'aporte' && v > 0) { const ano = (g('d') || HOJE).slice(0, 4), noAno = aportesTab().filter(x => x.conta === ct && x.mes.startsWith(ano)).reduce((s, x) => s + x.v, 0);
        h = cel('Caixa ' + CONTAS[ct], R(saldoDe(ct) + v), 'era ' + R(saldoDe(ct))) + cel('Aportado em ' + ano, R(noAno + v), 'nesta conta');
      }
      vivo.hidden = !h; vivo.innerHTML = h;
      const sp = dlg.querySelector('#sP [data-k="caixa"]'); if (sp) sp.textContent = 'Caixa ' + (usd ? fMo(mo)(saldoME(ct)) : R(saldoDe(ct)));
    };
    fm.addEventListener('input', calc); fm.addEventListener('change', calc); calc();
    dlg.querySelector('#vt').onclick = () => { tipo = null; render(); };
    dlg.querySelectorAll('#sC button').forEach(b => b.onclick = () => { ct = b.dataset.k; try { if (!estr(ct)) localStorage.setItem('ctLanc', ct); } catch (_) {} if (tipo === 'venda' || tipo === 'aporte' || tipo === 'exterior' || tipo === 'provento') render(); else { dlg.querySelectorAll('#sC button').forEach(x => x.classList.toggle('on', x === b)); calc(); } });
    dlg.querySelectorAll('#sP button').forEach(b => b.onclick = () => { pago = b.dataset.k; dlg.querySelectorAll('#sP button').forEach(x => x.classList.toggle('on', x === b)); calc(); });
    const sS = dlg.querySelector('#sS'); if (sS) sS.onchange = () => { sub = sS.value; render(); };
    dlg.querySelector('#cx').onclick = fechar;
    fm.onsubmit = e => {
      e.preventDefault(); const f = new FormData(e.target);
      const msg = dlg.querySelector('#msg'); const erro = t => { msg.textContent = t; };
      const d = f.get('d'); const nome = String(f.get('t') ?? '').trim(); const t = nome.toUpperCase(); const ts = Date.now();
      const pos0 = posicoes().find(x => x.conta === ct && x.ticker === t), tem = pos0?.qtd || 0, cst = pos0?.custo || 0, cx0 = saldoDe(ct);
      const itens = []; let fe;
      const apNovo = (v, us, cb) => itens.push({ em: 'aportes', o: { data: d, conta: ct, valor: v, ...(us ? { usd: us, cambio: cb } : {}), ts, origem: 'manual', auto1: true } });
      if (k === 'aporte' && estr(ct)) {
        const v = n(f.get('v')); let us = n(f.get('vu')), ce = n(f.get('cbE')); if (!(v > 0)) return erro('Valor em reais inválido');
        if (!(us > 0) && ce > 1) us = v / ce; if (!(ce > 1) && us > 0) ce = v / us; if (!(us > 0) || !(ce > 1)) return erro('Informe a cotação efetiva ou o valor recebido em ' + nM);
        if (D.aportes.some(x => x.conta === ct && x.data === d && Math.abs(x.valor - v) < 0.01)) return erro('Já lançado');
        const cu0 = saldoME(ct);
        itens.push({ em: 'aportes', o: { data: d, conta: ct, valor: v, usd: +us.toFixed(2), cambio: +(v / us).toFixed(4), ts, origem: 'manual' } });
        fe = ['Aporte lançado', `${CONTAS[ct]} · ${dBR(d)}`, [['Enviado', 0, v, 'R'], ['Recebido', 0, us, uF], ['Caixa em ' + nM, cu0, cu0 + us, uF]]];
      } else if (k === 'aporte') {
        const v = n(f.get('v')); if (!(v > 0)) return erro('Valor inválido');
        if (D.aportes.some(x => x.conta === ct && x.data === d && Math.abs(x.valor - v) < 0.01)) return erro('Já lançado');
        itens.push({ em: 'aportes', o: { data: d, conta: ct, valor: v, ts, origem: 'manual' } });
        fe = ['Aporte lançado', `${CONTAS[ct]} · ${dBR(d)}`, [['Valor', 0, v, 'R'], ['Caixa da conta', cx0, cx0 + v, 'R']]];
      } else if (k === 'provento') {
        const v = n(f.get('v')); if (!(v > 0)) return erro('Valor inválido');
        if (D.proventos.some(x => x.ticker === t && x.conta === ct && x.dataPgto === d && Math.abs(x.liquido - v) < 0.01)) return erro('Já lançado');
        if (estr(ct)) { const fxp = fxMes(d.slice(0, 7), mo); itens.push({ em: 'proventos', o: { ticker: t, conta: ct, dataPgto: d, dataCom: d, tipo: 'dividendo', liquido: v * fxp, bruto: v * fxp, valorUnit: tem ? (v * fxp) / tem : 0, qtdBase: tem, ext: true, usdLiq: v, origem: 'manual' } }); fe = ['Provento lançado', `${t} · ${CONTAS[ct]}`, [['Valor líquido', 0, v, uF]]]; }
        else { itens.push({ em: 'proventos', o: { ticker: t, conta: ct, dataPgto: d, dataCom: d, tipo: f.get('pt'), liquido: v, bruto: f.get('pt') === 'jcp' ? v / kJCP(d) : v, valorUnit: tem ? v / tem : 0, qtdBase: tem, origem: 'manual' } });
        fe = ['Provento lançado', `${t} · ${CONTAS[ct]}`, [['Valor líquido', 0, v, 'R']]]; }
      } else if (k === 'outro') {
        const v = n(f.get('v')); if (!(v > 0)) return erro('Valor inválido');
        if (D.outros.some(x => x.conta === ct && x.nome === nome)) return erro('Já existe');
        itens.push({ em: 'outros', o: { conta: ct, nome, tipo: f.get('ot'), valor: v, aporte: v, origem: 'manual' } });
      } else if (k === 'rf') {
        const v = n(f.get('v')), tx = n(f.get('tx')), rt = f.get('rt'); if (!(v > 0)) return erro('Valor inválido');
        if (!(f.get('venc') > d)) return erro('Vencimento inválido');
        if (D.rendaFixa.some(x => x.conta === ct && x.nome === nome && x.dataAplic === d && Math.abs(x.aporte - v) < 0.01)) return erro('Já lançado');
        if (pago === 'caixa' && v > cx0 + 0.005) return erro('Caixa insuficiente: use Aporte novo');
        if (pago === 'aporte') apNovo(v);
        const isento = /LCI|Debênture|CRI/.test(rt);
        itens.push({ em: 'rendaFixa', o: { conta: ct, tipo: rt === 'Debênture' ? 'Debênture' : nome, nome, indexador: f.get('ix'), taxa: isFinite(tx) ? tx / 100 : null, dataAplic: d, vencimento: f.get('venc'), aporte: v, valorBruto: v, valorLiquido: v, ir: isento ? 0 : 0.15, cx: true, ts, origem: 'manual' } });
        const rf0 = carteira().cats.rf?.valor || 0;
        fe = ['Aplicação lançada', `${nome} · ${CONTAS[ct]}`, [['Aplicado', 0, v, 'R'], ['Renda fixa', rf0, rf0 + v, 'R']]];
      } else if (k === 'desdobramento' || k === 'grupamento') {
        const fa = n(f.get('f')); if (!(fa > 0)) return erro('Proporção inválida'); if (!tem) return erro('Sem posição nesta conta');
        if (D.lancamentos.some(x => x.ticker === t && x.conta === ct && x.data === d && x.tipo === k)) return erro('Já lançado');
        itens.push({ em: 'lancamentos', o: { data: d, conta: ct, ticker: t, tipo: k, fator: k === 'grupamento' ? 1 / fa : fa, origem: 'manual' } });
      } else if (k === 'conversao') {
        const q = n(f.get('q')), para = String(f.get('para')).trim().toUpperCase(); if (!(q > 0) || !para || para === t) return erro('Dados inválidos'); if (!tem) return erro('Sem posição nesta conta');
        if (D.lancamentos.some(x => x.ticker === t && x.conta === ct && x.tipo === k && x.para === para)) return erro('Já lançado');
        if (!D.ativos[para]) D.ativos[para] = { ...(D.ativos[t] || {}) };
        itens.push({ em: 'lancamentos', o: { data: d, conta: ct, ticker: t, tipo: k, para, qtd: tem, qtdPara: q, origem: 'manual' } });
      } else if (k === 'bonificacao') {
        const q = n(f.get('q')), p = n(f.get('p')); if (!(q > 0) || !(p >= 0)) return erro('Quantidade ou custo inválido');
        if (D.lancamentos.some(x => x.ticker === t && x.conta === ct && x.data === d && x.tipo === k && x.qtd === q)) return erro('Já lançado');
        itens.push({ em: 'lancamentos', o: { data: d, conta: ct, ticker: t, tipo: k, qtd: q, preco: 0, custoFiscal: p, origem: 'manual' } });
      } else {
        const tp = tipo === 'venda' ? 'venda' : 'compra', q = n(f.get('q')), p = n(f.get('p')), cb = usd ? n(f.get('cb')) : 1, tx = usd ? 0 : n(f.get('tx')) || 0;
        if (!t) return erro('Informe o ativo'); if (!(q > 0) || !(p > 0)) return erro('Quantidade ou preço inválido'); if (usd && !(cb > 1)) return erro('Câmbio inválido');
        if (tp === 'venda' && q > tem + 1e-9) return erro(`Só há ${fQ.format(tem)} nesta conta`);
        if (D.lancamentos.some(x => x.ticker === t && x.conta === ct && x.data === d && x.tipo === tp && x.qtd === q)) return erro('Já lançado');
        const tot = q * p * cb + tx;
        if (tp === 'compra') { if (pago === 'caixa' && (usd ? q * p > saldoME(ct) + 0.005 : tot > cx0 + 0.005)) return erro('Caixa insuficiente: use Aporte novo'); if (pago === 'aporte') apNovo(tot, usd ? q * p : 0, cb); }
        if (!D.ativos[t]) D.ativos[t] = { classe: usd ? 'exterior' : tipo === 'fii' ? 'fii' : tipo === 'acao' ? 'acao' : /11$/.test(t) ? 'fii' : 'acao', setor: '', ...(usd ? { moeda: mo } : {}) };
        const pe = usd ? p : (q * p + tx) / q;
        itens.push({ em: 'lancamentos', o: usd ? { data: d, conta: ct, ticker: t, tipo: tp, qtd: q, precoUSD: p, cambio: cb, classe: 'exterior', moeda: mo, cx: true, ts, origem: 'manual' } : { data: d, conta: ct, ticker: t, tipo: tp, qtd: q, preco: pe, classe: D.ativos[t].classe, ...(tx ? { precoPago: p, taxas: tx } : {}), cx: true, ts, origem: 'manual' } });
        if (usd) { if (!D.cotacoes.usd[t]) D.cotacoes.usd[t] = cotDe(t) || p; } else if (!D.cotacoes.brl[t]) D.cotacoes.brl[t] = cotDe(t) || p;
        fe = tp === 'compra' ? ['Compra lançada', `${t} · ${CONTAS[ct]}`, [['Quantidade', tem, tem + q, 'Q'], ['Preço médio', tem ? cst / tem : 0, (cst + tot) / (tem + q), 'R'], ['Total investido no ativo', cst, cst + tot, 'R']]]
          : ['Venda lançada', `${t} · ${CONTAS[ct]}`, [['Quantidade', tem, tem - q, 'Q'], ['Resultado', 0, q * p * cb - (cst / tem) * q, 'R'], usd ? ['Caixa em ' + nM, saldoME(ct), saldoME(ct) + q * p, uF] : ['Caixa da conta', cx0, cx0 + q * p * cb, 'R']]];
      }
      for (const { em, o } of itens) D[em].push(o);
      MAN.set([...MAN.get(), ...itens]);
      const desfaz = () => { const m = MAN.get(); for (const { em, o } of itens) { const i = D[em].indexOf(o); if (i >= 0) D[em].splice(i, 1); const j = m.findIndex(x => JSON.stringify(x.o) === JSON.stringify(o)); if (j >= 0) m.splice(j, 1); } MAN.set(m); mostrar(); };
      mostrar();
      if (fe) festa(fe[0], fe[1], fe[2], () => toast('Lançado', desfaz)); else { fechar(); toast('Lançado', desfaz); }
    };
  };
  render(); dlg.showModal();
}

// ---------- editar ou excluir um lançamento (tela do ativo e extrato do caixa) ----------
// feito no app: troca o próprio registro; vindo da planilha: guarda uma correção, sem mexer na base. Tudo passa pelo Histórico
const ED_NOME = { compra: 'Compra', venda: 'Venda', subscricao: 'Subscrição', bonificacao: 'Bonificação', desdobramento: 'Desdobramento', grupamento: 'Grupamento', conversao: 'Conversão', dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento' };
const edManual = (em, o) => { const t = o._m ?? JSON.stringify(o); return MAN.get().findIndex(m => m.em === em && JSON.stringify(m.o) === t); };
const podeEditar = (em, o) => !!o && o.tipo !== 'entrada' && (em === 'aportes' || em === 'proventos' ? (em === 'proventos' && (o.rep || o.est)) ? false : edManual(em, o) >= 0 || (em === 'proventos' && !o.auto && !o.rep) : true);
// vendas que ficariam sem saldo no dia
const semSaldo = () => { const s = new Set(), v = D.lancamentos.filter(l => l.tipo === 'venda' || l.tipo === 'conversao'); for (const d of new Set(v.map(l => l.data))) for (const p of posicoes(d)) if (p.qtd < -1e-6) s.add(p.conta + '|' + p.ticker + '|' + d); return s; };
function abrirEdicao(em, o) {
  const n = x => parseFloat(String(x ?? '').replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.')), im = edManual(em, o), lan = em === 'lancamentos', prv = em === 'proventos', me = lan ? o.precoUSD != null : estr(o.conta), mo = moC(o.conta), sM = MO[me ? mo : 'BRL']?.s || 'R$';
  const q = v => String(+(+v || 0).toFixed(6)).replace('.', ','), cp = (r, k, v, ex = '') => `<label>${r}<input name="${k}" inputmode="decimal" required value="${v}"${ex}></label>`, dt = (r, k, max = HOJE) => `<label>${r}<input name="${k}" type="date" value="${o[k] || ''}"${max ? ` max="${max}"` : ''} required></label>`;
  const nome = lan || prv ? ED_NOME[o.tipo] || 'Lançamento' : 'Aporte', cv = lan && ['compra', 'venda', 'subscricao'].includes(o.tipo), taxa = cv && !me && o.tipo !== 'venda', pU = v => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? N(v) : q(v));
  const linkado = lan && o.tipo === 'compra' && o.ts ? D.aportes.find(a => a.auto1 && a.ts === o.ts && a.conta === o.conta) : null;
  const corpo = cv ? `<div class="g2">${cp('Quantidade', 'qtd', q(o.qtd))}${cp((o.tipo === 'venda' ? 'Preço de venda ' : 'Preço pago ') + sM, 'pr', pU(me ? o.precoUSD : o.precoPago ?? o.preco ?? 0))}</div><div class="g2">${me ? cp('Câmbio R$', 'cambio', String((o.cambio || 0).toFixed(4)).replace('.', ',')) : taxa ? cp('Taxas R$', 'tx', N(o.taxas || 0)) : '<span></span>'}${dt('Data', 'data')}</div>`
    : lan && o.tipo === 'bonificacao' ? `<div class="g2">${cp('Quantidade recebida', 'qtd', q(o.qtd))}${cp('Custo por ação (IR)', 'cf', pU(o.custoFiscal || 0))}</div>${dt('Data', 'data')}`
    : lan && o.fator ? `<div class="g2">${cp(o.tipo === 'grupamento' ? 'Quantas viram 1' : 'Cada 1 vira', 'fa', q(o.tipo === 'grupamento' && o.fator < 1 ? 1 / o.fator : o.fator))}${dt('Data', 'data')}</div>`
    : lan ? `<div class="g2">${o.qtdPara ? cp('Nova quantidade', 'qp', q(o.qtdPara)) : '<span></span>'}${dt('Data', 'data')}</div>`
    : prv ? `<div class="g2">${cp('Valor líquido ' + sM, 'vl', N(o.ext ? o.usdLiq || 0 : o.liquido))}${dt('Pagamento', 'dataPgto', '')}</div>`
    : `<div class="g2">${cp('Valor R$', 'vl', N(o.valor))}${dt('Data', 'data')}</div>${o.usd ? cp('Recebido ' + sM, 'us', N(o.usd)) : ''}`;
  const semDel = prv && o.auto;
  dlg.innerHTML = `<form class="form" id="fEd" method="dialog"><h3>${nome}${o.ticker ? ' · ' + esc(o.ticker) : ''}</h3><p class="hd">${CONTAS[o.conta] || ''}${im < 0 ? ' · veio da planilha' : prv && o.auto ? ' · automático' : ''}</p>${corpo}
    ${linkado ? `<p class="hd">O aporte de ${R(linkado.valor)} lançado junto acompanha a mudança.</p>` : ''}<div class="vivo" id="vEd" hidden></div><div class="erro" id="msg"></div>
    ${semDel ? '' : '<button type="button" class="mini" id="edDel" style="color:var(--neg);align-self:flex-start">Excluir</button>'}<div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Salvar</button></div></form>`;
  const fm = dlg.querySelector('#fEd'), msg = dlg.querySelector('#msg'), g = k => fm.elements[k]?.value; dlg.querySelector('#cx').onclick = fechar;
  // campos que mudam; valor null apaga o campo
  const le = () => { const d = g('data') || g('dataPgto'); if (!d) return 'Data inválida';
    if (cv) { const Q = n(g('qtd')), p = n(g('pr')); if (!(Q > 0) || !(p > 0)) return 'Quantidade ou preço inválido'; if (me) { const cb = n(g('cambio')); if (!(cb > 0)) return 'Câmbio inválido'; return { data: d, qtd: Q, precoUSD: p, cambio: cb }; }
      const tx = taxa ? n(g('tx')) || 0 : 0; if (tx < 0) return 'Taxa inválida'; return { data: d, qtd: Q, preco: (Q * p + tx) / Q, ...(taxa && (tx > 0 || o.taxas) ? { precoPago: tx ? p : null, taxas: tx || null } : {}) }; }
    if (lan && o.tipo === 'bonificacao') { const Q = n(g('qtd')), c = n(g('cf')); return Q > 0 && c >= 0 ? { data: d, qtd: Q, custoFiscal: c } : 'Quantidade ou custo inválido'; }
    if (lan && o.fator) { const f = n(g('fa')); return f > 0 ? { data: d, fator: o.tipo === 'grupamento' && o.fator < 1 ? 1 / f : f, qtdApos: null } : 'Proporção inválida'; }
    if (lan) { const Q = o.qtdPara ? n(g('qp')) : 0; return o.qtdPara && !(Q > 0) ? 'Quantidade inválida' : { data: d, ...(Q ? { qtdPara: Q } : {}) }; }
    const v = n(g('vl')); if (!(v > 0)) return 'Valor inválido';
    if (prv) { const k = v / ((o.ext ? o.usdLiq : o.liquido) || v); return { dataPgto: d, liquido: o.ext ? o.liquido * k : v, bruto: (o.bruto || o.liquido) * k, valorUnit: (o.valorUnit || 0) * k, ...(o.ext ? { usdLiq: v } : {}), fixo: true, dtEst: null }; }
    const u = o.usd ? n(g('us')) : 0; return o.usd && !(u > 0) ? 'Valor recebido inválido' : { data: d, valor: v, ...(u ? { usd: u, cambio: +(v / u).toFixed(4) } : {}) }; };
  const lim = x => { const y = { ...x }; for (const k in y) if (y[k] === null || k === '_k0' || k === '_c' || k === '_k' || k === 'dtRol') delete y[k]; return y; };
  const ap = mud => { const tot = mud && cv ? mud.qtd * (me ? mud.precoUSD * mud.cambio : mud.preco) : 0; return { ...linkado, data: mud.data, valor: tot, ...(linkado.usd ? { usd: mud.qtd * mud.precoUSD, cambio: mud.cambio } : {}) }; };
  if (cv) { const viv = () => { const x = le(), v = dlg.querySelector('#vEd'); v.hidden = typeof x === 'string'; if (!v.hidden) v.innerHTML = `<div><small>Total</small><b class="num">${R(x.qtd * (me ? x.precoUSD * x.cambio : x.preco))}</b><i class="num">era ${R(o.qtd * (me ? o.precoUSD * o.cambio : o.preco))}</i></div>`; }; fm.addEventListener('input', viv); viv(); }
  const grava = mud => { // mud = null: excluir
    const antes = localStorage.getItem('manuais') || '[]', L = MAN.get();
    if (lan) { const l0 = D.lancamentos, a = semSaldo(); D.lancamentos = mud ? l0.map(l => (l === o ? lim({ ...o, ...mud }) : l)) : l0.filter(l => l !== o); let b; try { b = [...semSaldo()].filter(x => !a.has(x)); } finally { D.lancamentos = l0; }
      if (b.length) { const [, t, d] = b[0].split('|'); msg.textContent = `${t} ficaria sem saldo para a saída de ${dBR(d)}.`; return; } }
    if (im >= 0) { if (mud) L[im] = { em, o: lim({ ...JSON.parse(o._m ?? JSON.stringify(o)), ...mud }) }; else L.splice(im, 1);
      if (linkado) { const j = edManual('aportes', linkado); const t = linkado._m ?? JSON.stringify(linkado), k = L.findIndex(m => m.em === 'aportes' && JSON.stringify(m.o) === t); if (j >= 0 && k >= 0) { if (mud) L[k] = { em: 'aportes', o: lim(ap(mud)) }; else L.splice(k, 1); } } }
    else { const cc = lan ? 'corrLanc' : 'corrProv', k = o._k0 || (lan ? lancK(o) : provK(o)), velho = L.filter(m => m.em === cc && m.o?.k === k && m.o.set).reduce((x, m) => ({ ...x, ...m.o.set }), {}), resto = L.filter(m => !(m.em === cc && m.o?.k === k));
      L.length = 0; L.push(...resto, { em: cc, o: mud ? { k, set: { ...velho, ...mud } } : { k, del: true } }); }
    histFecha(); HIST.fixo = { t: `${nome} ${mud ? 'editad' : 'excluíd'}${/^(Compra|Venda|Subscrição|Bonificação|Conversão)$/.test(nome) ? 'a' : 'o'}`, d: [o.ticker, CONTAS[o.conta], dBR(o.data || o.dataPgto)].filter(Boolean).join(' · ') };
    MAN.set(L); histFecha(); const y = scrollY; fechar(); reinicia(); scrollTo(0, y);
    toast(mud ? 'Salvo' : nome + ' excluíd' + (/a$|ção$|são$/.test(nome) ? 'a' : 'o'), () => { HIST.fixo = { t: 'Edição desfeita', d: [nome, o.ticker].filter(Boolean).join(' · ') }; LS.setItem('manuais', antes); histFecha(); reinicia(); }); };
  let conf = false; const del = dlg.querySelector('#edDel'); if (del) del.onclick = () => { if (!conf) { conf = true; del.textContent = 'Toque de novo para excluir'; return; } grava(null); };
  fm.onsubmit = e => { e.preventDefault(); const x = le(); if (typeof x === 'string') { msg.textContent = x; return; } grava(x); };
  dlg.showModal();
}
// aplicação de renda fixa lançada no app: excluir também acerta os ajustes guardados por posição na lista
function excluiRF(i) {
  const r = D.rendaFixa[i], im = edManual('rendaFixa', r); if (im < 0) return; const antes = [localStorage.getItem('manuais') || '[]', localStorage.getItem('edits') || '{}'], L = MAN.get(); L.splice(im, 1);
  const lk = r.ts && D.aportes.find(a => a.auto1 && a.ts === r.ts && a.conta === r.conta); if (lk) { const t = lk._m ?? JSON.stringify(lk), k = L.findIndex(m => m.em === 'aportes' && JSON.stringify(m.o) === t); if (k >= 0) L.splice(k, 1); }
  const E = EDI.get(), E2 = {}; for (const k in E) { if (!k.startsWith('rf')) { E2[k] = E[k]; continue; } const j = +k.slice(2); if (j !== i) E2['rf' + (j > i ? j - 1 : j)] = E[k]; }
  histFecha(); HIST.fixo = { t: 'Aplicação excluída', d: [r.nome || r.tipo, CONTAS[r.conta], fBRL.format(r.aporte)].join(' · ') }; MAN.set(L); if (JSON.stringify(E) !== JSON.stringify(E2)) EDI.set(E2); histFecha(); fechar(); catSel = 'rf'; location.hash = 'carteira'; reinicia();
  toast('Aplicação excluída', () => { HIST.fixo = { t: 'Exclusão desfeita', d: r.nome || r.tipo }; LS.setItem('manuais', antes[0]); LS.setItem('edits', antes[1]); histFecha(); reinicia(); });
}

// ---------- edição de saldos ----------
const EDI = { get: () => { try { return JSON.parse(LS.getItem('edits') || '{}'); } catch (_) { return {}; } }, set: v => { try { LS.setItem('edits', JSON.stringify(v)); } catch (_) {} } };
function aplicaEdits() { for (const [id, e] of Object.entries(EDI.get())) { const o = id.startsWith('rf') ? D.rendaFixa[+id.slice(2)] : D.outros[+id.slice(2)]; if (o) Object.assign(o, e); } }
function editar(it) {
  const o = it.outro || it.rf, rf = !!it.rf; const n = x => parseFloat(String(x ?? '').replace(/\./g, '').replace(',', '.'));
  // saldo da conta no exterior: informado em dólar; o valor em reais é sempre a conversão pelo dólar de agora
  const usd = !rf && o.tipo === 'saldo' && estr(o.conta), moS = moC(o.conta), fx = fxDe(moS);
  dlg.innerHTML = `<form class="form" id="fE" method="dialog"><h3>Editar</h3>
    <label>Nome<input name="nome" value="${esc(rf ? o.tipo : o.nome)}" required autocomplete="off"></label>
    ${rf && ehDeb(o) ? `<div class="g2"><label>Código do título<input name="dk" autocomplete="off" autocapitalize="characters" placeholder="ex.: ECHP12" value="${esc(o.debK || o.deb || '')}"></label><label>Quantidade<input name="dq" inputmode="numeric" value="${o.debQ || o.q || ''}"></label></div><p class="vazio">Com código e quantidade, valor, juros e amortizações passam a vir sozinhos do SND. Os dois estão no extrato da corretora.</p>` : ''}
    <div class="g2"${rf && o.debAuto ? ' hidden' : ''}><label>${rf ? 'Valor líquido hoje' : usd ? `Saldo em ${MO[moS].n} (${MO[moS].s})` : 'Valor'}<input name="v" inputmode="decimal" required value="${N(rf ? o.valorLiquido : usd ? saldoME(o.conta) : it.valor)}"></label><label>${rf ? 'Valor bruto hoje' : 'Conta'}${rf ? `<input name="vb" inputmode="decimal" required value="${N(o.valorBruto)}">` : `<select name="ct">${Object.entries(CONTAS).map(([k, x]) => `<option value="${k}" ${k === o.conta ? 'selected' : ''}>${x}</option>`).join('')}</select>`}</label></div>
    ${usd ? `<div class="vivo"><div><small>Em reais, pelo ${MO[moS].n} de agora (${fCam.format(fx)})</small><b class="num" id="eBRL">—</b></div></div>` : ''}
    <div class="erro" id="msg"></div>
    ${rf && edManual('rendaFixa', o) >= 0 ? '<button type="button" class="mini" id="rfDel" style="color:var(--neg);align-self:flex-start">Excluir aplicação</button>' : ''}<div class="acoes"><button type="button" class="no" id="cx">Cancelar</button><button class="ok">Salvar</button></div></form>`;
  dlg.querySelector('#cx').onclick = fechar;
  { let cf = false; const dl = dlg.querySelector('#rfDel'); if (dl) dl.onclick = () => { if (!cf) { cf = true; dl.textContent = 'Toque de novo para excluir'; return; } excluiRF(+it.id.slice(2)); }; }
  if (usd) { const vv = () => { const x = n(dlg.querySelector('[name=v]').value); dlg.querySelector('#eBRL').textContent = x >= 0 ? fBRL.format(x * fx) : '—'; }; dlg.querySelector('[name=v]').addEventListener('input', vv); vv(); }
  dlg.querySelector('#fE').onsubmit = e => {
    e.preventDefault(); const f = new FormData(e.target); const v = n(f.get('v')); if (!(v >= 0)) { dlg.querySelector('#msg').textContent = 'Valor inválido'; return; }
    const dk = semAcU(f.get('dk') || '').replace(/[^A-Z0-9]/g, ''), dq = Math.round(n(f.get('dq')));
    const novo = rf && o.debAuto ? { tipo: String(f.get('nome')).trim(), ...(dk ? { deb: dk } : {}), ...(dq > 0 ? { q: dq } : {}) } : rf ? { tipo: String(f.get('nome')).trim(), valorLiquido: v, valorBruto: n(f.get('vb')) || v, ref: HOJE, ...(dk ? { deb: dk } : {}), ...(dq > 0 ? { q: dq } : {}) } : { nome: String(f.get('nome')).trim(), valor: usd ? v * fx : v, conta: f.get('ct'), ...(o.tipo === 'saldo' ? { cxTs: Date.now(), ...(usd ? { valorUSD: v } : o.valorUSD != null ? { valorUSD: v / fx } : {}) } : {}) };
    const antes = {}; for (const k in novo) antes[k] = o[k];
    const grava = x => { Object.assign(o, x); if (rf) { o._b = o.valorBruto; o._l = o.valorLiquido; } const m = EDI.get(); m[it.id] = { ...(m[it.id] || {}), ...x }; EDI.set(m); };
    grava(novo); fechar(); mostrar(); toast('Salvo', () => { grava(antes); mostrar(); });
    if (rf && (novo.deb || novo.q) && D.mercado) { DEB_P = null; debCarrega().then(() => { try { autoRF(D.mercado); } catch (_) {} mostrar(); }); }
  };
  dlg.showModal();
}

// ---------- mercado automático (arquivo gravado pelo robô) ----------
// renda fixa: valor "na curva" (levando ao vencimento) atualizado sozinho pelos índices do Banco Central
function fatorIdx(tab, a, b, padrao, mult = 1) {
  let f = 1, [y, mo] = a.slice(0, 7).split('-').map(Number); const fim = b.slice(0, 7);
  for (let i = 0; i < 600; i++) { const k = `${y}-${String(mo).padStart(2, '0')}`, n = new Date(y, mo, 0).getDate(); const ini = k === a.slice(0, 7) ? +a.slice(8) : 1, ate = k === fim ? +b.slice(8) : n + 1; f *= Math.pow(1 + (tab[k] ?? padrao) * mult, Math.max(0, ate - ini) / n); if (k === fim) break; if (++mo > 12) { mo = 1; y++; } }
  return f;
}
// a série mensal do Banco Central traz o mês em curso acumulado só até o último dia publicado: leva ao mês cheio no mesmo ritmo,
// para a proporção de dias de fatorIdx dar o acumulado certo. Os dias úteis já somados saem do próprio número, pela Selic
function cdiCheio(I) {
  const k = Object.keys(I?.cdi || {}).sort().pop(), v = I?.cdi?.[k]; if (!(v > 0) || !(I.selic > 0) || I.cdiOk) return I; I.cdiOk = true;
  const [y, m] = k.split('-').map(Number), fer = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']); let t = 0;
  for (let d = 1, n = new Date(y, m, 0).getDate(); d <= n; d++) if (![0, 6].includes(new Date(y, m - 1, d).getDay()) && !fer.has(k.slice(5) + '-' + String(d).padStart(2, '0'))) t++;
  const u = Math.round(Math.log(1 + v) / (Math.log(1 + I.selic - 0.001) / 252));
  if (u > 0 && u < t * (k < MES_ATUAL ? 0.8 : 1)) I.cdi = { ...I.cdi, [k]: Math.pow(1 + v, t / u) - 1 };
  return I;
}
function autoRF(M) {
  // índice incompleto (falha do Banco Central no robô): usa a última série boa guardada neste aparelho
  const okI = x => x && Object.keys(x.ipca || {}).length >= 60 && Object.keys(x.cdi || {}).length >= 12; let I = M.indices;
  try { if (okI(I)) localStorage.setItem('idxOK', JSON.stringify({ ipca: I.ipca, cdi: I.cdi, selic: I.selic })); else { const g = JSON.parse(localStorage.getItem('idxOK') || 'null'); if (okI(g)) I = { ...I, ...g, ...(I.selic ? { selic: I.selic } : {}) }; } } catch (_) {}
  if (!okI(I)) return; IDX = I;
  for (const a of new Set(Object.keys(I.ipca).map(k => k.slice(0, 4)))) { const ms = Object.keys(I.ipca).filter(k => k.startsWith(a)); if (ms.length === 12) IPCA[a] = ms.reduce((f, k) => f * (1 + I.ipca[k]), 1) - 1; }
  const ult = Object.keys(I.ipca).sort().slice(-3).map(k => I.ipca[k]); const ipcaPad = ult.reduce((x, y) => x + y, 0) / (ult.length || 1), cdiPad = Math.pow(1 + (I.selic || 0.1), 1 / 12) - 1;
  const base0 = D.rfRef || '2026-09-25'; // data em que os valores da planilha foram atualizados pela última vez (estimada pela própria curva)
  for (const r of D.rendaFixa) {
    if (r._b == null) { r._b = r.valorBruto; r._l = r.valorLiquido; }
    // títulos sem cupom e com taxa conhecida: curva desde a compra; os demais: último valor informado, corrigido dali em diante
    const doInicio = !r.ref && r.dataAplic && (r.origem === 'manual' || (r.taxa != null && r.indexador !== 'SELIC' && r.indexador !== 'CDI' && !/deb/i.test(r.tipo + ' ' + r.nome)));
    const a = r.ref || (doInicio ? r.dataAplic : base0); const b = r.vencimento && r.vencimento < HOJE ? r.vencimento : HOJE;
    if (a && a < b) {
      const anos = (new Date(b) - new Date(a)) / 864e5 / 365.25, tx = r.taxa || 0;
      const f = r.indexador === 'IPCA' ? fatorIdx(I.ipca, a, b, ipcaPad) * Math.pow(1 + tx, anos) : r.indexador === 'SELIC' ? fatorIdx(I.cdi, a, b, cdiPad) : r.indexador === 'CDI' ? (tx > 0.3 ? fatorIdx(I.cdi, a, b, cdiPad, tx) : fatorIdx(I.cdi, a, b, cdiPad) * Math.pow(1 + tx, anos)) : Math.pow(1 + tx, anos);
      if (doInicio) { const dd = (new Date(b) - new Date(r.dataAplic)) / 864e5; if (r.ir > 0) r.ir = dd <= 180 ? 0.225 : dd <= 360 ? 0.2 : dd <= 720 ? 0.175 : 0.15; r.valorBruto = r.aporte * f; r.valorLiquido = r.valorBruto - Math.max(0, r.valorBruto - r.aporte) * (r.ir || 0); }
      else if (!r.ref && r.ir > 0 && r.dataAplic && r.aporte > 0) { r.ir = faixaIR(diasDe(r.dataAplic, b)); r.valorBruto = r._b * f; r.valorLiquido = r.valorBruto - Math.max(0, r.valorBruto - r.aporte) * r.ir; }
      else { r.valorBruto = r._b * f; r.valorLiquido = r._l + (r.valorBruto - r._b) * (1 - (r.ir || 0)); }
      r.autoDesde = a;
    }
    // Tesouro: taxa de mercado do dia e valor se vendesse hoje (informação secundária)
    if (/tesouro/i.test(r.nome + ' ' + r.tipo) && Array.isArray(M.tesouro) && r.vencimento) {
      const fam = r.indexador === 'IPCA' ? /IPCA|Renda|Educa/i : r.indexador === 'SELIC' ? /Selic/i : /Prefixado/i;
      const cands = M.tesouro.filter(t => fam.test(t.titulo) && (t.venc === r.vencimento || (r.indexador === 'SELIC' && t.venc.slice(0, 4) === r.vencimento.slice(0, 4))));
      const t = cands.find(x => /juros/i.test(r.tipo) ? /Juros/i.test(x.titulo) : !/Juros|Renda|Educa/i.test(x.titulo)) || cands[0];
      if (t) { const T = Math.max(0, (new Date(t.venc) - new Date(HOJE)) / 864e5 / 365.25); const bruto = r.indexador === 'SELIC' || r.taxa == null ? r.valorBruto : r.valorBruto * Math.pow((1 + r.taxa) / (1 + t.taxa), T); r.mtm = { titulo: t.titulo, taxa: t.taxa, data: t.data, bruto, liquido: bruto - Math.max(0, bruto - r.aporte) * (r.ir || 0) }; }
    }
    debAplica(r);
  }
}
// ---------- debêntures: PU na curva, pagamentos e agenda do SND/ANBIMA (arquivos do robô, mercado inteiro) ----------
const ehDeb = r => /deb/i.test((r.tipo || '') + ' ' + (r.nome || ''));
const semAcU = s => semAc(String(s || '')).toUpperCase();
// código do título: o informado (Editar) ou o encontrado pelo vencimento + nome do emissor ou taxa
function debCod(r) {
  if (r.deb) return r.deb; if (!DEB?.info) return null;
  const toks = semAcU(r.nome).replace(/\bDEB(ENTURE)?S?\b/g, ' ').split(/[^A-Z0-9]+/).filter(t => t.length >= 4);
  const cand = Object.entries(DEB.info).filter(([, x]) => x[0] === r.vencimento && (!r.indexador || semAcU(x[2]).includes(r.indexador === 'IPCA' ? 'IPCA' : 'DI')));
  const tx = x => { const m = /([\d,]+)\s*%/.exec(x[2]); return m ? parseFloat(m[1].replace(',', '.')) / 100 : null; };
  const porNome = cand.filter(([k, x]) => toks.some(t => semAcU(x[1]).includes(t) || semAcU(x[1]).includes(t.slice(0, 5)) || k.startsWith(t.slice(0, 4))));
  const porTaxa = r.taxa != null ? cand.filter(([, x]) => Math.abs((tx(x) ?? 9) - r.taxa) < 5e-5) : [];
  const a = porNome.length === 1 ? porNome : porTaxa.length === 1 ? porTaxa : porNome.filter(c => porTaxa.includes(c));
  return a.length === 1 ? a[0][0] : null;
}
// fator de correção do título entre duas datas, pelo índice e taxa da emissão (ex.: "IPCA + 4,75%", "DI + 1,5%", "110% do DI")
function debFator(ix, a, b) {
  const I = IDX; if (!I || !(a < b)) return 1; const s = semAcU(ix), anos = (new Date(b) - new Date(a)) / 864e5 / 365.25, n = x => parseFloat(x.replace(',', '.')) / 100;
  const ult = Object.keys(I.ipca).sort().slice(-3).map(k => I.ipca[k]), ipcaPad = ult.reduce((x, y) => x + y, 0) / (ult.length || 1), cdiPad = Math.pow(1 + (I.selic || 0.1), 1 / 12) - 1;
  let m; if ((m = /IPCA\s*\+\s*([\d,]+)/.exec(s))) return fatorIdx(I.ipca, a, b, ipcaPad) * Math.pow(1 + n(m[1]), anos);
  if ((m = /DI\s*\+\s*([\d,]+)/.exec(s))) return fatorIdx(I.cdi, a, b, cdiPad) * Math.pow(1 + n(m[1]), anos);
  if ((m = /([\d,]+)\s*%\s*(DO\s*)?DI/.exec(s))) return fatorIdx(I.cdi, a, b, cdiPad, n(m[1]));
  return 1;
}
// pagamentos de uma debênture (R$ por título), do mais antigo ao mais novo
const debEvs = k => DEBH[k.slice(0, 4)]?.[k] || [];
// PU na curva numa data passada: o de hoje trazido para trás, somando o que foi pago no meio
function debPU(k, b) {
  const p0 = DEB?.pu?.[k]; if (!(p0 > 0)) return null; const d0 = DEB.d, ix = DEB.info?.[k]?.[2] || '';
  if (!(b < d0)) return p0; let v = p0; for (const [d, t, x] of debEvs(k)) if (d > b && d <= d0 && t !== 'P') v += x * debFator(ix, d, d0); // prêmio é pago à parte, fora do PU
  return v / debFator(ix, b, d0);
}
// quantidade estimada: valor aplicado ÷ PU na data da aplicação (o usuário confirma em Editar)
const debQtdEst = (r, k) => { const p = debPU(k, r.dataAplic); return p > 0 && r.aporte > 0 ? Math.max(1, Math.round(r.aporte / p)) : null; };
const DEB_TP = { J: 'Cupom', A: 'Amortização', V: 'Vencimento', R: 'Resgate', P: 'Prêmio' };
function debAplica(r) {
  if (!DEB || !ehDeb(r)) return; const k = debCod(r); r.debK = k; if (!k || !(DEB.pu?.[k] > 0)) return;
  const q = r.q || debQtdEst(r, k); r.debQ = q; r.debQest = !r.q; if (!(q > 0)) return;
  const info = DEB.info?.[k], ix = info?.[2] || ''; r.debIx = ix; r.debEmissor = info?.[1] || '';
  if (r.taxa == null) { const m = /([\d,]+)\s*%/.exec(ix); if (m && /IPCA/.test(semAcU(ix))) { r.taxa = parseFloat(m[1].replace(',', '.')) / 100; r.taxaEm = true; } }
  const ir = r.ir > 0 ? faixaIR(diasDe(r.dataAplic, HOJE)) : 0;
  // pagamentos depois da compra: amortizações devolvem capital (reduzem o custo, como no imposto de renda); juros e prêmios são renda
  r.evs = debEvs(k).filter(([d]) => d > r.dataAplic && d <= HOJE).map(([d, t, x]) => ({ d, t, v: q * x * (t === 'J' || t === 'P' ? 1 - ir : 1), u: x }));
  r.amort = r.evs.filter(e => e.t === 'A' || e.t === 'V' || e.t === 'R').reduce((s, e) => s + e.v, 0); r.juros = r.evs.filter(e => e.t === 'J' || e.t === 'P').reduce((s, e) => s + e.v, 0);
  r.prox = (DEB.ag?.[k] || []).filter(([d]) => d > HOJE).map(([d, t]) => ({ d, t }));
  r.valorBruto = q * DEB.pu[k]; const ganho = r.valorBruto - (r.aporte - r.amort); r.valorLiquido = r.valorBruto - Math.max(0, ganho) * ir;
  r.autoDesde = DEB.d; r.debAuto = true;
  const m = DEB.mk?.[k]; if (m?.[0] > 0) { const b = q * m[0]; r.mtm = { titulo: 'ANBIMA', taxa: m[1], data: DEB.dAn, bruto: b, liquido: b - Math.max(0, b - (r.aporte - r.amort)) * ir }; }
}
// valor de uma debênture identificada numa data (fechamentos e variação): quantidade × PU na curva naquela data
function debLiqEm(r, b) {
  if (!r.debAuto || !r.debK) return null; if (r.dataAplic && r.dataAplic > b) return 0;
  const p = debPU(r.debK, b); return p > 0 ? r.debQ * p : null;
}
// pagamentos de debêntures que caem no caixa da conta a partir de uma data
const debCx = (c, ini) => { const o = []; for (const r of D.rendaFixa) if (r.conta === c && r.debAuto) for (const e of r.evs || []) if (e.d > ini && e.d <= HOJE) o.push({ d: e.d, n: `${DEB_TP[e.t] || 'Pagamento'} ${r.debK}`, v: e.v }); return o; };
function debCarrega() {
  if (!D.rendaFixa.some(ehDeb)) return Promise.resolve();
  return (DEB_P ||= fetch('debentures.json', { cache: 'no-store' }).then(x => (x.ok ? x.json() : null)).then(async j => {
    if (!j?.pu) return; DEB = j;
    const pfs = new Set(); for (const r of D.rendaFixa) if (ehDeb(r)) { const k = debCod(r); if (k) pfs.add(k.slice(0, 4)); }
    await Promise.all([...pfs].map(pf => fetch(`deb/${pf}.json`, { cache: 'no-store' }).then(x => (x.ok ? x.json() : {})).then(h => { DEBH[pf] = h; }).catch(() => {})));
  }).catch(() => {}));
}
async function mercado(so) { // so: apenas se o robô gravou algo novo
  ULT_BUSCA = Date.now();
  try { const r = await fetch('mercado.json', { cache: 'no-store' }); if (!r.ok) return; const M = await r.json(); if (!M.acoes) return; if (so && M.geradoEm === D.mercado?.geradoEm) return; cdiCheio(M.indices);
    const C = D.cotacoes; C.var = {}; D.mercado = M; const d0 = String(C.data || D.geradoEm || '').slice(0, 10), vivo = new Set();
    for (const k of ['acoes', 'fiis']) for (const t in M[k]) { if (!(t in D.ativos) && !(t in D.indicadores)) continue; const p = M[k][t].preco; if (!(p > 0)) continue; C.brl[t] = p; vivo.add(t); const a = M.anterior?.precos?.[t]; if (M[k][t].var != null) C.var[t] = M[k][t].var; else if (!M.b3Em && a > 0) C.var[t] = p / a - 1; }
    if (M.usdbrl > 1) { C.usdbrl = M.usdbrl; C.usdAuto = true; }
    if (M.eurbrl > 1) { C.eurbrl = M.eurbrl; C.eurAuto = true; }
    for (const t in M.exterior) { if (!(t in C.usd)) continue; const x = M.exterior[t]; if (x.preco > 0) { C.usd[t] = (x.preco * fxDe(x.moeda || 'USD')) / fxDe(moA(t)); if (x.anterior > 0 && !(x.dia && diasDe(x.dia, HOJE) > 4)) C.var[t] = x.preco / x.anterior - 1; else delete C.var[t]; } }
    try { autoProventos(M); } catch (_) {}
    setTimeout(() => datasEst().catch(() => {}), 1200);
    { const cx0 = () => Object.keys(CONTAS).map(saldoDe).join('|'), a0 = cx0(); fiiHist().then(() => { if (cx0() !== a0 && !/^#(analise|indicador|projecoes|historico|bens|ir|metas)/.test(location.hash)) { const y = scrollY; mostrar(); scrollTo(0, y); } }); }
    divHist().then(() => { if (/^#(analise|indicador|projecoes)/.test(location.hash)) mostrar(); }).catch(() => {});
    setTimeout(() => corrigeProv().catch(() => {}), 6000);
    try { autoRF(M); } catch (_) {}
    debCarrega().then(() => { if (!DEB) return; try { autoRF(M); } catch (_) {} if (!dlg.open) { const y = scrollY; mostrar(); scrollTo(0, y); } });
    // papel que o robô não trouxe (fonte fora do ar): fica com o último fechamento do histórico, nunca com o preço velho dos dados salvos
    cotHist().then(H => { let n = 0; for (const t in D.ativos) { if (vivo.has(t) || D.ativos[t].classe === 'exterior') continue; const u = H?.b3?.[t]?.u; if (u && u[0] > d0 && u[1] > 0 && C.brl[t] !== u[1]) { C.brl[t] = u[1]; delete C.var[t]; n++; } }
      if (n && !dlg.open) { const y = scrollY; mostrar(); scrollTo(0, y); } });
    C.data = M.geradoEm; C.aoVivo = true; const y = scrollY; mostrar(); scrollTo(0, y); if (!celebra.feito) { celebra.feito = true; setTimeout(celebra, 3000); }
  } catch (_) {}
}

// ---------- atualização com o app aberto ----------
// volta ao app (ou app parado na tela): busca cotações novas; na virada do dia, recarrega, porque as datas da tela são as da abertura
let ULT_BUSCA = 0, ULT_TOQUE = 0, REC = 0;
const ocupado = () => dlg.open || !!document.querySelector('.retro') || !!document.querySelector('.toast') || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
// recarregar nunca interrompe uma janela aberta, um campo em edição ou o tempo do Desfazer: espera terminar
function recarrega() { clearTimeout(REC); if (ocupado()) REC = setTimeout(recarrega, 1000); else location.reload(); }
// app que ficou aberto continua com o código de quando abriu: se o site já tem versão mais nova, recarrega (uma vez por versão, para nunca ficar em círculo)
async function versao() {
  try {
    const v = /app\.js\?v=(\d+)/, at = +(v.exec(document.querySelector('script[src*="app.js?v="]')?.src || '') || [])[1]; if (!at) return false;
    const r = await fetch('index.html', { cache: 'no-store' }); if (!r.ok) return false; const nv = +(v.exec(await r.text()) || [])[1];
    if (!(nv > at) || sessionStorage.getItem('verNova') === String(nv)) return false;
    sessionStorage.setItem('verNova', String(nv)); recarrega(); return true;
  } catch (_) { return false; }
}
async function renova(min) {
  if (!D || document.visibilityState !== 'visible') return;
  if (dLoc(Date.now()) !== HOJE) return recarrega();
  if (Date.now() - ULT_BUSCA < min * 6e4 || ocupado() || !navigator.onLine) return;
  if (await versao()) return;
  await mercado(true); await dolar(true);
}
for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, () => { ULT_TOQUE = Date.now(); }, { passive: true });
document.addEventListener('visibilitychange', () => renova(5));
addEventListener('pageshow', e => e.persisted && renova(5));
addEventListener('online', () => renova(1));
setInterval(() => Date.now() - ULT_TOQUE > 6e4 && renova(15), 6e4);

// ---------- dólar automático ----------
async function dolar(so) { // so: redesenha apenas se o câmbio mudou de verdade
  const u0 = D.cotacoes.usdbrl, e0 = D.cotacoes.eurbrl, igual = (x, y) => Math.abs((x || 0) - (y || 0)) < 0.0005;
  const busca = async (mo, k) => { const fontes = [[`https://economia.awesomeapi.com.br/json/last/${mo}-BRL`, j => +j[mo + 'BRL'].bid], [`https://open.er-api.com/v6/latest/${mo}`, j => +j.rates.BRL], [`https://api.frankfurter.dev/v1/latest?base=${mo}&symbols=BRL`, j => +j.rates.BRL]];
    for (const [u, f] of fontes) { try { const r = await fetch(u, { signal: AbortSignal.timeout(6000) }); const v = f(await r.json()); if (v > 1 && v < 20) { D.cotacoes[k + 'brl'] = v; D.cotacoes[k + 'Auto'] = true; return true; } } catch (_) {} } return false; };
  const usaEur = D.contas.some(c => c.moeda === 'EUR') || Object.values(D.ativos).some(a => a.moeda === 'EUR');
  const [a, b] = await Promise.all([busca('USD', 'usd'), usaEur ? busca('EUR', 'eur') : false]);
  if ((a || b) && !(so && igual(u0, D.cotacoes.usdbrl) && igual(e0, D.cotacoes.eurbrl))) { const y = scrollY; mostrar(); scrollTo(0, y); }
}

// ---------- janelas e avisos ----------
function fechar() { if (!dlg.open) return; dlg.classList.add('sai'); setTimeout(() => { dlg.classList.remove('sai'); dlg.close(); }, semMov.matches ? 0 : 170); }
dlg.addEventListener('click', e => { if (e.target === dlg) fechar(); });
dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
let tt = null;
function toast(txt, desfazer) {
  document.querySelector('.toast')?.remove(); clearTimeout(tt);
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(txt)}</span>${desfazer ? '<button>Desfazer</button>' : ''}`;
  const some = () => { t.classList.add('out'); setTimeout(() => t.remove(), 200); };
  if (desfazer) t.querySelector('button').onclick = () => { desfazer(); some(); };
  document.body.append(t); tt = setTimeout(some, 5000);
}

// ---------- navegação ----------
const menu = document.getElementById('menu'), ind = document.getElementById('ind'), seletor = document.getElementById('seletor'), btnMais = document.getElementById('btnMais');
function marca() {
  const a = menu.querySelector('a.on'); const fora = a && !a.offsetParent; const alvo = fora ? btnMais : a;
  btnMais.classList.toggle('on', !!fora);
  if (alvo && alvo.offsetParent) { ind.style.transform = `translateX(${alvo.offsetLeft + alvo.offsetWidth / 2 - 24}px)`; ind.style.opacity = 1; } else ind.style.opacity = 0;
  const b = seletor.querySelector('.on'); seletor.style.setProperty('--x', b.offsetLeft + 'px'); seletor.style.setProperty('--w', b.offsetWidth + 'px');
}
function mostrar() { FIIVC.clear();
  const h = location.hash.slice(1) || 'inicio';
  const [v0, ...rest] = h.split('-'); const id = rest.join('-'); const v = V[v0] ? v0 : 'inicio';
  menu.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.v === (v === 'ativo' ? 'carteira' : v === 'indicador' ? 'analise' : v)));
  marca(); atuTopo();
  if (v === 'indicador') V.indicador(id.toUpperCase());
  else if (v === 'ativo') V.ativo(id.toUpperCase().startsWith('RF') || id.toUpperCase().startsWith('OU') ? id.toLowerCase() : id.toUpperCase());
  else V[v](v === 'metas' ? id : undefined);
  scrollTo({ top: 0 }); sobeVigia();
}
seletor.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  conta = b.dataset.c; seletor.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  try { LS.setItem('conta', conta); } catch (_) {}
  if (D) mostrar(); else marca();
});
btnMais.addEventListener('click', () => {
  dlg.innerHTML = `<div class="form mais">${[...menu.querySelectorAll('a.so-pc:not([hidden])')].map(a => `<a href="${a.getAttribute('href')}">${a.querySelector('svg').outerHTML}<span>${a.textContent}</span></a>`).join('')}</div>`;
  dlg.querySelectorAll('a').forEach(a => a.addEventListener('click', fechar));
  dlg.showModal();
});
let navEmbaixo = false; try { navEmbaixo = LS.getItem('navPos') === 'baixo'; } catch (_) {}
document.body.classList.toggle('nav-cima', !navEmbaixo);
// modo privacidade: o olho no topo borra os valores (fica só neste aparelho, fora da nuvem e do Histórico)
try { document.documentElement.classList.toggle('priv', localStorage.getItem('priv') === '1'); } catch (_) {}
const btnL = document.getElementById('btnLancar');
btnL.addEventListener('click', () => { btnL.classList.remove('tap'); void btnL.offsetWidth; btnL.classList.add('tap'); if (D) abrirLancar(); });
// troca de tela: a linha tocada se expande até virar o cartão da tela nova; ao voltar, encolhe até a linha e a lista fica onde estava
try { history.scrollRestoration = 'manual'; } catch (_) {}
const PILHA = [location.hash], ROLA = {}; let ROLA_Y = 0, VT = null, TOCADO = null;
addEventListener('scroll', () => { ROLA_Y = scrollY; }, { passive: true });
tela.addEventListener('click', e => { TOCADO = e.target.closest?.('li[data-id]') || null; }, true);
function navega() {
  if (!D) return; const nova = location.hash, velha = PILHA[PILHA.length - 1]; if (nova === velha) return mostrar();
  const volta = PILHA.length > 1 && PILHA[PILHA.length - 2] === nova; ROLA[velha] = ROLA_Y; if (volta) PILHA.pop(); else PILHA.push(nova);
  const troca = () => { mostrar(); if (volta) scrollTo(0, ROLA[nova] || 0); ROLA_Y = scrollY; };
  const det = h => /^#(ativo|indicador)-/.test(h), linhaDe = h => { const id = h.slice(h.indexOf('-') + 1), ve = el => { const q = el?.getBoundingClientRect(); return q && q.height > 0 && q.bottom > 60 && q.top < innerHeight; };
    return TOCADO?.isConnected && TOCADO.dataset.id === id && ve(TOCADO) ? TOCADO : [...tela.querySelectorAll('li[data-id]')].find(li => li.dataset.id === id && ve(li)) || null; };
  if (!document.startViewTransition || semMov.matches || document.visibilityState !== 'visible') return troca();
  try { VT?.skipTransition(); } catch (_) {}
  const raiz = document.documentElement, marcaEl = el => { if (el) el.style.viewTransitionName = 'item'; return el; }; let a = null, b = null; raiz.classList.add('vt');
  if (det(nova) && !det(velha)) a = marcaEl(linhaDe(nova)); else if (det(velha) && !det(nova)) a = marcaEl(tela.querySelector('.card'));
  const v = (VT = document.startViewTransition(() => { if (a) a.style.viewTransitionName = ''; troca(); if (a) b = marcaEl(det(nova) ? tela.querySelector('.card') : linhaDe(velha)); }));
  v.ready.catch(() => {}); v.updateCallbackDone.catch(() => {}); v.finished.catch(() => {}).then(() => { if (b) b.style.viewTransitionName = ''; if (VT === v) { raiz.classList.remove('vt'); VT = null; } });
}
addEventListener('hashchange', navega);
// puxar para atualizar (celular): no topo da tela, puxar e soltar busca as cotações mais novas
{ const pu = document.createElement('div'); pu.id = 'puxa'; pu.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v4.500h-4.500"/></svg>'; document.body.append(pu);
  let y0 = 0, x0 = 0, d = 0, on = false, vivo = false, ocup = false; const LIM = 62, pos = v => { pu.style.setProperty('--py', v + 'px'); pu.style.setProperty('--pr', v * 4 + 'deg'); pu.style.opacity = Math.min(1, v / 30); };
  addEventListener('touchstart', e => { on = !!D && !ocup && scrollY <= 0 && e.touches.length === 1 && !dlg.open && !document.querySelector('.retro'); vivo = false; d = 0; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchmove', e => { if (!on) return; const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0); if (!vivo) { if (dy < 8 && dx < 8) return; if (dy < dx || dy < 0 || scrollY > 0) { on = false; return; } vivo = true; pu.classList.remove('solta'); } d = Math.max(0, Math.min(90, dy * 0.45)); pos(d); pu.classList.toggle('pronto', d >= LIM); }, { passive: true });
  const fim = async () => { if (!on || !vivo) return; on = vivo = false; pu.classList.add('solta'); if (d < LIM) { pos(0); return; }
    ocup = true; pos(LIM); pu.classList.add('gira'); const g0 = D.mercado?.geradoEm;
    try { if (dLoc(Date.now()) !== HOJE) return location.reload(); await Promise.all([mercado(true).then(() => dolar(true)), new Promise(r => setTimeout(r, 600))]); toast(!navigator.onLine ? 'Sem conexão' : (D.mercado?.geradoEm !== g0 ? 'Atualizado · cotações de ' : 'Já na última versão · ') + DCOT()); } finally { ocup = false; pu.classList.remove('gira', 'pronto'); pos(0); } };
  addEventListener('touchend', fim); addEventListener('touchcancel', () => { if (vivo) { pu.classList.add('solta'); pos(0); } on = vivo = false; }); }
addEventListener('resize', marca);
document.fonts?.ready.then(marca);

// conta sugerida no Lançar com o seletor em Tudo: a última escolhida neste aparelho, senão a primeira em reais
const ctPad = () => { let l = null; try { l = localStorage.getItem('ctLanc'); } catch (_) {} return l && CONTAS[l] && !estr(l) && !ENC.has(l) ? l : (D.contas.find(c => !estr(c.id) && !ENC.has(c.id)) || D.contas[0]).id; };
// conta estrangeira sugerida para compras no exterior: a primeira aberta
const ctEst = () => D.contas.find(c => estr(c.id) && !ENC.has(c.id))?.id || null;
// monta seletor, nomes e a outra carteira a partir dos dados e dos nomes escolhidos em Ajustes
function montaContas() {
  const nm = NOMES(); CONTAS = {};
  // contas criadas em Ajustes (nm._contas) entram depois das que vieram na base; sem nenhuma, começa com uma conta em reais
  D.contas = (D.contas || []).filter(c => !c._app); const tit = D.contas[0]?.titular || '';
  for (const x of Array.isArray(nm._contas) ? nm._contas : []) if (x && x.id && !D.contas.some(c => c.id === x.id)) D.contas.push({ id: x.id, nome: '', corretora: '', moeda: ['USD', 'EUR'].includes(x.moeda) && !D.contas.some(c => c.moeda === x.moeda) ? x.moeda : 'BRL', titular: tit, _app: true });
  if (!D.contas.length) D.contas.push({ id: 'c1', nome: '', corretora: '', moeda: 'BRL', titular: '', _app: true });
  CUSD = (D.contas || []).find(c => c.moeda === 'USD')?.id || null; CEUR = (D.contas || []).find(c => c.moeda === 'EUR')?.id || null;
  ENC = new Set((Array.isArray(nm._enc) ? nm._enc : []).filter(id => D.contas.some(c => c.id === id)));
  (D.contas || []).forEach((c, i) => { CONTAS[c.id] = String(nm[c.id] || '').trim() || (c.moeda === 'USD' ? 'Exterior' : c.moeda === 'EUR' ? (CUSD ? 'Europa' : 'Exterior') : `Conta ${i + 1}`); });
  // ativos do exterior sem moeda própria: a moeda da conta em que foram comprados
  for (const t in D.ativos) { const a = D.ativos[t]; if (a.classe !== 'exterior' || a.moeda) continue; const l = D.lancamentos.find(x => x.ticker === t && estr(x.conta)); if (l) a.moeda = l.moeda || moC(l.conta); }
  EXTRA = Object.values(D).find(v => v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.itens) && 'retirada' in v) || null;
  try { const c = LS.getItem('conta'); if (c && (c === 'tudo' || CONTAS[c])) conta = c; } catch (_) {}
  if (conta !== 'tudo' && (!CONTAS[conta] || ENC.has(conta))) conta = 'tudo';
  const abertas = Object.entries(CONTAS).filter(([k]) => !ENC.has(k));
  seletor.hidden = abertas.length < 2; if (seletor.hidden) conta = 'tudo'; seletor.classList.toggle('muitas', abertas.length > 3);
  seletor.innerHTML = [['tudo', 'Tudo'], ...abertas].map(([k, n]) => `<button data-c="${esc(k)}" class="${k === conta ? 'on' : ''}">${esc(n)}</button>`).join('');
  const ex = menu.querySelector('a[data-v="extra"]'); if (ex) { ex.hidden = !EXTRA; ex.querySelector('span').textContent = nomeExtra(); }
  const sub = document.getElementById('subt'); if (sub) sub.textContent = String(nm._sub || '').trim();
  marca();
}
marca();
let RAWJ = '';
const reinicia = () => iniciar(JSON.parse(RAWJ), D?.mercado, D?.cotacoes);
function iniciar(j, M, C) { // M, C: mercado e cotações já carregados, para a tela não voltar por um instante aos preços da planilha
  RAWJ = JSON.stringify(j); HIST.base = { rf: JSON.parse(JSON.stringify(j.rendaFixa || [])), ou: JSON.parse(JSON.stringify(j.outros || [])) }; D = j; D.aportes ||= []; if (M && C) { D.mercado = M; D.cotacoes = { ...j.cotacoes, ...C, brl: { ...j.cotacoes?.brl, ...C.brl }, usd: { ...j.cotacoes?.usd, ...C.usd } }; } montaContas(); aplicaAcomp(); try { const m = JSON.parse(LS.getItem('exig') || '{}'); for (const k in m) if (D.indicadores[k]) D.indicadores[k].exigencia = m[k]; } catch (_) {} try { const a = JSON.parse(LS.getItem('alvo') || 'null'); if (a) D.alocacaoAlvo = { ...D.alocacaoAlvo, ...a }; } catch (_) {} aplicaEdits(); aplicaManuais(); if (M && C) { try { autoProventos(M); } catch (_) {} try { autoRF(M); } catch (_) {} } mostrar(); mercado().then(() => dolar(!!M)); FCACHE.clear(); fetch('fechos.json').then(r => (r.ok ? r.json() : null)).then(j => { if (j && j.meses) { FECHOS = j; if (D && /^(#(inicio|metas)?)?$/.test(location.hash)) { const y = scrollY; mostrar(); scrollTo(0, y); } } }).catch(() => {}); FIIW = null; FIIREP = []; EXTW = null; EXTREP = []; Promise.allSettled([pesosFII(), pesosEXT()]).then(() => { if ((FIIREP.length || EXTREP.length) && /^#(ativo|metas|proventos)/.test(location.hash)) { const y = scrollY; mostrar(); scrollTo(0, y); } }).catch(() => {}); }

// ---------- nuvem (app hospedado): entrada com Google e dados no Firestore ----------
const FB = { apiKey: 'AIzaSyBR5zdFtM-5U-LkO1mpkplRzsrhMvTtzi8', authDomain: 'investimentos-og.firebaseapp.com', projectId: 'investimentos-og', storageBucket: 'investimentos-og.firebasestorage.app', messagingSenderId: '643349323114', appId: '1:643349323114:web:78fc735a627b7395551913' };
const CACHE = 'dadosCache';
const porta = html => { document.body.classList.add('porta'); tela.innerHTML = `<section class="card entrada">${html}</section>`; };
const limpaLocal = () => { try { localStorage.removeItem(CACHE); localStorage.removeItem('manOps'); SYNC.forEach(k => localStorage.removeItem(k)); } catch (_) {} };
async function nuvem() {
  if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('message', e => { if (typeof e.data?.ir === 'string' && e.data.ir) location.hash = e.data.ir; }); }
  let cache = null; try { cache = localStorage.getItem(CACHE); } catch (_) {}
  if (cache) { try { iniciar(JSON.parse(cache)); } catch (_) { cache = null; D = null; } }
  if (!cache) porta('<h2>Investimentos</h2><p class="vazio">Carregando…</p>');
  const fila = {}; LS.sobe = (k, v) => { if (k !== 'manuais') fila[k] = v; };
  let A, U, F;
  try {
    const u = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-';
    [A, U, F] = await Promise.all([import(u + 'app.js'), import(u + 'auth.js'), import(u + 'firestore.js')]);
  } catch (_) {
    if (cache) toast('Sem conexão: mostrando os últimos dados salvos'); else porta('<h2>Investimentos</h2><p class="vazio">Sem conexão. Tente de novo quando houver internet.</p>');
    return;
  }
  const app = A.initializeApp(FB), auth = U.getAuth(app);
  let db; try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch (_) { db = F.getFirestore(app); }
  const rDados = F.doc(db, 'carteira', 'dados'), rAj = F.doc(db, 'carteira', 'ajustes');
  const sair = async () => { limpaLocal(); try { await U.signOut(auth); } catch (_) {} location.reload(); };
  const telaEntrar = () => {
    porta('<h2>Investimentos</h2><p class="vazio">Entre com a sua conta Google para ver a carteira.</p><button class="botao" id="entrar">Entrar com Google</button>');
    tela.querySelector('#entrar').onclick = () => U.signInWithPopup(auth, new U.GoogleAuthProvider()).catch(e => toast(e && e.code === 'auth/popup-blocked' ? 'O navegador bloqueou a janela de entrada. Permita pop-ups e tente de novo.' : 'Não foi possível entrar. Tente de novo.'));
  };
  const telaImportar = (user, msg) => {
    porta(`<h2>Trazer os dados</h2><p class="vazio">${msg || 'A carteira ainda está vazia na nuvem. Escolha o arquivo dados.json para carregá-la. Só é preciso fazer isso uma vez.'}</p><label class="botao">Escolher arquivo<input type="file" id="arq" accept=".json,application/json" hidden></label><p class="vazio">${esc(user.email || '')} · <a href="#" id="sairL">Sair</a></p>`);
    tela.querySelector('#sairL').onclick = e => { e.preventDefault(); sair(); };
    tela.querySelector('#arq').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const txt = await f.text(); const j = JSON.parse(txt);
        if (!j.contas || !j.ativos || !j.lancamentos) throw new Error('formato');
        if (txt.length > 900000) throw new Error('tamanho');
        await F.setDoc(rDados, { json: txt, em: F.serverTimestamp() });
        localStorage.setItem(CACHE, txt); location.reload();
      } catch (er) { toast(er && er.code === 'permission-denied' ? 'Esta conta não tem permissão para gravar.' : 'Não foi possível usar esse arquivo.'); }
    };
  };
  // aplica no aparelho o que veio da nuvem; devolve true se algo mudou
  let manFalta = null;
  const baixa = (rem, velho) => { let mudou = false; for (const k of SYNC) { if (k in fila) continue;
    if (k === 'manuais') { if (velho) continue; /* cópia guardada no aparelho (sem internet) não serve para juntar listas */ const m = manJunta(rem, localStorage.getItem(k)); if (m.txt != null) { localStorage.setItem(k, m.txt); mudou = true; } if (m.extra) manFalta = m.extra; continue; }
    const v = rem[k]; if (typeof v === 'string' && localStorage.getItem(k) !== v) { localStorage.setItem(k, v); if (k === 'hist') { if (D && location.hash === '#historico' && !dlg.open) mostrar(); } else mudou = true; } } return mudou; };
  let ouvindo = false;
  U.onAuthStateChanged(auth, async user => {
    if (!user) { if (cache) { limpaLocal(); location.reload(); } else telaEntrar(); return; }
    HIST.quem = String(user.displayName || user.email || 'Você').split(/[ @]/)[0];
    let sA, sD;
    try { [sA, sD] = await Promise.all([F.getDoc(rAj), F.getDoc(rDados)]); }
    catch (e) {
      if (e && e.code === 'permission-denied') { limpaLocal(); D = null; porta(`<h2>Sem acesso</h2><p class="vazio">A conta ${esc(user.email || '')} não está autorizada a ver esta carteira.</p><button class="botao" id="sairB">Entrar com outra conta</button>`); tela.querySelector('#sairB').onclick = sair; }
      else if (!cache) porta('<h2>Investimentos</h2><p class="vazio">Não foi possível carregar os dados. Verifique a internet e abra de novo.</p>');
      return;
    }
    if (!sD.exists()) { telaImportar(user); return; }
    const rem = sA.exists() ? sA.data() : {};
    let mudou = baixa(rem, sA.metadata?.fromCache);
    // o que só existe neste aparelho sobe para a nuvem
    const sobe = { ...fila }; for (const k of SYNC) { const v = localStorage.getItem(k); if (v !== null && typeof rem[k] !== 'string' && k !== 'manuais' && !(k in sobe)) sobe[k] = v; }
    for (const k in fila) delete fila[k];
    NV = { F, rAj, rem, rDados, doc: n => F.doc(db, 'carteira', n) };
    const sobeMan = () => { if (manFalta) { manEnvia(manFalta); manFalta = null; } }; sobeMan();
    LS.sobe = (k, v) => { if (k === 'manuais') return manEnvia(); F.setDoc(rAj, { [k]: v }, { merge: true }).catch(() => k !== 'hist' && toast('Não foi possível salvar na nuvem.')); };
    if (Object.keys(sobe).length) F.setDoc(rAj, sobe, { merge: true }).catch(() => {});
    const txt = sD.data().json;
    if (txt !== cache) { localStorage.setItem(CACHE, txt); mudou = true; }
    if (mudou) { recarrega(); return; }
    if (!D) iniciar(JSON.parse(txt));
    document.body.classList.remove('porta'); sobeVigia(true); if (location.hash === '#ajustes') avAparelho();
    if (!document.getElementById('rodape')) {
      const r = document.createElement('footer'); r.id = 'rodape'; r.className = 'rodape';
      r.innerHTML = `<span>${esc(user.email || '')}</span><a href="#" id="rdBase">Trocar base</a><a href="#" id="rdSair">Sair</a>`;
      tela.after(r);
      r.querySelector('#rdSair').onclick = e => { e.preventDefault(); sair(); };
      r.querySelector('#rdBase').onclick = e => { e.preventDefault(); r.remove(); telaImportar(user, 'Escolha o novo arquivo dados.json. Ele substitui a base importada da planilha; os lançamentos feitos no app continuam.'); };
    }
    if (!ouvindo) { ouvindo = true; F.onSnapshot(rAj, { includeMetadataChanges: true }, s => { if (s.metadata.hasPendingWrites || s.metadata.fromCache || !s.exists()) return; if (NV) { const vp = NV.rem._vapidPub; NV.rem = s.data(); if (!vp && NV.rem._vapidPub && location.hash === '#ajustes') avAparelho(); } const mud = baixa(s.data()); sobeMan(); if (mud) recarrega(); }, () => {}); }
    setTimeout(() => copiaSemanal().catch(() => {}), 15000);
  });
}
fetch('dados.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(iniciar, nuvem);
}
