/* ===== MAPA ===== */

const map = L.map('map', {
  zoomControl: false,
  zoomAnimation: true,
  zoomAnimationThreshold: 4,
  fadeAnimation: true
}).setView([-21.9333, -50.5164], 16);

L.control.zoom({ position: 'topleft' }).addTo(map);

const mapaRuas = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap',
  maxZoom: 19
});

const mapaSatelite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
  maxZoom: 19,
  maxNativeZoom: 17
});

mapaRuas.addTo(map);

L.control.layers(
  {
    'Ruas': mapaRuas,
    'Satélite': mapaSatelite
  },
  null,
  { position: 'bottomleft' }
).addTo(map);


/* ===== ESTILOS ===== */

const estiloPadrao = {
  color: '#0b3c8a',
  weight: 2,
  fillOpacity: 0
};

const estiloCensitario = {
  color: '#d97706',
  weight: 5,
  fillOpacity: 0
};

const ZOOM_ROTULOS_QUARTEIROES = 16;
const ZOOM_ROTULOS_CENSITARIO = 15;


/* ===== CAMADAS ===== */

let camadaQuarteiroes;
let camadaCensitaria;

const quarteiroesPorId = new Map();

const grupoRotulos = L.layerGroup().addTo(map);
const grupoRotulosCensitario = L.layerGroup().addTo(map);


/* ===== QUARTEIRÕES ===== */

fetch('quarteiroes.geojson')
  .then(r => r.json())
  .then(data => {
    camadaQuarteiroes = L.geoJSON(data, {
      style: estiloPadrao,
      onEachFeature: (feature, layer) => {
        const id = String(feature.properties.id);
        const centro = layer.getBounds().getCenter();

        quarteiroesPorId.set(id, layer);

        layer.on('click', e => handleClickQuarteirao(id, layer, e));

        const rotulo = L.marker(centro, {
          interactive: false,
          icon: L.divIcon({
            className: 'rotulo-quarteirao',
            html: id
          })
        });

        grupoRotulos.addLayer(rotulo);
      }
    }).addTo(map);

    renderizarCamadasAgentes();
    atualizarVisibilidadeRotulos();
  });


/* ===== SETOR CENSITÁRIO ===== */

fetch('censitario.geojson')
  .then(r => r.json())
  .then(data => {
    camadaCensitaria = L.geoJSON(data, {
      style: estiloCensitario,
      onEachFeature: (feature, layer) => {
        if (!feature.properties.CD_GEOCODI) return;

        const codigo = String(feature.properties.CD_GEOCODI).slice(-3);
        const centro = layer.getBounds().getCenter();

        const rotulo = L.marker(centro, {
          interactive: false,
          icon: L.divIcon({
            className: 'rotulo-censitario',
            html: codigo
          })
        });

        grupoRotulosCensitario.addLayer(rotulo);
      }
    }).addTo(map);

    camadaQuarteiroes?.bringToFront();
  });


/* ===== RÓTULOS POR ZOOM ===== */

function atualizarVisibilidadeRotulos() {
  const zoom = map.getZoom();

  zoom >= ZOOM_ROTULOS_QUARTEIROES && map.hasLayer(camadaQuarteiroes)
    ? map.addLayer(grupoRotulos)
    : map.removeLayer(grupoRotulos);

  zoom >= ZOOM_ROTULOS_CENSITARIO && map.hasLayer(camadaCensitaria)
    ? map.addLayer(grupoRotulosCensitario)
    : map.removeLayer(grupoRotulosCensitario);
}

map.on('zoomend', atualizarVisibilidadeRotulos);


/* ===== BUSCA ===== */

let camadaDestaque = null;
let timeoutDestaque = null;

