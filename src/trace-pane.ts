import { html, LitElement, noChange, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { throughLine, withHoles } from './trace-edit';
import type { ReplayFallback, ReplayInput } from './trace-replay';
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
  @state() private accessor manualHeight: number | undefined;
  @query('.json-editor') accessor editor!: HTMLTextAreaElement | null;
  @query('.json-numbers') accessor numbers!: HTMLElement | null;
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
    this.manualHeight = undefined;
    this.replayStatus = '';
    this.replayFallback = undefined;
    this.revert();
    this.file = undefined;
    this.view = 'Console';
  }

  private resizeTimeline(event: Event) {
    const split = event.currentTarget as HTMLElementTagNameMap['wa-split-panel'];
    if (split.disabled || split.hidden || event.target !== split) return;
    // Web Awesome also emits reposition for our own size changes. Remember
    // user adjustments in pixels so switching tabs can restore them.
    const pixels = split.positionInPixels;
    if (Math.abs(pixels - Number(split.getAttribute('position-in-pixels'))) > 0.5) this.manualHeight = pixels;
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
  @state() private accessor reordered: string | undefined = undefined;
  @state() accessor replayStatus = '';
  @state() accessor replayFallback: ReplayFallback | undefined;
  @state() private accessor replayError: { message: string; input?: string } | undefined;
  @query('input[type=file]') accessor fileInput!: HTMLInputElement;

  private get recording() {
    return this.reordered ?? this.edited ?? this.file?.text ?? (this.store?.active ? withHoles(this.store.session.snapshot(), this.consolePanel.log) : '');
  }

  protected createRenderRoot() {
    return this;
  }

  // Follows the run again, e.g. after a run, or for a new component.
  public revert() {
    this.reordered = undefined;
    this.edited = undefined;
    this.replayError = undefined;
  }

  public open(text: string, name: string, view: typeof tabs[number] = 'JSONL') {
    this.revert();
    this.file = { text, name };
    this.view = view;
  }

  public showReplayFailure(input: string, message: string, view: typeof tabs[number] = 'Console') {
    this.replayFallback = undefined;
    if (!this.store?.active) {
      // Validation failed before there was a run. Keep the input editable.
      this.open(input, 'Replay failed', view);
      this.replayError = { message };
      return;
    }
    // Freeze the same observations that were appearing live. The rejected
    // event belongs in the display but cannot be part of an accepted prefix.
    const session = this.store.session;
    const prefix = session.snapshot();
    const event = session.divergentEvent();
    this.open(event ? prefix + event + '\n' : prefix, 'Replay failed', view);
    this.replayError = { message, input };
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

  // Keep native caret movement and selection in the textarea. Only move the
  // caret from outside when opening a recording or following a Timeline link.
  protected updated(changed: PropertyValues<this>) {
    const input = this.editor;
    if (!input) return;
    const opening = changed.has('view') || changed.has('file') || (changed.has('edited') && this.edited === undefined);
    if (opening) {
      this.jsonTop = 0;
      const hole = /"answer"\s*:\s*"\?"/.exec(input.value);
      const line = this.activity.current?.sourceLine ?? 1;
      const offset = input.value.split('\n', line - 1).reduce((n, row) => n + row.length + 1, 0);
      const select = hole && (changed.has('file') || this.activity.follow || changed.has('edited'));
      const start = changed.has('file') && this.replayError?.input !== undefined ? input.value.length
        : select ? hole.index + hole[0].length - 2 : offset;
      input.setSelectionRange(start, start + (select ? 1 : 0));
      if (select) input.focus({ preventScroll: true });
      const row = input.value.slice(0, start).split('\n').length;
      input.scrollTop = (row - 0.5) * parseFloat(getComputedStyle(input).lineHeight) - input.clientHeight / 2;
    } else if (!this.file && this.edited === undefined && this.activity.follow) {
      input.scrollTop = input.scrollHeight;
    }
    this.syncScroll();
  }

  private syncScroll() {
    if (!this.editor || !this.numbers) return;
    const top = this.editor.scrollTop;
    if (top < this.jsonTop - 1) this.activity.follow = false;
    this.numbers.scrollTop = this.jsonTop = top;
  }

  private selectLine() {
    const input = this.editor!;
    const line = input.value.slice(0, input.selectionStart).split('\n').length;
    const point = this.activity.points.find(p => p.sourceLine === line);
    if (point) this.activity.select(point);
  }

  private renderJson() {
    const text = this.recording;
    const valid = new Set(this.activity.points.map(p => p.sourceLine));
    const selected = this.activity.current?.sourceLine;
    return html`
      ${this.activity.issue ? html`<div class="trace-problem">${this.activity.issue}</div>` : nothing}
      <div class="json-lines">
        <div class="json-numbers" aria-hidden="true">
          ${text.split('\n').map((row, i) => html`<div class=${i + 1 === selected ? 'chosen' : row.trim() && !valid.has(i + 1) ? 'invalid' : ''}>${i + 1}</div>`)}
        </div>
        <textarea class="json-editor" spellcheck="false" wrap="off" aria-label="Edit JSONL"
          placeholder="Call an export or paste a JSONL recording."
          .value=${live(text)} @scroll=${this.syncScroll} @keyup=${this.selectLine} @click=${this.selectLine}
          @input=${(e: Event) => {
            this.reordered = undefined;
            this.edited = (e.target as HTMLTextAreaElement).value;
            this.replayError = undefined;
          }}></textarea>
      </div>`;
  }

  protected render() {
    const replayInput = this.replayError?.input;
    const fallback = this.replayFallback;
    const edited = this.edited !== undefined || this.reordered !== undefined;
    const preferContinue = edited && !this.reordered;
    const blocked = this.disabled || !this.activity?.points.length || !!this.activity?.issue;
    const json = this.view === 'JSONL';
    const inConsole = this.view === 'Console';
    // Observe the first event even while the empty graph is collapsed.
    const expanded = this.showActivity && this.hasActivity;
    // The split position includes half of the 4px divider.
    const height = expanded && inConsole ? this.manualHeight ?? this.activity.preferredHeight + 2 : noChange;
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
          ${replayInput !== undefined
            ? html`<button @click=${() => this.open(replayInput, 'Replay input', this.view)}>Show input</button>`
            : html`<button @click=${() => { this.file = undefined; this.revert(); }}>Back to live</button>`}
        </div>` : nothing}
        ${this.reordered ? html`<span class="trace-edited" role="status"
          title="Replay and export use the new order. Only the original order has recorded timing.">Edited order</span>` : nothing}
        ${this.replayStatus && !this.file && inConsole && !edited ? html`
          <span class="muted trace-edited" role="status" title="JavaScript stubs and the WASI shim are disabled on this instance. Clear to start over.">
            ${this.replayStatus}
          </span>` : nothing}
        <span class="panel-actions">
          ${inConsole ? html`
            <wa-switch size="s" class="activity-toggle" .checked=${live(this.showActivity)}
              @change=${(e: Event) => this.showActivity = (e.target as HTMLInputElement).checked}>Timeline</wa-switch>
          ` : nothing}
          ${!inConsole || this.file || this.reordered ? html`
            <wa-button size="s" appearance="plain" class="trace-undo" title="Go back to the run before the last Run or Clear, and run it again"
              ?disabled=${!this.canUndo || this.disabled} @click=${() => this.request('undo')}>
              <wa-icon name="rotate-left" label="Undo"></wa-icon>
            </wa-button>
            <wa-button size="s" appearance="plain" class="trace-clear"
              title="Clear the console and start a new instance of the component, with an empty trace"
              ?disabled=${this.disabled} @click=${() => this.request('clear')}>
              <wa-icon name="eraser" label="Clear"></wa-icon>
            </wa-button>
            ${edited && !(this.reordered && inConsole && expanded) ? html`
              <wa-button size="s" appearance="plain" title="Discard edits to this recording" @click=${() => this.revert()}>
                Revert
              </wa-button>` : nothing}
            <wa-button size="s" class="trace-run" variant=${preferContinue ? 'neutral' : 'brand'} ?disabled=${blocked}
              title="Run this recording on a fresh instance using the console replay settings" @click=${() => this.run(false)}>Replay</wa-button>
            <wa-button size="s" class="trace-continue" variant=${preferContinue ? 'brand' : 'neutral'} ?disabled=${blocked}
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
      ${fallback && !this.file && !edited ? html`
        <div class="replay-warning" role="alert">
          <wa-icon name="triangle-exclamation"></wa-icon>
          <span>Replay switched to a live mock for <code>${fallback.target}</code>.
            ${fallback.action && !this.replayStatus
              ? html`Choose <strong>${fallback.action}</strong> in the resource table.`
              : 'No recorded input matched.'}</span>
          <wa-button size="s" appearance="plain" title="Dismiss replay warning" @click=${() => { this.replayFallback = undefined; }}>
            <wa-icon name="xmark" label="Dismiss replay warning"></wa-icon>
          </wa-button>
        </div>` : nothing}
      <div id="console-content" role="tabpanel" aria-labelledby="tab-${this.view}">
        <wa-split-panel class="console-split" orientation="vertical" primary="end"
          position-in-pixels=${height} @wa-reposition=${this.resizeTimeline}
          ?hidden=${!inConsole} ?disabled=${!expanded}>
          <console-panel slot="start" .wasiShim=${this.wasiShim} .trace=${this.trace} .external=${edited || this.file !== undefined}
            @import-prompt=${() => { if (!this.file && !edited) this.view = 'Console'; }}
            @show-observation=${(e: CustomEvent<Point>) => {
              this.activity.select(e.detail);
              this.view = 'JSONL';
            }}
            @ask-again=${(e: CustomEvent<number>) => this.run(true, e.detail - 1)}></console-panel>
          <trace-activity slot="end" ?hidden=${!expanded} .store=${this.store} .file=${this.reordered ?? this.edited ?? this.file?.text}
            .followOnOpen=${replayInput !== undefined}
            @reorder=${(e: CustomEvent<string | undefined>) => {
              this.reordered = e.detail && !this.file && this.edited === undefined
                ? withHoles(e.detail, this.consolePanel.log) : e.detail || undefined;
              this.replayError = undefined;
            }}
            .mode=${json ? 'json' : inConsole && this.showActivity ? 'graph' : 'console'}
            @activity-change=${(e: CustomEvent<boolean>) => {
              this.hasActivity = e.detail;
              if ((edited || this.file) && this.editor === document.activeElement) this.selectLine();
              this.consolePanel.points = this.activity.points;
              this.consolePanel.pinned = inConsole && this.showActivity && !this.activity.follow
                ? this.activity.current?.number : undefined;
              this.consolePanel.traceIssue = this.activity.issue;
              this.requestUpdate();
            }}></trace-activity>
        </wa-split-panel>
        ${json ? this.renderJson() : nothing}
        ${this.replayError ? html`<div class="trace-problem" role="alert">${this.replayError.message}</div>` : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'trace-pane': TracePane;
  }
}
