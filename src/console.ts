import { html, LitElement, nothing, TemplateResult } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import * as WIT from './wit';
import { DefaultsLevel } from './answering';
import { CallEntry, CallLog, ImportEntry, isOwnCall, LogItem, StreamEntry } from './call-log';
import { FormContext, renderField, typeName } from './form';
import { collapsedFrames } from './frames';
import { ImportPrompt } from './log';
import { TraceEdit } from './trace-edit';
import { consoleObservations } from './console-observations';
import type { Point } from './trace-model';

// The choices of how imports are answered, as the CLI's `--defaults` levels.
const LEVELS: Array<{ level: DefaultsLevel; label: string; description: TemplateResult }> = [
  { level: 'none', label: 'Answer every result', description: html`Every mocked import requires a user input.` },
  {
    level: 'happy', label: 'Fill in obvious results',
    description: html`An import returning a <code>result</code> gets <code>ok</code>, and one returning a resource gets a new
      mock; the others require user input.`,
  },
];

// Where the console's choice of how imports are answered is kept.
const DEFAULTS_KEY = 'component-ui.defaults';

// Where the console's choice of ignoring imports' arguments in a replay is kept.
const IGNORE_ARGS_KEY = 'component-ui.ignore-import-args';

function storedDefaults(): DefaultsLevel {
  const level = localStorage.getItem(DEFAULTS_KEY);
  return LEVELS.find((l) => l.level === level)?.level ?? 'happy';
}

// What the console knows of the session's trace, which its entries are lines of: the pane's line of
// an entry that came from the trace, e.g. a replayed call or answer; the type an import returns,
// if any, which an answer asked again is of; and whether entries can be edited, which they can't
// while the trace pane has edits not run. The app makes the edits, on the `edit-trace` event, whose
// `detail` is the edit, and shows a line on `show-line`, whose `detail` is its number.
export interface ConsoleTrace {
  line(entry: CallEntry | ImportEntry): number | undefined;
  durationNs(entry: CallEntry): number | undefined;
  type(entry: ImportEntry): WIT.Type | undefined;
  editable: boolean;
}

const durationNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 2, useGrouping: false });
const IMPORT_TIMING_LIMIT = 20;

function formatRecordedDuration(ns: number): string {
  return ns >= 1_000_000
    ? `${durationNumber.format(ns / 1_000_000)} ms`
    : `${durationNumber.format(ns / 1_000)} µs`;
}

function importDuration(entry: ImportEntry): number | undefined {
  return entry.answered?.trapped ? undefined : entry.answered?.by?.durationNs;
}

function renderRecordedDuration(ns: number, exportNs?: number) {
  const share = exportNs ? 100 * (ns / exportNs) : undefined;
  return html`<span class="log-meta log-duration" title="Recorded duration">
    ${share === undefined ? nothing : html`<span class="log-timing-track" role="img"
      aria-label=${`${durationNumber.format(share)}% of export duration`}
      title=${`${durationNumber.format(share)}% of export duration`}>
      <span style=${`inline-size: ${Math.min(share, 100)}%`}></span>
    </span>`}
    <span>${formatRecordedDuration(ns)}</span>
  </span>`;
}

