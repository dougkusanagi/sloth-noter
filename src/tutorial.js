/**
 * In-app interactive tutorial ("Comece aqui" / "Get started") and practice note.
 * Follows the offline-first, no-account flow using a fictional trip example.
 */

export function tutorialGuideBody(language = 'pt-BR', mobile = false) {
  if (language === 'en') {
    return [
      '# Get started',
      'Plan a trip to Paraty offline, without an account. The video shows the desktop app. Open the example to practice in a new note.',
      '',
      mobile
        ? '> Tap **Open example note** to try a task list and a budget on your phone.'
        : '> Click **Try the example** above to open a practice copy of the trip note with **Simple mode** active. Write one line and press **Esc** (or click **Exit simple mode**) to continue with the full interface.',
      '',
      '## 1. First note',
      '',
      mobile ? 'In **Notes**, tap **New note**.' : 'Create a note with `Ctrl+N`.',
      '',
      'Put the title on the first line and your plans below it. Changes are saved automatically on this device.',
      '',
      '## 2. Edit and read',
      '',
      mobile
        ? 'Open the note and tap **Edit**. Type `## Itinerary`, start a new line and type `**Paraty**`. Return to reading to see the heading and bold text.'
        : 'Type `/` on a blank line and pick a block. Compare **Default** (`Ctrl+Alt+1`), **Code** (`Ctrl+Alt+2`) and **Reading** (`Ctrl+Alt+3`).',
      '',
      '## 3. Find and connect',
      '',
      mobile
        ? 'In **Notes**, tap **Search notes** and look for Paraty. Clear the search to see **Help** again.'
        : 'Use `Ctrl+P` to find a title or `Ctrl+Shift+F` to search across notes.',
      '',
      'In another note, type `[[` and choose the trip note to link to it.',
      '',
      '## 4. Organize tasks',
      '',
      mobile
        ? 'Type `- [ ] Book a room` in a note. In reading mode, touch and hold the task.'
        : 'Type `- [ ] Book a room` and right-click the task.',
      '',
      'Use **Do on** for the day you plan to work and **Finish by** for the deadline. Check **Tasks → Today** for upcoming work or **By note** for undated tasks.',
      '',
      '## 5. Build a budget',
      '',
      mobile
        ? 'Find the table under **Budget** in the example.'
        : 'In the sample table, double-click the cell containing 960.',
      '',
      'Change 960 to 1000. The total should change from 1760 to 1800. The formula `=SUM(B2:B4)` adds the three expenses in column B.',
      '',
      '## 6. Keep and recover files',
      '',
      mobile
        ? 'To recover a deleted note, open **Trash**, select the note and tap **Restore**.'
        : 'Restore deleted notes from **Trash**. For older edits, check **Version history**.',
      '',
      'Export a single note as `.md`. Save a backup before restoring one, as restoring replaces the current notes on this device.',
      '',
      '## 7. Use on another device',
      '',
      'Open **Settings → Account and sync** and sign in to the same account on both devices. Deletions sync too. Keep a separate backup.',
    ].join('\n')
  }

  return [
    '# Comece aqui',
    'Planeje uma viagem a Paraty sem internet nem conta. O vídeo mostra o computador. Abra o exemplo para praticar em uma nova nota.',
    '',
    mobile
      ? '> Toque em **Abrir nota de exemplo** para experimentar a lista de tarefas e o orçamento no celular.'
      : '> Selecione **Abrir exemplo de Paraty** para praticar no **Modo simples**. Pressione **Esc** ou use **Sair do modo simples** à direita para ver todas as opções. Seu texto continua na mesma nota.',
    '',
    '## 1. Primeira nota',
    '',
    mobile ? 'Em **Notas**, toque em **Nova nota**.' : 'Crie uma nota com `Ctrl+N`.',
    '',
    'Escreva o título na primeira linha e os planos nas linhas seguintes. O app salva as mudanças automaticamente neste aparelho.',
    '',
    '## 2. Editar e ler',
    '',
    mobile
      ? 'Abra a nota e toque em **Editar**. Escreva `## Roteiro`, pule uma linha e digite `**Paraty**`. Na leitura, confira o título e a palavra em negrito.'
      : 'Digite `/` numa linha vazia e escolha um bloco. Compare **Padrão** (`Ctrl+Alt+1`), **Código** (`Ctrl+Alt+2`) e **Leitura** (`Ctrl+Alt+3`).',
    '',
    '## 3. Encontrar e conectar',
    '',
    mobile
      ? 'Em **Notas**, toque em **Buscar nas notas** e procure por Paraty. Limpe a busca para voltar a ver a pasta **Ajuda**.'
      : 'Use `Ctrl+P` para buscar pelo título ou `Ctrl+Shift+F` para procurar um trecho em todas as notas.',
    '',
    'Em outra nota, digite `[[` e escolha a nota da viagem para criar um link.',
    '',
    '## 4. Organizar tarefas',
    '',
    mobile
      ? 'Escreva `- [ ] Reservar pousada` em uma nota. Na leitura, mantenha a tarefa pressionada.'
      : 'Digite `- [ ] Reservar pousada` e clique com o botão direito na tarefa.',
    '',
    'Escolha **Fazer no dia** para planejar quando agir e **Concluir até** para definir o prazo. Consulte **Tarefas → Hoje** para ver o que está próximo ou **Por nota** para encontrar tarefas sem data.',
    '',
    '## 5. Montar um orçamento',
    '',
    mobile
      ? 'No exemplo, localize a tabela em **Orçamento**.'
      : 'Na tabela do exemplo, dê dois cliques na célula com 960.',
    '',
    'Troque 960 por 1000. O total deve passar de 1760 para 1800. A fórmula `=SUM(B2:B4)` soma as três despesas da coluna B.',
    '',
    '## 6. Manter e recuperar arquivos',
    '',
    mobile
      ? 'Para recuperar uma nota excluída, abra a **Lixeira**, selecione a nota e toque em **Restaurar**.'
      : 'Recupere uma nota excluída na **Lixeira**. Para desfazer uma edição antiga, procure a nota no **Histórico de versões**.',
    '',
    'Exporte uma nota em `.md` para guardar só o texto. Salve um backup antes de restaurar outro, pois a restauração substitui as notas atuais deste aparelho.',
    '',
    '## 7. Usar em outro dispositivo',
    '',
    'Abra **Configurações → Conta e sincronização** e entre na mesma conta nos dois aparelhos. A sincronização também propaga exclusões. Guarde um backup separado.',
  ].join('\n')
}

