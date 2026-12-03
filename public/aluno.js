let atividadeSelecionada = null;

const notificacoesAluno = [
    {
        title: 'Atividade enviada',
        message: 'Sua atividade "Workshop de Front-end" foi enviada para validação.',
        time: 'há 15 minutos'
    },
    {
        title: 'Sua atividade foi aprovada',
        message: 'A atividade "Projeto de Extensão" foi aprovada pelo coordenador.',
        time: 'há 1 hora'
    },
    {
        title: 'Sua atividade foi reprovada',
        message: 'A atividade "Monitoria de Matemática" foi reprovada. Verifique os documentos enviados.',
        time: 'há 2 horas'
    }
];

function mostrarSecao(secaoId) {
    document.querySelectorAll('.secao').forEach(s => s.style.display = 'none');
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const secao = document.getElementById(secaoId);
    if (secao) secao.style.display = 'block';

    const navItems = document.querySelectorAll('.nav-item');
    const mapa = {
        visaoGeral: 0,
        enviarAtividade: 1,
        minhasAtividades: 2,
        detalhesAtividades: 3,
        fluxoAluno: 4,
        notificacoes: 5
    };
    if (mapa[secaoId] !== undefined) navItems[mapa[secaoId]].classList.add('active');

    if (secaoId === 'visaoGeral') carregarVisaoGeral();
    if (secaoId === 'enviarAtividade') carregarEnviarAtividade();
    if (secaoId === 'minhasAtividades') carregarMinhasAtividades();
    if (secaoId === 'detalhesAtividades') carregarDetalhesAtividades();
    if (secaoId === 'progressoCategorias') carregarProgressoCategorias();
    if (secaoId === 'notificacoes') carregarNotificacoes();
}

async function carregarVisaoGeral() {
    const cardHoras = document.getElementById('horasConcluidas');
    const cardMeta = document.getElementById('metaHoras');
    const cardPercent = document.getElementById('percentualProgresso');
    const progressLabel = document.getElementById('progressLabel');
    const progressFill = document.getElementById('progressFill');
    const atividadesRecentes = document.getElementById('atividadesRecentes');
    const progressoCategorias = document.getElementById('progressoCategorias');

    try {
        const res = await fetch('/aluno/overview');
        if (!res.ok) throw new Error('Erro ao buscar visão geral');
        const data = await res.json();

        const horas = data.horas_adquiridas || 0;
        const meta = data.meta || 0;
        const percentual = data.progresso_percentual || 0;

        cardHoras.textContent = `${horas}h`;
        cardMeta.textContent = `${meta}h`;
        cardPercent.textContent = `${percentual}%`;
        progressLabel.textContent = `${horas}/${meta}h`;
        progressFill.style.width = `${percentual}%`;

        atividadesRecentes.innerHTML = '';
        if (data.atividades_recentes && data.atividades_recentes.length) {
            data.atividades_recentes.forEach(item => {
                const statusClass = item.submission_status === 'APPROVED'
                    ? 'badge-aprovado'
                    : item.submission_status === 'REJECTED'
                        ? 'badge-reprovado'
                        : 'badge-pendente';
                atividadesRecentes.innerHTML += `
                    <div class="recent-item">
                        <strong>${item.activity_title}</strong>
                        <span>${item.category || 'Sem categoria'} • ${item.requested_hours}h</span>
                        <span>${new Date(item.submission_date).toLocaleDateString('pt-BR')}</span>
                        <span class="badge ${statusClass}">${item.submission_status === 'APPROVED' ? 'Aprovado' : item.submission_status === 'REJECTED' ? 'Reprovado' : 'Pendente'}</span>
                    </div>`;
            });
        } else {
            atividadesRecentes.innerHTML = '<p>Nenhuma atividade recente.</p>';
        }

        progressoCategorias.innerHTML = '';
        if (data.progresso_categoria && data.progresso_categoria.length) {
            data.progresso_categoria.forEach(item => {
                const percentualCategoria = item.total ? Math.round((item.aprovadas / item.total) * 100) : 0;
                progressoCategorias.innerHTML += `
                    <div class="category-item">
                        <strong>${item.category}</strong>
                        <span>${item.aprovadas} de ${item.total} aprovadas (${percentualCategoria}%)</span>
                    </div>`;
            });
        } else {
            progressoCategorias.innerHTML = '<p>Nenhuma categoria encontrada.</p>';
        }

        // Carrega dados de Data Science após visão geral
        await carregarDadosDS(data.student_id);

    } catch (err) {
        console.error(err);
        atividadesRecentes.innerHTML = '<p>Erro ao carregar visão geral.</p>';
        progressoCategorias.innerHTML = '<p>Erro ao carregar progresso por categoria.</p>';
    }
}

