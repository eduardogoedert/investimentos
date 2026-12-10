// Notificações (Web Push): lê no Firestore as preferências e o resumo que o app deixou, compara com o mercado.json desta rodada e envia os avisos.
// Os registros deste repositório são públicos: nada da carteira vai para o log, só contagens.
// Precisa do segredo FIREBASE_SA (chave da conta de serviço do Firebase). Sem ele, não faz nada.
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';

const SA = process.env.FIREBASE_SA ? JSON.parse(process.env.FIREBASE_SA) : null;
const SITE = 'https://eduardogoedert.github.io/investimentos/';
const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s).replace(/=+$/, ''), 'base64url');

// ---------- Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID), só com o crypto do Node ----------
export function novasChavesVapid() {
  const k = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), j = k.privateKey.export({ format: 'jwk' });
  return { pub: b64u(Buffer.concat([Buffer.from([4]), unb64u(j.x), unb64u(j.y)])), priv: j.d };
}
function chaveVapid(v) { const p = unb64u(v.pub); return crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33, 65)), d: v.priv }, format: 'jwk' }); }
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
export function cifra(sub, texto, salt = crypto.randomBytes(16), eph = null) {
  if (!eph) { eph = crypto.createECDH('prime256v1'); eph.generateKeys(); }
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth), as = eph.getPublicKey(), seg = eph.computeSecret(ua);
  const ikm = hmac(hmac(auth, seg), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16), nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce), corpo = Buffer.concat([c.update(Buffer.concat([Buffer.from(texto), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, corpo]);
}
export function jwtVapid(endpoint, v) {
  const aud = new URL(endpoint).origin, h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), p = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE }));
  const sig = crypto.sign('sha256', Buffer.from(h + '.' + p), { key: chaveVapid(v), dsaEncoding: 'ieee-p1363' });
  return h + '.' + p + '.' + b64u(sig);
}
async function push(sub, msg, v) {
  const r = await fetch(sub.endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: `vapid t=${jwtVapid(sub.endpoint, v)}, k=${v.pub}` }, body: cifra(sub, JSON.stringify(msg)), signal: AbortSignal.timeout(20000) });
  return r.status;
}

// ---------- Firestore pela API REST, com a conta de serviço ----------
async function token() {
  const ag = Math.floor(Date.now() / 1000), h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), p = b64u(JSON.stringify({ iss: SA.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: ag, exp: ag + 3600 }));
  const a = h + '.' + p + '.' + b64u(crypto.sign('sha256', Buffer.from(h + '.' + p), SA.private_key));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + a });
  if (!r.ok) throw new Error('token HTTP ' + r.status); return (await r.json()).access_token;
}
const DOC = () => `https://firestore.googleapis.com/v1/projects/${SA.project_id}/databases/(default)/documents/carteira/ajustes`;
const val = f => (f == null ? undefined : 'stringValue' in f ? f.stringValue : 'integerValue' in f ? +f.integerValue : 'doubleValue' in f ? f.doubleValue : 'mapValue' in f ? Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, x]) => [k, val(x)])) : undefined);
async function le(tk) {
  const q = ['avisos', '_vigia', '_subs', '_robo', '_vapidPub', '_vapidPriv', '_teste'].map(k => 'mask.fieldPaths=' + k).join('&');
  const r = await fetch(DOC() + '?' + q, { headers: { authorization: 'Bearer ' + tk } }); if (!r.ok) throw new Error('leitura HTTP ' + r.status);
  const f = (await r.json()).fields || {}; return Object.fromEntries(Object.entries(f).map(([k, x]) => [k, val(x)]));
}
async function grava(tk, campos, apagar = []) {
  const q = [...Object.keys(campos), ...apagar].map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(DOC() + '?' + q, { method: 'PATCH', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, { stringValue: v }])) }) });
  if (!r.ok) throw new Error('gravação HTTP ' + r.status);
}

