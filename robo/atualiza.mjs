// Robô diário: busca cotações, dólar e indicadores de fontes públicas e grava mercado.json.
// Não contém nem recebe dados da carteira: baixa o mercado inteiro e o app escolhe o que usar.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { daB3, juntaB3, firmaValor } from './proventos.mjs';
const UA = { accept: 'application/json,text/html,*/*', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'accept-language': 'pt-BR,pt;q=0.9' };
const num = s => { const t = String(s).replace(/<[^>]+>/g, '').replace(/\./g, '').replace(',', '.').replace('%', '').trim(); const v = parseFloat(t); return isFinite(v) ? v : null; };
const pct = s => { const v = num(s); return v == null ? null : v / 100; };
async function texto(url, enc = 'utf-8', prazo = 30000) { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(prazo) }); if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return new TextDecoder(enc).decode(await r.arrayBuffer()); }
function tabela(html) {
  const linhas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
  const cab = linhas.find(l => l.includes('Papel')); return { cab, linhas: linhas.filter(l => l.length === cab?.length && l !== cab) };
}
// lista geral do Fundamentus: a conexão cai de vez em quando; espera e tenta de novo antes de desistir
async function textoF(url) { for (let k = 0; ; k++) { try { return await texto(url, 'iso-8859-1'); } catch (e) { if (k >= 2) throw e; await new Promise(r => setTimeout(r, 4000 * (k + 1))); } } }
const status = {}; const saida = { geradoEm: new Date().toISOString(), status, acoes: {}, fiis: {}, exterior: {} };
const tenta = async (nome, f) => { try { status[nome] = await f(); } catch (e) { status[nome] = 'falhou: ' + e.message; console.error(nome, e.message); } };

await tenta('dolar', async () => { const j = JSON.parse(await texto('https://economia.awesomeapi.com.br/json/last/USD-BRL')); saida.usdbrl = +j.USDBRL.bid; saida.usdbrlVar = +j.USDBRL.pctChange / 100; return 'ok ' + saida.usdbrl; });
if (!saida.usdbrl) await tenta('dolar2', async () => { const j = JSON.parse(await texto('https://open.er-api.com/v6/latest/USD')); saida.usdbrl = +j.rates.BRL; return 'ok ' + saida.usdbrl; });
await tenta('euro', async () => { const j = JSON.parse(await texto('https://economia.awesomeapi.com.br/json/last/EUR-BRL')); saida.eurbrl = +j.EURBRL.bid; saida.eurbrlVar = +j.EURBRL.pctChange / 100; return 'ok ' + saida.eurbrl; });
if (!(saida.eurbrl > 1)) await tenta('euro2', async () => { const j = JSON.parse(await texto('https://open.er-api.com/v6/latest/EUR')); saida.eurbrl = +j.rates.BRL; return 'ok ' + saida.eurbrl; });

await tenta('acoes', async () => {
  const { cab, linhas } = tabela(await textoF('https://www.fundamentus.com.br/resultado.php'));
  const i = n => cab.findIndex(c => c.toLowerCase().startsWith(n.toLowerCase()));
  for (const l of linhas) { const c = num(l[i('Cotação')]); if (!c) continue; const pl = num(l[i('P/L')]), pvp = num(l[i('P/VP')]), pebit = num(l[i('P/EBIT')]), evebit = num(l[i('EV/EBIT')]);
    saida.acoes[l[0]] = { preco: c, pl, pvp, dy: pct(l[i('Div.Yield')]), lpa: pl ? c / pl : null, vpa: pvp ? c / pvp : null, roe: pct(l[i('ROE')]), roic: pct(l[i('ROIC')]), margemLiq: pct(l[i('Mrg. Líq')]), margemEbit: pct(l[i('Mrg Ebit')]),
      dlEbit: pebit != null && evebit != null ? evebit - pebit : null, divBrutaPatr: num(l[i('Dív.Brut')]), cresc5a: pct(l[i('Cresc')]), liq2m: num(l[i('Liq.2meses')]), patrimonio: num(l[i('Patrim')]) }; }
  return 'ok ' + Object.keys(saida.acoes).length;
});
await tenta('fiis', async () => {
  const { cab, linhas } = tabela(await textoF('https://www.fundamentus.com.br/fii_resultado.php'));
  const i = n => cab.findIndex(c => c.toLowerCase().startsWith(n.toLowerCase()));
  for (const l of linhas) { const c = num(l[i('Cotação')]); if (!c) continue; saida.fiis[l[0]] = { preco: c, segmento: l[i('Segmento')], dy: pct(l[i('Dividend Yield')]), pvp: num(l[i('P/VP')]), ffoYield: pct(l[i('FFO Yield')]), liquidez: num(l[i('Liquidez')]), vacancia: pct(l[i('Vacância')]) }; }
  return 'ok ' + Object.keys(saida.fiis).length;
});
// Fundamentus fora do ar: a lista parte da última boa (mercado.json) e, para os papéis que faltarem, do último fechamento do cothist.json,
// para o pregão da B3 abaixo ainda atualizar as cotações (sem isso, só sobravam os 16 BDRs/ETFs e o app caía em preços velhos)
for (const k of ['acoes', 'fiis']) if (!Object.keys(saida[k]).length) { let n = 0;
  const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8'))[k] || {} : {};
  for (const t in ant) if (ant[t].preco > 0) { const { var: _v, ...r } = ant[t]; saida[k][t] = r; n++; }
  if (k === 'acoes' && existsSync('cothist.json')) { const H = JSON.parse(readFileSync('cothist.json', 'utf8')).b3 || {};
    for (const t in H) if (!saida.acoes[t] && !saida.fiis[t] && H[t].u?.[1] > 0) { saida.acoes[t] = { preco: H[t].u[1] }; n++; } }
  status[k] += ` (${n} da lista anterior)`; }
// Cotação do pregão (B3, atraso de 15 min): o Fundamentus só traz o fechamento do dia anterior. Lista geral dos papéis mais negociados, não de uma carteira.
await tenta('b3', async () => {
  const alvos = [...Object.entries(saida.acoes).filter(([, a]) => a.liq2m >= 5e5 || a.liq2m === undefined).map(([t]) => ['acoes', t]), ...Object.entries(saida.fiis).filter(([, f]) => f.liquidez >= 1e5).map(([t]) => ['fiis', t])];
  // BDRs e ETFs populares que o Fundamentus não lista (lista genérica)
  for (const t of ['AAPL34', 'MSFT34', 'GOGL34', 'AMZO34', 'NVDC34', 'TSLA34', 'M1TA34', 'MELI34', 'JBSS32', 'ROXO34', 'BERK34', 'IVVB11', 'BOVA11', 'SMAL11', 'HASH11', 'GOLD11']) if (!saida.acoes[t]) { saida.acoes[t] = {}; alvos.push(['acoes', t]); }
  let ok = 0, falhas = 0, hora = '', i = 0;
  const um = async () => { while (i < alvos.length) { const [k, t] = alvos[i++]; try { const j = JSON.parse(await texto('https://cotacao.b3.com.br/mds/api/v1/instrumentQuotation/' + t)); const q = j.Trad?.[0]?.scty?.SctyQtn; if (q?.curPrc > 0) { const ds = (j.Trad[0].scty.desc || '').replace(/\s+/g, ' ').trim(); if (ds) saida[k][t].nome = ds; saida[k][t].preco = q.curPrc; saida[k][t].var = q.prcFlcn != null ? q.prcFlcn / 100 : null; ok++; if (j.Msg?.dtTm > hora) hora = j.Msg.dtTm; } } catch (_) { falhas++; } } };
  await Promise.all(Array.from({ length: 8 }, um));
  for (const t in saida.acoes) if (!(saida.acoes[t].preco > 0)) delete saida.acoes[t];
  if (ok) saida.b3Em = hora;
  if (!ok) throw new Error('nenhuma cotação de ' + alvos.length);
  return `ok ${ok} de ${alvos.length}, ${falhas} falhas, ${hora}`;
});
// Exterior: lista genérica de ETFs e ações populares (não reflete a carteira de ninguém)
const EXT = ['VT', 'VTI', 'VOO', 'SPY', 'QQQ', 'VXUS', 'VEA', 'VWO', 'VLUE', 'VNQ', 'SCHD', 'BND', 'IVV', 'O', 'MSFT', 'AAPL', 'GOOGL', 'AMZN', 'NVDA', 'META', 'AMAT', 'BRK-B', 'JNJ', 'KO', 'JPM', 'V', 'TSLA', 'AVGO', 'COST', 'PG'];
// cada ativo tenta duas fontes públicas, em ordem
const ETFS = new Set(['VT', 'VTI', 'VOO', 'SPY', 'QQQ', 'VXUS', 'VEA', 'VWO', 'VLUE', 'VNQ', 'SCHD', 'BND', 'IVV']);
const usd = s => { const v = parseFloat(String(s ?? '').replace(/[$,]/g, '')); return isFinite(v) ? v : null; };
// Nasdaq: depois de 3 falhas seguidas é dada como fora do ar nesta rodada (cada tentativa perdida custava 30 s e a rodada passava de meia hora)
let nqFalhas = 0;
const nasdaq = async (t, caminho, q = '') => { if (nqFalhas >= 3) throw new Error('nasdaq fora do ar nesta rodada');
  try { const j = JSON.parse(await texto(`https://api.nasdaq.com/api/quote/${t.replace('-', '.')}/${caminho}?assetclass=${ETFS.has(t) ? 'etf' : 'stocks'}${q}`, 'utf-8', 12000)); nqFalhas = 0; return j; } catch (e) { nqFalhas++; throw e; } };
