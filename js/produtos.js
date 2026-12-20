/* TRAZIDO DO CRM HES (js/produtos.js) — mudar lá e copiar de novo. A ponte com este CRM é o js/produtos-tom.js. */
/* ============================================================================
   CRM HES — produtos.js | GESTÃO DE PRODUTOS (v172, 19/12/2026; mapa na v174, 20/12/2026)
   Ideia do Wagner com o Diego: olhar o que foi cotado, vendido, perdido e o que
   ficou em aberto, POR PRODUTO, cruzado com o estoque — para entender por que se
   perde (preço, prazo, falta de estoque) e mudar o jeito de comprar para estoque.

   Os dados NÃO moram no caderno: são grandes e vêm do Easy. O script
   gestao-produtos/le_produtos.py lê o Easy (só leitura) e grava no
   armazenamento privado um arquivo por público:
     leads/produtos-todas.json.gz        Diretoria e Gerência
     leads/produtos-hidraulica.json.gz   quem só vê a Hidráulica (HES.SOCIO_EMPRESA)
     leads/produtos-<gerente>.json.gz    a carteira do gerente, pela lista oficial
   Regra de quem vê (Wagner, 19/12/2026): "os diretores veem tudo dentro das
   regras atuais e os gerentes veem tudo dentro das suas regras atuais".
   Vendedor não vê. Para quem só vê uma empresa, a tela não cita a outra.
   v174 (20/12/2026): MAPA dos mais vendidos e dos mais perdidos (por número de
   vezes ou por valor), colunas 'Vezes vendido' e 'Vezes perdido', e os recortes
   'Perde quase sempre' e 'Perde e não tem estoque' na aba Perdidos.
   ========================================================================== */
