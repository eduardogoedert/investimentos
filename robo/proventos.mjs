// Proventos de ações: junta o Fundamentus (agenda) com a B3 (página da empresa, a mesma que o robô já baixa para os desdobramentos).
// Não faz pedido nenhum: só combina o que já foi baixado.
const CLS = { ACNOR: '3', ACNPR: '4', ACNPA: '5', ACNPB: '6', CDAM: '11' };
const numB = s => { const v = parseFloat(String(s ?? '').replace(/\./g, '').replace(',', '.')); return isFinite(v) ? v : null; };
const dataB = t => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m && +m[3] < 2100 ? `${m[3]}-${m[2]}-${m[1]}` : null; }; // 31/12/9999 = sem data
const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;
const mesmoValor = (a, b) => Math.abs(a - b) <= Math.max(0.00006, b * 0.002); // o Fundamentus arredonda em 4 casas
const TIPOS = ['DIVIDENDO', 'JRS CAP PROPRIO', 'RENDIMENTO'];

// cashDividends da B3 no formato da agenda; `existe` diz se o código é negociado
export function daB3(empresa, lista, existe) {
  const out = [], vistos = new Set();
  for (const x of Array.isArray(lista) ? lista : []) {
    const isin = String(x.isinCode || x.assetIssued || ''), cls = CLS[isin.slice(6, 11)] || CLS[isin.slice(6, 10)], t = empresa + cls;
    const tipo = String(x.label || '').toUpperCase().trim(), com = dataB(x.lastDatePrior), valor = numB(x.rate);
    if (!cls || !existe(t) || !TIPOS.includes(tipo) || !com || !(valor > 0)) continue;
    const e = { t, tipo, com, pag: dataB(x.paymentDate), valor: +valor.toFixed(8), f: 'b3' }, k = JSON.stringify(e);
    if (!vistos.has(k)) { vistos.add(k); out.push(e); }
  }
  return out;
}

// agenda: preenche a data de pagamento que falta e inclui o anúncio que o Fundamentus ainda não tem.
// datas: proventos com data-com antiga (fora da agenda) e pagamento marcado; só servem para acertar a data de quem já está anotado.
// lidas: empresas que a B3 respondeu nesta rodada; das outras, fica o que já se sabia.
export function juntaB3({ agenda, datas, b3, lidas, corte, hoje }) {
  const antigo = e => e.f === 'b3' && !lidas.has(e.t.slice(0, 4));
  const ag = agenda.filter(e => e.f !== 'b3' || antigo(e)).map(e => ({ ...e })), usados = new Set();
  let datados = 0, novos = 0;
  const recentes = b3.filter(e => e.com >= corte);
  // cada anúncio da B3 responde por um só do Fundamentus; primeiro os que já batem na data de pagamento
  const par = (x, f) => ag.find(e => !usados.has(e) && !e.usd && e.f !== 'b3' && e.t === x.t && e.tipo === x.tipo && dias(e.com, x.com) <= 3 && mesmoValor(e.valor, x.valor) && f(e));
  const resto = recentes.filter(x => { const e = par(x, e => e.pag && e.pag === x.pag); if (e) usados.add(e); return !e; });
  for (const x of resto) {
    const e = par(x, e => !e.pag) || par(x, () => true);
    if (e) { usados.add(e); if (!e.pag && x.pag) { e.pag = x.pag; datados++; } continue; }
    // o Fundamentus já tem algo do mesmo tipo e data-com (soma ou parcelas): vale o dele, para não contar duas vezes
    if (ag.some(e => e.f !== 'b3' && !e.usd && e.t === x.t && e.tipo === x.tipo && dias(e.com, x.com) <= 3)) continue;
    ag.push(x); novos++;
  }
  const dt = datas.filter(e => e.f !== 'b3' || antigo(e));
  for (const x of b3) if (x.com < corte && x.pag && x.pag >= hoje && !dt.some(e => e.t === x.t && e.tipo === x.tipo && dias(e.com, x.com) <= 3 && mesmoValor(e.valor, x.valor))) dt.push(x);
  return { agenda: ag, datas: dt, datados, novos };
}

// valor que só mudou no arredondamento (B3 ontem, Fundamentus hoje) continua igual: o app e os avisos reconhecem o provento pelo valor; data de pagamento já conhecida também não se perde
export function firmaValor(agenda, antes) {
  for (const e of agenda) { const a = (antes || []).find(a => a.t === e.t && a.tipo === e.tipo && a.com === e.com && mesmoValor(a.valor, e.valor)); if (a) { e.valor = a.valor; if (!e.pag && a.pag) e.pag = a.pag; } }
  return agenda;
}
