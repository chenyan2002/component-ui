import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { repeat } from 'lit/directives/repeat.js';
import { drop, ExportsContext, watchContext } from './calls';
import { MOCK } from './import-observer';
import { callable, Holding, holdersText, undroppable, Instance, ResourceRegistry, Status } from './resources';
import type { PairEnd } from './stream-pairs';

const STATUS_VARIANTS: Record<Status, string> = { bound: 'success', lent: 'brand', held: 'success', moved: 'warning', dropped: 'neutral' };

// Who holds a live instance, e.g. `held by guest ×2`.
function renderHolders(holding: Holding) {
  const holders = holdersText(holding);
  return holders === undefined ? nothing : html`<div class="instance-holders">${holders}</div>`;
}

// Where the instance came from, what happened to it since, and how it ended, if it did.
function renderHistory(instance: Instance) {
  return html`<code class="instance-origin" title=${instance.origin}>${instance.origin}</code>
    ${instance.history.map((event) => html`<div class="instance-event">→ ${event}</div>`)}
    ${instance.fate ? html`<div class="instance-fate">→ ${instance.fate}</div>` : nothing}`;
}

// The resource's short name and whose it is: `x · guest`, `y · host`, or `y · mock` for a host
// resource component-ui stands in for, as only those are mocked. The tooltip has the owner, τ's
// qualified name, and the instance's identity in Γ.
function renderType(registry: ResourceRegistry, instance: Instance) {
  const { resource, host, identity, obj } = instance;
  const owner = host ? 'host' : 'guest';
  const kind = MOCK in obj ? 'mock' : owner;
  return html`<div class="instance-type" title="${owner}'s ${registry.typeName(resource)} · identity ${identity}">${resource.witName} · ${kind}</div>`;
}

// The header's counts, e.g. `3 bound · 1 lent · 2 ended`.
function countsText(registry: ResourceRegistry, livePairs: number, endedPairs: number): string {
  const counts = registry.counts();
  const parts: Array<[number, string]> = [
    [livePairs, livePairs === 1 ? 'live pair' : 'live pairs'],
    [counts.bound, 'bound'], [counts.lent, 'lent'], [counts.held, 'held'], [counts.moved + counts.dropped + endedPairs, 'ended'],
  ];
  return parts.filter(([n]) => n > 0).map(([n, name]) => `${n} ${name}`).join(' · ');
}

function renderEnd({ holder, status }: PairEnd, operation: 'read' | 'write') {
  const description = {
    idle: `No ${operation} is in progress`,
    blocked: operation === 'write' ? 'Waiting for a read' : 'Waiting for a write',
    pending: 'A copy or cancellation is in progress',
    ready: 'A waitable event is ready to be taken',
    done: 'The operation finished and this end is still open',
    cancelled: 'The operation was cancelled',
    dropped: 'This end is closed',
  };
  const variant = status === 'ready' ? 'success' : status === 'blocked' || status === 'pending' ? 'brand' : 'neutral';
  return html`<wa-tag size="s" variant=${variant} title=${description[status]}>${status}</wa-tag>
    <div class="instance-holders">${status === 'dropped' ? 'dropped by' : 'held by'} ${holder}</div>`;
}

// The resource instances of a component instance, one row each, by their labels in Γ, which is
// what the rows say of who holds them.
@customElement('resource-table')
export class ResourceTable extends LitElement {
  @property({ attribute: false }) accessor ctx!: ExportsContext;
  @state() private accessor expandedPair: string | undefined;
  // Clears the search of the exports, which may hide the card of a method, once it re-rendered.
  @property({ attribute: false }) accessor clearSearch: () => Promise<unknown> = async () => {};

  private readonly onContextChange = () => this.requestUpdate();

