import { html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { parseScript, ScriptLine, scriptLinesText, scriptText } from './answers';
import { errorText } from './log';
import { isTrace, parseTrace } from './trace';

// The session's trace, an answers file: the run so far, then the lines it hasn't got to. It
// follows the run until the user edits it, or opens or pastes a trace; then Run replays the text,
// on a new instance, and Revert takes the run again. A proxy-component trace, JSON Lines, becomes
// the answers file of the same lines. The app owns the runs, on these events:
// - `run`, whose `detail` is the lines, numbered as the pane's, e.g. `trace:3`;
// - `clear`, to run an empty trace, starting over;
// - `undo`, to run the trace the last run replaced.

// Where the lines of the pane are written, in messages, e.g. `trace:3`.
export const TRACE = 'trace';

// The first line of a trace converted from JSON Lines, which the next run writes anew.
const CONVERTED = '//! converted from a proxy-component trace';

// The text of a trace as the pane shows it: an answers file as it is, and JSON Lines as the
// answers file of the same lines. Throws if the JSON Lines don't read.
export function answersText(text: string): string {
  return isTrace(text) ? `${CONVERTED}\n${scriptText(scriptLinesText(parseTrace(text, TRACE)))}` : text;
}

// Downloads text as a file.
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

@customElement('trace-pane')
export class TracePane extends LitElement {
  // The run's trace, as the pane shows it while it follows the run, and as proxy-component's
  // JSON Lines, which Export writes.
  @property({ attribute: false }) accessor source: () => string = () => '';
  @property({ attribute: false }) accessor jsonLines: () => string = () => '';
  // The component's file name without `.wasm`, which the files saved are named after.
  @property() accessor name = 'trace';
  @property({ type: Boolean }) accessor disabled = false;
  // Whether there is a run to go back to.
  @property({ type: Boolean }) accessor canUndo = false;
  // The user's text, once they edit it, and why it doesn't parse, if it doesn't.
  @state() accessor edited: string | undefined = undefined;
  @state() accessor problem: string | undefined = undefined;
  @query('textarea') accessor textarea!: HTMLTextAreaElement;
  @query('input[type=file]') accessor fileInput!: HTMLInputElement;

  protected createRenderRoot() {
    return this;
  }

  // Follows the run again, e.g. after a run, or for a new component.
  public revert() {
    this.edited = undefined;
    this.problem = undefined;
  }

  // Shows a trace to run, e.g. one opened or dropped, in place of the run's.
  public open(text: string) {
    this.onInput(text);
  }

  // The user's text, a JSON Lines trace converted, and checked.
  private onInput(text: string) {
    let shown = text;
    try {
      shown = answersText(text);
      parseScript(shown, TRACE);
      this.problem = undefined;
    } catch (err) {
      this.problem = errorText(err);
    }
    this.edited = shown;
  }

  private async onFile() {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (file) {
      this.open(await file.text());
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

  // Asks the app for another run: of an empty trace, or of the one the last run replaced. Edits
  // not run are discarded.
  private request(event: 'clear' | 'undo') {
    this.revert();
    this.dispatchEvent(new CustomEvent(event, { bubbles: true }));
  }

  protected updated() {
    // Following the run, its end stays in view.
    if (this.edited === undefined) {
      this.textarea.scrollTop = this.textarea.scrollHeight;
    }
  }

  protected render() {
    const text = this.edited ?? this.source();
    const edited = this.edited !== undefined;
    return html`
      <div class="panel-header">
        <span class="panel-title"><wa-icon name="file-lines"></wa-icon> Trace</span>
        <span class="panel-actions">
          <wa-button size="s" appearance="plain" class="trace-open" title="Open an answers file, or a proxy-component trace, to run"
            @click=${() => this.fileInput.click()}>
            <wa-icon name="folder-open" label="Open"></wa-icon>
          </wa-button>
          <input type="file" accept=".txt,.jsonl,.json,.trace,text/plain" hidden @change=${() => this.onFile()} />
          <wa-button size="s" appearance="plain" class="trace-save" title="Save the trace as an answers file, which the CLI replays"
            ?disabled=${text === ''} @click=${() => download(`${this.name}.answers.txt`, text, 'text/plain')}>
            <wa-icon name="file-arrow-down" label="Save"></wa-icon>
          </wa-button>
          <wa-button size="s" appearance="plain" class="trace-export"
            title=${edited ? 'Run the edits first: Export writes the run' : 'Export the run as proxy-component\'s JSON Lines'}
            ?disabled=${edited || this.disabled} @click=${() => download(`${this.name}.jsonl`, this.jsonLines(), 'application/jsonl')}>
            <wa-icon name="file-export" label="Export trace"></wa-icon>
          </wa-button>
          <wa-button size="s" appearance="plain" class="trace-undo" title="Go back to the run before the last Run or Clear, and run it again"
            ?disabled=${!this.canUndo || this.disabled} @click=${() => this.request('undo')}>
            <wa-icon name="rotate-left" label="Undo"></wa-icon>
          </wa-button>
          <wa-button size="s" appearance="plain" class="trace-clear"
            title="Clear the console and start a new instance of the component, with an empty trace"
            ?disabled=${this.disabled} @click=${() => this.request('clear')}>
            <wa-icon name="eraser" label="Clear"></wa-icon>
          </wa-button>
          ${edited ? html`
            <span class="muted trace-edited">Edited</span>
            <wa-button size="s" appearance="plain" title="Discard the edits, and follow the run again" @click=${() => this.revert()}>
              Revert
            </wa-button>` : nothing}
          <wa-button size="s" variant="brand" class="trace-run" ?disabled=${this.disabled || this.problem !== undefined}
            title="Start a new instance of the component and replay this trace" @click=${() => this.run()}>
            <wa-icon slot="start" name="play"></wa-icon>
            Run
          </wa-button>
        </span>
      </div>
      <textarea class="trace-text" spellcheck="false" aria-label="Trace"
        placeholder="The calls and the answers to imports appear here as the run goes on. Paste, open or drop an answers file or a proxy-component trace to replay it."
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
