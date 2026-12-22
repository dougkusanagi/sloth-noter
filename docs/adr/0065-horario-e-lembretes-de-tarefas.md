# ADR 0065: Horário e notificações de tarefas

- Data: 2026-12-22
- Estado: Aceito
- Complementa: [ADR 0044](0044-prazos-em-tarefas.md), [ADR 0051](0051-recorrencia-e-lembretes-em-tarefas.md) e [ADR 0062](0062-recorrencia-ao-concluir-tarefas.md)

## Contexto

As datas das tarefas não tinham horário. O ADR 0051 definiu o formato do lembrete (`⏰ AAAA-MM-DD HH:MM`),
mas nenhuma tela o criava e nenhuma notificação era enviada.

O plugin Tasks do Obsidian, cujo formato seguimos, lê as datas a partir do fim da linha, para no
primeiro texto que não conhece e não tem horário. `📅 2026-12-28 14:30` faria o prazo sumir nele.

## Decisão

1. O horário vem **antes** da data a que pertence, com marca própria: `🕒 14:30 📅 2026-12-28`. Vale
   para `📅`, `⏳` e `🛫`. Um horário no meio da frase, sem `🕒`, continua sendo texto.
2. O lembrete continua `⏰ AAAA-MM-DD HH:MM`, um por tarefa. Lembretes e datas com horário são gravados
   antes das datas simples, para o Obsidian Tasks reconhecer as demais.
3. Só tarefas abertas, fora do Arquivo e de notas concluídas, geram aviso. Um lembrete perdido há mais
   de 7 dias não aparece mais.
4. O que já foi mostrado ou adiado fica **no aparelho**, fora das notas e da sincronização. Todo
   aparelho com a nota avisa; cada um pode desligar os avisos em Configurações → Editor.
5. Quem avisa em cada plataforma:
   - **Android:** alarme do sistema (`AlarmManager`) para o lembrete mais próximo, com o app fechado
     ou depois de reiniciar o celular. "Concluir" entra na fila do widget (ADR 0046); a nota só é
     gravada pela página.
   - **Windows:** o app aberto avisa na hora. Os próximos 200 lembretes também ficam na agenda de
     notificações do Windows, 45 segundos depois do horário; o app aberto os retira antes. Assim, o
     aviso aparece com o app fechado e não se repete.
   - **Linux e navegador:** só com o app aberto. Os perdidos aparecem ao abrir.

## Alternativas

- **`📅 2026-12-28 14:30`:** mais natural de ler, mas quebra a data no Obsidian Tasks.
- **Horário num arquivo separado:** contraria o princípio de guardar tudo no Markdown.
- **`tauri-plugin-notification`:** no computador, não informa o clique na notificação nem agenda avisos.
- **App residente na bandeja:** avisaria no Linux com a janela fechada, mas mantém um processo aberto.

## Consequências

- Com o app fechado, o Android e o Windows só conhecem os lembretes da última vez em que o app esteve
  aberto. Um lembrete criado em outro aparelho exige abrir o app para sincronizar.
- Sem a permissão de alarmes exatos, o Android pode atrasar o aviso alguns minutos.
- Clicar no aviso do Windows com o app fechado não abre a tarefa; o lembrete aparece ao abrir o app.
- Se duas datas de uma tarefa tiverem horário, o Obsidian Tasks reconhece só a última.
- Um lembrete sem horário (`⏰ 2026-12-28`) continua como texto.