function destacarPoligono(layer, tipo) {
  if (camadaDestaque) {
    map.removeLayer(camadaDestaque);
    camadaDestaque = null;
  }
  if (timeoutDestaque) {
    clearTimeout(timeoutDestaque);
    timeoutDestaque = null;
  }

  const estiloDestaque = tipo === 'censitario'
    ? { color: '#fbbf24', weight: 8, opacity: 1, fillOpacity: 0, className: 'destaque-borda destaque-censitario' }
    : { color: '#38bdf8', weight: 5, opacity: 1, fillOpacity: 0, className: 'destaque-borda destaque-quarteirao' };

  camadaDestaque = L.geoJSON(layer.feature, {
    interactive: false,
    style: estiloDestaque
  }).addTo(map);

  timeoutDestaque = setTimeout(() => {
    if (camadaDestaque) {
      map.removeLayer(camadaDestaque);
      camadaDestaque = null;
    }
    timeoutDestaque = null;
  }, 1850);
}

function focarPoligono(layer, maxZoom, tipo) {
  map.fitBounds(layer.getBounds(), {
    padding: [50, 50],
    maxZoom,
    animate: true,
    duration: 1.0,
    easeLinearity: 0.2
  });
  destacarPoligono(layer, tipo);
}

function recolherTecladoMobile() {
  const isMobile = window.matchMedia('(max-width: 600px), (pointer: coarse)').matches;
  if (isMobile) {
    document.getElementById('busca').blur();
  }
}

function buscar() {
  const tipo = document.querySelector('input[name="tipo-busca"]:checked').value;
  tipo === 'quarteirao' ? buscarQuarteirao() : buscarCensitario();
  recolherTecladoMobile();
}

function buscarQuarteirao() {
  const valor = document.getElementById('busca').value.trim();
  if (!/^\d+$/.test(valor)) return erroBusca('Digite apenas números');

  let encontrado = false;

  camadaQuarteiroes.eachLayer(layer => {
    if (layer.feature.properties.id == valor) {
      focarPoligono(layer, 18, 'quarteirao');
      encontrado = true;
    }
  });

  if (!encontrado) erroBusca('Quarteirão não encontrado');
}

function buscarCensitario() {
  const valor = document.getElementById('busca').value.trim();
  if (!/^\d+$/.test(valor)) return erroBusca('Digite apenas números');

  const valorNormalizado = valor.replace(/^0+/, '').padStart(3, '0');
  let encontrado = false;

  camadaCensitaria.eachLayer(layer => {
    if (!layer.feature?.properties?.CD_GEOCODI) return;
    const codigo = String(layer.feature.properties.CD_GEOCODI).slice(-3);
    if (codigo === valorNormalizado) {
      focarPoligono(layer, 17, 'censitario');
      encontrado = true;
    }
  });

  if (!encontrado) erroBusca('Setor censitário não encontrado');
}


/* ===== INPUT ===== */

document.getElementById('busca').addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.keyCode === 13) {
    e.preventDefault();
    buscar();
  }
});

document.getElementById('busca').addEventListener('input', e => {
  e.target.value = e.target.value.replace(/\D/g, '');
});


/* ===== LOCALIZAÇÃO (btn-localizacao) ===== */

let marcadorLocalizacao = null;

function minhaLocalizacao() {
  map.locate({
    setView: true,
    maxZoom: 18,
    enableHighAccuracy: true
  });
}

map.on('locationfound', e => {
  if (marcadorLocalizacao) map.removeLayer(marcadorLocalizacao);

  marcadorLocalizacao = L.circleMarker(e.latlng, {
    radius: 8,
    color: '#2563eb',
    fillColor: '#3b82f6',
    fillOpacity: 1
  }).addTo(map);
});

map.on('locationerror', () => {
  mostrarToast('Não foi possível obter sua localização');
});


/* ===== MENU ===== */

function toggleMenu() {
  const menu = document.getElementById('menu-opcoes');
  const botao = document.querySelector('.btn-opcoes');
  const aberto = !menu.classList.toggle('hidden');
  botao.classList.toggle('ativo', aberto);

  if (aberto && window.innerWidth <= 600) {
    fecharMenuAgentes();
  }
}

function toggleQuarteiroes() {
  const chk = document.getElementById('chk-quarteiroes');
  if (chk.checked) {
    map.addLayer(camadaQuarteiroes);
    camadaQuarteiroes.bringToFront();
  } else {
    map.removeLayer(camadaQuarteiroes);
  }
  atualizarVisibilidadeRotulos();
}

