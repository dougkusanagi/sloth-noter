// Compare protected values including repeated occurrences and task states.
function protectedValues(text) {
  return (
    text.match(
      /```[\s\S]*?```|`[^`\n]+`|\[\[[^\]\n]+\]\]|\[[ xX]\]|\]\([^)]+\)|https?:\/\/[^\s)]+|#[\p{L}\d_-]+|(?:R\$\s*)?\d+(?:[.,:/-]\d+)*/gu,
    ) ?? []
  )
}

export function preservesNote(action, original, result) {
  if (!result.trim() || /<\/?think>/.test(result)) return false
  const source = protectedValues(original)
  const target = protectedValues(result)
  if (action === 'summarize') {
    const available = new Set(source)
    return target.every((value) => available.has(value))
  }
  if (action === 'proofread') {
    const structure = (s) => s.match(/^[ \t]*(?:[-+*] |#+ |>\s?|\d+[.)] |\|)/gm) ?? []
    return (
      JSON.stringify(structure(original)) === JSON.stringify(structure(result)) &&
      JSON.stringify(source) === JSON.stringify(target)
    )
  }
  if (action === 'to-table') {
    const rows = result.trim().split('\n')
    const cells = (row) =>
      row
        .trim()
        .replace(/^\||\|$/g, '')
        .split(/(?<!\\)\|/)
    const separators = cells(rows[1] ?? '')
    if (separators.length < 2 || separators.some((s) => !/^\s*:?-{3,}:?\s*$/.test(s))) return false
    if (rows.some((row) => cells(row).length !== separators.length)) return false
    if (rows.length - 2 < original.split('\n').filter((s) => s.trim()).length) return false
    return JSON.stringify(source.sort()) === JSON.stringify(target.sort())
  }
  return false
}
