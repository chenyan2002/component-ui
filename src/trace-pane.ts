import { html, LitElement, nothing } from 'lit';
import { PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { parseScript, ScriptLine, scriptLinesText, scriptText } from './answers';
import { errorText } from './log';
import { isTrace, parseTrace } from './trace';
import { TraceLine } from './trace-edit';

// The session's trace, an answers file: the run so far, then the lines it hasn't got to. It
// follows the run until the user edits it, or opens or pastes a trace; then Run replays the text,
// on a new instance, and Revert takes the run again. A proxy-component trace, JSON Lines, becomes
// the answers file of the same lines. The app owns the runs, on these events:
// - `run`, whose `detail` is the lines, numbered as the pane's, e.g. `trace:3`;
// - `clear`, to run an empty trace, starting over;
// - `undo`, to run the trace the last run replaced;
// - `trace-edited`, whose `detail` says whether the pane has edits not run, e.g. for the console,
//   which doesn't edit the trace meanwhile.
//
// A gutter numbers the lines, as messages do, e.g. `trace:3`, and marks the lines the run hasn't
// got to, the hole it waits at, and the line that doesn't parse.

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
  @property({ attribute: false }) accessor source: () => TraceLine[] = () => [];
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
  @query('.trace-gutter .trace-rows') accessor gutter!: HTMLElement;
  @query('.trace-bands') accessor bands!: HTMLElement;
  // Whether the text is scrolled to its end, which it then keeps in view as the run grows; and
  // the line of the hole the run waits at, which is scrolled to once.
  private atEnd = true;
  private hole?: number;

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

  // Selects line `n`, e.g. that of a console entry, and scrolls it into view.
  public showLine(n: number) {
    const text = this.textarea.value;
    let start = 0;
    for (let i = 1; i < n && start >= 0; i++) {
      start = text.indexOf('\n', start) + 1 || -1;
    }
    if (start < 0) {
      return;
    }
    const end = text.indexOf('\n', start);
    this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(start, end < 0 ? text.length : end);
    this.scrollToLine(n);
  }

  // Scrolls line `n` to the middle.
  private scrollToLine(n: number) {
    const height = parseFloat(getComputedStyle(this.textarea).lineHeight);
    this.textarea.scrollTop = Math.max(0, (n - 1) * height - this.textarea.clientHeight / 2);
    this.onScroll();
  }

  // The gutter and the marks scroll with the text.
  private onScroll() {
    const { scrollTop, scrollHeight, clientHeight } = this.textarea;
    this.atEnd = scrollHeight - scrollTop - clientHeight < 4;
    this.gutter.style.transform = `translateY(${-scrollTop}px)`;
    this.bands.style.transform = `translateY(${-scrollTop}px)`;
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
      lines = parseScript(this.edited ?? scriptText(this.source()), TRACE);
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

  protected updated(changed: PropertyValues<this>) {
    // Following the run, the hole it waits at comes into view, and otherwise its end, unless it
    // was scrolled up to read.
    const hole = this.edited === undefined ? this.source().findIndex((line) => line.hole) + 1 || undefined : undefined;
    if (hole !== undefined && hole !== this.hole) {
      this.scrollToLine(hole);
    } else if (this.edited === undefined && this.atEnd && hole === undefined) {
      this.textarea.scrollTop = this.textarea.scrollHeight;
    }
    this.hole = hole;
    this.onScroll();
    if (changed.has('edited') && (changed.get('edited') === undefined) !== (this.edited === undefined)) {
      this.dispatchEvent(new CustomEvent<boolean>('trace-edited', { detail: this.edited !== undefined, bubbles: true }));
    }
  }

  // The lines, numbered, and marked: when following the run, those it hasn't got to, and the hole
  // it waits at; when edited, the line that doesn't parse.
  private renderEditor(text: string, run: TraceLine[] | undefined) {
    const rows = text.split('\n');
    const error = Number(/^trace:(\d+):/.exec(this.problem ?? '')?.[1]);
    const mark = (i: number) => {
      if (run) {
        return run[i]?.hole ? 'hole' : run[i]?.ahead ? 'ahead' : '';
      }
      return i + 1 === error ? 'error' : '';
    };
    const marks = rows.map((_, i) => mark(i));
    return html`<div class="trace-editor">
      <div class="trace-gutter" aria-hidden="true">
        <div class="trace-rows">${rows.map((_, i) => html`<div class=${marks[i]}>${i + 1}</div>`)}</div>
      </div>
      <div class="trace-body">
        <div class="trace-bands" aria-hidden="true">${marks.map((m) => html`<div class=${m}></div>`)}</div>
        <textarea class="trace-text" spellcheck="false" wrap="off" aria-label="Trace"
          placeholder="The calls and the answers to imports appear here as the run goes on. Paste, open or drop an answers file or a proxy-component trace to replay it."
          .value=${live(text)} @input=${(e: Event) => this.onInput((e.target as HTMLTextAreaElement).value)}
          @scroll=${() => this.onScroll()}></textarea>
      </div>
    </div>`;
  }

  protected render() {
    const run = this.edited === undefined ? this.source() : undefined;
    const text = this.edited ?? scriptText(run!);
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
      ${this.renderEditor(text, run)}
      ${this.problem === undefined ? nothing : html`<div class="trace-problem">${this.problem}</div>`}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'trace-pane': TracePane;
  }
}
