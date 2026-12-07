# Reformulação de Tarefas e Quadro (Kanban)

## Objetivo

Unificar e simplificar o fluxo de trabalho de tarefas entre os modos **Padrão** e **Quadro**, eliminar o conceito artificial de `tipo: tarefas` no frontmatter YAML e substituir o frontend manual de drag-and-drop do Kanban por uma biblioteca React madura, leve e confiável em desktop (WebKitGTK/Windows) e mobile.

## Problemas identificados no fluxo atual

1. **`tipo: tarefas` no frontmatter YAML cria dois mundos incompatíveis**:
   - Hoje `isTaskNote(body)` (`src/task-note.js`) restringe o resumo de tarefas sob o título, força um banner de "Converter em nota de tarefas" no Quadro e só sincroniza status ao mover tarefas entre seções `##` quando `tipo: tarefas` existe.
   - Polui o frontmatter (`tipo`, `criada`) de notas simples e faz a mesma tarefa se comportar de jeitos diferentes em duas notas com a mesma estrutura Markdown.
2. **Falta de coerência entre modo Padrão e modo Quadro**:
   - Concluir uma tarefa (`[x]`) ou mudar seu status no modo Padrão não a move para a coluna/seção correspondente (`## Concluído` / `## Fazendo` / `## Esperando`).
   - Em notas sem seções `##`, o Quadro pede conversão em vez de funcionar naturalmente.
3. **Frontend do Quadro frágil (`src/components/task-board.jsx`)**:
   - Usa HTML5 Drag-and-Drop manual (`application/x-sloth-card`), que falha ou engasga no WebKitGTK (Linux), não funciona em telas touch sem gestos paralelos e não oferece animação fluida de reordenação nem suporte completo a teclado.

## Decisões de arquitetura propostas

### 1. Remover a obrigatoriedade de `tipo: tarefas`

- **Qualquer nota com tarefas funciona igualmente em Padrão e em Quadro**, sem precisar de propriedade YAML.
- O modelo **Tarefas** passa a criar apenas o título + seções `## Fazer`, `## Fazendo`, `## Esperando`, `## Concluído` e ativar o modo Quadro em `preferences.boardNotes` (ADR 0041), sem escrever `tipo: tarefas`.
- **Inferência natural no Quadro**:
  - Se a nota tem seções `##`, cada seção `##` (exceto o arquivo morto) é uma coluna.
  - Se a nota tem tarefas soltas sem seções `##`, o Quadro exibe colunas virtuais por status (`Fazer`, `Fazendo`, `Esperando`, `Concluído`) e oferece um botão discreto para materializar as seções `##` na nota se a pessoa quiser personalizar colunas.
- **Compatibilidade retroativa**: notas existentes com `tipo: tarefas` continuam funcionando normalmente sem perda de dados; apenas removemos a exigência e o comando "Converter em nota de tarefas".
- Registrar a substituição do ADR 0033 em um novo ADR ao concluir a implementação.

### 2. Coerência bidirecional Padrão ↔ Quadro e auto-movimentação de concluídas

- **Preferência em Configurações**: _"Mover tarefas concluídas para `## Concluído`"_ (`prefs.moveCompletedTasks`, com suporte a `## Feito` / `## Concluído` / `## Done` conforme a nota e o idioma).
- **Comportamento quando habilitada**:
  - Ao marcar `[x]` no modo Padrão ou no Quadro, a tarefa (junto com suas sublinhas/subtarefas indentadas) é movida para o final (ou topo) da seção de concluídas — criando `## Concluído` ao fim da nota caso não exista — em **uma única transação com `Ctrl+Z`** e toast discreto com ação **Desfazer**.
  - Ao desmarcar `[ ]` uma tarefa dentro da seção de concluídas, ela volta para a primeira seção aberta (`## Fazer` ou primeira `##` não concluída).
- **Sincronização de status em notas com colunas conhecidas**:
  - Mudar o status de uma tarefa no modo Padrão (ex.: `Fazendo`, `Esperando`, `Feito`) move-a para a seção correspondente se ela existir na nota.
  - Mover o card para uma coluna conhecida no Quadro atualiza o status da tarefa no Markdown.

### 3. Nova base de frontend do Quadro com `@dnd-kit`

- **Biblioteca escolhida**: **`@dnd-kit/core`** + **`@dnd-kit/sortable`** + **`@dnd-kit/utilities`** (~14 kB gzip, React 19, Pointer + Touch + Keyboard sensors).
- **Motivos da escolha**:
  - Usa Pointer Events em vez de HTML5 DnD, eliminando bugs no WebKitGTK (Tauri Linux) e unificando mouse, trackpad, touch e teclado.
  - Suporte nativo a `DragOverlay` (feedback visual fluido sem pular layout), reordenação intra-coluna, movimentação inter-colunas e reordenação de colunas.
  - Zero opinião de CSS: preserva 100% dos tokens (`--paper`, `--well-bg`, `--edge`, `--accent`) e temas claro/escuro do Sloth Note.
  - Alternativas descartadas: libs de Kanban "prontas" (maioria desatualizada para React 19 e rígida demais para sincronização 1:1 com Markdown); `@atlaskit/pragmatic-drag-and-drop` (baseada em HTML5 DnD nativo, menos previsível no WebKitGTK).

### 4. Melhorias de usabilidade no Quadro e no modo Padrão

- **Captura rápida no topo de cada coluna** (Enter adiciona e mantém foco para a próxima tarefa).
- **Subtarefas no card**: exibir contador (`2/4`) e permitir expandir/marcar subtarefas sem sair do Quadro.
- **Coluna de concluídas recolhível / limitada** no Quadro (ex.: mostrar últimas 5–10 + botão "Ver todas") para evitar rolagem infinita.
- **Filtros rápidos consistentes** no topo da nota de tarefas (texto, Hoje/Atrasadas, ocultar concluídas) tanto no modo Padrão quanto no Quadro.

## Etapas de execução

1. [ ] **Modelagem pura (`src/task-note.js`, `src/task-board.js`)**: remover dependência de `isTaskNote`, criar mutação pura de auto-mover tarefa concluída/reaberta preservando subtarefas e cobrir com testes unitários.
2. [ ] **Preferência em Configurações**: adicionar toggle _"Mover tarefas concluídas para Concluído"_ em desktop e mobile, integrado ao `VisualEditor` e ao `TaskBoard` com `Ctrl+Z` e toast Desfazer.
3. [ ] **Reescrita do `TaskBoard` com `@dnd-kit`**: substituir o drag-and-drop manual em `src/components/task-board.jsx`, suportar colunas virtuais para notas sem `##`, `DragOverlay`, teclado, captura rápida, subtarefas e coluna de concluídas recolhível.
4. [ ] **Limpeza de referências a `tipo: tarefas`**: atualizar template Tarefas, resumo de tarefas, paleta de comandos, mobile e documentar novo ADR substituindo o ADR 0033.
5. [ ] **Validação visual e E2E**: testar drag-and-drop (desktop e mobile), coerência Padrão ↔ Quadro, desfazer e temas claro/escuro com capturas antes e depois.

## Próximo passo

Aprovar a remoção de `tipo: tarefas` e a preferência padrão de auto-movimentação de concluídas (ligada ou desligada por padrão) para iniciar a Etapa 1.