function toggleCensitario() {
  const chk = document.getElementById('chk-censitario');
  chk.checked ? map.addLayer(camadaCensitaria) : map.removeLayer(camadaCensitaria);
  atualizarVisibilidadeRotulos();
}


/* ===== TOAST ===== */

function mostrarToast(msg) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('mostrar');
  setTimeout(() => toast.classList.remove('mostrar'), 2000);
}

function erroBusca(msg) {
  mostrarToast(msg);
  const input = document.getElementById('busca');
  input.classList.add('erro');
  setTimeout(() => input.classList.remove('erro'), 1500);
}


/* ===== DISTRIBUIÇÃO DE QUADRAS POR AGENTE ===== */

const STORAGE_KEY_AGENTES = 'mapa_quarteiroes_agentes_v1';
const CORES_AGENTES = [
  '#ef4444', '#22c55e', '#3b82f6', '#a855f7',
  '#f97316', '#ec4899', '#14b8a6', '#eab308'
];

let agentes = carregarAgentes();
const camadasAgentes = new Map();
let camadaPreviewAgente = null;
let agenteEditandoId = null;
let confirmandoExclusaoId = null;
let confirmandoExclusaoTodos = false;
let modoSelecaoMapa = false;

function carregarAgentes() {
  try {
    const bruto = localStorage.getItem(STORAGE_KEY_AGENTES);
    if (!bruto) return [];
    const parsed = JSON.parse(bruto);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(a => a && typeof a.nome === 'string')
      .map(a => ({
        id: String(a.id || gerarIdAgente()),
        nome: a.nome.trim(),
        cor: /^#[0-9a-fA-F]{6}$/.test(a.cor) ? a.cor : CORES_AGENTES[0],
        quadras: Array.isArray(a.quadras) ? a.quadras.map(String) : [],
        visivel: a.visivel !== false
      }));
  } catch {
    return [];
  }
}

function salvarAgentesStorage() {
  try {
    localStorage.setItem(STORAGE_KEY_AGENTES, JSON.stringify(agentes));
  } catch {
    mostrarToast('Não foi possível salvar no navegador');
  }
}

function gerarIdAgente() {
  return 'ag_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizarNumeroQuadra(token) {
  if (!/^\d+$/.test(token)) return null;
  const num = parseInt(token, 10);
  return num > 0 ? String(num) : token;
}

function parsearQuadras(texto) {
  const resultado = [];
  const vistos = new Set();
  const partes = String(texto || '')
    .split(/[\s,;\/]+/)
    .map(p => p.trim())
    .filter(Boolean);

  const adicionar = id => {
    if (id && !vistos.has(id)) {
      vistos.add(id);
      resultado.push(id);
    }
  };

  for (const parte of partes) {
    const intervalo = parte.match(/^(\d+)\s*(?:-|\.\.)\s*(\d+)$/);
    if (intervalo) {
      const inicio = parseInt(intervalo[1], 10);
      const fim = parseInt(intervalo[2], 10);
      if (inicio <= fim && fim - inicio <= 500) {
        for (let n = inicio; n <= fim; n++) {
          adicionar(String(n));
        }
        continue;
      }
    }

    const normalizado = normalizarNumeroQuadra(parte);
    if (normalizado) adicionar(normalizado);
  }

  return resultado;
}

function analisarQuadras(lista, ignorarAgenteId = null) {
  const validas = [];
  const naoEncontradas = [];
  const conflitos = [];
  const mapaCarregado = quarteiroesPorId.size > 0;

  for (const id of lista) {
    if (mapaCarregado && !quarteiroesPorId.has(id)) {
      naoEncontradas.push(id);
    } else {
      validas.push(id);
    }

    const outros = agentes
      .filter(a => a.id !== ignorarAgenteId && a.quadras.includes(id))
      .map(a => a.nome);

    if (outros.length > 0) {
      conflitos.push({ id, agentes: outros });
    }
  }

  return { validas, naoEncontradas, conflitos };
}

