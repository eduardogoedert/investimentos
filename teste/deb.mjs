// Teste de fontes de debêntures (mercado inteiro; nada da carteira)
import { writeFileSync } from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const out = {};
async function get(nome, url, enc = 'iso-8859-1') {
  try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(40000) }); const b = new TextDecoder(enc).decode(await r.arrayBuffer());
    console.log(`== ${nome} HTTP ${r.status} ${r.headers.get('content-type')} ${b.length} bytes`); out[nome] = { status: r.status, tipo: r.headers.get('content-type'), tam: b.length, ini: b.slice(0, 3000), fim: b.slice(-1500) }; return b; }
  catch (e) { console.log(`== ${nome} falhou ${e.message}`); out[nome] = { erro: e.message }; return ''; }
}
const yymmdd = d => d.toISOString().slice(2, 10).replace(/-/g, '');
for (let i = 0; i < 6; i++) { const d = new Date(Date.now() - i * 864e5); const b = await get('anbima' + i, `https://www.anbima.com.br/informacoes/merc-sec-debentures/arqs/db${yymmdd(d)}.txt`); if (b.includes('@')) { out.anbimaTxt = b; break; } }
const S = 'https://www.debentures.com.br/exploreosnd/consultaadados/eventosfinanceiros/';
const br = d => d.toISOString().slice(0, 10).split('-').reverse().join('/');
const ini = br(new Date(Date.now() - 60 * 864e5)), fim = br(new Date(Date.now() + 60 * 864e5));
const u1 = S + `pupagamentos_e.asp?op_exc=False&emissor=&ativo=&dt_ini=${ini}&dt_fim=${br(new Date())}`;
const b1 = await get('sndPagTodos', u1); if (b1.length > 3000) out.sndPagTodosTxt = b1.slice(0, 400000);
await get('sndPagUm', S + 'pupagamentos_e.asp?op_exc=False&emissor=&ativo=ECHP11&dt_ini=&dt_fim=');
const b3 = await get('sndAgenda', S + `agenda_e.asp?op_exc=False&emissor=&ativo=&dt_ini=${br(new Date())}&dt_fim=${fim}&evento=`); if (b3.length > 3000) out.sndAgendaTxt = b3.slice(0, 400000);
await get('sndPuHist', 'https://www.debentures.com.br/exploreosnd/consultaadados/emissoesdedebentures/puhistorico_e.asp?op_exc=False&ativo=ECHP11&dt_ini=01/11/2026&dt_fim=&Submit.x=&Submit.y=');
await get('sndCarac', 'https://www.debentures.com.br/exploreosnd/consultaadados/emissoesdedebentures/caracteristicas_e.asp?tip_deb=publicas&op_exc=Nada');
await get('anbimaData', 'https://data.anbima.com.br/debentures/ECHP11/agenda');
await get('anbimaApi', 'https://data-api.prd.anbima.com.br/web-bff/v1/debentures/ECHP11/agenda?page=0&size=50', 'utf-8');
writeFileSync('teste/deb-saida.json', JSON.stringify(out, null, 1));
