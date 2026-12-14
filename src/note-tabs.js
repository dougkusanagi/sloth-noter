import { t } from './i18n.js'
import { markdownTree } from './markdown-model.js'

const START = '<!-- sloth:tabs -->'
const END = '<!-- /sloth:tabs -->'
const TAB_MARKER = /^<!--\s*sloth:tab\s+(.+?)\s*-->$/

/** Finds `<!-- sloth:tabs --> ... <!-- /sloth:tabs -->` blocks in a Markdown document. */
export function tabBlocks(text, tree = markdownTree(text)) {
  const open = []
  const blocks = []
  for (const node of tree.children) {
    if (node.type !== 'html') continue
    const value = node.value.trim()
    if (value === START) {
      open.push(node)
    } else if (value === END) {
      const start = open.pop()
      if (!start) continue
      blocks.push({
        from: start.position.start.offset,
        to: node.position.end.offset,
        line: start.position.start.line,
        end: node.position.end.line,
      })
    }
  }
  return blocks
}

/** Generates a Markdown tabs block with two starter tabs. */
export function tabsTemplate(
  firstTitle = 'Aba 1',
  secondTitle = 'Aba 2',
  firstContent = '',
  secondContent = '',
) {
  return [
    START,
    `<!-- sloth:tab ${firstTitle} -->`,
    firstContent || t('tabs.firstContent'),
    '',
    `<!-- sloth:tab ${secondTitle} -->`,
    secondContent || t('tabs.secondContent'),
    END,
  ].join('\n')
}

/** Remark plugin that turns `<!-- sloth:tabs -->` blocks into interactive tab containers. */
export function remarkNoteTabs() {
  return (tree, file) => {
    const blocks = new Map(tabBlocks(String(file)).map((block) => [block.from, block]))
    function transform(children) {
      const result = []
      for (let index = 0; index < children.length; index++) {
        const node = children[index]
        const block = blocks.get(node.position?.start.offset)
        if (block) {
          const endAt = children.findIndex(
            (child, at) => at > index && child.position?.end.offset === block.to,
          )
          if (endAt > index) {
            const inner = children.slice(index + 1, endAt)
            const panels = []
            let current = null
            for (const child of inner) {
              const match = child.type === 'html' ? TAB_MARKER.exec(child.value.trim()) : null
              if (match) {
                current = { label: match[1].trim(), children: [] }
                panels.push(current)
              } else {
                if (!current) {
                  current = { label: 'Aba 1', children: [] }
                  panels.push(current)
                }
                current.children.push(child)
              }
            }
            if (panels.length) {
              result.push({
                type: 'noteTabs',
                data: {
                  hName: 'div',
                  hProperties: { className: 'markdown-tabs', 'data-note-tabs': 'true' },
                },
                position: { start: node.position.start, end: children[endAt].position.end },
                children: panels.map((panel) => ({
                  type: 'noteTabPanel',
                  data: {
                    hName: 'div',
                    hProperties: {
                      className: 'markdown-tab-panel',
                      'data-tab-label': panel.label,
                    },
                  },
                  children: transform(panel.children),
                })),
              })
              index = endAt
              continue
            }
          }
        }
        if (node.children) node.children = transform(node.children)
        result.push(node)
      }
      return result
    }
    tree.children = transform(tree.children)
  }
}