function renderImportTiming(imports: ImportEntry[], exportNs: number) {
  const methods = new Map<string, { calls: number; timed: number; total: number; slowest: number }>();
  let total = 0;
  for (const entry of imports) {
    const name = entry.record.callee;
    const method = methods.get(name) ?? { calls: 0, timed: 0, total: 0, slowest: 0 };
    methods.set(name, method);
    method.calls++;
    const duration = importDuration(entry);
    if (duration !== undefined) {
      method.timed++;
      method.total += duration;
      method.slowest = Math.max(method.slowest, duration);
      total += duration;
    }
  }
  const ranked = [...methods].filter(([, method]) => method.timed > 0).sort((a, b) => b[1].total - a[1].total);
  const top = ranked.slice(0, IMPORT_TIMING_LIMIT);
  const remaining = ranked.slice(IMPORT_TIMING_LIMIT).reduce((summary, [, method]) => ({
    calls: summary.calls + method.calls,
    timed: summary.timed + method.timed,
    total: summary.total + method.total,
    slowest: Math.max(summary.slowest, method.slowest),
  }), { calls: 0, timed: 0, total: 0, slowest: 0 });
  const outsideNs = exportNs - total;
  const timedCalls = ({ timed, calls }: { timed: number; calls: number }) => timed === calls ? timed : `${timed} of ${calls}`;
  const share = (ns: number) => exportNs > 0 ? `${durationNumber.format(100 * (ns / exportNs))}%` : '—';
  return html`<section class="log-import-timing" aria-label="Import timing breakdown">
    <table class="log-timing-table" aria-label="Recorded time by import">
      <thead><tr>
        <th scope="col">#</th><th scope="col">Import</th><th scope="col">Timed calls</th>
        <th scope="col">Total</th><th scope="col">% of export</th><th scope="col">Slowest</th>
      </tr></thead>
      <tbody>${top.map(([name, method], index) => html`<tr>
        <td>${index + 1}</td>
        <th scope="row"><code>${name}</code></th>
        <td>${timedCalls(method)}</td>
        <td>${formatRecordedDuration(method.total)}</td>
        <td>${share(method.total)}</td>
        <td>${formatRecordedDuration(method.slowest)}</td>
      </tr>`)}</tbody>
      <tfoot>
        ${remaining.calls === 0 ? nothing : html`<tr>
          <th scope="row" colspan="2">Remaining imports</th>
          <td>${timedCalls(remaining)}</td>
          <td>${formatRecordedDuration(remaining.total)}</td>
          <td>${share(remaining.total)}</td>
          <td>${formatRecordedDuration(remaining.slowest)}</td>
        </tr>`}
        ${outsideNs < 0 ? nothing : html`<tr>
          <th scope="row" colspan="3">Time outside measured imports</th>
          <td>${formatRecordedDuration(outsideNs)}</td>
          <td>${share(outsideNs)}</td>
          <td></td>
        </tr>`}
      </tfoot>
    </table>
    ${outsideNs < 0 ? html`<div class="log-timing-summary">Timed imports exceed the recorded export duration.</div>` : nothing}
  </section>`;
}

// Marks an import that the happy path answered, or the host's own code, e.g. the user's
// JavaScript, which the console can't change.
function renderDefault(entry: ImportEntry | undefined) {
  const source = entry?.answered?.by?.source;
  return source === 'default' || source === 'javascript' || source === 'wasi' ? html`<span class="log-default">// ${source}</span>` : nothing;
}

// The guest's frames of a trap, innermost first, as the CLI prints them.
function renderFrames(frames: string[]) {
  return frames.length === 0 ? nothing : html`<div class="log-frames">${collapsedFrames(frames).map((frame) => html`<div>at ${frame}</div>`)}</div>`;
}

