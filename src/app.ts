import { html, LitElement, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { JSPI_SUPPORTED, loadComponent, LoadedComponent, withWasiShim } from './loader';
import { defaultsSource } from './answering';
import { TraceReplay, type ReplayInput } from './trace-replay';
import { browserPlatform, readWasm } from './platform-browser';
import { ConsolePanel } from './console';
import { Driver } from './driver';
import { TracePane } from './trace-pane';
import './trace-pane';
import { renderExports, search } from './exports-view';
import { importTemplate } from './import-template';
import { errorText } from './log';
import './resource-table';

const EXAMPLES: Array<[file: string, label: string]> = [
  ['calculator.wasm', 'Calculator'],
  ['variants.wasm', 'Variants'],
  ['resource.wasm', 'Resource'],
  ['wasi-http.wasm', 'WASI HTTP'],
  ['wasi_http_p3.wasm', 'WASI HTTP (P3)'],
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

export function implementedImports(code: Record<string, string>): string[] {
  const stripped = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').trim();
  return Object.entries(code).filter(([_, text]) => stripped(text) !== '').map(([pkg]) => pkg);
}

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
  status: 'instantiating' | 'ready' | 'failed';
  error?: unknown;
  driver?: Driver;
  replay?: TraceReplay;
  runs: number;
  history: string[];
}

function isWasm(file: File): boolean {
  return file.type === 'application/wasm' || file.name.toLowerCase().endsWith('.wasm');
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
    const driver = this.session?.driver;
    const hasResources = !!driver && (driver.abi.pairs.size > 0 || driver.abi.sets.size > 0 || driver.registry.rows().length > 0);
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
      ${this.session ? this.renderWorkspace(this.session, hasResources) : this.renderWelcome()}
      <div class=${classMap({ 'drop-overlay': true, visible: this.dragging })} aria-hidden="true">
        <div class="drop-target">
          <wa-icon name="file-arrow-down"></wa-icon>
          Drop a component or JSONL recording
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

  // Keep the form mounted when the first resource appears.
  private renderWorkspace(s: Session, resources: boolean) {
    return html`<wa-split-panel id="workspace" class="workspace" orientation="vertical" position="50">
      <wa-split-panel slot="start" class="workspace-top" position=${resources ? 50 : 100} ?disabled=${!resources}>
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
          ${resources
            ? html`<resource-table .ctx=${s.driver!.ctx} .clearSearch=${() => this.clearSearch()}
                @select-set=${(e: CustomEvent<string | undefined>) => {
                  if (this.tracePane) this.tracePane.activity.selectedSet = e.detail;
                }}
                @show-subtask=${(e: CustomEvent<string>) => this.tracePane?.showSubtask(e.detail)}></resource-table>`
            : nothing}
        </aside>
      </wa-split-panel>
      <trace-pane slot="end" .wasiShim=${this.wasiShim} .trace=${s.replay}
        @wasi-shim=${(e: CustomEvent<boolean>) => this.setWasiShim(e.detail)}
        @log-change=${() => this.tracePane?.refresh()}
        .store=${s.driver?.abi} name=${s.fileName.replace(/\.wasm$/i, '')}
        ?disabled=${s.status === 'instantiating'} ?canUndo=${s.history.length > 0}
        @run=${(e: CustomEvent<ReplayInput>) => this.rerun(s, e.detail)}
        @clear=${() => this.rerun(s)}
        @undo=${() => this.undo(s)}></trace-pane>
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
          @click=${() => this.instantiate(s, s.importCode)}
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
    const implemented = s.replay ? 0 : implementedImports(s.appliedCode).length;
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
      this.tracePane?.reset();
      this.search = '';
      // The editors start with the example code, or a commented-out template, but the component
      // starts without any, so its imports are mocked in the console.
      const templates = importTemplates(component);
      const importCode = Object.fromEntries(component.customImports.map((pkg) => [pkg, EXAMPLE_IMPORT_CODE[pkg] ?? templates[pkg]]));
      const session: Session = {
        id, name, fileName: typeof file === 'string' ? file : file.name, component, importCode, appliedCode: {}, templates,
        status: 'instantiating', runs: 0, history: [],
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

  private rerun(s: Session, input?: ReplayInput) {
    s.history.push(s.driver?.abi.session.snapshot() ?? '');
    this.instantiate(s, s.appliedCode, input);
  }

  private undo(s: Session) {
    const text = s.history.pop();
    if (text !== undefined) this.instantiate(s, s.appliedCode, text ? { text, prefix: true } : undefined);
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
    s.component = withWasiShim(s.component, wasiShim);
    s.templates = importTemplates(s.component);
    const kept = (code: Record<string, string>) => Object.fromEntries(s.component.customImports.map((pkg) => [pkg, code[pkg] ?? s.templates[pkg]]));
    s.importCode = kept(s.importCode);
    this.instantiate(s, kept(s.appliedCode));
  }

  private async instantiate(s: Session, code = s.importCode, input?: ReplayInput) {
    const replayView = this.tracePane?.view;
    const showReplayFailure = (err: unknown) => {
      if (input) this.tracePane?.showReplayFailure(input.text, errorText(err), replayView);
    };
    this.tracePane?.reset();
    s.driver?.abi.dispose();
    s.driver = undefined;
    const run = ++s.runs;
    const isCurrent = () => s === this.session && run === s.runs;
    s.status = 'instantiating';
    this.requestUpdate();
    try {
      // The instance is logged in the console, which renders once the session does.
      await this.updateComplete;
      await this.tracePane?.updateComplete;
      if (!isCurrent()) {
        return;
      }
      const panel = this.consolePanel!;
      panel.log.clear();
      s.appliedCode = { ...code };
      const omitTiming = () => {
        if (isCurrent()) s.driver?.abi.session.omitTiming();
      };
      const answers = defaultsSource(() => {
        omitTiming();
        return panel.defaults;
      });
      const replay = s.replay = input ? new TraceReplay(input.text, {
        live: answers, prefix: input.prefix, relaxed: panel.relaxedReplay, interactive: true, onPrompt: omitTiming,
        onFallback: fallback => {
          if (isCurrent() && this.tracePane) this.tracePane.replayFallback = fallback;
        },
      }) : undefined;
      const driver = replay ? await replay.create(browserPlatform, s.component, panel.log)
        : await Driver.create(browserPlatform, s.component, panel.log, {
          importCode: s.appliedCode, answers,
          print: (stream, text) => panel.print(stream, text),
          report: (err) => console.error(err),
        });
      if (!isCurrent()) {
        driver.abi.dispose();
        return;
      }
      driver.registry.addEventListener('change', () => this.requestUpdate());
      driver.abi.mocks.addEventListener('change', () => panel.requestUpdate());
      for (const table of [driver.abi.pairs, driver.abi.sets]) {
        let visible = table.size > 0;
        table.addEventListener('change', () => {
          if (visible !== (table.size > 0)) this.requestUpdate();
          visible = table.size > 0;
        });
      }
      s.driver = driver;
      s.status = 'ready';
      this.interfacesOpen = true;
    } catch (err) {
      if (!isCurrent()) {
        return;
      }
      showReplayFailure(err);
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
      const { replay, driver } = s;
      if (replay && driver) {
        try {
          await driver.ctx.activity.track(() => replay.run(driver));
          if (isCurrent() && this.tracePane) {
            this.tracePane.replayStatus = input?.prefix ? 'Live mocks' : 'Replayed';
            this.tracePane.refresh();
          }
        } catch (err) {
          if (!isCurrent()) return;
          this.consolePanel?.log.logAction('Replay failed').error(err);
          showReplayFailure(err);
        }
      }
    }
  }

  // Drag and drop also accepts recordings. Upload is for components.
  private async loadFile(file: File, allowTrace = false) {
    if (allowTrace && /\.(jsonl|trace)$/i.test(file.name)) {
      await this.openTrace(file);
      return;
    }
    if (!isWasm(file)) {
      const err = new Error(allowTrace
        ? `${file.name} cannot be opened here. Drop a .wasm component or a .jsonl trace.`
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

  private async openTrace(file: File) {
    if (!this.session) {
      this.loadError = { title: 'Load a component first', err: new Error(`Load a component before opening ${file.name}.`) };
      return;
    }
    this.tracePane?.open(await file.text(), file.name);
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
