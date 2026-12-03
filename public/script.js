/**
 * Alterna entre as seções da Dashboard e carrega os dados necessários
 */
function mostrarSecao(secaoId) {
    document.querySelectorAll('.secao').forEach(s => s.style.display = 'none');
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const secaoAtiva = document.getElementById(secaoId);
    if (secaoAtiva) secaoAtiva.style.display = 'block';

    // Destaca o item ativo no menu
    const mapa = { usuarios: 0, cursos: 1, coordenadores: 2, regras: 3, relatorios: 4, notificacoes: 5 };
    const navItems = document.querySelectorAll('.nav-item');
    if (mapa[secaoId] !== undefined) navItems[mapa[secaoId]].classList.add('active');

    // Carrega dados da seção
    if (secaoId === 'usuarios') carregarUsuarios();
    if (secaoId === 'cursos') carregarCursos();
    if (secaoId === 'coordenadores') carregarCoords();
    if (secaoId === 'regras') carregarRegras();
    if (secaoId === 'relatorios') {
    carregarRelatorios();
    carregarDadosDSAdmin();
}
    if (secaoId === 'notificacoes') carregarNotificacoes();
}

// =============================
// FUNÇÕES DE APOIO
// =============================

/**
 * Preenche menus de seleção (select) com os cursos existentes no banco
 */
async function atualizarSelectCursos(idSelect) {
    const select = document.getElementById(idSelect);
    try {
        const res = await fetch("/cursos");
        if (!res.ok) throw new Error("Falha ao buscar cursos");
        
        const cursos = await res.json();
        select.innerHTML = '<option value="">Selecione o Curso...</option>';
        
        cursos.forEach(c => {
            const option = document.createElement("option");
            option.value = c.id; // Vincula o ID do banco ao valor da opção
            option.textContent = c.nome;
            select.appendChild(option);
        });
    } catch (erro) {
        console.error("Erro ao carregar lista de cursos:", erro);
    }
}

// =============================
// GESTÃO DE CURSOS
// =============================

let _todosCursos = [];

async function carregarCursos() {
    const tabela = document.getElementById("listaCursos");
    try {
        const res = await fetch("/cursos");
        _todosCursos = await res.json();
        renderizarCursos(_todosCursos);
    } catch (erro) {
        tabela.innerHTML = "<tr><td colspan='4'>Erro ao carregar cursos.</td></tr>";
    }
}

function renderizarCursos(lista) {
    const tabela = document.getElementById("listaCursos");
    if (!lista.length) {
        tabela.innerHTML = "<tr><td colspan='4' style='text-align:center;color:var(--text-light);'>Nenhum curso encontrado.</td></tr>";
        return;
    }
    tabela.innerHTML = lista.map(c => `
        <tr>
            <td><span style="color:var(--text-light);font-size:13px;font-weight:700;">${String(c.id).padStart(3,'0')}</span></td>
            <td><strong>${c.nome}</strong></td>
            <td><span class="badge badge-horas">${c.carga}h</span></td>
            <td>
                <div class="action-buttons">
                    <button class="btn-icon edit"   title="Editar"  onclick="editarCurso('${c.id}','${c.nome}',${c.carga})">✎</button>
                    <button class="btn-icon delete" title="Excluir" onclick="excluirCurso('${c.id}')">🗑</button>
                </div>
            </td>
        </tr>`).join('');
}

function filtrarListaCursos() {
    const codigo = (document.getElementById('filtroCursoCodigo')?.value || '').toLowerCase();
    const nome   = (document.getElementById('filtroCursoNome')?.value  || '').toLowerCase();
    const busca  = (document.getElementById('filtroCursoBusca')?.value || '').toLowerCase();

    const filtrado = _todosCursos.filter(c => {
        const codigoFormatado = String(c.id).padStart(3, '0').toLowerCase();
        const nomeFormatado   = c.nome.toLowerCase();

        const passaCodigo = !codigo || codigoFormatado.includes(codigo);
        const passaNome   = !nome   || nomeFormatado.includes(nome);
        const passaBusca  = !busca  || codigoFormatado.includes(busca) || nomeFormatado.includes(busca);

        return passaCodigo && passaNome && passaBusca;
    });

    renderizarCursos(filtrado);
}

