// Only the legacy Playwright scenarios exercise the desktop prototype.
export const aiEnabled = Boolean(import.meta.env?.DEV && globalThis.__slothAiPrototype)
