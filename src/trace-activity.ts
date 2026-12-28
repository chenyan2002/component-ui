import { html, LitElement, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type { AbiStore } from './abi-instrument';
import { trace } from './bindgen';
import type { CallLog } from './call-log';
import { withHoles } from './trace-edit';
import { errorText } from './log';
import { duration, spanTime, timeline, type Lane, type Point, type Span } from './trace-model';
import './trace-activity.css';

const labelWidth = 108;
const trackHeight = 16;
const laneCenter = 18;
const laneHeight = (lane: Lane) => 2 * laneCenter + (lane.tracks - 1) * trackHeight;
const axisHeight = 24;

@customElement('trace-activity')
export class TraceActivity extends LitElement {
  @property({ attribute: false }) accessor store: AbiStore | undefined = undefined;
  @property({ attribute: false }) accessor file: string | undefined = undefined;
  @property() accessor mode: 'graph' | 'json' | 'console' | 'off' = 'graph';
  @state() accessor pitch = 52;
  @state() accessor timing = false;
  @state() accessor follow = true;
  @state() accessor selected = 0;
  @state() accessor selectedSet: string | undefined;
  @query('.activity-scroll') accessor viewport!: HTMLElement | null;

  private text?: string;
  issue = '';
  private model = timeline([]);
  get points() { return this.model.points; }
  private pairs = new Map<string, ReturnType<AbiStore['pairs']['rows']>[number]>();
  private frame = 0;
  private lastScroll = 0;
  private observing?: AbiStore;
  private resize = new ResizeObserver(() => this.position());

  protected createRenderRoot() { return this; }

  connectedCallback() {
    super.connectedCallback();
    this.resize.observe(this);
    this.requestUpdate();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.resize.disconnect();
    this.subscribe(undefined);
  }

  private subscribe(store?: AbiStore) {
    if (store === this.observing) return;
    if (this.observing) {
      this.observing.removeEventListener('trace', this.refresh);
      this.observing.pairs.removeEventListener('change', this.refresh);
      this.observing.sets.removeEventListener('change', this.refresh);
    }
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.observing = store;
    if (store) {
      store.addEventListener('trace', this.refresh);
      store.pairs.addEventListener('change', this.refresh);
      store.sets.addEventListener('change', this.refresh);
    }
  }

  // Never call back into a guest's bindgen component during a hook. Collapse
  // bursts of hook, copy and console notifications into one paint.
  readonly refresh = () => {
    if (this.frame || !this.observing) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.read();
      this.requestUpdate();
    });
  };

  protected willUpdate(changed: PropertyValues<this>) {
    if (changed.has('store')) this.selectedSet = undefined;
    const live = this.isConnected && this.mode !== 'off' && this.file === undefined ? this.store : undefined;
    const switched = live !== this.observing;
    this.subscribe(live);
    if ((changed.has('store') && this.file === undefined) || changed.has('file')) {
      this.follow = this.file === undefined;
      this.selected = 0;
      this.text = undefined;
      this.model = timeline([]);
      this.issue = '';
    }
    // A live session may spend most of its time waiting for user input.
    if (changed.has('file')) this.timing = this.file !== undefined;
    if (this.mode !== 'off' && (switched || changed.has('file') || changed.has('store') || changed.has('mode'))) this.read();
  }

  private read() {
    const store = this.observing;
    const text = this.file ?? (store?.active ? store.session.snapshot() : '');
    this.pairs = new Map(store?.pairs.rows().map(pair => [pair.label, pair]));
    if (text === this.text) return;
    this.text = text;
    this.issue = '';
    try {
      const doc = text.trim() ? trace.inspect(text) : { observations: [], skipped: [] };
      this.model = timeline(doc.observations);
      if (doc.skipped.length) {
        const first = doc.skipped[0];
        const count = doc.skipped.length;
        this.issue = `Skipped ${count} invalid ${count === 1 ? 'line' : 'lines'}. L${first.sourceLine} · ${first.message}`;
      }
    } catch (error) {
      this.model = timeline([]);
      this.issue = errorText(error);
    }
    if (this.follow || !this.selected) this.selected = this.follow ? this.model.points.length : 1;
  }

  private get current() { return this.model.points[this.selected - 1]; }
  private x(point: Point) { return labelWidth + (point.number - 0.5) * this.pitch; }

  protected updated(changed: PropertyValues<this>) {
    this.dispatchEvent(new CustomEvent('activity-change', { detail: this.model.points.length > 0 }));
    if (this.follow || changed.has('selected') || changed.has('selectedSet') || changed.has('pitch') || changed.has('file') || changed.has('mode')) {
      this.position();
    }
  }

  private position() {
    const view = this.viewport;
    const point = this.current;
    if (!view?.clientHeight || !point) return;
    const x = this.x(point);
    if (this.follow) view.scrollLeft = view.scrollWidth;
    else if (x < view.scrollLeft + labelWidth + 14 || x > view.scrollLeft + view.clientWidth - 14) {
      view.scrollLeft = x - (view.clientWidth + labelWidth) / 2;
    }
    // At the default height there may be room for just one lane under the axis.
    const member = this.follow ? view.querySelector<HTMLElement>('.set-member') : undefined;
    const row = (member ?? view.querySelector<HTMLElement>('.lane-mark.chosen:not(.shared)'))?.parentElement;
    if (!row) return;
    const y = row.offsetTop - axisHeight;
    if (y < view.scrollTop) view.scrollTop = y;
    else if (row.offsetTop + row.offsetHeight > view.scrollTop + view.clientHeight) {
      view.scrollTop = Math.min(y, row.offsetTop + row.offsetHeight - view.clientHeight);
    }
    this.lastScroll = view.scrollLeft;
  }

  private onScroll() {
    if (!this.viewport) return;
    const offset = this.viewport.scrollLeft;
    if (this.follow && offset < this.lastScroll - 1) this.follow = false;
    this.lastScroll = offset;
  }

  public select(point: Point) {
    this.follow = false;
    this.selected = point.number;
  }

  public async key(event: KeyboardEvent) {
    const view = event.currentTarget as HTMLElement;
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 :
      event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    const point = this.model.points[this.selected - 1 + step];
    if (!point) return;
    this.select(point);
    await this.updateComplete;
    view.querySelector<HTMLElement>('button.chosen:not(.shared)')?.focus({ preventScroll: true });
  }

  private stateOf(span: Span) {
    if (span.end) return this.timing ? spanTime(span) : undefined;
    if (span.kind === 'call') return 'Awaiting result';
    if (span.kind === 'export') return 'Running';
    if (span.kind === 'host') return 'Copy pending';
    const pair = span.start.with.length === 1 ? this.pairs.get(span.start.with[0]) : undefined;
    const end = span.kind === 'read' ? pair?.readable : pair?.writable;
    if (end?.holder === 'guest' && end.status === 'ready') return 'Ready';
    return span.kind === 'read' ? 'Read blocked' : 'Write blocked';
  }

  private renderDetail(point: Point) {
    return html`<div class="activity-detail">
      <div><b>L${point.sourceLine}</b> <code>${point.display}</code></div>
      <div class="activity-metrics">
        ${!this.timing || point.elapsed === undefined ? nothing : html`<span>+${duration(point.elapsed)}</span>`}
        ${point.spans.map(span => {
          const other = span.start === point ? span.end : span.start;
          const state = this.stateOf(span);
          return html`${state ? html`<span>${state}</span>` : nothing}
            ${!this.timing || span.delivery === undefined ? nothing : html`<span>Return to observation ${duration(span.delivery)}</span>`}
            ${other ? html`<button @click=${() => this.select(other)}>Go to L${other.sourceLine}</button>` : nothing}`;
        })}
        ${this.timing && this.file === undefined ? html`<span>Includes time waiting for input</span>` : nothing}
      </div>
    </div>`;
  }

  private renderLane(lane: Lane, rows: Map<string, number>, width: number, members: Set<string>) {
    const current = this.current;
    const y = rows.get(lane.label)!;
    return html`<div class="activity-row" style="width:${width}px;height:${laneHeight(lane)}px">
      <div class="lane-label ${members.has(lane.label) ? 'set-member' : ''}" title=${lane.label}>${lane.label}</div>
      ${lane.spans.map(span => {
        const x = this.x(span.start);
        const length = (span.end ? this.x(span.end) : width - 10) - x;
        const state = this.stateOf(span);
        return html`<div class="lane-span ${span.kind} ${span.end ? '' : 'open'} ${state === 'Ready' ? 'ready' : ''}"
          style="left:${x}px;width:${length}px;margin-top:${span.track * trackHeight}px" title=${state ?? ''}>
          ${state && (!span.end || (length > 105 && span.kind === 'call')) ? html`<span>${state}</span>` : nothing}
        </div>`;
      })}
      ${repeat(lane.marks, p => p.number, p => {
        const own = p.side.val === lane.label;
        const linked = current?.predecessors.includes(p.number) || current?.successors.includes(p.number);
        const shared = own && p.shared.length ? [y, ...p.shared.map(label => rows.get(label)!)] : [];
        const transfer = !own && !p.with.includes(lane.label);
        const inSet = own && p.tag === 'Call' && !!p.callId && members.has(p.callId) && !p.spans[0]?.end;
        const x = this.x(p);
        const title = `L${p.sourceLine} · ${transfer ? 'Transferred ' + lane.label + ' · ' : ''}${p.display}`;
        return html`
          ${shared.length ? html`<div class="lane-join"
            style="left:${x}px;top:${Math.min(...shared) - y + laneCenter}px;height:${Math.max(...shared) - Math.min(...shared)}px"></div>` : nothing}
          <button class="lane-mark ${own ? p.side.tag : 'shared'} ${p === current ? 'chosen' : linked ? 'linked' : ''} ${inSet ? 'set-member' : ''}"
            style="left:${x}px" data-line=${p.sourceLine} title=${title} aria-label=${title}
            tabindex=${own && p === current ? 0 : -1} @click=${() => this.select(p)}>
            ${transfer ? '↔' : !own ? '◇' : p.side.tag === 'host' ? '◆' : p.tag === 'Export' ? '▶' : p.tag === 'Call' ? '○' : '●'}
          </button>`;
      })}
    </div>`;
  }

  private renderGraph() {
    const { points, lanes, pending } = this.model;
    const selected = this.selectedSet && this.observing?.sets.rows().find(set => set.label === this.selectedSet);
    const members = new Set(selected ? selected.members.map(member => member.label) : []);
    const width = labelWidth + points.length * this.pitch + (pending ? 117 : 6);
    const rows = new Map<string, number>();
    let y = 0;
    for (const lane of lanes) {
      rows.set(lane.label, y);
      y += laneHeight(lane);
    }
    const elapsed = this.timing && points[0].at !== undefined;
    const step = Math.ceil(92 / this.pitch);
    return html`<div class="activity-scroll" style="--lane-center:${laneCenter}px;scroll-padding-top:${axisHeight}px"
      @scroll=${this.onScroll} @keydown=${this.key}>
      <div class="activity-row activity-axis" style="width:${width}px;height:${axisHeight}px">
        <div class="lane-label">${elapsed ? 'Elapsed' : 'Event'}<br>Line</div>
        ${points.map((p, i) => html`<div class="lane-tick ${p === this.current ? 'chosen' : ''}" style="left:${this.x(p)}px">
          ${elapsed ? html`<span>${p.elapsed !== undefined && !(i % step) ? duration(p.elapsed) : nothing}</span>`
            : html`<span title=${p.tag} style="width:${this.pitch - 4}px">${p.caption}</span>`}${p.sourceLine}
        </div>`)}
      </div>
      ${lanes.map(lane => this.renderLane(lane, rows, width, members))}
    </div>`;
  }

  // The JSONL tab shares the graph's source lines and selection. Its
  // template is only requested while that tab is visible.
  public renderLines(log?: CallLog) {
    if (!this.text) return html`<div class="console-empty">No observations yet.</div>`;
    const lines = withHoles(this.text, log).replace(/\n$/, '').split(/\r?\n/);
    const points = new Map(this.model.points.map(point => [point.sourceLine, point]));
    return html`${this.diagnostic()}${lines.map((raw, i) => {
      const point = points.get(i + 1);
      const chosen = !!point && point === this.current;
      return html`<button class=${chosen ? 'chosen' : ''} ?disabled=${!point}
        tabindex=${chosen ? 0 : -1} @click=${() => point && this.select(point)}><b>${i + 1}</b>${raw}</button>`;
    })}`;
  }

  private diagnostic() {
    return this.issue ? html`<div class="trace-problem">${this.issue}</div>` : nothing;
  }

  protected render() {
    if (this.mode !== 'graph' || !this.model.points.length) return nothing;
    const { points, lanes } = this.model;
    const last = points[points.length - 1];
    return html`
      <div class="activity-tools">
        <span class="panel-title">Timeline</span>
        ${this.issue ? html`<span class="activity-warning" title=${this.issue}>Skipped lines</span>` : nothing}
        <span>${points.length} ${points.length === 1 ? 'event' : 'events'}${!this.timing || last.elapsed === undefined ? '' : ' · ' + duration(last.elapsed)}</span>
        ${lanes.length > 1 ? html`<span title="Scroll vertically or drag the top edge of the Timeline to see more lanes">· ${lanes.length} lanes</span>` : nothing}
        ${this.current ? this.renderDetail(this.current) : nothing}
        <span class="activity-key"><b>●</b> Guest &nbsp; <b>◆</b> Host &nbsp; ↔ Transfer</span>
        ${points[0].at === undefined ? nothing : html`<button aria-pressed=${this.timing}
          title="Show elapsed times, including time spent answering prompts"
          @click=${() => this.timing = !this.timing}>Timing</button>`}
        <button aria-label="Zoom out" ?disabled=${this.pitch <= 28} @click=${() => this.pitch -= 8}>−</button>
        <button aria-label="Zoom in" ?disabled=${this.pitch >= 84} @click=${() => this.pitch += 8}>+</button>
        ${this.file === undefined ? html`<button aria-pressed=${this.follow} @click=${() => {
          this.follow = !this.follow;
          if (this.follow) this.selected = points.length;
        }}>Follow</button>` : nothing}
      </div>
      ${this.renderGraph()}
    `;
  }
}
