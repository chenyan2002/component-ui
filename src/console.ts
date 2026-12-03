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
  type(entry: ImportEntry): WIT.Type | undefined;
  editable: boolean;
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
  // Whether the trace pane is open; the app owns it, and toggles it on the `toggle-trace` event.
  @property({ type: Boolean }) accessor traceOpen = false;
  @property({ attribute: false }) accessor trace: ConsoleTrace | undefined = undefined;
  // The entry whose menu of changes is open.
  @state() accessor menuFor: ImportEntry | undefined = undefined;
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

  // A click elsewhere, or Escape, closes the menu of changes.
  private readonly closeMenu = (e: Event) => {
    if (this.menuFor && (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('.log-menu.open'))) {
      this.menuFor = undefined;
    }
  };

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('click', this.closeMenu);
    document.addEventListener('keydown', this.closeMenu);
    if (this.hasUpdated) {
      this.resizes.observe(this.content);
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
      // The console scrolls itself; focusing mustn't scroll the prompt to the middle.
      prompt.querySelector<HTMLElement>('input, select')?.focus({ preventScroll: true });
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
    return html`
      <div class="panel-header">
        <span class="panel-title"><wa-icon name="terminal"></wa-icon> Console</span>
        <span class="panel-actions">
          <wa-button size="s" appearance=${this.traceOpen ? 'filled' : 'plain'} class="trace-toggle"
            title=${this.traceOpen ? 'Hide the trace' : 'Show the trace: the run as an answers file, to edit and run again'}
            @click=${() => this.dispatchEvent(new CustomEvent('toggle-trace', { bubbles: true }))}>
            <wa-icon name="file-lines" label="Trace"></wa-icon>
          </wa-button>
          <wa-button size="s" appearance="plain" title="Console settings" @click=${() => (this.settingsOpen = true)}>
            <wa-icon name="gear" label="Console settings"></wa-icon>
          </wa-button>
        </span>
      </div>
      ${this.renderSettings()}
      <div class="console" @scroll=${() => this.onScroll()}>
        <div class="console-log">
          ${this.log.entries.length === 0
            ? html`<div class="console-empty">Call a function to see results here.</div>`
            : this.log.entries.map((entry) => this.renderEntry(entry))}
        </div>
      </div>
    `;
  }

  // An import the UI called directly, e.g. a host resource's static, is the call it is under, so
  // only its prompt and detail show there.
  private renderImport(entry: ImportEntry, same = false) {
    return html`<div class="log-import ${entry.status}">
      ${same ? nothing : html`<div class="log-call">
        <span class="log-prompt">↳</span>
        <code>${entry.record.label}</code>
        ${!entry.output ? nothing : html`<span class="log-import-output">= <code>${entry.output}</code></span>`}
        ${renderDefault(entry)}
        ${this.renderMark(entry)}
        ${this.renderMenu(entry)}
      </div>`}
      ${same ? nothing : renderFrames(entry.frames)}

      ${entry.note === undefined ? nothing : html`<div class="log-note">${entry.note}</div>`}
      ${entry.detail === undefined ? nothing : html`<div class="log-output"><pre>${entry.detail}</pre></div>`}
      ${entry.prompt ? this.renderPrompt(entry.prompt) : nothing}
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

  // Where an entry that came from the trace is in it, e.g. `// trace:12`, which shows the line.
  private renderMark(entry: CallEntry | ImportEntry) {
    const line = this.trace?.line(entry);
    return line === undefined ? nothing : html`<button class="log-trace-mark" title="Show this line in the trace"
      @click=${() => this.dispatchEvent(new CustomEvent('show-line', { detail: line, bubbles: true }))}>// trace:${line}</button>`;
  }

  // The menu of an import whose answer can be asked again, which the trace runs again to. The host's
  // own code answers again in a replay, e.g. the user's JavaScript or the shim, and the guest can't
  // wait in a constructor, so theirs can't.
  private renderMenu(entry: ImportEntry) {
    const { record } = entry;
    const host = entry.answered?.by?.host;
    if (!this.trace?.editable || entry.status === 'pending' || record.callKind === 'drop' || record.callKind === 'constructor'
      || host !== undefined || this.trace.type(entry) === undefined) {
      return nothing;
    }
    const open = this.menuFor === entry;
    return html`<span class=${open ? 'log-menu open' : 'log-menu'}>
      <button class="log-menu-trigger" title="Change this in the trace" aria-haspopup="menu" aria-expanded=${open}
        @click=${() => (this.menuFor = open ? undefined : entry)}><wa-icon name="ellipsis" label="Change"></wa-icon></button>
      ${!open ? nothing : html`<div class="log-menu-list" role="menu">
        <button role="menuitem" class="log-menu-item"
          title="Run the trace again up to here, and answer this again, keeping the lines after it while the guest's calls match them"
          @click=${() => {
            this.menuFor = undefined;
            // The replay waits here, with the import's form, which starts from the old answer.
            this.dispatchEvent(new CustomEvent<TraceEdit>('edit-trace', { detail: { entry, value: '?' }, bubbles: true }));
          }}>Change answer</button>
      </div>`}
    </span>`;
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
    const meta = waiting ? 'waiting for an import' : entry.elapsed === undefined ? entry.time : `${entry.time} · ${entry.elapsed} ms`;
    return html`<div class="log-entry ${entry.status}">
      <div class="log-call">
        <span class="log-prompt">›</span>
        <code>${entry.label}</code>
        ${this.renderMark(entry)}
        <span class=${waiting ? 'log-meta waiting' : 'log-meta'}>${meta}</span>
      </div>
      ${imports.length > 0
        ? html`<div class="log-imports">${imports.map((i) => this.renderImport(i, isCall(i)))}</div>`
        : nothing}
      ${!entry.output
        ? nothing
        : html`<div class="log-output">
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
