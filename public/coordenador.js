// ============================================================
// CONTROLE DE SEÇÕES — destaca o item ativo no menu
// ============================================================
function mostrarSecao(secaoId) {
    document.querySelectorAll('.secao').forEach(s => s.style.display = 'none');
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const secao = document.getElementById(secaoId);
    if (secao) secao.style.display = 'block';

    // Ativa o item do menu correspondente
    const navItems = document.querySelectorAll('.nav-item');
    const mapa = {
        meusCursos   : 0,
        alunos       : 1,
        atividades   : 2,
        validacao    : 3,
        metricas     : 4,
        notificacoes : 5
    };
    if (mapa[secaoId] !== undefined) navItems[mapa[secaoId]].classList.add('active');

    // Carrega os dados da seção
    if (secaoId === 'meusCursos') carregarMeusCursos();
    if (secaoId === 'alunos')     carregarAlunos();
    if (secaoId === 'atividades') carregarAtividades();
    if (secaoId === 'validacao')  carregarValidacao();
    if (secaoId === 'metricas') {
    carregarMetricas();
    carregarDadosDSCoordenador();
}
    if (secaoId === 'notificacoes') carregarNotificacoes();
}

// ============================================================
// MEUS CURSOS — busca o curso vinculado ao coordenador logado
// ============================================================

// ── Acessibilidade: feedback acessível (substitui alert para ações de formulário)
function mostrarFeedback(elId, mensagem, tipo) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.textContent = mensagem;
    el.className = 'feedback-msg feedback-' + tipo;
    el.style.display = 'block';
    el.focus();
    setTimeout(() => { el.style.display = 'none'; }, 5000);
}

async function carregarMeusCursos() {
    const tabela = document.getElementById('listaMeusCursos');
    try {
        const res = await fetch('/meus-cursos');
        if (!res.ok) throw new Error('Erro ao buscar cursos');
        const cursos = await res.json();

        if (cursos.length === 0) {
            tabela.innerHTML = "<tr><td colspan='3'>Nenhum curso vinculado.</td></tr>";
            return;
        }

        tabela.innerHTML = '';
        cursos.forEach(c => {
            tabela.innerHTML += `
                <tr>
                    <td><strong>${c.nome}</strong></td>
                    <td>${c.carga}h</td>
                    <td><button class="btn-ativado">Ativado</button></td>
                </tr>`;
        });
    } catch (err) {
        tabela.innerHTML = "<tr><td colspan='3'>Erro ao carregar cursos.</td></tr>";
        console.error(err);
    }
}

// ============================================================
// GERENCIAR ALUNOS
// ============================================================
async function carregarAlunos() {
    const tabela = document.getElementById('listaAlunos');
    try {
        const res = await fetch('/alunos');
        if (!res.ok) throw new Error('Erro ao buscar alunos');
        const alunos = await res.json();

        if (alunos.length === 0) {
            tabela.innerHTML = "<tr><td colspan='5'>Nenhum aluno cadastrado.</td></tr>";
            return;
        }

        tabela.innerHTML = '';
        alunos.forEach(a => {
            const iniciais = a.nome ? a.nome.substring(0, 2).toUpperCase() : '??';
            tabela.innerHTML += `
                <tr>
                    <td>
                        <div class="profile">
                            <div class="avatar avatar-blue">${iniciais}</div>
                            <div>${a.nome}</div>
                        </div>
                    </td>
                    <td>${a.email}</td>
                    <td>${a.curso || '<em>—</em>'}</td>
                    <td><span class="badge badge-ativo">${a.horas_adquiridas || 0}h</span></td>
                    <td>
                        <div class="action-buttons">
                            <button class="btn-icon delete" onclick="excluirAluno(${a.id})" title="Excluir">🗑</button>
                        </div>
                    </td>
                </tr>`;
        });
    } catch (err) {
        tabela.innerHTML = "<tr><td colspan='5'>Erro ao carregar alunos.</td></tr>";
        console.error(err);
    }
}