  protected createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    watchContext(this.ctx, this.onContextChange, true);
    this.ctx.abi.pairs.addEventListener('change', this.onContextChange);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    watchContext(this.ctx, this.onContextChange, false);
    this.ctx.abi.pairs.removeEventListener('change', this.onContextChange);
  }

  protected render() {
    const { registry, abi } = this.ctx;
    const rows = registry.rows();
    const pairs = abi.pairs.rows();
    const endedPairs = pairs.filter(pair => pair.ended).length;
    const ended = endedPairs > 0 || rows.some(instance => instance.state !== 'live');
    return html`
      <div class="panel-header">
        <span class="panel-title">
          <wa-icon name="cube"></wa-icon> Resources
          <span class="muted">${countsText(registry, pairs.length - endedPairs, endedPairs)}</span>
        </span>
        <wa-button size="s" appearance="plain" ?disabled=${!ended} @click=${() => {
          if (pairs.some(pair => pair.ended && pair.label === this.expandedPair)) this.expandedPair = undefined;
          registry.dismissEnded();
          abi.pairs.dismissEnded();
        }}>
          Clear ended
        </wa-button>
      </div>
      <div class="resource-scroll">
        ${pairs.length === 0 ? nothing : html`
          <table class="resource-table pair-table" aria-label="Streams and futures">
            <thead>
              <tr><th>Pair</th><th>Writer</th><th>Reader</th><th>History</th></tr>
            </thead>
            <tbody>
              ${repeat(pairs, pair => pair.label, pair => html`
                <tr class=${classMap({ 'pair-row': true, dead: pair.ended })} data-id=${pair.label}>
                  <td>
                    <code class="instance-id">${pair.label}</code>
                    <div class="instance-type"><code>${pair.type}</code></div>
                  </td>
                  <td>${renderEnd(pair.writable, 'write')}</td>
                  <td>${renderEnd(pair.readable, 'read')}</td>
                  <td class="pair-history">${this.renderPairHistory(pair.label, pair.history)}</td>
                </tr>`)}
            </tbody>
          </table>`}
        ${rows.length === 0 ? nothing
          : html`<table class="resource-table">
              <thead>
                <tr><th>Instance</th><th>Status</th><th>History</th><th></th></tr>
              </thead>
              <tbody>
                ${repeat(rows, (instance) => `${instance.id}:${instance.version}`, (instance) => this.renderRow(instance))}
              </tbody>
            </table>`}
      </div>
    `;
  }

  private renderPairHistory(label: string, history: readonly string[]) {
    const expanded = this.expandedPair === label;
    const compact = history.length > 3;
    const events = compact && !expanded ? history.slice(-2) : history;
    return html`
      ${compact ? html`<button aria-expanded=${expanded}
        @click=${async (event: MouseEvent) => {
          const cell = (event.currentTarget as HTMLElement).closest('td');
          this.expandedPair = expanded ? undefined : label;
          await this.updateComplete;
          cell?.scrollIntoView({ block: 'nearest' });
        }}>
        ${expanded ? 'Show less' : `${history.length - 2} earlier events`}
      </button>` : nothing}
      <ol>${events.map(event => html`<li>${event}</li>`)}</ol>`;
  }

  // Rows are keyed by version, so a changed row is re-created and plays its highlight.
  private renderRow(instance: Instance) {
    const { id, state } = instance;
    const isLive = state === 'live';
    const holding = this.ctx.registry.holding(instance);
    // Not the guest's handles on a host object, which are its own to drop.
    const canDrop = undroppable(instance) === undefined;
    return html`<tr class=${classMap({ 'resource-row': true, dead: !isLive })} data-id=${id}>
      <td>
        ${this.renderId(instance)}
        ${renderType(this.ctx.registry, instance)}
      </td>
      <td><wa-tag size="s" variant=${STATUS_VARIANTS[holding.status]}>${holding.status}</wa-tag>${renderHolders(holding)}</td>
      <td class="history">${renderHistory(instance)}</td>
      <td class="row-actions">
        ${canDrop
          ? html`<wa-button
              size="s"
              appearance="outlined"
              title="Run the resource's destructor"
              ?disabled=${this.ctx.activity.pending > 0}
              @click=${() => drop(this.ctx, id)}
            >
              Drop
            </wa-button>`
          : isLive
            ? nothing
            : html`<wa-button size="s" appearance="plain" @click=${() => this.ctx.registry.dismiss(id)}>Dismiss</wa-button>`}
      </td>
    </tr>`;
  }

  // A live instance the UI holds opens a menu of its methods.
  private renderId(instance: Instance) {
    const methods = instance.resource.get_method_funcs();
    if (instance.state !== 'live' || !callable(instance) || methods.length === 0) {
      return html`<code class="instance-id">${instance.id}</code>`;
    }
    return html`<wa-dropdown @wa-select=${(e: CustomEvent<{ item: HTMLElement & { value: string } }>) =>
      this.useMethod(instance, e.detail.item.value)}>
      <button slot="trigger" class="instance-id" title="Call a method of ${instance.id}"><code>${instance.id}</code></button>
      ${methods.map(([name, func]) => html`<wa-dropdown-item value=${name}><code>${func.displayName(name)}</code></wa-dropdown-item>`)}
    </wa-dropdown>`;
  }

  // Scrolls to the method's card with the instance selected as `self`, expanding its sections.
  private async useMethod(instance: Instance, name: string) {
    const card = [...document.querySelectorAll('func-card')].find(({ target, name: n }) =>
      target.type === 'method' && target.resource === instance.resource && n === name);
    if (!card) {
      return;
    }
    if (card.hidden) {
      await this.clearSearch();
    }
    card.selectSelf(instance.id);
    for (let section = card.closest('wa-details'); section; section = section.parentElement?.closest('wa-details') ?? null) {
      if (!section.open) {
        // Scroll once the section has finished expanding, so the card has its final position.
        const collapsed = section;
        const shown = new Promise((resolve) => collapsed.addEventListener('wa-after-show', resolve, { once: true }));
        collapsed.open = true;
        await shown;
      }
    }
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('highlight');
    card.addEventListener('animationend', () => card.classList.remove('highlight'), { once: true });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'resource-table': ResourceTable;
  }
}
