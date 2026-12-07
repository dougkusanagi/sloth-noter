/**
 * Resolve o caminho de uma nota para cópia na área de transferência.
 *
 * Prioridade:
 * 1. Nota externa aberta diretamente do disco (`note.external.path`).
 * 2. Nota dentro de uma pasta de notas conectada (`vaultPath` + `note.name`,
 *    pois o cofre armazena os `.md` diretamente na raiz escolhida).
 * 3. Nota no armazenamento interno: `grupo/nome` quando pertence a uma pasta
 *    existente, ou apenas `note.name`.
 */
export function notePath(note, { vaultPath = null, groups = null } = {}) {
  if (!note) return ''
  const external = typeof note.external?.path === 'string' ? note.external.path.trim() : ''
  if (external) return external
  const name = typeof note.name === 'string' ? note.name : ''
  if (!name) return ''
  const root = typeof vaultPath === 'string' ? vaultPath.trim() : ''
  if (root) {
    const sep = root.includes('\\') && !root.includes('/') ? '\\' : '/'
    const cleanRoot = root.replace(/[\\/]+$/, '')
    return cleanRoot ? `${cleanRoot}${sep}${name}` : `${sep}${name}`
  }
  const group =
    typeof note.group === 'string' &&
    note.group.trim() &&
    (!Array.isArray(groups) || groups.includes(note.group))
      ? note.group.trim()
      : ''
  return group ? `${group}/${name}` : name
}