function formatarResumoQuadras(quadras) {
  if (!quadras.length) return 'Nenhuma quadra';
  const limite = 10;
  const trecho = quadras.slice(0, limite).join(', ');
  const restante = quadras.length > limite ? ` (+${quadras.length - limite})` : '';
  const rotulo = quadras.length === 1 ? '1 quadra' : `${quadras.length} quadras`;
  return `${rotulo}: ${trecho}${restante}`;
}

function criarCamadaPoligonos(quadras, cor, extraEstilo = {}) {
  const features = quadras
    .map(id => quarteiroesPorId.get(id)?.feature)
    .filter(Boolean);

  if (features.length === 0) return null;

  return L.geoJSON(
    { type: 'FeatureCollection', features },
    {
      interactive: false,
      style: {
        color: cor,
        fillColor: cor,
        weight: 3,
        opacity: 0.95,
        fillOpacity: 0.32,
        ...extraEstilo
      }
    }
  );
}

function renderizarCamadasAgentes() {
  camadasAgentes.forEach(layer => map.removeLayer(layer));
  camadasAgentes.clear();

  if (quarteiroesPorId.size === 0) return;

  const emEdicao = !document.getElementById('agentes-form-view').classList.contains('hidden');

  for (const agente of agentes) {
    if (!agente.visivel) continue;
    if (emEdicao && agenteEditandoId === agente.id) continue;

    const camada = criarCamadaPoligonos(agente.quadras, agente.cor);
    if (camada) {
      camada.addTo(map);
      camadasAgentes.set(agente.id, camada);
    }
  }

  if (camadaQuarteiroes && map.hasLayer(camadaQuarteiroes)) {
    camadaQuarteiroes.bringToFront();
  }
  if (camadaDestaque) {
    camadaDestaque.bringToFront();
  }
}

function limparPreviewAgente() {
  if (camadaPreviewAgente) {
    map.removeLayer(camadaPreviewAgente);
    camadaPreviewAgente = null;
  }
}

function atualizarPreviewFormAgente() {
  limparPreviewAgente();

  const texto = document.getElementById('agente-quadras').value;
  const cor = document.getElementById('agente-cor').value;
  const quadras = parsearQuadras(texto);
  const { validas, naoEncontradas, conflitos } = analisarQuadras(quadras, agenteEditandoId);

  if (quarteiroesPorId.size > 0 && validas.length > 0) {
    camadaPreviewAgente = criarCamadaPoligonos(validas, cor, {
      weight: 4,
      fillOpacity: 0.4
    });
    if (camadaPreviewAgente) {
      camadaPreviewAgente.addTo(map);
    }
    if (camadaQuarteiroes && map.hasLayer(camadaQuarteiroes)) {
      camadaQuarteiroes.bringToFront();
    }
  }

  const feedbackEl = document.getElementById('agente-form-feedback');
  const partes = [];

  if (quadras.length === 0) {
    partes.push('Informe os números ou clique nas quadras no mapa.');
  } else {
    const qtd = validas.length;
    partes.push(qtd === 1 ? '1 quadra válida selecionada.' : `${qtd} quadras válidas selecionadas.`);
  }

  if (naoEncontradas.length > 0) {
    partes.push(`<span class="aviso">Não encontradas: ${escaparHtml(naoEncontradas.join(', '))}</span>`);
  }

  if (conflitos.length > 0) {
    const resumoConflitos = conflitos
      .slice(0, 4)
      .map(c => `${c.id} (${c.agentes.join(', ')})`)
      .join('; ');
    const extra = conflitos.length > 4 ? ` e +${conflitos.length - 4}` : '';
    partes.push(`<span class="aviso">Já atribuída(s): ${escaparHtml(resumoConflitos + extra)}</span>`);
  }

  feedbackEl.innerHTML = partes.join(' ');
}

