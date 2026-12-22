# ADR 0062: Recorrência aplicada ao concluir a tarefa

- Data: 2026-12-21
- Estado: Aceito
- Complementa: [ADR 0051](0051-recorrencia-e-lembretes-em-tarefas.md)

## Contexto

O ADR 0051 definiu a sintaxe `🔁` e a geração da próxima ocorrência. As funções existiam em
`src/task-recurrence.js`, com testes, mas nenhuma tela as chamava: concluir uma tarefa recorrente
não criava a próxima. Ao ligar a função, apareceram casos que o ADR 0051 não definia.

## Decisão

1. A ocorrência é criada antes da mudança de estado, por `repeatTask`, e entra logo abaixo da
   tarefa. As funções que mudam o estado de uma tarefa passam por ela: editor, Leitura, Quadro,
   aba Tarefas e widget do Android.
2. A próxima data parte do prazo e é sempre posterior ao dia da conclusão. O ADR 0051 somava um
   único intervalo; uma tarefa diária atrasada exigiria uma conclusão por dia perdido.
3. As subtarefas são copiadas e reabertas. `🛫`, `⏳` e `⏰` se deslocam os mesmos dias do prazo.
4. Um mês sem o dia do prazo usa seu último dia.
5. Reabrir a tarefa retira a ocorrência seguinte só quando o texto dela é idêntico ao gerado.
   Concluir de novo não cria uma segunda ocorrência igual.
6. No Quadro, a ocorrência de uma tarefa concluída em "Fazendo" ou "Esperando" vai para "Fazer".

## Alternativas

- **Comparar o texto antes e depois da mudança:** a tarefa concluída pode mudar de seção, e o ponto
  de origem se perderia.
- **Copiar só a linha da tarefa, como o plugin Tasks do Obsidian:** uma rotina com lista de
  verificação perderia os passos.

## Consequências

- Uma tarefa mensal do dia 31 concluída em fevereiro passa a vencer no dia 28: o arquivo não
  guarda o dia original.
- Marcar uma seção inteira pela caixa do título continua sem gerar ocorrências, assim como não
  grava datas de conclusão.
- As notificações de `⏰` continuam sem implementação.
