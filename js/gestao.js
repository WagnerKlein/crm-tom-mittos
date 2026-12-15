/* ============================================================
   CRM Tom Mittos 6.1 — Gestão de Leads, Gestão de Pessoas e Base de Clientes
   Wagner, 15/12/2026: "Faça o mesmo trabalho para enviar leads, gestão de
   pessoas, base de clientes, gestão de leads para o CRM Tom e Leo."

   Onde ficam os dados (o plano gratuito cobra por documento lido, então nada
   disso vira milhares de documentos):
     leads/lote-*  → um documento por carga, com os leads dentro (campo itens);
     base/parte-*  → a base da Receita compactada, lida só quando a tela abre.
   Empresa ou lead só vira cliente do CRM quando alguém envia para a equipe.
   Quem vê: gerente e diretoria veem tudo e distribuem; vendedor vê só o que é
   dele, sem distribuir; a Base de Clientes é só de gerente e diretoria.
   ============================================================ */
(function () {
  const G = window.Gestao = {
    lotes: {}, base: null, carregando: false, erro: '', un: null, sel: new Set(),
    fl: { aba: 'pessoa', resp: '', sit: '', q: '', n: 100 },
    fb: { aba: 'clientes', cidade: '', grupo: '', sit: '', q: '', fone: false, n: 100 },
    fp: { aba: 'cards', ordem: 'prazo', resp: '' }
  };
  const num = n => Number(n || 0).toLocaleString('pt-BR');
  const nrm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const digs = s => String(s || '').replace(/\D/g, '');
  const gestor = () => Store.podeVerTudo(App.user);
  const nome = id => (Store.usuario(id) || {}).nome || 'Sem dono';
  const equipe = () => Store.db.usuarios.filter(u => u.papel !== 'diretor');
  const SIT = { parado: ['Nada feito', 'vencido'], fila: ['Distribuído', 'et3'], contato: ['Em contato', 'et2'], card: ['Virou oportunidade', 'ganho'], nao: ['Sem interesse', 'baixa'] };
  const chip = k => `<span class="chip ${SIT[k][1]}">${SIT[k][0]}</span>`;
  const opt = (v, t, s) => `<option value="${esc(v)}" ${String(v) === String(s) ? 'selected' : ''}>${esc(t)}</option>`;
  const seg = (obj, campo, rota, ops) => `<div class="gseg">${ops.map(([k, t]) => `<button class="${G[obj][campo] === k ? 'on' : ''}" onclick="Gestao.set('${obj}','${campo}','${k}','${rota}')">${t}</button>`).join('')}</div>`;

  G.set = (obj, campo, v, rota) => {
    G[obj][campo] = v; G[obj].n = 100;
    if (campo === 'aba') { G.sel.clear(); if (obj === 'fb') Object.assign(G.fb, { cidade: '', grupo: '', sit: '', q: '', fone: false }); }
    App.go(rota);
  };
  G.busca = (obj, v, rota) => {
    G[obj].q = v; G[obj].n = 100; clearTimeout(G._t);
    G._t = setTimeout(() => { App.go(rota); const i = document.getElementById('g_busca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 350);
  };
  G.mais = (obj, rota) => { G[obj].n += 200; const y = window.scrollY; App.go(rota); window.scrollTo(0, y); };
  G.marca = (k, on) => {
    if (on) G.sel.add(k); else G.sel.delete(k);
    const b = document.getElementById('g_envia'); if (b) { b.disabled = !G.sel.size; b.textContent = '📤 Enviar ' + (G.sel.size || '') + ' para a equipe'; }
  };

  /* ---------- leads ---------- */
  G.escuta = () => {
    if (G.un) return;
    G.un = Store.fs.collection('leads').onSnapshot(s => {
      G.lotes = {}; s.docs.forEach(d => { G.lotes[d.id] = d.data(); });
      if (App.user && MINHAS[App.rota]) App.refresh();
    }, e => console.error('leads', e));
  };
  // toda mexida em lead é um campo só do documento: dois vendedores ao mesmo tempo não se atropelam
  G.gravaLead = (l, dados) => {
    Object.assign(G.lotes[l.lote].itens[l.id], dados);
    const up = {}; Object.keys(dados).forEach(k => { up['itens.' + l.id + '.' + k] = dados[k]; });
    return Store.fs.collection('leads').doc(l.lote).update(up).catch(e => { console.error(e); App.toast('⚠️ Não gravou o lead — verifique a internet'); });
  };
  const ehDS = c => /data stone|speedio/i.test(c.fonte || '');
  /* Duas fontes: o lote carregado agora e as empresas do Data Stone que já
     estavam em Clientes. A situação sai do que foi lançado, não de um campo. */
  G.leads = () => {
    const out = [], ints = {}, opps = {};
    Store.db.interacoes.forEach(i => { ints[i.clienteId] = (ints[i.clienteId] || 0) + 1; });
    Store.db.oportunidades.forEach(o => { opps[o.clienteId] = 1; });
    Object.entries(G.lotes).forEach(([lote, d]) => Object.entries(d.itens || {}).forEach(([id, x]) => {
      const s = x.sit === 'nao' || x.sit === 'contato' ? x.sit : x.resp && x.env ? 'fila' : 'parado';
      out.push({ k: lote + '/' + id, lote, id, tipo: 'lote', nome: x.n, cargo: x.c || '', empresa: x.e, cidade: x.z || '', fone: x.t || x.g || '', email: x.m || '', li: x.l || '', resp: x.resp || '', resps: [x.resp].filter(Boolean), sit: s, nota: x.nota || '', tent: x.tent || 0, clienteId: x.clienteId || null, rot: d.nome || 'Data Stone' });
    }));
    Store.db.clientes.filter(c => ehDS(c) && !c.doLote).forEach(c => {
      const s = opps[c.id] ? 'card' : ints[c.id] ? 'contato' : !c.triagem && (c.extId || c.intId) ? 'fila' : 'parado';
      (c.contatos && c.contatos.length ? c.contatos : [{ nome: '(sem contato)' }]).forEach((t, i) => out.push({ k: 'c' + c.id + '/' + i, tipo: 'cli', nome: t.nome || '(sem nome)', cargo: t.cargo || t.setor || '', empresa: c.empresa, cidade: c.cidade || '', fone: t.telefone || '', email: t.email || '', li: t.linkedin || '', resp: c.extId || c.intId || '', resps: [c.extId, c.intId].filter(Boolean), sit: s, nota: '', tent: 0, clienteId: c.id, rot: String(c.fonte).slice(0, 40) }));
    });
    return gestor() ? out : out.filter(l => l.resps.includes(App.user.id));
  };
  const CHEFIA = /gerente|coorden|supervis|diretor|chefe|lider|superintend|encarreg|head/, AREA = /manuten|compra|suprim|procure|engenh|confiabil|hidraul|lubrif|mecanic|pcm|planej|industrial|producao|operac/;
  const pontos = l => { const c = nrm(l.cargo); return (digs(l.fone).length >= 10 ? 3 : -2) + (AREA.test(c) ? 3 : 0) + (CHEFIA.test(c) ? 2 : 0) + (/@/.test(l.email) ? 1 : 0); };
  const filtraLeads = todos => {
    const f = G.fl, q = nrm(f.q);
    return todos.filter(l => (!f.resp || (f.resp === '-' ? !l.resp : l.resps.includes(f.resp))) && (!f.sit || l.sit === f.sit) && (!q || nrm([l.nome, l.cargo, l.empresa, l.cidade, l.email].join(' ')).includes(q)));
  };

  G.vLeads = function () {
    G.escuta();
    const f = G.fl, todos = G.leads(), conta = k => todos.filter(l => l.sit === k).length, g = gestor(), lista = filtraLeads(todos);
    const card = (t, v, e, k, cls) => `<div class="kpi ${cls || ''}" style="cursor:pointer" onclick="Gestao.set('fl','sit','${f.sit === k ? '' : k}','leads')"><div class="label">${t}</div><div class="valor">${num(v)}</div><div class="extra">${e}</div></div>`;
    const feitos = todos.length - conta('parado') - conta('fila');
    let corpo;
    if (g && f.aba === 'pessoa') {
      const m = {};
      lista.forEach(l => { const k = l.resp || '-'; (m[k] = m[k] || []).push(l); });
      if (!f.resp && !f.q && !f.sit) equipe().forEach(u => { m[u.id] = m[u.id] || []; });
      corpo = `<div class="panel"><div class="table-wrap"><table><tr><th>Responsável</th><th>Leads</th><th>Empresas</th>${Object.values(SIT).map(s => `<th>${s[0]}</th>`).join('')}</tr>
        ${Object.entries(m).sort((a, b) => b[1].length - a[1].length).map(([k, l]) => `<tr style="cursor:pointer" onclick="Gestao.fl.aba='lista';Gestao.set('fl','resp','${k}','leads')"><td><b>${esc(k === '-' ? 'Sem dono' : nome(k))}</b></td><td><b>${num(l.length)}</b></td><td>${num(new Set(l.map(x => x.empresa)).size)}</td>${Object.keys(SIT).map(s => { const n = l.filter(x => x.sit === s).length; return `<td>${n ? num(n) : '—'}</td>`; }).join('')}</tr>`).join('')}</table></div></div>`;
    } else {
      const ord = lista.map(l => [l, pontos(l)]).sort((a, b) => (a[0].sit !== 'parado') - (b[0].sit !== 'parado') || b[1] - a[1] || a[0].empresa.localeCompare(b[0].empresa, 'pt-BR'));
      corpo = `<div class="panel">${g ? `<div class="filtros"><button class="btn btn-sm btn-ghost" onclick="Gestao.melhores('leads')">✨ Escolher os melhores</button><button id="g_envia" class="btn btn-sm btn-accent" ${G.sel.size ? '' : 'disabled'} onclick="Gestao.enviar('leads')">📤 Enviar ${G.sel.size || ''} para a equipe</button><span class="muted">${num(lista.length)} leads · clique no nome para registrar a ligação</span></div>` : `<p class="muted" style="margin-bottom:10px">${num(lista.length)} leads seus · clique no nome para registrar a ligação</p>`}
        <div class="table-wrap"><table class="gcompacta"><tr>${g ? '<th></th>' : ''}<th>Contato</th><th>Empresa</th><th>Telefone / e-mail</th><th>Responsável</th><th>Situação</th></tr>
        ${ord.slice(0, f.n).map(([l]) => `<tr>${g ? `<td>${l.sit === 'parado' ? `<input type="checkbox" ${G.sel.has(l.k) ? 'checked' : ''} onchange="Gestao.marca('${l.k}',this.checked)">` : ''}</td>` : ''}<td><span class="link" onclick="Gestao.abreLead('${l.k}')">${esc(l.nome)}</span><div class="muted">${esc(l.cargo)}</div></td><td>${esc(l.empresa)}<div class="muted">${esc(l.cidade)}</div></td><td>${esc(l.fone || '—')}<div class="muted">${esc(l.email)}</div></td><td>${l.resp ? esc(l.resps.map(nome).join(' / ')) : '<span class="chip aberto">Sem dono</span>'}</td><td>${chip(l.sit)}${l.tent ? `<div class="muted">${l.tent} tentativa(s)</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nada aqui.</td></tr>'}</table></div>
        ${ord.length > f.n ? `<p style="text-align:center;margin-top:10px"><button class="btn btn-sm btn-ghost" onclick="Gestao.mais('fl','leads')">Mostrar mais (${num(ord.length - f.n)})</button></p>` : ''}</div>`;
    }
    return `<div class="page-head"><h2>🧲 Gestão de Leads</h2><div class="sub">Pessoas com nome e cargo, levantadas no Data Stone, para a equipe ligar</div></div>
      <div class="cards">${card('Leads', todos.length, g ? 'de toda a equipe' : 'com você', '')}${card('Trabalhados', feitos, (todos.length ? Math.round(feitos / todos.length * 100) : 0) + '% do total', 'contato')}${card('Nada feito', conta('parado'), 'ninguém pegou ainda', 'parado', conta('parado') ? 'alerta' : '')}${card('Distribuídos', conta('fila'), 'com alguém, sem ligação', 'fila', conta('fila') ? 'aviso' : '')}${card('Viraram oportunidade', conta('card'), 'estão no funil', 'card')}</div>
      <div class="filtros">${g ? seg('fl', 'aba', 'leads', [['pessoa', '👥 Por pessoa'], ['lista', '☰ Lista']]) : ''}
        ${g ? `<select onchange="Gestao.set('fl','resp',this.value,'leads')">${opt('', 'Todos os responsáveis', f.resp)}${opt('-', 'Sem dono', f.resp)}${equipe().map(u => opt(u.id, u.nome, f.resp)).join('')}</select>` : ''}
        <select onchange="Gestao.set('fl','sit',this.value,'leads')">${opt('', 'Todas as situações', f.sit)}${Object.entries(SIT).map(([k, s]) => opt(k, s[0], f.sit)).join('')}</select>
        <input id="g_busca" placeholder="Buscar nome, empresa, cargo…" value="${esc(f.q)}" oninput="Gestao.busca('fl',this.value,'leads')"></div>${corpo}`;
  };

  G.melhores = rota => {
    const por = {}, l = rota === 'leads'
      ? filtraLeads(G.leads()).filter(x => x.sit === 'parado').sort((a, b) => pontos(b) - pontos(a)).filter(x => { por[x.empresa] = (por[x.empresa] || 0) + 1; return por[x.empresa] <= 4; })
      : G.listaBase().filter(x => !x.sit && x.t && !/consorcio|participac|holding|transmissora|empreendimentos|investimentos/.test(nrm(x.n + ' ' + (x.r || ''))));
    G.sel = new Set(l.slice(0, 20).map(x => x.k)); App.go(rota); App.toast(`✨ ${G.sel.size} marcados. Confira e clique em Enviar.`);
  };

  /* Registrar a ligação. Em lead que já é cliente, vira Interação de verdade. */
  G.abreLead = k => {
    const l = G.leads().find(x => x.k === k); if (!l) return;
    App.modal(`<h3>🧲 ${esc(l.nome)}</h3><p class="muted">${esc([l.cargo, l.empresa, l.cidade].filter(Boolean).join(' · '))}</p>
      <p style="margin:10px 0">📞 <b>${esc(l.fone || 'sem telefone')}</b> · ✉ ${esc(l.email || '—')} ${/^https?:/.test(l.li) ? `· <a href="${esc(l.li)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ''}</p>
      <p class="muted">Responsável: ${esc(l.resp ? l.resps.map(nome).join(' / ') : 'ninguém ainda')} · ${SIT[l.sit][0]}${l.nota ? ' · ' + esc(l.nota) : ''}</p>
      <div class="fg full" style="margin-top:12px"><label>O que aconteceu?</label><textarea id="g_nota" rows="3" placeholder="Ex.: pediu visita na semana que vem"></textarea></div>
      <div class="modal-actions">${l.clienteId ? `<button class="btn btn-ghost" onclick="App.abrirCliente(${l.clienteId})">Abrir cliente</button>` : ''}<span class="spacer"></span><button class="btn btn-ghost" onclick="App.fecharModal()">Fechar</button>
        ${l.tipo === 'lote' ? `<button class="btn btn-danger" onclick="Gestao.ligou('${k}','nao')">✕ Sem interesse</button>` : ''}<button class="btn btn-ghost" onclick="Gestao.ligou('${k}','tent')">📵 Não atendeu</button><button class="btn btn-primary" onclick="Gestao.ligou('${k}','contato')">📞 Falei</button></div>`);
  };
  G.ligou = (k, res) => {
    const l = G.leads().find(x => x.k === k), nota = document.getElementById('g_nota').value.trim(); if (!l) return;
    if (res !== 'tent' && !nota) return App.toast('⚠️ Escreva o que aconteceu');
    const txt = { contato: 'Falou com ', tent: 'Não atendeu: ', nao: 'Sem interesse: ' }[res] + l.nome + (nota ? ' — ' + nota : '');
    if (l.tipo === 'lote') G.gravaLead(l, Object.assign({ tent: (l.tent || 0) + 1, ult: hoje(), nota: txt }, res === 'tent' ? {} : { sit: res }, l.resp ? {} : { resp: App.user.id }));
    // em cliente antigo a situação sai das interações: "não atendeu" não pode virar "em contato"
    if (l.clienteId && (res !== 'tent' || l.tipo === 'lote')) Store.upsert('interacoes', { id: Store.novoId(), clienteId: l.clienteId, oppId: null, tipo: 'Ligação', data: hoje(), responsavelId: App.user.id, descricao: txt, relatorio: '', proximaAcao: '' });
    Store.db.lembretes.filter(x => !x.feito && x.leadK === k).forEach(x => Store.upsert('lembretes', Object.assign({}, x, res === 'tent' ? { dataLimite: addDiasUteis(hoje(), 2) } : { feito: true, concluidoEm: hoje() })));
    App.fecharModal(); App.go('leads'); App.toast('✅ Ligação registrada');
  };

  /* ---------- base de clientes ---------- */
  G.carregaBase = async () => {
    if (G.base || G.carregando) return; G.carregando = true; G.erro = '';
    try {
      const s = await Store.fs.collection('base').get();
      const p = s.docs.map(d => d.data()).sort((a, b) => a.parte - b.parte);
      if (!p.length) G.base = { empresas: [], grupos: {} };
      else {
        if (p.length !== p[0].de) throw new Error('a base veio incompleta (' + p.length + ' de ' + p[0].de + ')');
        const bin = atob(p.map(x => x.dados).join('')), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        const j = JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
        j.empresas.forEach(e => { e.cont = e.k === 1; e.k = 'r' + e.c; e.b_ = nrm([e.n, e.r, e.z, e.b, e.v, e.q].join(' ')); });
        G.base = j;
      }
    } catch (e) { console.error(e); G.erro = e.message; }
    G.carregando = false; if (App.rota === 'basecli') App.refresh();
  };
  const ehCliente = c => !ehDS(c) && !/receita federal/i.test(c.fonte || '');
  const andamento = () => { const act = {}; Store.db.oportunidades.filter(o => !o.resultado).forEach(o => { act[o.clienteId] = act[o.clienteId] || o; }); return act; };
  G.listaBase = () => {
    const f = G.fb, q = nrm(f.q), qd = digs(f.q), act = andamento();
    let l;
    if (f.aba === 'clientes') l = Store.db.clientes.filter(ehCliente).map(c => ({ k: 'c' + c.id, cli: c, n: c.empresa, z: c.cidade || '', v: c.segmento || '', a: c.extId || c.intId || '-', as: [c.extId, c.intId], c: digs(c.cnpj), t: ((c.contatos || [])[0] || {}).telefone || '', b_: nrm([c.empresa, c.cidade, c.segmento, c.obs].join(' ')), sit: act[c.id] ? 'No funil · ' + nome(act[c.id].responsavelId) : '' })).sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
    else {
      const por = {}; Store.db.clientes.forEach(c => { const d = digs(c.cnpj); if (d.length === 14) por[d] = c; });
      l = (G.base ? G.base.empresas : []).filter(e => !(por[e.c] && ehCliente(por[e.c]))).map(e => { const c = por[e.c]; return c ? Object.assign({}, e, { cli: c, sit: act[c.id] ? 'No funil · ' + nome(act[c.id].responsavelId) : 'Enviado · ' + nome(c.extId || c.intId) }) : e; });
    }
    return l.filter(x => (!f.cidade || x.z === f.cidade) && (!f.grupo || x.a === f.grupo || (x.as || []).includes(f.grupo)) && (!f.fone || x.t) && (!f.sit || !!x.sit === (f.sit === 'com')) && (!q || x.b_.includes(q) || (qd.length >= 5 && (x.c || '').includes(qd))));
  };
  G.vBase = function () {
    G.escuta(); const f = G.fb, cli = f.aba === 'clientes';
    if (!G.base && !G.erro) G.carregaBase();
    const l = G.listaBase(), meus = Store.db.clientes.filter(ehCliente), bruta = cli ? meus.map(c => c.cidade || '') : (G.base ? G.base.empresas.map(e => e.z) : []);
    const parados = G.leads().filter(x => x.sit === 'parado').length;
    const ops = cli ? equipe().map(u => opt(u.id, u.nome, f.grupo)).join('') + opt('-', 'Sem dono', f.grupo) : Object.entries((G.base || {}).grupos || {}).map(([k, t]) => opt(k, t, f.grupo)).join('');
    const tabela = () => `
        <div class="filtros"><span class="muted">${num(l.length)} empresas · clique no nome para enviar a um vendedor</span><span class="spacer"></span>${cli ? '' : '<button class="btn btn-sm btn-ghost" onclick="Gestao.melhores(\'basecli\')">✨ Escolher as melhores</button>'}<button id="g_envia" class="btn btn-sm btn-accent" ${G.sel.size ? '' : 'disabled'} onclick="Gestao.enviar('basecli')">📤 Enviar ${G.sel.size || ''} para a equipe</button></div>
        <div class="table-wrap"><table class="gcompacta"><tr><th></th><th>Empresa</th><th>Cidade</th><th>${cli ? 'Segmento' : 'Atividade'}</th><th>${cli ? 'Vendedor' : 'Telefone'}</th>${cli ? '' : '<th>Potencial</th>'}<th>Em andamento</th></tr>
        ${l.slice(0, f.n).map(x => `<tr><td><input type="checkbox" ${G.sel.has(x.k) ? 'checked' : ''} onchange="Gestao.marca('${x.k}',this.checked)"></td><td><span class="link" onclick="Gestao.abreBase('${x.k}')">${esc(x.n)}</span>${x.g ? ` <span class="muted" title="Outra unidade deste grupo é cliente de ${esc(x.g)}">⚠ grupo com ${esc(x.g)}</span>` : ''}</td><td>${esc(x.z)}</td><td>${esc(x.v)}</td><td>${cli ? esc(x.as.filter(Boolean).map(nome).join(' / ') || '—') : esc(x.t || '—')}</td>${cli ? '' : `<td><span class="chip ${x.p === 'A' ? 'alta' : 'baixa'}">${esc(x.p || '')} · ${x.s || 0}</span></td>`}<td>${x.sit ? `<span class="chip aberto">${esc(x.sit)}</span>` : '<span class="muted">—</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhuma empresa com esses filtros.</td></tr>'}</table></div>
        ${l.length > f.n ? `<p style="text-align:center;margin-top:10px"><button class="btn btn-sm btn-ghost" onclick="Gestao.mais('fb','basecli')">Mostrar mais (${num(l.length - f.n)})</button></p>` : ''}`;
    return `<div class="page-head"><h2>🏢 Base de Clientes</h2><div class="sub">Pesquise o território e envie para a equipe. Nada fica bloqueado: a empresa continua na lista e mostra com quem está.</div></div>
      ${parados ? `<div class="gaviso">🧲 Ainda há ${num(parados)} leads com nome e cargo que ninguém pegou. <span class="link" onclick="App.go('leads')">Ver os leads →</span></div>` : ''}
      <div class="filtros">${seg('fb', 'aba', 'basecli', [['clientes', '🤝 Meus clientes (' + num(meus.length) + ')'], ['conquistar', '🎯 A conquistar' + (G.base ? ' (' + num(G.base.empresas.length) + ')' : '')]])}
        <input id="g_busca" placeholder="Buscar empresa, cidade, CNPJ…" value="${esc(f.q)}" oninput="Gestao.busca('fb',this.value,'basecli')">
        <select onchange="Gestao.set('fb','cidade',this.value,'basecli')">${opt('', 'Todas as cidades', f.cidade)}${[...new Set(bruta.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(c => opt(c, c, f.cidade)).join('')}</select>
        <select onchange="Gestao.set('fb','grupo',this.value,'basecli')">${opt('', cli ? 'Todos os vendedores' : 'Todos os segmentos', f.grupo)}${ops}</select>
        <select onchange="Gestao.set('fb','sit',this.value,'basecli')">${opt('', 'Todas as situações', f.sit)}${opt('com', 'Já em andamento', f.sit)}${opt('sem', 'Sem nada em andamento', f.sit)}</select>
        ${cli ? '' : `<label class="gchk"><input type="checkbox" ${f.fone ? 'checked' : ''} onchange="Gestao.set('fb','fone',this.checked,'basecli')"> Só com telefone</label>`}</div>
      <div class="panel">${!cli && G.erro ? `<p>Não consegui abrir a base: ${esc(G.erro)} <button class="btn btn-sm btn-ghost" onclick="Gestao.erro='';App.go('basecli')">Tentar de novo</button></p>` : !cli && !G.base ? '<p class="muted">Abrindo a base…</p>' : tabela()}</div>`;
  };
  const acha = k => {
    if (k[0] === 'r') { const e = (G.base ? G.base.empresas : []).find(x => x.k === k); return e && Object.assign({}, e, { cli: Store.db.clientes.find(c => digs(c.cnpj) === e.c) }); }
    const c = Store.cliente(+k.slice(1)); return c && { k, cli: c, n: c.empresa, z: c.cidade, v: c.segmento };
  };
  G.abreBase = k => {
    const x = acha(k); if (!x) return;
    const ops = x.cli ? Store.db.oportunidades.filter(o => o.clienteId === x.cli.id && !o.resultado) : [];
    const li = (t, v) => v ? `<tr><td class="muted">${t}</td><td>${esc(v)}</td></tr>` : '';
    G.enviar('basecli', [k], `<table class="gdados">${li('CNPJ', x.c || (x.cli || {}).cnpj)}${li('Razão social', x.r)}${li('Atividade', x.v)}${li('Cidade', [x.b, x.z].filter(Boolean).join(' · '))}${li('Telefones', [x.t, x.u].filter(Boolean).join(' / '))}${li('E-mail', x.e ? x.e + (x.cont ? ' (provável e-mail do contador)' : '') : '')}${li('Sócio / administrador', x.q)}${li('Capital social', x.w ? fmtMoeda(x.w) : '')}</table>${ops.length ? `<p class="muted" style="margin-top:8px">No funil: ${ops.slice(0, 5).map(o => `<span class="link" onclick="App.abrirOpp(${o.id})">${esc(o.titulo)} · ${esc(nome(o.responsavelId))}</span>`).join(', ')}</p>` : ''}`, x.n);
  };

  /* ---------- enviar para a equipe ---------- */
  G.enviar = (rota, so, cab, titulo) => {
    const ks = so || [...G.sel]; if (!ks.length) return;
    if (ks.length > 60) return App.toast('⚠️ Envie até 60 por vez');
    G._ks = ks; G._rota = rota; const base = rota === 'basecli';
    App.modal(`<h3>📤 ${esc(titulo || 'Enviar ' + ks.length + (base ? ' empresa(s)' : ' lead(s)'))}</h3>${cab || ''}
      <div class="form-grid" style="margin-top:12px">
        <div class="fg full"><label>Quem vai trabalhar</label><div class="ggente">${equipe().map(u => `<label><input type="checkbox" name="g_quem" value="${u.id}"> ${esc(u.nome)} <span class="muted">${esc(u.papel)}</span></label>`).join('')}</div></div>
        <div class="fg"><label>Prazo para a 1ª ligação</label><input id="g_prazo" type="date" value="${addDiasUteis(hoje(), Store.db.config.diasUteisPipeline || 5)}"></div>
        <div class="fg"><label>Prioridade</label><select id="g_prio">${opt('Média', 'Média', 'Média')}${opt('Alta', 'Alta', '')}</select></div>
        <div class="fg full"><label>O que deve ser feito</label><textarea id="g_que" rows="2">Ligar, apresentar o grupo e descobrir quem cuida da manutenção e das compras</textarea></div>
      </div>
      <label class="gchk" style="margin:10px 0"><input type="checkbox" id="g_card" ${base ? 'checked' : ''}> Criar também a oportunidade no funil, na primeira etapa</label>
      <p class="muted">Cada um recebe um lembrete na Agenda.${ks.length > 1 ? ' Marcando mais de uma pessoa, a divisão é automática, e a mesma empresa fica com a mesma pessoa.' : ''}</p>
      <div class="modal-actions"><span class="spacer"></span><button class="btn btn-ghost" onclick="App.fecharModal()">Cancelar</button><button class="btn btn-primary" onclick="Gestao.confirma()">📤 Enviar</button></div>`);
  };
  const GENERICA = /^(de|do|da|dos|das|cia|companhia|grupo|industria|industrias|comercio|brasil|mineracao|siderurgica|cimentos?|usina)$/;
  const grupoDe = e => nrm(e).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !GENERICA.test(w))[0] || nrm(e);
  G.confirma = async () => {
    const el = i => document.getElementById(i), quem = [...document.querySelectorAll('[name=g_quem]:checked')].map(x => x.value), prazo = el('g_prazo').value, prio = el('g_prio').value, que = el('g_que').value.trim(), card = el('g_card').checked;
    if (!quem.length) return App.toast('⚠️ Marque quem vai trabalhar');
    if (!prazo || !que) return App.toast('⚠️ Informe o prazo e o que fazer');
    const base = G._rota === 'basecli', todos = base ? null : G.leads(), itens = G._ks.map(k => base ? acha(k) : todos.find(l => l.k === k)).filter(Boolean);
    const gr = {}; itens.forEach(i => { const g = base ? i.k : grupoDe(i.empresa); (gr[g] = gr[g] || []).push(i); });
    const carga = Object.fromEntries(quem.map(q => [q, 0])), porEmp = {}, comCard = {}, clientes = new Map(), grava = [];
    let seq = 0; const id = () => Store.novoId() + (seq += 1000);       // novoId repete dentro do mesmo milissegundo
    Object.values(gr).sort((a, b) => b.length - a.length).forEach(g => {
      const p = quem.slice().sort((a, b) => carga[a] - carga[b])[0], u = Store.usuario(p); carga[p] += g.length;
      g.forEach(i => {
        const emp = base ? i.n : i.empresa, cid = (base ? i.z : i.cidade) || '', chave = nrm(emp) + '|' + nrm(cid), campo = u.papel === 'interno' ? 'intId' : 'extId';
        let c = porEmp[chave] || (base ? i.cli : i.clienteId ? Store.cliente(i.clienteId) : Store.db.clientes.find(x => nrm(x.empresa) === nrm(emp) && (!cid || !x.cidade || nrm(x.cidade) === nrm(cid))));
        if (!c) c = { id: id(), criadoEm: hoje(), empresa: emp, cidade: cid, cnpj: base ? i.c : '', regiao: '', segmento: 'Outros', obs: base ? [i.v, i.q && 'Sócio/adm: ' + i.q, i.u && 'Tel. 2: ' + i.u].filter(Boolean).join('. ') : '', contatos: base && (i.t || i.e) ? [{ nome: i.q || 'Compras / Manutenção', cargo: '', setor: '', telefone: i.t || '', email: i.e || '', linkedin: '' }] : [], extId: null, intId: null, fonte: base ? 'Receita Federal 08/2026' : 'Data Stone — ' + i.rot, doLote: !base, triagem: false };
        else if (!clientes.has(c.id)) c = Object.assign({}, c, { contatos: (c.contatos || []).slice() });
        c[campo] = p; c.triagem = false;
        if (!base && i.tipo === 'lote' && !c.contatos.some(t => nrm(t.nome) === nrm(i.nome))) c.contatos.push({ nome: i.nome, cargo: i.cargo, setor: '', telefone: i.fone, email: i.email, linkedin: i.li });
        porEmp[chave] = c; clientes.set(c.id, c);
        if (!base && i.tipo === 'lote') grava.push(G.gravaLead(i, { resp: p, env: hoje(), por: App.user.id, clienteId: c.id }));
        const lem = { id: id(), titulo: (base ? emp : i.nome + ' (' + emp + ')') + ': ' + que, dataLimite: prazo, prioridade: prio, responsavelId: p, criadoPor: App.user.id, criadoEm: hoje(), feito: false, clienteId: c.id };
        if (!base) lem.leadK = i.k;
        grava.push(Store.upsert('lembretes', lem));
        if (card && !comCard[chave]) {
          comCard[chave] = 1;
          const o = { id: id(), dataCadastro: hoje(), resultado: null, titulo: 'Prospecção — ' + emp, clienteId: c.id, fabricante: '', responsavelId: p, execProxId: p, etapa: Store.db.config.etapas[0], prioridade: prio, valor: 0, ultimoContato: hoje(), proximoContato: prazo, obs: que };
          Store.logOpp(o, `Enviado para ${u.nome} pela ${base ? 'Base de Clientes' : 'Gestão de Leads'}`, App.user.id); grava.push(Store.upsert('oportunidades', o));
        }
      });
    });
    clientes.forEach(c => grava.push(Store.upsert('clientes', c)));
    G.sel.clear(); App.fecharModal(); App.go(G._rota);
    App.toast(`📤 Enviado: ${quem.map(q => nome(q) + ' ' + carga[q]).join(', ')}`);
    await Promise.all(grava);
  };

  /* ---------- gestão de pessoas ---------- */
  G.vPessoas = function () {
    G.escuta(); const f = G.fp, g = gestor(), gente = (g ? equipe() : [App.user]).filter(u => !g || !f.resp || u.id === f.resp);
    const sit = d => { if (!d) return [1e6, 'sem prazo', 'baixa']; const n = diasEntre(hoje(), d); return [n, n < 0 ? 'atrasado ' + (-n) + 'd' : n === 0 ? 'hoje' : 'em ' + n + 'd', n < 0 ? 'vencido' : n === 0 ? 'hoje' : 'prox']; };
    const at = Store.db.oportunidades.filter(o => !o.resultado), leads = G.leads(), emp = o => (Store.cliente(o.clienteId) || {}).empresa || '';
    let tA = 0, tV = 0, tN = 0;
    const cols = gente.map(u => {
      const it = f.aba === 'cards'
        ? at.filter(o => o.responsavelId === u.id).map(o => ({ t: o.titulo, m: emp(o), v: o.valor || 0, d: o.proximoContato, e: o.etapa, c: `App.abrirOpp(${o.id})` }))
        : Store.db.lembretes.filter(x => !x.feito && x.responsavelId === u.id).map(x => ({ t: x.titulo, m: 'Lembrete' + (x.criadoPor && x.criadoPor !== u.id ? ' · enviado por ' + nome(x.criadoPor) : ''), v: 0, d: x.dataLimite, e: '', c: "App.go('agenda')" }))
          .concat(at.filter(o => (o.execProxId || o.responsavelId) === u.id && o.proximoContato).map(o => ({ t: 'Próximo contato: ' + o.titulo, m: emp(o), v: o.valor || 0, d: o.proximoContato, e: o.etapa, c: `App.abrirOpp(${o.id})` })));
      it.sort((a, b) => f.ordem === 'valor' ? b.v - a.v : sit(a.d)[0] - sit(b.d)[0]);
      const atr = it.filter(i => sit(i.d)[0] < 0).length, soma = it.reduce((s, i) => s + i.v, 0), ld = leads.filter(l => l.resps.includes(u.id)).length;
      tA += atr; tN += it.length; tV += soma;
      return `<div class="kcol"><div class="kcol-head"><span class="t">${esc(u.nome)}${u.id === App.user.id ? ' (você)' : ''}</span><span class="n">${it.length}</span></div><div class="kcol-total">${fmtMoeda(soma)}${atr ? ` · <b style="color:var(--vermelho)">${atr} atrasado(s)</b>` : ''}${ld ? ` · ${num(ld)} leads` : ''}</div><div class="gcol">
        ${it.slice(0, 60).map(i => { const s = sit(i.d); return `<div class="kcard ${s[0] < 0 ? 'atrasado' : ''}" onclick="${i.c}"><div class="t">${esc(i.t)}</div><div class="m">${esc([i.m, i.e].filter(Boolean).join(' · '))}</div><div class="gpe"><span class="v">${i.v ? fmtMoeda(i.v) : ''}</span><span class="chip ${s[2]}">${s[1]}</span></div></div>`; }).join('') || '<p class="muted">Nada aqui.</p>'}${it.length > 60 ? `<p class="muted">e mais ${it.length - 60}</p>` : ''}</div></div>`;
    }).join('');
    return `<div class="page-head"><h2>👥 Gestão de Pessoas</h2><div class="sub">${g ? 'Uma coluna por pessoa: o que cada um está tocando' : 'O que está com você'}</div></div>
      <div class="filtros">${seg('fp', 'aba', 'pessoas', [['cards', '📈 Oportunidades'], ['planos', '✔ Planos de ação']])}${seg('fp', 'ordem', 'pessoas', [['prazo', '📅 Por prazo'], ['valor', '💰 Por valor']])}${g ? `<select onchange="Gestao.set('fp','resp',this.value,'pessoas')">${opt('', 'Todas as pessoas', f.resp)}${equipe().map(u => opt(u.id, u.nome, f.resp)).join('')}</select>` : ''}</div>
      <div class="cards"><div class="kpi"><div class="label">${f.aba === 'cards' ? 'Oportunidades abertas' : 'Ações em aberto'}</div><div class="valor">${num(tN)}</div></div><div class="kpi"><div class="label">Valor em aberto</div><div class="valor">${fmtMoeda(tV)}</div></div><div class="kpi ${tA ? 'alerta' : ''}"><div class="label">Atrasados</div><div class="valor">${num(tA)}</div></div></div>
      <div class="kanban">${cols}</div>`;
  };

  /* ---------- encaixe no aplicativo ---------- */
  const MINHAS = { leads: G.vLeads, basecli: G.vBase, pessoas: G.vPessoas }, nav0 = App.renderNav, go0 = App.go;
  App.renderNav = function () {
    nav0.call(this);
    const b = (id, ico, t) => `<button class="nav-item" data-r="${id}" onclick="App.go('${id}')"><span>${ico}</span>${t}</button>`;
    document.querySelector('.nav-item[data-r=clientes]').insertAdjacentHTML('afterend', b('leads', '🧲', 'Gestão de Leads') + (gestor() ? b('basecli', '🏢', 'Base de Clientes') : '') + b('pessoas', '👥', 'Gestão de Pessoas'));
  };
  App.go = function (rota) {
    if (!MINHAS[rota] || (rota === 'basecli' && !gestor())) return go0.call(this, MINHAS[rota] ? 'pipeline' : rota);
    this.rota = rota;
    document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.r === rota));
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('view').innerHTML = MINHAS[rota].call(this);
    this.updateAlertas(); window.scrollTo(0, 0);
  };
})();
