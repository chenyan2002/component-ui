import { html, LitElement, nothing } from 'lit';
import { PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { parseScript, ScriptLine, scriptText } from './answers';
import { errorText } from './log';
import type { ConsolePanel, ConsoleTrace } from './console';
import './console';
import type { AbiStore } from './abi-instrument';
import type { TraceActivity } from './trace-activity';
import type { Point } from './trace-model';
import './trace-activity';
import { TraceLine } from './trace-edit';

// Timeline and JSONL share a recording. Opening a file leaves the live session
// and any edits in Answers intact. Only Answers can start a new instance.
// The app owns the runs, on these events:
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
const tabs = ['Console', 'JSONL', 'Answers'] as const;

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
  // Answers follow the console. Timeline follows the ABI recorder.
  @property({ attribute: false }) accessor source: () => TraceLine[] = () => [];
  @property({ attribute: false }) accessor store: AbiStore | undefined = undefined;
  @property({ type: Boolean }) accessor wasiShim = true;
  @property({ attribute: false }) accessor trace: ConsoleTrace | undefined = undefined;
  @query('console-panel') accessor consolePanel!: ConsolePanel;
  @state() accessor view: typeof tabs[number] = 'Console';
  @state() accessor showActivity = true;
  @state() private accessor hasActivity = false;
  private lastLine?: HTMLElement;
  private jsonTop = 0;
  @state() accessor file: { text: string; name: string } | undefined = undefined;
  @query('trace-activity') accessor activity!: TraceActivity;

  public refresh() {
    this.activity?.refresh();
    if (this.view === 'Answers') this.requestUpdate();
  }

  public async showSubtask(label: string) {
    this.file = undefined;
    this.view = 'Console';
    await this.updateComplete;
    await this.consolePanel.updateComplete;
    const entry = this.consolePanel.querySelector<HTMLElement>(`[data-subtask="${CSS.escape(label)}"]`);
    entry?.scrollIntoView({ block: 'center' });
    entry?.focus({ preventScroll: true });
  }

  public reset() {
    this.revert();
    this.file = undefined;
    this.view = 'Console';
  }

  private navigateTabs(event: KeyboardEvent) {
    const index = tabs.indexOf(this.view);
    switch (event.key) {
      case 'ArrowLeft': this.view = tabs[(index + tabs.length - 1) % tabs.length]; break;
      case 'ArrowRight': this.view = tabs[(index + 1) % tabs.length]; break;
      case 'Home': this.view = tabs[0]; break;
      case 'End': this.view = tabs[tabs.length - 1]; break;
      default: return;
    }
    event.preventDefault();
    this.querySelector<HTMLElement>(`#tab-${this.view}`)?.focus();
  }

  // The component's file name without `.wasm`, which the files saved are named after.
  @property() accessor name = 'trace';
  @property({ type: Boolean }) accessor disabled = false;
  // Whether there is a run to go back to.
  @property({ type: Boolean }) accessor canUndo = false;
  // The user's text, once they edit it, and why it doesn't parse, if it doesn't.
  @state() accessor edited: string | undefined = undefined;
  @state() accessor problem: string | undefined = undefined;
  @query('.trace-text') accessor textarea!: HTMLTextAreaElement;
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

  // Both the file picker and drag-and-drop use this path.
  public open(text: string, name: string) {
    if (/\.(jsonl|trace)$/i.test(name)) {
      this.file = { text, name };
      this.view = 'JSONL';
      return;
    }
    this.file = undefined;
    this.view = 'Answers';
    this.onInput(text);
  }

  // Selects line `n`, e.g. that of a console entry, and scrolls it into view.
  public async showLine(n: number) {
    this.view = 'Answers';
    await this.updateComplete;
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

  private onInput(text: string) {
    try {
      parseScript(text, TRACE);
      this.problem = undefined;
    } catch (err) {
      this.problem = errorText(err);
    }
    this.edited = text;
  }

  private async onFile() {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (file) {
      this.open(await file.text(), file.name);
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
    if (changed.has('edited') && (changed.get('edited') === undefined) !== (this.edited === undefined)) {
      this.dispatchEvent(new CustomEvent<boolean>('trace-edited', { detail: this.edited !== undefined, bubbles: true }));
    }
    const line = this.querySelector<HTMLElement>('.json-lines .chosen') ?? undefined;
    if (line && (line !== this.lastLine || this.activity.follow)) {
      const viewport = line.parentElement!;
      viewport.scrollTop = line.offsetTop - (viewport.clientHeight - line.offsetHeight) / 2;
      this.jsonTop = viewport.scrollTop;
    }
    this.lastLine = line;
    if (this.view !== 'Answers') return;
    const hole = this.edited === undefined ? this.source().findIndex((line) => line.hole) + 1 || undefined : undefined;
    if (hole !== undefined && (hole !== this.hole || changed.has('view'))) {
      this.scrollToLine(hole);
    } else if (this.edited === undefined && this.atEnd && hole === undefined) {
      this.textarea.scrollTop = this.textarea.scrollHeight;
    }
    this.hole = hole;
    this.onScroll();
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
          placeholder="The calls and the answers to imports appear here as the run goes on. Paste, open or drop an answers file to replay it."
          .value=${live(text)} @input=${(e: Event) => this.onInput((e.target as HTMLTextAreaElement).value)}
          @scroll=${() => this.onScroll()}></textarea>
      </div>
    </div>`;
  }

  protected render() {
    const answers = this.view === 'Answers';
    const run = answers && this.edited === undefined ? this.source() : [];
    const text = this.edited ?? scriptText(run);
    const edited = this.edited !== undefined;
    const json = this.view === 'JSONL';
    const inConsole = this.view === 'Console';
    // Observe the first event even while the empty graph is collapsed.
    const expanded = this.showActivity && this.hasActivity;
    return html`
      <div class="panel-header trace-heading">
        <div class="trace-tabs" role="tablist" aria-label="Console view" @keydown=${this.navigateTabs}>
          ${tabs.map(tab => html`
            <button role="tab" id="tab-${tab}" aria-selected=${this.view === tab}
              aria-controls="console-content" tabindex=${this.view === tab ? 0 : -1}
              @click=${() => this.view = tab}>${tab}${tab === 'Answers' && edited ? ' •' : ''}</button>`)}
        </div>
        ${this.file ? html`<div class="trace-file">
          <span>${this.file.name}</span>
          <button @click=${() => this.file = undefined}>Back to live</button>
        </div>` : nothing}
        <span class="panel-actions">
          ${inConsole ? html`
            <wa-switch size="s" class="activity-toggle" .checked=${live(this.showActivity)}
              @change=${(e: Event) => this.showActivity = (e.target as HTMLInputElement).checked}>Timeline</wa-switch>
          ` : nothing}
          ${answers ? html`
            <wa-button size="s" appearance="plain" class="trace-save" title="Save the trace as an answers file, which the CLI replays"
              ?disabled=${text === ''} @click=${() => download(`${this.name}.answers.txt`, text, 'text/plain')}>
              <wa-icon name="file-arrow-down" label="Save"></wa-icon>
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
          ` : nothing}
          <wa-button size="s" appearance="plain" class="trace-open" title="Open a JSONL trace or an answers file"
            @click=${() => this.fileInput.click()}>
            <wa-icon name="folder-open" label="Open"></wa-icon>
          </wa-button>
          <input type="file" accept=".txt,.jsonl,.trace,text/plain,application/jsonl" hidden @change=${() => this.onFile()} />
          <wa-button size="s" appearance="plain" class="trace-export"
            title=${edited ? 'Run the edits before exporting' : 'Export the live run as JSON Lines'}
            ?disabled=${edited || this.disabled || !this.store || this.file !== undefined}
            @click=${() => download(`${this.name}.jsonl`, this.store!.session.snapshot(), 'application/jsonl')}>
            <wa-icon name="file-export" label="Export trace"></wa-icon>
          </wa-button>
          <wa-button size="s" appearance="plain" title="Console settings" @click=${() => {
            this.view = 'Console';
            this.consolePanel.settingsOpen = true;
          }}>
            <wa-icon name="gear" label="Console settings"></wa-icon>
          </wa-button>
        </span>
      </div>
      <div id="console-content" role="tabpanel" aria-labelledby="tab-${this.view}">
        <wa-split-panel class="console-split" orientation="vertical" position="70"
          ?hidden=${!inConsole} ?disabled=${!expanded}>
          <console-panel slot="start" .wasiShim=${this.wasiShim} .trace=${this.trace} .external=${this.file !== undefined}
            @import-prompt=${() => { this.file = undefined; this.view = 'Console'; }}
            @show-observation=${(e: CustomEvent<Point>) => {
              this.activity.select(e.detail);
              this.view = 'JSONL';
            }}
            @show-line=${(e: CustomEvent<number>) => this.showLine(e.detail)}></console-panel>
          <trace-activity slot="end" ?hidden=${!expanded} .store=${this.store} .file=${this.file?.text}
            .mode=${json ? 'json' : inConsole ? this.showActivity ? 'graph' : 'console' : 'off'}
            @activity-change=${(e: CustomEvent<boolean>) => {
              this.hasActivity = e.detail;
              this.consolePanel.points = this.activity.points;
              this.consolePanel.traceIssue = this.activity.issue;
              if (json) this.requestUpdate();
            }}></trace-activity>
        </wa-split-panel>
        ${json ? html`<div class="activity-scroll json-lines" @keydown=${(e: KeyboardEvent) => this.activity.key(e)}
          @scroll=${(e: Event) => {
            const offset = (e.currentTarget as HTMLElement).scrollTop;
            if (offset < this.jsonTop - 1) this.activity.follow = false;
            this.jsonTop = offset;
          }}>${this.activity?.renderLines()}</div>` : nothing}
        ${answers ? this.renderEditor(text, edited ? undefined : run) : nothing}
        ${answers && this.problem !== undefined ? html`<div class="trace-problem">${this.problem}</div>` : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'trace-pane': TracePane;
  }
}
