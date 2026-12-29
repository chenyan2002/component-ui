import { html, LitElement, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type { AbiStore } from './abi-instrument';
import { trace } from './bindgen';
import { errorText } from './log';
import { duration, spanTime, timeline, type Lane, type Point, type Span } from './trace-model';
import { movable, ScheduleEdits, type MoveRange } from './trace-schedule';
import './trace-activity.css';

const labelWidth = 108;
const trackHeight = 16;
const laneCenter = 18;
const laneHeight = (lane: Lane) => 2 * laneCenter + (lane.tracks - 1) * trackHeight;
const axisHeight = 24;
const toolbarHeight = 28;

function moveWarning(range: MoveRange, slot?: number) {
  if (range.readerClosedBy === 'unknown') return 'Reader drop unverified';
  if (slot !== undefined && range.readerClosedBy !== undefined && slot < range.readerClosedBy) {
    return 'Reader may still be open';
  }
  return 'Replay may diverge';
}

@customElement('trace-activity')
export class TraceActivity extends LitElement {
  @property({ attribute: false }) accessor store: AbiStore | undefined = undefined;
  @property({ attribute: false }) accessor file: string | undefined = undefined;
  @property({ attribute: false }) accessor followOnOpen = false;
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
  private edits?: ScheduleEdits;
  private movedTo?: number;
  private drag?: {
    id: number; mark: HTMLElement; range: MoveRange; x: number; active: boolean;
  };
  private scrollFrame = 0;
  @state() private accessor dropSlot: number | undefined;
  @state() private accessor notice = '';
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
    this.cancelDrag();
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
    if (changed.has('mode')) this.cancelDrag();
    if (changed.has('store')) this.selectedSet = undefined;
    const live = this.isConnected && this.mode !== 'off' && this.file === undefined ? this.store : undefined;
    const switched = live !== this.observing;
    this.subscribe(live);
    if ((changed.has('store') && this.file === undefined) || changed.has('file')) {
      this.follow = this.file === undefined || this.followOnOpen;
      this.selected = 0;
      this.text = undefined;
      this.model = timeline([]);
      this.issue = '';
    }
    if (changed.has('file') && (changed.get('file') === undefined || this.file === undefined)) this.timing = this.file !== undefined;
    if (this.mode !== 'off' && (switched || changed.has('file') || changed.has('store') || changed.has('mode'))) this.read();
    if (this.movedTo !== undefined && changed.has('file')) {
      if (!this.edits?.edited) this.edits = undefined;
      this.follow = false;
      this.selected = Math.min(this.movedTo, this.points.length);
      this.movedTo = undefined;
    }
  }

  private read() {
    const store = this.observing;
    const text = this.file ?? (store?.active ? store.session.snapshot() : '');
    this.pairs = new Map(store?.pairs.rows().map(pair => [pair.label, pair]));
    if (text === this.text) return;
    this.cancelDrag();
    if (this.movedTo === undefined) {
      this.edits = undefined;
      this.notice = '';
    }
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

  get current() { return this.model.points[this.selected - 1]; }
  get preferredHeight() {
    const lanes = this.model.lanes.slice(0, 3);
    const view = this.viewport;
    const scrollbar = view ? view.offsetHeight - view.clientHeight : 0;
    return toolbarHeight + axisHeight + lanes.reduce((height, lane) => height + laneHeight(lane), 0) + scrollbar;
  }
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
    // Keep the selected lane visible beyond the first three rows.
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
    this.notice = '';
    this.follow = false;
    this.selected = point.number;
  }

  public async key(event: KeyboardEvent) {
    const view = event.currentTarget as HTMLElement;
    if (event.key === 'Escape') {
      this.cancelDrag();
      return;
    }
    if (this.drag) return;
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 :
      event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const range = this.range(event.shiftKey);
      if (range) this.move(range, range.start + step);
      return;
    }
    const point = this.model.points[this.selected - 1 + step];
    if (!point) return;
    this.select(point);
    await this.updateComplete;
    view.querySelector<HTMLElement>('button.chosen:not(.shared)')?.focus({ preventScroll: true });
  }

  private range(single = false) {
    if (this.issue || !this.current || !movable(this.current)) return;
    this.edits ??= new ScheduleEdits(this.points, this.observing?.pairs.futureReaderDrops);
    return this.edits.range(this.selected - 1, single);
  }

  private publishOrder(selected: number) {
    // Keep the original points until the parent supplies the reset text.
    // An intervening render would otherwise re-index the old edited order.
    this.movedTo = selected;
    this.dispatchEvent(new CustomEvent('reorder', { detail: this.edits?.edited ? this.edits.text() : undefined }));
    requestAnimationFrame(() => this.viewport?.querySelector<HTMLElement>('.lane-mark.chosen:not(.shared)')?.focus({ preventScroll: true }));
  }

  private move(range: MoveRange, slot: number) {
    const placement = range.placement(slot);
    this.notice = placement === 'blocked' ? 'Blocked by a dependency or handoff'
      : placement === 'conditional' ? moveWarning(range, slot) : '';
    if (this.edits?.move(range, slot)) this.publishOrder(this.selected + slot - range.start);
  }

  private undoMove(reset = false) {
    if (!this.edits) return;
    this.notice = '';
    this.publishOrder(this.edits.undo(this.selected - 1, reset) + 1);
  }

  private grab(event: PointerEvent, point: Point) {
    if (this.drag || !event.isPrimary || event.button !== 0) return;
    this.select(point);
    const range = this.range(event.shiftKey);
    if (!range) return;
    const mark = event.currentTarget as HTMLElement;
    mark.setPointerCapture(event.pointerId);
    this.drag = { id: event.pointerId, mark, range, x: event.clientX, active: false };
    this.dropSlot = range.start;
  }

  private dragTo(event: PointerEvent) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.active && Math.abs(event.clientX - drag.x) < 4) return;
    drag.active = true;
    drag.x = event.clientX;
    this.pointAtSlot();
  }

  private pointAtSlot() {
    const view = this.viewport;
    if (!view || !this.drag) return;
    const { x, range } = this.drag;
    const box = view.getBoundingClientRect();
    const col = Math.floor((x - box.left + view.scrollLeft - labelWidth) / this.pitch);
    this.dropSlot = col < range.start ? col : Math.max(range.start, col - range.block.length + 1);
    const delta = x < box.left + labelWidth + 12 ? -9 : x > box.right - 24 ? 9 : 0;
    if (delta && !this.scrollFrame) this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const left = view.scrollLeft;
      view.scrollLeft += delta;
      if (left !== view.scrollLeft) this.pointAtSlot();
    });
  }

  private cancelDrag(event?: PointerEvent) {
    const drag = this.drag;
    if (!drag || (event && event.pointerId !== drag.id)) return;
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = 0;
    this.drag = undefined;
    this.dropSlot = undefined;
    if (drag.mark.hasPointerCapture(drag.id)) drag.mark.releasePointerCapture(drag.id);
  }

  private drop(event: PointerEvent) {
    if (this.drag?.id !== event.pointerId) return;
    const { range, active } = this.drag;
    const slot = this.dropSlot;
    this.cancelDrag();
    if (active && slot !== undefined) this.move(range, slot);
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
      </div>
    </div>`;
  }

  private renderRange(range: MoveRange) {
    const { start, block, min, max, stableMin, stableMax } = range;
    // The unchanged slot occupies all columns in the selected block.
    const band = (from: number, to: number, kind: string) => {
      if (from > to) return nothing;
      const first = from > start ? from + block.length - 1 : from;
      const last = to >= start ? to + block.length - 1 : to;
      return html`<div class="move-band ${kind}" style="left:${labelWidth + first * this.pitch}px;width:${(last - first + 1) * this.pitch}px"></div>`;
    };
    const slot = this.dropSlot;
    const target = slot === undefined ? start : slot <= start ? slot : slot + block.length;
    return html`
      ${stableMin > stableMax ? band(min, max, 'conditional') : html`
        ${band(min, stableMin - 1, 'conditional')}${band(stableMin, stableMax, 'stable')}${band(stableMax + 1, max, 'conditional')}`}
      ${slot === undefined || slot === start ? nothing : html`
        <div class="move-target ${range.placement(slot)}"
          style="left:${labelWidth + Math.max(0, Math.min(target, this.points.length)) * this.pitch}px"></div>`}
    `;
  }

  private renderLane(lane: Lane, rows: Map<string, number>, width: number, members: Set<string>, range?: MoveRange) {
    const current = this.current;
    const y = rows.get(lane.label)!;
    return html`<div class="activity-row" style="width:${width}px;height:${laneHeight(lane)}px">
      <div class="lane-label ${members.has(lane.label) ? 'set-member' : ''}" title=${lane.label}>${lane.label}</div>
      ${range ? this.renderRange(range) : nothing}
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
        const draggable = own && !this.issue && movable(p);
        const moving = range && p.number > range.start && p.number <= range.start + range.block.length;
        const linked = current?.predecessors.includes(p.number) || current?.successors.includes(p.number);
        const shared = own && p.shared.length ? [y, ...p.shared.map(label => rows.get(label)!)] : [];
        const transfer = !own && !p.with.includes(lane.label);
        const inSet = own && p.tag === 'Call' && !!p.callId && members.has(p.callId) && !p.spans[0]?.end;
        const x = this.x(p);
        const title = `L${p.sourceLine} · ${transfer ? 'Transferred ' + lane.label + ' · ' : ''}${p.display}` +
          (draggable ? ' · Drag or Alt+←/→ to move. Hold Shift to move one event.' : '');
        return html`
          ${shared.length ? html`<div class="lane-join"
            style="left:${x}px;top:${Math.min(...shared) - y + laneCenter}px;height:${Math.max(...shared) - Math.min(...shared)}px"></div>` : nothing}
          <button class="lane-mark ${own ? p.side.tag : 'shared'} ${p === current ? 'chosen' : linked ? 'linked' : ''} ${inSet ? 'set-member' : ''}"
            style="left:${x}px" data-line=${p.sourceLine} title=${title} aria-label=${title}
            ?data-movable=${draggable} ?data-moving=${moving}
            tabindex=${own && p === current ? 0 : -1}
            @pointerdown=${draggable ? (e: PointerEvent) => this.grab(e, p) : nothing}
            @click=${(e: MouseEvent) => { if (!draggable || !e.detail) this.select(p); }}>
            ${transfer ? '↔' : !own ? '◇' : p.side.tag === 'host' ? '◆' : p.tag === 'Export' ? '▶' : p.tag === 'Call' ? '○' : '●'}
          </button>`;
      })}
    </div>`;
  }

  private renderGraph(range?: MoveRange) {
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
      @scroll=${this.onScroll} @keydown=${this.key}
      @pointermove=${this.dragTo} @pointerup=${this.drop}
      @pointercancel=${this.cancelDrag} @lostpointercapture=${this.cancelDrag}>
      <div class="activity-row activity-axis" style="width:${width}px;height:${axisHeight}px">
        <div class="lane-label">${elapsed ? 'Elapsed' : 'Event'}<br>Line</div>
        ${points.map((p, i) => html`<div class="lane-tick ${p === this.current ? 'chosen' : ''}" style="left:${this.x(p)}px">
          ${elapsed ? html`<span>${p.elapsed !== undefined && !(i % step) ? duration(p.elapsed) : nothing}</span>`
            : html`<span title=${p.tag} style="width:${this.pitch - 4}px">${p.caption}</span>`}${p.sourceLine}
        </div>`)}
      </div>
      ${lanes.map(lane => this.renderLane(lane, rows, width, members, lane.label === this.current?.side.val ? range : undefined))}
    </div>`;
  }

  protected render() {
    if (this.mode !== 'graph' || !this.model.points.length) return nothing;
    const { points, lanes } = this.model;
    const last = points[points.length - 1];
    const range = this.drag?.range ?? (this.follow ? undefined : this.range());
    const slot = this.dropSlot;
    const placement = slot !== undefined && range ? range.placement(slot) : undefined;
    let hint = this.notice;
    if (range && slot !== undefined && slot !== range.start) {
      const before = points[slot > range.start ? slot + range.block.length - 1 : slot - 1];
      const destination = before ? 'After L' + before.sourceLine : 'At start';
      hint = placement === 'blocked' ? 'Blocked by a dependency or handoff'
        : destination + ' · ' + (placement === 'conditional' ? moveWarning(range, slot) : 'Stable');
    }
    return html`
      <div class="activity-tools" style="flex:0 0 ${toolbarHeight}px">
        <span class="panel-title">Timeline</span>
        ${this.issue ? html`<span class="activity-warning" title=${this.issue}>Skipped lines</span>` : nothing}
        <span>${points.length} ${points.length === 1 ? 'event' : 'events'}${!this.timing || last.elapsed === undefined ? '' : ' · ' + duration(last.elapsed)}</span>
        ${lanes.length > 1 ? html`<span title="Scroll vertically or drag the top edge of the Timeline to see more lanes">· ${lanes.length} lanes</span>` : nothing}
        ${this.current ? this.renderDetail(this.current) : nothing}
        ${this.edits?.edited ? html`
          <button @click=${() => this.undoMove()}>Undo move</button>
          <button @click=${() => this.undoMove(true)}>Reset order</button>
        ` : nothing}
        ${hint ? html`<span class="move-hint ${placement ?? ''}" role="status">${hint}</span>`
          : range ? html`<span class="activity-key move-key">Drag ◆ ·
              ${range.stableMin > range.stableMax ? html`<em>${moveWarning(range)}</em>` : html`<b>Stable</b>
                ${range.min < range.stableMin || range.max > range.stableMax ? html` / <em>${moveWarning(range)}</em>` : nothing}`}
            </span>`
          : html`<span class="activity-key"><b>●</b> Guest &nbsp; <b>◆</b> Host &nbsp; ↔ Transfer</span>`}
        ${points[0].at === undefined ? nothing : html`<button aria-pressed=${this.timing}
          title="Show elapsed time since the first observation"
          @click=${() => this.timing = !this.timing}>Timing</button>`}
        <button aria-label="Zoom out" ?disabled=${this.pitch <= 28} @click=${() => this.pitch -= 8}>−</button>
        <button aria-label="Zoom in" ?disabled=${this.pitch >= 84} @click=${() => this.pitch += 8}>+</button>
        ${this.file === undefined ? html`<button aria-pressed=${this.follow} @click=${() => {
          this.follow = !this.follow;
          if (this.follow) this.selected = points.length;
        }}>Follow</button>` : nothing}
      </div>
      ${this.renderGraph(range)}
    `;
  }
}
