import { Component } from 'react'
import { t } from '../i18n.js'

export class EditorRecovery extends Component {
  state = { failed: false, noteId: this.props.noteId }

  static getDerivedStateFromProps({ noteId }, state) {
    return state.noteId === noteId ? null : { noteId, failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className="editor-recovery">
        <p role="alert">{t('recovery.message')}</p>
        <textarea aria-label="Markdown" readOnly value={this.props.body} />
        <button type="button" onClick={() => this.setState({ failed: false })}>
          {t('recovery.retry')}
        </button>
      </section>
    )
  }
}