const SA = (t, caminho) => texto(`https://stockanalysis.com/api/${caminho.replace('*', `${ETFS.has(t) ? 'e' : 's'}/${t.replace('-', '.')}`)}`, 'utf-8', 15000).then(JSON.parse);
const isoDe = x => { if (x == null || x === '') return null; if (typeof x === 'number') return new Date(x * (x < 1e12 ? 1000 : 1)).toISOString().slice(0, 10);
  let m = /(\d{4}-\d{2}-\d{2})/.exec(x); if (m) return m[1]; m = /([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})/.exec(x); const k = m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[1]) : -1; return k >= 0 ? `${m[3]}-${String(k + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
// cotação: Nasdaq e, para o que faltar, CNBC (todos num pedido só), stockanalysis e Yahoo. `dia` = pregão a que o preço pertence
await tenta('exterior', async () => { const fontes = {}, erros = new Set(), falta = () => EXT.filter(t => !saida.exterior[t.replace('-', '.')]);
  const poe = (t, o) => { if (!(o.preco > 0)) throw new Error(o.fonte + ' sem preço'); saida.exterior[t.replace('-', '.')] = o; fontes[o.fonte] = (fontes[o.fonte] || 0) + 1; };
  for (const t of EXT) try { const j = await nasdaq(t, 'info'), p = j.data.primaryData, preco = usd(p.lastSalePrice), v = usd(p.netChange);
    poe(t, { preco, anterior: v != null ? preco - v : null, hora: p.lastTradeTimestamp, dia: isoDe(p.lastTradeTimestamp), fonte: 'nasdaq', nome: (j.data.companyName || '').replace(/\s+(Common Stock|Common Shares|Class [A-C].*|Ordinary Shares.*|ETF Shares|American Depositary.*)$/i, '').trim() || undefined }); } catch (e) { erros.add('nasdaq: ' + e.message.slice(0, 60)); }
  if (falta().length) try { const j = JSON.parse(await texto('https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=0&output=json&symbols=' + falta().map(t => t.replace('-', '.')).join('%7C'), 'utf-8', 20000));
    const L = j.FormattedQuoteResult?.FormattedQuote || []; for (const q of Array.isArray(L) ? L : [L]) { const t = falta().find(x => x.replace('-', '.') === q.symbol); if (!t || (q.currencyCode && q.currencyCode !== 'USD')) continue; try { poe(t, { preco: usd(q.last), anterior: usd(q.previous_day_closing), hora: q.last_time || null, dia: isoDe(q.last_time), fonte: 'cnbc' }); } catch (e) { erros.add(e.message); } } } catch (e) { erros.add('cnbc: ' + e.message.slice(0, 60)); }
  let sa = 0; for (const t of falta()) { if (sa >= 3) break; try { const q = (await SA(t, 'quotes/*')).data; poe(t, { preco: +q.p, anterior: +q.cl > 0 ? +q.cl : null, hora: q.u || q.td || null, dia: isoDe(q.td), fonte: 'stockanalysis' }); sa = 0; } catch (e) { sa++; erros.add('stockanalysis: ' + e.message.slice(0, 60)); } }
  let yh = 0; for (const t of falta()) { if (yh >= 3) break; try { const m = JSON.parse(await texto(`https://query2.finance.yahoo.com/v8/finance/chart/${t}?range=5d&interval=1d`, 'utf-8', 12000)).chart.result[0].meta; poe(t, { preco: m.regularMarketPrice, anterior: null, hora: m.regularMarketTime, dia: isoDe(m.regularMarketTime), fonte: 'yahoo' }); yh = 0; } catch (e) { yh++; erros.add('yahoo: ' + e.message.slice(0, 60)); } }
  const ok = EXT.length - falta().length; if (!ok) throw new Error([...erros].slice(0, 4).join(' | ')); return `ok ${ok} de ${EXT.length} ${JSON.stringify(fontes)}` + (erros.size ? ' (' + [...erros].slice(0, 3).join(' | ') + ')' : ''); });
// série diária de um ativo do exterior desde uma data: Nasdaq, stockanalysis, CNBC. Devolve { pts: [[data, fechamento]], fonte }
const hFalhas = {};
async function serieEXT(t, desde, ate) { const erros = [];
  const ts = { nasdaq: async () => ((await nasdaq(t, 'historical', `&fromdate=${desde}&todate=${ate}&limit=9999`)).data?.tradesTable?.rows || []).map(r => { const k = /(\d{2})\/(\d{2})\/(\d{4})/.exec(r.date || ''); return [k && `${k[3]}-${k[1]}-${k[2]}`, usd(r.close)]; }),
    stockanalysis: async () => { const j = await SA(t, 'symbol/*/history?range=5Y&period=Daily'), L = Array.isArray(j.data) ? j.data : j.data?.data || []; return L.map(r => [isoDe(r.t), +r.c]); },
    cnbc: async () => { const j = JSON.parse(await texto(`https://ts-api.cnbc.com/harmony/app/charts/1Y.json?symbol=${t.replace('-', '.')}`, 'utf-8', 15000)); return (j.barData?.priceBars || []).map(b => [String(b.tradeTime || '').replace(/^(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3'), +b.close]); } };
  for (const f in ts) { if (hFalhas[f] >= 3) continue; try { const pts = (await ts[f]()).filter(([d, p]) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d >= desde && d <= ate && p > 0); if (!pts.length) throw new Error('vazio'); hFalhas[f] = 0; return { pts, fonte: f }; } catch (e) { hFalhas[f] = (hFalhas[f] || 0) + 1; erros.push(f + ': ' + e.message.slice(0, 50)); } }
  throw new Error(erros.join(' | ') || 'fontes fora do ar'); }
// Europa: lista genérica de ETFs UCITS populares negociados em euro (Xetra e Euronext Amsterdã); não reflete a carteira de ninguém.
// A chave é o código usual do ETF; [símbolo no Yahoo, ISIN]. Duas fontes, em ordem: justETF (pelo ISIN, em euro) e Yahoo; só entram cotações em euro.
const EUR_ETF = { VWCE: ['VWCE.DE', 'IE00BK5BQT80'], VWRL: ['VWRL.AS', 'IE00B3RBWM25'], VGLA: ['VGLA.DE', 'IE000VAHT5T0'], IWDA: ['IWDA.AS', 'IE00B4L5Y983'], EUNL: ['EUNL.DE', 'IE00B4L5Y983'], IWQU: ['IWQU.AS', 'IE00BP3QZ601'], IS3Q: ['IS3Q.DE', 'IE00BP3QZ601'], CSPX: ['CSPX.AS', 'IE00B5BMR087'], SXR8: ['SXR8.DE', 'IE00B5BMR087'], VUAA: ['VUAA.DE', 'IE00BFMXXD54'], VUSA: ['VUSA.AS', 'IE00B3XXRP09'], EIMI: ['EIMI.AS', 'IE00BKM4GZ66'], VHYL: ['VHYL.AS', 'IE00B8GKDB10'], XDWD: ['XDWD.DE', 'IE00BJ0KDQ92'], AGGH: ['AGGH.AS', 'IE00BDBRDM35'] };
const yahoo = async (sym, q) => JSON.parse(await texto(`https://query2.finance.yahoo.com/v8/finance/chart/${sym}?${q}`)).chart.result[0];
const jetf = async (isin, caminho, q = '') => JSON.parse(await texto(`https://www.justetf.com/api/etfs/${isin}/${caminho}?locale=en&currency=EUR&isin=${isin}${q}`));
const rawDe = x => (typeof x === 'number' ? x : x && typeof x.raw === 'number' ? x.raw : null);
// série diária e dividendos de um ETF europeu: justETF (gráfico de desempenho em valor de mercado) e, se falhar, Yahoo. Devolve [[data, preço]], [[data ex, valor]]
async function serieEU(k, desde) { const [sym, isin] = EUR_ETF[k];
  try { const j = await jetf(isin, 'performance-chart', `&valuesType=MARKET_VALUE&reduceData=false&includeDividends=false&features=DIVIDENDS&dateFrom=${desde}&dateTo=${new Date().toISOString().slice(0, 10)}`);
    const pts = (j.series || []).map(x => [String(x.date).slice(0, 10), rawDe(x.value)]).filter(x => x[1] > 0), dv = (j.features?.DIVIDENDS || j.dividends || []).map(x => [String(x.date).slice(0, 10), rawDe(x.value ?? x.amount)]).filter(x => x[1] > 0);
    if (pts.length > 20) return { pts, dv, fonte: 'justetf' }; } catch (_) {}
  const r = await yahoo(sym, `period1=${Math.floor(new Date(desde + 'T00:00:00Z') / 1000)}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div`); if (r.meta.currency !== 'EUR') throw new Error(sym + ' ' + r.meta.currency);
  const cl = r.indicators?.quote?.[0]?.close || []; return { pts: (r.timestamp || []).map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), cl[i]]).filter(x => x[1] > 0), dv: Object.values(r.events?.dividends || {}).map(x => [new Date(x.date * 1000).toISOString().slice(0, 10), x.amount]).filter(x => x[1] > 0), fonte: 'yahoo' }; }
await tenta('europa', async () => { let ok = 0; const erros = new Set(), fontes = {};
  for (const [k, [sym, isin]] of Object.entries(EUR_ETF)) {
    try { const q = await jetf(isin, 'quote'), p = rawDe(q.latestQuote), a = rawDe(q.previousQuote); if (!(p > 0)) throw new Error('justetf sem preço');
      saida.exterior[k] = { preco: p, anterior: a > 0 ? a : null, hora: q.latestQuoteDate || null, dia: isoDe(rawDe(q.latestQuoteDate) ?? q.latestQuoteDate), fonte: 'justetf', moeda: 'EUR' }; ok++; fontes.justetf = (fontes.justetf || 0) + 1; continue; } catch (e) { erros.add(e.message.slice(0, 50)); }
    try { const m = (await yahoo(sym, 'range=1d&interval=1d')).meta; if (m.currency !== 'EUR' || !(m.regularMarketPrice > 0)) throw new Error(sym + ' ' + m.currency);
      saida.exterior[k] = { preco: m.regularMarketPrice, anterior: m.chartPreviousClose ?? null, hora: m.regularMarketTime, dia: isoDe(m.regularMarketTime), fonte: 'yahoo', moeda: 'EUR', nome: (m.longName || m.shortName || '').trim() || undefined }; ok++; fontes.yahoo = (fontes.yahoo || 0) + 1; } catch (e) { erros.add('yahoo: ' + e.message.slice(0, 50)); } }
  if (!ok) throw new Error([...erros].slice(0, 3).join(' | ')); return 'ok ' + ok + ' de ' + Object.keys(EUR_ETF).length + ' ' + JSON.stringify(fontes) + (erros.size ? ' (' + [...erros][0] + ')' : ''); });

// proventos anunciados: uma vez por dia, para os papéis mais negociados do mercado (lista geral, não de uma carteira)
saida.agenda = []; saida.datas = []; // datas: proventos antigos com pagamento ainda por vir (só a data interessa)
{
  const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {};
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  if (ant.agendaEm === hoje && (ant.agenda || []).length && !process.env.AGENDA) { saida.agenda = ant.agenda; saida.datas = ant.datas || []; saida.agendaEm = hoje; status.agenda = 'do dia (' + ant.agenda.length + ')'; }
  else await tenta('agenda', async () => {
    const dbr = t => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
    const corte = new Date(Date.now() - 75 * 864e5).toISOString().slice(0, 10), corteD = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
    const alvos = [...Object.entries(saida.acoes).filter(([, a]) => a.liq2m >= 5e5).map(([t]) => [t, 'proventos.php?tipo=2&papel=']), ...Object.entries(saida.fiis).filter(([, f]) => f.liquidez >= 1e5).map(([t]) => [t, 'fii_proventos.php?papel='])];
    if (!alvos.length) throw new Error('sem lista de papéis');
    let falhas = 0, amostra = '';
    const um = async ([t, caminho]) => {
      try {
        const html = await texto('https://www.fundamentus.com.br/' + caminho + t, 'iso-8859-1');
        const linhas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
        const cab = linhas.find(l => l.some(c => /^valor/i.test(c))); if (!cab) return;
        if (!amostra) amostra = cab.join('|');
        const col = re => cab.findIndex(c => re.test(c));
        const iP = col(/pagamento/i), iC = cab.findIndex((c, k) => /data/i.test(c) && k !== iP), iV = col(/^valor/i), iT = col(/tipo/i), iQ = col(/quantas/i);
        for (const l of linhas) { if (l === cab || l.length !== cab.length) continue;
          const com = dbr(l[iC]); if (!com || com < corteD) continue;
          const v = num(l[iV]), q = iQ >= 0 ? num(l[iQ]) || 1 : 1; if (v == null) continue;
          const e = { t, tipo: (l[iT] || '').toUpperCase(), com, pag: iP >= 0 ? dbr(l[iP]) : null, valor: +(v / q).toFixed(8) };
          if (com >= corte) saida.agenda.push(e); else if (e.pag && e.pag >= hoje) saida.datas.push(e); }
      } catch (_) { falhas++; }
    };
    let k = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (k < alvos.length) { await um(alvos[k++]); await new Promise(r => setTimeout(r, 150)); } }));
    if (falhas > alvos.length / 2) { saida.agenda = []; saida.datas = []; throw new Error(falhas + ' de ' + alvos.length + ' páginas falharam'); }
    firmaValor(saida.agenda, ant.agenda);
    // o que veio da B3 fica até a próxima leitura dela, mais abaixo
    saida.agenda.push(...(ant.agenda || []).filter(e => e.f === 'b3' && e.com >= corte)); saida.datas.push(...(ant.datas || []).filter(e => e.f === 'b3' && e.pag >= hoje));
    saida.agendaEm = hoje;
    return `ok ${saida.agenda.length} eventos de ${alvos.length} papéis, ${falhas} falhas; colunas: ${amostra}`;
  });
}