export function tutorialPracticeNote(language = 'pt-BR', mobile = false) {
  if (language === 'en') {
    return [
      '# ✈️ Trip to Paraty (example)',
      '',
      mobile
        ? '> Write an idea below, then check off one of the tasks.'
        : '> **Step 1 (Simple mode):** Write one idea for this trip right below this callout. When you are ready, press **Esc** or click **Exit simple mode** on the right to reveal the full interface — your text stays right here.',
      '',
      'My first idea: ',
      '',
      '## Planning',
      '',
      '- [x] Pick travel dates',
      '- [/] Book inn near the historic center',
      '    - [ ] Confirm check-in time',
      '- [ ] Buy bus tickets',
      '',
      '## Itinerary',
      '',
      '- [ ] Walk through the historic center',
      '- [ ] Boat tour to Saco do Mamanguá',
      '- [ ] Dinner at Rua do Comércio',
      '',
      '## Budget',
      '',
      'Change the room price from 960 to 1000 and check that the total becomes 1800.',
      '',
      '| Item | Estimate (BRL) |',
      '| :-- | --: |',
      '| Inn (3 nights) | 960 |',
      '| Transport | 280 |',
      '| Tours & food | 520 |',
      '| **Total** | =SUM(B2:B4) |',
    ].join('\n')
  }

  return [
    '# ✈️ Viagem a Paraty (exemplo)',
    '',
    mobile
      ? '> Escreva uma ideia para a viagem e marque uma tarefa da lista.'
      : '> **Passo 1 (Modo simples):** Escreva uma ideia para esta viagem logo abaixo. Quando quiser continuar, pressione **Esc** ou clique em **Sair do modo simples** à direita para revelar toda a interface — o texto que você escreveu continua aqui.',
    '',
    'Minha primeira ideia: ',
    '',
    '## Preparativos',
    '',
    '- [x] Definir datas da viagem',
    '- [/] Reservar pousada perto do centro histórico',
    '    - [ ] Confirmar horário de check-in',
    '- [ ] Comprar passagens de ônibus',
    '',
    '## Roteiro',
    '',
    '- [ ] Caminhada pelo centro histórico',
    '- [ ] Passeio de barco ao Saco do Mamanguá',
    '- [ ] Jantar na Rua do Comércio',
    '',
    '## Orçamento',
    '',
    'Troque o preço da pousada de 960 para 1000 e confira se o total passa para 1800.',
    '',
    '| Item | Estimativa (R$) |',
    '| :-- | --: |',
    '| Pousada (3 noites) | 960 |',
    '| Transporte | 280 |',
    '| Passeios e alimentação | 520 |',
    '| **Total** | =SUM(B2:B4) |',
  ].join('\n')
}

/** Device-local onboarding. A restored workspace or imported vault is never a first start. */
export function shouldShowTutorial(loaded) {
  if (!loaded.firstRun || loaded.blocked) return false
  try {
    return !localStorage.getItem('sloth:onboarding-seen')
  } catch {
    return true
  }
}
export function markTutorialSeen() {
  try {
    localStorage.setItem('sloth:onboarding-seen', '1')
  } catch {
    // Persistence also distinguishes a new workspace from a returning one.
  }
}
