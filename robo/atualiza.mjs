// Robô diário: busca cotações, dólar e indicadores de fontes públicas e grava mercado.json.
// Não contém nem recebe dados da carteira: baixa o mercado inteiro e o app escolhe o que usar.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
const UA = { accept: 'application/json,text/html,*/*', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const num = s => { const t = String(s).replace(/<[^>]+>/g, '').replace(/\./g, '').replace(',', '.').replace('%', '').trim(); const v = parseFloat(t); return isFinite(v) ? v : null; };
const pct = s => { const v = num(s); return v == null ? null : v / 100; };
async function texto(url, enc = 'utf-8') { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return new TextDecoder(enc).decode(await r.arrayBuffer()); }
function tabela(html) {
  const linhas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
  const cab = linhas.find(l => l.includes('Papel')); return { cab, linhas: linhas.filter(l => l.length === cab?.length && l !== cab) };
}
const status = {}; const saida = { geradoEm: new Date().toISOString(), status, acoes: {}, fiis: {}, exterior: {} };
const tenta = async (nome, f) => { try { status[nome] = await f(); } catch (e) { status[nome] = 'falhou: ' + e.message; console.error(nome, e.message); } };

await tenta('dolar', async () => { const j = JSON.parse(await texto('https://economia.awesomeapi.com.br/json/last/USD-BRL')); saida.usdbrl = +j.USDBRL.bid; saida.usdbrlVar = +j.USDBRL.pctChange / 100; return 'ok ' + saida.usdbrl; });
if (!saida.usdbrl) await tenta('dolar2', async () => { const j = JSON.parse(await texto('https://open.er-api.com/v6/latest/USD')); saida.usdbrl = +j.rates.BRL; return 'ok ' + saida.usdbrl; });

await tenta('acoes', async () => {
  const { cab, linhas } = tabela(await texto('https://www.fundamentus.com.br/resultado.php', 'iso-8859-1'));
  const i = n => cab.findIndex(c => c.toLowerCase().startsWith(n.toLowerCase()));
  for (const l of linhas) { const c = num(l[i('Cotação')]); if (!c) continue; const pl = num(l[i('P/L')]), pvp = num(l[i('P/VP')]), pebit = num(l[i('P/EBIT')]), evebit = num(l[i('EV/EBIT')]);
    saida.acoes[l[0]] = { preco: c, pl, pvp, dy: pct(l[i('Div.Yield')]), lpa: pl ? c / pl : null, vpa: pvp ? c / pvp : null, roe: pct(l[i('ROE')]), roic: pct(l[i('ROIC')]), margemLiq: pct(l[i('Mrg. Líq')]), margemEbit: pct(l[i('Mrg Ebit')]),
      dlEbit: pebit != null && evebit != null ? evebit - pebit : null, divBrutaPatr: num(l[i('Dív.Brut')]), cresc5a: pct(l[i('Cresc')]), liq2m: num(l[i('Liq.2meses')]), patrimonio: num(l[i('Patrim')]) }; }
  return 'ok ' + Object.keys(saida.acoes).length;
});
await tenta('fiis', async () => {
  const { cab, linhas } = tabela(await texto('https://www.fundamentus.com.br/fii_resultado.php', 'iso-8859-1'));
  const i = n => cab.findIndex(c => c.toLowerCase().startsWith(n.toLowerCase()));
  for (const l of linhas) { const c = num(l[i('Cotação')]); if (!c) continue; saida.fiis[l[0]] = { preco: c, segmento: l[i('Segmento')], dy: pct(l[i('Dividend Yield')]), pvp: num(l[i('P/VP')]), ffoYield: pct(l[i('FFO Yield')]), liquidez: num(l[i('Liquidez')]), vacancia: pct(l[i('Vacância')]) }; }
  return 'ok ' + Object.keys(saida.fiis).length;
});
// Exterior: lista genérica de ETFs e ações populares (não reflete a carteira de ninguém)
const EXT = ['VT', 'VTI', 'VOO', 'SPY', 'QQQ', 'VXUS', 'VEA', 'VWO', 'VLUE', 'VNQ', 'SCHD', 'BND', 'IVV', 'O', 'MSFT', 'AAPL', 'GOOGL', 'AMZN', 'NVDA', 'META', 'AMAT', 'BRK-B', 'JNJ', 'KO', 'JPM', 'V', 'TSLA', 'AVGO', 'COST', 'PG'];
// cada ativo tenta duas fontes públicas, em ordem
const ETFS = new Set(['VT', 'VTI', 'VOO', 'SPY', 'QQQ', 'VXUS', 'VEA', 'VWO', 'VLUE', 'VNQ', 'SCHD', 'BND', 'IVV']);
const usd = s => { const v = parseFloat(String(s ?? '').replace(/[$,]/g, '')); return isFinite(v) ? v : null; };
await tenta('exterior', async () => { let ok = 0; const erros = new Set();
  for (const t of EXT) {
    try { const j = JSON.parse(await texto(`https://api.nasdaq.com/api/quote/${t.replace('-', '.')}/info?assetclass=${ETFS.has(t) ? 'etf' : 'stocks'}`)); const p = j.data.primaryData; const preco = usd(p.lastSalePrice), var_ = usd(p.netChange);
      if (!preco) throw new Error('sem preço'); saida.exterior[t.replace('-', '.')] = { preco, anterior: var_ != null ? preco - var_ : null, hora: p.lastTradeTimestamp, fonte: 'nasdaq' }; ok++; continue; } catch (e) { erros.add('nasdaq: ' + e.message.slice(0, 60)); }
    try { const j = JSON.parse(await texto(`https://query2.finance.yahoo.com/v8/finance/chart/${t}?range=5d&interval=1d`)); const m = j.chart.result[0].meta; saida.exterior[t.replace('-', '.')] = { preco: m.regularMarketPrice, anterior: m.chartPreviousClose ?? null, hora: m.regularMarketTime, fonte: 'yahoo' }; ok++; } catch (e) { erros.add('yahoo: ' + e.message.slice(0, 60)); }
  }
  if (!ok) throw new Error([...erros].slice(0, 3).join(' | ')); return 'ok ' + ok + (erros.size ? ' (' + [...erros][0] + ')' : ''); });

// proventos anunciados (agenda geral do mercado, não só de uma carteira)
saida.agenda = [];
const dbr = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s ?? '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const agenda = async (tipo) => {
  const d = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const j = JSON.parse(await texto(`https://statusinvest.com.br/${tipo}/getearnings?IndiceCode=&Filter=&Start=${d(-45)}&End=${d(120)}`));
  const vistos = new Set(); let n = 0;
  for (const lista of [j.dateCom, j.datePayment, j.provisioned]) for (const e of lista || []) {
    const o = { t: String(e.code || '').toUpperCase(), tipo: e.earningType || e.earningTypeName || '', com: dbr(e.dateCom), pag: dbr(e.paymentDividend), valor: num(e.resultAbsoluteValue) };
    const ch = [o.t, o.tipo, o.com, o.pag, o.valor].join('|'); if (!o.t || o.valor == null || vistos.has(ch)) continue;
    vistos.add(ch); saida.agenda.push(o); n++;
  }
  if (!n) throw new Error('vazio; chaves: ' + Object.keys(j).join(',') + ' ' + JSON.stringify(j).slice(0, 300));
  return 'ok ' + n;
};
await tenta('agendaAcoes', () => agenda('acao'));
await tenta('agendaFiis', () => agenda('fii'));

// mantém o último dado bom de cada bloco se a fonte falhar hoje
if (existsSync('mercado.json')) { const ant = JSON.parse(readFileSync('mercado.json', 'utf8'));
  // fechamento do pregão anterior, para o app calcular a variação do dia
  const dia = iso => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  if (ant.geradoEm && dia(ant.geradoEm) !== dia(saida.geradoEm)) { saida.anterior = { data: dia(ant.geradoEm), precos: {} }; for (const k of ['acoes', 'fiis']) for (const t in ant[k] || {}) saida.anterior.precos[t] = ant[k][t].preco; }
  else if (ant.anterior) saida.anterior = ant.anterior;
  for (const k of ['acoes', 'fiis', 'exterior']) if (!Object.keys(saida[k]).length && ant[k]) { saida[k] = ant[k]; status[k] += ' (mantido o anterior)'; } if (!saida.usdbrl) saida.usdbrl = ant.usdbrl;
  if (!saida.agenda.length && ant.agenda) saida.agenda = ant.agenda; }
writeFileSync('mercado.json', JSON.stringify(saida));
console.log(JSON.stringify(status, null, 1));
