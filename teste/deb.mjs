// Teste 2: descobrir as páginas de eventos do SND (mercado inteiro; nada da carteira)
import { writeFileSync } from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const out = {};
async function get(nome, url) {
  try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(40000) }); const b = new TextDecoder('iso-8859-1').decode(await r.arrayBuffer());
    console.log(`== ${nome} HTTP ${r.status} ${b.length}`); out[nome] = { url, status: r.status, tam: b.length, ini: b.slice(0, 2500), links: [...new Set([...b.matchAll(/(?:href|action|src)\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]).filter(x => /asp|exploreosnd/i.test(x)))] }; return b; }
  catch (e) { out[nome] = { url, erro: e.message }; return ''; }
}
const H = 'https://www.debentures.com.br';
await get('home', H + '/');
await get('explore', H + '/exploreosnd/exploreosnd.asp');
await get('consulta', H + '/exploreosnd/consultaadados/consultaadados.asp');
for (const p of ['eventosfinanceiros/agenda_f.asp', 'eventosfinanceiros/pupagamentos_f.asp', 'eventosfinanceiros/pu_eventos_f.asp', 'eventosfinanceiros/precosdeeventos_f.asp', 'eventosfinanceiros/eventos_f.asp', 'emissoesdedebentures/puhistorico_f.asp', 'eventosfinanceiros/']) await get(p, H + '/exploreosnd/consultaadados/' + p);
await get('puhist2', H + '/exploreosnd/consultaadados/emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=ECHP11&dt_ini=&dt_fim=');
await get('puhist3', H + '/exploreosnd/consultaadados/emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=ECHP11++++&dt_ini=01%2F06%2F2026&dt_fim=10%2F12%2F2026');
writeFileSync('teste/deb-saida.json', JSON.stringify(out, null, 1));