function carregarEnviarAtividade() {
    document.getElementById('formAtividade').reset();
}

async function enviarAtividade(event) {
    event.preventDefault();

    const titulo = document.getElementById('tituloAtividade').value.trim();
    const categoria = document.getElementById('categoriaAtividade').value.trim();
    const horas = document.getElementById('horasAtividade').value.trim();
    const dataRealizacao = document.getElementById('dataAtividade').value;
    const certificado = document.getElementById('certificadoAtividade').files[0];

    if (!titulo || !categoria || !horas || !dataRealizacao || !certificado) {
        return alert('Preencha todos os campos e anexe o certificado em PDF.');
    }

    const nomeArquivo = certificado.name.toLowerCase();
    if (!nomeArquivo.endsWith('.pdf') || certificado.type !== 'application/pdf') {
        return alert('Formato inválido. Envie somente PDF. Arquivos JPEG/JPG/PNG não são aceitos.');
    }

    const formData = new FormData();
    formData.append('activity_title', titulo);
    formData.append('category', categoria);
    formData.append('requested_hours', horas);
    formData.append('submission_date', dataRealizacao);
    formData.append('certificate', certificado);

    try {
        const res = await fetch('/aluno/atividades', {
            method: 'POST',
            body: formData
        });

        if (!res.ok) {
            const error = await res.json();
            throw new Error(error.msg || 'Falha ao enviar atividade.');
        }

        alert('Atividade enviada com sucesso!');
        document.getElementById('formAtividade').reset();
        carregarVisaoGeral();
        carregarMinhasAtividades();
    } catch (err) {
        console.error(err);
        alert(err.message || 'Erro ao enviar atividade.');
    }
}

async function carregarMinhasAtividades() {
    const tabela = document.getElementById('listaMinhasAtividades');
    try {
        const res = await fetch('/aluno/atividades');
        if (!res.ok) throw new Error('Erro ao buscar atividades');
        const atividades = await res.json();

        if (!atividades.length) {
            tabela.innerHTML = '<tr><td colspan="5">Nenhuma atividade enviada.</td></tr>';
            return;
        }

        tabela.innerHTML = '';
        atividades.forEach(item => {
            const statusClass = item.submission_status === 'APPROVED'
                ? 'badge-aprovado'
                : item.submission_status === 'REJECTED'
                    ? 'badge-reprovado'
                    : 'badge-pendente';
            const dataFormatada = item.submission_date
                ? new Date(item.submission_date).toLocaleDateString('pt-BR')
                : '—';

            tabela.innerHTML += `
                <tr>
                    <td>${item.activity_title}</td>
                    <td>${item.category || '—'}</td>
                    <td>${item.requested_hours}h</td>
                    <td><span class="badge ${statusClass}">${item.submission_status === 'APPROVED' ? 'Aprovado' : item.submission_status === 'REJECTED' ? 'Reprovado' : 'Pendente'}</span></td>
                    <td>${dataFormatada}</td>
                    <td>
                        <button class="btn-icon view" onclick="viewAtividade(${item.submission_id})" title="Visualizar">👁</button>
                    </td>
                </tr>`;
        });
    } catch (err) {
        tabela.innerHTML = '<tr><td colspan="6">Erro ao carregar atividades.</td></tr>';
        console.error(err);
    }
}

async function viewAtividade(id) {
    try {
        const res = await fetch(`/aluno/atividades/${id}`);
        if (!res.ok) throw new Error('Erro ao buscar detalhes da atividade');
        atividadeSelecionada = await res.json();
        mostrarSecao('detalhesAtividades');
    } catch (err) {
        console.error(err);
        alert('Não foi possível carregar os detalhes da atividade.');
    }
}