function mostrarFormAluno() {
    const f = document.getElementById('formAluno');
    const abrindo = (f.style.display === 'none' || f.style.display === '');
    f.style.display = abrindo ? 'block' : 'none';
    if (abrindo) preencherSelectCursos('cursoAluno');
}

async function preencherSelectCursos(idSelect) {
    const select = document.getElementById(idSelect);
    select.innerHTML = '<option value="">Carregando cursos...</option>';
    try {
        const res = await fetch('/meus-cursos');
        if (!res.ok) throw new Error('Falha ao buscar cursos - status: ' + res.status);
        const cursos = await res.json();

        if (cursos.length === 0) {
            select.innerHTML = '<option value="">Nenhum curso vinculado ao seu perfil</option>';
            console.warn('Nenhum curso retornado por /meus-cursos. Verifique se o curso_id do coordenador está preenchido no banco.');
            return;
        }

        select.innerHTML = '<option value="">Selecione o Curso...</option>';
        cursos.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.nome;
            select.appendChild(opt);
        });
    } catch (err) {
        select.innerHTML = '<option value="">Erro ao carregar cursos</option>';
        console.error('Erro ao carregar cursos no select:', err);
    }
}

async function cadastrarAluno() {
    const nome   = document.getElementById('nomeAluno').value.trim();
    const email  = document.getElementById('emailAluno').value.trim();
    const senha  = document.getElementById('senhaAluno').value;
    const cursoId = document.getElementById('cursoAluno').value;
    const horas  = document.getElementById('horasAluno').value || '0';

    if (!nome || !email || !senha || !cursoId) { mostrarFeedback('feedbackFormAluno', 'Preencha todos os campos antes de salvar.', 'erro'); return; }

    try {
        const res = await fetch('/alunos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nome,
                email,
                senha,
                curso_id: parseInt(cursoId),
                horas_adquiridas: parseInt(horas)
            })
        });

        if (res.ok) {
            mostrarFeedback('feedbackFormAluno', 'Aluno cadastrado com sucesso!', 'sucesso');
            document.getElementById('nomeAluno').value  = '';
            document.getElementById('emailAluno').value = '';
            document.getElementById('senhaAluno').value = '';
            document.getElementById('cursoAluno').value = '';
            document.getElementById('horasAluno').value = '';
            document.getElementById('formAluno').style.display = 'none';
            carregarAlunos();
        } else {
            const err = await res.json();
            mostrarFeedback('feedbackFormAluno', 'Erro: ' + (err.msg || 'Falha no cadastro'), 'erro');
        }
    } catch (err) {
        console.error(err);
        mostrarFeedback('feedbackFormAluno', 'Erro de conexão com o servidor.', 'erro');
    }
}

async function excluirAluno(id) {
    if (confirm('Deseja excluir este aluno?')) {
        await fetch(`/alunos/${id}`, { method: 'DELETE' });
        carregarAlunos();
    }
}

// ============================================================
// ATIVIDADES — visão geral das submissões dos alunos
// ============================================================
async function carregarAtividades() {
    const tabela = document.getElementById('listaAtividades');
    try {
        const res = await fetch('/atividades');
        if (!res.ok) throw new Error('Erro ao buscar atividades');
        const atividades = await res.json();

        if (atividades.length === 0) {
            tabela.innerHTML = "<tr><td colspan='5'>Nenhuma atividade enviada.</td></tr>";
            return;
        }

        tabela.innerHTML = '';
        atividades.forEach(a => {
            const statusMap = {
                PENDING:  { classe: 'status-yellow', texto: 'Pendente'  },
                APPROVED: { classe: 'status-green',  texto: 'Aprovado'  },
                REJECTED: { classe: 'status-red',    texto: 'Reprovado' }
            };
            const status = statusMap[a.submission_status] || statusMap['PENDING'];
            const dataFormatada = a.submission_date
                ? new Date(a.submission_date).toLocaleDateString('pt-BR')
                : '—';

            tabela.innerHTML += `
                <tr>
                    <td>${a.submission_id}</td>
                    <td>${a.aluno}</td>
                    <td>${a.activity_title}</td>
                    <td>${dataFormatada}</td>
                    <td><span class="badge ${status.classe}">${status.texto}</span></td>
                </tr>`;
        });
    } catch (err) {
        tabela.innerHTML = "<tr><td colspan='5'>Erro ao carregar atividades.</td></tr>";
        console.error(err);
    }
}

