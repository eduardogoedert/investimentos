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

// proventos anunciados: uma vez por dia, para os papéis mais negociados do mercado (lista geral, não de uma carteira)
saida.agenda = [];
{
  const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {};
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  if (ant.agendaEm === hoje && (ant.agenda || []).length && !process.env.AGENDA) { saida.agenda = ant.agenda; saida.agendaEm = hoje; status.agenda = 'do dia (' + ant.agenda.length + ')'; }
  else await tenta('agenda', async () => {
    const dbr = t => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
    const corte = new Date(Date.now() - 75 * 864e5).toISOString().slice(0, 10);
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
          const com = dbr(l[iC]); if (!com || com < corte) continue;
          const v = num(l[iV]), q = iQ >= 0 ? num(l[iQ]) || 1 : 1; if (v == null) continue;
          saida.agenda.push({ t, tipo: (l[iT] || '').toUpperCase(), com, pag: iP >= 0 ? dbr(l[iP]) : null, valor: +(v / q).toFixed(8) }); }
      } catch (_) { falhas++; }
    };
    let k = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (k < alvos.length) { await um(alvos[k++]); await new Promise(r => setTimeout(r, 150)); } }));
    if (falhas > alvos.length / 2) { saida.agenda = []; throw new Error(falhas + ' de ' + alvos.length + ' páginas falharam'); }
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
  const ult = new Map(); for (const l of c.ls) { const t = tk.get(l[cC]); if (!t) continue; const a = ult.get(t); if (!a || l[cD] >= a[cD]) ult.set(t, l); }
  let n = 0; for (const [t, l] of ult) { const f = saida.fiis[t]; const vp = parseFloat(l[cV]); if (!f || !(vp > 0)) continue; f.vpCota = +vp.toFixed(4); f.vpData = l[cD]; if (cP >= 0) f.patrimonio = parseFloat(l[cP]) || null; if (cN >= 0) f.cotistas = parseInt(l[cN]) || null; if (cQ >= 0) f.cotas = parseFloat(l[cQ]) || null; n++; }
  if (!n) throw new Error('nenhum fundo casado; isin exemplo: ' + (g.ls[0] || [])[gI]);
  return `ok ${n} fundos (${ano})`;
});

