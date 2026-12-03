import { html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { parseScript, ScriptLine } from './answers';
import { errorText } from './log';

// The session's trace, an answers file: the run so far, then the lines it hasn't got to. It
// follows the run until the user edits it; then Run replays the edited text, on a new instance,
// and Revert takes the run again. The app runs it on the `run` event, whose `detail` is the
// lines, numbered as the pane's, e.g. `trace:3`.

// Where the lines of the pane are written, in messages, e.g. `trace:3`.
export const TRACE = 'trace';

@customElement('trace-pane')
export class TracePane extends LitElement {
  // The run's trace, as the pane shows it while it follows the run.
  @property({ attribute: false }) accessor source: () => string = () => '';
  @property({ type: Boolean }) accessor disabled = false;
  // The user's text, once they edit it, and why it doesn't parse, if it doesn't.
  @state() accessor edited: string | undefined = undefined;
  @state() accessor problem: string | undefined = undefined;
  @query('textarea') accessor textarea!: HTMLTextAreaElement;

  protected createRenderRoot() {
    return this;
  }

  // Follows the run again, e.g. after a run, or for a new component.
  public revert() {
    this.edited = undefined;
    this.problem = undefined;
  }

  private onInput(text: string) {
    this.edited = text;
    try {
      parseScript(text, TRACE);
      this.problem = undefined;
    } catch (err) {
      this.problem = errorText(err);
    }
  }

  private run() {
    let lines: ScriptLine[];
    try {
      lines = parseScript(this.edited ?? this.source(), TRACE);
    } catch (err) {
      this.problem = errorText(err);
      return;
    }
    this.revert();
    this.dispatchEvent(new CustomEvent<ScriptLine[]>('run', { detail: lines, bubbles: true }));
  }

  protected updated() {
    // Following the run, its end stays in view.
    if (this.edited === undefined) {
      this.textarea.scrollTop = this.textarea.scrollHeight;
    }
  }

  protected render() {
    const text = this.edited ?? this.source();
    return html`
      <div class="panel-header">
        <span class="panel-title"><wa-icon name="file-lines"></wa-icon> Trace</span>
        <span class="panel-actions">
          ${this.edited === undefined ? nothing : html`
            <span class="muted trace-edited">Edited</span>
            <wa-button size="s" appearance="plain" title="Discard the edits, and follow the run again" @click=${() => this.revert()}>
              Revert
            </wa-button>`}
          <wa-button size="s" variant="brand" class="trace-run" ?disabled=${this.disabled || this.problem !== undefined}
            title="Start a new instance of the component and replay this trace" @click=${() => this.run()}>
            <wa-icon slot="start" name="play"></wa-icon>
            Run
          </wa-button>
        </span>
      </div>
      <textarea class="trace-text" spellcheck="false" aria-label="Trace" placeholder="The calls and the answers to imports appear here as the run goes on. Paste an answers file to replay it."
        .value=${live(text)} @input=${(e: Event) => this.onInput((e.target as HTMLTextAreaElement).value)}></textarea>
      ${this.problem === undefined ? nothing : html`<div class="trace-problem">${this.problem}</div>`}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'trace-pane': TracePane;
  }
}
