"""
gerar_recomendacoes.py
======================
Script de Data Science — TechNova
Responsável por:
  1. Conectar ao banco MySQL
  2. Aplicar regras de negócio para cada perfil (aluno, coordenador, superadmin)
  3. Gerar recomendações automáticas personalizadas
  4. Salvar os resultados na tabela `recomendacoes`
  5. Registrar a execução na tabela `pipeline_execucoes`

Regras implementadas:

  ALUNO:
    Regra A1 — Aluno com menos de 50% das horas e sem submissão recente (> 30 dias)
    Regra A2 — Aluno com categoria deficiente (< 30% do limite da categoria)
    Regra A3 — Aluno com muitas rejeições (>= 3)

  COORDENADOR:
    Regra C1 — Submissão pendente há mais de 7 dias
    Regra C2 — Categoria com taxa de rejeição acima da média do curso

  SUPERADMIN:
    Regra S1 — Curso com tempo médio de validação acima da média institucional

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

NOME_PIPELINE = "gerar_recomendacoes"

# ─── Utilitários ──────────────────────────────────────────────────────────────

def conectar():
    return mysql.connector.connect(**DB_CONFIG)


def registrar_inicio(cursor):
    cursor.execute(
        """INSERT INTO pipeline_execucoes
           (nome_pipeline, status_execucao, inicio_execucao)
           VALUES (%s, 'em_execucao', %s)""",
        (NOME_PIPELINE, datetime.now())
    )
    return cursor.lastrowid


def registrar_fim(cursor, exec_id, status, qtd, mensagem=""):
    cursor.execute(
        """UPDATE pipeline_execucoes
           SET status_execucao = %s,
               fim_execucao = %s,
               quantidade_registros_processados = %s,
               mensagem = %s
           WHERE id = %s""",
        (status, datetime.now(), qtd, mensagem, exec_id)
    )


def limpar_recomendacoes_anteriores(cursor):
    cursor.execute("DELETE FROM recomendacoes")


def salvar_recomendacao(cursor, perfil, ref_id, titulo, recomendacao, motivo, prioridade):
    cursor.execute(
        """INSERT INTO recomendacoes
           (perfil_destino, referencia_id, titulo, recomendacao, motivo, prioridade, data_geracao)
           VALUES (%s, %s, %s, %s, %s, %s, %s)""",
        (perfil, ref_id, titulo, recomendacao, motivo, prioridade, datetime.now())
    )


# ─── Regras para ALUNO ────────────────────────────────────────────────────────

def regras_aluno(cursor):
    geradas = 0

    cursor.execute(
        """SELECT st.student_id, st.nome, st.curso_id, c.carga,
                  COALESCE(aprov.total_horas, 0)      AS horas_aprovadas,
                  COALESCE(pend.qtd_pendentes, 0)     AS qtd_pendentes,
                  COALESCE(rej.qtd_rejeitadas, 0)     AS qtd_rejeitadas,
                  COALESCE(ultima.dias_sem_sub, 9999) AS dias_sem_sub
           FROM students st
           JOIN courses c ON c.id = st.curso_id
           LEFT JOIN (
               SELECT student_id, SUM(approved_hours) AS total_horas
               FROM submissions WHERE submission_status = 'APPROVED'
               GROUP BY student_id
           ) aprov ON aprov.student_id = st.student_id
           LEFT JOIN (
               SELECT student_id, COUNT(*) AS qtd_pendentes
               FROM submissions WHERE submission_status = 'PENDING'
               GROUP BY student_id
           ) pend ON pend.student_id = st.student_id
           LEFT JOIN (
               SELECT student_id, COUNT(*) AS qtd_rejeitadas
               FROM submissions WHERE submission_status = 'REJECTED'
               GROUP BY student_id
           ) rej ON rej.student_id = st.student_id
           LEFT JOIN (
               SELECT student_id,
                      DATEDIFF(CURDATE(), MAX(submission_date)) AS dias_sem_sub
               FROM submissions
               GROUP BY student_id
           ) ultima ON ultima.student_id = st.student_id"""
    )
    alunos = cursor.fetchall()

    for aluno in alunos:
        aluno_id, nome, curso_id, carga, horas_aprov, qtd_pend, qtd_rej, dias_sem = aluno
        pct = round(float(horas_aprov) * 100.0 / float(carga), 1) if carga > 0 else 0

        # ── Regra A1 ─────────────────────────────────────────────────────────
        if pct < 50 and dias_sem > 30:
            salvar_recomendacao(
                cursor,
                perfil="aluno",
                ref_id=aluno_id,
                titulo="Retome suas submissões",
                recomendacao=(
                    "Você está abaixo do progresso esperado e há mais de 30 dias sem enviar "
                    "atividades. Recomenda-se submeter novas atividades nas próximas semanas."
                ),
                motivo=(
                    f"Regra A1: progresso atual {pct}% (abaixo de 50%) "
                    f"e {dias_sem} dias sem submissão (acima de 30 dias)."
                ),
                prioridade="alta" if pct < 30 else "media",
            )
            geradas += 1

        # ── Regra A2 ─────────────────────────────────────────────────────────
        cursor.execute(
            """SELECT ra.categoria, ra.carga_horaria,
                      COALESCE(SUM(CASE WHEN s.submission_status='APPROVED'
                                   THEN s.approved_hours ELSE 0 END), 0) AS aprovadas
               FROM regras_atividades ra
               LEFT JOIN submissions s
                 ON s.category = ra.categoria
                AND s.student_id = %s AND s.curso_id = %s
               WHERE ra.curso_id = %s
               GROUP BY ra.categoria, ra.carga_horaria""",
            (aluno_id, curso_id, curso_id)
        )
        categorias = cursor.fetchall()
        for cat in categorias:
            cat_nome, limite, aprovadas_cat = cat
            if limite > 0 and float(aprovadas_cat) < (float(limite) * 0.3):
                salvar_recomendacao(
                    cursor,
                    perfil="aluno",
                    ref_id=aluno_id,
                    titulo=f"Invista na categoria '{cat_nome}'",
                    recomendacao=(
                        f"Você possui apenas {aprovadas_cat}h aprovadas em '{cat_nome}' "
                        f"(limite: {limite}h). Considere submeter atividades nessa categoria."
                    ),
                    motivo=(
                        f"Regra A2: horas aprovadas em '{cat_nome}' ({aprovadas_cat}h) "
                        f"representam menos de 30% do limite ({limite}h)."
                    ),
                    prioridade="media",
                )
                geradas += 1

        # ── Regra A3 ─────────────────────────────────────────────────────────
        if qtd_rej >= 3:
            salvar_recomendacao(
                cursor,
                perfil="aluno",
                ref_id=aluno_id,
                titulo="Atenção às rejeições",
                recomendacao=(
                    "Você possui várias submissões rejeitadas. Revise os feedbacks dos "
                    "coordenadores antes de reenviar atividades."
                ),
                motivo=(
                    f"Regra A3: {qtd_rej} submissões rejeitadas "
                    f"(limite para alerta: 3 rejeições)."
                ),
                prioridade="alta",
            )
            geradas += 1

    return geradas


# ─── Regras para COORDENADOR ──────────────────────────────────────────────────

def regras_coordenador(cursor):
    geradas = 0

    # ── Regra C1 ─────────────────────────────────────────────────────────────
    cursor.execute(
        """SELECT co.id AS coord_id, co.nome AS coord_nome,
                  c.nome AS curso_nome,
                  COUNT(s.submission_id) AS qtd_antigas
           FROM submissions s
           JOIN courses c ON c.id = s.curso_id
           JOIN coordinators co ON co.curso_id = s.curso_id
           WHERE s.submission_status = 'PENDING'
             AND DATEDIFF(CURDATE(), s.submission_date) > 7
           GROUP BY co.id, co.nome, c.nome
           HAVING qtd_antigas >= 1"""
    )
    rows = cursor.fetchall()
    for row in rows:
        coord_id, coord_nome, curso_nome, qtd = row
        prioridade = "alta" if qtd >= 5 else "media"
        salvar_recomendacao(
            cursor,
            perfil="coordenador",
            ref_id=coord_id,
            titulo="Submissões antigas aguardando análise",
            recomendacao=(
                f"Existem {qtd} submissão(ões) pendentes há mais de 7 dias no curso "
                f"'{curso_nome}'. Priorize a análise dessas atividades."
            ),
            motivo=(
                f"Regra C1: {qtd} submissões do curso '{curso_nome}' aguardam há mais de 7 dias."
            ),
            prioridade=prioridade,
        )
        geradas += 1

    # ── Regra C2 ─────────────────────────────────────────────────────────────
    cursor.execute(
        """SELECT s.curso_id, c.nome AS curso_nome,
                  s.category,
                  COUNT(*) AS total,
                  SUM(s.submission_status = 'REJECTED') AS rejeitadas,
                  ROUND(SUM(s.submission_status='REJECTED') * 100.0 / COUNT(*), 1) AS taxa_rej
           FROM submissions s
           JOIN courses c ON c.id = s.curso_id
           GROUP BY s.curso_id, c.nome, s.category
           HAVING total >= 2"""
    )
    rows = cursor.fetchall()

    medias = {}
    for row in rows:
        cid = row[0]
        taxa = row[5]
        if cid not in medias:
            medias[cid] = []
        if taxa is not None:
            medias[cid].append(taxa)
    medias = {cid: sum(vals)/len(vals) for cid, vals in medias.items() if vals}

    for row in rows:
        curso_id, curso_nome, categoria, total, rejeitadas, taxa_rej = row
        if taxa_rej is None:
            continue
        media_curso = medias.get(curso_id, 0)
        if taxa_rej > media_curso and taxa_rej >= 20:
            cursor.execute(
                "SELECT id FROM coordinators WHERE curso_id = %s LIMIT 1", (curso_id,)
            )
            coord_row = cursor.fetchone()
            coord_id = coord_row[0] if coord_row else None
            salvar_recomendacao(
                cursor,
                perfil="coordenador",
                ref_id=coord_id,
                titulo=f"Alta rejeição em '{categoria}'",
                recomendacao=(
                    f"A categoria '{categoria}' do curso '{curso_nome}' apresenta "
                    f"taxa de rejeição de {taxa_rej}% (acima da média do curso: "
                    f"{round(media_curso, 1)}%). Considere revisar os critérios de avaliação."
                ),
                motivo=(
                    f"Regra C2: taxa de rejeição ({taxa_rej}%) em '{categoria}' "
                    f"supera a média do curso ({round(media_curso, 1)}%)."
                ),
                prioridade="media",
            )
            geradas += 1

    return geradas


# ─── Regras para SUPERADMIN ───────────────────────────────────────────────────

def regras_superadmin(cursor):
    geradas = 0

    # ── Regra S1 ─────────────────────────────────────────────────────────────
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
    if rows:
        medias = [r[2] for r in rows if r[2] is not None]
        if medias:
            media_geral = sum(medias) / len(medias)
            for row in rows:
                curso_id, curso_nome, media_dias = row
                if media_dias is None:
                    continue
                if media_dias > media_geral:
                    salvar_recomendacao(
                        cursor,
                        perfil="superadmin",
                        ref_id=curso_id,
                        titulo=f"Tempo de validação elevado — {curso_nome}",
                        recomendacao=(
                            f"O curso '{curso_nome}' possui tempo médio de validação de "
                            f"{media_dias} dia(s), acima da média institucional de "
                            f"{round(media_geral, 1)} dia(s). "
                            "Recomenda-se acompanhamento da secretaria."
                        ),
                        motivo=(
                            f"Regra S1: tempo médio ({media_dias} dias) supera "
                            f"a média institucional ({round(media_geral, 1)} dias)."
                        ),
                        prioridade="media",
                    )
                    geradas += 1

    return geradas


# ─── Ponto de entrada ─────────────────────────────────────────────────────────

def main():
    print(f"[{datetime.now()}] Iniciando pipeline: {NOME_PIPELINE}")
    conn = None
    exec_id = None
    total = 0

    try:
        conn = conectar()
        cursor = conn.cursor()

        exec_id = registrar_inicio(cursor)
        conn.commit()
        print(f"  → Execução registrada com ID {exec_id}")

        limpar_recomendacoes_anteriores(cursor)

        total += regras_aluno(cursor)
        print(f"  → Recomendações para alunos geradas")

        n = regras_coordenador(cursor)
        total += n
        print(f"  → Recomendações para coordenadores geradas")

        n = regras_superadmin(cursor)
        total += n
        print(f"  → Recomendações para superadmin geradas")

        registrar_fim(cursor, exec_id, "sucesso", total,
                      f"{total} recomendações geradas com sucesso.")
        conn.commit()

        print(f"  → Total: {total} recomendações salvas no banco.")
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