function renderizarListaAgentes() {
  const container = document.getElementById('lista-agentes');
  const rodape = document.getElementById('agentes-acoes-rodape');

  if (agentes.length === 0) {
    confirmandoExclusaoTodos = false;
    container.innerHTML = '<div class="agentes-vazio">Nenhum agente cadastrado. Clique em "+ Adicionar agente" para organizar as quadras.</div>';
    if (rodape) {
      rodape.classList.add('hidden');
      rodape.innerHTML = '';
    }
    return;
  }

  container.innerHTML = agentes.map(agente => {
    const naoEncontradas = quarteiroesPorId.size > 0
      ? agente.quadras.filter(q => !quarteiroesPorId.has(q))
      : [];

    const acoesHtml = confirmandoExclusaoId === agente.id
      ? `
        <button type="button" class="btn-icone excluir" onclick="confirmarExclusaoAgente('${agente.id}')" title="Confirmar exclusão">✓</button>
        <button type="button" class="btn-icone" onclick="cancelarExclusaoAgente()" title="Cancelar">✕</button>
      `
      : `
        <button type="button" class="btn-icone" onclick="focarAgente('${agente.id}')" title="Centralizar no mapa">🎯</button>
        <button type="button" class="btn-icone" onclick="editarAgente('${agente.id}')" title="Editar">✏️</button>
        <button type="button" class="btn-icone excluir" onclick="solicitarExclusaoAgente('${agente.id}')" title="Excluir">🗑️</button>
      `;

    return `
      <div class="agente-item">
        <label class="agente-item-main">
          <input type="checkbox" ${agente.visivel ? 'checked' : ''} onchange="toggleVisibilidadeAgente('${agente.id}')" />
          <span class="agente-cor-badge" style="background:${escaparHtml(agente.cor)}"></span>
          <span class="agente-info">
            <span class="agente-nome" style="display:block">${escaparHtml(agente.nome)}</span>
            <span class="agente-resumo" style="display:block" title="${escaparHtml(agente.quadras.join(', '))}">${escaparHtml(formatarResumoQuadras(agente.quadras))}</span>
            ${naoEncontradas.length ? `<span class="agente-aviso" style="display:block">Não encontradas: ${escaparHtml(naoEncontradas.join(', '))}</span>` : ''}
          </span>
        </label>
        <div class="agente-item-acoes">
          ${acoesHtml}
        </div>
      </div>
    `;
  }).join('');

  if (rodape) {
    rodape.classList.remove('hidden');
    if (confirmandoExclusaoTodos) {
      const texto = agentes.length === 1
        ? 'Excluir todos os agentes (1)?'
        : `Excluir todos os ${agentes.length} agentes?`;
      rodape.innerHTML = `
        <div class="agentes-confirmacao-todos">
          <div class="agentes-confirmacao-todos-texto">${texto}</div>
          <div class="agentes-confirmacao-todos-acoes">
            <button type="button" class="btn-secundario" onclick="cancelarExclusaoTodosAgentes()">Cancelar</button>
            <button type="button" class="btn-perigo" onclick="confirmarExclusaoTodosAgentes()">Excluir todos</button>
          </div>
        </div>
      `;
    } else {
      rodape.innerHTML = `
        <button type="button" class="btn-perigo-outline btn-full" onclick="solicitarExclusaoTodosAgentes()">Excluir todos os agentes</button>
      `;
    }
  }
}

function toggleMenuAgentes() {
  const menu = document.getElementById('menu-agentes');
  const botao = document.querySelector('.btn-agentes');
  const aberto = !menu.classList.toggle('hidden');
  botao.classList.toggle('ativo', aberto);

  if (aberto) {
    if (window.innerWidth <= 600) {
      const menuOpcoes = document.getElementById('menu-opcoes');
      if (!menuOpcoes.classList.contains('hidden')) toggleMenu();
    }
    renderizarListaAgentes();
  } else {
    fecharFormAgente();
  }
}

function fecharMenuAgentes() {
  const menu = document.getElementById('menu-agentes');
  const botao = document.querySelector('.btn-agentes');
  if (!menu.classList.contains('hidden')) {
    menu.classList.add('hidden');
    botao.classList.remove('ativo');
  }
  fecharFormAgente();
}