function carregarDetalhesAtividades() {
    const detalhesBox = document.getElementById('detalhesAtividade');
    const detalhesVazio = document.getElementById('detalhesVazio');

    if (!atividadeSelecionada) {
        detalhesBox.style.display = 'none';
        detalhesVazio.style.display = 'block';
        return;
    }

    detalhesVazio.style.display = 'none';
    detalhesBox.style.display = 'grid';

    document.getElementById('detalheTitulo').textContent = atividadeSelecionada.activity_title;
    document.getElementById('detalheCategoria').textContent = atividadeSelecionada.category || '—';
    document.getElementById('detalheHoras').textContent = `${atividadeSelecionada.requested_hours}h`;
    document.getElementById('detalheData').textContent = atividadeSelecionada.submission_date
        ? new Date(atividadeSelecionada.submission_date).toLocaleDateString('pt-BR')
        : '—';
    document.getElementById('detalheStatus').textContent = atividadeSelecionada.submission_status === 'APPROVED'
        ? 'Aprovada'
        : atividadeSelecionada.submission_status === 'REJECTED'
            ? 'Reprovada'
            : 'Pendente';
    document.getElementById('detalheEnviado').textContent = atividadeSelecionada.submission_uploaded_at
        ? new Date(atividadeSelecionada.submission_uploaded_at).toLocaleDateString('pt-BR')
        : atividadeSelecionada.submission_date
            ? new Date(atividadeSelecionada.submission_date).toLocaleDateString('pt-BR')
            : '—';

    const certificadoAnexo = document.getElementById('certificadoAnexo');
    if (atividadeSelecionada.certificate_file_path) {
        certificadoAnexo.innerHTML = `
            <a href="/uploads/${atividadeSelecionada.certificate_file_path}" target="_blank" class="certificado-link">
                <span>Ver certificado PDF</span>
            </a>`;
    } else {
        certificadoAnexo.textContent = 'Nenhum certificado anexado.';
    }
}

async function carregarProgressoCategorias() {
    const progressoCategoriasDetalhes = document.getElementById('progressoCategoriasDetalhes');
    try {
        const res = await fetch('/aluno/overview');
        if (!res.ok) throw new Error('Erro ao buscar progresso por categoria');
        const data = await res.json();

        const categorias = ['Pesquisa', 'Extensão', 'Ensino', 'Pesquisa IA'];
        const vendas = data.progresso_categoria || [];

        progressoCategoriasDetalhes.innerHTML = '';
        categorias.forEach(nome => {
            const item = vendas.find(c => c.category.toLowerCase() === nome.toLowerCase()) || { total: 0, aprovadas: 0 };
            progressoCategoriasDetalhes.innerHTML += `
                <div class="category-item">
                    <strong>Atividades vinculadas à ${nome}</strong>
                    <span>${item.aprovadas || 0} horas validadas</span>
                </div>`;
        });

        if (!data.progresso_categoria || !data.progresso_categoria.length) {
            progressoCategoriasDetalhes.innerHTML = '<p>Nenhuma categoria encontrada.</p>';
        }
    } catch (err) {
        console.error(err);
        progressoCategoriasDetalhes.innerHTML = '<p>Erro ao carregar progresso por categoria.</p>';
    }
}

