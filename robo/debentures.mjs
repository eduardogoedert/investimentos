// Debêntures do mercado inteiro (nenhuma carteira): PU na curva (SND), preço indicativo (ANBIMA),
// pagamentos já feitos (PU de eventos do SND) e agenda dos próximos. O app escolhe os códigos que usa.
// debentures.json: retrato do dia. deb/<4 letras>.json: histórico de pagamentos por emissor (só muda quando há evento).
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const SND = 'https://www.debentures.com.br/exploreosnd/consultaadados/';
const txt = async (url, tent = 3) => { for (let t = 0; t < tent; t++) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120000) }); if (r.ok) return new TextDecoder('iso-8859-1').decode(await r.arrayBuffer()); } catch (_) {} await new Promise(s => setTimeout(s, 3000)); } return ''; };
const num = s => { const v = parseFloat(String(s).replace(/\./g, '').replace(',', '.')); return isFinite(v) ? v : null; };
const iso = s => { const [d, m, y] = s.trim().split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };
const br = d => d.toISOString().slice(0, 10).split('-').reverse().join('%2F');
const linhas = b => b.split(/\r?\n/).map(l => l.split('\t')).filter(c => c.length > 4 && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c[0].trim()));
// tipo do evento: J juros, A amortização, V vencimento, R resgate, P prêmio; incorporação de juros não é pagamento
const tipo = s => { const t = s.trim().toLowerCase(); if (/incorpora/.test(t)) return null; if (/juros|remunera/.test(t)) return 'J'; if (/amortiza/.test(t)) return 'A'; if (/vencimento/.test(t)) return 'V'; if (/resgate/.test(t)) return 'R'; if (/pr[eê]mio/.test(t)) return 'P'; if (/participa/.test(t)) return 'P'; return 'O:' + s.trim(); };
const brt = new Date(Date.now() - 3 * 3600e3), hoje = brt.toISOString().slice(0, 10);
const ant = existsSync('debentures.json') ? JSON.parse(readFileSync('debentures.json', 'utf8')) : {};
const forca = !!process.env.DEB;
if (ant.d === hoje && ant.hist && !forca) { console.log('debêntures: já atualizado hoje'); process.exit(0); }
const st = {};

// 1) PU na curva de todas as debêntures do SND (o PU de hoje sai de manhã; senão, o último dia útil)
const pu = {}; let dPU = '';
for (let i = 0; i < 6 && !dPU; i++) { const x = new Date(brt.getTime() - i * 864e5); if ([0, 6].includes(x.getUTCDay())) continue;
  for (const c of linhas(await txt(SND + `emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=&dt_ini=${br(x)}&dt_fim=${br(x)}`))) { const v = num(c[5]); if (v > 0) { pu[c[1].trim()] = +v.toFixed(6); dPU = iso(c[0]); } } }
st.pu = dPU ? `ok ${Object.keys(pu).length} em ${dPU}` : 'falhou';
if (ant.d && dPU && dPU <= ant.d && ant.hist && !forca) { console.log('debêntures: sem PU novo', dPU, ant.d); process.exit(0); }

// 2) ANBIMA: preço indicativo, taxa de mercado, índice + taxa da emissão, vencimento e emissor
const mk = {}, info = {}; let dAN = '';
for (let i = 0; i < 7 && !dAN; i++) { const x = new Date(brt.getTime() - i * 864e5); const b = await txt(`https://www.anbima.com.br/informacoes/merc-sec-debentures/arqs/db${x.toISOString().slice(2, 10).replace(/-/g, '')}.txt`, 1); if (!b.includes('@')) continue;
  for (const l of b.split(/\r?\n/)) { const c = l.split('@'); if (c.length < 13 || !/^\d+\/\d+\/\d{4}$/.test(c[2])) continue; const k = c[0].trim(); const p = num(c[10]), tx = num(c[6]);
    info[k] = [iso(c[2]), c[1].replace(/\s*\(\*+\)/g, '').trim(), c[3].trim()]; if (p > 0) mk[k] = [+p.toFixed(6), tx != null ? +(tx / 100).toFixed(6) : null]; }
  dAN = x.toISOString().slice(0, 10); }
st.anbima = dAN ? `ok ${Object.keys(mk).length} em ${dAN}` : 'falhou';

// 3) agenda dos próximos 90 dias (datas; o valor em reais só sai no dia)
const ag = {}; { const a = new Date(brt.getTime()), b = new Date(brt.getTime() + 90 * 864e5);
  for (const c of linhas(await txt(SND + `eventosfinanceiros/agenda_e.asp?op_exc=False&emissor=&ativo=&dt_ini=${br(a)}&dt_fim=${br(b)}&evento=`))) { const k = c[3].trim(), t = tipo(c[4]); if (!k || !t || t.startsWith('O')) continue; const tx = num(c[6]); (ag[k] ||= []).push([iso(c[1] || c[0]), t, tx]); }
  st.agenda = `ok ${Object.keys(ag).length} ativos`; }

// 4) pagamentos feitos (R$ por debênture): histórico desde 2020 na primeira vez, depois os últimos 25 dias
if (!existsSync('deb')) mkdirSync('deb');
const H = {}; for (const f of readdirSync('deb')) if (f.endsWith('.json')) H[f.slice(0, -5)] = JSON.parse(readFileSync('deb/' + f, 'utf8'));
const vazio = !Object.keys(H).length; const mud = new Set(); let nEv = 0; const outros = new Set();
const periodo = async (a, b) => { const bx = await txt(SND + `eventosfinanceiros/pudeeventos_e.asp?op_exc=False&ativo=&dt_ini=${br(a)}&dt_fim=${br(b)}`); let n = 0;
  for (const c of linhas(bx)) { const k = c[1].trim(), t = tipo(c[2]), v = num(c[3]); if (!k || !t || !(v > 0)) continue; if (t.startsWith('O')) { outros.add(t); continue; } n++;
    const pf = k.slice(0, 4), d = iso(c[0]); const L = ((H[pf] ||= {})[k] ||= []); const i = L.findIndex(e => e[0] === d && e[1] === t);
    if (i < 0) { L.push([d, t, +v.toFixed(8)]); mud.add(pf); nEv++; } else if (L[i][2] !== +v.toFixed(8)) { L[i][2] = +v.toFixed(8); mud.add(pf); } }
  return n; };
if (vazio || process.env.DEB_HIST) { for (let d = new Date(Date.UTC(2020, 0, 1)); d < brt; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) await periodo(d, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); }
else await periodo(new Date(brt.getTime() - 25 * 864e5), brt);
for (const pf of mud) { for (const k in H[pf]) H[pf][k].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)); writeFileSync(`deb/${pf}.json`, JSON.stringify(H[pf])); }
st.eventos = `ok ${nEv} novos, ${mud.size} arquivos alterados${outros.size ? '; ignorados: ' + [...outros].join(', ') : ''}`;

if (!dPU && ant.pu) { Object.assign(pu, ant.pu); dPU = ant.d; }
writeFileSync('debentures.json', JSON.stringify({ em: new Date().toISOString(), d: dPU, dAn: dAN || ant.dAn, hist: true, fonte: 'SND (debentures.com.br): PU na curva, PU de eventos e agenda; ANBIMA: preço indicativo', status: st, pu, mk: Object.keys(mk).length ? mk : ant.mk || {}, info: Object.keys(info).length ? info : ant.info || {}, ag }));
console.log('debêntures', JSON.stringify(st));