function escolherCorInicial() {
  const usadas = new Set(agentes.map(a => a.cor.toLowerCase()));
  return CORES_AGENTES.find(c => !usadas.has(c.toLowerCase())) || CORES_AGENTES[agentes.length % CORES_AGENTES.length];
}

function renderizarCoresRapidas(corAtual) {
  const container = document.getElementById('cores-rapidas');
  container.innerHTML = CORES_AGENTES.map(cor => {
    const selecionada = cor.toLowerCase() === String(corAtual).toLowerCase() ? 'selecionada' : '';
    return `<button type="button" class="cor-swatch ${selecionada}" style="background:${cor}" onclick="selecionarCorRapida('${cor}')" title="${cor}" aria-label="Cor ${cor}"></button>`;
  }).join('');
}

function selecionarCorRapida(cor) {
  document.getElementById('agente-cor').value = cor;
  renderizarCoresRapidas(cor);
  atualizarPreviewFormAgente();
}

function abrirFormAgente(agenteId = null) {
  confirmandoExclusaoId = null;
  confirmandoExclusaoTodos = false;
  agenteEditandoId = agenteId;

  const listaView = document.getElementById('agentes-lista-view');
  const formView = document.getElementById('agentes-form-view');
  const titulo = document.getElementById('agentes-titulo');
  const inputNome = document.getElementById('agente-nome');
  const inputCor = document.getElementById('agente-cor');
  const inputQuadras = document.getElementById('agente-quadras');

  if (agenteId) {
    const agente = agentes.find(a => a.id === agenteId);
    if (!agente) return;
    titulo.textContent = 'Editar agente';
    inputNome.value = agente.nome;
    inputCor.value = agente.cor;
    inputQuadras.value = agente.quadras.join(', ');
  } else {
    titulo.textContent = 'Novo agente';
    inputNome.value = '';
    inputCor.value = escolherCorInicial();
    inputQuadras.value = '';
  }

  renderizarCoresRapidas(inputCor.value);
  listaView.classList.add('hidden');
  formView.classList.remove('hidden');

  setSelecaoMapa(true);
  renderizarCamadasAgentes();
  atualizarPreviewFormAgente();
  inputNome.focus();
}

function fecharFormAgente() {
  agenteEditandoId = null;
  confirmandoExclusaoTodos = false;
  setSelecaoMapa(false);
  limparPreviewAgente();

  document.getElementById('agentes-titulo').textContent = 'Distribuição por agente';
  document.getElementById('agentes-form-view').classList.add('hidden');
  document.getElementById('agentes-lista-view').classList.remove('hidden');

  renderizarCamadasAgentes();
  renderizarListaAgentes();
}

function setSelecaoMapa(ativo) {
  modoSelecaoMapa = Boolean(ativo);
  const btn = document.getElementById('btn-selecionar-mapa');
  const mapEl = document.getElementById('map');

  if (btn) {
    btn.classList.toggle('ativo', modoSelecaoMapa);
    btn.textContent = modoSelecaoMapa ? 'Selecionando no mapa ✓' : 'Selecionar no mapa';
  }
  if (mapEl) {
    mapEl.classList.toggle('modo-selecao-quadras', modoSelecaoMapa);
  }
}

function toggleSelecaoMapa() {
  setSelecaoMapa(!modoSelecaoMapa);
}

function salvarAgente(event) {
  event.preventDefault();

  const nome = document.getElementById('agente-nome').value.trim();
  const cor = document.getElementById('agente-cor').value;
  const quadras = parsearQuadras(document.getElementById('agente-quadras').value);

  if (!nome) {
    mostrarToast('Informe o nome do agente');
    return;
  }

  if (quadras.length === 0) {
    mostrarToast('Adicione pelo menos uma quadra');
    return;
  }

  if (agenteEditandoId) {
    const idx = agentes.findIndex(a => a.id === agenteEditandoId);
    if (idx !== -1) {
      agentes[idx] = {
        ...agentes[idx],
        nome,
        cor,
        quadras,
        visivel: true
      };
    }
    mostrarToast('Agente atualizado');
  } else {
    agentes.push({
      id: gerarIdAgente(),
      nome,
      cor,
      quadras,
      visivel: true
    });
    mostrarToast('Agente adicionado');
  }

  salvarAgentesStorage();
  fecharFormAgente();
}