// CVM: balanços anuais (DFP) dos últimos 5 anos, para o ROE médio de cada empresa. Pesado: roda uma vez por semana.
{
  const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {};
  const idade = ant.histEm ? (Date.now() - new Date(ant.histEm).getTime()) / 864e5 : 99;
  if (ant.hist && idade < 7 && !process.env.HIST) { saida.hist = ant.hist; saida.histEm = ant.histEm; status.cvmBalancos = 'da semana'; }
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
    const porCnpj = new Map(); let anos = 0;
    for (let a = anoAtual - 1; a >= anoAtual - 6 && anos < 5; a--) {
      try { await baixa(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/DFP/DADOS/dfp_cia_aberta_${a}.zip`, '/tmp/dfp.zip'); } catch (_) { continue; }
      const le = (parte, pega) => { for (const tipo of ['ind', 'con']) { let f; try { f = csv('/tmp/dfp.zip', `dfp_cia_aberta_${parte}_${tipo}_${a}.csv`); } catch (_) { continue; } const iC = f.col(/^CNPJ_CIA/), iO = f.col(/ORDEM_EXERC/), iD = f.col(/DS_CONTA/), iK = f.col(/CD_CONTA/), iV = f.col(/VL_CONTA/), iE = f.col(/ESCALA/); for (let i = 1; i < f.ls.length; i++) { const c = f.ls[i].split(';'); if (c.length < f.cab.length || !/LTIMO/.test(c[iO])) continue; pega(c[iC], tipo, c[iK], c[iD], parseFloat(c[iV]) * (/MIL/i.test(c[iE]) ? 1000 : 1)); } } };
      const reg = (cnpj) => { if (!porCnpj.has(cnpj)) porCnpj.set(cnpj, {}); const o = porCnpj.get(cnpj); return (o[a] = o[a] || {}); };
      // o consolidado é lido por último e substitui o individual quando existe
      le('DRE', (cnpj, tipo, k, d, v) => { const o = reg(cnpj); if (/^Lucro.*Per[ií]odo$/i.test(d) && k.split('.').length === 2) o.ll = v; if (/Atribu[ií]do a S[oó]cios da Empresa Controladora/i.test(d)) o.llc = v; });
      le('BPP', (cnpj, tipo, k, d, v) => { const o = reg(cnpj); if (/^Patrim[oô]nio L[ií]quido( Consolidado)?$/i.test(d) && k.split('.').length === 2) { o.pl = v; o.nc = 0; } if (/N[aã]o Controladores/i.test(d) && /^2\.\d\d\.\d\d$/.test(k)) o.nc = v; });
      anos++;
    }
    if (!anos) throw new Error('nenhum DFP baixado');
    saida.hist = {}; let n = 0;
    for (const [cnpj, porAno] of porCnpj) { const ts = tk.get(cnpj); if (!ts) continue; const roe = {}; const lucro = {};
      for (const a in porAno) { const o = porAno[a]; const l = o.llc ?? o.ll, pl = (o.pl || 0) - (o.nc || 0); if (l == null || !(pl > 0)) continue; roe[a] = +(l / pl).toFixed(4); lucro[a] = Math.round(l / 1e6); }
      const vs = Object.values(roe); if (!vs.length) continue; const h = { roe, lucro, roeMedio: +(vs.reduce((x, y) => x + y, 0) / vs.length).toFixed(4) };
      for (const t of ts) { saida.hist[t] = h; n++; } }
    if (!n) throw new Error('nenhuma empresa casada');
    saida.histEm = saida.geradoEm;
    return `ok ${n} papéis, ${anos} anos`;
  });
}

// mantém o último dado bom de cada bloco se a fonte falhar hoje
if (existsSync('mercado.json')) { const ant = JSON.parse(readFileSync('mercado.json', 'utf8'));
  // fechamento do pregão anterior, para o app calcular a variação do dia
  const dia = iso => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  if (ant.geradoEm && dia(ant.geradoEm) !== dia(saida.geradoEm)) { saida.anterior = { data: dia(ant.geradoEm), precos: {} }; for (const k of ['acoes', 'fiis']) for (const t in ant[k] || {}) saida.anterior.precos[t] = ant[k][t].preco; }
  else if (ant.anterior) saida.anterior = ant.anterior;
  for (const k of ['acoes', 'fiis', 'exterior']) if (!Object.keys(saida[k]).length && ant[k]) { saida[k] = ant[k]; status[k] += ' (mantido o anterior)'; } if (!saida.usdbrl) saida.usdbrl = ant.usdbrl;
  if (!Object.keys(saida.indices).length && ant.indices) saida.indices = ant.indices; if (!saida.tesouro.length && ant.tesouro) saida.tesouro = ant.tesouro;
  if (!saida.hist && ant.hist) { saida.hist = ant.hist; saida.histEm = ant.histEm; }
  if (!saida.agenda.length && ant.agenda) { saida.agenda = ant.agenda; saida.agendaEm = ant.agendaEm; } }
// P/L médio de cada empresa: preço de fim de ano (ajustado por desdobramentos) × nº de ações de hoje ÷ lucro do ano (CVM). Uma vez por semana.
{ const ant = existsSync('mercado.json') ? JSON.parse(readFileSync('mercado.json', 'utf8')) : {};
  const idade = ant.plEm ? (Date.now() - new Date(ant.plEm).getTime()) / 864e5 : 99;
  if (ant.plHist && idade < 7 && !process.env.HIST) { saida.plHist = ant.plHist; saida.plEm = ant.plEm; status.plHist = 'da semana'; }
  else if (saida.hist) await tenta('plHist', async () => {
    const ts = Object.keys(saida.hist).filter(t => saida.acoes[t]?.vpa > 0 && saida.acoes[t]?.patrimonio > 0);
    const out = {}; let ok = 0, falha = 0, i = 0;
    const um = async t => { try {
      const r = await fetch(`https://query2.finance.yahoo.com/v8/finance/chart/${t}.SA?range=7y&interval=1mo`, { headers: UA, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const res = (await r.json()).chart.result[0], tt = res.timestamp || [], cl = res.indicators.quote[0].close || [];
      const fim = {}; tt.forEach((x, k) => { if (cl[k] > 0) fim[new Date(x * 1000).getUTCFullYear()] = cl[k]; });
      const f = saida.acoes[t], acoes = f.patrimonio / f.vpa, h = saida.hist[t], pl = {};
      for (const a in h.lucro) { const l = h.lucro[a] * 1e6; if (l > 0 && fim[a] > 0) { const v = (fim[a] * acoes) / l; if (v > 0 && v < 80) pl[a] = +v.toFixed(2); } }
      const vs = Object.values(pl).sort((x, y) => x - y); if (vs.length >= 3) { out[t] = { pl, medio: +(vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2).toFixed(2) }; ok++; }
    } catch (_) { falha++; } };
    await Promise.all(Array.from({ length: 5 }, async () => { while (i < ts.length) await um(ts[i++]); }));
    if (ok < 50) throw new Error(`só ${ok} papéis (${falha} falhas de ${ts.length})`);
    saida.plHist = out; saida.plEm = saida.geradoEm; return `ok ${ok} de ${ts.length}, ${falha} falhas`;
  });
  if (!saida.plHist && ant.plHist) { saida.plHist = ant.plHist; saida.plEm = ant.plEm; } }
writeFileSync('mercado.json', JSON.stringify(saida));
console.log(JSON.stringify(status, null, 1));
