/* Gestão: Minha semana ligada ao Calendário, Financeiro só com ganhos e
   Precificação com duas calculadoras. Roda depois do script do painel. */
(function () {
  const el = (id) => document.getElementById(id);
  const dinheiro = (v) => formatarMoeda(Number(v) || 0);
  const curtinho = (v) => (v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : Math.round(v).toLocaleString('pt-BR'));
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  // guarda a tela antiga escondida (o código do painel ainda procura os elementos dela)
  function trocarPainel(id, html) {
    const painel = el(id);
    const antigo = document.createElement('div');
    antigo.className = 'gan-antigo';
    while (painel.firstChild) antigo.appendChild(painel.firstChild);
    const novo = document.createElement('div');
    novo.className = 'gan';
    novo.innerHTML = html;
    painel.append(novo, antigo);
    return antigo;
  }

  // Financeiro e Metas são uma página só: sem as divisórias no topo
  delete CAPA_MENUS.financeiro;
  delete CAPA_MENUS.metas;

  const capaOriginal = window.atualizarCapaPagina;
  window.atualizarCapaPagina = function (aba) {
    capaOriginal(aba);
    const frase = { metas: 'Onde você quer chegar', financeiro: 'Seus ganhos com trabalhos' }[aba];
    if (frase) document.getElementById('pg-capa-sub').textContent = frase;
  };

  /* ================= Minha semana = Calendário ================= */
  const semanaOriginal = window.renderizarHojeDashboard;
  window.renderizarHojeDashboard = function () {
    ligarConteudos();
    semanaOriginal();
    document.querySelectorAll('#dsh-dias [data-dia]').forEach((b) => {
      if (itensMeusConteudosDoDia(b.dataset.dia).length) b.classList.add('tem');
    });
    const conteudos = itensMeusConteudosDoDia(dshDiaSel);
    if (!conteudos.length) return;
    const lista = el('dash-hoje-lista');
    const vazio = lista.querySelector('.texto-vazio');
    if (vazio) vazio.remove();
    conteudos.forEach((c) => {
      const linha = document.createElement('div');
      linha.className = 'dsh-evento';
      linha.innerHTML = '<span class="dsh-ponto"><span></span></span><button type="button" class="dsh-evento-nome"></button><span class="dsh-hora">Conteúdo</span>';
      const nome = linha.querySelector('button');
      nome.textContent = c.titulo;
      nome.addEventListener('click', () => abrirConteudoNoCalendario(c));
      lista.appendChild(linha);
    });
  };
  // os conteúdos agendados precisam estar carregados já na abertura do Dashboard
  function ligarConteudos() {
    if (planejadorAbaCarregada) return;
    planejadorAbaCarregada = true;
    carregarPlanejador().then(() => btCarregar()).then(() => renderizarCalendario()).catch((err) => console.error('Erro ao ligar os conteúdos à semana:', err));
  }

  /* ================= Financeiro: só os ganhos ================= */
  trocarPainel('panel-financeiro', `
    <div class="gan-topo">
      <div class="cal-topo-nav">
        <button type="button" class="cal-btn cal-btn-icon" id="gan-antes" aria-label="Mês anterior">‹</button>
        <span class="cal-mes-label" id="gan-mes"></span>
        <button type="button" class="cal-btn cal-btn-icon" id="gan-depois" aria-label="Próximo mês">›</button>
      </div>
    </div>
    <div class="gan-cards" id="gan-cards"></div>
    <div class="card">
      <div class="gan-topo">
        <h3 class="gan-titulo">A receber</h3>
        <strong class="gan-total" id="gan-receber-total"></strong>
      </div>
      <p class="gan-nota" id="gan-receber-resumo"></p>
      <div class="gan-lista" id="gan-receber"></div>
    </div>
    <div class="card">
      <div class="gan-topo">
        <h3 class="gan-titulo" id="gan-ano-titulo"></h3>
        <div class="gan-legenda"><span><i></i>UGC</span><span><i class="pub"></i>Publicidade</span></div>
      </div>
      <div class="gan-resumos" id="gan-resumos"></div>
      <div class="gan-grafico" id="gan-grafico"></div>
      <div class="gan-meses" id="gan-rotulos"></div>
      <p class="gan-detalhe" id="gan-detalhe" aria-live="polite"></p>
      <table class="gan-anos" id="gan-anos"></table>
    </div>
    <div class="card">
      <h3 class="gan-titulo" id="gan-lista-titulo"></h3>
      <div class="gan-lista" id="gan-lista"></div>
    </div>
    <p class="gan-nota" id="gan-rodape"></p>`);

  const dataDoGanho = (t) => String(t.data_entrega || t.data_prevista_pagamento || t.created_at || '').slice(0, 10);
  const valendo = (t) => t.status !== 'Cancelado' && !t.permuta;
  const trabalhosComGanho = () => ugcTrabalhosCache.filter((t) => valendo(t) && Number(t.valor) > 0);
  const dataBr = (iso) => iso.split('-').reverse().join('/');
  const tipoDe = (t) => (t.tipo_trabalho === 'Publicidade' ? 'Publicidade' : 'UGC');
  const quandoFoi = (t) => (t.data_entrega ? `entrega ${dataBr(t.data_entrega)}`
    : t.data_prevista_pagamento ? `sem data de entrega · pagamento ${dataBr(t.data_prevista_pagamento)}`
    : `sem data de entrega · cadastrado em ${dataBr(dataDoGanho(t))}`);
  function abrirTrabalho(t) { trocarAba('ugc'); trocarSubAbaUGC('trabalhos'); abrirModalTrabalho(t); }
  function linhaTrabalho(t, detalhe, situacao) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'gan-item';
    item.innerHTML = `<b>${escapeHtml(t.marca || 'Sem nome')}</b><strong>${Number(t.valor) > 0 ? dinheiro(t.valor) : 'Sem valor'}</strong>
      <small>${tipoDe(t)} · ${detalhe}</small><small>${situacao}</small>`;
    item.addEventListener('click', () => abrirTrabalho(t));
    return item;
  }

  // tudo o que o UGC/Publi marca como pendente, de qualquer mês
  function renderizarAReceber() {
    const hoje = dataParaISO(new Date());
    const pendentes = ugcTrabalhosCache.filter((t) => valendo(t) && t.status_pagamento !== 'Recebido')
      .sort((a, b) => (a.data_prevista_pagamento || '9999').localeCompare(b.data_prevista_pagamento || '9999'));
    const s = somar(pendentes.filter((t) => Number(t.valor) > 0));
    el('gan-receber-total').innerHTML = dinheiro(s.total);
    el('gan-receber-resumo').innerHTML = pendentes.length
      ? `UGC ${dinheiro(s.ugc)} · Publicidade ${dinheiro(s.pub)} · ${pendentes.length} ${pendentes.length === 1 ? 'trabalho com pagamento pendente' : 'trabalhos com pagamento pendente'}, de todos os meses.`
      : 'Nada pendente. Todos os trabalhos estão marcados como recebidos no UGC/Publicidade.';
    const lista = el('gan-receber');
    lista.innerHTML = '';
    pendentes.forEach((t) => {
      const previsto = t.data_prevista_pagamento;
      const situacao = !previsto ? 'Sem data de pagamento' : previsto < hoje ? `! Atrasado desde ${dataBr(previsto)}` : `Previsto para ${dataBr(previsto)}`;
      lista.appendChild(linhaTrabalho(t, escapeHtml(t.status || ''), situacao));
    });
  }
  function somar(lista) {
    const s = { total: 0, recebido: 0, pendente: 0, ugc: 0, pub: 0, n: lista.length };
    lista.forEach((t) => {
      const v = Number(t.valor);
      s.total += v;
      if (t.status_pagamento === 'Recebido') s.recebido += v; else s.pendente += v;
      if (t.tipo_trabalho === 'Publicidade') s.pub += v; else s.ugc += v;
    });
    return s;
  }
  const doPeriodo = (lista, prefixo) => lista.filter((t) => dataDoGanho(t).startsWith(prefixo));
  const chaveMes = (ano, mes) => `${ano}-${String(mes + 1).padStart(2, '0')}`;
  function comparar(agora, antes, rotulo) {
    if (!antes) return agora ? `Sem ganhos em ${rotulo} para comparar` : `Sem ganhos em ${rotulo}`;
    const p = Math.round(((agora - antes) / antes) * 100);
    if (p === 0) return `Igual a ${rotulo}`;
    return `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}% ${p > 0 ? 'a mais' : 'a menos'} que ${rotulo}`;
  }

  function renderizarGanhos() {
    const todos = trabalhosComGanho();
    const ano = financeiroMesAtual.getFullYear();
    const mes = financeiroMesAtual.getMonth();
    const anterior = new Date(ano, mes - 1, 1);
    const doMes = doPeriodo(todos, chaveMes(ano, mes));
    const doAnterior = doPeriodo(todos, chaveMes(anterior.getFullYear(), anterior.getMonth()));
    el('gan-mes').textContent = `${MESES_LONGOS[mes]} de ${ano}`;

    el('gan-cards').innerHTML = [
      ['UGC', '', (t) => t.tipo_trabalho !== 'Publicidade'],
      ['Publicidade', 'pub', (t) => t.tipo_trabalho === 'Publicidade'],
      ['Geral', 'geral', () => true],
    ].map(([nome, classe, filtro]) => {
      const s = somar(doMes.filter(filtro));
      const a = somar(doAnterior.filter(filtro));
      return `<div class="card gan-tipo ${classe}">
        <span>${nome}</span>
        <strong>${dinheiro(s.total)}</strong>
        <div class="gan-linha"><span>Recebido</span><b>${dinheiro(s.recebido)}</b></div>
        <div class="gan-linha"><span>A receber</span><b>${dinheiro(s.pendente)}</b></div>
        <div class="gan-linha"><span>Trabalhos</span><b>${s.n}</b></div>
        <p class="gan-comparo">${comparar(s.total, a.total, MESES_LONGOS[anterior.getMonth()])}</p>
      </div>`;
    }).join('');

    const meses = MESES.map((_, i) => somar(doPeriodo(todos, chaveMes(ano, i))));
    const doAno = somar(doPeriodo(todos, `${ano}-`));
    const hoje = new Date();
    // ano corrente compara o mesmo pedaço (janeiro até o mês de hoje); ano fechado compara inteiro
    const ate = ano === hoje.getFullYear() ? hoje.getMonth() : 11;
    const faixa = (a) => somar(doPeriodo(todos, `${a}-`).filter((t) => Number(dataDoGanho(t).slice(5, 7)) <= ate + 1)).total;
    const comGanho = meses.filter((m) => m.total > 0);
    const melhor = meses.reduce((m, s, i) => (s.total > meses[m].total ? i : m), 0);
    el('gan-ano-titulo').textContent = `Ganhos de ${ano}`;
    el('gan-resumos').innerHTML = [
      ['Total do ano', dinheiro(doAno.total), comparar(faixa(ano), faixa(ano - 1), ate === 11 ? String(ano - 1) : `jan a ${MESES[ate].toLowerCase()} de ${ano - 1}`)],
      ['Já recebido', dinheiro(doAno.recebido), `A receber: ${dinheiro(doAno.pendente)}`],
      ['Média por mês com ganho', dinheiro(comGanho.length ? doAno.total / comGanho.length : 0), `${comGanho.length} ${comGanho.length === 1 ? 'mês' : 'meses'} com ganho`],
      ['Melhor mês', comGanho.length ? MESES[melhor] : 'Nenhum', comGanho.length ? dinheiro(meses[melhor].total) : ''],
    ].map(([r, v, n]) => `<div class="gan-resumo"><span>${r}</span><strong>${v}</strong><em>${n}</em></div>`).join('');

    const topo = Math.max(1, ...meses.map((m) => m.total));
    const descricao = (m, i) => `${MESES_LONGOS[i]}: ${dinheiro(m.total)} (UGC ${dinheiro(m.ugc)} · Publicidade ${dinheiro(m.pub)})`;
    el('gan-grafico').innerHTML = meses.map((m, i) => `
      <button type="button" class="gan-coluna${i === mes ? ' ativa' : ''}" data-mes="${i}" title="${descricao(m, i)}" aria-label="${descricao(m, i)}">
        ${m.total ? `<span class="gan-valor-topo">${curtinho(m.total)}</span>` : ''}
        ${m.pub ? `<span class="gan-barra pub" style="height:${(m.pub / topo) * 80}%"></span>` : ''}
        ${m.ugc ? `<span class="gan-barra" style="height:${(m.ugc / topo) * 80}%"></span>` : ''}
      </button>`).join('');
    el('gan-rotulos').innerHTML = MESES.map((m, i) => `<span class="${i === mes ? 'ativa' : ''}">${m}</span>`).join('');
    el('gan-detalhe').textContent = descricao(meses[mes], mes);
    el('gan-grafico').querySelectorAll('[data-mes]').forEach((b) => {
      const i = Number(b.dataset.mes);
      b.addEventListener('mouseenter', () => (el('gan-detalhe').textContent = descricao(meses[i], i)));
      b.addEventListener('mouseleave', () => (el('gan-detalhe').textContent = descricao(meses[mes], mes)));
      b.addEventListener('click', () => { financeiroMesAtual = new Date(ano, i, 1); renderizarGanhos(); });
    });

    const anos = [...new Set(todos.map((t) => dataDoGanho(t).slice(0, 4)).filter(Boolean).concat(String(ano), String(ano - 1)))].sort().reverse();
    el('gan-anos').innerHTML = '<thead><tr><th>Ano</th><th>UGC</th><th>Publicidade</th><th>Geral</th></tr></thead><tbody>' + anos.map((a) => {
      const s = somar(doPeriodo(todos, `${a}-`));
      return `<tr><td>${a}</td><td>${dinheiro(s.ugc)}</td><td>${dinheiro(s.pub)}</td><td><b>${dinheiro(s.total)}</b></td></tr>`;
    }).join('') + '</tbody>';

    el('gan-lista-titulo').textContent = `Trabalhos de ${MESES_LONGOS[mes]}`;
    const lista = el('gan-lista');
    lista.innerHTML = doMes.length ? '' : '<p class="texto-vazio">Nenhum ganho neste mês. Os trabalhos com valor no UGC/Publicidade aparecem aqui.</p>';
    [...doMes].sort((a, b) => dataDoGanho(b).localeCompare(dataDoGanho(a))).forEach((t) => {
      lista.appendChild(linhaTrabalho(t, quandoFoi(t), t.status_pagamento === 'Recebido' ? '✓ Recebido' : 'A receber'));
    });
    renderizarAReceber();
    el('gan-rodape').textContent = 'Tudo aqui vem dos trabalhos do UGC/Publicidade. Cada um entra no mês da data de entrega; sem ela, no mês do pagamento previsto ou do cadastro. Permutas e cancelados não contam.';
  }
  window.renderizarFinanceiro = renderizarGanhos;
  el('gan-antes').addEventListener('click', () => { financeiroMesAtual = new Date(financeiroMesAtual.getFullYear(), financeiroMesAtual.getMonth() - 1, 1); renderizarGanhos(); });
  el('gan-depois').addEventListener('click', () => { financeiroMesAtual = new Date(financeiroMesAtual.getFullYear(), financeiroMesAtual.getMonth() + 1, 1); renderizarGanhos(); });

  /* ================= Precificação: duas calculadoras e a tabela ================= */
  const campo = (id, rotulo, extra, dica, classe) => `<div class="gan-campo ${classe || ''}"><label for="gan-${id}">${rotulo}</label>
    <input type="number" inputmode="decimal" min="0" step="any" id="gan-${id}" ${extra}>${dica ? `<small>${dica}</small>` : ''}</div>`;
  const antigoPreco = trocarPainel('panel-calculadora-trabalhos', `
    <div class="gan-abas" role="tablist">
      <button type="button" class="gan-aba ativa ativo" role="tab" data-gan="cobrar">Quanto cobrar</button>
      <button type="button" class="gan-aba" role="tab" data-gan="proposta">Proposta personalizada</button>
      <button type="button" class="gan-aba" role="tab" data-gan="tabela">Tabela de valores</button>
    </div>
    <div data-gan-pagina="cobrar">
      <p class="gan-nota">Está começando ou não sabe quanto cobrar? Preencha os seus números, mesmo que aproximados.</p>
      <div class="gan-calc" style="margin-top:12px">
        <div class="card">
          <h3 class="gan-titulo">Seus números</h3>
          <div class="gan-campos">
            ${campo('fixos', 'Custos fixos mensais (R$)', 'placeholder="0"', 'Internet, assinaturas, MEI, parte do aluguel.', 'inteiro')}
            ${campo('equip', 'Equipamento (R$)', 'placeholder="0"', 'Celular, luz, tripé, microfone.')}
            ${campo('vida', 'Vida útil (meses)', 'value="24"', 'Em quanto tempo pretende trocar.')}
            ${campo('direto', 'Gasto direto por trabalho (R$)', 'placeholder="0"', 'Deslocamento, objetos de cena, música ou imagem paga, taxa de pagamento. Não inclui custo fixo.', 'inteiro')}
            ${campo('renda', 'Renda mensal desejada (R$)', 'placeholder="0"', '')}
            ${campo('cap', 'Trabalhos por mês', 'value="20"', 'Quantos você consegue entregar.')}
            <details class="gan-avancado"><summary>Avançado</summary><div class="gan-campos">
              ${campo('margem', 'Margem (%)', 'value="15"', 'Folga para reinvestir e para imprevistos.')}
              ${campo('imposto', 'Imposto (%)', 'value="0"', 'No MEI é quase zero.')}
            </div></details>
          </div>
          <div class="gan-acoes"><button type="button" class="cal-btn cal-btn-primario" id="gan-salvar">Salvar cálculo</button><span class="gan-nota" id="gan-salvo" aria-live="polite"></span></div>
        </div>
        <div class="card">
          <h3 class="gan-titulo">Seu preço de tabela</h3>
          <div class="gan-preco"><span>Cobre seus custos, sua renda e seu lucro</span><strong id="gan-preco"></strong><span>por trabalho</span></div>
          <p class="gan-nota" id="gan-cobre"></p>
          <h3 class="gan-titulo" style="margin-top:18px">Vale a pena aceitar este trabalho?</h3>
          <div class="gan-campo" style="margin-top:10px"><label for="gan-agenda">Quão cheia está sua agenda? <span id="gan-agenda-n"></span></label>
            <input type="range" class="gan-agenda" id="gan-agenda" min="0" max="100" step="5" value="40"><small id="gan-agenda-texto"></small></div>
          <div class="gan-limites">
            <div class="gan-resumo"><span>Custo direto (nunca abaixo)</span><strong id="gan-piso"></strong></div>
            <div class="gan-resumo"><span>Mínimo para aceitar hoje</span><strong id="gan-minimo"></strong></div>
          </div>
          <div class="gan-regua"><span class="gan-marca" id="gan-marca"></span></div>
          <div class="gan-pontas"><span>custo direto</span><span>mínimo hoje na marca</span><span>preço de tabela</span></div>
          <div class="gan-campos">${campo('oferta', 'Me ofereceram (R$)', 'placeholder="0"', '', 'inteiro')}</div>
          <p class="gan-veredito" id="gan-veredito" aria-live="polite" hidden></p>
        </div>
      </div>
    </div>
    <div data-gan-pagina="proposta" hidden>
      <p class="gan-nota" style="margin-bottom:12px">Os valores de cada serviço vêm da sua Tabela de valores. Escolha os itens, o desconto e copie o resumo para mandar à marca.</p>
      <div id="gan-proposta-lugar"></div>
    </div>
    <div data-gan-pagina="tabela" class="gan-tabela" hidden></div>`);

  const pagina = (nome) => document.querySelector(`#panel-calculadora-trabalhos [data-gan-pagina="${nome}"]`);
  // tabela de valores: os mesmos cartões de antes (arrastar, editar e adicionar continuam)
  const colunas = antigoPreco.querySelector('.ugc-precos-colunas');
  const adicionais = antigoPreco.querySelector('#ugc-precos-lista-adicionais').closest('.card');
  pagina('tabela').append(colunas, adicionais);
  // proposta personalizada: o conteúdo da janela passa a morar na página
  const caixaProposta = document.querySelector('#ugc-modal-proposta-overlay .pl-modal');
  caixaProposta.classList.add('gan-proposta', 'card');
  el('gan-proposta-lugar').appendChild(caixaProposta);

  let propostaPronta = false;
  function prepararProposta() {
    // só recomeça do zero enquanto estiver vazia, para não apagar o que já foi montado
    const montada = propostaPronta && (el('ugc-proposta-marca').value.trim() || ugcPropostaItens.some((i) => i.precoId));
    if (montada) renderizarPropostaItens();
    else abrirModalProposta();
    el('ugc-modal-proposta-overlay').hidden = true;
    propostaPronta = true;
  }
  const precosOriginal = window.renderizarPrecos;
  window.renderizarPrecos = function () { precosOriginal(); prepararProposta(); };

  document.querySelectorAll('.gan-aba').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.gan-aba').forEach((x) => { x.classList.toggle('ativa', x === b); x.classList.toggle('ativo', x === b); x.setAttribute('aria-selected', x === b); });
    ['cobrar', 'proposta', 'tabela'].forEach((n) => (pagina(n).hidden = n !== b.dataset.gan));
    if (b.dataset.gan === 'proposta') prepararProposta();
  }));

  const CAMPOS = ['fixos', 'equip', 'vida', 'direto', 'renda', 'cap', 'margem', 'imposto', 'agenda'];
  const num = (id) => Math.max(0, Number(el('gan-' + id).value) || 0);
  function calcular() {
    const equipamentoMes = num('vida') ? num('equip') / num('vida') : 0;
    const fixo = num('fixos') + equipamentoMes;
    const imposto = Math.min(num('imposto'), 90) / 100;
    const capacidade = Math.max(num('cap'), 1);
    const preenchido = fixo + num('direto') + num('renda') > 0;
    const preco = (num('direto') + (fixo + num('renda')) / capacidade) * (1 + num('margem') / 100) / (1 - imposto);
    const piso = num('direto') / (1 - imposto);
    const agenda = num('agenda') / 100;
    const minimo = piso + (preco - piso) * agenda * agenda;
    el('gan-preco').textContent = preenchido ? dinheiro(preco) : 'R$ 0,00';
    const sobra = preco * (1 - imposto) - num('direto');
    const quantos = fixo > 0 && sobra > 0 ? Math.ceil(fixo / sobra - 1e-9) : 0;
    el('gan-cobre').textContent = !preenchido ? 'Preencha os seus números ao lado para ver o preço.'
      : quantos ? `Com ${quantos} ${quantos === 1 ? 'trabalho' : 'trabalhos'} no mês seus custos fixos já ficam pagos.` : 'Inclua seus custos fixos para saber quantos trabalhos pagam o mês.';
    el('gan-agenda-n').textContent = `${num('agenda')}%`;
    el('gan-agenda-texto').textContent = num('agenda') < 30 ? 'Agenda livre: dá para negociar, sem descer do mínimo.'
      : num('agenda') <= 70 ? 'Agenda equilibrada: comece pelo seu preço de tabela.' : 'Agenda cheia: aceite só perto do preço de tabela.';
    el('gan-piso').textContent = dinheiro(preenchido ? piso : 0);
    el('gan-minimo').textContent = dinheiro(preenchido ? minimo : 0);
    el('gan-marca').style.left = `${preenchido && preco > piso ? ((minimo - piso) / (preco - piso)) * 100 : 0}%`;
    const oferta = num('oferta');
    const veredito = el('gan-veredito');
    veredito.hidden = !oferta || !preenchido;
    veredito.textContent = oferta < piso - 0.005 ? '✕ Não aceite: não paga nem o gasto direto do trabalho.'
      : oferta < minimo - 0.005 ? `! Abaixo do mínimo de hoje. Faça uma contraproposta a partir de ${dinheiro(minimo)}.`
      : oferta < preco - 0.005 ? `~ Dá para aceitar hoje, mas fica ${dinheiro(preco - oferta)} abaixo da sua tabela.`
      : '✓ Pode aceitar: cobre custos, renda e lucro.';
  }
  CAMPOS.concat('oferta').forEach((id) => el('gan-' + id).addEventListener('input', () => { el('gan-salvo').textContent = ''; calcular(); }));

  // o cálculo fica salvo na própria conta (vale no celular e no computador)
  function preencher(salvo) {
    if (!salvo) return;
    CAMPOS.forEach((id) => { if (salvo[id] !== undefined) el('gan-' + id).value = salvo[id]; });
    calcular();
  }
  el('gan-salvar').addEventListener('click', async () => {
    const salvo = {};
    CAMPOS.forEach((id) => (salvo[id] = el('gan-' + id).value));
    el('gan-salvo').textContent = 'Salvando...';
    try {
      const { error } = await Auth.sb.auth.updateUser({ data: { quanto_cobrar: salvo } });
      if (error) throw error;
      el('gan-salvo').textContent = 'Cálculo salvo ✓';
    } catch (err) {
      console.error('Erro ao salvar o cálculo:', err);
      el('gan-salvo').textContent = 'Não deu para salvar. Tente de novo.';
    }
  });
  let calculoCarregado = false;
  async function carregarCalculo() {
    if (calculoCarregado) return;
    calculoCarregado = true;
    try {
      const { data } = await Auth.sb.auth.getUser();
      preencher(data && data.user && data.user.user_metadata && data.user.user_metadata.quanto_cobrar);
    } catch (err) {
      console.error('Erro ao ler o cálculo salvo:', err);
      calculoCarregado = false;
    }
  }
  calcular();

  const trocarAbaOriginal = window.trocarAba;
  window.trocarAba = function (aba) {
    trocarAbaOriginal(aba);
    if (aba === 'financeiro') renderizarGanhos();
    if (aba === 'calculadora-trabalhos') { carregarCalculo(); prepararProposta(); }
  };

  // se o painel abriu antes deste arquivo chegar, alcança o que já está na tela
  if (document.getElementById('painel-body').style.visibility === 'visible') {
    const aberta = document.querySelector('.tab-panel:not([hidden])');
    if (aberta) window.trocarAba(aberta.id.replace('panel-', ''));
    window.renderizarHojeDashboard();
  }
})();