// ---------- fontes oficiais ----------
// Banco Central (SGS): IPCA mensal, CDI mensal e meta da Selic
saida.indices = {};
await tenta('bcb', async () => {
  const br = d => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  const serie = async cod => { const j = JSON.parse(await texto(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${cod}/dados?formato=json&dataInicial=01/01/2018&dataFinal=${br(new Date())}`)); const o = {}; for (const x of j) { const [, m, a] = x.data.split('/'); o[`${a}-${m}`] = +(parseFloat(x.valor) / 100).toFixed(6); } return o; };
  saida.indices.ipca = await serie(433); saida.indices.cdi = await serie(4391);
  const u = JSON.parse(await texto('https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json')); saida.indices.selic = parseFloat(u[0].valor) / 100;
  try { const us = await serie(3696); saida.indices.usd = Object.fromEntries(Object.entries(us).map(([m, v]) => [m, +(v * 100).toFixed(4)])); } catch (_) {} // dólar de fim de mês (PTAX venda)
  try { const dia = async cod => { const j = JSON.parse(await texto(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${cod}/dados?formato=json&dataInicial=01/01/2018&dataFinal=${br(new Date())}`)); const o = {}; for (const x of j) { const [d, m, y] = x.data.split('/'); o[`${y}-${m}-${d}`] = +parseFloat(x.valor).toFixed(4); } return o; };
    const [a, b] = await Promise.all([dia(21619), dia(21620)]), E = {}; for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) E[d] = Math.max(a[d] || 0, b[d] || 0);
    const ds = Object.keys(E).sort(), mes = {}, corte = new Date(Date.now() - 50 * 864e5).toISOString().slice(0, 10), dd = {}; for (const d of ds) { if (E[d] > 1) { mes[d.slice(0, 7)] = E[d]; if (d >= corte) dd[d] = E[d]; } }
    if (Object.keys(mes).length > 12) { saida.indices.eur = mes; saida.indices.eurDia = dd; } } catch (_) {} // euro de fim de mês e dos últimos dias (PTAX)
  try { const j = JSON.parse(await texto(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?formato=json&dataInicial=${br(new Date(Date.now() - 50 * 864e5))}&dataFinal=${br(new Date())}`)); const o = {}; for (const x of j) { const [d, m, y] = x.data.split('/'); o[`${y}-${m}-${d}`] = +parseFloat(x.valor).toFixed(4); } if (Object.keys(o).length) saida.indices.usdDia = o; } catch (_) {} // dólar de cada dia (PTAX venda), para a evolução diária
  const k = Object.keys(saida.indices.ipca); if (k.length < 60) throw new Error('série curta');
  return `ok IPCA até ${k[k.length - 1]}, CDI até ${Object.keys(saida.indices.cdi).pop()}, Selic ${saida.indices.selic}`;
});
// Tesouro Direto (Tesouro Transparente): preço e taxa do dia de cada título
saida.tesouro = [];
await tenta('tesouro', async () => {
  const csv = await texto('https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv', 'iso-8859-1');
  const ls = csv.split(/\r?\n/); const cab = ls[0].split(';'); const iso = t => { const [d, m, a] = t.split('/'); return `${a}-${m}-${d}`; }; const n = t => parseFloat(String(t).replace(/\./g, '').replace(',', '.'));
  const ix = re => cab.findIndex(c => re.test(c)); const iT = ix(/tipo/i), iV = ix(/vencimento/i), iB = ix(/data base/i), iTx = ix(/taxa venda/i), iTc = ix(/taxa compra/i), iPv = ix(/pu venda/i), iPc = ix(/pu compra/i);
  if ([iT, iV, iB, iTx, iPv].some(i => i < 0)) throw new Error('colunas: ' + ls[0]);
  let max = ''; const linhas = []; for (let i = 1; i < ls.length; i++) { const c = ls[i].split(';'); if (c.length < cab.length) continue; const b = iso(c[iB]); if (b > max) max = b; linhas.push([b, c]); }
  for (const [b, c] of linhas) if (b === max) saida.tesouro.push({ titulo: c[iT], venc: iso(c[iV]), data: b, taxa: +(n(c[iTx]) / 100).toFixed(6), taxaCompra: +(n(c[iTc]) / 100).toFixed(6), pu: n(c[iPv]), puCompra: n(c[iPc]) });
  if (!saida.tesouro.length) throw new Error('vazio');
  return `ok ${saida.tesouro.length} títulos em ${max}`;
});
// CVM: informe mensal dos FIIs (valor patrimonial da cota, patrimônio, cotistas)
await tenta('cvmFiis', async () => {
  const { execSync } = await import('node:child_process');
  let ano = new Date().getUTCFullYear(), zip;
  for (const a of [ano, ano - 1]) { const r = await fetch(`https://dados.cvm.gov.br/dados/FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_${a}.zip`, { headers: UA, signal: AbortSignal.timeout(120000) }); if (r.ok) { zip = Buffer.from(await r.arrayBuffer()); ano = a; break; } }
  if (!zip) throw new Error('arquivo não encontrado');
  writeFileSync('/tmp/fii.zip', zip);
  const ler = parte => { const t = new TextDecoder('iso-8859-1').decode(execSync(`unzip -p /tmp/fii.zip 'inf_mensal_fii_${parte}_${ano}.csv'`, { maxBuffer: 3e8 })); const ls = t.split(/\r?\n/); return { cab: ls[0].split(';'), ls: ls.slice(1).map(l => l.split(';')) }; };
  const g = ler('geral'), c = ler('complemento');
  const col = (t, re) => t.cab.findIndex(x => re.test(x));
  const gC = col(g, /^CNPJ/i), gI = col(g, /ISIN/i), gD = col(g, /Data_Referencia/i);
  const cC = col(c, /^CNPJ/i), cD = col(c, /Data_Referencia/i), cV = col(c, /Valor_Patrimonial_Cotas/i), cP = col(c, /^Patrimonio_Liquido/i), cN = col(c, /Total_Numero_Cotistas/i), cQ = col(c, /Cotas_Emitidas/i);
  if ([gC, gI, cC, cD, cV].some(i => i < 0)) throw new Error('colunas geral: ' + g.cab.slice(0, 12).join(',') + ' | compl: ' + c.cab.slice(0, 14).join(','));
  const tk = new Map(); for (const l of g.ls) { const m = /^BR([A-Z0-9]{4})CTF/.exec(l[gI] || ''); if (m) tk.set(l[gC], m[1] + '11'); }
  { const gN = col(g, /^Nome_Fundo/i); if (gN >= 0) for (const l of g.ls) { const t = tk.get(l[gC]); if (t && saida.fiis[t] && l[gN]) saida.fiis[t].nome = l[gN].trim(); } }
  const ult = new Map(); for (const l of c.ls) { const t = tk.get(l[cC]); if (!t) continue; const a = ult.get(t); if (!a || l[cD] >= a[cD]) ult.set(t, l); }
  let n = 0; for (const [t, l] of ult) { const f = saida.fiis[t]; const vp = parseFloat(l[cV]); if (!f || !(vp > 0)) continue; f.vpCota = +vp.toFixed(4); f.vpData = l[cD]; if (cP >= 0) f.patrimonio = parseFloat(l[cP]) || null; if (cN >= 0) f.cotistas = parseInt(l[cN]) || null; if (cQ >= 0) f.cotas = parseFloat(l[cQ]) || null; n++; }
  if (!n) throw new Error('nenhum fundo casado; isin exemplo: ' + (g.ls[0] || [])[gI]);
  return `ok ${n} fundos (${ano})`;
});

// CVM: balanços anuais (DFP) dos últimos 5 anos, para o ROE médio de cada empresa. Pesado: roda uma vez por semana.
{
  const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {};
  const idade = ant.histEm ? (Date.now() - new Date(ant.histEm).getTime()) / 864e5 : 99;
  if (ant.hist && ant.histV === 5 && idade < 7 && !process.env.HIST) { saida.hist = ant.hist; saida.histEm = ant.histEm; saida.histV = 5; status.cvmBalancos = 'da semana'; }
  else await tenta('cvmBalancos', async () => {
    const { execSync } = await import('node:child_process');
    const baixa = async (url, arq) => { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error(url + ' HTTP ' + r.status); writeFileSync(arq, Buffer.from(await r.arrayBuffer())); };
    const csv = (zip, nome) => { const t = new TextDecoder('iso-8859-1').decode(execSync(`unzip -p ${zip} '${nome}'`, { maxBuffer: 1e9 })); const ls = t.split(/\r?\n/); const cab = ls[0].split(';'); return { cab, ls, col: re => cab.findIndex(c => re.test(c)) }; };
    const anoAtual = new Date().getUTCFullYear();
    // 1) código de negociação de cada CNPJ (formulário cadastral)
    const tk = new Map();
    for (const a of [anoAtual, anoAtual - 1]) { try { await baixa(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/FCA/DADOS/fca_cia_aberta_${a}.zip`, '/tmp/fca.zip'); const f = csv('/tmp/fca.zip', `fca_cia_aberta_valor_mobiliario_${a}.csv`); const iC = f.col(/^CNPJ/i), iT = f.col(/Codigo_Negociacao/i); if (iC < 0 || iT < 0) throw new Error('colunas FCA: ' + f.cab.join(',')); for (let i = 1; i < f.ls.length; i++) { const c = f.ls[i].split(';'); const t = (c[iT] || '').trim().toUpperCase(); if (/^[A-Z]{4}\d{1,2}$/.test(t)) { if (!tk.has(c[iC])) tk.set(c[iC], new Set()); tk.get(c[iC]).add(t); } } } catch (e) { if (!tk.size && a === anoAtual - 1) throw e; } }
    if (!tk.size) throw new Error('sem códigos de negociação');
    // 2) lucro e patrimônio de cada ano
    const porCnpj = new Map(); let anos = 0; const precoAno = {}; let plErro = '', nPl = 0;
    for (let a = anoAtual - 1; a >= anoAtual - 11 && anos < 10; a--) { // 10 anos de lucro e retorno; P/L de cada ano só nos 5 mais recentes
      try { await baixa(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/DFP/DADOS/dfp_cia_aberta_${a}.zip`, '/tmp/dfp.zip'); } catch (_) { continue; }
      const le = (parte, pega) => { for (const tipo of ['ind', 'con']) { let f; try { f = csv('/tmp/dfp.zip', `dfp_cia_aberta_${parte}_${tipo}_${a}.csv`); } catch (_) { continue; } const iC = f.col(/^CNPJ_CIA/), iO = f.col(/ORDEM_EXERC/), iD = f.col(/DS_CONTA/), iK = f.col(/CD_CONTA/), iV = f.col(/VL_CONTA/), iE = f.col(/ESCALA/); for (let i = 1; i < f.ls.length; i++) { const c = f.ls[i].split(';'); if (c.length < f.cab.length || !/LTIMO/.test(c[iO])) continue; pega(c[iC], tipo, c[iK], c[iD], parseFloat(c[iV]) * (/MIL/i.test(c[iE]) ? 1000 : 1)); } } };
      const reg = (cnpj) => { if (!porCnpj.has(cnpj)) porCnpj.set(cnpj, {}); const o = porCnpj.get(cnpj); return (o[a] = o[a] || {}); };
      // o consolidado é lido por último e substitui o individual quando existe
      le('DRE', (cnpj, tipo, k, d, v) => { const o = reg(cnpj); if (!v) return; /* conta zerada = não preenchida: seguradoras deixam zerado o demonstrativo que não usam */ const n2 = k.split('.').length === 2;
        if (/^Lucro.*Per[ií]odo$/i.test(d) && n2) o.ll = v; if (/Atribu[ií]do a S[oó]cios da Empresa Controladora/i.test(d)) o.llc = v;
        if (n2 && /(lucro|preju[ií]zo|resultado)/i.test(d) && /(per[ií]odo|exerc[ií]cio|l[ií]quido)/i.test(d) && !/(antes|bruto|financeir|descontinuad|abrangente)/i.test(d)) o.lx = v; });
      le('BPP', (cnpj, tipo, k, d, v) => { const o = reg(cnpj); if (/^Patrim[oô]nio L[ií]quido( Consolidado)?$/i.test(d) && k.split('.').length === 2) { o.pl = v; o.nc = 0; } if (/N[aã]o Controladores/i.test(d) && /^2\.\d\d\.\d\d$/.test(k)) o.nc = v; });
      // nº de ações no fim do ano (CVM) e preço do último pregão de dezembro (B3), para o P/L de cada ano
      if (anos < 5) try { const f = csv('/tmp/dfp.zip', `dfp_cia_aberta_composicao_capital_${a}.csv`); const iC = f.col(/^CNPJ_CIA/), iO = f.col(/QT_ACAO_ORDIN_CAP_INTEGR/), iP = f.col(/QT_ACAO_PREF_CAP_INTEGR/), iTO = f.col(/QT_ACAO_ORDIN_TESOURO/), iTP = f.col(/QT_ACAO_PREF_TESOURO/);
        for (let i = 1; i < f.ls.length; i++) { const c = f.ls[i].split(';'); if (!c[iC]) continue; const o = reg(c[iC]); o.on = Math.max(0, (+c[iO] || 0) - (+c[iTO] || 0)); o.pn = Math.max(0, (+c[iP] || 0) - (+c[iTP] || 0)); } } catch (e) { plErro = 'capital ' + a + ': ' + e.message; }
      if (anos < 5) try { await baixa(`https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_M12${a}.ZIP`, '/tmp/cota.zip'); const t = execSync(`unzip -p /tmp/cota.zip`, { maxBuffer: 1e9 }).toString('latin1'); const m = new Map(), dt = new Map();
        for (const l of t.split(/\r?\n/)) { if (l.slice(0, 2) !== '01' || l.slice(24, 27) !== '010') continue; const cod = l.slice(12, 24).trim(), d = l.slice(2, 10), p = +l.slice(108, 121) / 100; if (p > 0 && (!dt.has(cod) || d >= dt.get(cod))) { dt.set(cod, d); m.set(cod, p); } }
        precoAno[a] = m; } catch (e) { plErro = 'cotações ' + a + ': ' + e.message; }
      anos++;
    }
    if (!anos) throw new Error('nenhum DFP baixado');
    saida.hist = {}; let n = 0;
    for (const [cnpj, porAno] of porCnpj) { const ts = tk.get(cnpj); if (!ts) continue; const roe = {}; const lucro = {};
      for (const a in porAno) { const o = porAno[a]; const l = o.llc ?? o.ll ?? o.lx, pl = (o.pl || 0) - (o.nc || 0); if (l == null || !(pl > 0)) continue; roe[a] = +(l / pl).toFixed(4); lucro[a] = Math.round(l / 1e6); }
      const as = Object.keys(roe).sort(), md = l => +(l.reduce((x, y) => x + roe[y], 0) / l.length).toFixed(4); if (!as.length) continue; const h = { roe, lucro, roeMedio: md(as.slice(-5)) }; if (as.length > 5) h.roeMedio10 = md(as);
      { const pj = {}; for (const a in porAno) { const o = porAno[a], l = o.llc ?? o.ll ?? o.lx; if (l != null && !(a in lucro)) pj[a] = Math.round(l / 1e6); } if (Object.keys(pj).length) h.lucroSemPL = pj; } /* anos com patrimônio negativo ou ausente: o lucro ainda conta para a consistência */
      { const raiz = [...ts][0].slice(0, 4), pl = {};
        for (const a in porAno) { const o = porAno[a], l = o.llc ?? o.ll ?? o.lx, P = precoAno[a]; if (!(l > 0) || !P || !(o.on + o.pn > 0)) continue;
          const pOn = P.get(raiz + '3'), pPn = P.get(raiz + '4') ?? P.get(raiz + '5') ?? P.get(raiz + '6'); if (!(pOn > 0) && !(pPn > 0)) continue;
          let v = ((o.on || 0) * (pOn || pPn) + (o.pn || 0) * (pPn || pOn)) / l; if (v > 0 && v < 0.2) { v *= 1000; o.mil = 1; } /* algumas empresas informam as ações em milhares */ if (v > 0.5 && v < 80) pl[a] = +v.toFixed(2); }
        const ps = Object.values(pl).sort((x, y) => x - y); if (ps.length >= 3) { h.pl = pl; h.plMedio = +(ps.length % 2 ? ps[(ps.length - 1) / 2] : (ps[ps.length / 2 - 1] + ps[ps.length / 2]) / 2).toFixed(2); nPl++;
          // P/L de hoje pelo mesmo método: ações do último balanço × preço de agora ÷ lucro do último ano
          const ua = Object.keys(porAno).sort().pop(), o = porAno[ua], l = o.llc ?? o.ll ?? o.lx, pOn = saida.acoes[raiz + '3']?.preco, pPn = (saida.acoes[raiz + '4'] ?? saida.acoes[raiz + '5'] ?? saida.acoes[raiz + '6'])?.preco;
          if (l > 0 && o.on + o.pn > 0 && (pOn > 0 || pPn > 0)) { const v = (((o.on || 0) * (pOn || pPn) + (o.pn || 0) * (pPn || pOn)) / l) * (o.mil ? 1000 : 1); if (v > 0.5 && v < 80) { h.plAtual = +v.toFixed(2); h.plAtualAno = ua; } } } }
      for (const t of ts) { saida.hist[t] = h; n++; } }
    if (!n) throw new Error('nenhuma empresa casada');
    { const f = Object.entries(saida.hist).filter(([t, h]) => saida.acoes[t]?.liq2m > 5e6 && !h.lucro[anoAtual - 1]).map(([t]) => t); if (f.length) console.log('sem lucro no último balanço:', f.join(' ')); }
    saida.histEm = saida.geradoEm; saida.histV = 5;
    return `ok ${n} papéis, ${anos} anos, P/L médio de ${nPl} empresas${plErro ? ' (' + plErro + ')' : ''}`;
  });
}

// mantém o último dado bom de cada bloco se a fonte falhar hoje
if (existsSync('mercado.json')) { const ant = JSON.parse(readFileSync('mercado.json', 'utf8'));
  // fechamento do pregão anterior, para o app calcular a variação do dia
  const dia = iso => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  if (ant.geradoEm && dia(ant.geradoEm) !== dia(saida.geradoEm)) { saida.anterior = { data: dia(ant.geradoEm), precos: {} }; for (const k of ['acoes', 'fiis']) for (const t in ant[k] || {}) saida.anterior.precos[t] = ant[k][t].preco; }
  else if (ant.anterior) saida.anterior = ant.anterior;
  // índices do Banco Central: série que falhou (vazia ou ausente) fica com a da execução anterior, para a renda fixa não despencar no app
  for (const k of ['ipca', 'cdi', 'selic', 'usd', 'usdDia', 'eur', 'eurDia']) { const v = saida.indices?.[k]; if ((v == null || (typeof v === 'object' && Object.keys(v).length < (k === 'usdDia' || k === 'eurDia' ? 1 : 12))) && ant.indices?.[k] != null) { saida.indices[k] = ant.indices[k]; status.bcb = (status.bcb || '') + ' (' + k + ' mantido)'; } }
  for (const k of ['acoes', 'fiis', 'exterior']) if (!Object.keys(saida[k]).length && ant[k]) { saida[k] = ant[k]; status[k] += ' (mantido o anterior)'; }
  { let n = 0; for (const t in ant.exterior || {}) if (!saida.exterior[t]) { saida.exterior[t] = ant.exterior[t]; saida.exterior[t].dia ||= isoDe(ant.exterior[t].hora); n++; } else if (!saida.exterior[t].nome && ant.exterior[t].nome) saida.exterior[t].nome = ant.exterior[t].nome; if (n) status.exterior += ` (${n} mantidos do anterior)`; } // uma lista falhar não apaga a outra
  if (!(saida.usdbrl > 1) && ant.usdbrl) saida.usdbrl = ant.usdbrl; if (!(saida.eurbrl > 1) && ant.eurbrl) saida.eurbrl = ant.eurbrl;
  if (!Object.keys(saida.indices).length && ant.indices) saida.indices = ant.indices; if (!saida.tesouro.length && ant.tesouro) saida.tesouro = ant.tesouro;
  if (!saida.hist && ant.hist) { saida.hist = ant.hist; saida.histEm = ant.histEm; saida.histV = ant.histV; }
  if (!saida.agenda.length && ant.agenda) { saida.agenda = ant.agenda; saida.datas = ant.datas || []; saida.agendaEm = ant.agendaEm; }
  // exterior: dividendos anunciados da mesma lista genérica (Nasdaq), em dólar por ação, uma vez por dia; data-com = véspera da data ex
  { const hojeX = dia(saida.geradoEm), antX = (ant.agenda || []).filter(e => e.usd); saida.agenda = saida.agenda.filter(e => !e.usd);
    if (ant.agendaExtEm === hojeX && antX.length && existsSync('exthist.json') && !process.env.AGENDA) { saida.agenda.push(...antX); saida.agendaExtEm = hojeX; status.agendaExt = 'do dia (' + antX.length + ')'; }
    else { const novos = [], histX = {}; let extOk = 0, erroX = '', nSA = 0, erroSA = '', amSA = ''; const corteX = new Date(Date.now() - 75 * 864e5).toISOString().slice(0, 10);
      const mdy = x => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(x || ''); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
      for (const t of EXT) { try { const j = await nasdaq(t, 'dividends');
        for (const r of j.data?.dividends?.rows || []) { const ex = mdy(r.exOrEffDate), v = usd(r.amount); if (!ex || !(v > 0) || !/cash/i.test(r.type || 'cash')) continue; const d = new Date(ex + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); const com = d.toISOString().slice(0, 10); if (com >= '2018-01-01') (histX[t.replace('-', '.')] ||= []).push([com, mdy(r.paymentDate), v]); if (com < corteX) continue;
          novos.push({ t: t.replace('-', '.'), tipo: 'DIVIDENDO', com, pag: mdy(r.paymentDate), valor: v, usd: true }); }
        extOk++; } catch (e) { erroX = e.message.slice(0, 60); }
        // a Nasdaq só tem histórico de papéis listados nela; para os demais (NYSE), a tabela pública do stockanalysis.com
        const tk = t.replace('-', '.'); if (!histX[tk]) { try { const html = await texto(`https://stockanalysis.com/${ETFS.has(t) ? 'etf' : 'stocks'}/${t.toLowerCase().replace('-', '.')}/dividend/`);
          const MES3 = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' }, dt = x => { const m = /([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(x || ''); return m && MES3[m[1]] ? `${m[3]}-${MES3[m[1]]}-${m[2].padStart(2, '0')}` : null; };
          for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) { const cs = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => c[1].replace(/<[^>]+>/g, '').trim()); if (cs.length < 3) continue; const ds = cs.map(dt).filter(Boolean), v = usd((cs.find(c => /^\$\s*\d/.test(c)) || '')); if (!ds.length || !(v > 0)) continue;
            const ex = ds[0], pag = ds.length > 1 ? ds[ds.length - 1] : null, d = new Date(ex + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); const com = d.toISOString().slice(0, 10);
            if (com >= '2018-01-01') (histX[tk] ||= []).push([com, pag, v]); if (com >= corteX) novos.push({ t: tk, tipo: 'DIVIDENDO', com, pag, valor: v, usd: true }); }
          if (histX[tk]) nSA++; else if (!amSA) amSA = t + ': ' + html.replace(/\s+/g, ' ').slice(0, 200); } catch (e) { erroSA = t + ' ' + e.message.slice(0, 60); } } }
      for (const k of Object.keys(EUR_ETF)) { try { const { dv } = await serieEU(k, '2019-01-01');
          for (const [dex, amt] of dv) { const ex = new Date(dex + 'T12:00:00Z'), c = new Date(ex); c.setUTCDate(c.getUTCDate() - 1); const p = new Date(ex); p.setUTCDate(p.getUTCDate() + 14);
            const com = c.toISOString().slice(0, 10), pag = p.toISOString().slice(0, 10), v = +amt.toFixed(6); if (com >= '2018-01-01') (histX[k] ||= []).push([com, pag, v]); if (com >= corteX) novos.push({ t: k, tipo: 'DIVIDENDO', com, pag, valor: v, usd: true, mo: 'EUR', pagEst: true }); } } catch (_) {} }
      if (extOk || nSA) { try { const velho = JSON.parse(readFileSync('exthist.json', 'utf8')).ativos || {}; for (const k in velho) { const tem = new Set((histX[k] || []).map(x => x[0].slice(0, 7) + '|' + x[2])); for (const x of velho[k]) if (!tem.has(x[0].slice(0, 7) + '|' + x[2])) (histX[k] ||= []).push(x); } } catch (_) {} /* a fonte alternativa só mostra as últimas 20 linhas: o arquivo acumula */
        for (const k in histX) histX[k].sort((a, b) => (a[0] < b[0] ? -1 : 1)); if (Math.max(extOk, nSA) > EXT.length / 2) writeFileSync('exthist.json', JSON.stringify({ em: saida.geradoEm, fonte: 'api.nasdaq.com dividends e stockanalysis.com (bruto, em dólar por ação)', ativos: histX })); saida.agenda.push(...novos); saida.agendaExtEm = hojeX; status.agendaExt = `ok ${novos.length} eventos de ${extOk} ativos; histórico de ${Object.keys(histX).length} (${nSA} pelo stockanalysis${erroSA ? ', erro ' + erroSA : ''}${amSA ? ', sem tabela ' + amSA : ''}); VT ${JSON.stringify((histX.VT || []).slice(-2))}`; }
      else { saida.agenda.push(...antX); saida.agendaExtEm = ant.agendaExtEm; status.agendaExt = 'falhou: ' + erroX; } } }
  // eventos societários (desdobramento, grupamento, bonificação) do mercado inteiro; o app só propõe os que tocam a carteira de quem o abre
  const corteEv = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  saida.eventos = (ant.eventos || []).filter(e => e.com >= corteEv); saida.eventosEm = ant.eventosEm;
  const temEv = new Set(saida.eventos.map(e => [e.t, e.tipo, e.com, e.fonte].join('|')));
  const poeEv = e => { const k = [e.t, e.tipo, e.com, e.fonte].join('|'); if (!temEv.has(k)) { temEv.add(k); saida.eventos.push(e); } };
  // 1) salto de cotação de um dia para o outro em proporção redonda (vale também para FIIs)
  if (ant.geradoEm && dia(ant.geradoEm) !== dia(saida.geradoEm)) { let n = 0;
    for (const [k, liq, min] of [['acoes', 'liq2m', 2e5], ['fiis', 'liquidez', 5e4]]) for (const t in saida[k]) { const a = ant[k]?.[t]?.preco, p = saida[k][t].preco; if (!(a > 0 && p > 0) || !(saida[k][t][liq] >= min)) continue; const r = a / p;
      for (const c of [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 40, 50, 100]) { if (Math.abs(r / c - 1) < 0.04) { poeEv({ t, tipo: 'DESDOBRAMENTO', mult: c, com: dia(ant.geradoEm), fonte: 'cotacao' }); n++; break; } if (Math.abs(r * c - 1) < 0.04) { poeEv({ t, tipo: 'GRUPAMENTO', mult: 1 / c, com: dia(ant.geradoEm), fonte: 'cotacao' }); n++; break; } } }
    status.saltos = 'ok ' + n; }
  // 2) B3, uma vez por dia: eventos em ativos por empresa (código de 4 letras)
  const hojeEv = dia(saida.geradoEm);
  saida.provB3Em = ant.provB3Em;
  if (saida.eventosEm === hojeEv && saida.provB3Em === hojeEv && !process.env.EVENTOS) status.eventos = 'do dia (' + saida.eventos.length + ')';
  else await tenta('eventos', async () => {
    const dbr = t => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
    const cs = [...new Set(Object.entries(saida.acoes).filter(([, a]) => a.liq2m >= 5e5).map(([t]) => t.slice(0, 4)))]; if (!cs.length) throw new Error('sem lista');
    let falhas = 0, i = 0, n = 0, erro = ''; const amostra = [], b3 = [], lidas = new Set();
    const um = async c => { try {
      const j = JSON.parse(await texto('https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/GetListedSupplementCompany/' + Buffer.from(JSON.stringify({ issuingCompany: c, language: 'pt-br' })).toString('base64')));
      const o = Array.isArray(j) ? j[0] : j, sd = o?.stockDividends || [];
      // a mesma resposta traz os proventos em dinheiro: segunda fonte para quando o Fundamentus atrasa
      if (Array.isArray(o?.cashDividends)) { lidas.add(c); b3.push(...daB3(c, o.cashDividends, t => !!saida.acoes[t])); }
      if (['BBAS', 'MGLU', 'ITSA'].includes(c)) amostra.push(c + ':' + JSON.stringify(sd.slice(0, 2)));
      for (const e of sd) { const com = dbr(e.lastDatePrior), fator = num(e.factor), tipo = String(e.label || '').toUpperCase(); if (!com || com < corteEv || !(fator > 0) || !/DESDOBRAMENTO|GRUPAMENTO|BONIFICACAO/.test(tipo)) continue; poeEv({ t: c, isin: e.isinCode || '', emitido: e.assetIssued || '', tipo, fator, com, fonte: 'b3' }); n++; }
    } catch (e) { falhas++; erro = e.message; } };
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < cs.length) await um(cs[i++]); }));
    if (falhas > cs.length / 2) throw new Error(falhas + ' de ' + cs.length + ' falharam: ' + erro);
    saida.eventosEm = saida.provB3Em = hojeEv;
    const jb = juntaB3({ agenda: saida.agenda, datas: saida.datas, b3, lidas, corte: new Date(Date.now() - 75 * 864e5).toISOString().slice(0, 10), hoje: hojeEv }); saida.agenda = jb.agenda; saida.datas = jb.datas;
    status.provB3 = `ok ${b3.length} proventos de ${lidas.size} empresas: ${jb.novos} que faltavam, ${jb.datados} datas preenchidas, ${jb.datas.length} antigos a pagar`;
    return `ok ${n} eventos de ${cs.length} empresas, ${falhas} falhas; ${amostra.join(' ').slice(0, 1500)}`;
  }); }
