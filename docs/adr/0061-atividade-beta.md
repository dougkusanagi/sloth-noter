# 0061 — Atividade agregada do beta

Aceito em 2026-12-18.

Para estimar o uso sem criar eventos no aplicativo nem gravar um histórico de atividade no banco, usamos as requisições que o servidor já recebe.

O painel usa a atividade autenticada na memória de cada instância para contar até 500 contas distintas em 15 minutos. Só o total é incluído nessa métrica. Os identificadores não vão para o relatório de atividade nem para uma nova tabela.

Os totais de instâncias distintas não podem ser somados como usuários únicos. Reiniciar uma instância zera seus contadores.
