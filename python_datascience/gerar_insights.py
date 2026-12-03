"""
gerar_insights.py
=================
Script de Data Science — TechNova
Responsável por:
  1. Conectar ao banco MySQL
  2. Calcular métricas estatísticas sobre alunos, cursos e submissões
  3. Gerar frases automáticas de análise (insights)
  4. Salvar os resultados na tabela `insights`
  5. Registrar a execução na tabela `pipeline_execucoes`

Métricas calculadas (mínimo 8):
  1. Total de submissões por curso
  2. Total de submissões por categoria
  3. Taxa de aprovação geral
  4. Taxa de rejeição geral
  5. Submissões pendentes totais e por curso
  6. Tempo médio de validação (dias entre submissão e aprovação/rejeição)
  7. Horas médias aprovadas por submissão
  8. Alunos com baixo progresso (< 40% da carga exigida)
  9. Categorias com maior índice de rejeição
  10. Progresso individual de cada aluno por categoria

Autor: Equipe TechNova
"""

import mysql.connector
import os
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env'))
from datetime import datetime

# ─── Configuração de conexão ───────────────────────────────────────────────────
DB_CONFIG = {
    "host":     os.getenv("DB_HOST",     "127.0.0.1"),
    "port":     int(os.getenv("DB_PORT", "3306")),
    "user":     os.getenv("DB_USER",     "root"),
    "password": os.getenv("DB_PASSWORD", ""),
    "database": os.getenv("DB_NAME",     "TechNova"),
}

NOME_PIPELINE = "gerar_insights"

# ─── Utilitários ──────────────────────────────────────────────────────────────

def conectar():
    """Abre e retorna uma conexão com o banco de dados."""
    return mysql.connector.connect(**DB_CONFIG)


def registrar_inicio(cursor):
    """Insere o registro de início da pipeline e retorna o ID gerado."""
    cursor.execute(
        """INSERT INTO pipeline_execucoes
           (nome_pipeline, status_execucao, inicio_execucao)
           VALUES (%s, 'em_execucao', %s)""",
        (NOME_PIPELINE, datetime.now())
    )
    return cursor.lastrowid


def registrar_fim(cursor, exec_id, status, qtd, mensagem=""):
    """Atualiza o registro de execução com status final."""
    cursor.execute(
        """UPDATE pipeline_execucoes
           SET status_execucao = %s,
               fim_execucao = %s,
               quantidade_registros_processados = %s,
               mensagem = %s
           WHERE id = %s""",
        (status, datetime.now(), qtd, mensagem, exec_id)
    )


def limpar_insights_anteriores(cursor):
    """Remove insights gerados anteriormente para não duplicar."""
    cursor.execute("DELETE FROM insights")