// ============================================================
// VALIDAÇÃO DE ATIVIDADES — aprovar ou reprovar pendentes
// ============================================================
async function carregarValidacao() {
    const lista = document.getElementById('listaValidacao');
    try {
        const res = await fetch('/atividades/pendentes');
        if (!res.ok) throw new Error('Erro ao buscar atividades pendentes');
        const atividades = await res.json();

        if (atividades.length === 0) {
            lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Nenhuma atividade pendente para validação.</p>';
            return;
        }

        lista.innerHTML = atividades.map(a => {
            const dataFormatada = a.submission_date
                ? new Date(a.submission_date).toLocaleDateString('pt-BR')
                : '—';
            const certBtn = a.certificate_file_path
                ? `<a href="/uploads/${a.certificate_file_path}" target="_blank" class="btn-card btn-visualizar-card">Visualizar Certificado</a>`
                : '';

            return `
                <div class="card-item">
                    <div class="card-info">
                        <strong>${a.aluno}</strong>
                        <span>${a.activity_title} · <em>${a.requested_hours}h</em></span>
                        <small>Enviado em: ${dataFormatada}</small>
                    </div>
                    <div class="card-actions">
                        ${certBtn}
                        <button class="btn-card btn-aprovar-card"  onclick="validarAtividade(${a.submission_id}, 'APPROVED')">✔ Aprovar</button>
                        <button class="btn-card btn-reprovar-card" onclick="validarAtividade(${a.submission_id}, 'REJECTED')">✖ Reprovar</button>
                    </div>
                </div>`;
        }).join('');
    } catch (err) {
        lista.innerHTML = '<p style="color:#ef4444;padding:10px;">Erro ao carregar validações.</p>';
        console.error(err);
    }
}