// histórico de proventos por ação de todas as ações listadas no Fundamentus (mercado inteiro), em arquivo à parte; refeito uma vez por mês
{ const antA = existsSync('acoeshist.json') ? JSON.parse(readFileSync('acoeshist.json', 'utf8')) : null;
  const idadeA = antA?.em ? (Date.now() - new Date(antA.em).getTime()) / 864e5 : 999;
  if (idadeA < 30 && !process.env.ACOESHIST) status.acoesHist = 'do mês';
  else await tenta('acoesHist', async () => {
    const dbr = t => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
    const ts = Object.keys(saida.acoes).filter(t => saida.acoes[t].pl !== undefined); if (!ts.length) throw new Error('sem lista de ações');
    const out = {}; let falhas = 0, i = 0, n = 0;
    const um = async t => { try {
      const html = await texto('https://www.fundamentus.com.br/proventos.php?tipo=2&papel=' + t, 'iso-8859-1');
      const linhas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
      const cab = linhas.find(l => l.some(c => /^valor/i.test(c))); if (!cab) return;
      const iP = cab.findIndex(c => /pagamento/i.test(c)), iC = cab.findIndex((c, k) => /data/i.test(c) && k !== iP), iV = cab.findIndex(c => /^valor/i.test(c)), iT = cab.findIndex(c => /tipo/i.test(c)), iQ = cab.findIndex(c => /quantas/i.test(c));
      const ev = []; for (const l of linhas) { if (l === cab || l.length !== cab.length) continue; const com = dbr(l[iC]); if (!com || com < '2018-11-01') continue; const v = num(l[iV]), q = iQ >= 0 ? num(l[iQ]) || 1 : 1; if (!(v > 0)) continue; ev.push([com, iP >= 0 ? dbr(l[iP]) : null, +(v / q).toFixed(8), (l[iT] || '').toUpperCase().slice(0, 12)]); }
      if (ev.length) { out[t] = ev.sort((a, b) => (a[0] < b[0] ? -1 : 1)); n += ev.length; }
    } catch (_) { falhas++; } };
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < ts.length) await um(ts[i++]); }));
    if (falhas > ts.length / 2 || !n) throw new Error(falhas + ' de ' + ts.length + ' páginas falharam');
    writeFileSync('acoeshist.json', JSON.stringify({ em: saida.geradoEm, fonte: 'fundamentus.com.br/proventos.php', acoes: out }));
    return `ok ${n} eventos de ${Object.keys(out).length} ações, ${falhas} falhas`;
  }); }