def salvar_insight(cursor, perfil, ref_tipo, ref_id, tipo, titulo, descricao, alerta, valor=None):
    """Insere um insight na tabela."""
    cursor.execute(
        """INSERT INTO insights
           (perfil_destino, referencia_tipo, referencia_id,
            tipo_insight, titulo, descricao, nivel_alerta, valor_numerico, data_geracao)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (perfil, ref_tipo, ref_id, tipo, titulo, descricao, alerta, valor, datetime.now())
    )


# ─── Cálculo das métricas e geração de insights ───────────────────────────────

def gerar_insights_gerais(cursor):
    """Insights gerais do sistema (perfil: geral / superadmin)."""
    insights_gerados = 0

    # ── Métrica 1: Total de submissões por curso ─────────────────────────────
    cursor.execute(
        """SELECT c.nome, COUNT(s.submission_id) AS total
           FROM submissions s
           JOIN courses c ON c.id = s.curso_id
           GROUP BY c.id, c.nome
           ORDER BY total DESC"""
    )
    rows = cursor.fetchall()
    for row in rows:
        curso_nome, total = row
        descricao = (
            f"O curso '{curso_nome}' possui {total} submissão(ões) registrada(s) no sistema."
        )
        salvar_insight(
            cursor,
            perfil="superadmin",
            ref_tipo="curso",
            ref_id=None,
            tipo="volume_submissoes",
            titulo=f"Volume de submissões — {curso_nome}",
            descricao=descricao,
            alerta="info",
            valor=total,
        )
        insights_gerados += 1

    # ── Métrica 2: Total de submissões por categoria ──────────────────────────
    cursor.execute(
        """SELECT category,
                  COUNT(*) AS total,
                  ROUND(COUNT(*) * 100.0 / (SELECT COUNT(*) FROM submissions), 1) AS pct
           FROM submissions
           GROUP BY category
           ORDER BY total DESC"""
    )
    rows = cursor.fetchall()
    for row in rows:
        categoria, total, pct = row
        descricao = (
            f"A categoria '{categoria}' representa {pct}% das submissões ({total} no total)."
        )
        salvar_insight(
            cursor,
            perfil="superadmin",
            ref_tipo="categoria",
            ref_id=None,
            tipo="volume_categoria",
            titulo=f"Participação da categoria '{categoria}'",
            descricao=descricao,
            alerta="info",
            valor=pct,
        )
        insights_gerados += 1

    # ── Métrica 3 & 4: Taxa de aprovação e rejeição ───────────────────────────
    cursor.execute(
        """SELECT
               COUNT(*) AS total,
               SUM(submission_status = 'APPROVED') AS aprovadas,
               SUM(submission_status = 'REJECTED') AS rejeitadas,
               SUM(submission_status = 'PENDING')  AS pendentes
           FROM submissions"""
    )
    row = cursor.fetchone()
    total, aprovadas, rejeitadas, pendentes = row
    if total and total > 0:
        taxa_aprov = round(float(aprovadas) * 100.0 / float(total), 1)
        taxa_rejeicao = round(float(rejeitadas) * 100.0 / float(total), 1)

        salvar_insight(
            cursor,
            perfil="geral", ref_tipo=None, ref_id=None,
            tipo="taxa_aprovacao",
            titulo="Taxa de aprovação geral",
            descricao=f"{taxa_aprov}% das submissões foram aprovadas ({aprovadas} de {total}).",
            alerta="info" if taxa_aprov >= 60 else "medio",
            valor=taxa_aprov,
        )
        salvar_insight(
            cursor,
            perfil="geral", ref_tipo=None, ref_id=None,
            tipo="taxa_rejeicao",
            titulo="Taxa de rejeição geral",
            descricao=f"{taxa_rejeicao}% das submissões foram rejeitadas ({rejeitadas} de {total}).",
            alerta="info" if taxa_rejeicao < 20 else "alto",
            valor=taxa_rejeicao,
        )
        insights_gerados += 2

    # ── Métrica 5: Submissões pendentes por curso ─────────────────────────────
    cursor.execute(
        """SELECT c.id, c.nome, COUNT(*) AS pendentes
           FROM submissions s
           JOIN courses c ON c.id = s.curso_id
           WHERE s.submission_status = 'PENDING'
           GROUP BY c.id, c.nome
           ORDER BY pendentes DESC"""
    )
    rows = cursor.fetchall()
    for row in rows:
        curso_id, curso_nome, pendentes = row
        alerta = "alto" if pendentes >= 10 else ("medio" if pendentes >= 5 else "info")
        descricao = (
            f"O curso '{curso_nome}' possui {pendentes} submissão(ões) aguardando análise."
        )
        salvar_insight(
            cursor,
            perfil="coordenador", ref_tipo="curso", ref_id=curso_id,
            tipo="submissoes_pendentes",
            titulo=f"Submissões pendentes — {curso_nome}",
            descricao=descricao,
            alerta=alerta,
            valor=pendentes,
        )
        insights_gerados += 1

    # ── Métrica 6: Tempo médio de validação ───────────────────────────────────
    cursor.execute(
        """SELECT c.id, c.nome,
                  ROUND(AVG(DATEDIFF(s.created_at, s.submission_date)), 1) AS media_dias
           FROM submissions s
           JOIN courses c ON c.id = s.curso_id
           WHERE s.submission_status IN ('APPROVED','REJECTED')
             AND s.submission_date IS NOT NULL
           GROUP BY c.id, c.nome"""
    )
    rows = cursor.fetchall()
    media_geral = None
    if rows:
        media_geral = sum(r[2] for r in rows if r[2]) / len(rows)
        for row in rows:
            curso_id, curso_nome, media_dias = row
            if media_dias is None:
                continue
            acima = media_dias > media_geral
            alerta = "medio" if acima else "info"
            descricao = (
                f"O curso '{curso_nome}' possui tempo médio de validação de {media_dias} dia(s). "
                + ("Acima da média institucional." if acima else "Dentro da média institucional.")
            )
            salvar_insight(
                cursor,
                perfil="superadmin", ref_tipo="curso", ref_id=curso_id,
                tipo="tempo_validacao",
                titulo=f"Tempo médio de validação — {curso_nome}",
                descricao=descricao,
                alerta=alerta,
                valor=media_dias,
            )
            insights_gerados += 1

    # ── Métrica 7: Horas médias aprovadas por submissão ───────────────────────
    cursor.execute(
        """SELECT ROUND(AVG(approved_hours), 1) AS media_horas
           FROM submissions
           WHERE submission_status = 'APPROVED' AND approved_hours IS NOT NULL"""
    )
    row = cursor.fetchone()
    if row and row[0]:
        media_horas = row[0]
        salvar_insight(
            cursor,
            perfil="geral", ref_tipo=None, ref_id=None,
            tipo="horas_medias",
            titulo="Horas médias aprovadas por submissão",
            descricao=f"A média de horas aprovadas por submissão no sistema é de {media_horas}h.",
            alerta="info",
            valor=media_horas,
        )
        insights_gerados += 1

    # ── Métrica 8: Alunos com baixo progresso (< 40%) ─────────────────────────
    cursor.execute(
        """SELECT
               COUNT(*) AS total_alunos,
               SUM(CASE
                   WHEN c.carga > 0
                        AND (COALESCE(aprov.total_horas,0) / c.carga * 100) < 40
                   THEN 1 ELSE 0 END) AS baixo_progresso
           FROM students st
           JOIN courses c ON c.id = st.curso_id
           LEFT JOIN (
               SELECT student_id, SUM(approved_hours) AS total_horas
               FROM submissions
               WHERE submission_status = 'APPROVED'
               GROUP BY student_id
           ) aprov ON aprov.student_id = st.student_id"""
    )
    row = cursor.fetchone()
    if row:
        total_alunos, baixo = row
        baixo = baixo or 0
        pct_baixo = round(float(baixo) * 100.0 / float(total_alunos), 1) if total_alunos > 0 else 0
        alerta = "alto" if pct_baixo > 40 else ("medio" if pct_baixo > 20 else "info")
        salvar_insight(
            cursor,
            perfil="coordenador", ref_tipo=None, ref_id=None,
            tipo="baixo_progresso",
            titulo="Alunos com baixo progresso",
            descricao=(
                f"{baixo} aluno(s) ({pct_baixo}%) possuem menos de 40% da carga horária concluída."
            ),
            alerta=alerta,
            valor=pct_baixo,
        )
        insights_gerados += 1

    # ── Métrica 9: Categorias com maior taxa de rejeição ─────────────────────
    cursor.execute(
        """SELECT category,
                  COUNT(*) AS total,
                  SUM(submission_status = 'REJECTED') AS rejeitadas,
                  ROUND(SUM(submission_status = 'REJECTED') * 100.0 / COUNT(*), 1) AS taxa_rej
           FROM submissions
           GROUP BY category
           HAVING total >= 2
           ORDER BY taxa_rej DESC
           LIMIT 3"""
    )
    rows = cursor.fetchall()
    for row in rows:
        categoria, total, rejeitadas, taxa_rej = row
        alerta = "alto" if taxa_rej >= 30 else ("medio" if taxa_rej >= 15 else "info")
        descricao = (
            f"A categoria '{categoria}' apresenta taxa de rejeição de {taxa_rej}% "
            f"({rejeitadas} de {total} submissões rejeitadas)."
        )
        salvar_insight(
            cursor,
            perfil="coordenador", ref_tipo="categoria", ref_id=None,
            tipo="rejeicao_categoria",
            titulo=f"Alta rejeição — {categoria}",
            descricao=descricao,
            alerta=alerta,
            valor=taxa_rej,
        )
        insights_gerados += 1

    return insights_gerados


def gerar_insights_por_aluno(cursor):
    """Insights individuais para cada aluno (perfil: aluno)."""
    insights_gerados = 0

    cursor.execute(
        """SELECT st.student_id, st.nome, st.curso_id, c.carga,
                  COALESCE(aprov.total_horas, 0) AS horas_aprovadas
           FROM students st
           JOIN courses c ON c.id = st.curso_id
           LEFT JOIN (
               SELECT student_id, SUM(approved_hours) AS total_horas
               FROM submissions
               WHERE submission_status = 'APPROVED'
               GROUP BY student_id
           ) aprov ON aprov.student_id = st.student_id"""
    )
    alunos = cursor.fetchall()

    for aluno in alunos:
        aluno_id, nome, curso_id, carga, horas_aprovadas = aluno
        pct = round(float(horas_aprovadas) * 100.0 / float(carga), 1) if carga > 0 else 0

        alerta = "alto" if pct < 40 else ("medio" if pct < 70 else "info")
        descricao = (
            f"Você concluiu {pct}% da carga horária exigida "
            f"({horas_aprovadas}h de {carga}h)."
        )
        salvar_insight(
            cursor,
            perfil="aluno", ref_tipo="aluno", ref_id=aluno_id,
            tipo="progresso_individual",
            titulo="Seu progresso atual",
            descricao=descricao,
            alerta=alerta,
            valor=pct,
        )
        insights_gerados += 1

        cursor.execute(
            """SELECT ra.categoria, ra.carga_horaria,
                      COALESCE(SUM(CASE WHEN s.submission_status='APPROVED'
                                   THEN s.approved_hours ELSE 0 END), 0) AS aprovadas
               FROM regras_atividades ra
               LEFT JOIN submissions s
                 ON s.category = ra.categoria
                AND s.student_id = %s
                AND s.curso_id   = %s
               WHERE ra.curso_id = %s
               GROUP BY ra.categoria, ra.carga_horaria""",
            (aluno_id, curso_id, curso_id)
        )
        categorias = cursor.fetchall()
        for cat_row in categorias:
            cat_nome, limite, aprovadas_cat = cat_row
            if float(aprovadas_cat) < (float(limite) * 0.3):
                descricao_cat = (
                    f"Você possui apenas {aprovadas_cat}h aprovadas em '{cat_nome}' "
                    f"(limite: {limite}h). Considere submeter atividades nessa categoria."
                )
                salvar_insight(
                    cursor,
                    perfil="aluno", ref_tipo="aluno", ref_id=aluno_id,
                    tipo="categoria_deficiente",
                    titulo=f"Poucas horas em '{cat_nome}'",
                    descricao=descricao_cat,
                    alerta="medio",
                    valor=aprovadas_cat,
                )
                insights_gerados += 1

    return insights_gerados


# ─── Ponto de entrada ─────────────────────────────────────────────────────────

def main():
    print(f"[{datetime.now()}] Iniciando pipeline: {NOME_PIPELINE}")
    conn = None
    exec_id = None
    total_insights = 0

    try:
        conn = conectar()
        cursor = conn.cursor()

        exec_id = registrar_inicio(cursor)
        conn.commit()
        print(f"  → Execução registrada com ID {exec_id}")

        limpar_insights_anteriores(cursor)

        total_insights += gerar_insights_gerais(cursor)
        total_insights += gerar_insights_por_aluno(cursor)

        registrar_fim(cursor, exec_id, "sucesso", total_insights,
                      f"{total_insights} insights gerados com sucesso.")
        conn.commit()

        print(f"  → {total_insights} insights gerados e salvos no banco.")
        print(f"[{datetime.now()}] Pipeline concluída com sucesso.")

    except mysql.connector.Error as err:
        print(f"[ERRO] Falha no banco de dados: {err}")
        if conn and exec_id:
            try:
                cursor = conn.cursor()
                registrar_fim(cursor, exec_id, "erro", 0, str(err))
                conn.commit()
            except Exception:
                pass

    except Exception as ex:
        print(f"[ERRO] Erro inesperado: {ex}")

    finally:
        if conn and conn.is_connected():
            conn.close()
            print("  → Conexão encerrada.")


if __name__ == "__main__":
    main()