async function validarAtividade(id, status) {
    const acao = status === 'APPROVED' ? 'aprovar' : 'reprovar';
    if (!confirm(`Deseja ${acao} esta atividade?`)) return;

    try {
        const res = await fetch(`/atividades/${id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });

        if (res.ok) {
            alert(`Atividade ${status === 'APPROVED' ? 'aprovada' : 'reprovada'} com sucesso!`);
            carregarValidacao();
            carregarAtividades();
            carregarMetricas();
        } else {
            alert('Erro ao atualizar status.');
        }
    } catch (err) {
        console.error(err);
        alert('Erro de conexão.');
    }
}

async function carregarMetricas() {
    const container = document.getElementById('metricasContainer');
    try {
        const res = await fetch('/metricas-todos');
        if (!res.ok) throw new Error('Erro ao buscar métricas');
        const cursos = await res.json();

        if (!cursos || cursos.length === 0) {
            container.innerHTML = '<p>Nenhuma métrica disponível.</p>';
            return;
        }

        let htmlConteudo = '';

        cursos.forEach(curso => {
            const aprovacoes = curso.aprovacoes_percentual !== undefined
                ? `${curso.aprovacoes_percentual}%` : '0%';

            htmlConteudo += `
                <div class="course-section">
                    <div class="course-header">
                        <h3>${curso.nome}</h3>
                    </div>
                    <div class="metrics-grid">
                        <div class="metric-card">
                            <div class="metric-icon">
                                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M17 21V13"/><path d="M12 21V3"/><path d="M7 21V8"/>
                                </svg>
                            </div>
                            <div class="metric-info">
                                <span class="metric-label">Total de Alunos</span>
                                <span class="metric-value">${curso.alunos}</span>
                            </div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-icon">
                                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                                </svg>
                            </div>
                            <div class="metric-info">
                                <span class="metric-label">Atividades Enviadas</span>
                                <span class="metric-value">${curso.enviadas}</span>
                            </div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-icon">
                                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="12" cy="12" r="10"/>
                                    <path d="M9 12l2 2 4-4"/>
                                </svg>
                            </div>
                            <div class="metric-info">
                                <span class="metric-label">Aprovações</span>
                                <span class="metric-value">${aprovacoes}</span>
                            </div>
                        </div>
                    </div>
                </div>`;
        });

        container.innerHTML = htmlConteudo;
    } catch (err) {
        container.innerHTML = '<p>Erro ao carregar métricas.</p>';
        console.error(err);
    }
}

async function carregarNotificacoes() {
    const lista = document.getElementById('listaNotificacoesCoordenador');
    lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Carregando notificações...</p>';

    try {
        const res = await fetch('/coordenador/notificacoes');
        if (!res.ok) throw new Error('Falha');
        const notifs = await res.json();

        if (!notifs.length) {
            lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Nenhuma notificação encontrada.</p>';
            return;
        }

        const apagadas = JSON.parse(localStorage.getItem('notif_apagadas_coord') || '[]');

        lista.innerHTML = notifs.map((n, i) => {
            if (apagadas.includes(i)) return '';

            const data = n.date
                ? new Date(n.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : '—';

            const corIcone = n.tipo === 'aprovado'  ? '#22c55e'
                           : n.tipo === 'reprovado' ? '#ef4444'
                           : '#4f46e5';

            const icone = n.tipo === 'aprovado'  ? '✓'
                        : n.tipo === 'reprovado' ? '✕'
                        : '↑';

            const titulo = n.tipo === 'aprovado'  ? 'Atividade aprovada'
                         : n.tipo === 'reprovado' ? 'Atividade reprovada'
                         : n.tipo === 'pendente'  ? 'Nova atividade para validar'
                         : n.tipo === 'aluno'     ? 'Novo aluno cadastrado'
                         : 'Notificação';

            return `
                <div class="notification-card">
                    <div class="notification-card-header">
                        <span class="notif-icon" style="background:${corIcone}">${icone}</span>
                        <div class="notification-card-title">${titulo}</div>
                    </div>
                    <div class="notification-card-message">${n.texto}</div>
                    <div class="notification-card-time">${data}</div>
                    <button class="btn-deletar-notif" onclick="apagarNotifCoord(${i})" title="Apagar notificação">🗑</button>
                </div>`;
        }).join('');

    } catch (err) {
        console.error(err);
        lista.innerHTML = '<p style="color:#ef4444;padding:10px;">Erro ao carregar notificações.</p>';
    }
}

function apagarNotifCoord(index) {
    const apagadas = JSON.parse(localStorage.getItem('notif_apagadas_coord') || '[]');
    if (!apagadas.includes(index)) apagadas.push(index);
    localStorage.setItem('notif_apagadas_coord', JSON.stringify(apagadas));
    carregarNotificacoes();
}


function formatarTempoCoord(data) {
    const diff = Math.floor((new Date() - data) / 1000);
    if (diff < 60)        return 'agora mesmo';
    if (diff < 3600)      return `${Math.floor(diff/60)} min atrás`;
    if (diff < 86400)     return `${Math.floor(diff/3600)}h atrás`;
    if (diff < 86400*2)   return 'ontem';
    if (diff < 86400*7)   return `${Math.floor(diff/86400)} dias atrás`;
    return data.toLocaleDateString('pt-BR');
}

function marcarTodasLidasCoord() {
    document.querySelectorAll('.notif-card.nao-lida').forEach(c => c.classList.remove('nao-lida'));
}

// ============================================================
// INÍCIO: abre "Meus Cursos" por padrão
// ============================================================
window.onload = () => mostrarSecao('meusCursos');

// ============================================================
// INSIGHTS & IA — Dashboard inteligente do coordenador
// ============================================================

async function carregarDadosDSCoordenador() {
    try {
        const res = await fetch('/api/dashboard/coordenador/me');
        if (!res.ok) throw new Error('Erro ao buscar dashboard do coordenador');
        const dados = await res.json();

        renderMetricasCoordenador(dados.metricas);
        renderRiscosCoordenador(dados.riscos);
        renderCategoriasCoordenador(dados.categorias);
        renderRecomendacoesCoordenador(dados.recomendacoes);
        renderInsightsCoordenador(dados.insights);
    } catch (err) {
        console.error('Erro ao carregar dados de IA:', err);
        const ids = ['dsCoordRiscos', 'dsCoordCategorias', 'dsCoordRecomendacoes', 'dsCoordInsights'];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = '<p style="color:#ef4444;font-size:0.88rem;">Erro ao carregar dados.</p>';
        });
    }
}

async function atualizarInsightsCoordenador() {
    const btn = event?.target;
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Atualizando...'; }
    try {
        const res = await fetch('/api/pipeline/executar', { method: 'POST' });
        await res.json();
    } catch (err) {
        console.error('Erro ao executar pipeline:', err);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔄 Atualizar Insights'; }
        await carregarDadosDSCoordenador();
    }
}

function renderMetricasCoordenador(metricas) {
    const elPend  = document.getElementById('dsCoordPendentes');
    const elAprov = document.getElementById('dsCoordAprovacao');
    const elRej   = document.getElementById('dsCoordRejeicao');
    const elTempo = document.getElementById('dsCoordTempoMedio');
    if (!elPend) return;

    if (!metricas || !metricas.total) {
        elPend.textContent = '0';
        elAprov.textContent = '—';
        elRej.textContent = '—';
        elTempo.textContent = '—';
        return;
    }

    const total = metricas.total || 0;
    const aprovadas = metricas.aprovadas || 0;
    const rejeitadas = metricas.rejeitadas || 0;
    const pctAprov = total ? Math.round((aprovadas / total) * 1000) / 10 : 0;
    const pctRej = total ? Math.round((rejeitadas / total) * 1000) / 10 : 0;

    elPend.textContent = metricas.pendentes || 0;
    elAprov.textContent = `${pctAprov}%`;
    elRej.textContent = `${pctRej}%`;
    elTempo.textContent = metricas.tempo_medio_dias != null ? `${metricas.tempo_medio_dias} dia(s)` : '—';
}

function renderRiscosCoordenador(riscos) {
    const el = document.getElementById('dsCoordRiscos');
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

function renderCategoriasCoordenador(categorias) {
    const el = document.getElementById('dsCoordCategorias');
    if (!el) return;

    if (!categorias || !categorias.length) {
        el.innerHTML = '<p style="color:#888;font-size:0.88rem;">Nenhum dado de categoria disponível.</p>';
        return;
    }

    el.innerHTML = `
        <table class="data-table" style="width:100%;">
            <thead>
                <tr><th>Categoria</th><th>Total</th><th>Rejeitadas</th><th>Taxa de Rejeição</th></tr>
            </thead>
            <tbody>
                ${categorias.map(c => {
                    const taxa = c.taxa_rejeicao != null ? c.taxa_rejeicao : 0;
                    const cor = taxa >= 30 ? '#ef4444' : taxa >= 15 ? '#f59e0b' : '#22c55e';
                    return `<tr>
                        <td>${c.category || '—'}</td>
                        <td>${c.total}</td>
                        <td>${c.rejeitadas || 0}</td>
                        <td style="color:${cor}; font-weight:600;">${taxa}%</td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}

function renderRecomendacoesCoordenador(recomendacoes) {
    const el = document.getElementById('dsCoordRecomendacoes');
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

function renderInsightsCoordenador(insights) {
    const el = document.getElementById('dsCoordInsights');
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