# 0056 — Tarefas unificadas sem `tipo: tarefas` e Quadro com `@dnd-kit`

- Estado: aceito
- Data: 2026-12-07
- Substitui: [0033](0033-notas-de-tarefas-com-colunas-por-secao.md)

## Contexto

No [ADR 0033](0033-notas-de-tarefas-com-colunas-por-secao.md), o modo Quadro, o resumo de tarefas sob o título e a sincronização de status ao mover tarefas entre seções `##` exigiam a propriedade YAML `tipo: tarefas` (ou `type: tasks`). Na prática, isso criava dois comportamentos diferentes para notas com a mesma estrutura Markdown, poluía o frontmatter de notas simples e bloqueava o uso imediato do Quadro em notas comuns.

Além disso, o Quadro usava HTML5 Drag-and-Drop manual (`application/x-sloth-card`), que apresenta falhas no WebKitGTK (Linux), não suporta touch nem teclado de forma nativa e não oferecia feedback visual fluido durante o arraste.

## Decisão

1. **Remover a exigência de `tipo: tarefas`**:
   - Qualquer nota com tarefas funciona de forma coerente nos modos **Padrão** e **Quadro**, sem exigir propriedade YAML.
   - Se a nota possui seções `##`, cada seção `##` (exceto `## Arquivo`) é uma coluna do Quadro.
   - Se a nota não possui seções `##`, o Quadro exibe colunas virtuais por status (`Fazer`, `Fazendo`, `Esperando`, `Concluído`) com um botão opcional para materializar as seções `##` no Markdown.
   - O template **Tarefas** cria apenas `# Título` e as seções `## Fazer`, `## Fazendo`, `## Esperando` e `## Concluído`, ativando o modo Quadro via `preferences.boardNotes` sem escrever `tipo: tarefas`.
   - Notas antigas que já contenham `tipo: tarefas` continuam funcionando normalmente sem perda de dados.

2. **Sincronização bidirecional e auto-movimentação de concluídas**:
   - Nova preferência `prefs.moveCompletedTasks` (ligada por padrão): ao concluir uma tarefa (no modo Padrão ou no Quadro), move o item e suas sublinhas/subtarefas indentadas para a seção de concluídas (`## Concluído` / `## Feito` / `## Done`, criando `## Concluído` ao final se não existir), em uma única transação com `Ctrl+Z` e toast com botão **Desfazer**. Ao reabrir uma tarefa na seção de concluídas, devolve-a para a primeira seção aberta.
   - Alterar o status de uma tarefa no modo Padrão para um status que possua seção `##` correspondente move a tarefa para essa seção; mover um card no Quadro para uma coluna de status conhecido atualiza o status no Markdown.

3. **Reescrita do `TaskBoard` com `@dnd-kit`**:
   - Adotados `@dnd-kit/core`, `@dnd-kit/sortable` e `@dnd-kit/utilities` usando Pointer, Touch e Keyboard sensors e `DragOverlay`, eliminando a dependência do HTML5 DnD nativo.
   - Adicionados captura rápida no topo de cada coluna (Enter adiciona e mantém foco), contador e expansão interativa de subtarefas no card, coluna de concluídas recolhível/limitada com botão "Ver todas" e filtros rápidos (texto, Hoje/Atrasadas, ocultar concluídas).

## Alternativas consideradas

- **Manter `tipo: tarefas` opcional para recursos avançados**: descartada por manter dois comportamentos distintos para o mesmo Markdown.
- **Bibliotecas de Kanban prontas**: descartadas por rigidez na sincronização 1:1 com Markdown e incompatibilidades com React 19.
- **`@atlaskit/pragmatic-drag-and-drop`**: descartada por depender de HTML5 DnD nativo, menos previsível no WebKitGTK.

## Consequências

- Qualquer nota com tarefas ganha resumo sob o título e visualização em Quadro imediata, sem etapa de conversão.
- O arraste de cards funciona de forma consistente em Linux (WebKitGTK), Windows, mobile e teclado.
- O plano `docs/plans/tarefas-e-quadro.md` é encerrado após a conclusão desta entrega.