// histórico de rendimentos por cota de todos os FIIs (Fundamentus), em arquivo à parte; refeito uma vez por mês
{ const antH = existsSync('fiihist.json') ? JSON.parse(readFileSync('fiihist.json', 'utf8')) : null;
  const idade = antH?.em ? (Date.now() - new Date(antH.em).getTime()) / 864e5 : 999;
  if (idade < 30 && !process.env.FIIHIST) status.fiiHist = 'do mês';
  else await tenta('fiiHist', async () => {
    const dbr = t => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
    const ts = Object.keys(saida.fiis); if (!ts.length) throw new Error('sem lista de FIIs');
    const out = {}; let falhas = 0, i = 0, n = 0;
    const um = async t => { try {
      const html = await texto('https://www.fundamentus.com.br/fii_proventos.php?papel=' + t, 'iso-8859-1');
      const linhas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
      const cab = linhas.find(l => l.some(c => /^valor/i.test(c))); if (!cab) return;
      const iP = cab.findIndex(c => /pagamento/i.test(c)), iC = cab.findIndex((c, k) => /data/i.test(c) && k !== iP), iV = cab.findIndex(c => /^valor/i.test(c)), iT = cab.findIndex(c => /tipo/i.test(c));
      const ev = []; for (const l of linhas) { if (l === cab || l.length !== cab.length) continue; const com = dbr(l[iC]); if (!com || com < '2018-11-01') continue; const v = num(l[iV]); if (!(v > 0)) continue; ev.push([com, iP >= 0 ? dbr(l[iP]) : null, +v.toFixed(8), /amort/i.test(l[iT] || '') ? 'A' : 'R']); }
      if (ev.length) { out[t] = ev.sort((a, b) => (a[0] < b[0] ? -1 : 1)); n += ev.length; }
    } catch (_) { falhas++; } };
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < ts.length) await um(ts[i++]); }));
    if (falhas > ts.length / 2 || !n) throw new Error(falhas + ' de ' + ts.length + ' páginas falharam');
    writeFileSync('fiihist.json', JSON.stringify({ em: saida.geradoEm, fonte: 'fundamentus.com.br/fii_proventos.php', fiis: out }));
    return `ok ${n} eventos de ${Object.keys(out).length} fundos, ${falhas} falhas`;
  }); }