async function carregarNotificacoes() {
    const lista = document.getElementById('listaNotificacoesAluno');
    lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Carregando notificações...</p>';

    try {
        const res = await fetch('/aluno/notificacoes');
        if (!res.ok) throw new Error('Erro ao buscar notificações.');
        const notificacoes = await res.json();

        if (!notificacoes.length) {
            lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Nenhuma notificação encontrada.</p>';
            return;
        }

        lista.innerHTML = notificacoes.map(n => {
            const data = n.date
                ? new Date(n.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : '—';

            const corIcone = n.tipo === 'aprovado'  ? '#22c55e'
                           : n.tipo === 'reprovado' ? '#ef4444'
                           : '#4f46e5';

            const icone = n.tipo === 'aprovado'  ? '✓'
                        : n.tipo === 'reprovado' ? '✕'
                        : '↑';

            return `
                <div class="notification-card" id="notif-${n.id}">
                    <div class="notification-card-header">
                        <span class="notif-icon" style="background:${corIcone}">${icone}</span>
                        <div class="notification-card-title">${(n.title || '').replace(' ✓', '')}</div>
                    </div>
                    <div class="notification-card-message">${n.message}</div>
                    <div class="notification-card-time">${data}</div>
                    <button class="btn-deletar-notif" onclick="apagarNotifAluno('${n.id}')" title="Apagar notificação">🗑️</button>
                </div>`;
        }).join('');

    } catch (err) {
        console.error(err);
        lista.innerHTML = '<p style="color:#ef4444;padding:10px;">Erro ao carregar notificações.</p>';
    }
}

async function apagarNotifAluno(key) {
    try {
        const res = await fetch(`/aluno/notificacoes/${encodeURIComponent(key)}`, {
            method: 'DELETE'
        });
        if (!res.ok) throw new Error('Falha ao apagar.');

        const el = document.getElementById(`notif-${key}`);
        if (el) el.remove();

        const lista = document.getElementById('listaNotificacoesAluno');
        if (!lista.querySelector('.notification-card')) {
            lista.innerHTML = '<p style="color:var(--text-light);padding:10px;">Nenhuma notificação encontrada.</p>';
        }
    } catch (err) {
        console.error(err);
        alert('Não foi possível apagar a notificação.');
    }
}

// ─── FUNÇÕES DE DATA SCIENCE ──────────────────────────────────────────────────

async function carregarDadosDS(studentId) {
    // Se não veio o studentId, busca do overview
    let meuId = studentId;
    if (!meuId) {
        try {
            const res = await fetch('/aluno/overview');
            const ov = await res.json();
            meuId = ov.student_id;
        } catch (e) {
            console.error('Não foi possível obter student_id:', e);
            return;
        }
    }

    await Promise.all([
        carregarRiscoAluno(meuId),
        carregarRecomendacoesAluno(meuId),
        carregarInsightsAluno(meuId)
    ]);
}

async function carregarRiscoAluno(meuId) {
    const elNivel = document.getElementById('dsNivelRisco');
    const elJust  = document.getElementById('dsJustificativaRisco');
    const elPct   = document.getElementById('dsPercentualConclusao');

    if (!elNivel) return;

    try {
        const res = await fetch('/api/riscos/alunos');
        if (!res.ok) throw new Error('Erro ao buscar riscos');
        const dados = await res.json();

        const meuRisco = dados.find(r => r.aluno_id == meuId);

        if (meuRisco) {
            const nivel = meuRisco.nivel_risco || 'baixo';
            const cor = nivel === 'alto' ? '#ef4444' : nivel === 'medio' ? '#f59e0b' : '#22c55e';
            elNivel.textContent = nivel.charAt(0).toUpperCase() + nivel.slice(1);
            elNivel.style.color = cor;
            elJust.textContent = meuRisco.justificativa || '';
            elPct.textContent = `${meuRisco.percentual_conclusao || 0}%`;
        } else {
            elNivel.textContent = 'Sem dados';
            elJust.textContent = 'Execute o pipeline para gerar a classificação.';
            elPct.textContent = '—';
        }
    } catch (err) {
        console.error('Erro ao carregar risco:', err);
        if (elNivel) elNivel.textContent = 'Erro';
    }
}

async function carregarRecomendacoesAluno(meuId) {
    const el = document.getElementById('dsRecomendacoes');
    if (!el) return;

    try {
        const res = await fetch(`/api/recomendacoes/aluno/${meuId}`);
        if (!res.ok) throw new Error('Erro ao buscar recomendações');
        const dados = await res.json();

        if (!dados.length) {
            el.innerHTML = '<p style="color:#888;font-size:0.88rem;">Nenhuma recomendação gerada ainda. Execute o pipeline de Data Science.</p>';
            return;
        }

        el.innerHTML = dados.map(r => {
            const cor = r.prioridade === 'alta' ? '#ef4444' : r.prioridade === 'media' ? '#f59e0b' : '#22c55e';
            return `
                <div style="border-left: 3px solid ${cor}; padding: 8px 12px; margin-bottom: 8px; background: #f9f9f9; border-radius: 4px;">
                    <strong style="color:${cor}; font-size:0.9rem;">${r.titulo}</strong>
                    <p style="margin: 4px 0 0; font-size: 0.85rem; color: #444;">${r.recomendacao}</p>
                    ${r.motivo ? `<small style="color:#999;">${r.motivo}</small>` : ''}
                </div>`;
        }).join('');
    } catch (err) {
        console.error('Erro ao carregar recomendações:', err);
        el.innerHTML = '<p style="color:#ef4444;font-size:0.88rem;">Erro ao carregar recomendações.</p>';
    }
}

async function carregarInsightsAluno(meuId) {
    const el = document.getElementById('dsInsights');
    if (!el) return;

    try {
        const res = await fetch(`/api/insights/aluno/${meuId}`);
        if (!res.ok) throw new Error('Erro ao buscar insights');
        const dados = await res.json();

        if (!dados.length) {
            el.innerHTML = '<p style="color:#888;font-size:0.88rem;">Nenhum insight gerado ainda. Execute o pipeline de Data Science.</p>';
            return;
        }

        el.innerHTML = dados.map(i => {
            const cor = i.nivel_alerta === 'alto' ? '#ef4444' : i.nivel_alerta === 'medio' ? '#f59e0b' : '#22c55e';
            return `
                <div style="display:flex; gap: 10px; align-items: flex-start; margin-bottom: 10px; padding: 10px; border-radius: 6px; background: #f9f9f9;">
                    <span style="font-size: 1rem; color:${cor}; margin-top: 2px;">●</span>
                    <div>
                        <strong style="font-size:0.9rem;">${i.titulo}</strong>
                        <p style="margin: 3px 0 0; font-size: 0.85rem; color: #555;">${i.descricao}</p>
                    </div>
                </div>`;
        }).join('');
    } catch (err) {
        console.error('Erro ao carregar insights:', err);
        el.innerHTML = '<p style="color:#ef4444;font-size:0.88rem;">Erro ao carregar insights.</p>';
    }
}

async function filtrarAtividades(status) {
    const tabela = document.getElementById('listaMinhasAtividades');
    try {
        const res = await fetch('/aluno/atividades');
        if (!res.ok) throw new Error();
        let atividades = await res.json();

        if (status !== 'todos') {
            const mapa = { pendente: 'PENDING', aprovado: 'APPROVED', reprovado: 'REJECTED' };
            atividades = atividades.filter(a => a.submission_status === mapa[status]);
        }

        if (!atividades.length) {
            tabela.innerHTML = '<tr><td colspan="6">Nenhuma atividade encontrada.</td></tr>';
            return;
        }

        tabela.innerHTML = '';
        atividades.forEach(item => {
            const statusClass = item.submission_status === 'APPROVED'
                ? 'badge-aprovado'
                : item.submission_status === 'REJECTED'
                    ? 'badge-reprovado'
                    : 'badge-pendente';
            const dataFormatada = item.submission_date
                ? new Date(item.submission_date).toLocaleDateString('pt-BR')
                : '—';

            tabela.innerHTML += `
                <tr>
                    <td>${item.activity_title}</td>
                    <td>${item.category || '—'}</td>
                    <td>${item.requested_hours}h</td>
                    <td><span class="badge ${statusClass}">${item.submission_status === 'APPROVED' ? 'Aprovado' : item.submission_status === 'REJECTED' ? 'Reprovado' : 'Pendente'}</span></td>
                    <td>${dataFormatada}</td>
                    <td>
                        <button class="btn-icon view" onclick="viewAtividade(${item.submission_id})" title="Visualizar">👁</button>
                    </td>
                </tr>`;
        });
    } catch (err) {
        tabela.innerHTML = '<tr><td colspan="6">Erro ao filtrar atividades.</td></tr>';
    }
}

window.onload = () => mostrarSecao('visaoGeral');