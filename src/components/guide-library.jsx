import { BookOpen, ChevronRight, FileText, Folder, Pin } from 'lucide-react'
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

function dictationGuide(mobile) {
  const english = currentLanguage() === 'en'
  return [
    english ? '## Offline dictation' : '## Ditado offline',
    english
      ? 'In the visual editor, place the cursor and click the sparkle handle next to it (or the cursor itself), then choose **Ditar**. **Ctrl+Shift+D** also starts recording. The transcribed text goes straight into the note. The first use downloads a voice model of about 640 MB.'
      : 'No editor Padrão, posicione o cursor, clique no ícone de brilho ao lado dele (ou no próprio cursor) e escolha **Ditar**. **Ctrl+Shift+D** também começa a gravar. O texto transcrito vai direto para a nota. O primeiro uso baixa um modelo de voz de cerca de 640 MB.',
    ...(mobile
      ? [
          english
            ? 'After recording, choose the destination: **Inserir aqui**, **Nova nota**, **Tarefas diárias** or a related note.'
            : 'Depois de gravar, escolha o destino: **Inserir aqui**, **Nova nota**, **Tarefas diárias** ou uma nota relacionada.',
        ]
      : []),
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
    ...(id === 'start' ? [dictationGuide(mobile)] : []),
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
  const pinned = label === 'guide.folder'
  const Icon = pinned ? BookOpen : Folder
  return (
    <details className="note-group guide-folder" data-pinned={pinned || undefined}>
      <summary>
        <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
        <Icon className="folder-icon" size={pinned ? 17 : 14} aria-hidden="true" />
        <span className="folder-name">{t(label)}</span>
        {pinned && (
          <span className="guide-pin" title={t('guide.pinned')}>
            <Pin size={13} aria-hidden="true" />
            <span className="sr-only">{t('guide.pinned')}</span>
          </span>
        )}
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