// ---------- o que avisar ----------
const R = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const Rk = v => (Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : R(v).replace(/,\d\d$/, ''));
const Pc = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const EV = { DESDOBRAMENTO: 'desdobramento', GRUPAMENTO: 'grupamento', BONIFICACAO: 'bonificação' };
// IR do JCP: 15% até 2025, 17,5% para pagamentos a partir de 01/01/2026 (LC 224/2025)
const kJCP = d => (d && d >= '2026-01-01' ? 0.825 : 0.85);
const R4 = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const TIPO = t => (/JRS/.test(t) ? 'JCP' : /RENDIMENTO/.test(t) ? 'rendimento' : /DIVIDENDO/.test(t) ? 'dividendo' : t.toLowerCase());
const lista = (xs, n = 4) => xs.slice(0, n).join(' · ') + (xs.length > n ? ` · +${xs.length - n}` : '');
const addDia = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// devolve as mensagens a enviar e o novo estado; separado do envio para poder ser testado
export function avaliar({ pref, vig, est, M, agora = new Date() }) {
  const brt = new Date(agora.getTime() - 3 * 3600e3), hoje = brt.toISOString().slice(0, 10), hora = brt.getUTCHours() + brt.getUTCMinutes() / 60, dow = brt.getUTCDay();
  const S = { ...est }, out = [];
  if (!vig || !vig.q) return { msgs: out, est: S };
  const q = vig.q, preco = t => M.acoes?.[t]?.preco ?? M.fiis?.[t]?.preco, br = Object.keys(q).filter(t => q[t] > 0);
  const ehAcao = t => !!M.acoes?.[t] || !!M.resultados?.[t];
  // patrimônio de agora, estimado a partir do resumo do app: o que mudou foi só o preço dos papéis
  const estima = pr => { let v = vig.patr || 0; for (const t of br) { const a = pr(t), b = vig.p?.[t]; if (a > 0 && b > 0) v += q[t] * (a - b); } for (const [t, [n, u0, f0]] of Object.entries(vig.x || {})) { const u = M.exterior?.[t]?.preco, f = M.exterior?.[t]?.moeda === 'EUR' ? M.eurbrl : M.usdbrl, fa = f0 || vig.fx; if (u > 0 && u0 > 0 && f > 0 && fa > 0) v += n * (u * f - u0 * fa); } return v; };

  // proventos: resumo do dia ou da semana, na primeira rodada da manhã
  if (pref.prov && hora >= 9) {
    const sem = pref.prov === 'sem', ate = sem ? addDia(hoje, 6) : hoje, chave = sem ? 'sem' + hoje : hoje;
    if (sem ? dow === 1 && S.prov !== chave : S.prov !== chave) {
      const it = (vig.prov || []).filter(([d]) => d >= hoje && d <= ate).map(([d, t, v]) => ({ d, t, v }));
      for (const e of M.agenda || []) { if (e.usd || !(e.pag >= hoje && e.pag <= ate) || !(e.valor > 0) || !(q[e.t] > 0) || it.some(x => x.t === e.t && x.d === e.pag)) continue; const v = q[e.t] * e.valor * (/JRS/.test(e.tipo) ? kJCP(e.pag || e.com) : 1); if (e.com && e.com >= (vig.em || '').slice(0, 10)) it.push({ d: e.pag, t: e.t, v }); }
      if (it.length) { const tot = it.reduce((s, x) => s + x.v, 0), por = new Map(); for (const x of it.sort((a, b) => b.v - a.v)) por.set(x.t, (por.get(x.t) || 0) + x.v);
        out.push({ tipo: 'prov', t: (sem ? '💰 Proventos da semana: ' : '💰 Proventos hoje: ') + R(tot), b: sem ? lista([...it].sort((a, b) => (a.d < b.d ? -1 : 1)).map(x => `${DS[new Date(x.d + 'T12:00:00Z').getUTCDay()]} ${x.t} ${Rk(x.v)}`)) : lista([...por].map(([t, v]) => `${t} ${R(v)}`)), u: 'proventos', tag: 'prov' }); }
      S.prov = chave;
    }
  }
  // provento recém-anunciado de ativo da carteira (agenda do robô, lida uma vez por dia): ações e FIIs ligam separadamente
  if (pref.anuA || pref.anuF) {
    const a0 = S.anu, a1 = [], novo = [];
    for (const e of M.agenda || []) { if (e.usd || !(e.valor > 0) || !e.com || !(q[e.t] > 0)) continue; const fii = !!M.fiis?.[e.t]; if (!(fii ? pref.anuF : pref.anuA)) continue;
      const k = [e.t, e.tipo, e.com, e.valor].join('|'); a1.push(k); if (a0 && !a0.includes(k) && e.com >= addDia(hoje, -10)) novo.push({ ...e, fii, liq: q[e.t] * e.valor * (/JRS/.test(e.tipo) ? kJCP(e.pag || e.com) : 1) }); }
    if (novo.length === 1) { const e = novo[0]; out.push({ tipo: 'anu', t: `📢 ${e.t}: ${TIPO(e.tipo)} anunciado`, b: `${R4(e.valor)} por ${e.fii ? 'cota' : 'ação'} · data com ${dm(e.com)} · ${e.pag ? 'paga ' + dm(e.pag) : 'pagamento a definir'} · ≈ ${R(e.liq)} líquido`, u: 'ativo-' + e.t, tag: 'anu-' + e.t }); }
    else if (novo.length) out.push({ tipo: 'anu', t: `📢 ${novo.length} proventos anunciados: ≈ ${R(novo.reduce((s, e) => s + e.liq, 0))}`, b: lista(novo.sort((a, b) => b.liq - a.liq).map(e => `${e.t} ${TIPO(e.tipo)} ${Rk(e.liq)}${e.pag ? ' em ' + dm(e.pag) : ''}`), 4), u: 'proventos', tag: 'anu' });
    S.anu = a1;
  }
  // resultado divulgado (CVM, com um dia de atraso): só o que mudou desde a última rodada
  if (pref.res) {
    const alvo = new Set([...br.filter(ehAcao), ...(pref.res === 'ac' ? vig.ac || [] : [])]), novo = [], r0 = S.res || {}, r1 = {};
    for (const t of alvo) { const o = M.resultados?.[t]; if (!o?.d) continue; r1[t] = o.d; if (r0[t] && o.d > r0[t] && o.d >= addDia(hoje, -5)) novo.push([t, o]); }
    if (S.res && novo.length) out.push({ tipo: 'res', t: novo.length === 1 ? '📄 Resultado de ' + novo[0][0] : '📄 Resultados: ' + lista(novo.map(x => x[0]), 5), b: novo.length === 1 ? novo[0][1].a || 'Divulgado na CVM' : 'Divulgados na CVM', u: novo.length === 1 ? 'indicador-' + novo[0][0] : 'inicio', tag: 'res' });
    S.res = r1;
  }
  // preço atrativo: avisa quando sai de fora para dentro (volta a valer só depois de subir 2% acima do teto)
  if (pref.atr) {
    const tetos = { ...(pref.atr === 'ac' ? vig.tac || {} : {}), ...(vig.teto || {}) }, a0 = S.atr || {}, a1 = {}, novo = [];
    for (const [t, teto] of Object.entries(tetos)) { const p = preco(t); if (!(p > 0) || !(teto > 0)) continue;
      const st = p <= teto ? 'in' : p > teto * 1.02 ? 'out' : a0[t] || 'out'; a1[t] = st; if (st === 'in' && a0[t] === 'out') novo.push(`${t} ${R(p)} · teto ${R(teto)}`); }
    if (novo.length) out.push({ tipo: 'atr', t: novo.length === 1 ? '🎯 Preço atrativo: ' + novo[0].split(' ')[0] : `🎯 ${novo.length} ativos em preço atrativo`, b: lista(novo, 3), u: novo.length === 1 ? 'indicador-' + novo[0].split(' ')[0] : 'analise', tag: 'atr' });
    S.atr = a1;
  }
  // marcos de patrimônio (os demais aparecem ao abrir o app)
  if (pref.metas && (vig.mc || []).length) {
    const v = estima(preco), ok = vig.mc.filter(([x]) => v >= x && x > (S.mc || 0)).pop();
    if (ok) { out.push({ tipo: 'metas', t: '🏆 ' + ok[1], b: 'Patrimônio passou de ' + Rk(ok[0]), u: 'metas', tag: 'metas' }); S.mc = ok[0]; }
  }
  // fechamento do mês: primeira rodada do mês novo, com o fechamento do último pregão
  if (pref.fech && M.anterior?.data && vig.m?.mes) {
    const mesAnt = M.anterior.data.slice(0, 7);
    if (mesAnt < hoje.slice(0, 7) && S.fech !== mesAnt && mesAnt >= (vig.em || '').slice(0, 7)) {
      const fim = estima(t => M.anterior.precos?.[t] ?? preco(t)), nome = MESES[+mesAnt.slice(5) - 1], m = vig.m;
      let b = 'Patrimônio ' + Rk(fim);
      if (m.mes === mesAnt && m.ini > 0) { const g = fim - m.ini - (m.ap || 0) - (m.aj || 0); b += ` · no mês ${g >= 0 ? '+' : '−'}${Rk(Math.abs(g))} (${Pc(g / (m.ini + (m.ap || 0) / 2))})`; }
      out.push({ tipo: 'fech', t: '📅 ' + nome[0].toUpperCase() + nome.slice(1) + ' fechado', b, u: 'inicio', tag: 'fech' }); S.fech = mesAnt;
    }
  }
  // desdobramento, grupamento ou bonificação em ativo da carteira: precisa ser confirmado no app
  if (pref.evt) {
    const e0 = S.evt, e1 = [], novo = [];
    for (const e of M.eventos || []) { const ts = br.filter(t => t === e.t || t.slice(0, 4) === e.t); if (!ts.length) continue; const k = e.t + '|' + e.tipo + '|' + e.com; e1.push(k); if (e0 && !e0.includes(k)) novo.push(`${ts[0]} · ${EV[e.tipo] || e.tipo.toLowerCase()}`); }
    if (novo.length) out.push({ tipo: 'evt', t: '🔔 Evento a confirmar', b: lista(novo, 3), u: 'inicio', tag: 'evt' });
    S.evt = e1;
  }
  // variação forte no dia (só no pregão e com cotação de hoje)
  if (pref.var > 0 && hora >= 10.5 && hora <= 18.5 && String(M.b3Em || '').startsWith(hoje)) {
    const v0 = S.var || {}, v1 = {}, novo = [];
    for (const t of br) { const x = M.acoes?.[t]?.var ?? M.fiis?.[t]?.var; if (v0[t] === hoje) v1[t] = hoje; else if (Math.abs(x) >= pref.var) { v1[t] = hoje; novo.push([t, x]); } }
    if (novo.length) { novo.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])); out.push({ tipo: 'var', t: (novo[0][1] < 0 ? '📉 ' : '📈 ') + (novo.length === 1 ? novo[0][0] + ' ' + Pc(novo[0][1]) + ' hoje' : 'Variação forte hoje'), b: novo.length === 1 ? 'Preço ' + R(preco(novo[0][0])) : lista(novo.map(([t, x]) => t + ' ' + Pc(x)), 4), u: novo.length === 1 ? 'ativo-' + novo[0][0] : 'carteira', tag: 'var' }); }
    S.var = v1;
  }
  return { msgs: out, est: S };
}

