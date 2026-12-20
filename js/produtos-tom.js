/* ============================================================
   CRM Tom Mittos 6.1 — Gestão de Produtos (19/12/2026)
   Wagner: "muitas coisas precisarão ser alimentadas no CRM do Tom e do Léo.
   Aí você separa o que seria deles e a gente atualiza lá."

   A tela é a mesma do CRM HES (js/produtos.js, cópia fiel). Este arquivo só
   faz a ponte: diz quem é o usuário, de onde vem o arquivo e encaixa a tela
   no menu. Tem de carregar ANTES do produtos.js.

   Os dados: a carteira do Tom, lida do Easy pelo robô do CRM HES, fica num
   arquivo privado que só abre por link. O link mora no documento
   config/produtos do banco deste CRM (campos "todas" e "hidraulica"), nunca
   no código. Quem vê: gerente e diretoria. Vendedor não vê.
   ============================================================ */
(function () {
  let rotaProdutos = null;
  const papelDe = u => !u ? '' : u.papel === 'diretor' ? 'diretor' : u.papel === 'gerente' ? 'gerente' : 'vendedor';
  window.HES = {
    session: { get user() { const u = App.user || {}; return { username: u.id || '', nome: u.nome || '', role: papelDe(App.user) }; } },
    ehAdmin: () => papelDe(App.user) === 'diretor',
    /* a regra do sócio é a mesma do CRM HES: só a empresa dele entra no arquivo que ele abre */
    SOCIO_EMPRESA: { eden: 'Hidráulica Engenharia' },
    router: { reg(nome, fn) { if (nome === 'produtos') rotaProdutos = fn; }, ir() { App.go('pipeline'); } },
    api: {
      async produtos(nome) {
        const d = await Store.fs.doc('config/produtos').get(), cfg = d.exists ? d.data() : {};
        const u = cfg[nome === 'hidraulica' ? 'hidraulica' : 'todas'];
        if (!u) throw new Error('sem o link dos produtos');
        const r = await fetch(u, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const blob = await r.blob(), b = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        return JSON.parse(b[0] === 0x1f && b[1] === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await blob.text());
      }
    }
  };

  /* encaixe no aplicativo, por cima do que o gestao.js já encaixou */
  const nav0 = App.renderNav, go0 = App.go, refresh0 = App.refresh;
  App.renderNav = function () {
    nav0.call(this);
    const ref = document.querySelector('.nav-item[data-r=pessoas]');
    if (ref && HES.podeProdutos()) ref.insertAdjacentHTML('afterend', '<button class="nav-item" data-r="produtos" onclick="App.go(\'produtos\')"><span>📦</span>Gestão de Produtos</button>');
  };
  App.go = function (rota) {
    if (rota !== 'produtos') return go0.call(this, rota);
    if (!rotaProdutos || !HES.podeProdutos()) return go0.call(this, 'pipeline');
    this.rota = 'produtos';
    document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.r === 'produtos'));
    document.getElementById('sidebar').classList.remove('open');
    const v = document.getElementById('view');
    v.innerHTML = '<div class="page-head"><h2>📦 Gestão de Produtos</h2><div class="sub">O que foi cotado, vendido, perdido e ficou em aberto, por produto, com o estoque do dia</div></div>';
    v.appendChild(rotaProdutos());
    this.updateAlertas(); window.scrollTo(0, 0);
  };
  /* os dados desta tela não vêm da nuvem do CRM: quando chega novidade de outra tela,
     não redesenhar, senão a pessoa perde o filtro e o produto que estava aberto */
  App.refresh = function () {
    if (this.user && this.rota === 'produtos' && document.querySelector('#view .gp')) { this.pintarAvatar(); return; }
    return refresh0.call(this);
  };
})();
