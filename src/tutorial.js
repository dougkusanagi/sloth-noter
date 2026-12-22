/**
 * In-app interactive tutorial ("Comece aqui" / "Get started") and practice note.
 * Follows the offline-first, no-account flow using a fictional trip example.
 */

export function tutorialGuideBody(language = 'pt-BR', mobile = false) {
  if (language === 'en') {
    return [
      '# Get started',
      'A short, hands-on tour of Sloth Note using a fictional trip. Everything works offline, without an account, and practicing never modifies your existing notes.',
      '',
      mobile
        ? '> Tap **Open example note** to try a task list and a budget on your phone.'
        : '> Click **Try the example** above to open a practice copy of the trip note with **Simple mode** active. Write one line and press **Esc** (or click **Exit simple mode**) to continue with the full interface.',
      '',
      '## 1. First note',
      '',
      'Create a note (`Ctrl+N`), type a title on the first line, close the app and reopen it. Every edit is saved automatically in plain Markdown files on your device.',
      '',
      '## 2. Edit and read',
      '',
      'Switch between **Default** (`Ctrl+Alt+1`), **Source** (`Ctrl+Alt+2`), and **Reading** (`Ctrl+Alt+3`). On an empty line, type `/` to insert headings, callouts, images, or tables, then inspect the clean Markdown in **Source**.',
      '',
      '## 3. Find and connect',
      '',
      'Press `Ctrl+P` to jump to any note by title or `Ctrl+Shift+F` to search across all notes. Open two notes in tabs and link them with `[[Note name]]`. Use templates and variables when you repeat the same structure.',
      '',
      '## 4. Organize tasks',
      '',
      'Create checklists with subtasks and due dates (`- [ ] Book inn`). Right-click a task to set its due date or change its status (also with `Alt+1` to `Alt+5`), then switch to **Board** (`Ctrl+Alt+4`) and drag a card between sections — the Markdown note updates immediately.',
      '',
      '## 5. Build a budget',
      '',
      'Paste spreadsheet cells into a note or insert a table with `/`. Use formulas such as `=SUM(B2:B4)` to calculate totals automatically, and export the table whenever you need it.',
      '',
      '## 6. Keep and recover files',
      '',
      'Choose a local Markdown folder on desktop to keep `.md` files right where you want them. Import or export `.md` notes anytime, restore deleted notes from the **Trash**, and rely on local **History** or full **Backups** for peace of mind.',
      '',
      '## 7. Use on another device',
      '',
      'Sloth Note also runs on Android with the same offline Markdown format. When you want your notes across devices, enable end-to-end encrypted **Sync** in Settings — keeping in mind that sync merges changes between devices, while a backup restores a snapshot.',
    ].join('\n')
  }

  return [
    '# Comece aqui',
    'Um guia rápido e prático do Sloth Note usando o planejamento de uma viagem fictícia. Tudo funciona offline, sem conta, e a nota de exemplo nunca altera suas notas atuais.',
    '',
    mobile
      ? '> Toque em **Abrir nota de exemplo** para experimentar a lista de tarefas e o orçamento no celular.'
      : '> Selecione **Abrir exemplo de Paraty** para praticar no **Modo simples**. Pressione **Esc** ou use **Sair do modo simples** à direita para ver todas as opções. Seu texto continua na mesma nota.',
    '',
    '## 1. Primeira nota',
    '',
    'Crie uma nota (`Ctrl+N`), escreva o título na primeira linha, feche e reabra o app para conferir o salvamento automático. Tudo fica salvo em arquivos Markdown simples sob seu controle, sem precisar de conta.',
    '',
    '## 2. Editar e ler',
    '',
    'Alterne entre **Padrão** (`Ctrl+Alt+1`), **Código** (`Ctrl+Alt+2`) e **Leitura** (`Ctrl+Alt+3`). Numa linha vazia, digite `/` para inserir blocos ou imagens e abra o modo **Código** para conferir o Markdown gerado.',
    '',
    '## 3. Encontrar e conectar',
    '',
    'Use `Ctrl+P` para achar uma nota pelo título e `Ctrl+Shift+F` para buscar no conteúdo de todas as notas. Abra duas notas em abas e ligue o roteiro ao orçamento com `[[Nome da nota]]`. Quando repetir uma estrutura, use modelos e variáveis.',
    '',
    '## 4. Organizar tarefas',
    '',
    'Monte listas com subtarefas e prazos (`- [ ] Reservar pousada`). Clique com o botão direito numa tarefa para definir o prazo ou mudar o status (também com `Alt+1` a `Alt+5`), alterne para o **Quadro** (`Ctrl+Alt+4`) e arraste uma tarefa entre colunas — a mudança volta direto para o texto da nota.',
    '',
    '## 5. Montar um orçamento',
    '',
    'Cole células de uma planilha ou insira uma tabela com `/`. Use fórmulas como `=SUM(B2:B4)` para somar despesas automaticamente e exporte a tabela quando precisar compartilhar os números.',
    '',
    '## 6. Manter e recuperar arquivos',
    '',
    'No desktop, escolha sua própria pasta de arquivos Markdown. Importe e exporte notas `.md` a qualquer momento, recupere exclusões na **Lixeira** e conte com o **Histórico local** e o **Backup** para restaurar versões anteriores.',
    '',
    '## 7. Usar em outro dispositivo',
    '',
    'O Sloth Note também está disponível no Android com o mesmo formato offline. Se quiser manter suas notas em vários aparelhos, ative a **Sincronização** cifrada nas Configurações — lembrando que sincronizar combina alterações entre aparelhos, enquanto restaurar backup recupera uma cópia inteira.',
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
