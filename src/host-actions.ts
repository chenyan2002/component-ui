import { html, nothing } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import type { ExportsContext } from './calls';
import { initDraft, INVALID, parseDraft } from './draft';
import { renderField } from './form';
import { errorText } from './log';
import type { MockEnd } from './mock-ends';
import { Vec } from './wit';

// One editor per mock end. A blocked operation must leave the other editors
// and the import prompt usable, so none of these actions enter CallActivity.
export class HostActions {
  private readonly stream;
  private readonly write;
  private readonly payload;
  private readonly draft;
  private readonly panel = createRef<HTMLTableRowElement>();
  private capacity = '4096';
  private draining = false;
  private error = '';
  private open = false;

  constructor(private readonly end: MockEnd, private readonly ctx: ExportsContext, private readonly update: () => Promise<unknown>) {
    this.stream = end.type.kind === 'stream';
    this.write = end.end === 'writable';
    this.payload = this.stream ? Vec(end.type._ty) : end.type._ty;
    this.draft = initDraft(this.payload);
  }

  toggle() {
    const { end } = this;
    const action = end.done ? 'Drop' : this.write ? 'Write' : 'Read';
    return html`<button class="host-toggle" aria-expanded=${this.open}
      title="Host ${this.write ? 'writer' : 'reader'} actions for ${end.label}"
      @click=${async () => {
        this.open = !this.open;
        await this.update();
        this.panel.value?.scrollIntoView({ block: 'nearest' });
      }}>${this.open ? 'Hide' : action + '…'}</button>`;
  }

  render(peerDropped: boolean) {
    if (!this.open) return nothing;
    const { end, ctx, write, stream } = this;
    const copy = !end.done;
    const pending = end.pending > 0;
    const streamRead = stream && !write;
    const readiness = streamRead && this.capacity !== '' && Number(this.capacity) === 0;
    const disabled = end.closing || this.draining || (!stream && pending) || (streamRead && !this.capacity);
    const mustWrite = write && !stream && !peerDropped && copy && !pending;
    return html`<tr ${ref(this.panel)} class="host-actions" data-id=${end.label} data-end=${end.end}>
      <td colspan="4">
        <div class="host-form">
          ${end.lastValue === undefined || (write && copy && !peerDropped) ? nothing : html`
            <div class="host-value">
              <span class="muted">${write ? 'Last write' : 'Last read'}</span>
              <code>${end.lastValue}</code>
            </div>`}
          ${!copy ? nothing : write ? renderField(this.payload, this.draft, {
            registry: ctx.registry, mock: ctx.mocks, update: this.update,
          }, stream ? 'Items' : 'Value') : stream ? html`
            <wa-number-input size="s" label="Capacity" min="0" max="268435455" without-steppers
              title="Set to 0 to wait for data or closure without consuming items" .value=${this.capacity}
              @input=${(e: Event) => {
                this.capacity = (e.target as HTMLInputElement).value;
                void this.update();
              }}></wa-number-input>` : nothing}
          <div class="func-actions">
            ${copy ? html`<wa-button size="s" variant="brand" ?disabled=${disabled}
              @click=${() => this.run(write ? 'write' : 'read')}>${write ? 'Write' : readiness ? 'Wait for data' : 'Read'}</wa-button>` : nothing}
            ${copy && streamRead ? html`<wa-button size="s" appearance="outlined"
              title="Read repeatedly until the writer closes" ?disabled=${disabled || readiness}
              @click=${() => this.run('drain')}>Drain</wa-button>` : nothing}
            ${end.cancellable ? html`<wa-button size="s" appearance="outlined"
              title="Cancel the active ${write ? 'write' : 'read'} and keep queued operations"
              @click=${() => this.run('cancel')}>Cancel</wa-button>` : nothing}
            <wa-button size="s" appearance="outlined" ?disabled=${end.closing || mustWrite}
              title=${mustWrite ? 'Write the future before dropping its writer' : 'Close this end after any pending operations'}
              @click=${() => this.run('drop')}>Drop</wa-button>
          </div>
          ${pending ? html`<span class="muted" role="status">${this.draining ? 'Draining…' : `${end.pending} pending`}</span>` : nothing}
        </div>
        ${this.error ? html`<div role="alert" class="field-error">${this.error}</div>` : nothing}
      </td>
    </tr>`;
  }

  private async run(action: 'read' | 'drain' | 'write' | 'drop' | 'cancel') {
    const { end, ctx } = this;
    this.error = '';
    try {
      ctx.abi.session.omitTiming();
      if (action === 'cancel') {
        end.cancel();
      } else if (action === 'drop') {
        await end.drop();
      } else if (action === 'write') {
        const value = parseDraft(this.payload, this.draft, ctx.registry, ctx.mocks);
        if (value === INVALID) return;
        const result = await end.write(value);
        if (this.stream && result.result !== 'cancelled' && result.count < value.length) {
          this.error = `Wrote ${result.count} of ${value.length} items. The remaining items were not sent.`;
        }
      } else if (action === 'drain') {
        this.draining = true;
        for await (const _ of end.drain(Number(this.capacity))) {
          // Completions and their values are already in the pair history.
          if (end.closing) break;
        }
      } else {
        await end.read(this.stream ? Number(this.capacity) : 1);
      }
    } catch (error) {
      this.error = errorText(error);
    } finally {
      if (action === 'drain') this.draining = false;
      void this.update();
    }
  }
}