function editarAgente(id) {
  abrirFormAgente(id);
}

function toggleVisibilidadeAgente(id) {
  const agente = agentes.find(a => a.id === id);
  if (!agente) return;
  agente.visivel = !agente.visivel;
  salvarAgentesStorage();
  renderizarCamadasAgentes();
}

function focarAgente(id) {
  const agente = agentes.find(a => a.id === id);
  if (!agente) return;

  if (!agente.visivel) {
    agente.visivel = true;
    salvarAgentesStorage();
    renderizarCamadasAgentes();
    renderizarListaAgentes();
  }

  const camada = camadasAgentes.get(id);
  if (camada && camada.getBounds().isValid()) {
    map.fitBounds(camada.getBounds(), {
      padding: [50, 50],
      maxZoom: 18,
      animate: true
    });
  } else {
    mostrarToast('Nenhuma quadra válida para centralizar');
  }
}

function solicitarExclusaoAgente(id) {
  confirmandoExclusaoTodos = false;
  confirmandoExclusaoId = id;
  renderizarListaAgentes();
}

function cancelarExclusaoAgente() {
  confirmandoExclusaoId = null;
  renderizarListaAgentes();
}

function confirmarExclusaoAgente(id) {
  agentes = agentes.filter(a => a.id !== id);
  confirmandoExclusaoId = null;
  confirmandoExclusaoTodos = false;
  salvarAgentesStorage();
  renderizarCamadasAgentes();
  renderizarListaAgentes();
  mostrarToast('Agente removido');
}

function solicitarExclusaoTodosAgentes() {
  if (agentes.length === 0) return;
  confirmandoExclusaoId = null;
  confirmandoExclusaoTodos = true;
  renderizarListaAgentes();
}

function cancelarExclusaoTodosAgentes() {
  confirmandoExclusaoTodos = false;
  renderizarListaAgentes();
}

function confirmarExclusaoTodosAgentes() {
  agentes = [];
  confirmandoExclusaoId = null;
  confirmandoExclusaoTodos = false;
  map.closePopup();
  salvarAgentesStorage();
  renderizarCamadasAgentes();
  renderizarListaAgentes();
  mostrarToast('Todos os agentes foram removidos');
}

function handleClickQuarteirao(id, layer, e) {
  const formAberto = !document.getElementById('agentes-form-view').classList.contains('hidden');

  if (modoSelecaoMapa && formAberto) {
    if (e) L.DomEvent.stopPropagation(e);
    const inputQuadras = document.getElementById('agente-quadras');
    const atuais = parsearQuadras(inputQuadras.value);
    const idx = atuais.indexOf(id);

    if (idx === -1) {
      atuais.push(id);
    } else {
      atuais.splice(idx, 1);
    }

    inputQuadras.value = atuais.join(', ');
    atualizarPreviewFormAgente();
    return;
  }

  const responsaveis = agentes.filter(a => a.visivel && a.quadras.includes(id));
  if (responsaveis.length > 0) {
    const itens = responsaveis
      .map(a => `<div style="display:flex;align-items:center;gap:6px;margin-top:2px;"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${escaparHtml(a.cor)};"></span><span>${escaparHtml(a.nome)}</span></div>`)
      .join('');
    L.popup()
      .setLatLng(e ? e.latlng : layer.getBounds().getCenter())
      .setContent(`<strong>Quadra ${escaparHtml(id)}</strong>${itens}`)
      .openOn(map);
  }
}

document.getElementById('agente-cor').addEventListener('input', e => {
  renderizarCoresRapidas(e.target.value);
  atualizarPreviewFormAgente();
});

document.getElementById('agente-quadras').addEventListener('input', atualizarPreviewFormAgente);

document.querySelectorAll('.btn-agentes, .btn-localizacao').forEach(btn => {
  btn.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      btn.click();
    }
  });
});

renderizarListaAgentes();