@customElement('console-panel')
export class ConsolePanel extends LitElement {
  @query('.console') accessor list!: HTMLElement;
  @query('.console-log') accessor content!: HTMLElement;
  // Whether the preview2 shim provides WASI; the app owns it, and restarts the component with the
  // `wasi-shim` event's `detail`.
  @property({ type: Boolean }) accessor wasiShim = true;
  // How mocked imports are answered: by the user, or by the happy path where it has an answer,
  // as the CLI's `--defaults` does past its answers file. The app answers by it (see
  // `defaultsSource`), and the console prompts the user for the rest.
  @state() accessor defaults: DefaultsLevel = storedDefaults();
  // Whether a replay of the trace ignores the arguments of imports, as the CLI's
  // `--ignore-import-args` does: an import's line answers the guest's call of it whatever it
  // passes, the trace's drops are ignored, and the trace takes the guest's arguments and drops. The app's script reads it as it answers.
  // On by default, unlike the CLI's.
  @state() accessor ignoreArgs = localStorage.getItem(IGNORE_ARGS_KEY) !== 'false';
  @state() accessor settingsOpen = false;
  public readonly log = new CallLog((added) => {
    if (added) {
      this.follow = true;
    }
    // The console renders the log, and the trace pane writes it.
    this.requestUpdate();
    this.dispatchEvent(new Event('log-change', { bubbles: true }));
  });
  @property({ attribute: false }) accessor trace: ConsoleTrace | undefined = undefined;
  @property({ attribute: false }) accessor points: Point[] = [];
  @property({ attribute: false }) accessor traceIssue = '';
  @property({ attribute: false }) accessor external = false;
  private observations = consoleObservations([], []);
  // The entry whose trace menu is open.
  @state() accessor menuFor: CallEntry | ImportEntry | undefined = undefined;
  @state() private accessor timingFor: CallEntry | undefined = undefined;
  // Whether the console keeps its end in view as it grows: until the user scrolls up, and again
  // once they scroll back down or a new entry is added.
  private follow = true;
  // Where the console last scrolled itself, to tell its own scrolls from the user's.
  private scrolledTo = 0;
  // Entries grow after they render, e.g. as the fields of a prompt render, so follow their size.
  private readonly resizes = new ResizeObserver(() => this.scrollToEnd());
  // Whether the last stream entry, which shows a few lines at a time, scrolls to its end once it
  // renders: when it is new, or when it grew and wasn't scrolled up to read.
  private streamFollow = false;

  // Render into the light DOM so the global stylesheet applies.
  protected createRenderRoot() {
    return this;
  }

  // A click elsewhere, or Escape, closes the trace menu.
  private readonly closeMenu = (e: Event) => {
    if (this.menuFor && (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('.log-menu'))) {
      this.menuFor = undefined;
    }
  };

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('click', this.closeMenu);
    document.addEventListener('keydown', this.closeMenu);
    if (this.hasUpdated) {
      this.resizes.observe(this.content);
      this.resizes.observe(this.list);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('click', this.closeMenu);
    document.removeEventListener('keydown', this.closeMenu);
    this.resizes.disconnect();
  }

  public print(stream: StreamEntry['stream'], text: string) {
    const pre = this.querySelector<HTMLElement>('.log-entry.stream:last-child pre');
    const atEnd = !pre || pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4;
    // Writes that join the last stream entry follow it if it was scrolled to its end.
    const joined = this.log.print(stream, text);
    this.streamFollow ||= !joined || atEnd;
  }

  private setDefaults(level: DefaultsLevel) {
    this.defaults = level;
    localStorage.setItem(DEFAULTS_KEY, level);
  }

  // How imports are answered, whether a replay checks their arguments, and where WASI comes from. The trace pane saves the log, as an
  // answers file, and clears it.
  private renderSettings() {
    return html`<wa-dialog
      label="Console settings"
      class="console-settings"
      .open=${this.settingsOpen}
      @wa-after-hide=${(e: Event) => {
        if (e.target === e.currentTarget) {
          this.settingsOpen = false;
        }
      }}
    >
      <wa-radio-group label="Answering imports" class="console-defaults" .value=${this.defaults}
        @change=${(e: Event) => this.setDefaults((e.target as HTMLInputElement).value as DefaultsLevel)}>
        ${LEVELS.map(({ level, label, description }) => html`<wa-radio value=${level}>
          ${label}<div class="muted console-defaults-description">${description}</div>
        </wa-radio>`)}
      </wa-radio-group>
      <p class="muted">The auto-filled answers are marked <code>// default</code> in the trace.</p>
      <wa-switch class="console-ignore-args" .checked=${live(this.ignoreArgs)} @change=${(e: Event) => {
        this.ignoreArgs = (e.target as HTMLInputElement).checked;
        localStorage.setItem(IGNORE_ARGS_KEY, String(this.ignoreArgs));
      }}>
        Ignore import arguments in a replay
        <div slot="hint" class="console-defaults-description">When enabled, replay checks only the import's name.</div>
      </wa-switch>
      <wa-switch class="console-wasi-shim" .checked=${live(this.wasiShim)} @change=${(e: Event) => {
        this.dispatchEvent(new CustomEvent('wasi-shim', { detail: (e.target as HTMLInputElement).checked, bubbles: true }));
      }}>
        WASI from the shim
        <div slot="hint" class="console-defaults-description">When disabled, WASI imports are also mocked.</div>
      </wa-switch>
    </wa-dialog>`;
  }