// cotações do último pregão de cada mês (B3 e exterior), em arquivo à parte: com elas o app fecha cada mês sozinho, sem planilha
{ const antF = existsSync('fechos.json') ? JSON.parse(readFileSync('fechos.json', 'utf8')) : {}; const meses = antF.meses || {};
  const hojeF = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const alvo = []; { let [y, m] = hojeF.slice(0, 7).split('-').map(Number); for (let i = 0; i < 4; i++) { if (--m < 1) { m = 12; y--; } alvo.push(`${y}-${String(m).padStart(2, '0')}`); } }
  const faltam = alvo.filter(m => !meses[m] || !Object.keys(meses[m].b3 || {}).length || !Object.keys(meses[m].usd || {}).length);
  if (!faltam.length) status.fechos = 'em dia';
  else if (antF.tentouEm === hojeF && !process.env.FECHOS) status.fechos = 'já tentado hoje, faltam ' + faltam.join(',');
  else await tenta('fechos', async () => {
    const { execSync } = await import('node:child_process'); const quer = new Set([...Object.keys(saida.acoes), ...Object.keys(saida.fiis)]); const notas = [];
    for (const m of faltam) { const o = (meses[m] = meses[m] || { b3: {}, usd: {} });
      if (!Object.keys(o.b3).length) try { const r = await fetch(`https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_M${m.slice(5)}${m.slice(0, 4)}.ZIP`, { headers: UA, signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error('HTTP ' + r.status); writeFileSync('/tmp/cotam.zip', Buffer.from(await r.arrayBuffer()));
        const t = execSync('unzip -p /tmp/cotam.zip', { maxBuffer: 1e9 }).toString('latin1'), dt = new Map(); let ult = '';
        for (const l of t.split(/\r?\n/)) { if (l.slice(0, 2) !== '01' || l.slice(24, 27) !== '010') continue; const cod = l.slice(12, 24).trim(), d = l.slice(2, 10), p = +l.slice(108, 121) / 100; if (!quer.has(cod) || !(p > 0)) continue; if (d > ult) ult = d; if (!dt.has(cod) || d >= dt.get(cod)) { dt.set(cod, d); o.b3[cod] = p; } }
        o.dia = ult ? `${ult.slice(0, 4)}-${ult.slice(4, 6)}-${ult.slice(6, 8)}` : null; notas.push(`${m} b3 ${Object.keys(o.b3).length}`); } catch (e) { notas.push(`${m} b3 falhou ${e.message.slice(0, 40)}`); } }
    const semUsd = faltam.filter(m => !Object.keys(meses[m].usd).length).sort();
    if (semUsd.length) { let ok = 0; for (const t of EXT) { try { const { pts } = await serieEXT(t, semUsd[0] + '-01', hojeF);
        for (const [d, p] of pts) { const m = d.slice(0, 7); if (!semUsd.includes(m)) continue; const o = meses[m]; o._d = o._d || {}; if (!o._d[t] || d >= o._d[t]) { o._d[t] = d; o.usd[t.replace('-', '.')] = p; } }
        ok++; } catch (_) {} }
      for (const m of semUsd) delete meses[m]._d; notas.push('exterior ' + ok + ' de ' + EXT.length); }
    const chaves = Object.keys(meses).sort().slice(-36), fim = {}; for (const m of chaves) fim[m] = meses[m];
    writeFileSync('fechos.json', JSON.stringify({ em: saida.geradoEm, tentouEm: hojeF, fonte: 'B3 COTAHIST mensal; Nasdaq', meses: fim }));
    return notas.join('; ');
  }); }
// CVM: último resultado divulgado por empresa (release ou ITR/DFP entregue). O arquivo da CVM é regerado de manhã com as entregas até a véspera. Uma vez por dia.
{
  const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {}, hojeR = new Date().toISOString().slice(0, 10);
  if (ant.resultados && ant.resultadosV === 5 && ant.resultadosEm === hojeR && !process.env.RESULTADOS) { saida.resultados = ant.resultados; saida.nomes = ant.nomes; saida.resultadosEm = hojeR; saida.resultadosV = 5; status.resultados = 'do dia (' + Object.keys(ant.resultados).length + ')'; }
  else { if (ant.resultados) { saida.resultados = ant.resultados; saida.nomes = ant.nomes; saida.resultadosEm = ant.resultadosEm; saida.resultadosV = ant.resultadosV; } await tenta('resultados', async () => {
    const { execSync } = await import('node:child_process'); const an = new Date().getUTCFullYear(), dig = x => (x || '').replace(/\D/g, '');
    const baixa = async (url, arq) => { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error(url + ' HTTP ' + r.status); writeFileSync(arq, Buffer.from(await r.arrayBuffer())); };
    const csv = (zip, nome) => { const ls = new TextDecoder('iso-8859-1').decode(execSync(`unzip -p ${zip} '${nome}'`, { maxBuffer: 1e9 })).split(/\r?\n/).filter(Boolean); const cab = ls[0].split(';'); return { ls: ls.slice(1).map(l => l.split(';')), col: re => cab.findIndex(c => re.test(c)) }; };
    const tk = new Map();
    const nomesC = new Map();
    for (const a of [an, an - 1]) { try { await baixa(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/FCA/DADOS/fca_cia_aberta_${a}.zip`, '/tmp/fcaR.zip'); const f = csv('/tmp/fcaR.zip', `fca_cia_aberta_valor_mobiliario_${a}.csv`), iC = f.col(/^CNPJ/i), iT = f.col(/Codigo_Negociacao/i); for (const c of f.ls) { const t = (c[iT] || '').trim().toUpperCase(); if (/^[A-Z]{4}\d{1,2}$/.test(t)) { const k = dig(c[iC]); if (!tk.has(k)) tk.set(k, new Set()); tk.get(k).add(t); } }
      try { const g = csv('/tmp/fcaR.zip', `fca_cia_aberta_geral_${a}.csv`), gC = g.col(/^CNPJ/i), gN = g.col(/Nome_Empresarial$/i); if (gN >= 0) for (const c of g.ls) { const k = dig(c[gC]); if (c[gN] && !nomesC.has(k)) nomesC.set(k, c[gN].trim()); } } catch (_) {} } catch (e) { if (!tk.size && a === an - 1) throw e; } }
    const ent = new Map(), corte = new Date(Date.now() - 130 * 864e5).toISOString().slice(0, 10), melhor = new Map(), poe = (cnpj, d, tipo, ass, ref, link) => { const k = dig(cnpj); if (!tk.has(k) || !(d >= corte)) return; const o = melhor.get(k); if (!o || d > o.d || (d === o.d && tipo === 'release')) melhor.set(k, { d, tipo, a: (ass || '').replace(/\s+/g, ' ').trim().slice(0, 60), ref, l: link }); };
    for (const a of new Date().getUTCMonth() < 5 ? [an - 1, an] : [an]) { try { await baixa(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/IPE/DADOS/ipe_cia_aberta_${a}.zip`, '/tmp/ipe.zip'); const f = csv('/tmp/ipe.zip', `ipe_cia_aberta_${a}.csv`), iC = f.col(/^CNPJ/i), iK = f.col(/^Categoria/i), iT = f.col(/^Tipo$/i), iA = f.col(/Assunto/i), iR = f.col(/Data_Referencia/i), iE = f.col(/Data_Entrega/i), iL = f.col(/Link_Download/i);
      for (const c of f.ls) if (/Econ/i.test(c[iK] || '') && /Press/i.test(c[iT] || '') && /result|release|\dT\d\d|trimestr|earnings/i.test(c[iA] || '')) { const as = c[iA] || ''; if (/ingl[eê]s|english|\b(en|eng|us)\b/i.test(as) && !/portugu|\bpt\b/i.test(as)) continue; /* só a versão em português, sem dizer o idioma */ poe(c[iC], (c[iE] || '').slice(0, 10), 'release', as.replace(/[\s\-–(\[]*\b(vers[aã]o\s+)?(em\s+)?(portugu[eê]s|pt(-br)?)(\s*(e|\/|&)\s*(ingl[eê]s|en))?\b[)\]]*/gi, ' ').replace(/\s+/g, ' ').trim(), (c[iR] || '').slice(0, 10), c[iL]); } } catch (e) { if (a === an) throw e; } }
    for (const [doc, a] of [['ITR', an - 1], ['DFP', an - 1], ['ITR', an], ['DFP', an]]) { try { await baixa(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/${doc}/DADOS/${doc.toLowerCase()}_cia_aberta_${a}.zip`, '/tmp/docR.zip'); const f = csv('/tmp/docR.zip', `${doc.toLowerCase()}_cia_aberta_${a}.csv`), iC = f.col(/^CNPJ/i), iR = f.col(/DT_REFER/i), iD = f.col(/DT_RECEB/i), iL = f.col(/LINK_DOC/i);
      for (const c of f.ls) { const ref = (c[iR] || '').slice(0, 10), tri = Math.ceil(+ref.slice(5, 7) / 3); { const k = dig(c[iC]), d = (c[iD] || '').slice(0, 10); if (tk.has(k) && ref && d) { if (!ent.has(k)) ent.set(k, {}); const o = ent.get(k); if (!o[ref] || d < o[ref]) o[ref] = d; } } poe(c[iC], (c[iD] || '').slice(0, 10), doc, doc === 'DFP' ? 'Balanço anual de ' + ref.slice(0, 4) : `Balanço do ${tri}T${ref.slice(2, 4)}`, ref, c[iL]); } } catch (_) {} }
    // próximo resultado: estimado pela data em que a empresa entregou o mesmo trimestre um ano antes
    const fimTri = (y, m) => `${y}-${String(m).padStart(2, '0')}-${m === 6 || m === 9 ? 30 : 31}`; let nPx = 0;
    for (const [k, o] of ent) { const refs = Object.keys(o).sort(), u = refs[refs.length - 1]; if (!u) continue; let y = +u.slice(0, 4), m = +u.slice(5, 7) + 3; if (m > 12) { m -= 12; y++; }
      const antes = o[fimTri(y - 1, m)]; if (!antes) continue; const pd = (+antes.slice(0, 4) + 1) + antes.slice(4); if (pd < hojeR) continue;
      const x = melhor.get(k) || { d: null }; x.pr = `${m / 3}T${String(y).slice(2)}`; x.pd = pd; melhor.set(k, x); nPx++; }
    const res = {}; for (const [k, o] of melhor) for (const t of tk.get(k)) res[t] = o; saida.resultadosV = 5; saida.nomes = {}; for (const [k, ts] of tk) if (nomesC.has(k)) for (const t of ts) saida.nomes[t] = nomesC.get(k);
    if (!Object.keys(res).length) throw new Error('nenhum resultado encontrado');
    saida.resultados = res; saida.resultadosEm = hojeR; const am = Object.entries(res).filter(x => x[1].d).sort((a, b) => (a[1].d < b[1].d ? 1 : -1)).slice(0, 3).map(([t, o]) => `${t} ${o.d} ${o.tipo} ${o.a}`);
    return `ok ${Object.keys(res).length} códigos de ${melhor.size} empresas, ${nPx} com próxima data estimada; ${am.join(' / ')}`;
  }); }
}
// exterior no histórico de cotações: série já ajustada por desdobramento. A Nasdaq traz os 5 anos e substitui; as fontes de reserva completam o que há
async function extHist(S, mes0, corteD, hojeC) { let n = 0, erro = ''; const fontes = {};
  for (const t of EXT) { const k = t.replace('-', '.'); try { const { pts, fonte } = await serieEXT(t, mes0 + '-01', hojeC), v = S.ext[k], o = fonte === 'nasdaq' || !v ? { d: {}, m: {} } : { d: { ...v.d }, m: { ...v.m } };
      for (const [d, p] of pts.sort((a, b) => (a[0] < b[0] ? -1 : 1))) { if (d >= hojeC) continue; if (d >= corteD) o.d[d] = p; o.m[d.slice(0, 7)] = p; }
      for (const d in o.d) if (d < corteD) delete o.d[d]; for (const m in o.m) if (m < mes0) delete o.m[m];
      if (Object.keys(o.m).length) { S.ext[k] = o; n++; fontes[fonte] = (fontes[fonte] || 0) + 1; } } catch (e) { erro ||= e.message; } }
  if (n > EXT.length / 2) S.extEm = hojeC; return { n, txt: JSON.stringify(fontes) + (erro ? ' (' + erro.slice(0, 200) + ')' : '') }; }
// histórico de cotações (cothist.json), uma vez por dia: fechamento diário dos últimos 13 meses e de fim de mês dos últimos 5 anos,
// para a lista geral de papéis negociados (B3 COTAHIST mensal) e a lista genérica do exterior (Nasdaq). Desdobramentos e grupamentos são detectados pelo salto redondo de um dia para o outro.
{ const antC = existsSync('cothist.json') ? JSON.parse(readFileSync('cothist.json', 'utf8')) : null; const hojeC = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  if (antC?.v === 1 && antC.feito === hojeC && antC.diasOk && !process.env.COTHIST) { status.cotHist = 'do dia';
    // o exterior falhou na rodada do dia: tenta de novo só ele, até conseguir
    if (antC.extEm !== hojeC) await tenta('cotHistExt', async () => { const m0 = new Date(hojeC + 'T12:00:00Z'); m0.setUTCDate(1); const mm = n => { const d = new Date(m0); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };
      const x = await extHist(antC, mm(60), mm(13) + '-01', hojeC); if (!x.n) throw new Error(x.txt); writeFileSync('cothist.json', JSON.stringify(antC)); return `ok ${x.n} ${x.txt}`; }); }
  else await tenta('cotHist', async () => {
    const { execSync } = await import('node:child_process');
    const quer = new Set([...Object.entries(saida.acoes).filter(([, a]) => a.liq2m >= 5e5 || a.pl === undefined).map(([t]) => t), ...Object.entries(saida.fiis).filter(([, f]) => f.liquidez >= 1e5).map(([t]) => t)]);
    const mesesAlvo = []; { const d = new Date(hojeC + 'T12:00:00Z'); d.setUTCDate(1); for (let i = 0; i < 61; i++) { mesesAlvo.unshift(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() - 1); } }
    const S = antC?.v === 1 ? antC : { v: 1, b3: {}, aj: {}, ext: {}, mesesOk: [] }; // b3[t] = { d: {data: fech}, m: {mes: fech} }
    const corteD = mesesAlvo[mesesAlvo.length - 14] + '-01', notas = [], feitos = new Set(S.mesesOk || []), mesAtual = hojeC.slice(0, 7);
    const baixar = mesesAlvo.filter(m => !feitos.has(m) || m === mesAtual || m === mesesAlvo[mesesAlvo.length - 2]); let okM = 0;
    for (const m of baixar) { try { const r = await fetch(`https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_M${m.slice(5)}${m.slice(0, 4)}.ZIP`, { headers: UA, signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error('HTTP ' + r.status); writeFileSync('/tmp/coth.zip', Buffer.from(await r.arrayBuffer()));
        const t = execSync('unzip -p /tmp/coth.zip', { maxBuffer: 2e9 }).toString('latin1'); const porT = new Map();
        for (const l of t.split(/\r?\n/)) { if (l.slice(0, 2) !== '01' || l.slice(24, 27) !== '010') continue; const cod = l.slice(12, 24).trim(); if (!quer.has(cod)) continue; const p = +l.slice(108, 121) / 100; if (!(p > 0)) continue; const d = `${l.slice(2, 6)}-${l.slice(6, 8)}-${l.slice(8, 10)}`; if (!porT.has(cod)) porT.set(cod, []); porT.get(cod).push([d, p]); }
        for (const [cod, arr] of porT) { arr.sort((a, b) => (a[0] < b[0] ? -1 : 1)); const o = (S.b3[cod] = S.b3[cod] || { d: {}, m: {}, u: null });
          for (const [d, p] of arr) { if (o.u && d > o.u[0]) { const rz = p / o.u[1]; let k = 0; for (let n = 2; n <= 20; n++) { if (Math.abs(rz * n - 1) < 0.03) k = 1 / n; else if (Math.abs(rz / n - 1) < 0.03) k = n; } if (k) (S.aj[cod] = S.aj[cod] || []).push([d, +k.toFixed(6)]); }
            if (!o.u || d >= o.u[0]) o.u = [d, p]; if (d >= corteD) o.d[d] = p; }
          o.m[m] = arr[arr.length - 1][1]; }
        if (m !== mesAtual) feitos.add(m); okM++; } catch (e) { notas.push(`${m} falhou ${String(e.message).slice(0, 30)}`); } }
    // mês em curso: o arquivo mensal só sai no fim do mês; os pregões já encerrados vêm dos arquivos diários
    { S.diasOk = (S.diasOk || []).filter(d => d.startsWith(mesAtual)); let okD = 0; const dt = new Date(mesAtual + '-01T12:00:00Z');
      for (; dt.toISOString().slice(0, 10) < hojeC; dt.setUTCDate(dt.getUTCDate() + 1)) { const d = dt.toISOString().slice(0, 10), ds = dt.getUTCDay(); if (ds === 0 || ds === 6 || S.diasOk.includes(d)) continue;
        try { const r = await fetch(`https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_D${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}.ZIP`, { headers: UA, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error('HTTP ' + r.status); writeFileSync('/tmp/cothd.zip', Buffer.from(await r.arrayBuffer()));
          const t = execSync('unzip -p /tmp/cothd.zip', { maxBuffer: 1e9 }).toString('latin1');
          for (const l of t.split(/\r?\n/)) { if (l.slice(0, 2) !== '01' || l.slice(24, 27) !== '010') continue; const cod = l.slice(12, 24).trim(); if (!quer.has(cod)) continue; const p = +l.slice(108, 121) / 100; if (!(p > 0)) continue; const o = (S.b3[cod] = S.b3[cod] || { d: {}, m: {}, u: null });
            if (o.u && d > o.u[0]) { const rz = p / o.u[1]; let k = 0; for (let n = 2; n <= 20; n++) { if (Math.abs(rz * n - 1) < 0.03) k = 1 / n; else if (Math.abs(rz / n - 1) < 0.03) k = n; } if (k) (S.aj[cod] = S.aj[cod] || []).push([d, +k.toFixed(6)]); }
            if (!o.u || d >= o.u[0]) o.u = [d, p]; o.d[d] = p; o.m[mesAtual] = p; }
          S.diasOk.push(d); okD++; } catch (e) { notas.push(`dia ${d} ${String(e.message).slice(0, 20)}`); } }
      notas.unshift('diários ' + okD); }
    for (const cod in S.b3) { const o = S.b3[cod]; for (const d in o.d) if (d < corteD) delete o.d[d]; for (const m in o.m) if (m < mesesAlvo[0]) delete o.m[m]; }
    S.mesesOk = [...feitos].filter(m => m >= mesesAlvo[0]).sort();
    const okX = await extHist(S, mesesAlvo[0], corteD, hojeC);
    let okE = 0; const FE = {}; for (const k of Object.keys(EUR_ETF)) { try { const { pts } = await serieEU(k, mesesAlvo[0] + '-01'), o = { d: {}, m: {} };
        for (const [d, p] of pts.sort((a, b) => (a[0] < b[0] ? -1 : 1))) { const m = d.slice(0, 7); if (d >= corteD) o.d[d] = +p.toFixed(4); if (m >= mesesAlvo[0]) o.m[m] = +p.toFixed(4); }
        if (Object.keys(o.m).length) { S.ext[k] = o; FE[k] = o.m; okE++; } } catch (_) {} }
    if (okE) try { const F = JSON.parse(readFileSync('fechos.json', 'utf8')); let n = 0; for (const m in F.meses || {}) { if (m >= mesAtual) continue; const u = (F.meses[m].usd ||= {}); for (const k in FE) if (!(u[k] > 0) && FE[k][m] > 0) { u[k] = FE[k][m]; n++; } } if (n) writeFileSync('fechos.json', JSON.stringify(F)); notas.push('fechos europa +' + n); } catch (_) {}
    notas.unshift('europa ' + okE);
    S.feito = hojeC; S.em = saida.geradoEm; S.fonte = 'B3 COTAHIST mensal; Nasdaq historical; justETF ou Yahoo (ETFs europeus)';
    writeFileSync('cothist.json', JSON.stringify(S));
    return `ok ${okM} de ${baixar.length} meses, ${Object.keys(S.b3).length} papéis, ${Object.keys(S.aj).length} com ajuste, exterior ${okX.n} ${okX.txt}; ${notas.slice(0, 4).join('; ')}`;
  }); }
// Gráfico do dia: um ponto por execução com a cotação já lida acima (sem pedidos novos). Mercado inteiro, não de uma carteira.
await tenta('intradia', async () => {
  let I = {}; try { I = JSON.parse(readFileSync('intradia.json', 'utf8')); } catch (_) {}
  const notas = [];
  const poe = (chave, dia, hm, precos) => { let o = I[chave]; if (!o || o.dia !== dia) o = I[chave] = { dia, h: [], p: {} }; if (o.h.length && hm <= o.h[o.h.length - 1]) return 'sem ponto novo'; const n = o.h.length; o.h.push(hm);
    for (const [t, v] of precos) { if (!o.p[t]) o.p[t] = Array(n).fill(null); o.p[t].push(v); } for (const t in o.p) if (o.p[t].length < o.h.length) o.p[t].push(null); return o.h.length + ' pontos'; };
  // B3: a hora é a da própria cotação (horário de Brasília), só dentro do pregão
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(saida.b3Em || '');
  if (m && m[2] >= '10:00' && m[2] <= '18:30' && ![0, 6].includes(new Date(m[1] + 'T12:00:00Z').getUTCDay())) notas.push('b3 ' + poe('b3', m[1], m[2], [...Object.entries(saida.acoes), ...Object.entries(saida.fiis)].filter(([, a]) => a.preco > 0 && a.var != null).map(([t, a]) => [t, a.preco])));
  // Exterior: pregão de Nova York (9h30 às 16h de lá), hora mostrada em Brasília
  const ny = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
  const hmNY = ny.hour + ':' + ny.minute, sp = new Date(Date.now() - 3 * 3600e3).toISOString().slice(11, 16);
  if (!['Sat', 'Sun'].includes(ny.weekday) && hmNY >= '09:30' && hmNY <= '16:20') notas.push('ext ' + poe('ext', `${ny.year}-${ny.month}-${ny.day}`, sp, Object.entries(saida.exterior).filter(([, a]) => a.preco > 0 && a.moeda !== 'EUR' && a.dia === `${ny.year}-${ny.month}-${ny.day}`).map(([t, a]) => [t, a.preco])));
  if (!notas.length) return 'fora do pregão';
  I.em = saida.geradoEm; I.fonte = 'B3 (15 min de atraso) e Nasdaq, um ponto por atualização do robô';
  writeFileSync('intradia.json', JSON.stringify(I)); return 'ok ' + notas.join(', ');
});
// última vez que cada fonte respondeu: o app avisa quando uma delas passa de um dia sem atualizar
{ const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {}; saida.frescor = { ...(ant.frescor || {}) };
  for (const k of ['acoes', 'fiis', 'b3', 'exterior', 'europa', 'agenda', 'agendaExt', 'bcb', 'tesouro']) if (/^(ok|do dia)/.test(status[k] || '')) saida.frescor[k] = saida.geradoEm;
  if ([status.dolar, status.dolar2].some(x => /^ok/.test(x || ''))) saida.frescor.dolar = saida.geradoEm; }
writeFileSync('mercado.json', JSON.stringify(saida));
console.log(JSON.stringify(status, null, 1));
