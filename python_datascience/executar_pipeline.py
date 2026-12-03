"""
executar_pipeline.py
====================
Script orquestrador — TechNova Data Science
Executa todos os scripts da pipeline em sequência:
  1. gerar_insights.py
  2. gerar_recomendacoes.py
  3. classificar_risco.py

Uso:
  python executar_pipeline.py

Autor: Equipe TechNova
"""

import subprocess
import sys
import os
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env'))
from datetime import datetime

SCRIPTS = [
    "gerar_insights.py",
    "gerar_recomendacoes.py",
    "classificar_risco.py",
]

def main():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    print("=" * 55)
    print("  TechNova — Pipeline de Data Science")
    print(f"  Início: {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}")
    print("=" * 55)

    for script in SCRIPTS:
        caminho = os.path.join(base_dir, script)
        print(f"\n[→] Executando: {script}")
        print("-" * 40)

        resultado = subprocess.run(
            [sys.executable, caminho],
            capture_output=False,
        )

        if resultado.returncode != 0:
            print(f"[✗] FALHA em {script} (código {resultado.returncode})")
        else:
            print(f"[✓] {script} finalizado com sucesso.")

    print("\n" + "=" * 55)
    print(f"  Fim: {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}")
    print("  Pipeline completa.")
    print("=" * 55)


if __name__ == "__main__":
    main()