  protected firstUpdated() {
    this.resizes.observe(this.content);
    // The first recorded event opens Timeline and shortens the visible log.
    this.resizes.observe(this.list);
  }

  protected updated() {
    if (this.streamFollow) {
      this.streamFollow = false;
      const pre = this.querySelector<HTMLElement>('.log-entry.stream:last-child pre');
      if (pre) {
        pre.scrollTop = pre.scrollHeight;
      }
    }
    this.scrollToEnd();
    // A new prompt takes the focus, so the answer can be typed right away.
    const prompt = this.querySelector<HTMLElement>('.import-prompt:not([data-focused])');
    if (prompt) {
      prompt.dataset.focused = '';
      // Let the console tab become visible before focusing the new input.
      this.dispatchEvent(new Event('import-prompt'));
      queueMicrotask(() => prompt.querySelector<HTMLElement>('input, select')?.focus({ preventScroll: true }));
    }
  }

  private scrollToEnd() {
    if (this.follow) {
      this.list.scrollTop = this.list.scrollHeight;
      this.scrolledTo = this.list.scrollTop;
    }
  }

  // Follows the end only while it is in view, so that scrolling up to read stops following. The
  // event for the console's own scroll may come after the content grew, which isn't the user's.
  private onScroll() {
    const { scrollTop, scrollHeight, clientHeight } = this.list;
    if (scrollTop !== this.scrolledTo) {
      this.follow = scrollHeight - scrollTop - clientHeight < 4;
    }
  }

  protected render() {
    const { entries } = this.log;
    this.observations = consoleObservations(this.external ? [] : entries, this.points);
    return html`
      ${this.renderSettings()}
      <div class="console" @scroll=${() => this.onScroll()}>
        <div class="console-log">
          ${this.traceIssue ? html`<div class="log-note">${this.traceIssue}</div>`
            : this.external && !this.points.length ? html`<div class="console-empty">No recorded events.</div>` : nothing}
          <div ?hidden=${this.external}>
            ${entries.length === 0 && !this.points.length
              ? html`<div class="console-empty">Call a function to see results here.</div>`
              : entries.map((entry) => this.renderEntry(entry))}
          </div>
          ${this.renderObservations(this.observations.rest)}
        </div>
      </div>
    `;
  }

  private prompt(arrow: '›' | '↳', point?: Point) {
    if (!point) return html`<span class="log-prompt">${arrow}</span>`;
    return html`<button class="log-prompt" data-event=${point.tag}
      title=${point.display} aria-label="Show JSONL line ${point.sourceLine}"
      @click=${() => this.dispatchEvent(new CustomEvent('show-observation', { detail: point }))}>${arrow}</button>`;
  }

  private renderObservations(points?: Point[]) {
    return points?.map(point => {
      const delivered = point.spans.some(span => span.kind === 'call' && span.end === point);
      return html`<div class="log-observation">
        ${this.prompt(point.tag === 'Export' ? '›' : '↳', point)}
        <code class=${delivered ? 'log-import-output' : ''}>${point.display}</code>
      </div>`;
    });
  }

