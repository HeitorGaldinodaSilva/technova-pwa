/**
 * routes/datascience.js
 * =====================
 * Rotas da API de Data Science — TechNova
 *
 * Rotas implementadas:
 *   GET /api/dashboard/aluno/:id
 *   GET /api/dashboard/coordenador/:id
 *   GET /api/dashboard/superadmin
 *   GET /api/insights/aluno/:id
 *   GET /api/insights/curso/:id
 *   GET /api/recomendacoes/aluno/:id
 *   GET /api/riscos/alunos
 *   POST /api/pipeline/executar
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const { execFile } = require('child_process');
const path = require('path');
const { authMiddleware } = require('../middleware/auth');

// ─── Utilitário: query com Promise ────────────────────────────────────────────
function query(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

// ─── GET /api/dashboard/aluno/me ──────────────────────────────────────────────
router.get('/dashboard/aluno/me', authMiddleware, async (req, res) => {
  try {
    const [alunoRef] = await query(`SELECT student_id FROM students WHERE user_id = ?`, [req.user.id]);
    if (!alunoRef) return res.status(404).json({ erro: 'Aluno não encontrado' });

    const alunoId = alunoRef.student_id;

    const [aluno] = await query(
      `SELECT st.student_id, st.nome, st.email, st.curso_id,
              c.nome AS curso_nome, c.carga,
              COALESCE(aprov.total_horas, 0) AS horas_aprovadas,
              COALESCE(pend.qtd_pendentes, 0) AS submissoes_pendentes,
              COALESCE(rej.qtd_rejeitadas, 0) AS submissoes_rejeitadas
       FROM students st
       JOIN courses c ON c.id = st.curso_id
       LEFT JOIN (SELECT student_id, SUM(approved_hours) AS total_horas
                  FROM submissions WHERE submission_status='APPROVED'
                  GROUP BY student_id) aprov ON aprov.student_id = st.student_id
       LEFT JOIN (SELECT student_id, COUNT(*) AS qtd_pendentes
                  FROM submissions WHERE submission_status='PENDING'
                  GROUP BY student_id) pend ON pend.student_id = st.student_id
       LEFT JOIN (SELECT student_id, COUNT(*) AS qtd_rejeitadas
                  FROM submissions WHERE submission_status='REJECTED'
                  GROUP BY student_id) rej ON rej.student_id = st.student_id
       WHERE st.student_id = ?`,
      [alunoId]
    );

    const percentual = aluno.carga > 0
      ? Math.round((aluno.horas_aprovadas / aluno.carga) * 1000) / 10
      : 0;

    const [risco] = await query(
      `SELECT nivel_risco, justificativa, data_calculo
       FROM classificacao_risco
       WHERE aluno_id = ?
       ORDER BY data_calculo DESC LIMIT 1`,
      [alunoId]
    );

    const insights = await query(
      `SELECT titulo, descricao, nivel_alerta, data_geracao
       FROM insights
       WHERE perfil_destino = 'aluno' AND referencia_id = ?
       ORDER BY data_geracao DESC`,
      [alunoId]
    );

    const recomendacoes = await query(
      `SELECT titulo, recomendacao, motivo, prioridade, data_geracao
       FROM recomendacoes
       WHERE perfil_destino = 'aluno' AND referencia_id = ?
       ORDER BY FIELD(prioridade,'alta','media','baixa')`,
      [alunoId]
    );

    res.json({
      aluno: {
        id: aluno.student_id,
        nome: aluno.nome,
        email: aluno.email,
        curso: aluno.curso_nome,
        horas_exigidas: aluno.carga,
        horas_aprovadas: aluno.horas_aprovadas,
        percentual_conclusao: percentual,
        submissoes_pendentes: aluno.submissoes_pendentes,
        submissoes_rejeitadas: aluno.submissoes_rejeitadas,
      },
      risco: risco || { nivel_risco: 'não calculado', justificativa: '-' },
      insights,
      recomendacoes,
    });
  } catch (err) {
    console.error('[DS] Erro /dashboard/aluno/me:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar dashboard do aluno' });
  }
});

// ─── GET /api/dashboard/aluno/:id ─────────────────────────────────────────────
router.get('/dashboard/aluno/:id', async (req, res) => {
  const alunoId = req.params.id;
  try {
    const [aluno] = await query(
      `SELECT st.student_id, st.nome, st.email, st.curso_id,
              c.nome AS curso_nome, c.carga,
              COALESCE(aprov.total_horas, 0) AS horas_aprovadas,
              COALESCE(pend.qtd_pendentes, 0) AS submissoes_pendentes,
              COALESCE(rej.qtd_rejeitadas, 0) AS submissoes_rejeitadas
       FROM students st
       JOIN courses c ON c.id = st.curso_id
       LEFT JOIN (SELECT student_id, SUM(approved_hours) AS total_horas
                  FROM submissions WHERE submission_status='APPROVED'
                  GROUP BY student_id) aprov ON aprov.student_id = st.student_id
       LEFT JOIN (SELECT student_id, COUNT(*) AS qtd_pendentes
                  FROM submissions WHERE submission_status='PENDING'
                  GROUP BY student_id) pend ON pend.student_id = st.student_id
       LEFT JOIN (SELECT student_id, COUNT(*) AS qtd_rejeitadas
                  FROM submissions WHERE submission_status='REJECTED'
                  GROUP BY student_id) rej ON rej.student_id = st.student_id
       WHERE st.student_id = ?`,
      [alunoId]
    );

    if (!aluno) return res.status(404).json({ erro: 'Aluno não encontrado' });

    const percentual = aluno.carga > 0
      ? Math.round((aluno.horas_aprovadas / aluno.carga) * 1000) / 10
      : 0;

    const [risco] = await query(
      `SELECT nivel_risco, justificativa, data_calculo
       FROM classificacao_risco
       WHERE aluno_id = ?
       ORDER BY data_calculo DESC LIMIT 1`,
      [alunoId]
    );

    const insights = await query(
      `SELECT titulo, descricao, nivel_alerta, data_geracao
       FROM insights
       WHERE perfil_destino = 'aluno' AND referencia_id = ?
       ORDER BY data_geracao DESC`,
      [alunoId]
    );

    const recomendacoes = await query(
      `SELECT titulo, recomendacao, motivo, prioridade, data_geracao
       FROM recomendacoes
       WHERE perfil_destino = 'aluno' AND referencia_id = ?
       ORDER BY FIELD(prioridade,'alta','media','baixa')`,
      [alunoId]
    );

    res.json({
      aluno: {
        id: aluno.student_id,
        nome: aluno.nome,
        email: aluno.email,
        curso: aluno.curso_nome,
        horas_exigidas: aluno.carga,
        horas_aprovadas: aluno.horas_aprovadas,
        percentual_conclusao: percentual,
        submissoes_pendentes: aluno.submissoes_pendentes,
        submissoes_rejeitadas: aluno.submissoes_rejeitadas,
      },
      risco: risco || { nivel_risco: 'não calculado', justificativa: '-' },
      insights,
      recomendacoes,
    });
  } catch (err) {
    console.error('[DS] Erro /dashboard/aluno:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar dashboard do aluno' });
  }
});


// ─── GET /api/dashboard/coordenador/me ────────────────────────────────────────
router.get('/dashboard/coordenador/me', authMiddleware, async (req, res) => {
  try {
    const [coordRef] = await query(`SELECT id FROM coordinators WHERE user_id = ?`, [req.user.id]);
    if (!coordRef) return res.status(404).json({ erro: 'Coordenador não encontrado' });

    const coordId = coordRef.id;

    const [coord] = await query(
      `SELECT co.id, co.nome, co.curso_id, c.nome AS curso_nome, c.carga
       FROM coordinators co JOIN courses c ON c.id = co.curso_id
       WHERE co.id = ?`,
      [coordId]
    );
    if (!coord) return res.status(404).json({ erro: 'Coordenador não encontrado' });

    const cursoId = coord.curso_id;

    const [metricas] = await query(
      `SELECT
         COUNT(*) AS total,
         SUM(submission_status='PENDING')  AS pendentes,
         SUM(submission_status='APPROVED') AS aprovadas,
         SUM(submission_status='REJECTED') AS rejeitadas,
         ROUND(AVG(CASE WHEN submission_status IN ('APPROVED','REJECTED')
               THEN DATEDIFF(created_at, submission_date) END), 1) AS tempo_medio_dias
       FROM submissions WHERE curso_id = ?`,
      [cursoId]
    );

    const riscos = await query(
      `SELECT cr.nivel_risco, COUNT(*) AS qtd
       FROM classificacao_risco cr WHERE cr.curso_id = ?
       GROUP BY cr.nivel_risco`,
      [cursoId]
    );

    const insights = await query(
      `SELECT titulo, descricao, nivel_alerta, data_geracao
       FROM insights
       WHERE perfil_destino = 'coordenador'
         AND (referencia_id = ? OR referencia_id IS NULL)
       ORDER BY nivel_alerta DESC, data_geracao DESC`,
      [cursoId]
    );

    const recomendacoes = await query(
      `SELECT titulo, recomendacao, motivo, prioridade, data_geracao
       FROM recomendacoes
       WHERE perfil_destino = 'coordenador' AND referencia_id = ?
       ORDER BY FIELD(prioridade,'alta','media','baixa')`,
      [coordId]
    );

    const categorias = await query(
      `SELECT category,
              COUNT(*) AS total,
              SUM(submission_status='REJECTED') AS rejeitadas,
              ROUND(SUM(submission_status='REJECTED')*100.0/COUNT(*),1) AS taxa_rejeicao
       FROM submissions WHERE curso_id = ?
       GROUP BY category ORDER BY taxa_rejeicao DESC`,
      [cursoId]
    );

    res.json({
      coordenador: { id: coord.id, nome: coord.nome, curso: coord.curso_nome },
      metricas: metricas || {},
      riscos,
      categorias,
      insights,
      recomendacoes,
    });
  } catch (err) {
    console.error('[DS] Erro /dashboard/coordenador/me:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar dashboard do coordenador' });
  }
});

// ─── GET /api/dashboard/coordenador/:id ───────────────────────────────────────
router.get('/dashboard/coordenador/:id', async (req, res) => {
  const coordId = req.params.id;
  try {
    const [coord] = await query(
      `SELECT co.id, co.nome, co.curso_id, c.nome AS curso_nome, c.carga
       FROM coordinators co JOIN courses c ON c.id = co.curso_id
       WHERE co.id = ?`,
      [coordId]
    );
    if (!coord) return res.status(404).json({ erro: 'Coordenador não encontrado' });

    const cursoId = coord.curso_id;

    const [metricas] = await query(
      `SELECT
         COUNT(*) AS total,
         SUM(submission_status='PENDING')  AS pendentes,
         SUM(submission_status='APPROVED') AS aprovadas,
         SUM(submission_status='REJECTED') AS rejeitadas,
         ROUND(AVG(CASE WHEN submission_status IN ('APPROVED','REJECTED')
               THEN DATEDIFF(created_at, submission_date) END), 1) AS tempo_medio_dias
       FROM submissions WHERE curso_id = ?`,
      [cursoId]
    );

    const riscos = await query(
      `SELECT cr.nivel_risco, COUNT(*) AS qtd
       FROM classificacao_risco cr WHERE cr.curso_id = ?
       GROUP BY cr.nivel_risco`,
      [cursoId]
    );

    const insights = await query(
      `SELECT titulo, descricao, nivel_alerta, data_geracao
       FROM insights
       WHERE perfil_destino = 'coordenador'
         AND (referencia_id = ? OR referencia_id IS NULL)
       ORDER BY nivel_alerta DESC, data_geracao DESC`,
      [cursoId]
    );

    const recomendacoes = await query(
      `SELECT titulo, recomendacao, motivo, prioridade, data_geracao
       FROM recomendacoes
       WHERE perfil_destino = 'coordenador' AND referencia_id = ?
       ORDER BY FIELD(prioridade,'alta','media','baixa')`,
      [coordId]
    );

    const categorias = await query(
      `SELECT category,
              COUNT(*) AS total,
              SUM(submission_status='REJECTED') AS rejeitadas,
              ROUND(SUM(submission_status='REJECTED')*100.0/COUNT(*),1) AS taxa_rejeicao
       FROM submissions WHERE curso_id = ?
       GROUP BY category ORDER BY taxa_rejeicao DESC`,
      [cursoId]
    );

    res.json({
      coordenador: { id: coord.id, nome: coord.nome, curso: coord.curso_nome },
      metricas: metricas || {},
      riscos,
      categorias,
      insights,
      recomendacoes,
    });
  } catch (err) {
    console.error('[DS] Erro /dashboard/coordenador:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar dashboard do coordenador' });
  }
});

// ─── GET /api/dashboard/superadmin ────────────────────────────────────────────
router.get('/dashboard/superadmin', async (req, res) => {
  try {
    const [totais] = await query(
      `SELECT
         (SELECT COUNT(*) FROM courses)      AS total_cursos,
         (SELECT COUNT(*) FROM students)     AS total_alunos,
         (SELECT COUNT(*) FROM coordinators) AS total_coordenadores,
         (SELECT COUNT(*) FROM submissions)  AS total_submissoes,
         (SELECT COUNT(*) FROM submissions WHERE submission_status='PENDING')  AS pendentes,
         (SELECT COUNT(*) FROM submissions WHERE submission_status='APPROVED') AS aprovadas,
         (SELECT COUNT(*) FROM submissions WHERE submission_status='REJECTED') AS rejeitadas`
    );

    const cursos = await query(
      `SELECT c.id, c.nome,
              COUNT(s.submission_id)                        AS total_sub,
              SUM(s.submission_status='PENDING')            AS pendentes,
              SUM(s.submission_status='APPROVED')           AS aprovadas,
              ROUND(SUM(s.submission_status='APPROVED')*100.0/COUNT(*),1) AS taxa_aprovacao,
              ROUND(AVG(CASE WHEN s.submission_status IN ('APPROVED','REJECTED')
                    THEN DATEDIFF(s.created_at, s.submission_date) END),1) AS tempo_medio
       FROM courses c
       LEFT JOIN submissions s ON s.curso_id = c.id
       GROUP BY c.id, c.nome`
    );

    const insights = await query(
      `SELECT titulo, descricao, nivel_alerta, data_geracao
       FROM insights WHERE perfil_destino IN ('superadmin','geral')
       ORDER BY nivel_alerta DESC, data_geracao DESC`
    );

    const recomendacoes = await query(
      `SELECT titulo, recomendacao, motivo, prioridade, data_geracao
       FROM recomendacoes WHERE perfil_destino = 'superadmin'
       ORDER BY FIELD(prioridade,'alta','media','baixa')`
    );

    const riscos = await query(
      `SELECT nivel_risco, COUNT(*) AS qtd
       FROM classificacao_risco GROUP BY nivel_risco`
    );

    const [ultimaPipeline] = await query(
      `SELECT nome_pipeline, status_execucao, fim_execucao, quantidade_registros_processados
       FROM pipeline_execucoes ORDER BY inicio_execucao DESC LIMIT 1`
    );

    res.json({ totais, cursos, insights, recomendacoes, riscos, ultimaPipeline });
  } catch (err) {
    console.error('[DS] Erro /dashboard/superadmin:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar dashboard do superadmin' });
  }
});

// ─── GET /api/insights/aluno/:id ─────────────────────────────────────────────
router.get('/insights/aluno/:id', async (req, res) => {
  try {
    const rows = await query(
      `SELECT titulo, descricao, nivel_alerta, tipo_insight, data_geracao
       FROM insights
       WHERE perfil_destino = 'aluno' AND referencia_id = ?
       ORDER BY data_geracao DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar insights do aluno' });
  }
});

// ─── GET /api/insights/curso/:id ─────────────────────────────────────────────
router.get('/insights/curso/:id', async (req, res) => {
  try {
    const rows = await query(
      `SELECT titulo, descricao, nivel_alerta, tipo_insight, data_geracao
       FROM insights
       WHERE referencia_tipo = 'curso' AND referencia_id = ?
       ORDER BY data_geracao DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar insights do curso' });
  }
});

// ─── GET /api/recomendacoes/aluno/:id ────────────────────────────────────────
router.get('/recomendacoes/aluno/:id', async (req, res) => {
  try {
    const rows = await query(
      `SELECT titulo, recomendacao, motivo, prioridade, data_geracao
       FROM recomendacoes
       WHERE perfil_destino = 'aluno' AND referencia_id = ?
       ORDER BY FIELD(prioridade,'alta','media','baixa')`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar recomendações do aluno' });
  }
});

// ─── GET /api/riscos/alunos ───────────────────────────────────────────────────
router.get('/riscos/alunos', async (req, res) => {
  try {
    const rows = await query(
      `SELECT cr.id, cr.aluno_id, st.nome AS aluno_nome,
              c.nome AS curso_nome,
              cr.percentual_conclusao,
              cr.submissoes_pendentes,
              cr.submissoes_rejeitadas,
              cr.dias_sem_submeter,
              cr.nivel_risco,
              cr.justificativa,
              cr.data_calculo
       FROM classificacao_risco cr
       JOIN students st ON st.student_id = cr.aluno_id
       JOIN courses c ON c.id = cr.curso_id
       ORDER BY FIELD(cr.nivel_risco,'alto','medio','baixo'), cr.percentual_conclusao ASC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar classificação de risco' });
  }
});

// ─── POST /api/pipeline/executar ─────────────────────────────────────────────
router.post('/pipeline/executar', (req, res) => {
  const scriptPath = path.join(__dirname, '..', 'python_datascience', 'executar_pipeline.py');
  const python = process.env.PYTHON_BIN || 'python3';

  execFile(python, [scriptPath], { timeout: 60000 }, (err, stdout, stderr) => {
    if (err) {
      console.error('[DS] Erro ao executar pipeline:', err.message);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Falha ao executar a pipeline.',
        erro: err.message,
      });
    }
    res.json({
      sucesso: true,
      mensagem: 'Pipeline executada com sucesso.',
      saida: stdout,
    });
  });
});

module.exports = router;