(function () {
  'use strict';
  const HES = window.HES = window.HES || {};

  /* ---------- quem vê e qual arquivo abre ---------- */
  const usuario = () => (HES.session && HES.session.user) || {};
  HES.PRODUTOS_TAMBEM = ['fabricio'];   // supervisor com carteira própria na lista (mesmo critério da Base de Clientes)
  HES.podeProdutos = () => { const u = usuario(); return !!(u.username && (HES.ehAdmin() || u.role === 'gerente' || HES.PRODUTOS_TAMBEM.includes(u.username))); };
  HES.produtosArquivo = () => {
    const u = usuario(), socio = (HES.SOCIO_EMPRESA || {})[u.username];
    if (socio) return /hidr/i.test(socio) ? 'hidraulica' : 'pneumatica';
    return HES.ehAdmin() ? 'todas' : u.username;
  };

  /* ---------- utilitários ---------- */
  const el = (tag, attrs, ...filhos) => {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]); }
    filhos.flat().forEach(f => { if (f != null && f !== false && f !== '') e.append(f.nodeType ? f : document.createTextNode(String(f))); });
    return e;
  };
  const troca = (no, ...filhos) => no.replaceChildren(...filhos.flat().filter(f => f != null && f !== false && f !== ''));
  const nInt = v => Math.round(v).toLocaleString('pt-BR');
  const nQtd = v => (Math.round(v * 10) / 10).toLocaleString('pt-BR');
  const rs = v => 'R$ ' + (Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : Math.abs(v) >= 1e4 ? Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil' : Math.round(v).toLocaleString('pt-BR'));
  const rsCheio = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '—';
  const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const mediana = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const prazoTxt = p => p == null ? '—' : p <= 2 ? 'Imediato' : p + ' dias';

  /* ---------- estado (vale enquanto o CRM estiver aberto) ---------- */
  let D = null, P, L, M, EST, DESDE, HOJE_DIA, AG = null;
  const F = { emp: -1, dias: 0, banco: -1, fam: '', ger: -1, q: '' };
  let ABA = 'vendidos', ORD = null, LIM = 150, MAPA = 'vezes', SUB = 'todos';
  const PERIODOS = [[0, 'Desde janeiro'], [180, '6 meses'], [90, '3 meses'], [30, '30 dias']];
  const FAIXAS = [['Imediato', p => p <= 2], ['Até 15 dias', p => p <= 15], ['16 a 30 dias', p => p <= 30], ['31 a 60 dias', p => p <= 60], ['61 a 90 dias', p => p <= 90], ['Mais de 90 dias', () => true]];
  const faixaDe = p => p == null ? -1 : FAIXAS.findIndex(f => f[1](p));
  const IDADES = [['Até 30 dias', 30], ['31 a 60 dias', 60], ['61 a 90 dias', 90], ['Mais de 90 dias', 1e9]];
  const dataDe = d => { const x = new Date(DESDE.getTime() + d * 864e5); return String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0') + '/' + String(x.getFullYear()).slice(2); };
  const carteira = () => M.escopo === 'carteira';      // gerente: só as contas dele
  const variasEmp = () => M.empresas.length > 1;

  function prepara(d, arq) {
    D = d; D._arq = arq; P = d.produtos; L = d.linhas; M = d.meta;
    DESDE = new Date(M.desde + 'T00:00:00');
    HOJE_DIA = Math.round((new Date(M.hoje + 'T00:00:00') - DESDE) / 864e5);
    EST = new Map();   // estoque por produto: soma das filiais
    d.estoque.forEach(e => { let a = EST.get(e[0]); if (!a) { a = { real: 0, alo: 0, disp: 0, ped: 0, valor: 0, fil: [] }; EST.set(e[0], a); } a.real += e[2]; a.alo += e[3]; a.disp += e[4]; a.ped += e[5]; a.valor += Math.max(0, e[2]) * e[6]; a.fil.push(e); });
    Object.assign(F, { emp: -1, dias: 0, banco: -1, fam: '', ger: -1, q: '' }); ABA = 'vendidos'; ORD = null; LIM = 150; SUB = 'todos';
  }

  function passa(l) {
    const p = P[l[0]];
    if (F.emp >= 0 && p[4] !== F.emp) return false;
    if (F.dias && l[2] < HOJE_DIA - F.dias) return false;
    if (F.banco >= 0 && l[9] !== F.banco) return false;
    if (F.fam && p[2] !== F.fam) return false;
    if (F.ger >= 0 && l[13] !== F.ger) return false;
    return true;
  }
  const vazio = () => ({ cN: 0, cV: 0, gN: 0, gV: 0, pN: 0, pV: 0, aN: 0, aV: 0, oN: 0, vN: 0, vV: 0, vQ: 0, meses: new Set(), peds: new Set(), pc: new Set(), gc: new Set(), pcli: new Set(), pz: [], mot: {}, velha: 0 });

  function agrega() {
    const pr = new Map();
    const k = { cN: 0, cV: 0, gN: 0, gV: 0, pN: 0, pV: 0, aN: 0, aV: 0, vN: 0, vV: 0, semCodV: 0, semCodN: 0 };
    const fx = FAIXAS.map(() => [0, 0]), semPrazo = [0, 0], mot = D.motivos.map(() => [0, 0]), abertas = new Map();
    for (const l of L) {
      if (!passa(l)) continue;
      let a = pr.get(l[0]); if (!a) { a = vazio(); pr.set(l[0], a); }
      const v = l[5];
      if (l[1] === 1) { a.vN++; a.vV += v; a.vQ += l[4]; a.meses.add(Math.floor(l[2] / 30.44)); a.peds.add(l[9] + '|' + l[12]); k.vN++; k.vV += v; continue; }
      a.cN++; a.cV += v; k.cN++; k.cV += v;
      if (P[l[0]][5]) { k.semCodN++; k.semCodV += v; }
      if (l[6] != null) a.pz.push(l[6]);
      const f = faixaDe(l[6]);
      if (l[3] === 'G') { a.gN++; a.gV += v; a.gc.add(l[9] + '|' + l[12]); k.gN++; k.gV += v; (f < 0 ? semPrazo : fx[f])[0]++; }
      else if (l[3] === 'P') { a.pN++; a.pV += v; a.pc.add(l[9] + '|' + l[12]); a.pcli.add(l[7]); k.pN++; k.pV += v; (f < 0 ? semPrazo : fx[f])[1]++; mot[l[10]][0]++; mot[l[10]][1] += v; a.mot[l[10]] = (a.mot[l[10]] || 0) + 1; }
      else if (l[3] === 'A') { a.aN++; a.aV += v; k.aN++; k.aV += v; const id = HOJE_DIA - l[2]; if (id > a.velha) a.velha = id; const ck = l[9] + '|' + l[12]; const c = abertas.get(ck) || { id, v: 0 }; c.v += v; abertas.set(ck, c); }
      else a.oN++;
    }
    const idades = IDADES.map(() => [0, 0]);
    abertas.forEach(c => { const i = IDADES.findIndex(x => c.id <= x[1]); idades[i][0]++; idades[i][1] += c.v; });
    let estV = 0, estN = 0, paradoV = 0, paradoN = 0;
    EST.forEach((e, pi) => { const p = P[pi]; if (F.emp >= 0 && p[4] !== F.emp) return; if (F.fam && p[2] !== F.fam) return; if (e.real <= 0) return; estV += e.valor; estN++; if (!pr.has(pi)) { paradoV += e.valor; paradoN++; } });
    AG = { pr, k, fx, semPrazo, mot, idades, abertasN: abertas.size, mesesPer: Math.max(1, (F.dias || HOJE_DIA) / 30.44), estV, estN, paradoV, paradoN };
  }

  function linha(pi, a) {
    const p = P[pi], e = EST.get(pi) || { real: 0, disp: 0, ped: 0, valor: 0, fil: [] };
    const vMes = a.vQ / AG.mesesPer, cobre = vMes > 0 ? e.disp / vMes : null;
    const motTop = Object.entries(a.mot).sort((x, y) => y[1] - x[1])[0];
    return { pi, p, a, e, vMes, cobre, pz: mediana(a.pz), conv: (a.gN + a.pN) ? a.gN / (a.gN + a.pN) : null, motTop: motTop ? D.motivos[motTop[0]] : '', sug: Math.max(0, Math.ceil(vMes * 2 - e.disp - e.ped)) };
  }

  function linhasProd(aba) {
    const out = [], q = sem(F.q);
    const monta = (pi, a) => {
      const p = P[pi];
      if (q && !sem(p[0] + ' ' + p[1] + ' ' + p[2]).includes(q)) return;
      out.push(linha(pi, a));
    };
    AG.pr.forEach((a, pi) => monta(pi, a));
    if (aba === 'parado') EST.forEach((e, pi) => { if (AG.pr.has(pi) || e.real <= 0) return; const p = P[pi]; if (F.emp >= 0 && p[4] !== F.emp) return; if (F.fam && p[2] !== F.fam) return; monta(pi, vazio()); });
    return out;
  }

  const seloEst = r => r.p[5] ? el('span', { class: 'gp-selo gp-cz' }, 'sem código') : (!r.p[6] && r.e.real <= 0) ? el('span', { class: 'gp-selo gp-cz' }, 'não é de estoque') : r.e.disp > 0 ? el('span', { class: 'gp-selo ' + (r.cobre != null && r.cobre < 1 ? 'gp-pouco' : 'gp-ok') }, nQtd(r.e.disp) + ' disp.') : el('span', { class: 'gp-selo gp-zero' }, 'sem estoque');
  const C = {
    /* no celular a coluna do produto não pode tomar a tela inteira: os números têm de aparecer sem arrastar */
    prod: ['Produto', r => { const ap = window.innerWidth < 640; return el('div', ap ? { style: 'max-width:40vw;overflow:hidden' } : {}, el('div', ap ? { class: 'gp-cod', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' } : { class: 'gp-cod' }, r.p[0] || '(sem código)'), el('div', { class: 'gp-ds', title: r.p[1] }, r.p[1]), el('small', {}, r.p[2] + (variasEmp() ? ' · ' + M.empresas[r.p[4]].split(' ')[0] : ''))); }, r => r.p[0] || r.p[1]],
    cot: ['Cotado', r => [rs(r.a.cV), el('small', {}, r.a.cN + ' vez(es)')], r => r.a.cV],
    gan: ['Ganho', r => [rs(r.a.gV), el('small', {}, r.a.gN + ' item(ns)')], r => r.a.gV],
    per: ['Perdido', r => [rs(r.a.pV), el('small', {}, r.a.pN + ' item(ns)')], r => r.a.pV],
    abe: ['Em aberto', r => [rs(r.a.aV), el('small', {}, r.a.aN + ' item(ns)')], r => r.a.aV],
    ven: ['Vendido (pedidos)', r => [rs(r.a.vV), el('small', {}, nQtd(r.a.vQ) + ' un. em ' + r.a.peds.size + ' pedido(s)')], r => r.a.vV],
    nven: ['Vezes vendido', r => [nInt(r.a.peds.size) + ' pedido(s)', el('small', {}, 'em ' + r.a.meses.size + ' mês(es)')], r => r.a.peds.size],
    nper: ['Vezes perdido', r => [nInt(r.a.pc.size) + ' cotação(ões)', el('small', {}, r.a.pcli.size + ' cliente(s) · ganhou ' + r.a.gc.size)], r => r.a.pc.size],
    conv: ['Conversão', r => r.conv == null ? '—' : Math.round(r.conv * 100) + '%', r => r.conv == null ? -1 : r.conv],
    pz: ['Prazo ofertado', r => prazoTxt(r.pz), r => r.pz == null ? 9999 : r.pz],
    est: ['Estoque hoje', r => [seloEst(r), r.e.ped > 0 ? el('small', {}, '+ ' + nQtd(r.e.ped) + ' em compra') : null], r => r.e.disp],
    estv: ['Estoque em R$', r => r.e.valor ? rs(r.e.valor) : '—', r => r.e.valor],
    mot: ['Motivo mais comum', r => r.motTop || '—', r => r.motTop],
    vmes: ['Venda por mês', r => nQtd(r.vMes) + ' un.', r => r.vMes],
    cob: ['Estoque cobre', r => r.cobre == null ? '—' : r.cobre < 0.1 ? 'nada' : nQtd(r.cobre) + ' mês(es)', r => r.cobre == null ? 99 : r.cobre],
    sug: ['Sugestão de compra', r => r.sug ? nInt(r.sug) + ' un.' : '—', r => r.sug],
    velha: ['Mais antiga', r => r.a.velha + ' dias', r => r.a.velha],
    real: ['Em estoque', r => nQtd(r.e.real) + ' un.', r => r.e.real]
  };
  const ABAS = {
    vendidos: ['Vendidos', ['prod', 'ven', 'nven', 'vmes', 'cot', 'conv', 'pz', 'est', 'estv'], r => r.a.vN > 0, 'ven',
      'O que saiu em pedido de venda no período. Olhe a coluna Estoque hoje: produto que vende sempre e está sem estoque é candidato a estocar.'],
    cotados: ['Cotados', ['prod', 'cot', 'gan', 'per', 'abe', 'conv', 'pz', 'est'], r => r.a.cN > 0, 'cot',
      'Tudo o que foi cotado, com o destino de cada cotação: ganho, perdido ou ainda em aberto.'],
    perdidos: ['Perdidos', ['prod', 'per', 'nper', 'mot', 'gan', 'conv', 'pz', 'est', 'estv'], r => r.a.pN > 0, 'per',
      'O que foi cotado e perdido. Perdeu com estoque disponível e prazo imediato? O problema tende a ser preço. Perdeu sem estoque e com prazo longo? Tende a ser prazo.'],
    abertos: ['Em aberto', ['prod', 'abe', 'velha', 'cot', 'conv', 'pz', 'est'], r => r.a.aN > 0, 'abe',
      'Cotações que ninguém fechou no Easy: nem ganha, nem perdida. As mais antigas provavelmente já foram decididas pelo cliente e estão sem baixa.'],
    comprar: ['Comprar para estoque', ['prod', 'ven', 'vmes', 'est', 'cob', 'sug', 'pz', 'per'], r => !r.p[5] && r.p[6] === 1 && r.a.meses.size >= 3 && (r.cobre == null || r.cobre < 1), 'ven',
      'Regra inicial, para ajustarmos: produto de revenda (comprado pronto), vendido em 3 meses diferentes ou mais, cujo estoque disponível não cobre um mês de venda. A sugestão é chegar a dois meses de venda, descontando o que já está disponível e em compra.'],
    parado: ['Estoque parado', ['prod', 'real', 'estv'], r => r.e.real > 0 && r.a.cN === 0 && r.a.vN === 0, 'estv',
      'Produto com saldo em estoque que não foi cotado nem vendido no período escolhido. É dinheiro parado na prateleira.'],
    semcod: ['Sem código', ['prod', 'cot', 'gan', 'per', 'abe', 'conv', 'pz'], r => r.p[5] === 1, 'cot',
      'Itens cotados com código genérico, só com a descrição digitada. Para eles o Easy não consegue dizer se há estoque nem somar a mesma peça em cotações diferentes.']
  };
  /* recortes da aba Perdidos: o que se perde SEMPRE e o que se perde por não ter na prateleira */
  const SUBS = {
    todos: ['Todos os perdidos', () => true, ''],
    sempre: ['Perde quase sempre', r => !r.p[5] && r.a.pc.size >= 5 && r.a.gc.size / (r.a.gc.size + r.a.pc.size) <= 0.3,
      'Produto perdido em 5 cotações ou mais e que ganhou, no máximo, 3 de cada 10 cotações decididas. Vale olhar o preço, o concorrente e se é o produto certo para oferecer.'],
    semest: ['Perde e não tem estoque', r => !r.p[5] && r.p[6] === 1 && r.a.pc.size >= 4 && r.e.disp <= 0,
      'Produto de revenda perdido em 4 cotações ou mais e que hoje está sem estoque disponível. É candidato a entrar no estoque.']
  };
  /* comprar e parado dependem de TODA a venda da empresa: só fazem sentido para quem vê a empresa inteira */
  const abasVisiveis = () => Object.keys(ABAS).filter(a => !carteira() || (a !== 'comprar' && a !== 'parado'));

  /* ---------- a tela ---------- */
  function monta(wrap) {
    const R = {};
    const no = (nome, tag, cls) => (R[nome] = el(tag || 'div', { class: cls || '' }));
    troca(wrap,
      no('sub', 'p', 'gp-sub'), no('filtros', 'div', 'gp-filtros'), no('kpis', 'div', 'gp-kpis'), no('graficos', 'div', 'gp-grade'),
      no('achados', 'div', 'gp-achados'), no('mapacab', 'div'), no('mapa', 'div', 'gp-grade'),
      no('abas', 'div', 'gp-abas'), no('sub2', 'div'), no('explica', 'div', 'gp-explica'),
      el('div', { class: 'gp-tabwrap' }, no('tab', 'table', 'gp-tab')),
      el('div', { class: 'gp-rodape' }, no('conta', 'span'), el('span', {}, no('mais', 'button', 'gp-btn'), ' ', no('csv', 'button', 'gp-btn'))),
      no('regras', 'details', 'gp-regras'),
      no('fm', 'div', 'gp-fundo'));
    R.mais.textContent = 'Mostrar mais'; R.csv.textContent = '⤓ Baixar esta lista (Excel)';
    R.fm.append(no('modal', 'div', 'gp-modal'));
    const fecha = () => R.fm.classList.remove('on');
    R.fm.onclick = e => { if (e.target === R.fm) fecha(); };

    const barra = (rot, frac, val, dica, cor, larga) => el('div', { class: 'gp-barra' + (larga ? ' larga' : ''), title: dica || '' }, el('div', { class: 'rot', title: rot }, rot), el('div', { class: 'trilho' }, el('i', { style: 'width:' + Math.max(0, Math.min(100, frac * 100)) + '%' + (cor ? ';background:' + cor : '') })), el('div', { class: 'val', html: val }));

    function filtros() {
      const seg = (ops, atual, set) => el('div', { class: 'gp-seg' }, ops.map(([v, t]) => el('button', { class: v === atual ? 'on' : '', onclick: () => { set(v); filtros(); desenha(); } }, t)));
      const sel = (ops, atual, set, vz) => { const s = el('select', { class: 'gp-sel', onchange: () => { set(s.value); desenha(); } }, el('option', { value: '' }, vz), ops.map(([v, t]) => el('option', { value: v }, t))); s.value = atual; return s; };
      const fams = [...new Set(P.filter(p => F.emp < 0 || p[4] === F.emp).map(p => p[2]))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      const busca = el('input', { type: 'search', class: 'gp-busca', placeholder: 'Buscar código ou descrição…' }); busca.value = F.q;
      let t; busca.oninput = () => { clearTimeout(t); t = setTimeout(() => { F.q = busca.value; LIM = 150; tabela(); }, 250); };
      const bancos = D.bancos.map((b, i) => [i, (variasEmp() ? b[0].split(' ')[0] + ' · ' : '') + b[1]]).filter(x => F.emp < 0 || D.bancos[x[0]][0] === M.empresas[F.emp]);
      troca(R.filtros,
        variasEmp() ? seg([[-1, 'As duas empresas']].concat(M.empresas.map((e, i) => [i, e.split(' ')[0]])), F.emp, v => { F.emp = v; F.banco = -1; F.fam = ''; }) : null,
        seg(PERIODOS, F.dias, v => F.dias = v),
        bancos.length > 1 ? sel(bancos, F.banco < 0 ? '' : F.banco, v => F.banco = v === '' ? -1 : +v, 'Todas as filiais') : null,
        !carteira() && D.gerentes.length > 1 ? sel(D.gerentes.map((g, i) => [i, g[0]]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')), F.ger < 0 ? '' : F.ger, v => F.ger = v === '' ? -1 : +v, 'Todas as carteiras') : null,
        sel(fams.map(f => [f, f]), F.fam, v => F.fam = v, 'Todas as famílias'),
        busca);
    }

    function desenha() {
      agrega();
      const k = AG.k, conv = k.gN + k.pN ? k.gN / (k.gN + k.pN) : 0;
      R.sub.textContent = (M.titulo ? M.titulo + ' · ' : '') + 'Dados do Easy · de ' + dataDe(F.dias ? Math.max(0, HOJE_DIA - F.dias) : 0) + ' a ' + dataDe(HOJE_DIA) + ' · lido em ' + M.gerado.slice(8, 10) + '/' + M.gerado.slice(5, 7) + ' às ' + M.gerado.slice(11);
      const kpi = (cls, t, v, s) => el('div', { class: 'gp-kpi ' + cls }, el('div', { class: 't' }, t), el('div', { class: 'v' }, v), el('div', { class: 's' }, s));
      troca(R.kpis,
        kpi('gp-kv', 'Cotado', rs(k.cV), nInt(k.cN) + ' itens'),
        kpi('gp-kg', 'Ganho', rs(k.gV), nInt(k.gN) + ' itens · ' + pct(k.gV, k.cV) + ' do valor cotado'),
        kpi('gp-kp', 'Perdido', rs(k.pV), nInt(k.pN) + ' itens · ' + pct(k.pV, k.cV) + ' do valor cotado'),
        kpi('gp-ka', 'Em aberto', rs(k.aV), nInt(k.aN) + ' itens em ' + nInt(AG.abertasN) + ' cotações'),
        kpi('gp-kv', 'Conversão', Math.round(conv * 100) + '%', 'dos itens decididos, quantos viraram pedido'),
        kpi('gp-kv', 'Vendido (pedidos)', rs(k.vV), nInt(k.vN) + ' itens em pedido de venda'),
        carteira() ? null : kpi('gp-kv', 'Estoque hoje', rs(AG.estV), nInt(AG.estN) + ' produtos com saldo'));

      const g1 = el('div', { class: 'gp-bloco' }, el('h2', {}, 'Quanto menor o prazo ofertado, mais se ganha?'), el('p', { class: 'nota' }, 'De cada 100 itens decididos (ganhos ou perdidos), quantos viraram pedido, por prazo de entrega escrito na cotação.'));
      AG.fx.forEach((f, i) => { const t = f[0] + f[1]; g1.append(barra(FAIXAS[i][0], t ? f[0] / t : 0, t ? '<b>' + Math.round(100 * f[0] / t) + '%</b> <small>de ' + nInt(t) + '</small>' : '—', f[0] + ' ganhos e ' + f[1] + ' perdidos')); });
      const sp = AG.semPrazo[0] + AG.semPrazo[1];
      g1.append(barra('Sem prazo escrito', sp ? AG.semPrazo[0] / sp : 0, sp ? '<b>' + Math.round(100 * AG.semPrazo[0] / sp) + '%</b> <small>de ' + nInt(sp) + '</small>' : '—', '', 'var(--gp-cinza)'));

      const g2 = el('div', { class: 'gp-bloco' }, el('h2', {}, 'Por que perdemos'), el('p', { class: 'nota' }, 'Motivo marcado no Easy, completado pelo que o vendedor escreveu no follow-up da perda. Em itens perdidos.'));
      const ordM = AG.mot.map((m, i) => [i, m[0], m[1]]).filter(x => x[1]).sort((a, b) => (a[0] === 0) - (b[0] === 0) || b[1] - a[1]);
      const maxM = Math.max(1, ...ordM.map(x => x[1]));
      ordM.forEach(x => g2.append(barra(D.motivos[x[0]], x[1] / maxM, '<b>' + nInt(x[1]) + '</b> <small>' + rs(x[2]) + '</small>', pct(x[1], k.pN) + ' dos itens perdidos', x[0] === 0 ? 'var(--gp-cinza)' : null, true)));
      if (!ordM.length) g2.append(el('p', { class: 'nota' }, 'Nenhuma perda no filtro.'));

      const g3 = el('div', { class: 'gp-bloco' }, el('h2', {}, 'Cotações em aberto, por idade'), el('p', { class: 'nota' }, 'Cotações sem baixa no Easy. Quanto mais velha, maior a chance de já estar decidida e ninguém ter registrado.'));
      const maxI = Math.max(1, ...AG.idades.map(x => x[0]));
      AG.idades.forEach((x, i) => g3.append(barra(IDADES[i][0], x[0] / maxI, '<b>' + nInt(x[0]) + '</b> <small>' + rs(x[1]) + '</small>', nInt(x[0]) + ' cotações', 'var(--gp-aberto)')));
      const tot = k.gV + k.pV + k.aV || 1;
      g3.append(el('h2', { style: 'margin-top:14px' }, 'Destino do valor cotado'), el('div', { class: 'gp-legenda' },
        el('span', {}, el('b', { style: 'background:var(--gp-ganho)' }), 'Ganho ' + pct(k.gV, tot)), el('span', {}, el('b', { style: 'background:var(--gp-perdido)' }), 'Perdido ' + pct(k.pV, tot)), el('span', {}, el('b', { style: 'background:var(--gp-aberto)' }), 'Em aberto ' + pct(k.aV, tot))),
        el('div', { class: 'gp-barra', style: 'grid-template-columns:1fr' }, el('div', { class: 'trilho', style: 'height:22px' },
          el('i', { style: 'width:' + 100 * k.gV / tot + '%;background:var(--gp-ganho);border-radius:4px', title: 'Ganho: ' + rs(k.gV) }),
          el('i', { style: 'width:' + 100 * k.pV / tot + '%;background:var(--gp-perdido);border-radius:4px', title: 'Perdido: ' + rs(k.pV) }),
          el('i', { style: 'width:' + 100 * k.aV / tot + '%;background:var(--gp-aberto);border-radius:4px', title: 'Em aberto: ' + rs(k.aV) }))));
      troca(R.graficos, g1, g2, g3);

      /* achados: o cruzamento com o estoque */
      let vSemEst = 0, nSemEst = 0, pComEst = 0, pComEstV = 0, pSemEst = 0, pSemEstV = 0;
      AG.pr.forEach((a, pi) => { const p = P[pi]; if (p[5] || !p[6]) return; const e = EST.get(pi), disp = e ? e.disp : 0; if (a.vN && disp <= 0) { nSemEst++; vSemEst += a.vV; } if (a.pN) { if (disp > 0) { pComEst += a.pN; pComEstV += a.pV; } else { pSemEst += a.pN; pSemEstV += a.pV; } } });
      const ach = (n, d, acao, aba) => el('div', { class: 'gp-achado', onclick: () => { ABA = aba; ORD = null; LIM = 150; tabela(); R.abas.scrollIntoView({ behavior: 'smooth' }); } }, el('div', { class: 'n' }, n), el('div', { class: 'd' }, d), el('div', { class: 'a' }, acao + ' →'));
      troca(R.achados,
        carteira() ? null : ach(nInt(linhasProd('comprar').filter(ABAS.comprar[2]).length) + ' produtos', 'vendem todo mês e o estoque não cobre um mês de venda', 'Ver sugestão de compra', 'comprar'),
        ach(nInt(nSemEst) + ' produtos de revenda', 'foram vendidos (' + rs(vSemEst) + ') e hoje estão sem estoque disponível', 'Ver os vendidos', 'vendidos'),
        ach(nInt(pSemEst) + ' itens perdidos', 'de produto de revenda que hoje não tem estoque (' + rs(pSemEstV) + '). Outros ' + nInt(pComEst) + ' foram perdidos com estoque na prateleira (' + rs(pComEstV) + ')', 'Ver os perdidos', 'perdidos'),
        carteira() ? null : ach(rs(AG.paradoV), 'em ' + nInt(AG.paradoN) + ' produtos com saldo que ninguém cotou nem vendeu no período', 'Ver o estoque parado', 'parado'),
        ach(pct(k.semCodV, k.cV) + ' do valor cotado', 'está em ' + nInt(k.semCodN) + ' itens sem código de produto, só com a descrição digitada', 'Ver os itens sem código', 'semcod'));
      mapa();
      tabela();
    }

    /* o mapa: os 10 mais vendidos e os 10 mais perdidos, por número de vezes ou por valor (itens sem código ficam fora) */
    function mapa() {
      const todas = []; AG.pr.forEach((a, pi) => { if (!P[pi][5]) todas.push(linha(pi, a)); });
      const vezes = MAPA === 'vezes';
      R.mapacab.setAttribute('style', 'display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between;margin:2px 0 8px');
      troca(R.mapacab, el('div', { style: 'font-size:16px;font-weight:700' }, 'Mapa: os mais vendidos e os mais perdidos'),
        el('div', { class: 'gp-seg' }, [['vezes', 'Por número de vezes'], ['valor', 'Por valor']].map(([v, t]) => el('button', { class: v === MAPA ? 'on' : '', onclick: () => { MAPA = v; mapa(); } }, t))));
      const bloco = (tit, nota, med, val, cor, aba, col) => {
        const rows = todas.filter(r => med(r) > 0).sort((x, y) => med(y) - med(x)).slice(0, 10), mx = Math.max(1, ...rows.map(med));
        const b = el('div', { class: 'gp-bloco' }, el('h2', {}, tit), el('p', { class: 'nota' }, nota));
        rows.forEach((r, i) => { const x = barra((i + 1) + '. ' + r.p[0] + ' · ' + r.p[1], med(r) / mx, val(r), r.p[0] + ' — ' + r.p[1] + ' (toque para abrir)', cor, true); x.style.cursor = 'pointer'; x.onclick = () => detalhe(r); b.append(x); });
        if (!rows.length) b.append(el('p', { class: 'nota' }, 'Nada no filtro.'));
        else b.append(el('button', { class: 'gp-btn', style: 'margin-top:8px', onclick: () => { ABA = aba; SUB = 'todos'; ORD = { c: col, d: -1 }; LIM = 150; tabela(); R.abas.scrollIntoView({ behavior: 'smooth' }); } }, 'Ver a lista inteira →'));
        return b;
      };
      troca(R.mapa,
        bloco('Os 10 mais vendidos', vezes ? 'Em quantos pedidos diferentes o produto saiu. Ao lado, o valor vendido.' : 'Pelo valor vendido em pedidos. Ao lado, em quantos pedidos.',
          vezes ? r => r.a.peds.size : r => r.a.vV, r => vezes ? '<b>' + nInt(r.a.peds.size) + '</b> <small>' + rs(r.a.vV) + '</small>' : '<b>' + rs(r.a.vV) + '</b> <small>' + nInt(r.a.peds.size) + 'x</small>', null, 'vendidos', vezes ? 'nven' : 'ven'),
        bloco('Os 10 mais perdidos', vezes ? 'Em quantas cotações diferentes o produto foi perdido. Ao lado, o valor perdido.' : 'Pelo valor das cotações perdidas. Ao lado, em quantas cotações.',
          vezes ? r => r.a.pc.size : r => r.a.pV, r => vezes ? '<b>' + nInt(r.a.pc.size) + '</b> <small>' + rs(r.a.pV) + '</small>' : '<b>' + rs(r.a.pV) + '</b> <small>' + nInt(r.a.pc.size) + 'x</small>', 'var(--gp-perdido)', 'perdidos', vezes ? 'nper' : 'per'));
    }

    function tabela() {
      if (!abasVisiveis().includes(ABA)) ABA = 'vendidos';
      const def = ABAS[ABA], cols = def[1];
      troca(R.abas, abasVisiveis().map(a => el('button', { class: a === ABA ? 'on' : '', onclick: () => { ABA = a; ORD = null; LIM = 150; tabela(); } }, ABAS[a][0])));
      if (ABA !== 'perdidos') SUB = 'todos';
      R.sub2.setAttribute('style', ABA === 'perdidos' ? 'margin:0 0 8px' : 'display:none');
      troca(R.sub2, ABA === 'perdidos' ? el('div', { class: 'gp-seg', style: 'flex-wrap:wrap;max-width:100%' }, Object.keys(SUBS).map(x => el('button', { class: x === SUB ? 'on' : '', onclick: () => { SUB = x; ORD = x === 'todos' ? null : { c: 'nper', d: -1 }; LIM = 150; tabela(); } }, SUBS[x][0]))) : null);
      R.explica.textContent = SUB === 'todos' ? def[4] : SUBS[SUB][2];
      const rows = linhasProd(ABA).filter(def[2]).filter(SUBS[SUB][1]);
      const o = ORD || { c: def[3], d: -1 };
      rows.sort((a, b) => { const x = C[o.c][2](a), y = C[o.c][2](b); return (typeof x === 'string' ? String(x).localeCompare(String(y), 'pt-BR') : x - y) * o.d; });
      troca(R.tab,
        el('thead', {}, el('tr', {}, cols.map(c => el('th', { title: 'Clique para ordenar', onclick: () => { ORD = { c, d: ORD && ORD.c === c ? -ORD.d : (c === 'prod' ? 1 : -1) }; tabela(); } }, C[c][0] + (o.c === c ? (o.d < 0 ? ' ↓' : ' ↑') : ''))))),
        el('tbody', {}, rows.slice(0, LIM).map(r => el('tr', { onclick: () => detalhe(r) }, cols.map(c => el('td', c === 'prod' || c === 'mot' ? {} : { style: 'white-space:nowrap' }, C[c][1](r)))))));
      R.conta.textContent = nInt(Math.min(LIM, rows.length)) + ' de ' + nInt(rows.length) + ' produtos · clique numa linha para ver cada cotação, o comentário do vendedor e o estoque por filial';
      R.mais.style.display = rows.length > LIM ? '' : 'none';
      R.mais.onclick = () => { LIM += 300; tabela(); };
      R.csv.onclick = () => {
        const linhas = [cols.map(c => C[c][0]).concat(['Descrição', 'Família', 'Empresa']).join(';')].concat(rows.map(r => cols.map(c => { const v = C[c][2](r); return typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).concat(['"' + r.p[1].replace(/"/g, '""') + '"', '"' + r.p[2] + '"', '"' + M.empresas[r.p[4]] + '"']).join(';')));
        const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: 'gestao-produtos-' + ABA + (SUB === 'todos' ? '' : '-' + SUB) + '.csv' }); document.body.append(a); a.click(); a.remove();
      };
    }

    function detalhe(r) {
      const pi = r.pi, p = r.p, e = r.e;
      const ls = L.filter(l => l[0] === pi && passa(l)).sort((a, b) => b[2] - a[2]);
      const sit = l => l[1] === 1 ? ['Pedido de venda', 'gp-ok'] : l[3] === 'G' ? ['Cotação ganha', 'gp-ok'] : l[3] === 'P' ? ['Cotação perdida', 'gp-zero'] : l[3] === 'A' ? ['Cotação em aberto', 'gp-pouco'] : ['Cotação (situação sem definição)', 'gp-cz'];
      const cab = ['Data', 'Situação', 'Cliente', carteira() ? null : 'Carteira', 'Vendedor', 'Qtde', 'Valor', 'Prazo', 'Motivo e comentário do follow-up'].filter(Boolean);
      troca(R.modal,
        el('button', { class: 'gp-btn gp-x', onclick: fecha }, 'Fechar ✕'),
        el('h3', {}, p[0] || '(sem código)'), el('div', { class: 'gp-sub' }, p[1] + ' · ' + p[2] + (variasEmp() ? ' · ' + M.empresas[p[4]] : '')),
        el('div', { class: 'gp-mini' },
          el('div', {}, el('b', {}, rs(r.a.cV)), el('span', {}, 'cotado em ' + r.a.cN + ' item(ns)')),
          el('div', {}, el('b', {}, r.conv == null ? '—' : Math.round(r.conv * 100) + '%'), el('span', {}, 'conversão (' + r.a.gN + ' ganhos, ' + r.a.pN + ' perdidos)')),
          el('div', {}, el('b', {}, rs(r.a.vV)), el('span', {}, 'vendido · ' + nQtd(r.a.vQ) + ' un.')),
          el('div', {}, el('b', {}, prazoTxt(r.pz)), el('span', {}, 'prazo ofertado mais comum')),
          el('div', {}, el('b', {}, nQtd(e.disp) + ' un.'), el('span', {}, 'disponível hoje · ' + nQtd(e.real) + ' em estoque')),
          el('div', {}, el('b', {}, nQtd(e.ped) + ' un.'), el('span', {}, 'em pedido de compra'))),
        e.fil.length ? el('p', { class: 'gp-fil' }, el('b', {}, 'Estoque por filial: '), e.fil.filter(f => f[2] || f[5]).map(f => D.bancos[f[1]][1] + ' ' + nQtd(f[2]) + ' (disp. ' + nQtd(f[4]) + (f[5] ? ', em compra ' + nQtd(f[5]) : '') + ')').join(' · ') || 'sem saldo') : null,
        el('div', { class: 'gp-tabwrap gp-hist' }, el('table', { class: 'gp-tab' },
          el('thead', {}, el('tr', {}, cab.map(t => el('th', {}, t)))),
          el('tbody', {}, ls.slice(0, 400).map(l => { const s = sit(l), fu = l[3] === 'P' ? D.followups[l[9] + '|' + l[12]] : null;
            return el('tr', { class: 'gp-fixo' }, el('td', {}, dataDe(l[2]), el('small', {}, l[12])), el('td', { class: 'txt' }, el('span', { class: 'gp-selo ' + s[1] }, s[0])), el('td', { class: 'txt' }, D.clientes[l[7]], el('small', {}, D.bancos[l[9]][1])),
              carteira() ? null : el('td', { class: 'txt' }, D.gerentes[l[13]][0]), el('td', { class: 'txt' }, D.vendedores[l[8]]),
              el('td', {}, nQtd(l[4])), el('td', {}, l[5] ? rsCheio(l[5]) : 'sem preço'), el('td', {}, l[1] === 1 ? '' : prazoTxt(l[6])),
              el('td', { class: 'gp-coment' }, l[3] === 'P' ? [el('b', {}, D.motivos[l[10]]), fu && fu[1] ? ' — ' + fu[1] + (fu[0] ? ' (' + fu[0] + ')' : '') : ''] : '')); })))),
        ls.length > 400 ? el('p', { class: 'nota' }, 'Mostrando as 400 linhas mais recentes de ' + ls.length + '.') : null);
      R.fm.classList.add('on');
    }

    /* como os números foram montados — só cita o que está no arquivo de quem olha */
    const fontes = M.empresas.map(e => 'Easy da ' + e + ' (' + D.bancos.filter(b => b[0] === e).map(b => b[1]).join(', ') + ')').join(' e ');
    troca(R.regras, el('summary', {}, 'Como estes números foram montados'), el('ul', {},
      el('li', {}, 'Fonte: ' + fontes + ', somente leitura.' + (carteira() ? ' Entram só os clientes da sua carteira, pela lista oficial de clientes.' : '')),
      el('li', {}, 'Cotado, ganho, perdido e em aberto vêm dos itens das cotações. Cotação revisada conta uma vez (vale a última) e cotação excluída não entra.'),
      el('li', {}, 'Vendido vem dos itens de pedido com nota de venda. Ficam de fora importação, remessas, transferências e o que é faturado entre as empresas do grupo' + (M.fora ? ': ' + nInt(M.fora.itens) + ' itens, ' + rs(M.fora.valor) + '.' : '.')),
      M.provisorio && M.provisorio.itens ? el('li', {}, nInt(M.provisorio.itens) + ' itens estavam com o preço provisório de R$ 99.999 por unidade (' + rs(M.provisorio.valor) + '). Contam como item cotado, mas com valor zero.') : null,
      el('li', {}, 'Vezes vendido conta pedidos diferentes; vezes perdido conta cotações diferentes em que o produto foi perdido. Itens sem código ficam fora do mapa.'),
      el('li', {}, 'Estoque é a posição do dia da leitura, não a do dia da cotação. O prazo ofertado é o texto do campo Entrega de cada item.'),
      el('li', {}, 'Motivo da perda: o marcado no Easy (Preço ou Prazo) vale primeiro; nos demais, vale o que está escrito no follow-up, classificado por palavras-chave.'),
      carteira() ? null : el('li', {}, 'Carteira: gerente da conta pela lista oficial de clientes, por CNPJ. “Equipe” é a equipe interna; “Fora da lista” é cliente que não está na lista.')));

    filtros(); desenha();
  }

  /* ---------- rota ---------- */
  HES.router.reg('produtos', () => {
    if (!HES.podeProdutos()) { HES.router.ir('dashboard'); return el('div'); }
    const wrap = el('div', { class: 'pagina gp' }), arq = HES.produtosArquivo();
    if (D && D._arq === arq) { monta(wrap); return wrap; }
    troca(wrap, el('p', { class: 'muted' }, 'Abrindo a Gestão de Produtos…'));
    const abre = () => HES.api.produtos(arq).then(d => { prepara(d, arq); if (wrap.isConnected) monta(wrap); }).catch(() => {
      if (!wrap.isConnected) return;
      troca(wrap, el('p', { class: 'muted' }, 'Ainda não há dados de produtos para mostrar aqui. Eles são lidos do Easy todos os dias; se o aviso continuar amanhã, fale com a Gerência.'),
        el('button', { class: 'gp-btn', onclick: () => { troca(wrap, el('p', { class: 'muted' }, 'Abrindo a Gestão de Produtos…')); abre(); } }, 'Tentar de novo'));
    });
    abre();
    return wrap;
  });
  /* ao trocar de usuário no mesmo navegador, o arquivo do anterior não pode ficar na memória */
  HES.produtosEsquece = () => { D = null; };
})();