  // An import the UI called directly, e.g. a host resource's static, is the call it is under, so
  // only its prompt and detail show there.
  private renderImport(entry: ImportEntry, same = false, exportNs?: number) {
    const duration = importDuration(entry);
    const lines = this.observations.lines.get(entry);
    const subtask = lines?.start.tag === 'Call' && !lines.result ? lines.start : undefined;
    return html`${this.renderObservations(lines?.before)}<div class="log-import ${entry.status}"
      data-subtask=${entry.record.traceId ?? nothing} tabindex="-1">
      ${same ? nothing : html`<div class="log-call">
        ${this.prompt('↳', lines?.start)}
        <code>${entry.record.label}</code>
        ${subtask ? html`<span class="log-subtask">${subtask.callId}</span>` : nothing}
        ${!entry.output || subtask?.spans[0]?.end ? nothing
          : html`<span class="log-import-output" data-event=${lines?.result?.tag ?? nothing}>= <code>${entry.output}</code></span>`}
        ${lines?.result && !entry.output ? html`<span class="muted" data-event=${lines.result.tag}>= ()</span>` : nothing}
        ${renderDefault(entry)}
        ${this.renderMenu(entry)}
        ${duration === undefined ? nothing : renderRecordedDuration(duration, exportNs)}
      </div>`}
      ${same ? nothing : renderFrames(entry.frames)}

      ${entry.note === undefined ? nothing : html`<div class="log-note">${entry.note}</div>`}
      ${entry.detail === undefined ? nothing : html`<div class="log-output"><pre>${entry.detail}</pre></div>`}
      ${entry.prompt && !entry.answered ? this.renderPrompt(entry.prompt) : nothing}
    </div>`;
  }

