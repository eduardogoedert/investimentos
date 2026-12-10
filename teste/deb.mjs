// Teste 4: histórico do mercado inteiro (eventos e PU de fim de mês) para medir tamanho e validar
import { writeFileSync } from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const E = 'https://www.debentures.com.br/exploreosnd/consultaadados/';
const txt = async url => { for (let t = 0; t < 3; t++) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120000) }); if (r.ok) return new TextDecoder('iso-8859-1').decode(await r.arrayBuffer()); } catch (_) {} await new Promise(s => setTimeout(s, 3000)); } return ''; };
const br = d => d.toISOString().slice(0, 10).split('-').reverse().join('%2F');
const n = s => parseFloat(String(s).replace(/\./g, '').replace(',', '.'));
const iso = s => { const [d, m, y] = s.split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };
const ev = {}, pu = {}; let linhasEv = 0;
for (let d = new Date(Date.UTC(2020, 5, 1)); d < new Date(); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
  const f = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  const b = await txt(E + `eventosfinanceiros/pudeeventos_e.asp?op_exc=False&ativo=&dt_ini=${br(d)}&dt_fim=${br(f)}`);
  let k = 0; for (const l of b.split(/\r?\n/)) { const c = l.split('\t'); if (c.length < 5 || !/^\d+\/\d+\/\d{4}$/.test(c[0])) continue; const a = c[1].trim(), v = n(c[3]); if (!(v > 0)) continue; (ev[a] ||= []).push([iso(c[0]), c[2].trim()[0], v]); k++; }
  linhasEv += k;
  // PU par no último dia útil do mês (tenta até 5 dias para trás)
  for (let i = 0; i < 6; i++) { const x = new Date(f.getTime() - i * 864e5); if (x > new Date()) continue; const p = await txt(E + `emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=&dt_ini=${br(x)}&dt_fim=${br(x)}`); let q = 0;
    for (const l of p.split(/\r?\n/)) { const c = l.split('\t'); if (c.length < 6 || !/^\d+\/\d+\/\d{4}$/.test(c[0])) continue; const v = n(c[5]); if (v > 0) { (pu[c[1].trim()] ||= {})[x.toISOString().slice(0, 7)] = v; q++; } }
    if (q) { console.log(d.toISOString().slice(0, 7), 'eventos', k, 'pu', q); break; } }
}
// datas específicas de referência (mercado inteiro)
const pd = {};
for (const s of ['2026-09-25', '2026-09-24', '2026-09-30']) { const x = new Date(s + 'T12:00:00Z'); const p = await txt(E + `emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=&dt_ini=${br(x)}&dt_fim=${br(x)}`); for (const l of p.split(/\r?\n/)) { const c = l.split('\t'); if (c.length >= 6 && /^\d+\/\d+\/\d{4}$/.test(c[0])) (pd[s] ||= {})[c[1].trim()] = n(c[5]); } }
const s1 = JSON.stringify(ev), s2 = JSON.stringify(pu);
console.log('ativos com eventos', Object.keys(ev).length, 'linhas', linhasEv, 'bytes ev', s1.length, 'bytes pu', s2.length);
writeFileSync('teste/deb-saida.json', JSON.stringify({ ev, pu, pd }));
