import { html, LitElement, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { JSPI_SUPPORTED, loadComponent, LoadedComponent, withWasiShim } from './loader';
import {
  CallLine, implementedImports, Left, parseScript, Script, scriptHeader, ScriptLine, scriptLinesText, scriptOf, scriptText,
} from './answers';
import { browserPlatform, readWasm } from './platform-browser';
import { CallEntry, ImportEntry } from './call-log';
import { ConsolePanel, ConsoleTrace } from './console';
import './console';
import { Driver } from './driver';
import { replay } from './replay';
import { traceText as jsonLines } from './trace';
import { editTrace, TraceEdit, TraceLine } from './trace-edit';
import { TRACE, TracePane } from './trace-pane';
import './trace-pane';
import { renderExports, search } from './exports-view';
import { importTemplate } from './import-template';
import { errorText } from './log';
import { usesResources } from './resources';
import './resource-table';

const EXAMPLES: Array<[file: string, label: string]> = [
  ['calculator.wasm', 'Calculator'],
  ['variants.wasm', 'Variants'],
  ['resource.wasm', 'Resource'],
  ['wasi-http.wasm', 'WASI HTTP'],
  ['printer.wasm', 'Printer'],
  ['fastly.wasm', 'Fastly demo app'],
];

// Example implementations of the imports of the bundled examples, to start editing from.
const EXAMPLE_IMPORT_CODE: Record<string, string> = {
  'docs:adder/add': 'export function add(a, b) { return a + b }',
  // The host resource `Y` of the resource example.
  'imports': [
    'export class Y {',
    '  constructor(a) { this.a = a }',
    '  getA() { return this.a }',
    '  setA(a) { this.a = a }',
    '  static add(y, a) { return new Y(y.a + a) }',
    '}',
  ].join('\n'),
};

// Where the choice of WASI from the shim is kept.
const WASI_SHIM_KEY = 'component-ui.wasi-shim';

// The commented-out template of each import the user can implement, which implements nothing.
function importTemplates(component: LoadedComponent): Record<string, string> {
  return Object.fromEntries(component.customImports.map((pkg) => [pkg, importTemplate(component.imports, pkg)]));
}

interface Session {
  id: number;
  name: string;
  // The component's file name, e.g. `resource.wasm`.
  fileName: string;
  component: LoadedComponent;
  // JS source for each non-WASI import, keyed by package, as edited and as last applied.
  importCode: Record<string, string>;
  appliedCode: Record<string, string>;
  // The commented-out template of each import, which implements nothing.
  templates: Record<string, string>;
  // Whether the exports involve resources, which shows the resource table from the start.
  exportsResources: boolean;
  status: 'instantiating' | 'ready' | 'failed';
  error?: unknown;
  // The instance, and the trace it replays, which goes on live past its lines; the trace's lines
  // of the calls made, for their comments; and how many runs started, so that one replaced by
  // another stops.
  driver?: Driver;
  script?: Script;
  callLines: Array<CallLine | undefined>;
  runs: number;
  // The header of the trace, e.g. how the CLI replays it; and the traces that runs replaced, which
  // Undo runs again, the last first.
  header: string[];
  history: ScriptLine[][];
}

function isWasm(file: File): boolean {
  return file.type === 'application/wasm' || file.name.toLowerCase().endsWith('.wasm');
}

// A file the trace pane opens: an answers file, or proxy-component's JSON Lines.
function isTraceFile(file: File): boolean {
  return /\.(txt|jsonl|json|trace)$/i.test(file.name);
}

@customElement('component-app')
export class ComponentApp extends LitElement {
  @state() accessor session: Session | undefined = undefined;
  @state() accessor loading = false;
  @state() accessor loadError: { title: string; err: unknown } | undefined = undefined;
  @state() accessor dragging = false;
  @state() accessor example = '';
  @query('console-panel') accessor consolePanel!: ConsolePanel | null;
  @query('trace-pane') accessor tracePane!: TracePane | null;
  // Whether the trace pane shows beside the console, and has edits not run.
  @state() accessor traceOpen = false;
  @state() accessor traceEdited = false;
  // The run's trace, and the lines of the entries that came from it, until the log changes.
  private traceCache: { lines: TraceLine[]; marks: Map<CallEntry | ImportEntry, number> } | undefined;
  @query('#wasmFileInput') accessor fileInput!: HTMLInputElement;
  @query('.component-pane') accessor componentPane!: HTMLElement | null;
  // Whether the dialog implementing imports in JavaScript is open.
  @state() accessor editingImports = false;
  // What the exports are filtered by, and whether any of their interfaces is expanded.
  @state() accessor search = '';
  @state() accessor interfacesOpen = true;
  // Whether the preview2 shim provides WASI, or WASI imports are mocked like any other.
  @state() accessor wasiShim = localStorage.getItem(WASI_SHIM_KEY) !== 'false';

  // Guards against a slow load finishing after a newer one has started.
  private loadCounter = 0;

  protected createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    if (!JSPI_SUPPORTED) {
      return;
    }
    document.addEventListener('dragover', this.onDragOver);
    document.addEventListener('dragleave', this.onDragLeave);
    document.addEventListener('drop', this.onDrop);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('dragover', this.onDragOver);
    document.removeEventListener('dragleave', this.onDragLeave);
    document.removeEventListener('drop', this.onDrop);
  }

  protected render() {
    if (!JSPI_SUPPORTED) {
      return html`<header class="app-header">${this.renderBrand()}</header>${this.renderUnsupported()}`;
    }
    return html`
      <header class="app-header">
        ${this.renderBrand()}
        <div class="toolbar">
          <select id="preselectedWasmFile" aria-label="Example components" @change=${this.onExample}>
            <option value="" disabled .selected=${live(this.example === '')}>Load an example…</option>
            ${EXAMPLES.map(([file, label]) =>
              html`<option value=${file} .selected=${live(this.example === file)}>${label}</option>`)}
          </select>
          <wa-button appearance="outlined" @click=${() => this.fileInput.click()}>
            <wa-icon slot="start" name="upload"></wa-icon>
            Upload .wasm
          </wa-button>
          <input type="file" id="wasmFileInput" accept=".wasm" hidden @change=${this.onFileInput} />
        </div>
      </header>
      ${this.session ? this.renderWorkspace(this.session) : this.renderWelcome()}
      <div class=${classMap({ 'drop-overlay': true, visible: this.dragging })} aria-hidden="true">
        <div class="drop-target">
          <wa-icon name="file-arrow-down"></wa-icon>
          Drop a .wasm component to load it, or a trace to replay
        </div>
      </div>
    `;
  }

  private renderBrand() {
    return html`<div class="brand">
      <wa-icon name="cubes" class="brand-icon"></wa-icon>
      <span class="brand-title">Component UI</span>
      ${this.session
        ? html`<wa-tag id="componentName" size="s" variant="brand" pill>${this.session.name}</wa-tag>`
        : nothing}
    </div>`;
  }

  // Components wait on JSPI while the user answers for their imports.
  private renderUnsupported() {
    return html`<main class="welcome">
      <wa-card id="unsupported" class="welcome-card">
        <div class="welcome-body">
          <wa-icon name="triangle-exclamation" class="welcome-icon"></wa-icon>
          <h2>This browser isn't supported</h2>
          <p class="muted">
            Component UI needs WebAssembly JavaScript Promise Integration (JSPI), so that a component
            can wait while you answer for its imports. Open it in a browser that supports JSPI, such as
            a recent Chrome or Edge.
          </p>
        </div>
      </wa-card>
    </main>`;
  }

  private renderWelcome() {
    return html`<main class="welcome">
      <wa-card class="welcome-card">
        <div class="welcome-body">
          <wa-icon name="file-import" class="welcome-icon"></wa-icon>
          <h2>Explore a WebAssembly component</h2>
          <p class="muted">
            Pick an example above, upload a <code>.wasm</code> component, or drop one anywhere on this page.
            Every exported function gets a form generated from its WIT signature.
          </p>
          ${this.loading ? html`<div class="loading"><wa-spinner></wa-spinner> Loading component…</div>` : nothing}
          ${this.loadError ? this.renderError(this.loadError.title, this.loadError.err) : nothing}
        </div>
      </wa-card>
    </main>`;
  }

  private renderError(title: string, err: unknown) {
    return html`<wa-callout id="loadError" variant="danger">
      <strong>${title}</strong><br />${errorText(err)}
    </wa-callout>`;
  }

  // The exports and the resource table side by side, above a full-width console, which also
  // prompts for the results of mocked imports.
  private renderWorkspace(s: Session) {
    // Shown for exports involving resources, or once the guest gets one, e.g. a stdout stream.
    // It is collapsed rather than removed, so the export cards keep their state.
    const resources = s.exportsResources || (s.driver?.registry.rows().length ?? 0) > 0;
    return html`<wa-split-panel id="workspace" class="workspace" orientation="vertical" position="50">
      <div slot="start" class="workspace-top">
        <wa-split-panel
          class=${classMap({ 'top-split': true, 'no-resources': !resources })}
          position=${resources ? 50 : 100}
          ?disabled=${!resources}
        >
          <section slot="start" class="pane component-pane">
            ${keyed(s.id, html`
              ${s.component.customImports.length > 0 ? this.renderImports(s) : nothing}
              <div class=${classMap({ exports: true, searching: this.search.trim() !== '' })} @wa-show=${this.onToggle} @wa-hide=${this.onToggle}>
                ${this.renderExportsToolbar(s)}
                ${keyed(s.driver, this.renderExportsArea(s))}
              </div>
            `)}
          </section>
          <aside slot="end" class="pane resource-pane" ?hidden=${!resources}>
            ${s.status === 'ready'
              ? html`<resource-table .ctx=${s.driver!.ctx} .clearSearch=${() => this.clearSearch()}></resource-table>`
              : html`<div class="muted placeholder">Resource instances appear here once the component is instantiated.</div>`}
          </aside>
        </wa-split-panel>
      </div>
      <aside slot="end" class="pane console-pane">
        <wa-split-panel class=${classMap({ 'console-split': true, 'no-trace': !this.traceOpen })}
          position=${this.traceOpen ? 55 : 100} ?disabled=${!this.traceOpen}>
          <console-panel slot="start" .wasiShim=${this.wasiShim} .traceOpen=${this.traceOpen} .trace=${this.consoleTrace(s)}
            @wasi-shim=${(e: CustomEvent<boolean>) => this.setWasiShim(e.detail)}
            @toggle-trace=${() => (this.traceOpen = !this.traceOpen)}
            @log-change=${() => this.logChanged()}
            @edit-trace=${(e: CustomEvent<TraceEdit>) => this.edit(s, e.detail)}
            @show-line=${(e: CustomEvent<number>) => this.showLine(e.detail)}></console-panel>
          <trace-pane slot="end" ?hidden=${!this.traceOpen} .source=${() => this.trace(s).lines}
            @trace-edited=${(e: CustomEvent<boolean>) => (this.traceEdited = e.detail)}
            .jsonLines=${() => this.jsonLines()} name=${s.fileName.replace(/\.wasm$/i, '')}
            ?disabled=${s.status === 'instantiating'} ?canUndo=${s.history.length > 0}
            @run=${(e: CustomEvent<ScriptLine[]>) => this.rerun(s, e.detail)}
            @clear=${() => this.rerun(s, [])}
            @undo=${() => this.undo(s)}></trace-pane>
        </wa-split-panel>
      </aside>
    </wa-split-panel>`;
  }

  // Imports are mocked in the console by default. The dialog implements them in JavaScript
  // instead, and restarts the component with them; it stays open if that fails.
  private renderImports(s: Session) {
    const pending = s.component.customImports.some((pkg) => (s.importCode[pkg] ?? '') !== (s.appliedCode[pkg] ?? ''));
    return html`<wa-dialog
      id="importsDialog"
      class="imports-dialog"
      label="Implement imports in JavaScript"
      .open=${this.editingImports}
      @wa-after-hide=${(e: Event) => {
        if (e.target === e.currentTarget) {
          this.editingImports = false;
        }
      }}
    >
      <p class="muted imports-help">
        Each interface is an ES module exporting its functions and resource classes. The functions
        you leave out are mocked: the console prompts for their results.
      </p>
      ${s.status === 'failed'
        ? this.renderError('Instantiation failed', s.error)
        : nothing}
      <div class="imports">
        ${s.component.customImports.map((pkg) => html`<wa-textarea
          class="code-editor"
          label=${pkg}
          rows=${Math.min(Math.max(s.importCode[pkg].split('\n').length, 3), 16)}
          placeholder="export function name(...) { ... }"
          .spellcheck=${false}
          .value=${s.importCode[pkg]}
          @input=${(e: Event) => {
            s.importCode[pkg] = (e.target as HTMLTextAreaElement).value;
            this.requestUpdate();
          }}
        ></wa-textarea>`)}
      </div>
      <div slot="footer" class="func-actions">
        ${pending ? html`<span class="muted imports-pending">Not applied yet</span>` : nothing}
        <wa-button
          id="applyImportsButton"
          variant="brand"
          title="Start a new instance of the component with these imports"
          ?loading=${s.status === 'instantiating'}
          @click=${() => this.instantiate(s, s.importCode, this.currentTrace(s))}
        >
          <wa-icon slot="start" name="rotate-right"></wa-icon>
          Apply and restart
        </wa-button>
      </div>
    </wa-dialog>`;
  }

  private renderExportsArea(s: Session) {
    switch (s.status) {
      case 'instantiating':
        return html`<div class="loading placeholder"><wa-spinner></wa-spinner> Instantiating…</div>`;
      case 'failed':
        return this.renderError('Instantiation failed', s.error);
      case 'ready': {
        const driver = s.driver!;
        return renderExports(driver.ctx, driver.exports, search(this.search));
      }
    }
  }

  // Searching and collapsing need the exports; the imports can be edited, e.g. to fix them, once
  // instantiation failed too.
  private renderExportsToolbar(s: Session) {
    const ready = s.status === 'ready';
    return html`<div class="exports-toolbar">
      <wa-input
        size="s"
        ?disabled=${!ready}
        placeholder="Search functions"
        aria-label="Search functions"
        with-clear
        .value=${live(this.search)}
        @input=${(e: Event) => this.onSearch((e.target as HTMLInputElement).value)}
      >
        <wa-icon slot="start" name="magnifying-glass"></wa-icon>
      </wa-input>
      <wa-button size="s" appearance="outlined" ?disabled=${!ready} @click=${() => this.toggleInterfaces()}>
        <wa-icon slot="start" name=${this.interfacesOpen ? 'angles-up' : 'angles-down'}></wa-icon>
        ${this.interfacesOpen ? 'Collapse all' : 'Expand all'}
      </wa-button>
      ${s.component.customImports.length > 0 ? this.renderStubButton(s) : nothing}
    </div>`;
  }

  // Imports are mocked in the console unless implemented in JavaScript, which the badge counts.
  private renderStubButton(s: Session) {
    const count = s.component.customImports.length;
    const implemented = implementedImports(s.appliedCode).length;
    const title = `Implement the ${count} imported interface${count === 1 ? '' : 's'} in JavaScript; `
      + `the functions you leave out are mocked in the console`
      + (implemented > 0 ? ` (${implemented} in JavaScript)` : '');
    return html`<wa-button id="editImportsButton" size="s" appearance="outlined" title=${title} @click=${() => (this.editingImports = true)}>
      <wa-icon slot="start" name="code"></wa-icon>
      JS Stub
      ${implemented > 0 ? html`<wa-badge class="implemented" variant="brand" pill>${implemented}</wa-badge>` : nothing}
    </wa-button>`;
  }

  private interfaceSections() {
    return [...(this.componentPane?.querySelectorAll('wa-details.interface') ?? [])] as Array<HTMLElement & { open: boolean }>;
  }

  private toggleInterfaces() {
    const open = !this.interfacesOpen;
    this.interfaceSections().forEach((d) => (d.open = open));
    this.interfacesOpen = open;
  }

  // Follows the interfaces opened or closed one at a time. The events come from the resource
  // sections and the selects of the cards as well, which don't change it.
  private onToggle = () => {
    this.interfacesOpen = this.interfaceSections().some((d) => d.open);
  };

  // Expands the sections with matches, e.g. collapsed resources.
  private async onSearch(text: string) {
    this.search = text;
    await this.updateComplete;
    this.openMatches();
  }

  private clearSearch() {
    this.search = '';
    return this.updateComplete;
  }

  private openMatches() {
    if (this.search.trim() === '') {
      return;
    }
    this.componentPane?.querySelectorAll<HTMLElement & { open: boolean }>('.exports wa-details:has(func-card:not([hidden]))').forEach((d) => (d.open = true));
  }

  private async load(file: string | File, name: string) {
    const id = ++this.loadCounter;
    this.loading = true;
    this.loadError = undefined;
    try {
      const component = await loadComponent(browserPlatform, await readWasm(file), this.wasiShim);
      if (id !== this.loadCounter) {
        return;
      }
      this.consolePanel?.log.clear();
      // The trace is the component's.
      this.tracePane?.revert();
      this.search = '';
      // The editors start with the example code, or a commented-out template, but the component
      // starts without any, so its imports are mocked in the console.
      const templates = importTemplates(component);
      const importCode = Object.fromEntries(component.customImports.map((pkg) => [pkg, EXAMPLE_IMPORT_CODE[pkg] ?? templates[pkg]]));
      const session: Session = {
        id, name, fileName: typeof file === 'string' ? file : file.name, component, importCode, appliedCode: {}, templates,
        exportsResources: usesResources(component.interfaces),
        status: 'instantiating', callLines: [], runs: 0, header: [], history: [],
      };
      this.session?.driver?.abi.dispose();
      this.session = session;
      this.editingImports = false;
      this.instantiate(session, templates);
    } catch (err) {
      if (id !== this.loadCounter) {
        return;
      }
      console.error(err);
      this.session?.driver?.abi.dispose();
      this.session = undefined;
      this.loadError = { title: `Failed to load ${name}`, err };
    } finally {
      if (id === this.loadCounter) {
        this.loading = false;
      }
    }
  }

  // Runs `trace` on a new instance with the JavaScript applied, e.g. an edited trace, or an empty
  // one to start over. Undo runs the trace it replaces again.
  private rerun(s: Session, trace: ScriptLine[]) {
    s.history.push(this.currentTrace(s));
    this.instantiate(s, s.appliedCode, trace);
  }

  private undo(s: Session) {
    const trace = s.history.pop();
    if (trace) {
      this.instantiate(s, s.appliedCode, trace);
    }
  }

  // The trace of the run: what it did, as an answers file, then the lines it hasn't got to; and
  // the lines of the entries that came from it, e.g. a replayed call, or an answer of the trace's.
  private trace(s: Session): NonNullable<ComponentApp['traceCache']> {
    const panel = this.consolePanel;
    if (!panel || !s.script) {
      return { lines: [], marks: new Map() };
    }
    if (!this.traceCache) {
      const { lines } = scriptOf(panel.log, { header: s.header, callLines: s.callLines });
      const all: TraceLine[] = [...lines, ...scriptLinesText(s.script.ahead()).map((line) => ({ ...line, ahead: true }))];
      const calls = new Set<CallEntry>(panel.log.recordedCalls().filter((_, index) => s.callLines[index] !== undefined));
      const replayed = (entry: CallEntry | ImportEntry) => (entry.kind === 'call'
        ? calls.has(entry)
        : entry.answered?.by?.source.startsWith(`${TRACE}:`) === true);
      const marks = new Map<CallEntry | ImportEntry, number>();
      all.forEach(({ entry }, i) => entry && replayed(entry) && marks.set(entry, i + 1));
      this.traceCache = { lines: all, marks };
    }
    return this.traceCache;
  }

  private logChanged() {
    this.traceCache = undefined;
    if (this.traceOpen) {
      this.tracePane?.requestUpdate();
    }
  }

  // What the console knows of the trace, to mark and edit its entries.
  private consoleTrace(s: Session): ConsoleTrace {
    return {
      line: (entry) => this.trace(s).marks.get(entry),
      durationNs: (entry) => {
        const { lines, marks } = this.trace(s);
        const line = marks.get(entry);
        return line === undefined ? undefined : lines[line - 1].durationNs;
      },
      type: (entry) => s.driver?.importType(entry.record.callee),
      editable: !this.traceEdited && s.status === 'ready',
    };
  }

  // Runs the trace with an edit of the console's, keeping the lines after it.
  private edit(s: Session, edit: TraceEdit) {
    let trace: ScriptLine[];
    try {
      trace = parseScript(scriptText(editTrace(this.trace(s).lines, edit)), TRACE);
    } catch (err) {
      this.consolePanel?.log.logAction('edit the trace').error(err);
      return;
    }
    this.rerun(s, trace);
  }

  // Shows a line of the trace, e.g. that of a console entry.
  private async showLine(n: number) {
    this.traceOpen = true;
    await this.updateComplete;
    this.tracePane?.showLine(n);
  }

  // The run as proxy-component's JSON Lines, as the CLI's --trace writes it.
  private jsonLines(): string {
    return this.consolePanel
      ? jsonLines(scriptOf(this.consolePanel.log, { header: [], callLines: this.session?.callLines }).trace)
      : '';
  }

  // The run's trace, which a new instance replays, e.g. with other JavaScript.
  private currentTrace(s: Session): ScriptLine[] {
    try {
      return parseScript(scriptText(this.trace(s).lines), TRACE);
    } catch (err) {
      console.error(err);
      return [];
    }
  }

  // The run differs from its trace, and goes on without the rest of it: the console says that the
  // trace takes the run's new results from there on, and why.
  private left(panel: ConsolePanel, left: Left) {
    // The line before the first that differs, e.g. 5 for `trace:6`, which the trace keeps.
    const at = Number(/:(\d+)$/.exec(left.line?.source ?? '')?.[1]);
    const where = !at ? '' : at === 1 ? ' from its start' : ` after line ${at - 1}`;
    // The CLI's advice to remove the lines is done already.
    const reason = left.reason.replace(/: remove this line and the ones after it, and run again\.$/, '.');
    panel.log.logAction(`the trace is updated with the new results${where}`).error(reason);
  }

  // Makes the trace's calls on the new instance, while the forms wait. Where the trace has no
  // answer, the console prompts, and the replay goes on once the user answers.
  private async replayTrace(s: Session, run: number) {
    const { driver, script } = s;
    if (!driver || !script || script.calls.length === 0) {
      return;
    }
    const calls = script.calls.map((line) => ({ text: line.call, line }));
    try {
      const outcome = await driver.ctx.activity.track(() => replay(driver, script, calls, s.callLines));
      if (s === this.session && run === s.runs && outcome.stopped) {
        this.consolePanel?.log.logAction('the replay stopped').error(outcome.stopped.reason);
      }
    } catch (err) {
      if (s === this.session && run === s.runs) {
        this.consolePanel?.log.logAction('the replay failed').error(err);
      }
    }
  }

  // Restarts the component with WASI from the shim or not. The imports keep their JavaScript, as
  // edited and as applied; those that become the user's start with their template.
  private setWasiShim(wasiShim: boolean) {
    this.wasiShim = wasiShim;
    localStorage.setItem(WASI_SHIM_KEY, String(wasiShim));
    const s = this.session;
    if (!s || s.component.wasiShim === wasiShim) {
      return;
    }
    const trace = this.currentTrace(s);
    s.component = withWasiShim(s.component, wasiShim);
    s.templates = importTemplates(s.component);
    const kept = (code: Record<string, string>) => Object.fromEntries(s.component.customImports.map((pkg) => [pkg, code[pkg] ?? s.templates[pkg]]));
    s.importCode = kept(s.importCode);
    this.instantiate(s, kept(s.appliedCode), trace);
  }

  // The header of a new instance's trace: how the CLI replays it once saved.
  private setHeader(s: Session, code: Record<string, string>) {
    const name = `${s.fileName.replace(/\.wasm$/i, '')}.answers.txt`;
    // WASI's answers are recorded too, with the shim or without.
    const replay = `component-ui call ${s.fileName} --answers ${name}${s.component.wasiShim ? '' : ' --no-wasi-shim'}`;
    s.header = scriptHeader(`saved from component-ui's console; replay with: ${replay}`, implementedImports(code));
  }

  // Starts a new instance of the component with `code` implementing its imports, on a cleared
  // console, and replays `trace` on it, e.g. the run's, with other JavaScript.
  private async instantiate(s: Session, code = s.importCode, trace: ScriptLine[] = []) {
    s.driver?.abi.dispose();
    const run = ++s.runs;
    const isCurrent = () => s === this.session && run === s.runs;
    s.status = 'instantiating';
    this.requestUpdate();
    try {
      // The instance is logged in the console, which renders once the session does.
      await this.updateComplete;
      if (!isCurrent()) {
        return;
      }
      const panel = this.consolePanel!;
      panel.log.clear();
      this.traceCache = undefined;
      this.setHeader(s, code);
      s.appliedCode = { ...code };
      // Mocked imports get the trace's answers, then the happy path's at the level of the
      // console's settings, if there is one, and are answered in the console otherwise; the guest
      // waits for the answer. Where the run leaves the trace, it goes on live. The settings also
      // say whether the trace's lines are checked against the arguments of the guest's calls.
      const script = new Script(trace, () => panel.defaults, true, () => panel.ignoreArgs);
      script.onLeave = (left) => this.left(panel, left);
      s.script = script;
      s.callLines = [];
      const driver = await Driver.create(browserPlatform, s.component, panel.log, {
        importCode: s.appliedCode,
        answers: script,
        print: (stream, text) => panel.print(stream, text),
        report: (err) => console.error(err),
      });
      if (!isCurrent()) {
        driver.abi.dispose();
        return;
      }
      driver.registry.addEventListener('change', () => this.requestUpdate());
      s.driver = driver;
      s.status = 'ready';
      this.interfacesOpen = true;
    } catch (err) {
      if (!isCurrent()) {
        return;
      }
      console.error(err);
      s.status = 'failed';
      s.error = err;
    }
    this.requestUpdate();
    if (s.status === 'ready') {
      // Applied imports close the dialog; show the beginning of the exports.
      this.editingImports = false;
      await this.updateComplete;
      if (!isCurrent()) {
        return;
      }
      this.openMatches();
      this.componentPane?.scrollTo({ top: 0 });
      await this.replayTrace(s, run);
    }
  }

  // Loads a component; a file dropped may be a trace too, which opens in the trace pane, whereas
  // the Upload button is for components.
  private async loadFile(file: File, traces = false) {
    if (traces && isTraceFile(file)) {
      await this.openTrace(file);
      return;
    }
    if (!isWasm(file)) {
      const err = new Error(traces
        ? `${file.name} is neither a .wasm component nor a trace, an answers file (.txt) or JSON Lines (.jsonl).`
        : `${file.name} is not a .wasm file.`);
      if (this.session) {
        this.consolePanel?.log.logAction(`load ${file.name}`).error(err);
      } else {
        this.loadError = { title: 'Unsupported file', err };
      }
      return;
    }
    this.example = '';
    this.load(file, file.name);
  }

  // Opens a trace in the pane, to run on the component loaded.
  private async openTrace(file: File) {
    if (!this.session) {
      this.loadError = { title: 'Load a component first', err: new Error(`${file.name} is a trace; load its component, then drop it again.`) };
      return;
    }
    this.traceOpen = true;
    await this.updateComplete;
    this.tracePane?.open(await file.text());
  }

  private onExample = (e: Event) => {
    const select = e.target as HTMLSelectElement;
    this.example = select.value;
    this.load(select.value, select.selectedOptions[0].text);
  };

  private onFileInput = () => {
    const file = this.fileInput.files?.[0];
    if (file) {
      this.loadFile(file);
    }
    this.fileInput.value = '';
  };

  private onDragOver = (e: DragEvent) => {
    e.preventDefault();
    this.dragging = true;
  };

  private onDragLeave = (e: DragEvent) => {
    if (!e.relatedTarget) {
      this.dragging = false;
    }
  };

  private onDrop = (e: DragEvent) => {
    e.preventDefault();
    this.dragging = false;
    const file = e.dataTransfer?.files[0];
    if (file) {
      this.loadFile(file, true);
    }
  };
}

declare global {
  interface HTMLElementTagNameMap {
    'component-app': ComponentApp;
  }
}
