/**
 * PostCSS plugin: `:hover` styles only where the pointer can hover. On a touch screen the browser
 * keeps `:hover` on the last thing tapped, which left buttons highlighted. `:focus-visible` and
 * the other states of the same rule keep working there.
 */
export function touchHover() {
  return {
    postcssPlugin: 'touch-hover',
    Once(root, { AtRule }) {
      const rules = []
      root.walkRules((rule) => {
        if (!rule.selector.includes(':hover')) return
        for (let up = rule.parent; up; up = up.parent)
          if (up.type === 'atrule' && /hover/.test(up.params)) return
        rules.push(rule)
      })
      for (const rule of rules) {
        const always = []
        for (const selector of rule.selectors) {
          // `:is(:hover, :focus-visible)` without the hover part, outside `:not()`.
          const rest = selector
            .replace(/:is\(\s*:hover\s*,\s*/g, ':is(')
            .replace(/,\s*:hover(?=\s*[,)])/g, '')
          if (!rest.replace(/:not\([^)]*\)/g, '').includes(':hover')) always.push(rest)
        }
        const media = new AtRule({ name: 'media', params: 'not (hover: none)' })
        const hover = rule.clone()
        hover.selectors = rule.selectors.filter((selector) =>
          selector.replace(/:not\([^)]*\)/g, '').includes(':hover'),
        )
        if (!hover.selectors.length || !hover.selector) continue
        media.append(hover)
        rule.after(media)
        if (always.length) rule.selectors = always
        else rule.remove()
      }
    },
  }
}
