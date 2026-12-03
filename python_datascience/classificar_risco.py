"""
classificar_risco.py
====================
Script de Data Science — TechNova
Responsável por:
  1. Conectar ao banco MySQL
  2. Calcular a classificação de risco de cada aluno com base em 5 critérios
  3. Salvar a classificação na tabela `classificacao_risco`
  4. Registrar a execução na tabela `pipeline_execucoes`

Critérios de risco utilizados (mínimo 4 exigidos):
  C1 — Percentual de horas concluídas em relação à carga total do curso
  C2 — Quantidade de submissões pendentes
  C3 — Quantidade de rejeições
  C4 — Dias sem nova submissão
  C5 — Concentração em uma única categoria (acima de 80% das horas em um só tipo)

Regra de classificação:
  ALTO:
    • percentual de conclusão < 40%
    • E (mais de 30 dias sem submissão OU mais de 3 rejeições)

  MÉDIO:
    • percentual entre 40% e 75%
    • OU pendentes >= 3
    • OU rejeitadas >= 2
    • OU dias_sem_sub > 45

  BAIXO:
    • percentual >= 75%
    • E pendentes < 3
    • E rejeitadas < 2
    • E dias_sem_sub <= 45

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

NOME_PIPELINE = "classificar_risco"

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


def limpar_riscos_anteriores(cursor):
    cursor.execute("DELETE FROM classificacao_risco")


# ─── Lógica de classificação ──────────────────────────────────────────────────

def calcular_nivel_risco(pct, pendentes, rejeitadas, dias_sem, concentracao_alta):
    """
    Aplica as regras de negócio e retorna (nivel_risco, justificativa).
    """
    motivos = []

    # ── Critério C1 ───────────────────────────────────────────────────────────
    if pct < 40:
        motivos.append(f"apenas {pct}% da carga concluída (crítico: < 40%)")
    elif pct < 75:
        motivos.append(f"{pct}% da carga concluída (atenção: entre 40% e 75%)")

    # ── Critério C2 ───────────────────────────────────────────────────────────
    if pendentes >= 3:
        motivos.append(f"{pendentes} submissões pendentes")

    # ── Critério C3 ───────────────────────────────────────────────────────────
    if rejeitadas >= 3:
        motivos.append(f"{rejeitadas} submissões rejeitadas")
    elif rejeitadas >= 2:
        motivos.append(f"{rejeitadas} rejeições registradas")

    # ── Critério C4 ───────────────────────────────────────────────────────────
    if dias_sem >= 9999:
        motivos.append("nunca realizou uma submissão")
    elif dias_sem > 45:
        motivos.append(f"{dias_sem} dias sem nova submissão (acima de 45 dias)")
    elif dias_sem > 30:
        motivos.append(f"{dias_sem} dias sem nova submissão")

    # ── Critério C5 ───────────────────────────────────────────────────────────
    if concentracao_alta:
        motivos.append("concentração excessiva de horas em uma única categoria (> 80%)")

    # ── Aplicar regra ─────────────────────────────────────────────────────────
    if pct < 40 and (dias_sem > 30 or rejeitadas >= 3):
        nivel = "alto"
    elif pct >= 75 and pendentes < 3 and rejeitadas < 2 and dias_sem <= 45:
        nivel = "baixo"
    elif pct < 75 or pendentes >= 3 or rejeitadas >= 2 or dias_sem > 45:
        nivel = "medio"
    else:
        nivel = "baixo"

    justificativa = "; ".join(motivos) if motivos else "sem fatores de risco identificados"
    return nivel, justificativa


def verificar_concentracao(cursor, aluno_id):
    cursor.execute(
        """SELECT
               tot.total AS total,
               MAX(sub.cat_total) AS maior_cat
           FROM (
               SELECT SUM(approved_hours) AS cat_total
               FROM submissions
               WHERE student_id = %s AND submission_status = 'APPROVED'
               GROUP BY category
           ) sub
           CROSS JOIN (
               SELECT SUM(approved_hours) AS total
               FROM submissions
               WHERE student_id = %s AND submission_status = 'APPROVED'
           ) tot
           GROUP BY tot.total""",
        (aluno_id, aluno_id)
    )
    row = cursor.fetchone()
    if row and row[0] and row[0] > 0 and row[1]:
        return (float(row[1]) / float(row[0])) > 0.80
    return False


# ─── Processamento principal ──────────────────────────────────────────────────

def classificar_todos_alunos(cursor):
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
    processados = 0

    for aluno in alunos:
        aluno_id, nome, curso_id, carga, horas_aprov, pend, rej, dias_sem = aluno

        pct = round(float(horas_aprov) * 100.0 / float(carga), 1) if carga > 0 else 0.0
        concentracao = verificar_concentracao(cursor, aluno_id)

        nivel, justificativa = calcular_nivel_risco(pct, pend, rej, dias_sem, concentracao)

        cursor.execute(
            """INSERT INTO classificacao_risco
               (aluno_id, curso_id, percentual_conclusao,
                submissoes_pendentes, submissoes_rejeitadas,
                dias_sem_submeter, nivel_risco, justificativa, data_calculo)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                aluno_id, curso_id, pct,
                pend, rej,
                dias_sem if dias_sem < 9999 else None,
                nivel, justificativa, datetime.now()
            )
        )

        print(f"    Aluno #{aluno_id} ({nome}): {pct}% → risco {nivel.upper()}")
        processados += 1

    return processados


def exibir_sumario(cursor):
    cursor.execute(
        """SELECT nivel_risco, COUNT(*) AS qtd
           FROM classificacao_risco
           GROUP BY nivel_risco
           ORDER BY FIELD(nivel_risco, 'alto', 'medio', 'baixo')"""
    )
    rows = cursor.fetchall()
    print("\n  ── Distribuição de risco ──────────────────────")
    for row in rows:
        nivel, qtd = row
        print(f"     {nivel.upper():6s}: {qtd} aluno(s)")
    print("  ───────────────────────────────────────────────\n")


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

        limpar_riscos_anteriores(cursor)

        total = classificar_todos_alunos(cursor)
        exibir_sumario(cursor)

        registrar_fim(cursor, exec_id, "sucesso", total,
                      f"{total} alunos classificados com sucesso.")
        conn.commit()

        print(f"  → {total} aluno(s) classificado(s) e salvos no banco.")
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