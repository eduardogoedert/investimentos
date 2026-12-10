// Teste 3: PU de eventos e PU histórico do mercado inteiro (nada da carteira)
import { writeFileSync } from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const out = {};
async function get(nome, url) {
  try { const t0 = Date.now(); const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(90000) }); const b = new TextDecoder('iso-8859-1').decode(await r.arrayBuffer());
    console.log(`== ${nome} HTTP ${r.status} ${b.length} ${Date.now() - t0}ms`); out[nome] = { url, status: r.status, tam: b.length, ms: Date.now() - t0, ini: b.slice(0, 2500), form: (b.match(/<form[\s\S]*?<\/form>/i) || [''])[0].replace(/<option[^>]*>[^<]*<\/option>/gi, '').slice(0, 6000) }; return b; }
  catch (e) { out[nome] = { url, erro: e.message }; return ''; }
}
const E = 'https://www.debentures.com.br/exploreosnd/consultaadados/';
await get('pudeevF', E + 'eventosfinanceiros/pudeeventos_f.asp');
await get('agendaF', E + 'eventosfinanceiros/agenda_f.asp');
await get('pudeevE1', E + 'eventosfinanceiros/pudeeventos_e.asp?op_exc=False&ativo=&dt_ini=01%2F10%2F2026&dt_fim=10%2F12%2F2026');
await get('pudeevE2', E + 'eventosfinanceiros/pudeeventos_e.asp?op_exc=False&ativo=ECHP11++++&dt_ini=&dt_fim=');
await get('pudeevR', E + 'eventosfinanceiros/pudeeventos_r.asp?op_exc=False&ativo=&dt_ini=01%2F11%2F2026&dt_fim=10%2F12%2F2026');
await get('puhistTodos', E + 'emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=&dt_ini=09%2F12%2F2026&dt_fim=09%2F12%2F2026');
await get('agendaPassado', E + 'eventosfinanceiros/agenda_e.asp?op_exc=False&emissor=&ativo=&dt_ini=01%2F11%2F2026&dt_fim=20%2F11%2F2026&evento=');
const o2 = {}; for (const k in out) o2[k] = out[k]; writeFileSync('teste/deb-saida.json', JSON.stringify(o2, null, 1));