  private renderPrompt(prompt: ImportPrompt) {
    // The host returns the result to the guest.
    const form: FormContext = { update: () => this.requestUpdate(), registry: prompt.registry, mock: prompt.mock, giver: 'host' };
    // Enter in a field returns the answer, as the Return button does.
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
        e.preventDefault();
        this.act(prompt.answer);
      }
    };
    return html`<div class="import-prompt" @keydown=${onKeydown}>
      <div class="muted">returns ${typeName(prompt.type)}</div>
      ${renderField(prompt.type, prompt.draft, form)}
      <div class="func-actions">
        <wa-button variant="brand" size="s" @click=${() => this.act(prompt.answer)}>Return</wa-button>
        <wa-button appearance="outlined" size="s" title="Fill empty fields with random values" @click=${() => this.act(prompt.random)}>
          Random
        </wa-button>
        <wa-button appearance="plain" variant="danger" size="s" title="Fail the import, trapping the guest" @click=${() => prompt.trap()}>
          Trap
        </wa-button>
      </div>
    </div>`;
  }

  // Runs a prompt action, then re-renders to show its validation errors or random values.
  private act(action: () => void) {
    action();
    this.requestUpdate();
  }

  private renderMenu(entry: CallEntry | ImportEntry) {
    const line = this.trace?.line(entry);
    // The replay can ask for a mock's result again if the guest can wait for it.
    const canChange = entry.kind === 'import' && this.trace?.editable && entry.status !== 'pending'
      && entry.record.callKind !== 'drop' && entry.record.callKind !== 'constructor'
      && entry.answered?.by?.host === undefined && this.trace.type(entry) !== undefined;
    if (line === undefined && !canChange) {
      return nothing;
    }
    const open = this.menuFor === entry;
    return html`<div class=${open ? 'log-menu open' : 'log-menu'}>
      <button class="log-menu-trigger" title="Trace actions" aria-label="Trace actions" aria-haspopup="menu" aria-expanded=${open}
        @click=${() => (this.menuFor = open ? undefined : entry)}><wa-icon name="ellipsis"></wa-icon></button>
      ${!open ? nothing : html`<div class="log-menu-list" role="menu">
        ${line === undefined ? nothing : html`<button role="menuitem" class="log-menu-item" @click=${() => {
          this.menuFor = undefined;
          this.dispatchEvent(new CustomEvent('show-line', { detail: line, bubbles: true }));
        }}>Show trace line ${line}</button>`}
        ${!canChange ? nothing : html`<button role="menuitem" class="log-menu-item"
          title="Run the trace again up to here, and answer this again, keeping the lines after it while the guest's calls match them"
          @click=${() => {
            this.menuFor = undefined;
            // The replay waits here, with the import's form, which starts from the old answer.
            this.dispatchEvent(new CustomEvent<TraceEdit>('edit-trace', { detail: { entry, value: '?' }, bubbles: true }));
          }}>Change answer</button>`}
      </div>`}
    </div>`;
  }

  private renderEntry(entry: LogItem) {
    if (entry.kind === 'import') {
      return html`<div class="log-entry import">${this.renderImport(entry)}</div>`;
    }
    if (entry.kind === 'stream') {
      return html`<div class="log-entry stream ${entry.stream}">
        <span class="log-stream">${entry.stream}</span>
        <pre>${entry.text.replace(/\r?\n$/, '')}</pre>
      </div>`;
    }
    const waiting = entry.imports.some((i) => i.prompt);
    // A call of the UI's to the host may reach an import: a mock's method, which prompts, or the host
    // effect of one. Only its prompt and detail show; the call itself is already shown.
    const isCall = (i: ImportEntry) => isOwnCall(entry, i);
    const imports = entry.imports.filter((i) => !isCall(i) || i.prompt || i.detail !== undefined);
    const duration = entry.elapsed === undefined || entry.failed ? undefined : this.trace?.durationNs(entry);
    const exportNs = entry.record?.kind === 'export' ? duration : undefined;
    const timingImports = exportNs === undefined ? [] : imports.filter((i) => i.record.callKind !== 'drop');
    const timingOpen = this.timingFor === entry;
    const elapsed = entry.elapsed === undefined ? undefined : `${entry.elapsed} ms`;
    const meta = entry.record?.kind === 'export' ? elapsed
      : elapsed === undefined ? entry.time : `${entry.time} · ${elapsed}`;
    const lines = this.observations.lines.get(entry);
    return html`${this.renderObservations(lines?.before)}<div class="log-entry ${entry.status}">
      <div class="log-call">
        ${this.prompt('›', lines?.start)}
        <code>${entry.label}</code>
        ${this.renderMenu(entry)}
        ${waiting ? html`<span class="log-meta waiting">waiting for an import</span>`
          : exportNs !== undefined && timingImports.length > 0 ? html`
              <button class="log-meta log-duration log-timing-toggle" type="button" aria-expanded=${timingOpen}
                aria-label=${`${formatRecordedDuration(exportNs)}. Import timing breakdown`} title="Recorded duration"
                @click=${() => {
                  this.follow = false;
                  this.timingFor = timingOpen ? undefined : entry;
                }}>
                <wa-icon name=${timingOpen ? 'chevron-down' : 'chevron-right'}></wa-icon>${formatRecordedDuration(exportNs)}
              </button>`
          : duration !== undefined ? renderRecordedDuration(duration)
          : meta === undefined ? nothing : html`<span class="log-meta">${meta}</span>`}
      </div>
      ${timingOpen && exportNs !== undefined && timingImports.length > 0 ? renderImportTiming(timingImports, exportNs) : nothing}
      ${imports.length > 0
        ? html`<div class="log-imports">${imports.map((i) => this.renderImport(i, isCall(i), exportNs))}</div>`
        : nothing}
      ${this.renderObservations(lines?.beforeResult)}
      ${!entry.output
        ? lines?.result ? this.renderObservations([lines.result]) : nothing
        : html`<div class="log-output" data-event=${lines?.result?.tag ?? nothing}>
            <pre>${entry.output}${renderDefault(entry.imports.find(isCall))}</pre>
            <wa-copy-button class="log-copy" .value=${entry.output}></wa-copy-button>
          </div>`}
      ${renderFrames(entry.frames)}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'console-panel': ConsolePanel;
  }
}
