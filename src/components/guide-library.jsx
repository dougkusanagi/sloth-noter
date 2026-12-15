import { ChevronRight, FileText, Folder } from 'lucide-react'
import { currentLanguage, t } from '../i18n.js'
import { headingSections } from '../sections.js'
import cover from '../assets/welcome-sloth.png'
import { welcomeBody } from '../welcome.js'
import { tutorialGuideBody } from '../tutorial.js'

export function GuideCover() {
  return <img className="guide-cover" src={cover} alt={t('guide.image')} />
}

const guides = {
  tutorial: { label: 'guide.tutorial' },
  start: { label: 'guide.start', sections: [0, 12] },
  markdown: { label: 'guide.markdown', sections: [1, 2, 3, 4, 5, 7, 8, 9, 10] },
  tasks: { label: 'guide.tasks', sections: [6, 11] },
}

function localAiGuide(mobile) {
  const english = currentLanguage() === 'en'
  const voice = english
    ? 'In the visual editor, place the cursor and click the sparkle handle next to it (or click the cursor itself) to open the compact menu. Choose **Ditar** (or press **Ctrl+Shift+D**) to start recording immediately with a minimal pill next to the cursor and insert the transcribed text straight into the note.'
    : 'No editor Padrão, posicione o cursor e clique no ícone de brilho colado ao cursor (ou clique no próprio cursor) para abrir o menu compacto. Escolha **Ditar** (ou pressione **Ctrl+Shift+D**) para começar a gravar na hora, com uma pílula discreta perto do cursor, inserindo o texto transcrito direto na nota.'
  const capture = english
    ? 'On mobile, the dictation pill also offers quick destination chips (**Inserir aqui**, **Nova nota**, **Tarefas diárias** or a related note). If offline features are not active yet, tap **Ativar** to open **Settings → Data**.'
    : 'No celular, a pílula de ditado também oferece chips rápidos de destino (**Inserir aqui**, **Nova nota**, **Tarefas diárias** ou uma nota relacionada). Se os recursos offline ainda não estiverem prontos, toque em **Ativar** para abrir **Configurações → Dados**.'
  const selection = english
    ? 'From the same cursor menu, or by selecting text and pressing **Ctrl+K**, you can proofread, summarize, convert to a table or sort a list on the selection or current paragraph. Accept or discard the preview; **Ctrl+Z** undoes the edit. Advanced offline model setup stays in **Settings → Data**.'
    : 'Pelo mesmo menu do cursor, ou selecionando um trecho e pressionando **Ctrl+K**, você pode revisar, resumir, converter em tabela ou ordenar listas na seleção atual ou no parágrafo onde está o cursor. Aceite ou descarte a prévia; **Ctrl+Z** desfaz a edição. A ativação e a configuração avançada ficam em **Configurações → Dados**.'
  return [
    english ? '## Offline dictation and local AI' : '## Ditado offline e IA local',
    voice,
    mobile ? capture : selection,
  ].join('\n\n')
}

export function guideDocument(id, mobile = false) {
  if (id === 'tutorial') return tutorialGuideBody(currentLanguage(), mobile)
  const guide = guides[id] ?? guides.start
  const body = welcomeBody(currentLanguage())
  const lines = body.split('\n')
  const headings = headingSections(body).filter((heading) => heading.depth === 2)
  return [
    `# ${t(guide.label)}${id === 'start' ? `\n${t('guide.intro')}` : ''}`,
    ...(id === 'start' ? [localAiGuide(mobile)] : []),
    ...guide.sections
      .map((index) => headings[index])
      .map(({ line, end }) =>
        lines
          .slice(line - 1, end)
          .join('\n')
          .trimEnd(),
      ),
  ]
    .join('\n\n')
    .replaceAll('[[Welcome', `[[${t('guide.start')}`)
}

export function guideTarget(target) {
  if (target.split('|')[0].split('#')[0].trim() === t('guide.start')) return 'start'
  return null
}

function GuideFolder({ label, children }) {
  return (
    <details className="note-group guide-folder">
      <summary>
        <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
        <Folder className="folder-icon" size={14} aria-hidden="true" />
        <span className="folder-name">{t(label)}</span>
      </summary>
      {children}
    </details>
  )
}

export function GuideLibrary({ onOpen }) {
  function page(id) {
    return (
      <button className="button quiet guide-entry" type="button" onClick={() => onOpen(id)}>
        <FileText size={15} aria-hidden="true" />
        {t(guides[id].label)}
      </button>
    )
  }
  return (
    <GuideFolder label="guide.folder">
      {page('tutorial')}
      {page('start')}
      <GuideFolder label="guide.examples">
        {page('markdown')}
        {page('tasks')}
      </GuideFolder>
    </GuideFolder>
  )
}
