import { html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { throughLine, withHoles } from './trace-edit';
import type { ReplayInput } from './trace-replay';
import type { ConsolePanel, ConsoleTrace } from './console';
import './console';
import type { AbiStore } from './abi-instrument';
import type { TraceActivity } from './trace-activity';
import type { Point } from './trace-model';
import './trace-activity';

const tabs = ['Console', 'JSONL'] as const;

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
  }

  public async showSubtask(label: string) {
    this.file = undefined;
    this.revert();
    this.view = 'Console';
    await this.updateComplete;
    await this.consolePanel.updateComplete;
    const entry = this.consolePanel.querySelector<HTMLElement>(`[data-subtask="${CSS.escape(label)}"]`);
    entry?.scrollIntoView({ block: 'center' });
    entry?.focus({ preventScroll: true });
  }

  public reset() {
    this.replayStatus = '';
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
  @state() accessor edited: string | undefined = undefined;
  @state() accessor replayStatus = '';
  @state() accessor replayError = '';
  @query('input[type=file]') accessor fileInput!: HTMLInputElement;

  private get recording() {
    return this.edited ?? this.file?.text ?? (this.store?.active ? withHoles(this.store.session.snapshot(), this.consolePanel.log) : '');
  }

  protected createRenderRoot() {
    return this;
  }

  // Follows the run again, e.g. after a run, or for a new component.
  public revert() {
    this.edited = undefined;
    this.replayError = '';
  }

  public open(text: string, name: string) {
    this.revert();
    this.file = { text, name };
    this.view = 'JSONL';
  }

  // Pin a snapshot while editing. Select the first unanswered value so the
  // same JSONL can be filled in the browser or by an agent on disk.
  private async edit() {
    this.edited = this.recording;
    this.replayError = '';
    await this.updateComplete;
    const input = this.querySelector<HTMLTextAreaElement>('.json-editor')!;
    const marker = /"answer"\s*:\s*"\?"/.exec(input.value);
    input.focus();
    if (marker) {
      const start = marker.index + marker[0].length - 2;
      input.setSelectionRange(start, start + 1);
    }
  }

  private async onFile() {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (file) {
      this.open(await file.text(), file.name);
    }
  }

  private run(prefix: boolean, through?: number) {
    const text = through ? throughLine(this.recording, through) : this.recording;
    this.dispatchEvent(new CustomEvent<ReplayInput>('run', { detail: { text, prefix }, bubbles: true }));
  }

  private request(event: 'clear' | 'undo') {
    this.reset();
    this.dispatchEvent(new CustomEvent(event, { bubbles: true }));
  }

  protected updated() {
    const line = this.querySelector<HTMLElement>('.json-lines .chosen') ?? undefined;
    if (line && (line !== this.lastLine || this.activity.follow)) {
      const viewport = line.parentElement!;
      viewport.scrollTop = line.offsetTop - (viewport.clientHeight - line.offsetHeight) / 2;
      this.jsonTop = viewport.scrollTop;
    }
    this.lastLine = line;
  }

  protected render() {
    const edited = this.edited !== undefined;
    const blocked = this.disabled || !this.activity?.points.length || !!this.activity?.issue;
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
              @click=${() => this.view = tab}>${tab}${tab === 'JSONL' && edited ? ' •' : ''}</button>`)}
        </div>
        ${this.file ? html`<div class="trace-file">
          <span>${this.file.name}</span>
          <button @click=${() => { this.file = undefined; this.revert(); }}>Back to live</button>
        </div>` : nothing}
        ${this.replayStatus && !this.file && inConsole && !edited ? html`
          <span class="muted trace-edited" role="status" title="JavaScript stubs and the WASI shim are disabled on this instance. Clear to start over.">
            ${this.replayStatus}
          </span>` : nothing}
        <span class="panel-actions">
          ${inConsole ? html`
            <wa-switch size="s" class="activity-toggle" .checked=${live(this.showActivity)}
              @change=${(e: Event) => this.showActivity = (e.target as HTMLInputElement).checked}>Timeline</wa-switch>
          ` : nothing}
          ${!inConsole || this.file ? html`
            <wa-button size="s" appearance="plain" class="trace-undo" title="Go back to the run before the last Run or Clear, and run it again"
              ?disabled=${!this.canUndo || this.disabled} @click=${() => this.request('undo')}>
              <wa-icon name="rotate-left" label="Undo"></wa-icon>
            </wa-button>
            <wa-button size="s" appearance="plain" class="trace-clear"
              title="Clear the console and start a new instance of the component, with an empty trace"
              ?disabled=${this.disabled} @click=${() => this.request('clear')}>
              <wa-icon name="eraser" label="Clear"></wa-icon>
            </wa-button>
            ${json && !edited ? html`
              <wa-button size="s" appearance="plain" class="trace-edit" ?disabled=${this.disabled || !this.activity?.points.length}
                title="Edit this JSONL recording" @click=${this.edit}>Edit</wa-button>` : nothing}
            ${edited ? html`
              <wa-button size="s" appearance="plain" title="Discard the edits, and follow the run again" @click=${() => this.revert()}>
                Revert
              </wa-button>` : nothing}
            <wa-button size="s" class="trace-run" variant=${edited ? 'neutral' : 'brand'} ?disabled=${blocked}
              title="Verify the complete recording on a fresh instance" @click=${() => this.run(false)}>Replay</wa-button>
            <wa-button size="s" class="trace-continue" variant=${edited ? 'brand' : 'neutral'} ?disabled=${blocked}
              title="Resume this recording with supplied answers, then continue with live mocks"
              @click=${() => this.run(true)}>Continue</wa-button>
          ` : nothing}
          <wa-button size="s" appearance="plain" class="trace-open" title="Open a JSONL recording"
            @click=${() => this.fileInput.click()}>
            <wa-icon name="folder-open" label="Open"></wa-icon>
          </wa-button>
          <input type="file" accept=".jsonl,.trace,application/jsonl" hidden @change=${() => this.onFile()} />
          <wa-button size="s" appearance="plain" class="trace-export"
            title="Export the displayed recording as JSON Lines"
            ?disabled=${this.disabled || !this.activity?.points.length}
            @click=${() => download(`${this.name}.jsonl`, this.recording, 'application/jsonl')}>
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
          <console-panel slot="start" .wasiShim=${this.wasiShim} .trace=${this.trace} .external=${edited || this.file !== undefined}
            @import-prompt=${() => { if (!this.file && !edited) this.view = 'Console'; }}
            @show-observation=${(e: CustomEvent<Point>) => {
              this.activity.select(e.detail);
              this.view = 'JSONL';
            }}
            @ask-again=${(e: CustomEvent<number>) => this.run(true, e.detail - 1)}></console-panel>
          <trace-activity slot="end" ?hidden=${!expanded} .store=${this.store} .file=${this.edited ?? this.file?.text}
            .mode=${json ? 'json' : inConsole && this.showActivity ? 'graph' : 'console'}
            @activity-change=${(e: CustomEvent<boolean>) => {
              this.hasActivity = e.detail;
              this.consolePanel.points = this.activity.points;
              this.consolePanel.traceIssue = this.activity.issue;
              this.requestUpdate();
            }}></trace-activity>
        </wa-split-panel>
        ${json && edited ? html`
          ${this.activity?.issue ? html`<div class="trace-problem">${this.activity.issue}</div>` : nothing}
          <textarea class="json-editor" spellcheck="false" wrap="off" aria-label="Edit JSONL"
            .value=${live(this.edited!)} @input=${(e: Event) => this.edited = (e.target as HTMLTextAreaElement).value}></textarea>
        ` : json ? html`<div class="activity-scroll json-lines" @keydown=${(e: KeyboardEvent) => this.activity.key(e)}
          @scroll=${(e: Event) => {
            const offset = (e.currentTarget as HTMLElement).scrollTop;
            if (offset < this.jsonTop - 1) this.activity.follow = false;
            this.jsonTop = offset;
          }}>${this.activity?.renderLines(this.file ? undefined : this.consolePanel.log)}</div>` : nothing}
        ${this.replayError ? html`<div class="trace-problem" role="alert">${this.replayError}</div>` : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'trace-pane': TracePane;
  }
}
