# Referência: sidebar de tarefas do dia (a partir das notas)

## Objetivo

Adicionar uma sidebar lateral direita no Sloth Note para exibir e gerenciar as tarefas do dia coletadas automaticamente a partir das notas do usuário, usando como referência visual e de interação o painel lateral da interface abaixo.

![Referência visual da sidebar de tarefas do dia](../references/sidebar-tarefas-do-dia.png)

## Elementos da referência a aproveitar

1. **Cabeçalho do painel ("Seu dia" / "Hoje")**
   - Título do painel à esquerda e dia da semana + hora atual à direita.
   - Navegação em pílulas/segmentos no topo para alternar a visão:
     - **Esta semana** (visão por dia com calendário semanal);
     - **A fazer** (com contador de pendentes);
     - **Concluídas** (com contador de concluídas).

2. **Faixa de calendário semanal**
   - Grade horizontal compacta com os dias da semana (`HOJE`, `SÁB`, `DOM`, `SEG`, `TER`, `QUA`).
   - Dia selecionado em destaque.
   - Pequenos pontos indicadores abaixo do número do dia mostrando quantidade/presença de tarefas agendadas naquele dia.

3. **Lista de tarefas do dia selecionado**
   - Cabeçalho com rótulo do dia ("Hoje") e data completa à direita.
   - Cada item mostra:
     - Checkbox circular (com estado concluído em verde e texto riscado/atenuado);
     - Título da tarefa extraída da nota;
     - Subtítulo com horário e indicador de atraso (ex.: `07:16 · 1h 33m em atraso` em destaque quente) ou tempo restante (`09:34 · em 45m`);
     - Botão de menu (`...`) para ações rápidas.
   - Ação `+ Adicionar tarefa` no rodapé da lista.

4. **Menu de ações rápidas por tarefa (`...`)**
   - Adiar 1h;
   - Mover para amanhã;
   - Mover para a próxima semana;
   - Escolher data;
   - Abrir a nota de origem (adaptação para o Sloth Note, substituindo o "Ask Later about it" da referência);
   - Excluir (em vermelho, separado no rodapé do menu).

## Adaptação para o Sloth Note

- **Fonte dos dados**: ler checkboxes/tarefas presentes nas notas do espaço atual (com suporte a data/horário quando presentes na tarefa ou na nota).
- **Sincronização bidirecional**: marcar como concluída, adiar, remarcar ou excluir na sidebar atualiza diretamente a linha correspondente na nota de origem.
- **Criação rápida (`+ Adicionar tarefa`)**: definir em qual nota padrão (ex.: nota do dia ou caixa de entrada) a tarefa criada pela sidebar será gravada.
- **Visual**: seguir os tokens CSS do Sloth Note (`--paper`, `--ink`, `--muted`, `--accent`, `--edge`, `--line`, `--well-bg`, `--danger`, `--ok`) nos temas claro e escuro, tanto no desktop quanto no mobile.

## Próximos passos

- Definir o formato de data/horário reconhecido nas tarefas das notas.
- Definir o comportamento de `+ Adicionar tarefa` (nota de destino padrão).
- Implementar o coletor de tarefas das notas e o componente da sidebar.