async function main() {
  if (!SA) { console.log('avisos: sem FIREBASE_SA, nada a fazer'); return; }
  const tk = await token(), d = await le(tk), J = (s, p) => { try { return s ? JSON.parse(s) : p; } catch (_) { return p; } };
  const novo = {};
  let v = d._vapidPub && d._vapidPriv ? { pub: d._vapidPub, priv: d._vapidPriv } : null;
  if (!v) { v = novasChavesVapid(); novo._vapidPub = v.pub; novo._vapidPriv = v.priv; console.log('avisos: chaves de envio criadas'); }
  const subs = Object.entries(d._subs || {}).map(([id, s]) => [id, J(s, null)]).filter(([, s]) => s?.endpoint && s.keys?.p256dh && s.keys?.auth);
  const est = J(d._robo, {}), M = JSON.parse(readFileSync('mercado.json', 'utf8'));
  const { msgs, est: est2 } = avaliar({ pref: J(d.avisos, {}), vig: J(d._vigia, null), est, M });
  if (d._teste > (est.teste || 0)) { msgs.push({ tipo: 'teste', t: '🔔 Teste', b: 'As notificações estão funcionando.', u: 'ajustes', tag: 'teste' }); est2.teste = d._teste; }
  const mortas = []; let ok = 0, falhas = 0;
  if (subs.length) for (const m of msgs) for (const [id, s] of subs) { if (mortas.includes(id)) continue; try { const st = await push(s, m, v); if (st === 404 || st === 410) mortas.push(id); else if (st >= 200 && st < 300) ok++; else falhas++; } catch (_) { falhas++; } }
  novo._robo = JSON.stringify(est2);
  await grava(tk, novo, mortas.map(id => '_subs.' + id));
  console.log(`avisos: ${subs.length} aparelho(s), ${msgs.length} aviso(s), ${ok} entregue(s), ${falhas} falha(s), ${mortas.length} aparelho(s) removido(s)`);
}
if (process.argv[1] && import.meta.url === 'file://' + process.argv[1]) main().catch(e => { console.log('avisos: falhou (' + String(e.message).slice(0, 80) + ')'); process.exitCode = 0; });