function editarCurso(id, nomeAtual, cargaAtual) {
    const novoNome  = prompt('Nome do curso:', nomeAtual);
    if (novoNome === null) return;
    const novaCarga = prompt('Carga horária:', cargaAtual);
    if (novaCarga === null) return;

    fetch(`/cursos/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: novoNome.trim(), carga: parseInt(novaCarga) })
    }).then(r => {
        if (r.ok) { carregarCursos(); }
        else r.json().then(e => alert('Erro: ' + (e.msg || 'Falha ao editar')));
    }).catch(() => alert('Erro de conexão.'));
}

async function cadastrarCurso() {
    const nome = document.getElementById("nomeCurso").value.trim();
    const cargaInput = document.getElementById("cargaCurso").value.trim();

    if(!nome || !cargaInput) return alert("Preencha todos os campos do curso!");

    // Convertemos para número para evitar erros de tipo no banco[cite: 1]
    const carga = parseInt(cargaInput);

    try {
        const res = await fetch("/cursos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            // Enviamos apenas nome e carga; o MySQL gera o ID automaticamente
            body: JSON.stringify({ nome, carga })
        });

        if (res.ok) {
            alert("Curso cadastrado com sucesso!");
            document.getElementById("nomeCurso").value = "";
            document.getElementById("cargaCurso").value = "";
            mostrarFormulario(); // Fecha o formulário
            carregarCursos();    // Atualiza a lista na tela
        } else {
            const erroJson = await res.json();
            // Mostra a mensagem de erro vinda do seu servidor (ex: "Código já existe")[cite: 1]
            alert("Erro ao salvar: " + (erroJson.msg || "Erro desconhecido"));
        }
    } catch (err) {
        console.error("Erro na requisição:", err);
        alert("Erro de conexão com o servidor.");
    }
}

async function excluirCurso(id) {
    if (confirm("Deseja realmente excluir este curso?")) {
        await fetch(`/cursos/${id}`, { method: "DELETE" });
        carregarCursos();
    }
}

// =============================
// GESTÃO DE COORDENADORES
// =============================

let _todosCoords = [];
const CORES_AVATAR = ['blue', 'pink', 'green', 'orange', 'purple'];

async function carregarCoords() {
    const tabela = document.getElementById("listaCoords");
    try {
        const res = await fetch('/coordenadores');
        const coords = await res.json();
        tabela.innerHTML = "";
        _todosCoords = coords;
        renderizarCoords(coords);
    } catch (erro) {
        tabela.innerHTML = "<tr><td colspan='4'>Erro ao carregar coordenadores.</td></tr>";
    }
}

function renderizarCoords(lista) {
    const tabela = document.getElementById("listaCoords");
    if (!lista.length) {
        tabela.innerHTML = "<tr><td colspan='4' style='text-align:center;color:var(--text-light);'>Nenhum coordenador encontrado.</td></tr>";
        return;
    }
    tabela.innerHTML = lista.map((c, i) => {
        const iniciais = c.nome
            ? c.nome.split(' ').filter(Boolean).map(p => p[0]).join('').substring(0, 2).toUpperCase()
            : '??';
        const cor = CORES_AVATAR[i % CORES_AVATAR.length];
        const cursoBadge = c.curso
            ? `<span class="badge badge-curso">${c.curso}</span>`
            : '<em style="color:var(--text-light);font-size:13px;">Não informado</em>';
        return `
            <tr>
                <td>
                    <div class="profile">
                        <div class="avatar ${cor}">${iniciais}</div>
                        <div>
                            <div class="name">${c.nome}</div>
                            <div class="role">Coordenador</div>
                        </div>
                    </div>
                </td>
                <td>${c.email}</td>
                <td>${cursoBadge}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-icon edit"   title="Editar"      onclick="editarCoord(${c.id},'${c.nome}','${c.email}')">✎</button>
                        <button class="btn-icon view"   title="Visualizar"  onclick="verCoord('${c.nome}','${c.email}','${c.curso || ''}')">👁</button>
                        <button class="btn-icon delete" title="Excluir"     onclick="excluirCoord(${c.id})">🗑</button>
                    </div>
                </td>
            </tr>`;
    }).join('');
}

function filtrarListaCoords() {
    const nome  = (document.getElementById('filtroCoordNome')?.value  || '').toLowerCase();
    const curso = (document.getElementById('filtroCoordCurso')?.value || '').toLowerCase();
    const busca = (document.getElementById('filtroCoordBusca')?.value || '').toLowerCase();

    const filtrado = _todosCoords.filter(c => {
        const passaNome  = !nome  || c.nome.toLowerCase().includes(nome);
        const passaCurso = !curso || (c.curso || '').toLowerCase().includes(curso);
        const passaBusca = !busca || 
            c.nome.toLowerCase().includes(busca) || 
            c.email.toLowerCase().includes(busca) || 
            (c.curso || '').toLowerCase().includes(busca);

        return passaNome && passaCurso && passaBusca;
    });

    renderizarCoords(filtrado);
}

function editarCoord(id, nomeAtual, emailAtual) {
    const novoNome = prompt('Nome do coordenador:', nomeAtual);
    if (novoNome === null) return;
    alert('Edição de coordenador: apenas o nome pode ser alterado por aqui.\nPara outros dados, recadastre o coordenador.');
}

function verCoord(nome, email, curso) {
    alert(`Coordenador: ${nome}\nE-mail: ${email}\nCurso: ${curso || 'Não informado'}`);
}

async function cadastrarCoord() {
    const nome = document.getElementById("nomeCoord").value.trim();
    const email = document.getElementById("emailCoord").value.trim();
    const senha = document.getElementById("senhaCoord").value;
    const cursoId = document.getElementById("cursoCoord").value;

    if (!nome || !email || !senha || !cursoId) return alert("Preencha todos os campos!");

    try {
        const res = await fetch('/cadastrar-coordenador', {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                nome,
                email,
                senha,
                curso_id: parseInt(cursoId)
            })
        });

        if (res.ok) {
            alert("Coordenador cadastrado!");
            document.getElementById("nomeCoord").value = "";
            document.getElementById("emailCoord").value = "";
            document.getElementById("senhaCoord").value = "";
            document.getElementById("cursoCoord").value = "";
            mostrarFormCoord();
            carregarCoords();
        } else {
            const erroJson = await res.json();
            alert("Erro: " + (erroJson.msg || "Falha no cadastro"));
        }
    } catch (err) {
        console.error("Erro ao cadastrar coordenador:", err);
    }
}

async function excluirCoord(id) {
    if (confirm("Deseja excluir este coordenador?")) {
        await fetch(`/coordenadores/${id}`, { method: "DELETE" });
        carregarCoords();
    }
}

// =============================
// GESTÃO DE REGRAS DE ATIVIDADE
// =============================

async function carregarRegras() {
    const tabela = document.getElementById("listaRegras");
    try {
        const res = await fetch("/regras");
        if (!res.ok) throw new Error("Erro na API de regras");
        
        const regras = await res.json();
        tabela.innerHTML = "";
        
        regras.forEach(r => {
            tabela.innerHTML += `
                <tr>
                    <td><strong>${r.nome_curso || 'N/A'}</strong></td>
                    <td>${r.categoria}</td>
                    <td><span class="badge">${r.carga_horaria}h</span></td>
                    <td>
                        <button class="btn-icon delete" onclick="excluirRegra('${r.id}')">🗑</button>
                    </td>
                </tr>`;
        });
    } catch (erro) {
        tabela.innerHTML = "<tr><td colspan='4'>Erro ao carregar regras do banco.</td></tr>";
        console.error(erro);
    }
}

async function carregarNotificacoes() {
    const lista = document.getElementById('listaNotificacoesAdmin');
    lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Carregando notificações...</p>';

    try {
        const res = await fetch('/admin/notificacoes');
        if (!res.ok) throw new Error('Falha ao buscar notificações');
        const notificacoes = await res.json();

        if (!notificacoes.length) {
            lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Nenhuma notificação encontrada.</p>';
            return;
        }

        const apagadas = JSON.parse(localStorage.getItem('notif_apagadas_adm') || '[]');

        lista.innerHTML = notificacoes.map((n, i) => {
            if (apagadas.includes(i)) return '';

            const data = n.date
                ? new Date(n.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : '—';

            const corIcone = n.tipo === 'aprovado' ? '#22c55e' : '#4f46e5';
            const icone    = n.tipo === 'aprovado' ? '✓' : '↑';

            const titulo = n.tipo === 'aprovado'    ? 'Atividade aprovada ✓'
                         : n.tipo === 'coordenador' ? 'Novo coordenador criado'
                         : n.tipo === 'curso'       ? 'Novo curso criado'
                         : n.tipo === 'regra'       ? 'Nova regra estabelecida'
                         : n.tipo === 'pendente'    ? 'Atividade pendente'
                         : 'Notificação';

            return `
                <div class="notification-card">
                    <div class="notification-card-header">
                        <span class="notif-icon" style="background:${corIcone}">${icone}</span>
                        <div class="notification-card-title">${titulo}</div>
                    </div>
                    <div class="notification-card-message">${n.texto}</div>
                    <div class="notification-card-time">${data}</div>
                    <button class="btn-deletar-notif" onclick="apagarNotifAdm(${i})" title="Apagar notificação">🗑</button>
                </div>`;
        }).join('');

    } catch (err) {
        console.error(err);
        lista.innerHTML = '<p style="color:#ef4444;padding:10px;">Erro ao carregar notificações.</p>';
    }
}

function apagarNotifAdm(index) {
    const apagadas = JSON.parse(localStorage.getItem('notif_apagadas_adm') || '[]');
    if (!apagadas.includes(index)) apagadas.push(index);
    localStorage.setItem('notif_apagadas_adm', JSON.stringify(apagadas));
    carregarNotificacoes();
}

function formatarTempo(data) {
    const agora = new Date();
    const diff  = Math.floor((agora - data) / 1000);
    if (diff < 60)             return 'agora mesmo';
    if (diff < 3600)           return `${Math.floor(diff / 60)} min atrás`;
    if (diff < 86400)          return `${Math.floor(diff / 3600)}h atrás`;
    if (diff < 86400 * 2)      return 'ontem';
    if (diff < 86400 * 7)      return `${Math.floor(diff / 86400)} dias atrás`;
    return data.toLocaleDateString('pt-BR');
}

function marcarTodasLidas() {
    document.querySelectorAll('.notif-card.nao-lida').forEach(c => c.classList.remove('nao-lida'));
}

async function cadastrarRegra() {
    const cursoId = document.getElementById("cursoRegra").value;
    const categoria = document.getElementById("categoriaRegra").value.trim();
    const cargaInput = document.getElementById("cargaRegra").value.trim();

    if(!cursoId || !categoria || !cargaInput) return alert("Preencha todos os campos da regra!");

    try {
        const res = await fetch("/regras", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
                curso_id: parseInt(cursoId), 
                categoria: categoria, 
                carga_horaria: parseInt(cargaInput) 
            })
        });

        if (res.ok) {
            alert("Regra salva com sucesso!");
            document.getElementById("categoriaRegra").value = "";
            document.getElementById("cargaRegra").value = "";
            mostrarFormRegra();
            carregarRegras();
        } else {
            const erroJson = await res.json();
            alert("Erro ao salvar regra: " + (erroJson.msg || "Erro no servidor"));
        }
    } catch (err) {
        console.error("Erro de conexão ao salvar regra:", err);
    }
}

async function excluirRegra(id) {
    if (confirm("Deseja excluir esta regra?")) {
        await fetch(`/regras/${id}`, { method: "DELETE" });
        carregarRegras();
    }
}

async function carregarUsuarios(search = '') {
    const tabela = document.getElementById("listaUsuarios");
    try {
        const query = search ? `?search=${encodeURIComponent(search)}` : '';
        const res = await fetch(`/usuarios${query}`);
        const usuarios = await res.json();

        tabela.innerHTML = "";
        if (!usuarios.length) {
            tabela.innerHTML = `<tr><td colspan='5'>Nenhum usuário encontrado.</td></tr>`;
            return;
        }

        usuarios.forEach(u => {
            tabela.innerHTML += `
                <tr>
                    <td>${u.nome || '-'}</td>
                    <td>${u.email || '-'}</td>
                    <td>${u.tipo || (u.role === 'COORDINATOR' ? 'Coordenador' : u.role === 'STUDENT' ? 'Aluno' : 'Admin')}</td>
                    <td>${u.curso || '<em>Não informado</em>'}</td>
                    <td><span class="badge">${u.role === 'ADMIN' ? 'Administrador' : u.role === 'COORDINATOR' ? 'Coordenador' : 'Aluno'}</span></td>
                </tr>`;
        });
    } catch (erro) {
        tabela.innerHTML = "<tr><td colspan='5'>Erro ao carregar usuários.</td></tr>";
        console.error("Erro ao carregar usuários:", erro);
    }
}

function buscarUsuarios() {
    const busca = document.getElementById("buscaUsuario").value.trim();
    carregarUsuarios(busca);
}

function limparBuscaUsuarios() {
    document.getElementById("buscaUsuario").value = '';
    carregarUsuarios();
}

// Paleta de cores para os gráficos
const CORES_PIZZA = ['#4f46e5','#7c3aed','#a78bfa','#c4b5fd','#818cf8','#6366f1'];

function desenharDonut(canvasId, legendId, dados) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const total = dados.reduce((s, d) => s + d.valor, 0);
    if (total === 0) {
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(90, 90, 75, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(90, 90, 30, 0, 2 * Math.PI);
        ctx.fill();
        document.getElementById(legendId).innerHTML = '<div style="color:var(--text-light);font-size:13px;">Sem dados</div>';
        return;
    }

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    let angulo = -Math.PI / 2;

    dados.forEach(d => {
        const fatia = (d.valor / total) * 2 * Math.PI;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 75, angulo, angulo + fatia);
        ctx.closePath();
        ctx.fillStyle = d.cor;
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Buraco central
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 30, angulo, angulo + fatia);
        ctx.closePath();
        ctx.fillStyle = '#fff';
        ctx.fill();
        angulo += fatia;
    });

    const legend = document.getElementById(legendId);
    legend.innerHTML = dados.map(d => {
        const pct = Math.round((d.valor / total) * 100);
        return `<div class="legend-item">
            <div class="legend-dot" style="background:${d.cor}"></div>
            <span>${d.label} <strong style="color:var(--accent)">${pct}%</strong></span>
        </div>`;
    }).join('');
}

let _dadosPorCurso = []; // cache para filtro de tabela

async function carregarRelatorios() {
    try {
        const res = await fetch('/relatorios');
        if (!res.ok) throw new Error('Falha ao carregar relatórios');
        const data = await res.json();

        // Métricas
        document.getElementById('totalAlunos').textContent    = data.resumo.total_alunos;
        document.getElementById('horasAcumuladas').textContent = data.resumo.horas_acumuladas + 'h';
        document.getElementById('taxaAprovacao').textContent   = data.resumo.taxa_aprovacao + '%';

        // Gráfico 1 — Atividades por curso
        const porCurso = (data.porCurso || []).filter(c => c.enviadas > 0);
        desenharDonut('pizzaCurso', 'legendCurso',
            porCurso.map((c, i) => ({
                label: c.curso,
                valor: Number(c.enviadas),
                cor: CORES_PIZZA[i % CORES_PIZZA.length]
            }))
        );

        // Gráfico 2 — Distribuição de status
        const dist = data.distStatus || {};
        desenharDonut('pizzaDistribuicao', 'legendDistribuicao', [
            { label: 'Aprovadas',  valor: Number(dist.aprovadas  || 0), cor: '#22c55e' },
            { label: 'Pendentes',  valor: Number(dist.pendentes  || 0), cor: '#f97316' },
            { label: 'Reprovadas', valor: Number(dist.reprovadas || 0), cor: '#ef4444' },
        ]);

        // Tabela por curso
        _dadosPorCurso = data.porCurso || [];
        renderizarTabelaCursos(_dadosPorCurso);

    } catch (err) {
        console.error('Erro ao carregar relatórios:', err);
    }
}

function renderizarTabelaCursos(lista) {
    const tbody = document.getElementById('tabelaCursos');
    if (!tbody) return;
    if (!lista.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-light);">Nenhum dado encontrado.</td></tr>';
        return;
    }
    tbody.innerHTML = lista.map(c => {
        const env  = Number(c.enviadas)  || 0;
        const apr  = Number(c.aprovadas) || 0;
        const rep  = Number(c.reprovadas)|| 0;
        const aprPct = env ? Math.round((apr / env) * 100) : 0;
        const repPct = env ? Math.round((rep / env) * 100) : 0;
        return `<tr>
            <td><strong>${c.curso}</strong></td>
            <td>${c.alunos}</td>
            <td>${env}</td>
            <td><span style="color:#ef4444;font-weight:700;">${repPct}%</span></td>
            <td><span style="color:#16a34a;font-weight:700;">${aprPct}%</span></td>
        </tr>`;
    }).join('');
}

function filtrarTabelaCursos(termo) {
    const filtrado = _dadosPorCurso.filter(c =>
        c.curso.toLowerCase().includes(termo.toLowerCase())
    );
    renderizarTabelaCursos(filtrado);
}

function exportarRelatorio() {
    const linhas = [['Curso','Alunos','Enviadas','Reprovadas%','Aprovados%']];
    _dadosPorCurso.forEach(c => {
        const env = Number(c.enviadas) || 0;
        const apr = Number(c.aprovadas) || 0;
        const rep = Number(c.reprovadas) || 0;
        linhas.push([
            c.curso, c.alunos, env,
            env ? Math.round((rep/env)*100)+'%' : '0%',
            env ? Math.round((apr/env)*100)+'%' : '0%'
        ]);
    });
    const csv = linhas.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'relatorio_acadweb.csv'; a.click();
    URL.revokeObjectURL(url);
}

// =============================
// CONTROLE VISUAL (INTERAÇÃO)
// =============================

function mostrarFormulario() {
    const f = document.getElementById("formContainer");
    f.style.display = f.style.display === "none" ? "block" : "none";
}

function mostrarFormCoord() {
    const f = document.getElementById("formCoord");
    const abrindo = (f.style.display === "none" || f.style.display === "");
    f.style.display = abrindo ? "block" : "none";
    if (abrindo) atualizarSelectCursos("cursoCoord");
}

function mostrarFormRegra() {
    const f = document.getElementById("formRegra");
    const abrindo = (f.style.display === "none" || f.style.display === "");
    f.style.display = abrindo ? "block" : "none";
    if (abrindo) atualizarSelectCursos("cursoRegra");
}

// Inicia a dashboard na seção de Usuários por padrão ao carregar a página
window.onload = () => {
    atualizarSelectCursos('cursoCoord');
    atualizarSelectCursos('cursoRegra');
    atualizarSelectCursos('cursoRelatorio');
    mostrarSecao('usuarios');
    carregarRelatorios();
};

// ============================================================
// INSIGHTS & IA — Dashboard inteligente do superadmin
// ============================================================

async function carregarDadosDSAdmin() {
    try {
        const res = await fetch('/api/dashboard/superadmin');
        if (!res.ok) throw new Error('Erro ao buscar dashboard do superadmin');
        const dados = await res.json();

        renderTotaisAdmin(dados.totais, dados.ultimaPipeline);
        renderCursosAdmin(dados.cursos);
        renderRiscosAdmin(dados.riscos);
        renderRecomendacoesAdmin(dados.recomendacoes);
        renderInsightsAdmin(dados.insights);
    } catch (err) {
        console.error('Erro ao carregar dados de IA:', err);
        const ids = ['dsAdmCursosTabela', 'dsAdmRiscos', 'dsAdmRecomendacoes', 'dsAdmInsights'];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = '<p style="color:#ef4444;font-size:0.88rem;">Erro ao carregar dados.</p>';
        });
    }
}

async function atualizarInsightsAdmin() {
    const btn = event?.target;
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Atualizando...'; }
    try {
        const res = await fetch('/api/pipeline/executar', { method: 'POST' });
        await res.json();
    } catch (err) {
        console.error('Erro ao executar pipeline:', err);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔄 Atualizar Insights'; }
        await carregarDadosDSAdmin();
    }
}

function renderTotaisAdmin(totais, ultimaPipeline) {
    const elCursos = document.getElementById('dsAdmCursos');
    const elAlunos = document.getElementById('dsAdmAlunos');
    const elSub    = document.getElementById('dsAdmSubmissoes');
    const elPipe   = document.getElementById('dsAdmPipeline');
    if (!elCursos) return;

    if (totais) {
        elCursos.textContent = totais.total_cursos ?? '0';
        elAlunos.textContent = totais.total_alunos ?? '0';
        elSub.textContent = totais.total_submissoes ?? '0';
    }

    if (ultimaPipeline) {
        const status = ultimaPipeline.status_execucao || '—';
        const cor = status === 'sucesso' ? '#22c55e' : status === 'erro' ? '#ef4444' : '#f59e0b';
        const data = ultimaPipeline.fim_execucao
            ? new Date(ultimaPipeline.fim_execucao).toLocaleString('pt-BR')
            : '—';
        elPipe.innerHTML = `<span style="color:${cor}">${status.toUpperCase()}</span><br><small style="font-weight:400;">${data}</small>`;
    } else {
        elPipe.textContent = 'Nunca executada';
    }
}

function renderCursosAdmin(cursos) {
    const el = document.getElementById('dsAdmCursosTabela');
    if (!el) return;

    if (!cursos || !cursos.length) {
        el.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-light);">Nenhum curso encontrado.</td></tr>';
        return;
    }

    el.innerHTML = cursos.map(c => `
        <tr>
            <td>${c.nome}</td>
            <td>${c.total_sub || 0}</td>
            <td>${c.pendentes || 0}</td>
            <td>${c.aprovadas || 0}</td>
            <td>${c.taxa_aprovacao != null ? c.taxa_aprovacao + '%' : '—'}</td>
            <td>${c.tempo_medio != null ? c.tempo_medio + ' dia(s)' : '—'}</td>
        </tr>`).join('');
}

function renderRiscosAdmin(riscos) {
    const el = document.getElementById('dsAdmRiscos');
    if (!el) return;

    if (!riscos || !riscos.length) {
        el.innerHTML = '<p style="color:#888;font-size:0.88rem;">Nenhuma classificação de risco disponível ainda. Execute o pipeline de Data Science.</p>';
        return;
    }

    const cores = { alto: '#ef4444', medio: '#f59e0b', baixo: '#22c55e' };
    el.innerHTML = `
        <div style="display:flex; gap: 1rem; flex-wrap: wrap;">
            ${riscos.map(r => `
                <div style="flex:1; min-width:120px; border-left: 3px solid ${cores[r.nivel_risco] || '#999'}; padding: 8px 12px; background:#f9f9f9; border-radius:4px;">
                    <strong style="color:${cores[r.nivel_risco] || '#999'}; font-size:1.2rem;">${r.qtd}</strong>
                    <p style="margin:2px 0 0; font-size:0.85rem; color:#444;">aluno(s) com risco ${(r.nivel_risco || '').toUpperCase()}</p>
                </div>`).join('')}
        </div>`;
}

function renderRecomendacoesAdmin(recomendacoes) {
    const el = document.getElementById('dsAdmRecomendacoes');
    if (!el) return;

    if (!recomendacoes || !recomendacoes.length) {
        el.innerHTML = '<p style="color:#888;font-size:0.88rem;">Nenhuma recomendação gerada ainda. Execute o pipeline de Data Science.</p>';
        return;
    }

    const cores = { alta: '#ef4444', media: '#f59e0b', baixa: '#22c55e' };
    el.innerHTML = recomendacoes.map(r => {
        const cor = cores[r.prioridade] || '#999';
        return `
            <div style="border-left: 3px solid ${cor}; padding: 8px 12px; margin-bottom: 8px; background: #f9f9f9; border-radius: 4px;">
                <strong style="color:${cor}; font-size:0.9rem;">${r.titulo}</strong>
                <p style="margin: 4px 0 0; font-size: 0.85rem; color: #444;">${r.recomendacao}</p>
                ${r.motivo ? `<small style="color:#999;">${r.motivo}</small>` : ''}
            </div>`;
    }).join('');
}

function renderInsightsAdmin(insights) {
    const el = document.getElementById('dsAdmInsights');
    if (!el) return;

    if (!insights || !insights.length) {
        el.innerHTML = '<p style="color:#888;font-size:0.88rem;">Nenhum insight gerado ainda. Execute o pipeline de Data Science.</p>';
        return;
    }

    const cores = { alto: '#ef4444', medio: '#f59e0b', info: '#22c55e' };
    el.innerHTML = insights.map(i => {
        const cor = cores[i.nivel_alerta] || '#22c55e';
        return `
            <div style="display:flex; gap: 10px; align-items: flex-start; margin-bottom: 10px; padding: 10px; border-radius: 6px; background: #f9f9f9;">
                <span style="font-size: 1rem; color:${cor}; margin-top: 2px;">●</span>
                <div>
                    <strong style="font-size:0.9rem;">${i.titulo}</strong>
                    <p style="margin: 3px 0 0; font-size: 0.85rem; color: #555;">${i.descricao}</p>
                </div>
            </div>`;
    }).join('');
}