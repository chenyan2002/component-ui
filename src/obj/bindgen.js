"use components";
import { environment, exit as exit$1, stderr, stdin, stdout, terminalInput, terminalOutput, terminalStderr, terminalStdin, terminalStdout } from "@bytecodealliance/preview2-shim/cli";
import { monotonicClock } from "@bytecodealliance/preview2-shim/clocks";
import { error, poll as poll$1, streams } from "@bytecodealliance/preview2-shim/io";
import { insecureSeed as insecureSeed$1 } from "@bytecodealliance/preview2-shim/random";
const { getEnvironment } = environment;

if (getEnvironment=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getEnvironment', was 'getEnvironment' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { exit } = exit$1;

if (exit=== undefined) {
  const err = new Error("unexpectedly undefined local import 'exit', was 'exit' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { getStderr } = stderr;

if (getStderr=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getStderr', was 'getStderr' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { getStdin } = stdin;

if (getStdin=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getStdin', was 'getStdin' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { getStdout } = stdout;

if (getStdout=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getStdout', was 'getStdout' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { TerminalInput } = terminalInput;

if (TerminalInput=== undefined) {
  const err = new Error("unexpectedly undefined local import 'TerminalInput', was 'TerminalInput' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { TerminalOutput } = terminalOutput;

if (TerminalOutput=== undefined) {
  const err = new Error("unexpectedly undefined local import 'TerminalOutput', was 'TerminalOutput' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { getTerminalStderr } = terminalStderr;

if (getTerminalStderr=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getTerminalStderr', was 'getTerminalStderr' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { getTerminalStdin } = terminalStdin;

if (getTerminalStdin=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getTerminalStdin', was 'getTerminalStdin' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { getTerminalStdout } = terminalStdout;

if (getTerminalStdout=== undefined) {
  const err = new Error("unexpectedly undefined local import 'getTerminalStdout', was 'getTerminalStdout' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { subscribeDuration } = monotonicClock;

if (subscribeDuration=== undefined) {
  const err = new Error("unexpectedly undefined local import 'subscribeDuration', was 'subscribeDuration' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { Error: Error$1 } = error;

if (Error$1=== undefined) {
  const err = new Error("unexpectedly undefined local import 'Error$1', was 'Error' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { Pollable,
  poll } = poll$1;

if (Pollable=== undefined) {
  const err = new Error("unexpectedly undefined local import 'Pollable', was 'Pollable' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}


if (poll=== undefined) {
  const err = new Error("unexpectedly undefined local import 'poll', was 'poll' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { InputStream,
  OutputStream } = streams;

if (InputStream=== undefined) {
  const err = new Error("unexpectedly undefined local import 'InputStream', was 'InputStream' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}


if (OutputStream=== undefined) {
  const err = new Error("unexpectedly undefined local import 'OutputStream', was 'OutputStream' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}

const { insecureSeed } = insecureSeed$1;

if (insecureSeed=== undefined) {
  const err = new Error("unexpectedly undefined local import 'insecureSeed', was 'insecureSeed' available at instantiation?");
  console.error("ERROR:", err.toString());
  throw err;
}


const emptyFunc = () => {};

let dv = new DataView(new ArrayBuffer());
const dataView = mem => dv.buffer === mem.buffer ? dv : dv = new DataView(mem.buffer);

function toInt64(val) {
  const converted = BigInt(val)
  
  return BigInt.asIntN(64, converted);
}


function toUint64(val) {
  const converted = BigInt(val)
  
  return BigInt.asUintN(64, converted);
}


function toInt16(val) {
  
  val >>>= 0;
  val %= 2 ** 16;
  if (val >= 2 ** 15) {
    val -= 2 ** 16;
  }
  return val;
}


function toInt32(val) {
  
  return val >> 0;
}


function toInt8(val) {
  
  val >>>= 0;
  val %= 2 ** 8;
  if (val >= 2 ** 7) {
    val -= 2 ** 8;
  }
  return val;
}


function toUint16(val) {
  
  val >>>= 0;
  val %= 2 ** 16;
  return val;
}


function toUint32(val) {
  
  return val >>> 0;
}


function toUint8(val) {
  
  val >>>= 0;
  val %= 2 ** 8;
  return val;
}


function _isValidNumericPrimitive(ty, v) {
  if (v === undefined || v === null) { return false; }
  switch (ty) {
    case 'bool':
    return v === 0 || v === 1;
    break;
    case 'u8':
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 255;
    break;
    case 's8':
    return typeof v === 'number' && Number.isInteger(v) && v >= -128 && v <= 127;
    break;
    case 'u16':
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 65535;
    break;
    case 's16':
    return typeof v === 'number' && Number.isInteger(v) && v >= -32768 && v <= 32767;
    case 'u32':
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4_294_967_295;
    case 's32':
    return typeof v === 'number' && Number.isInteger(v) && v >= -2_147_483_648 && v <= 2_147_483_647;
    case 'u64':
    return typeof v === 'bigint' && v >= 0 && v <= 18_446_744_073_709_551_615n;
    case 's64':
    return typeof v === 'bigint' && v >= -9223372036854775808n && v <= 9223372036854775807n;
    break;
    case 'f32':
    case 'f64': return typeof v === 'number';
    default:
    return false;
  }
  return true;
}

function _requireValidNumericPrimitive(ty, v) {
  if (v === undefined  || v === null || !_isValidNumericPrimitive(ty, v)) {
    throw new TypeError(`invalid ${ty} value [${v}]`);
  }
  return true;
}

const isLE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

function _utf16AllocateAndEncode(str, realloc, memory) {
  if (typeof str !== 'string') {
    throw new TypeError('expected a string, received [' + typeof str + ']');
  }
  const len = str.length;
  const ptr = realloc(0, 0, 2, len * 2);
  const out = new Uint16Array(memory.buffer, ptr, len);
  const put = isLE
  ? (i, ch) => { out[i] = ch; }
  : (i, ch) => { out[i] = (ch & 0xff) << 8 | ch >>> 8; };
  for (let i = 0; i < len; i++) {
    let ch = str.charCodeAt(i);
    if ((ch & 0xf800) === 0xd800) {
      if (ch < 0xdc00 && i + 1 < len && (str.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
        put(i++, ch);
        ch = str.charCodeAt(i);
      } else {
        // Unpaired surrogates are replaced, as when converting to a `USVString`
        ch = 0xfffd;
      }
    }
    put(i, ch);
  }
  return { ptr, len, codepoints: [...str].length };
}

const TEXT_DECODER_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const TEXT_ENCODER_UTF8 = new TextEncoder();

function _utf8AllocateAndEncode(s, realloc, memory) {
  if (typeof s !== 'string') {
    throw new TypeError('expected a string, received [' + typeof s + ']');
  }
  if (s.length === 0) { return { ptr: 1, len: 0 }; }
  // Compute the exact allocation size up front. Some older preview1
  // adapters only support an initial allocation, not a subsequent shrink.
  let len = 0;
  let codepoints = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    codepoints++;
    if (ch < 0x80) { len += 1; }
    else if (ch < 0x800) { len += 2; }
    else if (ch >= 0xd800 && ch <= 0xdbff &&
    i + 1 < s.length &&
    (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      len += 4;
      i++;
    } else { len += 3; }
  }
  const ptr = realloc(0, 0, 1, len);
  const { read, written } = TEXT_ENCODER_UTF8.encodeInto(
  s,
  new Uint8Array(memory.buffer, ptr, len),
  );
  if (read !== s.length || written !== len) {
    throw new Error('failed to encode whole string');
  }
  const res = { ptr, len, codepoints };
  return res;
}


function validateGuestChar(i) {
  if ((i > 0x10ffff) || (i >= 0xd800 && i <= 0xdfff)) { throw new TypeError(`not a valid char`); }
  return String.fromCodePoint(i);
}


function validateHostChar(s) {
  if (typeof s !== 'string') { throw new TypeError(`must be a string`); }
  return s.codePointAt(0);
}

const T_FLAG = 1 << 30;
const T_OWN = 2 ** 32;
const HANDLE_INDEX_SPACES = new Map();

function getHandleIndexSpace(key) {
  let space = HANDLE_INDEX_SPACES.get(key);
  if (space === undefined) {
    // One index space per component instance (Canonical ABI
    // `inst.handles`): resource handles, waitables, waitable sets and
    // error contexts share it. Freed indices are reused LIFO, as
    // `Table.add` does. Index 0 is never a handle.
    space = {
      next: 1,
      free: [],
      alloc() { return this.free.length > 0 ? this.free.pop() : this.next++; },
      release(idx) { this.free.push(idx); },
    };
    HANDLE_INDEX_SPACES.set(key, space);
  }
  return space;
}


function rscTableCreateOwn(table, rep) {
  // Reps are u32: one from a core function arrives as a signed i32
  rep >>>= 0;
  table._createdReps.add(rep);
  const handle = getHandleIndexSpace(table._componentIdx ?? table).alloc();
  table[handle << 1] = 0;
  table[(handle << 1) + 1] = rep + T_OWN;
  return handle;
}

const RESOURCE_SCOPE_TASKS = new Map();
const WebAssemblyRuntimeError = WebAssembly.RuntimeError;

function rscTableRemove(table, handle) {
  const scope = table[handle << 1];
  const val = table[(handle << 1) + 1];
  const own = val >= T_OWN;
  const rep = own ? val - T_OWN: val;
  // A borrowed entry can store zero without being freed.
  if (val === undefined || (scope & T_FLAG) !== 0) {
    throw new WebAssemblyRuntimeError(`unknown handle index ${handle}`);
  }
  if (own && scope !== 0) {
    throw new WebAssemblyRuntimeError('cannot remove owned resource while borrowed');
  }
  const borrowTask = own ? undefined : RESOURCE_SCOPE_TASKS.get(scope);
  // Mark the slot freed and give its index back to the instance's space.
  table[handle << 1] = T_FLAG;
  table[(handle << 1) + 1] = 0;
  getHandleIndexSpace(table._componentIdx ?? table).release(handle);
  borrowTask?.removeBorrowedHandle();
  return { rep, scope, own };
}

let RESOURCE_SCOPE_ID = 0;

let curResourceBorrows = [];
const ASYNC_TASKS_BY_COMPONENT_IDX = new Map();
const ASYNC_CURRENT_COMPONENT_IDXS = [];
const CURRENT_TASK_META = {};

function getCurrentTask(componentIdx, taskID) {
  let usedGlobal = false;
  if (componentIdx === undefined || componentIdx === null) {
    throw new Error('missing component idx'); // TODO(fix)
    // componentIdx = ASYNC_CURRENT_COMPONENT_IDXS.at(-1);
    // usedGlobal = true;
  }
  
  const taskMetas = ASYNC_TASKS_BY_COMPONENT_IDX.get(componentIdx);
  if (taskMetas === undefined || taskMetas.length === 0) { return undefined; }
  
  if (taskID) {
    return taskMetas.find(meta => meta.task.id() === taskID);
  }
  
  // The task whose guest code is running is the one the metadata
  // wrappers record for the component (and restore when a suspended
  // stack resumes). The component's most recently created task may
  // be another one, e.g. a prepared callee that has not entered yet
  // while an earlier task of the component is suspended.
  const current = CURRENT_TASK_META[componentIdx];
  if (current && current.taskID !== undefined) {
    const currentMeta = taskMetas.find(meta => meta.task.id() === current.taskID);
    if (currentMeta) { return currentMeta; }
  }
  
  const taskMeta = taskMetas[taskMetas.length - 1];
  if (!taskMeta || !taskMeta.task) { return undefined; }
  
  return taskMeta;
}
const ASYNC_STATE = new Map();

function promiseWithResolvers() {
  if (Promise.withResolvers) {
    return Promise.withResolvers();
  } else {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }
}

const _debugLog = (...args) => {
  if (!globalThis?.process?.env?.JCO_DEBUG) { return; }
  console.debug(...args);
};

class Waitable {
  #componentIdx;
  
  #pendingEventFn = null;
  
  #promise;
  #resolve;
  #reject;
  
  #waitableSet = null;
  
  #hasSyncWaiter = false;
  
  #idx = null; // to component-global waitables
  
  target;
  
  constructor(args) {
    const { componentIdx, target } = args;
    this.#componentIdx = componentIdx;
    this.target = args.target;
    this.#resetPromise();
  }
  
  componentIdx() { return this.#componentIdx; }
  isInSet() { return this.#waitableSet !== null; }
  
  idx() { return this.#idx; }
  setIdx(idx) {
    if (idx === 0) { throw new Error("waitable idx cannot be zero"); }
    this.#idx = idx;
  }
  
  setTarget(tgt) { this.target = tgt; }
  
  #resetPromise() {
    const { promise, resolve, reject } = promiseWithResolvers()
    this.#promise = promise;
    this.#resolve = resolve;
    this.#reject = reject;
  }
  
  resolve() { this.#resolve(); }
  reject(err) { this.#reject(err); }
  promise() { return this.#promise; }
  
  hasPendingEvent() {
    // _debugLog('[Waitable#hasPendingEvent()]', {
      //     componentIdx: this.#componentIdx,
      //     waitable: this,
      //     waitableSet: this.#waitableSet,
      //     hasPendingEvent: this.#pendingEventFn !== null,
      // });
      return this.#pendingEventFn !== null;
    }
    
    setPendingEvent(fn) {
      _debugLog('[Waitable#setPendingEvent()] args', {
        waitable: this,
        inSet: this.#waitableSet,
      });
      this.#pendingEventFn = fn;
    }
    
    getPendingEvent() {
      _debugLog('[Waitable#getPendingEvent()] args', {
        waitable: this,
        inSet: this.#waitableSet,
        hasPendingEvent: this.#pendingEventFn !== null,
      });
      if (this.#pendingEventFn === null) { return null; }
      const eventFn = this.#pendingEventFn;
      this.#pendingEventFn = null;
      const e = eventFn();
      this.#resetPromise();
      return e;
    }
    
    join(waitableSet) {
      _debugLog('[Waitable#join()] args', {
        waitable: this,
        waitableSet: waitableSet,
        isRemoval: waitableSet === null,
      });
      
      if (this.#waitableSet === undefined) {
        throw new TypeError('waitable set must be not be undefined');
      }
      
      if (this.#waitableSet) {
        this.#waitableSet.removeWaitable(this);
      }
      
      this.#waitableSet = waitableSet;
      
      if (waitableSet) {
        this.#waitableSet.addWaitable(this);
      }
    }
    
    drop() {
      _debugLog('[Waitable#drop()] args', {
        componentIdx: this.#componentIdx,
        waitable: this,
      });
      this.join(null);
    }
    
    async waitForPendingEvent(args) {
      const { cstate } = args;
      if (!cstate) { throw new TypeError('missing component state'); }
      
      if (this.#waitableSet !== null || this.#hasSyncWaiter) {
        throw new Error("waitable is already in a set/has a sync waiter");
      }
      this.#hasSyncWaiter = true;
      await cstate.waitUntil({
        cancellable: false,
        readyFn: () => this.hasPendingEvent(),
      });
      this.#hasSyncWaiter = false;
    }
    
  }
  const INSTANCE_FLAGS = new Map();
  const STORE_TRAP = { error: null };
  const STORE_ASYNC_STATE = { deadlockCheck: null, pendingHostOperations: 0 };
  
  function _checkForDeadlock() {
    if (STORE_ASYNC_STATE.deadlockCheck !== null || STORE_TRAP.error !== null) { return; }
    STORE_ASYNC_STATE.deadlockCheck = setTimeout(() => {
      STORE_ASYNC_STATE.deadlockCheck = null;
      if (STORE_TRAP.error !== null || STORE_ASYNC_STATE.pendingHostOperations > 0) { return; }
      
      const suspendedTasks = new Set();
      for (const state of ASYNC_STATE.values()) {
        if (state.hasPendingSchedulerWork()) {
          state.runTickLoop();
          return;
        }
        for (const meta of state.suspendedTaskMetas()) {
          suspendedTasks.add(meta.task);
        }
      }
      
      const unresolvedRoots = new Set();
      for (const task of suspendedTasks) {
        const root = task.getRootTask();
        if (!root.isResolvedState()) { unresolvedRoots.add(root); }
      }
      if (unresolvedRoots.size === 0) { return; }
      
      const err = new WebAssemblyRuntimeError('wasm trap: deadlock detected: event loop cannot make further progress');
      // Which tasks were waiting, and on whose behalf. The message stays
      // exactly what the Canonical ABI calls for, so this rides alongside
      // it: a deadlock reported from a real program is otherwise a bare
      // sentence, and the state that produced it is gone by the time
      // anyone reads the failure.
      err.deadlockDetail = {
        pendingHostOperations: STORE_ASYNC_STATE.pendingHostOperations,
        suspendedTasks: [...suspendedTasks].map((task) => ({
          taskID: task.id(),
          componentIdx: task.componentIdx(),
          state: task.taskState(),
          rootTaskID: task.getRootTask().id(),
        })),
        unresolvedRootTaskIDs: [...unresolvedRoots].map((root) => root.id()),
      };
      STORE_TRAP.error = err;
      for (const root of unresolvedRoots) {
        root.setErrored(err);
        root.reject(err);
      }
      for (const task of suspendedTasks) {
        if (!task.isResolvedState() && unresolvedRoots.has(task.getRootTask())) {
          task.setErrored(err);
          task.reject(err);
        }
      }
      // A deadlock is a trap of the whole store: no instance may be entered again.
      for (const state of ASYNC_STATE.values()) { state.markTrapped(err); }
      for (const state of ASYNC_STATE.values()) { state.abandonLockWaiters(); }
      for (const state of ASYNC_STATE.values()) { state.abandonAdmissionWaiters(); }
      for (const state of ASYNC_STATE.values()) { state.runTickLoop(); }
    }, 0);
  }
  
  const CORE_TRAP_MESSAGES = new Map([
  ['unreachable', "wasm trap: wasm `unreachable` instruction executed"],
  ['memory access out of bounds', "wasm trap: out of bounds memory access"],
  ['divide by zero', "wasm trap: integer divide by zero"],
  ['remainder by zero', "wasm trap: integer divide by zero"],
  ['divide result unrepresentable', "wasm trap: integer overflow"],
  ['float unrepresentable in integer range', "wasm trap: invalid conversion to integer"],
  ['table index is out of bounds', "wasm trap: undefined element: out of bounds table access"],
  ['function signature mismatch', "wasm trap: indirect call type mismatch"],
  ['call stack exhausted', "wasm trap: call stack exhausted"],
  ]);
  function _normalizeCoreTrap(err) {
    if (!(err instanceof WebAssemblyRuntimeError)) { return err; }
    const message = CORE_TRAP_MESSAGES.get(err.message);
    if (message !== undefined) { err.message = message; }
    return err;
  }
  
  class RepTable {
    // Sentinel marking a freed slot; the freelist link for a freed slot
    // lives in the odd cell. This keeps get()/contains()/remove() on freed
    // reps well-defined (previously they returned/corrupted freelist links).
    static FREE = Symbol('RepTable.free');
    
    #data = [0, null];
    #size = 0;
    #target;
    // An index space shared with the other handle kinds of a component
    // instance (see `getHandleIndexSpace`); without one, this table keeps
    // its own free list.
    #space = null;
    
    constructor(args) {
      this.target = args?.target;
      this.#space = args?.space ?? null;
    }
    
    data() { return this.#data; }
    
    insert(val) {
      if (this.#space !== null) {
        const rep = this.#space.alloc();
        this.#data[rep << 1] = val;
        this.#data[(rep << 1) + 1] = null;
        this.#size += 1;
        return rep;
      }
      _debugLog('[RepTable#insert()] args', { val, target: this.target });
      const freeIdx = this.#data[0];
      if (freeIdx === 0) {
        this.#data.push(val);
        this.#data.push(null);
        const rep = (this.#data.length >> 1) - 1;
        _debugLog('[RepTable#insert()] inserted', { val, target: this.target, rep });
        this.#size += 1;
        return rep;
      }
      const placementIdx = freeIdx << 1;
      if (this.#data[placementIdx] !== RepTable.FREE) {
        throw new Error('corrupt rep table freelist: head does not point at a freed slot');
      }
      this.#data[0] = this.#data[placementIdx + 1];
      this.#data[placementIdx] = val;
      this.#data[placementIdx + 1] = null;
      _debugLog('[RepTable#insert()] inserted', { val, target: this.target, rep: freeIdx });
      this.#size += 1;
      return freeIdx;
    }
    
    get(rep) {
      _debugLog('[RepTable#get()] args', { rep, target: this.target });
      if (rep === 0) { throw new WebAssemblyRuntimeError('invalid resource rep during get, (cannot be 0)'); }
      
      const baseIdx = rep << 1;
      const val = this.#data[baseIdx];
      if (val === RepTable.FREE) { return undefined; }
      return val;
    }
    
    contains(rep) {
      _debugLog('[RepTable#contains()] args', { rep, target: this.target });
      if (rep === 0) { throw new Error('invalid resource rep during contains, (cannot be 0)'); }
      
      const baseIdx = rep << 1;
      const val = this.#data[baseIdx];
      return val !== RepTable.FREE && !!val;
    }
    
    remove(rep) {
      _debugLog('[RepTable#remove()] args', { rep, target: this.target });
      if (rep === 0) { throw new Error('invalid resource rep during remove, (cannot be 0)'); }
      if (this.#space !== null) {
        const baseIdx = rep << 1;
        const val = this.#data[baseIdx];
        if (val === undefined || val === RepTable.FREE) {
          throw new WebAssemblyRuntimeError(`unknown handle index ${rep}`);
        }
        this.#data[baseIdx] = RepTable.FREE;
        this.#data[baseIdx + 1] = null;
        this.#size -= 1;
        this.#space.release(rep);
        return val;
      }
      if (this.#data.length === 2) { throw new Error('invalid'); }
      
      const baseIdx = rep << 1;
      if (baseIdx >= this.#data.length) {
        throw new Error(`invalid rep [${rep}] during remove, out of range`);
      }
      const val = this.#data[baseIdx];
      if (val === RepTable.FREE) {
        throw new WebAssemblyRuntimeError(`double removal of rep [${rep}] (already freed)`);
      }
      
      this.#data[baseIdx] = RepTable.FREE;
      this.#data[baseIdx + 1] = this.#data[0];
      this.#data[0] = rep;
      this.#size -= 1;
      
      return val;
    }
    
    size() { return this.#size; }
    
    clear() {
      _debugLog('[RepTable#clear()] args', { rep, target: this.target });
      this.#data = [0, null];
    }
  }
  
  class ComponentAsyncState {
    static EVENT_HANDLER_EVENTS = [ 'backpressure-change' ];
    
    static TickResult = {
      // no suspended tasks remain
      DONE: 'done',
      // a suspended task was resumed (more may be ready)
      RESUMED: 'resumed',
      // suspended tasks remain but none were ready
      IDLE: 'idle',
    };
    
    #componentIdx;
    #callingAsyncImport = false;
    #syncImportWait = promiseWithResolvers();
    #lockHolderTaskID = null;
    #lockWaiters = [];
    #admissionQueue = [];
    #lockHandoffScheduled = false;
    #pendingTaskStarts = 0;
    #parkedTasks = new Map();
    // Suspended threads, oldest first (a Map iterates in insertion
    // order, so no separate queue is kept for them).
    #suspendedThreadsByRef = new Map();
    #errored = null;
    #trapped = false;
    #trapError = null;
    #backpressure = 0;
    #backpressureWaiters = 0n;
    
    #handlerMap = new Map();
    #nextHandlerID = 0n;
    
    #tickLoop = null;
    #tickLoopInterval = null;
    
    #onExclusiveReleaseHandlers = [];
    
    #mayLeave = true;
    
    handles;
    subtasks;
    threads;
    
    constructor(args) {
      this.#componentIdx = args.componentIdx;
      this.handles = new RepTable({
        target: `component [${this.#componentIdx}] handles (waitable objects)`,
        space: getHandleIndexSpace(this.#componentIdx),
      });
      this.subtasks = new RepTable({ target: `component [${this.#componentIdx}] subtasks` });
      this.threads = new RepTable({ target: `component [${this.#componentIdx}] threads` });
    };
    
    componentIdx() { return this.#componentIdx; }
    
    get mayLeave() {
      const flags = INSTANCE_FLAGS.get(this.#componentIdx);
      return flags === undefined ? this.#mayLeave : flags.value === 1;
    }
    set mayLeave(value) {
      if (typeof value !== 'boolean') { throw new TypeError('mayLeave must be a boolean'); }
      this.#mayLeave = value;
      const flags = INSTANCE_FLAGS.get(this.#componentIdx);
      if (flags !== undefined) { flags.value = value ? 1 : 0; }
    }
    
    errored() { return this.#errored !== null; }
    setErrored(err) {
      _debugLog('[ComponentAsyncState#setErrored()] component errored', { err, componentIdx: this.#componentIdx });
      if (this.#errored) { return; }
      if (!err) {
        err = new Error('error elswehere (see other component instance error)')
        err.componentIdx = this.#componentIdx;
      }
      this.#errored = err;
    }
    
    markTrapped(err) {
      if (!(err instanceof WebAssemblyRuntimeError)) {
        return false;
      }
      err = _normalizeCoreTrap(err);
      this.#trapped = true;
      if (this.#trapError === null) { this.#trapError = err; }
      _debugLog('[ComponentAsyncState#markTrapped()] component trapped', { err, componentIdx: this.#componentIdx });
      if (STORE_TRAP.error === null) { STORE_TRAP.error = err; }
      return true;
    }
    
    isTrapped() { return this.#trapped; }
    // For work that was already under way or queued when the instance
    // trapped: it fails with that trap (nothing runs after a trap).
    throwIfInterrupted() {
      if (this.#trapped) {
        throw this.#trapError ?? new WebAssemblyRuntimeError("wasm trap: cannot enter component instance");
      }
    }
    throwIfTrapped() {
      if (this.#trapped) {
        throw new WebAssemblyRuntimeError("wasm trap: cannot enter component instance");
      }
    }
    
    callingSyncImport(val) {
      if (val === undefined) { return this.#callingAsyncImport; }
      if (typeof val !== 'boolean') { throw new TypeError('invalid setting for async import'); }
      const prev = this.#callingAsyncImport;
      this.#callingAsyncImport = val;
      if (prev === true && this.#callingAsyncImport === false) {
        this.#notifySyncImportEnd();
      }
    }
    
    #notifySyncImportEnd() {
      const existing = this.#syncImportWait;
      this.#syncImportWait = promiseWithResolvers();
      existing.resolve();
    }
    
    async waitForSyncImportCallEnd() {
      await this.#syncImportWait.promise;
    }
    
    setBackpressure(v) {
      this.#backpressure = v;
      return this.#backpressure
    }
    getBackpressure() { return this.#backpressure; }
    
    incrementBackpressure() {
      const current = this.#backpressure;
      if (current < 0 || current > 2**16) {
        throw new Error(`invalid current backpressure value [${current}]`);
      }
      const newValue = this.getBackpressure() + 1;
      if (newValue >= 2**16) {
        throw new Error(`invalid new backpressure value [${newValue}], overflow`);
      }
      return this.setBackpressure(newValue);
    }
    
    decrementBackpressure() {
      const current = this.#backpressure;
      if (current < 0 || current > 2**16) {
        throw new Error(`invalid current backpressure value [${current}]`);
      }
      // Canonical ABI `backpressure.dec`: trap if the counter would go
      // below zero.
      const newValue = current - 1;
      if (newValue < 0) {
        throw new WebAssemblyRuntimeError('backpressure counter underflow');
      }
      return this.setBackpressure(newValue);
    }
    hasBackpressure() { return this.#backpressure > 0; }
    
    waitForBackpressure() {
      let backpressureCleared = false;
      const cstate = this;
      cstate.addBackpressureWaiter();
      const handlerID = this.registerHandler({
        event: 'backpressure-change',
        fn: (bp) => {
          if (bp === 0) {
            cstate.removeHandler(handlerID);
            backpressureCleared = true;
          }
        }
      });
      return new Promise((resolve) => {
        const interval = setInterval(() => {
          if (backpressureCleared) { return; }
          clearInterval(interval);
          cstate.removeBackpressureWaiter();
          resolve(null);
        }, 0);
      });
    }
    
    registerHandler(args) {
      const { event, fn } = args;
      if (!event) { throw new Error("missing handler event"); }
      if (!fn) { throw new Error("missing handler fn"); }
      
      if (!ComponentAsyncState.EVENT_HANDLER_EVENTS.includes(event)) {
        throw new Error(`unrecognized event handler [${event}]`);
      }
      
      const handlerID = this.#nextHandlerID++;
      let handlers = this.#handlerMap.get(event);
      if (!handlers) {
        handlers = [];
        this.#handlerMap.set(event, handlers)
      }
      
      handlers.push({ id: handlerID, fn, event });
      return handlerID;
    }
    
    removeHandler(args) {
      const { event, handlerID } = args;
      const registeredHandlers = this.#handlerMap.get(event);
      if (!registeredHandlers) { return; }
      const found = registeredHandlers.find(h => h.id === handlerID);
      if (!found) { return; }
      this.#handlerMap.set(event, this.#handlerMap.get(event).filter(h => h.id !== handlerID));
    }
    
    getBackpressureWaiters() { return this.#backpressureWaiters; }
    addBackpressureWaiter() { this.#backpressureWaiters++; }
    removeBackpressureWaiter() {
      this.#backpressureWaiters--;
      if (this.#backpressureWaiters < 0) {
        throw new Error("unexepctedly negative number of backpressure waiters");
      }
    }
    
    // The per-slice mutual-exclusion lock for guest execution in this
    // component instance. Guest slices (callback invocations and
    // sync-lifted bodies) must be atomic per component even across the
    // JSPI suspensions jco introduces for host imports: wit-bindgen's
    // executors publish per-task state in single linear-memory cells
    // (the wasip3-task pointer, context-local storage discipline) that
    // an interleaved slice of the same component corrupts
    //
    // The lock is *owned*: acquisition records the holder task and
    // release is a no-op for anyone else, so a task exiting can no
    // longer drop a hold it does not own (blind acquire/release-any
    // was the previous discipline). Contended acquisition queues
    // FIFO; release hands the lock to the next waiter directly.
    isExclusivelyLocked() { return this.#lockHolderTaskID !== null; }
    exclusivelyLockedBy(taskID) { return this.#lockHolderTaskID === taskID; }
    
    exclusiveLock(taskID) {
      _debugLog('[ComponentAsyncState#exclusiveLock()]', {
        holder: this.#lockHolderTaskID,
        requester: taskID,
        componentIdx: this.#componentIdx,
      });
      if (taskID === undefined || taskID === null) {
        throw new Error('exclusive lock requires the acquiring task id');
      }
      if (this.#lockHolderTaskID !== null) {
        throw new Error(`component [${this.#componentIdx}] exclusive lock held by task [${this.#lockHolderTaskID}], requested by [${taskID}]`);
      }
      this.#lockHolderTaskID = taskID;
    }
    
    // Awaitable acquisition: takes the lock immediately when free,
    // otherwise queues FIFO behind the current holder and earlier
    // waiters. The resolved promise implies ownership.
    acquireExclusiveLock(taskID) {
      if (taskID === undefined || taskID === null) {
        throw new Error('exclusive lock requires the acquiring task id');
      }
      if (this.#lockHolderTaskID === null) {
        this.#lockHolderTaskID = taskID;
        _debugLog('[ComponentAsyncState#acquireExclusiveLock()] acquired', {
          holder: taskID,
          componentIdx: this.#componentIdx,
        });
        return;
      }
      if (this.#lockHolderTaskID === taskID) {
        throw new Error(`task [${taskID}] already holds the lock for component [${this.#componentIdx}]`);
      }
      _debugLog('[ComponentAsyncState#acquireExclusiveLock()] waiting', {
        holder: this.#lockHolderTaskID,
        requester: taskID,
        componentIdx: this.#componentIdx,
        queued: this.#lockWaiters.length,
      });
      return new Promise((resolve) => {
        this.#lockWaiters.push({ taskID, resolve });
      });
    }
    
    // Release every queued entry without granting ownership, so that
    // calls waiting to enter a trapped store fail instead of hanging.
    // FIFO admission of tasks entering this instance (Canonical ABI
    // `inst.pending`): a task enters only after every task that asked to
    // enter before it has entered or given up, so calls enter in the order
    // they were made, whatever each waits for on the way.
    takeAdmissionTicket(taskID) {
      const ticket = { taskID, ...promiseWithResolvers() };
      this.#admissionQueue.push(ticket);
      return ticket;
    }
    hasPendingAdmissions() { return this.#admissionQueue.length > 0; }
    waitForAdmissionTurn(ticket) {
      if (this.#admissionQueue[0] === ticket) { return; }
      return ticket.promise;
    }
    releaseAdmissionTicket(ticket) {
      const idx = this.#admissionQueue.indexOf(ticket);
      if (idx === -1) { return; }
      this.#admissionQueue.splice(idx, 1);
      if (idx === 0 && this.#admissionQueue.length > 0) {
        this.#admissionQueue[0].resolve();
      }
    }
    // Release every queued entry (the instance trapped): each then fails
    // in `enter()` instead of waiting forever.
    abandonAdmissionWaiters() {
      const tickets = this.#admissionQueue.splice(0);
      for (const ticket of tickets) { ticket.resolve(); }
    }
    
    abandonLockWaiters() {
      const waiters = this.#lockWaiters.splice(0);
      for (const waiter of waiters) { waiter.resolve(); }
    }
    
    cancelExclusiveLockWaiter(taskID) {
      const idx = this.#lockWaiters.findIndex(waiter => waiter.taskID === taskID);
      if (idx === -1) { return false; }
      const [waiter] = this.#lockWaiters.splice(idx, 1);
      // Release the awaiting `enter()` continuation without granting
      // ownership. It observes the task's resolved cancellation state
      // before attempting to execute guest code.
      waiter.resolve();
      return true;
    }
    
    exclusiveRelease(taskID) {
      _debugLog('[ComponentAsyncState#exclusiveRelease()] args', {
        holder: this.#lockHolderTaskID,
        releaser: taskID,
        componentIdx: this.#componentIdx,
      });
      if (this.#lockHolderTaskID !== taskID) {
        // Ownerless releases were the historical behavior; a foreign
        // release now leaves the hold intact
        _debugLog('[ComponentAsyncState#exclusiveRelease()] ignoring foreign release', {
          holder: this.#lockHolderTaskID,
          releaser: taskID,
          componentIdx: this.#componentIdx,
        });
        return false;
      }
      
      // Make the release observable before handing the lock to the next
      // asynchronous guest slice.
      //
      // Release handlers may expose a lifted value whose consumer immediately
      // performs a synchronous call on the same component; that call must run
      // while the instance is genuinely unlocked, not via enterSync's
      // lock-free fallback code.
      this.#lockHolderTaskID = null;
      
      this.#onExclusiveReleaseHandlers = this.#onExclusiveReleaseHandlers.filter(v => !!v);
      for (const [idx, f] of this.#onExclusiveReleaseHandlers.entries()) {
        try {
          this.#onExclusiveReleaseHandlers[idx] = null;
          f();
        } catch (err) {
          _debugLog("error while executing handler for next exclusive release", err);
          throw err;
        }
      }
      this.#scheduleLockHandoff();
      return true;
    }
    
    #scheduleLockHandoff() {
      if (this.#lockHandoffScheduled || this.#lockWaiters.length === 0) { return; }
      this.#lockHandoffScheduled = true;
      queueMicrotask(() => {
        this.#lockHandoffScheduled = false;
        // A synchronous call triggered by a release handler gets the
        // first opportunity to use the unlocked component. Its own
        // release schedules the next handoff; re-queueing one here
        // would spin the microtask queue for as long as the holder
        // stays blocked (e.g. in a synchronous wait), starving every
        // timer, the deadlock detector included.
        if (this.#lockHolderTaskID !== null) { return; }
        const next = this.#lockWaiters.shift();
        if (!next) { return; }
        this.#lockHolderTaskID = next.taskID;
        next.resolve();
      });
    }
    
    onNextExclusiveRelease(fn) {
      _debugLog('[ComponentAsyncState#()onNextExclusiveRelease] registering');
      this.#onExclusiveReleaseHandlers.push(fn);
    }
    
    async waitForExclusiveRelease() {
      while (this.isExclusivelyLocked()) {
        await new Promise(resolve => this.onNextExclusiveRelease(resolve));
      }
    }
    
    // Callback drivers refer to the implicit thread by task ID.
    // Stackful built-ins pass their current thread directly.
    #getSuspendedTaskMeta(taskID) {
      const metas = [...this.#suspendedThreadsByRef.values()].filter(meta => meta.thread.taskID() === taskID);
      return metas.find(meta => meta.cancellable && this.suspendedThreadReady(meta.thread)) ?? metas[0];
    }
    
    suspendTask(args) {
      const { task, ...opts } = args;
      task.endFirstSlice();
      return this.suspendThread({ thread: task.defaultThread(), ...opts });
    }
    
    resumeTaskByID(taskID) {
      const meta = this.#getSuspendedTaskMeta(taskID);
      return meta ? this.resumeThread(meta.thread) : false;
    }
    
    suspendedTaskReady(taskID) {
      const meta = this.#getSuspendedTaskMeta(taskID);
      return meta ? this.suspendedThreadReady(meta.thread) : false;
    }
    
    suspendedTaskCancellable(taskID) {
      return !!this.#getSuspendedTaskMeta(taskID)?.cancellable;
    }
    
    isTaskSuspended(taskID) {
      return !!this.#getSuspendedTaskMeta(taskID);
    }
    
    *suspendedTaskMetas() {
      for (const meta of this.#suspendedThreadsByRef.values()) {
        yield { ...meta, task: meta.thread.task() };
      }
    }
    
    #removeSuspendedThreadMeta(thread) {
      const meta = this.#suspendedThreadsByRef.get(thread);
      this.#suspendedThreadsByRef.delete(thread);
      return meta;
    }
    
    suspendThread(args) {
      const { thread, readyFn, cancellable, onResume, suspended = false } = args;
      _debugLog('[ComponentAsyncState#suspendThread()]', {
        threadID: thread.id(),
        taskID: thread.taskID(),
        componentIdx: this.#componentIdx,
      });
      
      if (thread.componentIdx() !== this.#componentIdx) {
        throw new Error('assert: thread component idx should match async state');
      }
      if (this.#suspendedThreadsByRef.has(thread)) {
        throw new Error(`thread [${thread.id()}] already suspended`);
      }
      
      let promise;
      let resume;
      if (onResume) {
        resume = () => onResume(!thread.isCancelled() && !thread.isRejected() && !this.isTrapped());
      } else {
        const resolvers = promiseWithResolvers();
        promise = resolvers.promise;
        resume = () => resolvers.resolve(!thread.isCancelled() && !thread.isRejected() && !this.isTrapped());
      }
      this.#suspendedThreadsByRef.set(thread, { thread, cancellable, readyFn, resume, suspended });
      
      thread.notifyProgress();
      
      this.runTickLoop();
      _checkForDeadlock();
      
      return promise;
    }
    
    resumeThread(thread) {
      const meta = this.#removeSuspendedThreadMeta(thread);
      if (!meta) { return false; }
      meta.resume();
      return true;
    }
    
    markThreadReady(thread) {
      const meta = this.#suspendedThreadsByRef.get(thread);
      if (!meta || !meta.suspended) { return false; }
      meta.suspended = false;
      meta.readyFn = () => true;
      this.runTickLoop();
      return true;
    }
    
    isThreadSuspended(thread) {
      return this.#suspendedThreadsByRef.get(thread)?.suspended ?? false;
    }
    
    isThreadReady(thread) {
      const meta = this.#suspendedThreadsByRef.get(thread);
      return !!meta && !meta.suspended && (meta.thread.isRejected() || meta.readyFn());
    }
    
    suspendedThreadReady(thread) {
      const meta = this.#suspendedThreadsByRef.get(thread);
      if (!meta) { return false; }
      if (!meta.readyFn) {
        throw new Error(`suspended thread [${thread.id()}] is missing a readiness function`);
      }
      if (this.isTrapped() || meta.thread.isRejected()) { return true; }
      if (!meta.readyFn()) { return false; }
      const task = meta.thread.task();
      return !task.needsExclusiveLock()
      || !this.isExclusivelyLocked()
      || this.exclusivelyLockedBy(task.id());
    }
    
    addPendingTaskStart() { this.#pendingTaskStarts++; }
    removePendingTaskStart() { this.#pendingTaskStarts--; }
    
    hasPendingSchedulerWork() {
      if (this.#pendingTaskStarts > 0) { return true; }
      if (this.#lockHandoffScheduled) { return true; }
      for (const meta of this.#suspendedThreadsByRef.values()) {
        if (this.suspendedThreadReady(meta.thread)) { return true; }
      }
      return false;
    }
    
    async runTickLoop() {
      if (this.#tickLoop !== null) { return; }
      this.#tickLoop = 1;
      setTimeout(async () => {
        let result = this.tick();
        while (result !== ComponentAsyncState.TickResult.DONE) {
          if (result === ComponentAsyncState.TickResult.IDLE) {
            _checkForDeadlock();
          }
          // After resuming a task, re-tick as soon as the resumed
          // slice's microtask continuations have drained (timeout 0)
          // so queued sibling resumptions aren't charged the idle
          // polling interval; otherwise poll at the idle cadence.
          const delay = result === ComponentAsyncState.TickResult.RESUMED ? 0 : 10;
          await new Promise((resolve) => setTimeout(resolve, delay));
          result = this.tick();
        }
        this.#tickLoop = null;
      }, 10);
    }
    
    tick() {
      // (resuming returns immediately below, so the map is never
      // mutated while this loop is still iterating it)
      for (const [thread, meta] of this.#suspendedThreadsByRef) {
        if (!meta || !meta.readyFn) {
          throw new Error(`missing/invalid thread meta despite thread [${thread.id()}] being present`);
        }
        
        if (this.isTrapped() || meta.thread.isRejected()) {
          _debugLog('[ComponentAsyncState#tick()] detected thread rejection, leaving early', { meta });
          this.resumeThread(thread);
          return ComponentAsyncState.TickResult.RESUMED;
        }
        
        if (!this.suspendedThreadReady(thread)) { continue; }
        
        _debugLog('[ComponentAsyncState#tick()] resuming thread via tick', {
          threadID: thread.id(),
          componentIdx: this.#componentIdx,
        });
        this.resumeThread(thread);
        
        // Resume only one thread per tick so its current-thread
        // register window closes before another continuation runs.
        return ComponentAsyncState.TickResult.RESUMED;
      }
      
      const idle = this.#suspendedThreadsByRef.size > 0;
      return idle
      ? ComponentAsyncState.TickResult.IDLE
      : ComponentAsyncState.TickResult.DONE;
    }
    
    createWaitable(args) {
      return new Waitable({ target: args?.target, });
    }
  }
  
  function getOrCreateAsyncState(componentIdx, init) {
    if (!ASYNC_STATE.has(componentIdx)) {
      const newState = new ComponentAsyncState({ componentIdx });
      ASYNC_STATE.set(componentIdx, newState);
    }
    return ASYNC_STATE.get(componentIdx);
  }
  
  function getCurrentThread(componentIdx, threadID, taskID) {
    // Host (-1) tasks have no component instance, and so no thread table.
    if (componentIdx === -1) { return undefined; }
    if (threadID === undefined || threadID === null || threadID === 0) { return undefined; }
    
    const cstate = getOrCreateAsyncState(componentIdx);
    const thread = cstate.threads.get(threadID);
    if (!thread) { return undefined; }
    
    // Thread indices are recycled once a thread exits (the thread table
    // reuses freed slots) but task ids never are. A register that still
    // names an exited thread, e.g. during a post-return that runs after
    // its task exited, must not resolve to whichever newer thread took
    // the slot; callers then fall back as for a missing thread.
    if (taskID !== undefined && thread.taskID() !== taskID) { return undefined; }
    
    return { id: threadID, componentIdx, taskID: thread.taskID(), task: thread.task(), thread };
  }
  const ASYNC_CURRENT_TASK_IDS = [];
  
  function clearCurrentThread(componentIdx, taskID, opts = {}) {
    _debugLog('[clearCurrentThread()] args', { componentIdx, taskID });
    
    if (componentIdx === undefined || componentIdx === null) {
      throw new Error('missing/invalid component instance index while ending current task');
    }
    
    const tasks = ASYNC_TASKS_BY_COMPONENT_IDX.get(componentIdx);
    if (!tasks || !Array.isArray(tasks)) {
      throw new Error('missing/invalid tasks for component instance while ending task');
    }
    if (tasks.length == 0) {
      throw new Error(`no current tasks for component instance [${componentIdx}] while ending task`);
    }
    
    const taskIdx = taskID === undefined
    ? tasks.length - 1
    : tasks.findIndex(meta => meta.id === taskID);
    if (taskIdx === -1) { return; }
    
    const taskMeta = tasks[taskIdx];
    if (!opts.preserveTask) {
      tasks.splice(taskIdx, 1);
    }
    const globalTaskIdx = ASYNC_CURRENT_TASK_IDS.lastIndexOf(taskMeta.id);
    if (globalTaskIdx !== -1) {
      ASYNC_CURRENT_TASK_IDS.splice(globalTaskIdx, 1);
      ASYNC_CURRENT_COMPONENT_IDXS.splice(globalTaskIdx, 1);
    }
    return taskMeta.task;
  }
  const symbolDispose = Symbol.dispose || Symbol.for('dispose');
  
  // Dispose of a host-provided value that a guest discarded, using `disposeFn`
  // if provided, otherwise the value's `Symbol.asyncDispose` or `Symbol.dispose`.
  //
  // Disposal runs in a microtask, so host code never runs inside a canonical
  // built-in (where it could re-enter the component), and errors are reported
  // rather than surfaced to the guest.
  function _disposeHostValue(value, disposeFn) {
    if (!disposeFn) {
      if (value === null || (typeof value !== 'object' && typeof value !== 'function')) { return; }
      if (typeof Symbol.asyncDispose === 'symbol' && typeof value[Symbol.asyncDispose] === 'function') {
        disposeFn = value[Symbol.asyncDispose];
      } else if (typeof value[symbolDispose] === 'function') {
        disposeFn = value[symbolDispose];
      } else {
        return;
      }
    }
    const reportErr = (err) => console.error('[jco] error while disposing discarded host value', err);
    queueMicrotask(() => {
      try {
        const res = disposeFn.call(value);
        if (res && typeof res.then === 'function') { res.then(undefined, reportErr); }
      } catch (err) {
        reportErr(err);
      }
    });
  }
  
  const GLOBAL_COMPONENT_MEMORY_MAP = new Map();
  
  function lookupMemoriesForComponent(args) {
    const { componentIdx } = args ?? {};
    if (args.componentIdx === undefined) { throw new TypeError("missing component idx"); }
    
    const metas = GLOBAL_COMPONENT_MEMORY_MAP.get(componentIdx);
    if (!metas) { return []; }
    
    if (args.memoryIdx === undefined) {
      return Object.values(metas);
    }
    
    const meta = metas[args.memoryIdx];
    return meta?.memory;
  }
  
  class AsyncSubtask {
    static _ID = 0n;
    
    static State = {
      STARTING: 0,
      STARTED: 1,
      RETURNED: 2,
      CANCELLED_BEFORE_STARTED: 3,
      CANCELLED_BEFORE_RETURNED: 4,
    };
    
    #id;
    #state = AsyncSubtask.State.STARTING;
    #componentIdx;
    
    #parentTask;
    #childTask = null;
    
    #dropped = false;
    #cancelRequested = false;
    
    #memoryIdx = null;
    #lenders = null;
    
    #waitable = null;
    
    #callbackFn = null;
    #callbackFnName = null;
    
    #postReturnFn = null;
    #onProgressFn = null;
    #pendingEventFn = null;
    
    #callMetadata = {};
    
    #resolved = false;
    
    #onResolveHandlers = [];
    #onStartHandlers = [];
    
    #result = null;
    #resultSet = false;
    
    // Pending value returned by a host implementation of this (async import)
    // subtask, held so it can be disposed if the guest discards the call
    #hostPendingResult = null;
    
    fnName;
    target;
    isAsync;
    isManualAsync;
    // One execution slice awaited by the conditional cancel trampoline.
    cancelProgress = null;
    
    constructor(args) {
      if (typeof args.componentIdx !== 'number') {
        throw new Error('invalid componentIdx for subtask creation');
      }
      this.#componentIdx = args.componentIdx;
      
      this.#id = ++AsyncSubtask._ID;
      this.fnName = args.fnName;
      
      if (!args.parentTask) { throw new Error('missing parent task during subtask creation'); }
      this.#parentTask = args.parentTask;
      
      if (args.childTask) { this.#childTask = args.childTask; }
      
      if (args.memoryIdx) { this.#memoryIdx = args.memoryIdx; }
      
      if (!args.waitable) { throw new Error("missing/invalid waitable"); }
      this.#waitable = args.waitable;
      
      if (args.callMetadata) { this.#callMetadata = args.callMetadata; }
      
      this.#lenders = [];
      this.target = args.target;
      this.isAsync = args.isAsync;
      this.isManualAsync = args.isManualAsync;
    }
    
    id() { return this.#id; }
    parentTaskID() { return this.#parentTask?.id(); }
    childTaskID() { return this.#childTask?.id(); }
    state() { return this.#state; }
    
    waitable() { return this.#waitable; }
    waitableRep() { return this.#waitable.idx(); }
    // The handle index is allocated only when the guest gets to see the
    // subtask (an async lower that did not complete at once), and after the
    // lifted arguments have freed theirs (Canonical ABI `canon_lower`).
    ensureHandle() {
      const existing = this.#waitable.idx();
      if (existing !== null && existing !== undefined) { return existing; }
      const idx = this.#getComponentState().handles.insert(this);
      this.#waitable.setIdx(idx);
      this.#waitable.setTarget(`waitable for subtask (waitable id [${idx}], subtask internal ID [${this.id()}])`);
      return idx;
    }
    
    join() { return this.#waitable.join(...arguments); }
    getPendingEvent() { return this.#waitable.getPendingEvent(...arguments); }
    hasPendingEvent() { return this.#waitable.hasPendingEvent(...arguments); }
    setPendingEvent() { return this.#waitable.setPendingEvent(...arguments); }
    
    setTarget(tgt) { this.target = tgt; }
    
    getResult() {
      if (!this.#resultSet) { throw new Error("subtask result has not been set") }
      return this.#result;
    }
    setResult(v) {
      if (this.#resultSet) { throw new Error("subtask result has already been set"); }
      this.#result = v;
      this.#resultSet = true;
    }
    
    componentIdx() { return this.#componentIdx; }
    
    setChildTask(t) {
      if (!t) { throw new Error('cannot set missing/invalid child task on subtask'); }
      if (this.#childTask) { throw new Error('child task is already set on subtask'); }
      if (this.#parentTask === t) { throw new Error("parent cannot be child"); }
      this.#childTask = t;
    }
    getChildTask(t) { return this.#childTask; }
    
    getParentTask() { return this.#parentTask; }
    
    setCallbackFn(f, name) {
      if (!f) { return; }
      if (this.#callbackFn) { throw new Error('callback fn can only be set once'); }
      this.#callbackFn = f;
      this.#callbackFnName = name;
    }
    
    getCallbackFnName() {
      if (!this.#callbackFn) { return undefined; }
      return this.#callbackFn.name;
    }
    
    setPostReturnFn(f) {
      if (!f) { return; }
      if (this.#postReturnFn) { throw new Error('postReturn fn can only be set once'); }
      this.#postReturnFn = f;
    }
    
    setOnProgressFn(f) {
      if (this.#onProgressFn) { throw new Error('on progress fn can only be set once'); }
      this.#onProgressFn = f;
    }
    
    isNotStarted() {
      return this.#state == AsyncSubtask.State.STARTING;
    }
    
    cancellationRequested() { return this.#cancelRequested; }
    
    // Request cooperative cancellation of this subtask, on behalf of the
    // supertask (i.e. `canon subtask.cancel`).
    //
    // If the callee is another guest task, the request is delivered to it and
    // the callee confirms via `task.cancel` (or still resolves via `task.return`).
    //
    // If the callee is a host function, the pending call is treated as
    // immediately cancelled -- consistent with hosts being expected to resolve
    // cancellation promptly -- and any later host resolution is discarded
    // (see `AsyncTask#onResolve`). The host is notified of the discard by
    // disposing the pending value it returned (see `setHostPendingResult`).
    requestCancellation() {
      _debugLog('[AsyncSubtask#requestCancellation()] args', {
        componentIdx: this.#componentIdx,
        subtaskID: this.#id,
        state: this.#state,
        childTaskID: this.childTaskID(),
        fnName: this.fnName,
      });
      if (this.#cancelRequested) {
        throw new Error('cancellation has already been requested for this subtask');
      }
      this.#cancelRequested = true;
      
      if (this.#resolved) { return; }
      
      if (this.#childTask) {
        this.#childTask.requestCancellation();
        return;
      }
      
      this.onResolve(null);
      this.#disposeHostPendingResult();
    }
    
    // Record the value returned by the host implementation of this subtask.
    //
    // Host imports may return a thenable that implements `Symbol.asyncDispose`
    // or `Symbol.dispose`. If the guest cancels the call before its result is
    // delivered, the result is discarded and the thenable is disposed so the
    // host can stop pending work and release anything it produced.
    setHostPendingResult(v) {
      if (v === null || (typeof v !== 'object' && typeof v !== 'function') || typeof v.then !== 'function') {
        return;
      }
      this.#hostPendingResult = v;
      if (this.#resolved && this.#state !== AsyncSubtask.State.RETURNED) {
        this.#disposeHostPendingResult();
      }
    }
    
    #disposeHostPendingResult() {
      const pending = this.#hostPendingResult;
      if (!pending) { return; }
      this.#hostPendingResult = null;
      _disposeHostValue(pending);
    }
    
    registerOnStartHandler(f) {
      this.#onStartHandlers.push(f);
    }
    
    onStart(args) {
      _debugLog('[AsyncSubtask#onStart()] args', {
        componentIdx: this.#componentIdx,
        subtaskID: this.#id,
        parentTaskID: this.parentTaskID(),
        fnName: this.fnName,
        args,
      });
      
      if (this.#onProgressFn) { this.#onProgressFn(); }
      
      // Starting a nested operation is a task execution boundary.
      // In particular, a cancellation handler may synchronously
      // enter an import which then suspends in the host.  Wake a
      // supertask that is driving one cancellation slice so an
      // async `subtask.cancel` can report BLOCKED without waiting
      // for that nested operation to finish.
      this.#parentTask.notifyProgress();
      
      this.#state = AsyncSubtask.State.STARTED;
      
      let result;
      
      // If we have been provided a helper start function as a result of
      // component fusion performed by wasmtime tooling, then we can call that helper and lifts/lowers will
      // be performed for us.
      //
      // See also documentation on `HostIntrinsic::PrepareCall`
      //
      if (this.#callMetadata.startFn) {
        result = this.#callMetadata.startFn.apply(null, args?.startFnParams ?? []);
      }
      
      return result;
    }
    
    
    registerOnResolveHandler(f) {
      this.#onResolveHandlers.push(f);
    }
    
    reject(subtaskErr) {
      if (this.#resolved) { return; }
      
      if (this.#onProgressFn) { this.#onProgressFn(); }
      
      if (this.#state === AsyncSubtask.State.STARTING) {
        this.#state = AsyncSubtask.State.CANCELLED_BEFORE_STARTED;
      } else if (this.#state === AsyncSubtask.State.STARTED) {
        this.#state = AsyncSubtask.State.CANCELLED_BEFORE_RETURNED;
      } else {
        throw new Error('cannot reject a completed subtask');
      }
      
      this.#resolved = true;
      this.#hostPendingResult = null;
      this.#parentTask.removeSubtask(this);
      this.#parentTask.reject(subtaskErr);
    }
    
    onResolve(subtaskValue) {
      _debugLog('[AsyncSubtask#onResolve()] args', {
        componentIdx: this.#componentIdx,
        subtaskID: this.#id,
        isAsync: this.isAsync,
        childTaskID: this.childTaskID(),
        parentTaskID: this.parentTaskID(),
        parentTaskFnName: this.#parentTask?.entryFnName(),
        fnName: this.fnName,
      });
      
      if (this.#resolved) {
        throw new Error('subtask has already been resolved');
      }
      
      if (this.#onProgressFn) { this.#onProgressFn(); }
      
      if (subtaskValue === null && this.#cancelRequested) {
        if (this.#state === AsyncSubtask.State.STARTING) {
          this.#state = AsyncSubtask.State.CANCELLED_BEFORE_STARTED;
        } else {
          if (this.#state !== AsyncSubtask.State.STARTED) {
            throw new Error('resolved subtask must have been started before cancellation');
          }
          this.#state = AsyncSubtask.State.CANCELLED_BEFORE_RETURNED;
        }
      } else {
        if (this.#state !== AsyncSubtask.State.STARTED) {
          throw new Error('resolved subtask must have been started before completion');
        }
        this.#state = AsyncSubtask.State.RETURNED;
        // The host result is delivered to the guest, so it is no longer ours to dispose
        this.#hostPendingResult = null;
      }
      
      this.setResult(subtaskValue);
      
      for (const f of this.#onResolveHandlers) {
        try {
          f(subtaskValue);
        } catch (err) {
          console.error("error during subtask resolve handler", err);
          throw err;
        }
      }
      
      const callMetadata = this.getCallMetadata();
      
      // TODO(fix): we should be able to easily have the caller's meomry
      // to lower into here, but it's not present in PrepareCall
      const memory = callMetadata.memory ?? this.#parentTask?.getReturnMemory() ?? lookupMemoriesForComponent({ componentIdx: this.#parentTask?.componentIdx() })[0];
      // NOTE: cancelled resolutions carry no value, so nothing is lowered
      const returned = this.#state === AsyncSubtask.State.RETURNED;
      if (returned && callMetadata && !callMetadata.returnFn && (this.isAsync || callMetadata.funcTypeIsAsync) && callMetadata.resultPtr && memory) {
        const { resultPtr, realloc } = callMetadata;
        const lowers = callMetadata.lowers; // may have been updated in task.return of the child
        if (lowers && lowers.length > 0) {
          lowers[0]({
            componentIdx: this.#componentIdx,
            memory,
            realloc,
            vals: [subtaskValue],
            storagePtr: resultPtr,
            stringEncoding: callMetadata.stringEncoding,
          });
        }
      }
      
      this.#resolved = true;
      this.#parentTask.removeSubtask(this);
      
      if (!this.isAsync) {
        this.deliverResolve();
        const rep = this.waitableRep();
        if (rep) {
          try {
            const removed = this.#getComponentState().handles.remove(rep);
            if (removed !== this) {
              throw new Error("unexpectedly received non-self Subtask from handle removal");
            }
            this.drop();
          } catch (err) {
            _debugLog('[AsyncSubtask#onResolve()] failed to remove subtask after sync subtask completion', err);
          }
        }
      }
    }
    
    getStateNumber() { return this.#state; }
    isReturned() { return this.#state === AsyncSubtask.State.RETURNED; }
    
    getCallMetadata() { return this.#callMetadata; }
    
    isResolved() {
      if (this.#state === AsyncSubtask.State.STARTING
      || this.#state === AsyncSubtask.State.STARTED) {
        return false;
      }
      if (this.#state === AsyncSubtask.State.RETURNED
      || this.#state === AsyncSubtask.State.CANCELLED_BEFORE_STARTED
      || this.#state === AsyncSubtask.State.CANCELLED_BEFORE_RETURNED) {
        return true;
      }
      throw new Error('unrecognized internal Subtask state [' + this.#state + ']');
    }
    
    addLender(handle) {
      _debugLog('[AsyncSubtask#addLender()] args', { handle });
      if (!Number.isNumber(handle)) { throw new Error('missing/invalid lender handle [' + handle + ']'); }
      
      if (this.#lenders.length === 0 || this.isResolved()) {
        throw new Error('subtask has no lendors or has already been resolved');
      }
      
      handle.lends++;
      this.#lenders.push(handle);
    }
    
    deliverResolve() {
      _debugLog('[AsyncSubtask#deliverResolve()] args', {
        lenders: this.#lenders,
        parentTaskID: this.parentTaskID(),
        subtaskID: this.#id,
        childTaskID: this.childTaskID(),
        resolved: this.isResolved(),
        resolveDelivered: this.resolveDelivered(),
      });
      
      const cannotDeliverResolve = this.resolveDelivered() || !this.isResolved();
      if (cannotDeliverResolve) {
        throw new Error('subtask cannot deliver resolution twice, and the subtask must be resolved');
      }
      
      for (const lender of this.#lenders) {
        lender.lends--;
      }
      
      this.#lenders = null;
    }
    
    resolveDelivered() {
      _debugLog('[AsyncSubtask#resolveDelivered()] args', { });
      if (this.#lenders === null && !this.isResolved()) {
        throw new Error('invalid subtask state, lenders missing and subtask has not been resolved');
      }
      return this.#lenders === null;
    }
    
    drop() {
      _debugLog('[AsyncSubtask#drop()] args', {
        componentIdx: this.#componentIdx,
        parentTaskID: this.#parentTask?.id(),
        parentTaskFnName: this.#parentTask?.entryFnName(),
        childTaskID: this.#childTask?.id(),
        childTaskFnName: this.#childTask?.entryFnName(),
        subtaskFnName: this.fnName,
      });
      if (!this.#waitable) { throw new Error('missing/invalid inner waitable'); }
      if (!this.resolveDelivered()) {
        throw new Error('cannot drop a subtask which has not yet resolved');
      }
      if (this.#waitable) { this.#waitable.drop() }
      this.#dropped = true;
    }
    
    #getComponentState() {
      const state = getOrCreateAsyncState(this.#componentIdx);
      if (!state) {
        throw new Error('invalid/missing async state for component [' + componentIdx + ']');
      }
      return state;
    }
    
    getWaitableHandleIdx() {
      _debugLog('[AsyncSubtask#getWaitableHandleIdx()] args', { });
      if (!this.#waitable) { throw new Error('missing/invalid waitable'); }
      return this.waitableRep();
    }
  }
  
  class FutureValue {
    #start;
    #settled;
    #hideThen = 0;
    #thenFn;
    
    constructor(start) {
      if (typeof start !== 'function') {
        throw new TypeError('future start operation must be a function');
      }
      this.#start = start;
      this.#thenFn = this.#then.bind(this);
    }
    
    get then() {
      return this.#hideThen === 0 ? this.#thenFn : undefined;
    }
    
    #read() {
      if (!this.#settled) {
        // The start operation resolves to a non-thenable box so a
        // future-valued payload cannot be assimilated by this Promise.
        this.#settled = Promise.resolve().then(this.#start);
      }
      return this.#settled;
    }
    
    resolveAsValue(resolve) {
      this.#hideThen++;
      try {
        resolve(this);
      } finally {
        this.#hideThen--;
      }
    }
    
    #deliver(resolve, value) {
      if (value instanceof FutureValue) {
        // Promise resolution reads `then` synchronously. Hide it only
        // for that lookup so resolving this layer yields the inner
        // FutureValue instead of recursively awaiting it.
        value.resolveAsValue(resolve);
        return;
      }
      resolve(value);
    }
    
    #then(resolve, reject) {
      return this.#read().then(
      box => this.#deliver(resolve, box.value),
      reject,
      );
    }
  }
  
  function _postReturnTrap(componentIdx, err) {
    // Core exceptions and stack exhaustion are fatal during cleanup.
    if (!(err instanceof WebAssemblyRuntimeError)) {
      const message = /call stack|stack overflow|too much recursion/i.test(err?.message ?? '')
      ? "wasm trap: call stack exhausted" : "wasm trap: uncaught exception propagated out of component";
      err = new WebAssemblyRuntimeError(message, { cause: err });
    }
    getOrCreateAsyncState(componentIdx).markTrapped(err);
    return err;
  }
  const ASYNC_DETERMINISM = 'random';
  const _coinFlip = () => { return Math.random() > 0.5; };
  
  const ASYNC_EVENT_CODE = {
    NONE: 0,
    SUBTASK: 1,
    STREAM_READ: 2,
    STREAM_WRITE: 3,
    FUTURE_READ: 4,
    FUTURE_WRITE: 5,
    TASK_CANCELLED: 6,
  };
  
  function _getGlobalCurrentThreadMeta(componentIdx) {
    const v = componentIdx === undefined || componentIdx === null
    ? CURRENT_TASK_META.current
    : CURRENT_TASK_META[componentIdx];
    if (v === undefined || v === null) {
      return undefined;
    }
    return { ...v };
  }
  
  
  function _withGlobalCurrentThreadMeta(args) {
    _debugLog('[_withGlobalCurrentThreadMeta()] args', args);
    if (!args) { throw new TypeError('args missing'); }
    if (args.taskID === undefined) { throw new TypeError('missing task ID'); }
    if (args.threadID === undefined) { throw new TypeError('missing thread ID'); }
    if (args.componentIdx === undefined) { throw new TypeError('missing component idx'); }
    if (!args.fn) { throw new TypeError('missing fn'); }
    const { taskID, threadID, componentIdx, fn } = args;
    const previous = CURRENT_TASK_META[componentIdx] ?? null;
    const previousCurrent = CURRENT_TASK_META.current ?? null;
    
    try {
      CURRENT_TASK_META.current =
      CURRENT_TASK_META[componentIdx] = { threadID, taskID, componentIdx };
      return fn();
    } catch (err) {
      _debugLog("error while executing sync callee/callback", {
        ...args,
        err,
      });
      throw err;
    } finally {
      // Synchronous wrappers can nest without any intervening JS
      // scheduling. Restore the caller rather than clearing it so
      // helper core exports (for example fused return adapters) can
      // temporarily run under a different thread of the same component.
      CURRENT_TASK_META[componentIdx] = previous;
      CURRENT_TASK_META.current = previousCurrent;
    }
  }
  
  function _withGlobalCurrentThreadMetaAsync(args) {
    _debugLog('[_withGlobalCurrentThreadMetaAsync()] args', args);
    if (!args) { throw new TypeError('args missing'); }
    if (args.taskID === undefined) { throw new TypeError('missing task ID'); }
    if (args.threadID === undefined) { throw new TypeError('missing thread ID'); }
    if (args.componentIdx === undefined) { throw new TypeError('missing component idx'); }
    if (!args.fn) { throw new TypeError('missing fn'); }
    
    const { taskID, threadID, componentIdx, fn } = args;
    const previous = CURRENT_TASK_META[componentIdx] ?? null;
    const previousCurrent = CURRENT_TASK_META.current ?? null;
    
    let result;
    try {
      CURRENT_TASK_META.current =
      CURRENT_TASK_META[componentIdx] = { taskID, threadID, componentIdx };
      result = fn();
    } catch (err) {
      _debugLog("error while executing sync callee/callback", {
        ...args,
        err,
      });
      CURRENT_TASK_META[componentIdx] = previous;
      CURRENT_TASK_META.current = previousCurrent;
      throw err;
    }
    
    if (result === null ||
    (typeof result !== 'object' && typeof result !== 'function') ||
    typeof result.then !== 'function') {
      CURRENT_TASK_META[componentIdx] = previous;
      CURRENT_TASK_META.current = previousCurrent;
      return result;
    }
    
    return (async () => {
      try {
        return await result;
      } catch (err) {
        _debugLog("error while executing async callee/callback", {
          ...args,
          err,
        });
        throw err;
      } finally {
        if (CURRENT_TASK_META[componentIdx]?.threadID === threadID &&
        CURRENT_TASK_META[componentIdx]?.taskID === taskID) {
          CURRENT_TASK_META[componentIdx] = null;
        }
        if (CURRENT_TASK_META.current?.threadID === threadID &&
        CURRENT_TASK_META.current?.taskID === taskID) {
          CURRENT_TASK_META.current = null;
        }
      }
    })();
  }
  
  class AsyncTask {
    static _ID = 0n;
    // Ids for the implicit threads of host (-1) tasks, which have no
    // component instance thread table (see `addThread`).
    static _HOST_THREAD_ID = 0;
    
    static State = {
      INITIAL: 'initial',
      CANCELLED: 'cancelled',
      CANCEL_PENDING: 'cancel-pending',
      CANCEL_DELIVERED: 'cancel-delivered',
      RESOLVED: 'resolved',
    }
    
    static BlockResult = {
      CANCELLED: 'block.cancelled',
      NOT_CANCELLED: 'block.not-cancelled',
    }
    
    #id;
    #componentIdx;
    #state;
    #isAsync;
    #isManualAsync;
    #callingWasmExport = true;
    #lockFreeEntry = false;
    #preserveFutureResult;
    #entryFnName = null;
    
    #onResolveHandlers = [];
    #progressWaiters = [];
    #completionPromise = null;
    #completionValue;
    #completionReady = false;
    #settleCompletionPromise;
    #rejected = false;
    
    #exitPromise = null;
    #onExitHandlers = [];
    
    #memoryIdx = null;
    #memory = null;
    
    #callbackFn = null;
    #callbackFnName = null;
    
    #postReturnFn = null;
    
    #getCalleeParamsFn = null;
    #calleeIsAsync = null;
    #admissionTicket = null;
    #funcTypeIsAsync = false;
    #returnResultTypeIdx = null;
    
    #stringEncoding = null;
    
    #parentSubtask = null;
    
    #errHandling;
    
    #backpressurePromise;
    #backpressureWaiters = 0n;
    
    #returnLowerFns = null;
    
    #resourceScopeId;
    #resourceBorrowCount = 0;
    #resourceLenders = [];
    #resourceScopeExited = false;
    
    #subtasks = [];
    
    // Threads owned by this task, indexed by their task-scoped
    // thread id (see AsyncThread -- index 0 is always the task's
    // implicit thread, created alongside it).
    #threads = [];
    
    #entered = false;
    #exited = false;
    #errored = null;
    
    cancelled = false;
    cancelRequested = false;
    alwaysTaskReturn = false;
    
    returnCalls =  0;
    tmpRetI64HighBits = 0|0;
    
    constructor(opts) {
      this.#id = ++AsyncTask._ID;
      this.#resourceScopeId = ++RESOURCE_SCOPE_ID;
      RESOURCE_SCOPE_TASKS.set(this.#resourceScopeId, this);
      
      if (opts?.componentIdx === undefined) {
        throw new TypeError('missing component id during task creation');
      }
      this.#componentIdx = opts.componentIdx;
      
      this.#state = AsyncTask.State.INITIAL;
      this.#isAsync = opts?.isAsync ?? false;
      this.#isManualAsync = opts?.isManualAsync ?? false;
      this.#preserveFutureResult = opts?.preserveFutureResult ?? false;
      this.#entryFnName = opts.entryFnName;
      // Tasks that execute guest slices (export calls, fused
      // callees) default to true; import-handler tasks pass false
      // explicitly (they run host code nested inside the caller's
      // already-locked slice).
      this.#callingWasmExport = opts?.callingWasmExport !== false;
      
      const {
        promise: completionPromise,
        resolve: resolveCompletionPromise,
        reject: rejectCompletionPromise,
      } = promiseWithResolvers();
      this.#completionPromise = completionPromise;
      // A nested rejection can reach the root task while its Wasm
      // entrypoint is still suspended, before the export wrapper awaits
      // this promise. Mark it handled immediately while preserving the
      // original rejected promise for the eventual caller.
      completionPromise.catch(() => {});
      
      let completionSettled = false;
      const settleCompletionPromise = () => {
        if (completionSettled || !this.#completionReady) { return; }
        completionSettled = true;
        if (this.#errored !== null) {
          rejectCompletionPromise(this.#errored);
        } else if (this.#rejected) {
          rejectCompletionPromise(this.#completionValue);
        } else if (
        this.#preserveFutureResult
        && this.#completionValue instanceof FutureValue
        ) {
          this.#completionValue.resolveAsValue(resolveCompletionPromise);
        } else {
          resolveCompletionPromise(this.#completionValue);
        }
      };
      
      this.#settleCompletionPromise = settleCompletionPromise;
      this.#onResolveHandlers.push((results) => {
        if (this.#parentSubtask !== null) { return; }
        if (!this.#isAsync && !this.#isManualAsync) { return; }
        this.#completionValue = results;
        this.#completionReady = true;
        // Publish after the current guest slice returns, so a trap
        // in that slice can still reject the call. Do not wait for
        // task exit: detached work may require further host calls
        // or consumption of a returned resource's stream.
      });
      
      const {
        promise: exitPromise,
        resolve: resolveExitPromise,
        reject: rejectExitPromise,
      } = promiseWithResolvers();
      this.#exitPromise = exitPromise;
      
      this.#onExitHandlers.push(() => {
        if (this.#parentSubtask === null && (this.#isAsync || this.#isManualAsync)) {
          settleCompletionPromise();
        }
        resolveExitPromise();
      });
      
      if (opts.callbackFn) { this.#callbackFn = opts.callbackFn; }
      if (opts.callbackFnName) { this.#callbackFnName = opts.callbackFnName; }
      
      if (opts.getCalleeParamsFn) { this.#getCalleeParamsFn = opts.getCalleeParamsFn; }
      if (opts.stringEncoding) { this.#stringEncoding = opts.stringEncoding; }
      
      if (opts.parentSubtask) { this.#parentSubtask = opts.parentSubtask; }
      
      
      if (opts.errHandling) { this.#errHandling = opts.errHandling; }
    }
    
    taskState() { return this.#state; }
    id() { return this.#id; }
    componentIdx() { return this.#componentIdx; }
    entryFnName() { return this.#entryFnName; }
    
    resourceScopeId() { return this.#resourceScopeId; }
    
    addBorrowedHandle() {
      if (this.#resourceScopeExited) {
        throw new Error('cannot add a borrow to an exited resource scope');
      }
      this.#resourceBorrowCount++;
    }
    
    removeBorrowedHandle() {
      if (this.#resourceBorrowCount === 0) {
        throw new Error('resource borrow count underflow');
      }
      this.#resourceBorrowCount--;
    }
    
    addResourceLender(table, handle) {
      if (this.#resourceScopeExited) {
        throw new Error('cannot add a lender to an exited resource scope');
      }
      this.#resourceLenders.push({ table, handle });
    }
    
    validateResourceBorrowScope() {
      if (this.#resourceScopeExited) { return; }
      if (this.#resourceBorrowCount !== 0) {
        throw new WebAssemblyRuntimeError('borrow handles still remain at the end of the call');
      }
      for (const { table, handle } of this.#resourceLenders) {
        const idx = handle << 1;
        const lendCount = table[idx];
        if (!Number.isInteger(lendCount) || lendCount <= 0 || lendCount >= 2**30) {
          throw new Error('invalid resource lender state at scope exit');
        }
        table[idx] = lendCount - 1;
      }
      this.#resourceLenders = [];
      this.#resourceScopeExited = true;
      RESOURCE_SCOPE_TASKS.delete(this.#resourceScopeId);
    }
    
    completionPromise() { return this.#completionPromise; }
    settleCompletion() { this.#settleCompletionPromise(); }
    exitPromise() { return this.#exitPromise; }
    
    waitForProgress() {
      const { promise, resolve } = promiseWithResolvers();
      this.#progressWaiters.push(resolve);
      return promise;
    }
    
    notifyProgress() {
      const waiters = this.#progressWaiters;
      this.#progressWaiters = [];
      for (const resolve of waiters) { resolve(); }
    }
    
    isAsync() { return this.#isAsync; }
    isManualAsync() { return this.#isManualAsync; }
    isSync() { return !this.isAsync(); }
    
    getErrHandling() { return this.#errHandling; }
    
    hasCallback() { return this.#callbackFn !== null; }
    
    getReturnMemoryIdx() { return this.#memoryIdx; }
    setReturnMemoryIdx(idx) {
      if (idx === null) { return; }
      this.#memoryIdx = idx;
    }
    
    getReturnMemory() { return this.#memory; }
    setReturnMemory(m) {
      if (m === null) { return; }
      this.#memory = m;
    }
    
    setReturnLowerFns(fns) { this.#returnLowerFns = fns; }
    getReturnLowerFns() { return this.#returnLowerFns; }
    
    setCalleeIsAsync(value) {
      if (typeof value !== 'boolean') { throw new TypeError('callee async state must be a boolean'); }
      this.#calleeIsAsync = value;
    }
    
    setParentSubtask(subtask) {
      if (!subtask || !(subtask instanceof AsyncSubtask)) { return }
      if (this.#parentSubtask) { throw new Error('parent subtask can only be set once'); }
      this.#parentSubtask = subtask;
    }
    
    getParentSubtask() { return this.#parentSubtask; }
    
    // Registers a newly-created thread as belonging to this task
    // and assigns it its real, *component-instance-scoped* id
    // (`Task.register_thread` in the canonical ABI) -- threads
    // are addressed instance-wide (not per-task) so that a
    // thread of one task can target a thread of another, e.g.
    // via `thread.resume-later`.
    addThread(thread) {
      // Host (-1) tasks model host-side import handling: there is no
      // component instance behind them, so no instance thread table to
      // register with (and none may be materialised on their behalf).
      if (this.#componentIdx === -1) {
        thread.setId(++AsyncTask._HOST_THREAD_ID);
        this.#threads.push(thread);
        return thread;
      }
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      thread.setId(cstate.threads.insert(thread));
      this.#threads.push(thread);
      return thread;
    }
    
    // Unregisters a thread that has finished running
    // (`Task.unregister_thread`), freeing its instance-scoped id.
    removeThread(thread) {
      if (this.#threads.length === 1 && !this.isResolvedState() && !this.isRejected()) {
        throw new WebAssemblyRuntimeError(`(component [${this.#componentIdx}]) task [${this.#id}] exited without resolution`);
      }
      this.settleCompletion();
      if (this.#componentIdx !== -1) {
        const cstate = getOrCreateAsyncState(this.#componentIdx);
        cstate.threads.remove(thread.id());
      }
      this.#threads = this.#threads.filter(t => t !== thread);
      if (this.#exited && this.#threads.length === 0) {
        clearCurrentThread(this.#componentIdx, this.#id);
      }
    }
    
    // The thread created alongside this task (always the first
    // one registered). Used by task-level callback dispatch and
    // exit cleanup, which operate on the task rather than an
    // explicitly identified thread.
    defaultThread() { return this.#threads[0]; }
    
    // TODO(threads): this is very inefficient, we can pass along a root task,
    // and ideally do not need this once thread support is in place
    getRootTask() {
      let currentSubtask = this.getParentSubtask();
      let task = this;
      while (currentSubtask) {
        task = currentSubtask.getParentTask();
        currentSubtask = task.getParentSubtask();
      }
      return task;
    }
    
    setPostReturnFn(f) {
      if (!f) { return; }
      if (this.#postReturnFn) { throw new Error('postReturn fn can only be set once'); }
      this.#postReturnFn = f;
    }
    
    setCallbackFn(f, name) {
      if (!f) { return; }
      if (this.#callbackFn) { throw new Error('callback fn can only be set once'); }
      this.#callbackFn = f;
      this.#callbackFnName = name;
    }
    
    getCallbackFnName() {
      if (!this.#callbackFnName) { return undefined; }
      return this.#callbackFnName;
    }
    
    runCallbackFn(...args) {
      if (!this.#callbackFn) { throw new Error('no callback function has been set for task'); }
      if (this.#callbackFn._jcoMaySuspend === false) {
        return _withGlobalCurrentThreadMeta({
          taskID: this.#id,
          threadID: this.defaultThread().id(),
          componentIdx: this.#componentIdx,
          fn: () => this.#callbackFn.apply(null, args),
        });
      }
      return _withGlobalCurrentThreadMetaAsync({
        taskID: this.#id,
        threadID: this.defaultThread().id(),
        componentIdx: this.#componentIdx,
        fn: () => { return this.#callbackFn.apply(null, args); }
      });
    }
    
    getCalleeParams() {
      if (!this.#getCalleeParamsFn) { throw new Error('missing/invalid getCalleeParamsFn'); }
      return this.#getCalleeParamsFn();
    }
    
    // Legacy manually-async exports are sync-typed in the component
    // but use JSPI precisely so their guest stack may suspend.
    // Canonical ABI: only sync-typed callees may not block (`canon_lift`);
    // an async-lifted callee may, even when called through a sync lowering.
    mayBlock() { return this.isAsync() || this.isManualAsync() || this.isResolvedState() || this.#funcTypeIsAsync }
    // (an async-typed function may block however it was lifted)
    setFuncTypeIsAsync(v) { this.#funcTypeIsAsync = v; }
    // The interned result type of the task's function (checked by `task.return`)
    setReturnResultTypeIdx(v) { this.#returnResultTypeIdx = v; }
    returnResultTypeIdx() { return this.#returnResultTypeIdx; }
    
    mayEnter(task) {
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      if (cstate.hasBackpressure()) {
        _debugLog('[AsyncTask#mayEnter()] disallowed due to backpressure', { taskID: this.#id });
        return false;
      }
      if (!cstate.callingSyncImport()) {
        _debugLog('[AsyncTask#mayEnter()] disallowed due to sync import call', { taskID: this.#id });
        return false;
      }
      const callingSyncExportWithSyncPending = cstate.callingSyncExport && !task.isAsync;
      if (!callingSyncExportWithSyncPending) {
        _debugLog('[AsyncTask#mayEnter()] disallowed due to sync export w/ sync pending', { taskID: this.#id });
        return false;
      }
      return true;
    }
    
    enterSync() {
      if (this.needsExclusiveLock()) {
        const cstate = getOrCreateAsyncState(this.#componentIdx);
        if (!cstate.isExclusivelyLocked()) {
          cstate.exclusiveLock(this.#id);
        } else {
          // A host-called sync export arriving while another
          // task's slice holds the lock: synchronous entry
          // cannot wait, and historically this entry silently
          // stole the hold. Run without the lock instead --
          // the holder's bookkeeping stays intact and its
          // release still pairs
          this.#lockFreeEntry = true;
          _debugLog('[AsyncTask#enterSync()] entering without exclusive lock', {
            taskID: this.#id,
            componentIdx: this.#componentIdx,
          });
        }
      }
      return true;
    }
    
    tryEnter() {
      if (this.#entered) {
        throw new Error(`task with ID [${this.#id}] should not be entered twice`);
      }
      
      if (this.deliverPendingCancel({ cancellable: true })) {
        this.cancel();
        return false;
      }
      
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      if (this.isSync()) {
        this.#entered = true;
        return true;
      }
      if (cstate.hasBackpressure()) { return null; }
      // Entries already queued for this instance go first.
      if (cstate.hasPendingAdmissions()) { return null; }
      if (this.needsExclusiveLock()) {
        if (cstate.isExclusivelyLocked()) { return null; }
        cstate.exclusiveLock(this.#id);
      }
      
      if (this.deliverPendingCancel({ cancellable: true })) {
        cstate.exclusiveRelease(this.#id);
        this.cancel();
        return false;
      }
      
      this.#entered = true;
      return true;
    }
    
    enterHost() {
      if (this.#entered) {
        throw new Error(`task with ID [${this.#id}] should not be entered twice`);
      }
      
      // If cancellation was requested before the task was entered, resolve
      // as cancelled without ever running host code
      if (this.deliverPendingCancel({ cancellable: true })) {
        this.cancel();
        return false;
      }
      
      getOrCreateAsyncState(this.#componentIdx);
      
      this.#entered = true;
      // A guest task may be synchronously blocked in this
      // host entry. Propagate that boundary so an async
      // cancellation driver can yield BLOCKED while the host
      // operation is outstanding.
      const parentTask = this.#parentSubtask?.getParentTask();
      if (
      parentTask?.taskState() === AsyncTask.State.CANCEL_DELIVERED
      || (parentTask && !parentTask.hasCallback())
      ) {
        parentTask.notifyProgress();
      }
      return this.#entered;
    }
    
    async enter(opts) {
      _debugLog('[AsyncTask#enter()] args', {
        taskID: this.#id,
        componentIdx: this.#componentIdx,
        subtaskID: this.getParentSubtask()?.id(),
        args: opts,
        entryFnName: this.#entryFnName,
      });
      
      if (opts?.isHost) { return this.enterHost(); }
      
      if (this.#entered) {
        throw new Error(`task with ID [${this.#id}] should not be entered twice`);
      }
      
      // If cancellation was requested before the task was entered, resolve
      // as cancelled without ever running guest code
      if (this.deliverPendingCancel({ cancellable: true })) {
        this.cancel();
        return false;
      }
      
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      
      // NOTE: concurrent task lifetimes within one component instance are
      // permitted by the Component Model: entry is governed by the
      // backpressure and exclusive-lock checks below (the lock is held per
      // execution slice, not for the task's lifetime).
      //
      // Serializing entire task lifetimes here (the former "execution slot" queue)
      // deadlocks pipelines where a parked long-lived task's progress depends on a
      // later entry into the same component.
      
      // If a task is synchronous then we can avoid component-relevant
      // tracking and immediately enter.
      if (this.isSync()) {
        this.#entered = true;
        
        // TODO(breaking): remove once manually-specifying async fns is removed
        // It is currently possible for an actually sync export to be specified
        // as async via JSPI
        if (this.#isManualAsync) {
          if (this.needsExclusiveLock()) { await cstate.acquireExclusiveLock(this.#id); }
        }
        
        return this.#entered;
      }
      
      // Enter in the order the calls were made: queue behind every
      // earlier entry into this instance, whatever it waits for.
      const ticket = cstate.takeAdmissionTicket(this.#id);
      this.#admissionTicket = ticket;
      let entered = false;
      try {
        entered = await this.#enterQueued(cstate, ticket);
        return entered;
      } finally {
        // An entered task keeps the slot until its first slice ends
        // (`endFirstSlice`): the next call is admitted once this one
        // returned, blocked or trapped, as `Store.invoke` runs a call.
        if (!entered) { this.endFirstSlice(); }
      }
    }
    
    // The first slice of this task ended (it returned, blocked or trapped):
    // the next entry into the instance may be admitted (Canonical ABI
    // `Store.invoke` runs a call until it first blocks or returns).
    endFirstSlice() {
      const ticket = this.#admissionTicket;
      if (ticket === null) { return; }
      this.#admissionTicket = null;
      getOrCreateAsyncState(this.#componentIdx).releaseAdmissionTicket(ticket);
    }
    
    async #enterQueued(cstate, ticket) {
      await cstate.waitForAdmissionTurn(ticket);
      // Cancelled before it started while it was queued: the task was
      // retired already and must not park in a wait as a dead entry.
      if (this.isResolvedState() || this.isCancelled()) { return false; }
      
      // Wait until there is no backpressure *and* the exclusive lock (if
      // needed) is ours. Backpressure can be set while we wait for the
      // lock (by the task holding it), so it's checked again once the lock
      // is acquired, as the Canonical ABI's `enter_implicit_thread` waits
      // for both together.
      while (true) {
        if (cstate.hasBackpressure()) {
          cstate.addBackpressureWaiter();
          
          const result = await this.waitUntil({
            readyFn: () => {
              return !cstate.hasBackpressure();
            },
            cancellable: true,
          });
          
          cstate.removeBackpressureWaiter();
          
          if (!result || this.isCancelled()) {
            if (!this.isResolvedState()) { this.cancel(); }
            return false;
          }
        }
        
        // Acquire the per-slice exclusive lock (FIFO-queued when
        // contended); the first slice runs under this hold and the
        // driver loop releases/re-acquires it per slice thereafter.
        if (this.needsExclusiveLock()) {
          await cstate.acquireExclusiveLock(this.#id);
          if (cstate.hasBackpressure()) {
            cstate.exclusiveRelease(this.#id);
            continue;
          }
        }
        break;
      }
      
      // The store may have trapped (e.g. a deadlock was detected) while
      // this task waited to enter: it must not run, and its call fails
      // with that trap.
      try {
        cstate.throwIfInterrupted();
      } catch (err) {
        cstate.exclusiveRelease(this.#id);
        this.setErrored(err);
        return false;
      }
      
      // Cancellation-before-start may resolve this task while its
      // queued lock acquisition is still pending. Acquiring the lock
      // does not make the already-resolved task runnable again.
      if (this.isResolvedState() || this.isCancelled()) {
        cstate.exclusiveRelease(this.#id);
        return false;
      }
      
      // Cancellation can be requested while entry is waiting for
      // backpressure or its exclusive lock. Do not execute the guest
      // after acquiring a lock for a task that should no longer start.
      if (this.deliverPendingCancel({ cancellable: true })) {
        cstate.exclusiveRelease(this.#id);
        this.cancel();
        return false;
      }
      
      this.#entered = true;
      return this.#entered;
    }
    
    isRunningState() { return this.#state !== AsyncTask.State.RESOLVED; }
    isResolvedState() { return this.#state === AsyncTask.State.RESOLVED; }
    isResolved() { return this.#state === AsyncTask.State.RESOLVED; }
    isExited() { return this.#exited; }
    
    async waitUntil(opts) {
      const { readyFn, cancellable } = opts;
      _debugLog('[AsyncTask#waitUntil()] args', { taskID: this.#id, args: { cancellable } });
      
      // TODO(fix): check for cancel
      // TODO(fix): determinism
      
      const keepGoing = await this.suspendUntil({
        readyFn,
        cancellable,
      });
      
      return keepGoing;
    }
    
    async yieldUntil(opts) {
      const { readyFn, cancellable } = opts;
      _debugLog('[AsyncTask#yieldUntil()]', {
        taskID: this.#id,
        args: {
          cancellable,
        },
        componentIdx: this.#componentIdx,
      });
      
      // A callback YIELD is an explicit request to let other work run.
      // Unlike waits whose condition is already ready, it must always
      // suspend for at least one scheduler turn.
      const keepGoing = await this.immediateSuspend({ readyFn, cancellable });
      if (keepGoing) {
        return {
          code: ASYNC_EVENT_CODE.NONE,
          payload0: 0,
          payload1: 0,
        };
      }
      
      return {
        code: ASYNC_EVENT_CODE.TASK_CANCELLED,
        payload0: 0,
        payload1: 0,
      };
    }
    
    async suspendUntil(opts) {
      const { cancellable, readyFn } = opts;
      _debugLog('[AsyncTask#suspendUntil()] args', {
        taskID: this.#id,
        args: {
          cancellable,
        },
        componentIdx: this.#componentIdx,
      });
      
      const pendingCancelled = this.deliverPendingCancel({ cancellable });
      if (pendingCancelled) { return false; }
      
      const completed = await this.immediateSuspendUntil({ readyFn, cancellable });
      return completed;
    }
    
    suspendUntilCallback(opts, onResume) {
      const { cancellable, readyFn } = opts;
      if (this.deliverPendingCancel({ cancellable })) {
        onResume(false);
        return;
      }
      
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      cstate.suspendTask({
        task: this,
        cancellable,
        readyFn: () => {
          if (cancellable && this.#state === AsyncTask.State.CANCEL_PENDING) {
            return true;
          }
          return readyFn();
        },
        onResume: (keepGoing) => {
          if (keepGoing && this.deliverPendingCancel({ cancellable })) {
            keepGoing = false;
          }
          onResume(keepGoing);
        },
      });
    }
    
    // TODO(threads): equivalent to thread.suspend_until()
    async immediateSuspendUntil(opts) {
      const { cancellable, readyFn } = opts;
      _debugLog('[AsyncTask#immediateSuspendUntil()] args', {
        args: {
          cancellable,
          readyFn,
        },
        taskID: this.#id,
        componentIdx: this.#componentIdx,
      });
      
      const ready = readyFn();
      if (ready && ASYNC_DETERMINISM === 'random') {
        const coinFlip = _coinFlip();
        if (coinFlip) { return true }
      }
      
      const keepGoing = await this.immediateSuspend({ cancellable, readyFn });
      return keepGoing;
    }
    
    async immediateSuspend(opts) {
      // Entry can wait on backpressure before a guest register window exists.
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      const thread = this.#entered
      ? cstate.threads.get(_getGlobalCurrentThreadMeta(this.#componentIdx).threadID)
      : this.defaultThread();
      if (!thread || thread.task() !== this) { throw new Error('invalid current thread for wait'); }
      // A blocking built-in retains automatic backpressure for a
      // synchronous guest slice; explicit thread.* switches release it.
      return thread.suspend({ ...opts, releaseLock: false });
    }
    
    deliverPendingCancel(opts) {
      const { cancellable } = opts;
      _debugLog('[AsyncTask#deliverPendingCancel()]', {
        args: { cancellable },
        taskID: this.#id,
        componentIdx: this.#componentIdx,
      });
      
      if (cancellable && this.#state === AsyncTask.State.CANCEL_PENDING) {
        this.#state = AsyncTask.State.CANCEL_DELIVERED;
        return true;
      }
      
      return false;
    }
    
    isCancelled() { return this.cancelled }
    cancellationRequested() { return this.cancelRequested; }
    cancellationPending() { return this.#state === AsyncTask.State.CANCEL_PENDING; }
    
    // Request cooperative cancellation of this task, called on behalf of a
    // supertask performing `subtask.cancel` on the subtask this task backs.
    //
    // The request is delivered at this task's next cancellable wait
    // (see suspendUntil/immediateSuspend), at which point the task is
    // expected to acknowledge via `task.cancel` or still resolve via
    // `task.return`.
    requestCancellation() {
      _debugLog('[AsyncTask#requestCancellation()] args', {
        taskID: this.#id,
        componentIdx: this.#componentIdx,
        state: this.#state,
      });
      if (this.isResolvedState() || this.cancelRequested) { return; }
      this.cancelRequested = true;
      if (this.#state === AsyncTask.State.INITIAL) {
        this.#state = AsyncTask.State.CANCEL_PENDING;
        // A task still waiting for backpressure or its
        // initial instance lock has no guest thread to
        // resume. Cancellation is therefore delivered
        // and acknowledged eagerly as
        // CANCELLED_BEFORE_STARTED.
        if (!this.#entered) {
          this.deliverPendingCancel({ cancellable: true });
          this.cancel();
          
          const cstate = getOrCreateAsyncState(this.#componentIdx);
          // `enter()` may already be parked either in the scheduler's
          // explicit-backpressure wait or in the exclusive-lock FIFO.
          // Wake/remove that entry work now so it cannot retain a timer,
          // waiter count, or lock-queue slot after cancellation.
          cstate.resumeTaskByID(this.#id);
          cstate.cancelExclusiveLockWaiter(this.#id);
          
          // No guest thread was registered, so no driver loop will call
          // `exit()`. Retire the task's JS bookkeeping explicitly.
          this.exit({ skipExclusiveLockCheck: true });
          return;
        }
      }
      // Nudge the component's tick loop so that any suspended cancellable
      // wait observes the pending cancellation promptly
      getOrCreateAsyncState(this.#componentIdx).runTickLoop();
    }
    
    cancel(args) {
      _debugLog('[AsyncTask#cancel()] args', { });
      if (this.taskState() !== AsyncTask.State.CANCEL_DELIVERED) {
        throw new Error('`task.cancel` called by task which has not been cancelled');
      }
      this.validateResourceBorrowScope();
      this.cancelled = true;
      // Cancelled tasks resolve with no value (spec: `Task.cancel` calls
      // `on_resolve(None)`); an explicit error is only present on the
      // host-driven rejection path (see `reject()`).
      this.onResolve(args?.error ?? null);
      this.#state = AsyncTask.State.RESOLVED;
      // A task cancelled before entry has no driver loop that can
      // report its exit. Entered tasks notify after releasing their
      // component slice in `exit()`.
      if (!this.#entered) { this.notifyProgress(); }
    }
    
    onResolve(taskValue) {
      const handlers = this.#onResolveHandlers;
      this.#onResolveHandlers = [];
      for (const f of handlers) {
        try {
          f(taskValue);
        } catch (err) {
          _debugLog("[AsyncTask#onResolve] error during task resolve handler", err);
          throw err;
        }
      }
      
      // Rejections are control-flow failures, not canonical ABI results.
      // Propagate them through the subtask chain without running return
      // lowering or post-return hooks for a successful result.
      if (this.#rejected) {
        this.#parentSubtask?.reject(taskValue);
        return;
      }
      
      // NOTE: if the parent subtask has already been resolved (e.g. it was
      // cancelled via `subtask.cancel` while this task was still pending),
      // this task's resolution must be discarded rather than delivered.
      const parentSubtaskPending = this.#parentSubtask && !this.#parentSubtask.isResolved();
      const taskReturned = !this.isCancelled();
      
      if (parentSubtaskPending && taskReturned) {
        const meta = this.#parentSubtask.getCallMetadata();
        // Run the rturn fn if it has not already been called -- this *should* have happened in
        // `task.return`, but some paths do not go through task.return (e.g. async lower of sync fn
        // which goes through prepare + async-start-call)
        if (meta.returnFn && !meta.returnFnCalled) {
          _debugLog('[AsyncTask#onResolve()] running returnFn', {
            componentIdx: this.#componentIdx,
            taskID: this.#id,
            subtaskID: this.#parentSubtask.id(),
          });
          const callerTask = this.#parentSubtask.getParentTask();
          _withGlobalCurrentThreadMeta({
            taskID: callerTask.id(),
            threadID: meta.callerThreadID,
            componentIdx: callerTask.componentIdx(),
            fn: () => meta.returnFn.apply(null, [taskValue, meta.resultPtr]),
          });
          meta.returnFnCalled = true;
        }
      }
      
      if (this.#postReturnFn && taskReturned) {
        _debugLog('[AsyncTask#onResolve()] running post return ', {
          componentIdx: this.#componentIdx,
          taskID: this.#id,
        });
        try {
          _withGlobalCurrentThreadMeta({
            taskID: this.#id,
            threadID: this.defaultThread().id(),
            componentIdx: this.#componentIdx,
            fn: () => this.#postReturnFn(taskValue),
          });
        } catch (err) {
          err = _postReturnTrap(this.#componentIdx, err);
          this.reject(err);
          throw err;
        }
      }
      
      if (parentSubtaskPending) {
        this.#parentSubtask.onResolve(taskValue);
      }
    }
    
    registerOnResolveHandler(f) {
      this.#onResolveHandlers.push(f);
    }
    
    isRejected() { return this.#rejected; }
    
    isErrored() { return this.#errored; }
    setErrored(err) {
      // Preserve the originating trap when unwinding through
      // additional guest frames produces secondary traps (often
      // an `unreachable` after a call which was expected to trap).
      if (this.#errored === null) { this.#errored = err; }
    }
    
    reject(taskErr) {
      _debugLog('[AsyncTask#reject()] args', {
        componentIdx: this.#componentIdx,
        taskID: this.#id,
        parentSubtask: this.#parentSubtask,
        parentSubtaskID: this.#parentSubtask?.id(),
        entryFnName: this.entryFnName(),
        callbackFnName: this.#callbackFnName,
        errMsg: taskErr.message,
      });
      
      this.setErrored(taskErr);
      if (this.#rejected) { return; }
      
      // A task may call `task.return` before its callback exits.
      // A trap in cleanup or spawned work must still reject the
      // host call and poison the enclosing task chain.
      if (this.isResolvedState()) {
        this.#rejected = true;
        this.#errored = taskErr;
        const parentTask = this.#parentSubtask?.getParentTask();
        if (parentTask) { parentTask.reject(taskErr); }
        return;
      }
      
      this.#rejected = true;
      this.cancelRequested = true;
      this.#state = AsyncTask.State.CANCEL_PENDING;
      const cancelled = this.deliverPendingCancel({ cancellable: true });
      
      // TODO: do cleanup here to reset the machinery so we can run again?
      
      this.cancel({ error: taskErr });
    }
    
    resolve(results) {
      _debugLog('[AsyncTask#resolve()] args', {
        componentIdx: this.#componentIdx,
        taskID: this.#id,
        entryFnName: this.entryFnName(),
        callbackFnName: this.#callbackFnName,
      });
      
      if (this.#state === AsyncTask.State.RESOLVED) {
        if (this.#errored !== null) { throw this.#errored; }
        throw new Error(`(component [${this.#componentIdx}]) task [${this.#id}]  is already resolved (did you forget to wait for an import?)`);
      }
      
      this.validateResourceBorrowScope();
      
      this.#state = AsyncTask.State.RESOLVED;
      
      switch (results.length) {
        case 0:
        this.onResolve(undefined);
        break;
        case 1:
        this.onResolve(results[0]);
        break;
        default:
        _debugLog('[AsyncTask#resolve()] unexpected number of results', {
          componentIdx: this.#componentIdx,
          results,
          taskID: this.#id,
          subtaskID: this.#parentSubtask?.id(),
          entryFnName: this.#entryFnName,
          callbackFnName: this.#callbackFnName,
        });
        throw new Error('unexpected number of results');
      }
    }
    
    exit(args) {
      _debugLog('[AsyncTask#exit()]', {
        componentIdx: this.#componentIdx,
        taskID: this.#id,
      });
      
      this.endFirstSlice();
      if (this.#exited)  { throw new Error("task has already exited"); }
      
      this.validateResourceBorrowScope();
      
      // Host (-1) tasks have no component instance (and so no async
      // state or exclusive lock); do not materialise one for them.
      const state = this.#componentIdx === -1
      ? null
      : getOrCreateAsyncState(this.#componentIdx);
      if (!state && this.#componentIdx !== -1) {
        throw new Error('missing async state for component [' + this.#componentIdx + ']');
      }
      
      if (state && !args?.skipExclusiveLockCheck && !this.#lockFreeEntry) {
        if (this.needsExclusiveLock() && !state.exclusivelyLockedBy(this.#id)) {
          throw new Error(`task [${this.#id}] exit: component [${this.#componentIdx}] should have been exclusively locked by it`);
        }
      }
      
      // Ownership-checked: releases only this task's own hold (a
      // task exiting while another task's slice holds the lock no
      // longer clears the foreign hold).
      if (state) { state.exclusiveRelease(this.#id); }
      this.notifyProgress();
      
      for (const f of this.#onExitHandlers) {
        try {
          f();
        } catch (err) {
          console.error("error during task exit handler", err);
          throw err;
        }
      }
      
      this.#exited = true;
      this.removeThread(this.defaultThread());
      if (this.#threads.length > 0) {
        clearCurrentThread(this.#componentIdx, this.#id, { preserveTask: true });
      }
    }
    
    needsExclusiveLock() {
      // Host (-1) tasks model host-side import handling: there is no
      // guest linear memory or executor state to protect, and host
      // calls from unrelated guest components would contend spuriously.
      if (this.#componentIdx === -1) { return false; }
      // Import-handler tasks (CallInterface) run host code nested
      // inside the calling guest slice, which already holds the
      // lock; only tasks that execute guest slices need it.
      if (!this.#callingWasmExport) { return false; }
      // A sync-lifted callee cannot be reentered until the whole
      // stackful call returns. This is the Component Model's
      // automatic-backpressure rule for async-lowered calls.
      return !this.#isAsync || this.hasCallback() || this.#calleeIsAsync === false;
    }
    
    createSubtask(args) {
      _debugLog('[AsyncTask#createSubtask()] args', args);
      const { componentIdx, childTask, callMetadata, fnName, isAsync, isManualAsync } = args;
      
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      if (!cstate) {
        throw new Error(`invalid/missing async state for component idx [${componentIdx}]`);
      }
      
      const waitable = new Waitable({
        componentIdx: this.#componentIdx,
        target: `subtask (internal ID [${this.#id}])`,
      });
      
      const newSubtask = new AsyncSubtask({
        componentIdx,
        childTask,
        parentTask: this,
        callMetadata,
        isAsync,
        isManualAsync,
        fnName,
        waitable,
      });
      this.#subtasks.push(newSubtask);
      newSubtask.setTarget(`subtask (internal ID [${newSubtask.id()}], waitable [${waitable.idx()}], component [${componentIdx}])`);
      // The subtask gets a handle index in this task's table only once the
      // guest is given it (see `AsyncSubtask#ensureHandle`).
      return newSubtask;
    }
    
    getLatestSubtask() {
      return this.#subtasks.at(-1);
    }
    
    getSubtaskByWaitableRep(rep) {
      if (rep === undefined) { throw new TypeError('missing rep'); }
      return this.#subtasks.find(s => s.waitableRep() === rep);
    }
    
    currentSubtask() {
      _debugLog('[AsyncTask#currentSubtask()]');
      if (this.#subtasks.length === 0) { return undefined; }
      return this.#subtasks.at(-1);
    }
    
    removeSubtask(subtask) {
      if (this.#subtasks.length === 0) {
        throw new Error('cannot end current subtask: no current subtask');
      }
      this.#subtasks = this.#subtasks.filter(t => t !== subtask);
      return subtask;
    }
  }
  
  function _recordTrap(componentIdx, err, convertsRangeErrors = false) {
    // A built-in reading or writing guest memory past its end fails with a
    // DataView RangeError: that is the Canonical ABI's out-of-bounds trap.
    if (convertsRangeErrors && err instanceof RangeError) {
      err = new WebAssemblyRuntimeError('out of bounds memory access');
    }
    if (err instanceof WebAssemblyRuntimeError) {
      // (a trampoline without a static instance records against the
      // component whose guest code is running)
      const idx = componentIdx ?? CURRENT_TASK_META.current?.componentIdx;
      if (idx !== undefined && idx !== null) {
        getOrCreateAsyncState(idx).markTrapped(err);
      }
    }
    return err;
  }
  
  class AsyncThread {
    static State = {
      // Explicitly spawned (`thread.new-indirect`) threads start
      // here; the implicit thread of a task skips straight to
      // RUNNING since it is the task's own entry.
      NOT_STARTED: 'not-started',
      RUNNING: 'running',
      COMPLETED: 'completed',
    }
    
    // Component-instance-scoped id (the canonical ABI's
    // `Thread.index`) -- globally unique within the instance,
    // *not* per task, since a thread of one task may be
    // targeted (e.g. by `thread.resume-later`) by code
    // running in a different task of the same instance.
    // Assigned post-construction by `Task#addThread()`, which
    // is the only code allowed to insert into the instance's
    // thread table.
    #id = null;
    #componentIdx;
    #task;
    #state;
    #startFn = null;
    storage = [0, 0];
    
    constructor (opts) {
      if (opts?.componentIdx === undefined) {
        throw new TypeError('missing component id during thread creation');
      }
      this.#componentIdx = opts.componentIdx;
      
      if (!opts?.task) {
        throw new TypeError('missing task during thread creation');
      }
      this.#task = opts.task;
      
      // Explicitly spawned threads provide a `startFn` and begin
      // NOT_STARTED; the task's own implicit thread has none and
      // is already running by the time it's constructed.
      if (opts.startFn) {
        this.#startFn = opts.startFn;
        this.#state = AsyncThread.State.NOT_STARTED;
      } else {
        this.#state = AsyncThread.State.RUNNING;
      }
    }
    
    id() { return this.#id; }
    setId(id) {
      if (this.#id !== null) { throw new Error('thread id can only be assigned once'); }
      this.#id = id;
    }
    componentIdx() { return this.#componentIdx; }
    task() { return this.#task; }
    taskID() { return this.#task.id(); }
    state() { return this.#state; }
    
    // Delegate task-scoped bookkeeping that doesn't yet have a
    // thread-specific notion (cancellation, progress waiters,
    // the subtask this task is answering) to the owning task.
    isCancelled() { return this.#task.isCancelled(); }
    isRejected() { return this.#task.isRejected(); }
    notifyProgress() { return this.#task.notifyProgress(); }
    entryFnName() { return this.#task.entryFnName(); }
    getParentSubtask() { return this.#task.getParentSubtask(); }
    
    async suspend(opts) {
      const cstate = getOrCreateAsyncState(this.#componentIdx);
      const task = this.#task;
      task.endFirstSlice();
      task.settleCompletion();
      const { cancellable, readyFn, releaseLock = true } = opts;
      if (task.deliverPendingCancel({ cancellable })) { return false; }
      const reacquireLock = releaseLock && task.needsExclusiveLock() && cstate.exclusivelyLockedBy(task.id());
      if (reacquireLock) { cstate.exclusiveRelease(task.id()); }
      try {
        const keepGoing = await cstate.suspendThread({
          ...opts,
          thread: this,
          readyFn: () => (cancellable && task.cancellationPending()) || readyFn(),
        });
        cstate.throwIfInterrupted();
        if (keepGoing && task.deliverPendingCancel({ cancellable })) { return false; }
        return keepGoing;
      } finally {
        if (reacquireLock && !cstate.exclusivelyLockedBy(task.id())) {
          await cstate.acquireExclusiveLock(task.id());
        }
      }
    }
    
    // Begins running a NOT_STARTED (explicitly spawned) thread's
    // start function. Runs detached -- the caller (`thread.resume-later`)
    // does not wait for the thread to finish or even reach its first
    // suspension point.
    start() {
      if (this.#state !== AsyncThread.State.NOT_STARTED) {
        throw new Error(`cannot start thread [${this.#id}] in state [${this.#state}]`);
      }
      this.#state = AsyncThread.State.RUNNING;
      const startFn = this.#startFn;
      this.#startFn = null;
      
      _withGlobalCurrentThreadMetaAsync({
        threadID: this.#id,
        taskID: this.#task.id(),
        componentIdx: this.#componentIdx,
        fn: () => {
          getOrCreateAsyncState(this.#componentIdx).throwIfInterrupted();
          return startFn();
        },
      }).then(() => {
        this.#state = AsyncThread.State.COMPLETED;
        this.#task.removeThread(this);
      }).catch((err) => {
        err = _recordTrap(this.#componentIdx, err);
        this.#state = AsyncThread.State.COMPLETED;
        _debugLog('[AsyncThread#start()] spawned thread errored', {
          threadID: this.#id,
          taskID: this.#task.id(),
          componentIdx: this.#componentIdx,
          err,
        });
        this.#task.setErrored(err);
        this.#task.reject(err);
        this.#task.removeThread(this);
      });
    }
  }
  
  function createNewCurrentImplicitThread(args) {
    _debugLog('[createNewCurrentImplicitThread()] args', args);
    const {
      componentIdx,
      isAsync,
      isManualAsync,
      preserveFutureResult,
      entryFnName,
      parentSubtaskID,
      callbackFnName,
      getCallbackFn,
      getParamsFn,
      stringEncoding,
      errHandling,
      getCalleeParamsFn,
      resultPtr,
      callingWasmExport,
    } = args;
    if (componentIdx === undefined || componentIdx === null) {
      throw new Error('missing/invalid component instance index while starting task');
    }
    let taskMetas = ASYNC_TASKS_BY_COMPONENT_IDX.get(componentIdx);
    const callbackFn = getCallbackFn ? getCallbackFn() : null;
    
    const newTask = new AsyncTask({
      componentIdx,
      isAsync,
      isManualAsync,
      preserveFutureResult,
      entryFnName,
      callbackFn,
      callbackFnName,
      stringEncoding,
      getCalleeParamsFn,
      resultPtr,
      errHandling,
      callingWasmExport,
    });
    
    const newTaskID = newTask.id();
    const newTaskMeta = { id: newTaskID, componentIdx, task: newTask };
    
    // Every task starts with a single implicit thread, registered
    // the same way as explicitly spawned ones (`thread.new-indirect`):
    // `addThread` assigns its real, instance-scoped id.
    const newThread = newTask.addThread(new AsyncThread({
      componentIdx,
      task: newTask,
    }));
    const newThreadID = newThread.id();
    
    // NOTE: do not track host tasks
    ASYNC_CURRENT_TASK_IDS.push(newTaskID);
    ASYNC_CURRENT_COMPONENT_IDXS.push(componentIdx);
    
    if (!taskMetas) {
      taskMetas = [newTaskMeta];
      ASYNC_TASKS_BY_COMPONENT_IDX.set(componentIdx, [newTaskMeta]);
    } else {
      taskMetas.push(newTaskMeta);
    }
    
    return { task: newTask, thread: newThread, taskID: newTaskID, threadID: newThreadID };
  }
  
  function _checkMayLeave(componentIdx) {
    if (INSTANCE_FLAGS.get(componentIdx)?.value !== 1) {
      throw new WebAssemblyRuntimeError('cannot leave component instance');
    }
  }
  
  function _setGlobalCurrentThreadMeta(args) {
    if (!args) { throw new TypeError('args missing'); }
    if (args.taskID === undefined) { throw new TypeError('missing task ID'); }
    if (args.componentIdx === undefined) { throw new TypeError('missing component idx'); }
    if (args.threadID === undefined) { throw new TypeError('missing thread ID'); }
    const { taskID, threadID, componentIdx } = args;
    return CURRENT_TASK_META.current =
    CURRENT_TASK_META[componentIdx] = { threadID, taskID, componentIdx };
  }
  
  
  async function _clearCurrentTask(args) {
    _debugLog('[_clearCurrentTask()] args', args);
    if (!args) { throw new TypeError('args missing'); }
    if (args.taskID === undefined) { throw new TypeError('missing task ID'); }
    if (args.threadID === undefined) { throw new TypeError('missing thread ID'); }
    if (args.componentIdx === undefined) { throw new TypeError('missing component idx'); }
    const { taskID, threadID, componentIdx } = args;
    
    const meta = CURRENT_TASK_META[componentIdx];
    if (!meta) { throw new Error(`missing current thread meta for component idx [${componentIdx}]`); }
    
    if (meta.threadID !== threadID) {
      throw new Error(`thread ID [${meta.threadID}] != requested ID [${threadID}]`);
    }
    if (meta.taskID !== taskID) {
      throw new Error(`task ID [${meta.taskID}] != requested ID [${taskID}]`);
    }
    if (meta.componentIdx !== componentIdx) {
      throw new Error(`component idx [${meta.componentIdx}] != requested idx [${componentIdx}]`);
    }
    
    CURRENT_TASK_META[componentIdx] = null;
    if (CURRENT_TASK_META.current?.threadID === threadID &&
    CURRENT_TASK_META.current?.taskID === taskID) {
      CURRENT_TASK_META.current = null;
    }
  }
  
  function _lowerImportBackwardsCompat(args) {
    const params = [...arguments].slice(1);
    _debugLog('[_lowerImportBackwardsCompat()] args', { args, params });
    const {
      functionIdx,
      componentIdx,
      isAsync,
      isManualAsync,
      paramLiftFns,
      resultLowerFns,
      hasResultPointer,
      funcTypeIsAsync,
      metadata,
      memoryIdx,
      getMemoryFn,
      getReallocFn,
      importFn,
      stringEncoding,
    } = args;
    
    _checkMayLeave(componentIdx);
    
    const meta = _getGlobalCurrentThreadMeta(componentIdx);
    let taskMeta = meta && getCurrentTask(componentIdx, meta.taskID);
    let createdTask;
    
    // Some components depend on initialization logic (i.e. `_initialize` or some such
    // core wasm export) that is embedded in the component, but is not executed or wizer'd
    // away before the transpiled component is attempted to be used.
    //
    // These components execut their initialization logic *when they are imported* in the
    // transpiled context -- so we may get a call to an export that is lowered without going
    // through `CallWasm` or `CallInterface`.
    //
    // A nested synchronous call can leave global metadata for a task
    // that has already exited. Treat it like a call with no current task.
    if (!taskMeta) {
      if (funcTypeIsAsync || (isAsync && !isManualAsync)) {
        throw new Error('p3 async wasm exports cannot use backwards compat auto-task init');
      }
      
      const { task: newTask, taskID: newTaskID, threadID: newThreadID } = createNewCurrentImplicitThread({
        componentIdx,
        isAsync,
        isManualAsync,
        callingWasmExport: false,
      });
      createdTask = newTask;
      
      // Since we're managing the task creation ourselves we must clear ourselves
      createdTask.registerOnResolveHandler(() => {
        _clearCurrentTask({
          taskID: task.id(),
          threadID: newThreadID,
          componentIdx: task.componentIdx(),
        });
      });
      
      _setGlobalCurrentThreadMeta({
        componentIdx,
        taskID: newTaskID,
        threadID: newThreadID,
      });
      
      taskMeta = getCurrentTask(componentIdx, newTaskID);
    }
    if (!taskMeta) {
      throw new Error('invalid/missing async task meta');
    }
    
    const task = taskMeta.task;
    if (!task) { throw new Error('invalid/missing async task'); }
    
    const cstate = getOrCreateAsyncState(componentIdx);
    
    if (!task.mayBlock() && funcTypeIsAsync && !isAsync) {
      throw new Error("non async exports cannot synchronously call async functions");
    }
    
    // If there is an existing task, this should be part of a subtask
    const memory = getMemoryFn();
    // Canonical ABI lower appends result storage as a trailing
    // param when async lower has any flat result, or sync lower
    // has more than one flat result.
    const resultPtr = hasResultPointer ? params[params.length - 1] >>> 0 : undefined;
    const subtask = task.createSubtask({
      componentIdx,
      parentTask: task,
      fnName: importFn.fnName,
      isAsync,
      isManualAsync,
      callMetadata: {
        memoryIdx,
        memory,
        realloc: getReallocFn?.(),
        getReallocFn,
        resultPtr,
        lowers: resultLowerFns,
        funcTypeIsAsync,
        stringEncoding,
      }
    });
    task.setReturnMemoryIdx(memoryIdx);
    task.setReturnMemory(getMemoryFn());
    
    subtask.onStart();
    
    // If dealing with a sync lowered sync function, we can directly return results
    //
    // TODO(breaking): remove once we get rid of manual async import specification,
    // as func types cannot be detected in that case only (and we don't need that w/ p3)
    if (!isManualAsync && !isAsync && !funcTypeIsAsync) {
      if (createdTask) { createdTask.enterSync(); }
      
      const res = importFn(...params);
      
      // TODO(breaking): remove once we get rid of manual async import specification,
      // as func types cannot be detected in that case only (and we don't need that w/ p3)
      if (!funcTypeIsAsync && !subtask.isReturned()) {
        throw new Error('post-execution subtasks must either be async or returned');
      }
      
      const syncRes = subtask.getResult();
      if (createdTask) { createdTask.resolve([syncRes]); }
      
      return syncRes;
    }
    
    // Sync-lowered async functions requires async behavior because the callee *can* block,
    // but this call must *act* synchronously and return immediately with the result
    // (i.e. not returning until the work is done)
    //
    // TODO(breaking): remove checking for manual async specification here, once we can go p3-only
    //
    if (!isManualAsync && !isAsync && funcTypeIsAsync) {
      const { promise, resolve, reject } = promiseWithResolvers();
      queueMicrotask(async () => {
        try {
          await importFn(...params);
          if (!subtask.isResolved()) {
            await task.suspendUntil({ readyFn: () => subtask.isResolved() });
          }
          resolve(subtask.getResult());
        } catch (err) {
          reject(err);
        }
      });
      return promise;
    }
    
    // NOTE: at this point we know that we are working with an async lowered import
    
    const subtaskState = subtask.getStateNumber();
    if (subtaskState < 0 || subtaskState >= 2**4) {
      throw new Error('invalid subtask state, out of valid range');
    }
    
    subtask.setOnProgressFn(() => {
      subtask.setPendingEvent(() => {
        if (subtask.isResolved()) { subtask.deliverResolve(); }
        const event = {
          code: ASYNC_EVENT_CODE.SUBTASK,
          payload0: subtask.waitableRep(),
          payload1: subtask.getStateNumber(),
        }
        return event;
      });
    });
    
    // This is a hack to maintain backwards compatibility with
    // manually-specified async imports, used in wasm exports that are
    // not actually async (but are specified as so).
    //
    // This is not normal p3 sync behavior but instead anticipating that
    // the caller that is doing manual async will be given the *actual* result,
    // or a promise that resolves to it.
    //
    // TODO(breaking): remove once manually specified async is removed
    //
    // There are a few cases:
    // 1. sync function with async types (e.g. `f: func() -> stream<u32>`)
    // 2. async function with async types (e.g. `f: async func() -> stream<u32>`)
    // 3. async function with sync types (e.g. `f: async func() -> list<u32>`)
    // 4. sync function with non-async types (e.g. `f: func() -> list<u32>`)
    //
    // This hack *only* applies to 4 -- the case where an async JS host function
    // is supplied to a Wasm export which does *not* need to do any async abi
    // lifting/lowering (async ABI did not exist when JSPI integratiton was
    // initially merged to enable asynchronously returning values from the host)
    //
    // The host is called now rather than in a microtask, so that a host which
    // answers synchronously is answered synchronously: a task that cannot block
    // (e.g. a resource destructor) traps on a promise.
    if (!isAsync && !funcTypeIsAsync && isManualAsync) {
      _debugLog('[_lowerImportBackwardsCompat()] calling lowered import', { importFn, params });
      if (createdTask) { createdTask.enterSync(); }
      try {
        const res = importFn(...params);
        const isPromise = res !== null &&
        (typeof res === 'object' || typeof res === 'function') &&
        typeof res.then === 'function';
        // Without a current task the call cannot block, and its caller
        // traps on a promise, so a task created for it ends now.
        if (createdTask) { createdTask.resolve([isPromise ? undefined : res]); }
        if (!isPromise) { return subtask.getResult(); }
        return Promise.resolve(res).then(() => subtask.getResult());
      } catch (err) {
        if (createdTask) { createdTask.reject(err); }
        throw err;
      } finally {
        // Resolution delivers the result; exit retires the implicit
        // thread and removes the task from the component's registry.
        if (createdTask) { createdTask.exit(); }
      }
    }
    
    queueMicrotask(async () => {
      try {
        _debugLog('[_lowerImportBackwardsCompat()] calling lowered import', { importFn, params });
        if (createdTask) { await createdTask.enter(); }
        
        const asyncRes = await importFn(...params);
        if (createdTask) { createdTask.resolve([asyncRes]); }
      } catch (err) {
        _debugLog("[_lowerImportBackwardsCompat()] import fn error:", err);
        task.setErrored(err);
        task.reject(err);
      }
    });
    
    _debugLog('[_lowerImportBackwardsCompat()] async-lowered import return', {
      fnName: importFn.fnName,
      componentIdx,
      subtaskID: subtask.id(),
      waitableRep: subtask.waitableRep(),
      subtaskState,
      packedResult: Number(subtask.waitableRep()) << 4 | subtaskState,
    });
    
    return Number(subtask.ensureHandle()) << 4 | subtaskState;
  }
  
  const CURRENT_TASK_MAY_BLOCK= typeof WebAssembly !== 'undefined' ? new WebAssembly.Global({ value: 'i32', mutable: true }, 0) : false;
  
  
  function _liftFlatU8(ctx) {
    _debugLog('[_liftFlatU8()] args', { ctx });
    let val;
    
    if (ctx.useDirectParams) {
      if (ctx.params.length === 0) { throw new Error('expected at least a single i32 argument'); }
      val = ctx.params[0];
      ctx.params = ctx.params.slice(1);
      return [val, ctx];
    }
    
    if (ctx.storageLen !== undefined && ctx.storageLen < 1) {
      throw new Error(`insufficient storage ([${ctx.storageLen}] bytes) for lift (u8 requires 1 byte)`);
    }
    
    val = new DataView(ctx.memory.buffer).getUint8(ctx.storagePtr, true);
    
    ctx.storagePtr += 1;
    if (ctx.storageLen !== undefined) { ctx.storageLen -= 1; }
    
    return [val, ctx];
  }
  
  
  function _liftFlatU16(ctx) {
    _debugLog('[_liftFlatU16()] args', { ctx });
    let val;
    
    if (ctx.useDirectParams) {
      if (ctx.params.length === 0) { throw new Error('expected at least a single i32 argument'); }
      val = ctx.params[0];
      ctx.params = ctx.params.slice(1);
      return [val, ctx];
    }
    
    if (ctx.storageLen !== undefined && ctx.storageLen < 2) {
      throw new Error(`insufficient storage ([${ctx.storageLen}] bytes) for lift (u16 requires 2 bytes)`);
    }
    
    val = new DataView(ctx.memory.buffer).getUint16(ctx.storagePtr, true);
    
    ctx.storagePtr += 2;
    if (ctx.storageLen !== undefined) { ctx.storageLen -= 2; }
    
    const rem = ctx.storagePtr % 2;
    if (rem !== 0) { ctx.storagePtr += (2 - rem); }
    
    return [val, ctx];
  }
  
  
  function _liftFlatU32(ctx) {
    _debugLog('[_liftFlatU32()] args', { ctx });
    let val;
    
    if (ctx.useDirectParams) {
      if (ctx.params.length === 0) { throw new Error('expected at least a single i34 argument'); }
      // core i32 values arrive as signed numbers
      val = ctx.params[0] >>> 0;
      ctx.params = ctx.params.slice(1);
      return [val, ctx];
    }
    
    if (ctx.storageLen !== undefined && ctx.storageLen < 4) {
      throw new Error(`insufficient storage ([${ctx.storageLen}] bytes) for lift (u32 requires 4 bytes)`);
    }
    val = new DataView(ctx.memory.buffer).getUint32(ctx.storagePtr, true);
    ctx.storagePtr += 4;
    if (ctx.storageLen !== undefined) { ctx.storageLen -= 4; }
    
    return [val, ctx];
  }
  
  
  function _liftFlatU64(ctx) {
    _debugLog('[_liftFlatU64()] args', { ctx });
    let val;
    
    if (ctx.useDirectParams) {
      if (ctx.params.length === 0) { throw new Error('expected at least one single i64 argument'); }
      if (typeof ctx.params[0] !== 'bigint') { throw new Error('expected bigint'); }
      // core i64 values arrive as signed BigInts
      val = BigInt.asUintN(64, ctx.params[0]);
      ctx.params = ctx.params.slice(1);
      return [val, ctx];
    }
    
    if (ctx.storageLen !== undefined && ctx.storageLen < 8) {
      throw new Error(`insufficient storage ([${ctx.storageLen}] bytes) for lift (u64 requires 8 bytes)`);
    }
    
    val = new DataView(ctx.memory.buffer).getBigUint64(ctx.storagePtr, true);
    ctx.storagePtr += 8;
    if (ctx.storageLen !== undefined) { ctx.storageLen -= 8; }
    
    return [val, ctx];
  }
  
  
  const _liftFlatVariantScratch = new DataView(new ArrayBuffer(8));
  
  function _liftFlatVariant(meta) {
    const {
      caseMetas,
      variantSize32,
      variantAlign32,
      variantPayloadOffset32,
      variantFlatCount,
      variantPayloadFlatTypes,
      isEnum,
    } = meta;
    
    return function _liftFlatVariantInner(ctx) {
      _debugLog('[_liftFlatVariant()] args', { ctx });
      const origUseParams = ctx.useDirectParams;
      
      let caseIdx;
      let liftRes;
      const originalPtr = ctx.storagePtr;
      const numCases =  caseMetas.length;
      if (caseMetas.length < 256) {
        liftRes = _liftFlatU8(ctx);
      } else if (numCases >= 256 && numCases < 65536) {
        liftRes = _liftFlatU16(ctx);
      } else if (numCases >= 65536 && numCases < 4_294_967_296) {
        liftRes = _liftFlatU32(ctx);
      } else {
        throw new Error(`unsupported number of variant cases [${numCases}]`);
      }
      caseIdx = liftRes[0];
      ctx = liftRes[1];
      
      const [
      tag,
      liftFn,
      caseSize32,
      caseAlign32,
      caseFlatCount,
      caseFlatTypes,
      ] = caseMetas[caseIdx];
      
      if (variantPayloadOffset32 === undefined) {
        throw new Error('unexpectedly missing payload offset');
      }
      
      if (originalPtr !== undefined) {
        ctx.storagePtr = originalPtr + variantPayloadOffset32;
      }
      
      let val;
      if (liftFn === null) {
        val = { tag };
        // NOTE: here we need to move past the entire object in memory
        // despite moving to the payload which we now know is missing/unnecessary
        if (originalPtr !== undefined) {
          ctx.storagePtr = originalPtr + variantSize32;
        }
      } else {
        // When lifting from direct params, the payload arrives as the
        // *join* of all case flat representations: each slot whose
        // joined core type differs from the selected case's core type
        // must be reinterpreted before the payload lift
        // (see CanonicalABI `lift_flat_variant`)
        if (ctx.useDirectParams) {
          if (!variantPayloadFlatTypes || !caseFlatTypes) {
            throw new Error('missing variant flat type metadata during direct-param lift');
          }
          const scratch = _liftFlatVariantScratch;
          for (let i = 0; i < caseFlatTypes.length; i++) {
            const have = variantPayloadFlatTypes[i];
            const want = caseFlatTypes[i];
            if (have === want) { continue; }
            const val = ctx.params[i];
            if (have === 'i64' && want === 'i32') {
              ctx.params[i] = Number(BigInt.asIntN(32, val));
            } else if (have === 'i64' && want === 'f32') {
              scratch.setInt32(0, Number(BigInt.asIntN(32, val)), true);
              ctx.params[i] = scratch.getFloat32(0, true);
            } else if (have === 'i64' && want === 'f64') {
              scratch.setBigInt64(0, val, true);
              ctx.params[i] = scratch.getFloat64(0, true);
            } else if (have === 'i32' && want === 'f32') {
              scratch.setInt32(0, val, true);
              ctx.params[i] = scratch.getFloat32(0, true);
            } else {
              throw new Error(`invalid variant payload coercion [${have}] -> [${want}]`);
            }
          }
        }
        
        const [newVal, newCtx] = liftFn(ctx);
        val = { tag, val: newVal };
        ctx = newCtx;
      }
      
      if (origUseParams) {
        if (variantFlatCount === undefined || variantFlatCount === null) {
          _debugLog('[_liftFlatVariant()] variant with unknown flat count', { ctx, meta });
          throw new Error('cannot lift variant with unknown flat count');
        }
        if (caseFlatCount === undefined || caseFlatCount === null) {
          _debugLog('[_liftFlatVariant()] case with unknown flat count', { ctx, meta, case: meta.caseMetas[caseIdx] });
          throw new Error('cannot lift case with unknown flat count');
        }
        // NOTE: enums can be tightly packed and do not have a descriminant
        const remainingPayloadParams = variantFlatCount - caseFlatCount - (isEnum ? 0 : 1);
        if (remainingPayloadParams < 0) {
          throw new Error(`invalid variant flat count metadata`);
        }
        if (ctx.params.length < remainingPayloadParams) {
          throw new Error(`expected at least [${remainingPayloadParams}] remaining variant payload params, but got [${ctx.params.length}]`);
        }
        ctx.params = ctx.params.slice(remainingPayloadParams);
      }
      
      if (ctx.storagePtr !== undefined) {
        const rem = ctx.storagePtr % variantAlign32;
        if (rem !== 0) { ctx.storagePtr += variantAlign32 - rem; }
      }
      
      return [val, ctx];
    }
  }
  
  function _liftFlatList(meta) {
    const { elemLiftFn, elemSize32, elemAlign32, knownLen, typedArray } = meta;
    
    const listValue =
    typedArray === undefined
    ? values => values
    : values => new typedArray(values);
    
    const readValuesAndReset = (ctx, originalPtr, originalLen, dataPtr, len) => {
      if (
      dataPtr < 0 || len < 0 ||
      (elemSize32 !== 0 && len > Math.floor(((1 << 28) - 1) / elemSize32)) ||
      dataPtr > ctx.memory.buffer.byteLength ||
      (elemSize32 !== 0 && len > Math.floor((ctx.memory.buffer.byteLength - dataPtr) / elemSize32))
      ) {
        throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
      }
      if (dataPtr % elemAlign32 !== 0) {
        throw new TypeError(`list pointer [${dataPtr}] is not aligned to ${elemAlign32}`);
      }
      ctx.storagePtr = dataPtr;
      const val = [];
      for (var i = 0; i < len; i++) {
        const elemPtr = dataPtr + i * elemSize32;
        ctx.storagePtr = elemPtr;
        const [res, nextCtx] = elemLiftFn(ctx);
        val.push(res);
        ctx = nextCtx;
        
        ctx.storagePtr = Math.max(ctx.storagePtr, elemPtr + elemSize32);
      }
      if (originalPtr !== null) { ctx.storagePtr = originalPtr; }
      if (originalLen !== null) { ctx.storageLen = originalLen; }
      return [listValue(val), ctx];
    };
    
    return function _liftFlatListInner(ctx) {
      _debugLog('[_liftFlatList()] args', { ctx });
      
      let liftResults;
      if (knownLen !== undefined) { // list with known length
      if (ctx.useDirectParams) {
        _debugLog('memory unexpectedly missing while lifting unknown length list', { ctx });
        liftResults = [listValue(ctx.params.slice(0, knownLen)), ctx];
        ctx.params = ctx.params.slice(knownLen);
      } else { // indirect params
      if (ctx.memory === null) {
        _debugLog('memory unexpectedly missing while lifting known length list', { knownLen, ctx });
        throw new Error(`memory missing while lifting known length (${knownLen}) list`);
      }
      
      const originalLen = ctx.storageLen;
      const originalPtr = ctx.storagePtr;
      
      ctx.storageLen = knownLen * elemSize32;
      liftResults = readValuesAndReset(ctx, null, originalLen, ctx.storagePtr, knownLen);
    }
    
  } else { // unknown length list
  
  if (ctx.useDirectParams) {
    // unknown length list ptr w/ direct params
    const dataPtr = ctx.params[0] >>> 0;
    const len = ctx.params[1];
    ctx.params = ctx.params.slice(2);
    
    ctx.useDirectParams = false;
    const originalPtr = ctx.storagePtr;
    const originalLen = ctx.storageLen;
    ctx.storageLen = len * elemSize32;
    
    liftResults = readValuesAndReset(ctx, originalPtr, originalLen, dataPtr, len);
    
    ctx.useDirectParams = true;
  } else {
    // unknown length list ptr w/ in-memory params
    const originalLen = ctx.storageLen;
    ctx.storageLen = 8;
    
    const dataPtrLiftRes = _liftFlatU32(ctx);
    const dataPtr = dataPtrLiftRes[0];
    ctx = dataPtrLiftRes[1];
    
    const lenLiftRes = _liftFlatU32(ctx);
    const len = lenLiftRes[0];
    ctx = lenLiftRes[1];
    
    const originalPtr = ctx.storagePtr;
    ctx.storagePtr = dataPtr;
    
    ctx.storageLen = len * elemSize32;
    liftResults = readValuesAndReset(ctx, originalPtr, originalLen, dataPtr, len);
  }
}

return liftResults;
}
}

function _liftFlatResult(meta) {
  const f = _liftFlatVariant(meta);
  return function _liftFlatResultInner(ctx) {
    _debugLog('[_liftFlatResult()] args', { ctx });
    const res = f(ctx);
    if (!('val' in res[0])) { res[0].val = undefined; }
    return res;
  }
}

function _liftFlatBorrow(componentTableIdx, size, memory, vals, storagePtr, storageLen) {
  _debugLog('[_liftFlatBorrow()] args', { size, memory, vals, storagePtr, storageLen });
  throw new Error('flat lift for borrowed resources is not supported!');
}


function _lowerFlatU8(ctx) {
  _debugLog('[_lowerFlatU8()] args', ctx);
  
  if (ctx.vals.length !== 1) {
    throw new Error(`unexpected number [${ctx.vals.length}] of vals (expected 1)`);
  }
  
  
  
  if (!ctx.memory) { throw new Error("missing memory for lower"); }
  new DataView(ctx.memory.buffer).setUint8(ctx.storagePtr, ctx.vals[0]);
  
  ctx.storagePtr += 1;
}

function _lowerFlatU16(ctx) {
  _debugLog('[_lowerFlatU16()] args', { ctx });
  
  if (!ctx.memory) { throw new Error("missing memory for lower"); }
  if (ctx.vals.length !== 1) {
    throw new Error(`unexpected number [${ctx.vals.length}] of vals (expected 1)`);
  }
  
  const rem = ctx.storagePtr % 2;
  if (rem !== 0) { ctx.storagePtr += (2 - rem); }
  
  
  new DataView(ctx.memory.buffer).setUint16(ctx.storagePtr, ctx.vals[0], true);
  
  ctx.storagePtr += 2;
}

function _lowerFlatU32(ctx) {
  _debugLog('[_lowerFlatU32()] args', { ctx });
  
  if (ctx.vals.length !== 1) {
    throw new Error(`expected single value to lower, got [${ctx.vals.length}]`);
  }
  
  const rem = ctx.storagePtr % 4;
  if (rem !== 0) { ctx.storagePtr += (4 - rem); }
  
  
  new DataView(ctx.memory.buffer).setUint32(ctx.storagePtr, ctx.vals[0], true);
  
  ctx.storagePtr += 4;
}

function _lowerFlatU64(ctx) {
  _debugLog('[_lowerFlatU64()] args', { ctx });
  
  if (ctx.vals.length !== 1) { throw new Error('unexpected number of vals'); }
  
  const rem = ctx.storagePtr % 8;
  if (rem !== 0) { ctx.storagePtr += (8 - rem); }
  
  
  new DataView(ctx.memory.buffer).setBigUint64(ctx.storagePtr, ctx.vals[0], true);
  
  ctx.storagePtr += 8;
}

function _lowerFlatStringUTF8(ctx) {
  _debugLog('[_lowerFlatStringUTF8()] args', ctx);
  if (!ctx.realloc) { throw new Error('missing realloc during flat string lower'); }
  
  const { ptr, len } = _utf8AllocateAndEncode(ctx.vals[0], ctx.realloc, ctx.memory);
  
  const view = new DataView(ctx.memory.buffer);
  view.setUint32(ctx.storagePtr, ptr, true);
  view.setUint32(ctx.storagePtr + 4, len, true);
  
  ctx.storagePtr += 8;
}

function _lowerFlatStringUTF16(ctx) {
  _debugLog('[_lowerFlatStringUTF16()] args', { ctx });
  if (!ctx.realloc) { throw new Error('missing realloc during flat string lower'); }
  
  const { ptr, len } = _utf16AllocateAndEncode(ctx.vals[0], ctx.realloc, ctx.memory);
  
  const view = new DataView(ctx.memory.buffer);
  view.setUint32(ctx.storagePtr, ptr, true);
  view.setUint32(ctx.storagePtr + 4, len, true);
  
  ctx.storagePtr += 8;
}

function _lowerFlatStringAny(ctx) {
  switch (ctx.stringEncoding) {
    case 'utf8':
    return _lowerFlatStringUTF8(ctx);
    case 'utf16':
    return _lowerFlatStringUTF16(ctx);
    default:
    throw new Error(`missing/unrecognized/unsupported string encoding [${ctx.stringEncoding}]`);
  }
}

function _lowerFlatVariant(meta) {
  const { variantSize32, variantAlign32, variantPayloadOffset32, caseMetas } = meta;
  
  let caseLookup = {};
  for (const [idx, meta] of caseMetas.entries()) {
    let tag = meta[0];
    caseLookup[tag] = { discriminant: idx, meta };
  }
  
  return function _lowerFlatVariantInner(ctx) {
    _debugLog('[_lowerFlatVariant()] args', { ctx });
    
    const { tag, val } = ctx.vals[0];
    const variantCase = caseLookup[tag];
    if (!variantCase) {
      throw new Error(`missing tag [${tag}] (valid tags: ${Object.keys(caseLookup)})`);
    }
    
    const [ _tag, lowerFn, caseSize32, caseAlign32, caseFlatCount ] = variantCase.meta;
    
    const originalPtr = ctx.storagePtr;
    ctx.vals = [variantCase.discriminant];
    let discLowerRes;
    if (caseMetas.length < 256) {
      discLowerRes = _lowerFlatU8(ctx);
    } else if (caseMetas.length >= 256 && caseMetas.length < 65536) {
      discLowerRes = _lowerFlatU16(ctx);
    } else if (caseMetas.length >= 65536 && caseMetas.length < 4_294_967_296) {
      discLowerRes = _lowerFlatU32(ctx);
    } else {
      throw new Error(`unsupported number of cases [${caseMetas.length}]`);
    }
    
    const payloadOffsetPtr = originalPtr + variantPayloadOffset32;
    ctx.storagePtr = payloadOffsetPtr;
    ctx.vals = [val];
    if (lowerFn) { lowerFn(ctx); }
    
    ctx.storagePtr = Math.max(ctx.storagePtr, originalPtr + variantSize32);
    
    const rem = ctx.storagePtr % variantAlign32;
    if (rem !== 0) { ctx.storagePtr += variantAlign32 - rem; }
  }
}

function _lowerFlatList(meta) {
  const {
    elemLowerFn,
    knownLen,
    size32,
    align32,
    elemSize32,
    elemAlign32,
  } = meta;
  
  if (!elemLowerFn) { throw new TypeError("missing/invalid element lower fn for list"); }
  
  return function _lowerFlatListInner(ctx) {
    _debugLog('[_lowerFlatList()] args', { ctx });
    
    if (ctx.useDirectParams) {
      if (ctx.params.length < 2) { throw new Error('insufficient params left to lower list'); }
      const storagePtr = ctx.params[0] >>> 0;
      const elemCount = ctx.params[1];
      ctx.params = ctx.params.slice(2);
      
      const list = ctx.vals[0];
      if (!list) { throw new Error("missing direct param value"); }
      
      const lowerCtx = {
        storagePtr,
        memory: ctx.memory,
        stringEncoding: ctx.stringEncoding,
      };
      for (let idx = 0; idx < list.length; idx++) {
        const elemPtr = storagePtr + idx * elemSize32;
        lowerCtx.storagePtr = elemPtr;
        lowerCtx.vals = list.slice(idx, idx+1);
        elemLowerFn(lowerCtx);
        lowerCtx.storagePtr = Math.max(lowerCtx.storagePtr, elemPtr + elemSize32);
      }
      ctx.storagePtr = lowerCtx.storagePtr;
      
      // TODO: implement parma-only known-length processing
      
      return;
    }
    
    // TODO(fix): is it possible to get a vals that are a addr and length here from
    // a component lower?
    
    const elems = ctx.vals[0];
    if (knownLen === undefined) {
      // unknown length
      if (!ctx.realloc) { throw new Error('missing realloc during flat string lower'); }
      const dataPtr = ctx.realloc(0, 0, elemAlign32, elemSize32 * elems.length);
      
      ctx.vals[0] = dataPtr;
      _lowerFlatU32(ctx);
      
      ctx.vals[0] = elems.length;
      _lowerFlatU32(ctx);
      
      const origPtr = ctx.storagePtr;
      ctx.storagePtr = dataPtr;
      
      for (const [idx, elem] of elems.entries()) {
        const elemPtr = dataPtr + idx * elemSize32;
        ctx.storagePtr = elemPtr;
        ctx.vals = [elem];
        elemLowerFn(ctx);
        ctx.storagePtr = Math.max(ctx.storagePtr, elemPtr + elemSize32);
      }
      
      ctx.storagePtr = origPtr;
      
    } else {
      // known length
      
      if (elems.length !== knownLen) {
        throw new TypeError(`invalid list input of length [${elems.length}], must be length [${knownLen}]`);
      }
      
      const originalPtr = ctx.storagePtr;
      for (const [idx, elem] of elems.entries()) {
        const elemPtr = originalPtr + idx * elemSize32;
        ctx.storagePtr = elemPtr;
        ctx.vals = [elem];
        elemLowerFn(ctx);
        ctx.storagePtr = Math.max(ctx.storagePtr, elemPtr + elemSize32);
      }
    }
    
    // TODO(fix): special case for u8/u16/etc, we can do a direct copy
    
    const totalSizeBytes = elems.length * size32;
    if (ctx.storageLen !== undefined && totalSizeBytes > ctx.storageLen) {
      throw new Error('not enough storage remaining for list flat lower');
    }
  }
}

function _lowerFlatTuple(meta) {
  const { elemLowerMetas, size32: tupleSize32, align32: tupleAlign32 } = meta;
  return function _lowerFlatTupleInner(ctx) {
    _debugLog('[_lowerFlatTuple()] args', { ctx });
    const originalPtr = ctx.storagePtr;
    const tuple = ctx.vals[0];
    for (const [idx, [ lowerFn, size32, align32 ]]  of elemLowerMetas.entries()) {
      const rem = ctx.storagePtr % align32;
      if (rem !== 0) { ctx.storagePtr += align32 - rem; }
      
      const elemPtr = ctx.storagePtr;
      ctx.vals = [tuple[idx]];
      lowerFn(ctx);
      ctx.storagePtr = Math.max(ctx.storagePtr, elemPtr + size32);
    }
    
    ctx.storagePtr = Math.max(ctx.storagePtr, originalPtr + tupleSize32);
    
    const rem = ctx.storagePtr % tupleAlign32;
    if (rem !== 0) {
      ctx.storagePtr += tupleAlign32 - rem;
    }
  }
}

function _lowerFlatOption(meta) {
  const { payloadMaybeNull } = meta;
  const f = _lowerFlatVariant(meta);
  return function _lowerFlatOptionInner(ctx) {
    _debugLog('[_lowerFlatOption()] args', { ctx });
    
    const v = ctx.vals[0];
    if (v === null || v === undefined) {
      ctx.vals[0] = { tag: 'none' };
    } else if (payloadMaybeNull) {
      const isNotOptionObject = typeof v !== 'object'
      || Object.keys(v).length !== 2
      || !('tag' in v)
      || !(v.tag === 'some' || v.tag === 'none')
      || !('val' in v);
      if (isNotOptionObject) {
        ctx.vals[0] = { tag: 'some', val: v };
      }
    } else {
      ctx.vals[0] = { tag: 'some', val: v };
    }
    
    f(ctx);
  }
}

function _lowerFlatResult(meta) {
  const f = _lowerFlatVariant(meta);
  return function _lowerFlatResultInner(ctx) {
    _debugLog('[_lowerFlatResult()] args', { ctx });
    
    const v = ctx.vals[0];
    const isNotResultObject = typeof v !== 'object'
    || Object.keys(v).length !== 2
    || !('tag' in v)
    || !('ok' === v.tag || 'err' === v.tag)
    || !('val' in v);
    if (isNotResultObject) {
      ctx.vals[0] = { tag: 'ok', val: v };
    }
    
    f(ctx);
  };
}

function _lowerFlatOwn(meta) {
  const { lowerFn, componentIdx, tableIdx } = meta;
  
  return function _lowerFlatOwnInner(ctx) {
    _debugLog('[_lowerFlatOwn()] args', { ctx });
    const { createFn } = ctx;
    
    if (ctx.componentIdx !== componentIdx) {
      throw new Error(`component index mismatch (expected [${componentIdx}], lift called from [${ctx.componentIdx}])`);
    }
    
    const obj = ctx.vals[0];
    if (obj === undefined || obj === null) { throw new Error('missing resource'); }
    const handle = ctx.lowerResource
    ? ctx.lowerResource(obj, tableIdx)
    : lowerFn(obj);
    
    ctx.vals[0] = handle;
    _lowerFlatU32(ctx);
  };
}

function _trackHostOperation(operation) {
  const result = operation();
  if (result === null ||
  (typeof result !== 'object' && typeof result !== 'function') ||
  typeof result.then !== 'function') {
    return result;
  }
  
  STORE_ASYNC_STATE.pendingHostOperations++;
  const tracked = Promise.resolve(result).finally(() => {
    STORE_ASYNC_STATE.pendingHostOperations--;
    if (STORE_ASYNC_STATE.pendingHostOperations < 0) {
      throw new Error('negative pending host operation count');
    }
    for (const state of ASYNC_STATE.values()) { state.runTickLoop(); }
    _checkForDeadlock();
  });
  
  // Forward disposal to the host's value, so it is notified if a guest
  // discards the value (e.g. a future) produced from this operation
  for (const sym of [Symbol.asyncDispose, symbolDispose]) {
    if (typeof sym === 'symbol' && typeof result[sym] === 'function') {
      tracked[sym] = () => result[sym]();
    }
  }
  
  return tracked;
}

function _guardMayLeave(componentIdx, fn) {
  return function (...args) {
    _checkMayLeave(componentIdx);
    return fn.apply(this, args);
  };
}

function _guardTrap(componentIdx, fn, convertsRangeErrors = false) {
  return function (...args) {
    try {
      return fn.apply(this, args);
    } catch (err) {
      throw _recordTrap(componentIdx, err, convertsRangeErrors);
    }
  };
}

const base64Compile = str => WebAssembly.compile(
typeof Buffer !== 'undefined'
? Buffer.from(str, 'base64')
: Uint8Array.from(atob(str), b => b.charCodeAt(0))
);


function clampGuest(i, min, max) {
  if (i < min || i > max) {
    throw new TypeError(`must be between ${min} and ${max}`);
  }
  return i;
}


const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
let _fs;
async function fetchCompile (url) {
  if (isNode) {
    _fs = _fs || await import('node:fs/promises');
    return WebAssembly.compile(await _fs.readFile(url));
  }
  return fetch(url).then(WebAssembly.compileStreaming);
}

const symbolCabiDispose = Symbol.for('cabiDispose');

const symbolRscHandle = Symbol('handle');

const symbolRscRep = Symbol.for('cabiRep');

const HANDLE_TABLES= [];


function finalizationRegistryCreate (unregister) {
  if (typeof FinalizationRegistry === 'undefined') {
    return { unregister () {} };
  }
  return new FinalizationRegistry(unregister);
}

class ComponentError extends Error {
  constructor (value) {
    const enumerable = typeof value !== 'string';
    super(enumerable ? `${String(value)} (see error.payload)` : value);
    Object.defineProperty(this, 'payload', { value, enumerable });
  }
}

const hasOwnProperty = Object.prototype.hasOwnProperty;

function getErrorPayload(e) {
  if (e && hasOwnProperty.call(e, 'payload')) return e.payload;
  if (e instanceof Error) throw e;
  return e;
}

function throwInvalidBool() {
  throw new TypeError('invalid variant discriminant for bool');
}

const instantiateCore = WebAssembly.instantiate;

function _suspendingImport(componentIdx, fn, syncOnly = false, switchesTask = false, convertsRangeErrors = true, callsHost = false) {
  return function (...args) {
    _checkMayLeave(componentIdx);
    const saved = CURRENT_TASK_META[componentIdx] ?? null;
    
    const savedThread = saved
    ? getCurrentThread(saved.componentIdx, saved.threadID, saved.taskID)
    : null;
    const mayBlock = savedThread
    ? (savedThread?.task.mayBlock() ?? (CURRENT_TASK_MAY_BLOCK.value !== 0))
    : false;
    if (!saved && !mayBlock && !callsHost) {
      throw new WebAssemblyRuntimeError('cannot block a synchronous task before returning');
    }
    
    if (syncOnly || !mayBlock) {
      let result;
      try {
        result = fn.apply(null, args);
      } catch (err) {
        CURRENT_TASK_META[componentIdx] = saved;
        if (!switchesTask) { CURRENT_TASK_META.current = saved; }
        // A trap is recorded before it propagates: nothing else in
        // the store may run after it, not even a queued call.
        throw _recordTrap(componentIdx, err, convertsRangeErrors);
      }
      
      CURRENT_TASK_META[componentIdx] = saved;
      if (!switchesTask) { CURRENT_TASK_META.current = saved; }
      
      if (result !== null &&
      (typeof result === 'object' || typeof result === 'function') &&
      typeof result.then === 'function') {
        // The helper may already have returned a rejected promise.
        // Mark it handled before replacing it with the canonical
        // synchronous-task trap.
        Promise.resolve(result).catch(() => {});
        throw new WebAssemblyRuntimeError('cannot block a synchronous task before returning');
      }
      return result;
    }
    
    return (async () => {
      try {
        const result = await fn.apply(null, args);
        // The instance trapped while this stack was suspended: it
        // must not resume into guest code (Canonical ABI).
        getOrCreateAsyncState(componentIdx).throwIfInterrupted();
        return result;
      } catch (err) {
        throw _recordTrap(componentIdx, err, convertsRangeErrors);
      } finally {
        CURRENT_TASK_META[componentIdx] = saved;
        if (!switchesTask) { CURRENT_TASK_META.current = saved; }
      }
    })();
  };
}


let exports0;

const _trampoline8 = function(arg0) {
  let variant0;
  switch (arg0) {
    case 0: {
      variant0= {
        tag: 'ok',
        val: undefined
      };
      break;
    }
    case 1: {
      variant0= {
        tag: 'err',
        val: undefined
      };
      break;
    }
    default: {
      throw new TypeError('invalid variant discriminant for expected');
    }
  }
  _debugLog('[iface="wasi:cli/exit@0.2.9", function="exit"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'exit',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => exit(variant0)),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  _debugLog('[iface="wasi:cli/exit@0.2.9", function="exit"][Instruction::Return]', {
    funcName: 'exit',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline8.fnName = 'wasi:cli/exit@0.2.9#exit';

const handleTable0 = [T_FLAG, 0];
handleTable0._createdReps = new Set();
handleTable0._componentIdx = 0;


const captureTable0= new Map();
let captureCnt0= 0;

HANDLE_TABLES[0] = handleTable0;

const _trampoline9 = function(arg0) {
  var handle1 = arg0;
  
  var rep2 = handleTable0[(handle1 << 1) + 1] % T_OWN;
  var rsc0 = captureTable0.get(rep2);
  if (!rsc0) {
    rsc0 = Object.create(Pollable.prototype);
    Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
    Object.defineProperty(rsc0, symbolRscRep, { writable: true, value: rep2});
  }
  
  curResourceBorrows.push(rsc0);
  _debugLog('[iface="wasi:io/poll@0.2.9", function="[method]pollable.block"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'block',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => rsc0.block()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  for (const entry of curResourceBorrows) {
    const rsc = entry.rsc ?? entry;
    if (entry.drop) {
      if (rsc[symbolRscHandle]) {
        entry.drop(rsc[symbolRscHandle]);
      }
    }
    rsc[symbolRscHandle] = undefined;
  }
  curResourceBorrows = [];
  _debugLog('[iface="wasi:io/poll@0.2.9", function="[method]pollable.block"][Instruction::Return]', {
    funcName: '[method]pollable.block',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline9.fnName = 'wasi:io/poll@0.2.9#block';

const handleTable3 = [T_FLAG, 0];
handleTable3._createdReps = new Set();
handleTable3._componentIdx = 0;


const captureTable3= new Map();
let captureCnt3= 0;

HANDLE_TABLES[3] = handleTable3;

const _trampoline10 = function(arg0) {
  var handle1 = arg0;
  
  var rep2 = handleTable3[(handle1 << 1) + 1] % T_OWN;
  var rsc0 = captureTable3.get(rep2);
  if (!rsc0) {
    rsc0 = Object.create(OutputStream.prototype);
    Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
    Object.defineProperty(rsc0, symbolRscRep, { writable: true, value: rep2});
  }
  
  curResourceBorrows.push(rsc0);
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.subscribe"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'subscribe',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => rsc0.subscribe()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  for (const entry of curResourceBorrows) {
    const rsc = entry.rsc ?? entry;
    if (entry.drop) {
      if (rsc[symbolRscHandle]) {
        entry.drop(rsc[symbolRscHandle]);
      }
    }
    rsc[symbolRscHandle] = undefined;
  }
  curResourceBorrows = [];
  
  if (!(ret instanceof Pollable)) {
    throw new TypeError('Resource error: Not a valid \"Pollable\" resource.');
  }
  
  
  var handle3 = ret[symbolRscHandle];
  if (!handle3) {
    const rep = (ret[symbolRscRep] ?? ++captureCnt0) >>> 0;
    captureTable0.set(rep, ret);
    handle3 = rscTableCreateOwn(handleTable0, rep);
  }
  
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.subscribe"][Instruction::Return]', {
    funcName: '[method]output-stream.subscribe',
    paramCount: 1,
    async: false,
    postReturn: false
  });
  task.resolve([handle3]);
  task.exit();
  return handle3;
}
_trampoline10.fnName = 'wasi:io/streams@0.2.9#subscribe';

const handleTable2 = [T_FLAG, 0];
handleTable2._createdReps = new Set();
handleTable2._componentIdx = 0;


const captureTable2= new Map();
let captureCnt2= 0;

HANDLE_TABLES[2] = handleTable2;

const _trampoline11 = function() {
  _debugLog('[iface="wasi:cli/stdin@0.2.9", function="get-stdin"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getStdin',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getStdin()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  
  if (!(ret instanceof InputStream)) {
    throw new TypeError('Resource error: Not a valid \"InputStream\" resource.');
  }
  
  
  var handle0 = ret[symbolRscHandle];
  if (!handle0) {
    const rep = (ret[symbolRscRep] ?? ++captureCnt2) >>> 0;
    captureTable2.set(rep, ret);
    handle0 = rscTableCreateOwn(handleTable2, rep);
  }
  
  _debugLog('[iface="wasi:cli/stdin@0.2.9", function="get-stdin"][Instruction::Return]', {
    funcName: 'get-stdin',
    paramCount: 1,
    async: false,
    postReturn: false
  });
  task.resolve([handle0]);
  task.exit();
  return handle0;
}
_trampoline11.fnName = 'wasi:cli/stdin@0.2.9#getStdin';

const _trampoline12 = function() {
  _debugLog('[iface="wasi:cli/stdout@0.2.9", function="get-stdout"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getStdout',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getStdout()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  
  if (!(ret instanceof OutputStream)) {
    throw new TypeError('Resource error: Not a valid \"OutputStream\" resource.');
  }
  
  
  var handle0 = ret[symbolRscHandle];
  if (!handle0) {
    const rep = (ret[symbolRscRep] ?? ++captureCnt3) >>> 0;
    captureTable3.set(rep, ret);
    handle0 = rscTableCreateOwn(handleTable3, rep);
  }
  
  _debugLog('[iface="wasi:cli/stdout@0.2.9", function="get-stdout"][Instruction::Return]', {
    funcName: 'get-stdout',
    paramCount: 1,
    async: false,
    postReturn: false
  });
  task.resolve([handle0]);
  task.exit();
  return handle0;
}
_trampoline12.fnName = 'wasi:cli/stdout@0.2.9#getStdout';

const _trampoline13 = function() {
  _debugLog('[iface="wasi:cli/stderr@0.2.9", function="get-stderr"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getStderr',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getStderr()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  
  if (!(ret instanceof OutputStream)) {
    throw new TypeError('Resource error: Not a valid \"OutputStream\" resource.');
  }
  
  
  var handle0 = ret[symbolRscHandle];
  if (!handle0) {
    const rep = (ret[symbolRscRep] ?? ++captureCnt3) >>> 0;
    captureTable3.set(rep, ret);
    handle0 = rscTableCreateOwn(handleTable3, rep);
  }
  
  _debugLog('[iface="wasi:cli/stderr@0.2.9", function="get-stderr"][Instruction::Return]', {
    funcName: 'get-stderr',
    paramCount: 1,
    async: false,
    postReturn: false
  });
  task.resolve([handle0]);
  task.exit();
  return handle0;
}
_trampoline13.fnName = 'wasi:cli/stderr@0.2.9#getStderr';

const _trampoline14 = function(arg0) {
  _debugLog('[iface="wasi:clocks/monotonic-clock@0.2.9", function="subscribe-duration"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'subscribeDuration',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => subscribeDuration(BigInt.asUintN(64, BigInt(arg0)))),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  
  if (!(ret instanceof Pollable)) {
    throw new TypeError('Resource error: Not a valid \"Pollable\" resource.');
  }
  
  
  var handle0 = ret[symbolRscHandle];
  if (!handle0) {
    const rep = (ret[symbolRscRep] ?? ++captureCnt0) >>> 0;
    captureTable0.set(rep, ret);
    handle0 = rscTableCreateOwn(handleTable0, rep);
  }
  
  _debugLog('[iface="wasi:clocks/monotonic-clock@0.2.9", function="subscribe-duration"][Instruction::Return]', {
    funcName: 'subscribe-duration',
    paramCount: 1,
    async: false,
    postReturn: false
  });
  task.resolve([handle0]);
  task.exit();
  return handle0;
}
_trampoline14.fnName = 'wasi:clocks/monotonic-clock@0.2.9#subscribeDuration';
let exports1;
let memory0;
let realloc0;
let realloc0Async;

const _trampoline15 = function(arg0) {
  _debugLog('[iface="wasi:random/insecure-seed@0.2.9", function="insecure-seed"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'insecureSeed',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => insecureSeed()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  var [tuple0_0, tuple0_1] = ret;
  dataView(memory0).setBigInt64(((arg0 >>> 0)) + 0, toUint64(tuple0_0), true);
  dataView(memory0).setBigInt64(((arg0 >>> 0)) + 8, toUint64(tuple0_1), true);
  _debugLog('[iface="wasi:random/insecure-seed@0.2.9", function="insecure-seed"][Instruction::Return]', {
    funcName: 'insecure-seed',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline15.fnName = 'wasi:random/insecure-seed@0.2.9#insecureSeed';

const _trampoline16 = function(arg0, arg1, arg2) {
  var len3 = arg1;
  var base3 = (arg0 >>> 0) >>> 0;
  if (base3 < 0 || len3 < 0 || len3 > 67108863 || base3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - base3) / 4)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
  if (base3 % 4 !== 0) throw new TypeError(`list pointer [${base3}] is not aligned to 4`);
  var result3 = [];
  for (let i = 0; i < len3; i++) {
    const base = base3 + i * 4;
    var handle1 = dataView(memory0).getInt32((base) + 0, true);
    
    var rep2 = handleTable0[(handle1 << 1) + 1] % T_OWN;
    var rsc0 = captureTable0.get(rep2);
    if (!rsc0) {
      rsc0 = Object.create(Pollable.prototype);
      Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
      Object.defineProperty(rsc0, symbolRscRep, { writable: true, value: rep2});
    }
    
    curResourceBorrows.push(rsc0);
    result3.push(rsc0);
  }
  _debugLog('[iface="wasi:io/poll@0.2.9", function="poll"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'poll',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => poll(result3)),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  for (const entry of curResourceBorrows) {
    const rsc = entry.rsc ?? entry;
    if (entry.drop) {
      if (rsc[symbolRscHandle]) {
        entry.drop(rsc[symbolRscHandle]);
      }
    }
    rsc[symbolRscHandle] = undefined;
  }
  curResourceBorrows = [];
  var val4 = ret;
  var len4 = val4.length;
  var ptr4 = ((...args) => {
    const state = getOrCreateAsyncState(0);
    const previousMayLeave = state.mayLeave;
    state.mayLeave = false;
    let result;
    try {
      result = realloc0(...args);
    } catch (err) {
      state.mayLeave = previousMayLeave;
      throw err;
    }
    if (result && typeof result.then === 'function') {
      return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
    }
    state.mayLeave = previousMayLeave;
    return result;
  })(0, 0, 4, len4 * 4);
  
  let valData4;
  const valLenBytes4 = len4 * 4;
  if (Array.isArray(val4)) {
    // Regular array likely containing numbers, write values to memory
    let offset = 0;
    const dv4 = new DataView(memory0.buffer);
    for (const v of val4) {
      _requireValidNumericPrimitive.bind(null, 'u32')(v);
      dv4.setUint32(ptr4+ offset, v, true);
      offset += 4;
    }
  } else {
    // TypedArray / ArrayBuffer-like, direct copy
    valData4 = new Uint8Array(val4.buffer || val4, val4.byteOffset, valLenBytes4);
    const out4 = new Uint8Array(memory0.buffer, ptr4, valLenBytes4);
    out4.set(valData4);
  }
  
  dataView(memory0).setUint32(((arg2 >>> 0)) + 4, len4, true);
  dataView(memory0).setUint32(((arg2 >>> 0)) + 0, ptr4, true);
  _debugLog('[iface="wasi:io/poll@0.2.9", function="poll"][Instruction::Return]', {
    funcName: 'poll',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline16.fnName = 'wasi:io/poll@0.2.9#poll';

const handleTable1 = [T_FLAG, 0];
handleTable1._createdReps = new Set();
handleTable1._componentIdx = 0;


const captureTable1= new Map();
let captureCnt1= 0;

HANDLE_TABLES[1] = handleTable1;

const _trampoline17 = function(arg0, arg1) {
  var handle1 = arg0;
  
  var rep2 = handleTable3[(handle1 << 1) + 1] % T_OWN;
  var rsc0 = captureTable3.get(rep2);
  if (!rsc0) {
    rsc0 = Object.create(OutputStream.prototype);
    Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
    Object.defineProperty(rsc0, symbolRscRep, { writable: true, value: rep2});
  }
  
  curResourceBorrows.push(rsc0);
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.check-write"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'checkWrite',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'result-catch-handler',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  try {
    const hostRet3 = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => rsc0.checkWrite()),
    })
    ;
    ret = hostRet3 !== null && typeof hostRet3 === 'object' && (hostRet3.tag === 'ok' || hostRet3.tag === 'err')
    ? hostRet3
    : { tag: 'ok', val: hostRet3};
  } catch (e) {
    if (getOrCreateAsyncState(0).markTrapped(e)) { throw e; }
    ret = { tag: 'err', val: getErrorPayload(e) };
  }
  
  for (const entry of curResourceBorrows) {
    const rsc = entry.rsc ?? entry;
    if (entry.drop) {
      if (rsc[symbolRscHandle]) {
        entry.drop(rsc[symbolRscHandle]);
      }
    }
    rsc[symbolRscHandle] = undefined;
  }
  curResourceBorrows = [];
  var variant6 = ret;
  switch (variant6.tag) {
    case 'ok': {
      const e = variant6.val;
      dataView(memory0).setInt8(((arg1 >>> 0)) + 0, 0, true);
      dataView(memory0).setBigInt64(((arg1 >>> 0)) + 8, toUint64(e), true);
      
      break;
    }
    case 'err': {
      const e = variant6.val;
      dataView(memory0).setInt8(((arg1 >>> 0)) + 0, 1, true);
      var variant5 = e;
      switch (variant5.tag) {
        case 'last-operation-failed': {
          const e = variant5.val;
          dataView(memory0).setInt8(((arg1 >>> 0)) + 8, 0, true);
          
          if (!(e instanceof Error$1)) {
            throw new TypeError('Resource error: Not a valid \"Error\" resource.');
          }
          
          
          var handle4 = e[symbolRscHandle];
          if (!handle4) {
            const rep = (e[symbolRscRep] ?? ++captureCnt1) >>> 0;
            captureTable1.set(rep, e);
            handle4 = rscTableCreateOwn(handleTable1, rep);
          }
          
          dataView(memory0).setInt32(((arg1 >>> 0)) + 12, handle4, true);
          break;
        }
        case 'closed': {
          dataView(memory0).setInt8(((arg1 >>> 0)) + 8, 1, true);
          break;
        }
        default: {
          throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant5.tag)}\` (received \`${variant5}\`) specified for \`StreamError\``);
        }
      }
      
      break;
    }
    default: {
      _debugLog("ERROR: invalid value (expected result as object with 'tag' member)", { value: variant6, valueType: typeof variant6});
      throw new TypeError('invalid variant specified for result');
    }
  }
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.check-write"][Instruction::Return]', {
    funcName: '[method]output-stream.check-write',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline17.fnName = 'wasi:io/streams@0.2.9#checkWrite';

const _trampoline18 = function(arg0, arg1, arg2, arg3) {
  var handle1 = arg0;
  
  var rep2 = handleTable3[(handle1 << 1) + 1] % T_OWN;
  var rsc0 = captureTable3.get(rep2);
  if (!rsc0) {
    rsc0 = Object.create(OutputStream.prototype);
    Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
    Object.defineProperty(rsc0, symbolRscRep, { writable: true, value: rep2});
  }
  
  curResourceBorrows.push(rsc0);
  var ptr3 = (arg1 >>> 0) >>> 0;
  var len3 = arg2;
  if (ptr3 < 0 || len3 < 0 || len3 > 268435455 || ptr3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - ptr3) / 1)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
  if (ptr3 % 1 !== 0) throw new TypeError(`list pointer [${ptr3}] is not aligned to 1`);
  var result3 = new Uint8Array(memory0.buffer.slice(ptr3, ptr3 + len3 * 1));
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.write"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'write',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'result-catch-handler',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  try {
    const hostRet4 = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => rsc0.write(result3)),
    })
    ;
    ret = hostRet4 !== null && typeof hostRet4 === 'object' && (hostRet4.tag === 'ok' || hostRet4.tag === 'err')
    ? hostRet4
    : { tag: 'ok', val: hostRet4};
  } catch (e) {
    if (getOrCreateAsyncState(0).markTrapped(e)) { throw e; }
    ret = { tag: 'err', val: getErrorPayload(e) };
  }
  
  for (const entry of curResourceBorrows) {
    const rsc = entry.rsc ?? entry;
    if (entry.drop) {
      if (rsc[symbolRscHandle]) {
        entry.drop(rsc[symbolRscHandle]);
      }
    }
    rsc[symbolRscHandle] = undefined;
  }
  curResourceBorrows = [];
  var variant7 = ret;
  switch (variant7.tag) {
    case 'ok': {
      const e = variant7.val;
      dataView(memory0).setInt8(((arg3 >>> 0)) + 0, 0, true);
      
      break;
    }
    case 'err': {
      const e = variant7.val;
      dataView(memory0).setInt8(((arg3 >>> 0)) + 0, 1, true);
      var variant6 = e;
      switch (variant6.tag) {
        case 'last-operation-failed': {
          const e = variant6.val;
          dataView(memory0).setInt8(((arg3 >>> 0)) + 4, 0, true);
          
          if (!(e instanceof Error$1)) {
            throw new TypeError('Resource error: Not a valid \"Error\" resource.');
          }
          
          
          var handle5 = e[symbolRscHandle];
          if (!handle5) {
            const rep = (e[symbolRscRep] ?? ++captureCnt1) >>> 0;
            captureTable1.set(rep, e);
            handle5 = rscTableCreateOwn(handleTable1, rep);
          }
          
          dataView(memory0).setInt32(((arg3 >>> 0)) + 8, handle5, true);
          break;
        }
        case 'closed': {
          dataView(memory0).setInt8(((arg3 >>> 0)) + 4, 1, true);
          break;
        }
        default: {
          throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant6.tag)}\` (received \`${variant6}\`) specified for \`StreamError\``);
        }
      }
      
      break;
    }
    default: {
      _debugLog("ERROR: invalid value (expected result as object with 'tag' member)", { value: variant7, valueType: typeof variant7});
      throw new TypeError('invalid variant specified for result');
    }
  }
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.write"][Instruction::Return]', {
    funcName: '[method]output-stream.write',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline18.fnName = 'wasi:io/streams@0.2.9#write';

const _trampoline19 = function(arg0, arg1) {
  var handle1 = arg0;
  
  var rep2 = handleTable3[(handle1 << 1) + 1] % T_OWN;
  var rsc0 = captureTable3.get(rep2);
  if (!rsc0) {
    rsc0 = Object.create(OutputStream.prototype);
    Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
    Object.defineProperty(rsc0, symbolRscRep, { writable: true, value: rep2});
  }
  
  curResourceBorrows.push(rsc0);
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.blocking-flush"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'blockingFlush',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'result-catch-handler',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  try {
    const hostRet3 = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => rsc0.blockingFlush()),
    })
    ;
    ret = hostRet3 !== null && typeof hostRet3 === 'object' && (hostRet3.tag === 'ok' || hostRet3.tag === 'err')
    ? hostRet3
    : { tag: 'ok', val: hostRet3};
  } catch (e) {
    if (getOrCreateAsyncState(0).markTrapped(e)) { throw e; }
    ret = { tag: 'err', val: getErrorPayload(e) };
  }
  
  for (const entry of curResourceBorrows) {
    const rsc = entry.rsc ?? entry;
    if (entry.drop) {
      if (rsc[symbolRscHandle]) {
        entry.drop(rsc[symbolRscHandle]);
      }
    }
    rsc[symbolRscHandle] = undefined;
  }
  curResourceBorrows = [];
  var variant6 = ret;
  switch (variant6.tag) {
    case 'ok': {
      const e = variant6.val;
      dataView(memory0).setInt8(((arg1 >>> 0)) + 0, 0, true);
      
      break;
    }
    case 'err': {
      const e = variant6.val;
      dataView(memory0).setInt8(((arg1 >>> 0)) + 0, 1, true);
      var variant5 = e;
      switch (variant5.tag) {
        case 'last-operation-failed': {
          const e = variant5.val;
          dataView(memory0).setInt8(((arg1 >>> 0)) + 4, 0, true);
          
          if (!(e instanceof Error$1)) {
            throw new TypeError('Resource error: Not a valid \"Error\" resource.');
          }
          
          
          var handle4 = e[symbolRscHandle];
          if (!handle4) {
            const rep = (e[symbolRscRep] ?? ++captureCnt1) >>> 0;
            captureTable1.set(rep, e);
            handle4 = rscTableCreateOwn(handleTable1, rep);
          }
          
          dataView(memory0).setInt32(((arg1 >>> 0)) + 8, handle4, true);
          break;
        }
        case 'closed': {
          dataView(memory0).setInt8(((arg1 >>> 0)) + 4, 1, true);
          break;
        }
        default: {
          throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant5.tag)}\` (received \`${variant5}\`) specified for \`StreamError\``);
        }
      }
      
      break;
    }
    default: {
      _debugLog("ERROR: invalid value (expected result as object with 'tag' member)", { value: variant6, valueType: typeof variant6});
      throw new TypeError('invalid variant specified for result');
    }
  }
  _debugLog('[iface="wasi:io/streams@0.2.9", function="[method]output-stream.blocking-flush"][Instruction::Return]', {
    funcName: '[method]output-stream.blocking-flush',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline19.fnName = 'wasi:io/streams@0.2.9#blockingFlush';

const _trampoline20 = function(arg0) {
  _debugLog('[iface="wasi:cli/environment@0.2.9", function="get-environment"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getEnvironment',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getEnvironment()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  var vec3 = ret;
  var len3 = vec3.length;
  var result3 = ((...args) => {
    const state = getOrCreateAsyncState(0);
    const previousMayLeave = state.mayLeave;
    state.mayLeave = false;
    let result;
    try {
      result = realloc0(...args);
    } catch (err) {
      state.mayLeave = previousMayLeave;
      throw err;
    }
    if (result && typeof result.then === 'function') {
      return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
    }
    state.mayLeave = previousMayLeave;
    return result;
  })(0, 0, 4, len3 * 16);
  if (result3 < 0 || len3 < 0 || len3 > 16777215 || result3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - result3) / 16)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
  for (let i = 0; i < vec3.length; i++) {
    const e = vec3[i];
    const base = result3 + i * 16;var [tuple0_0, tuple0_1] = e;
    
    var encodeRes = _utf8AllocateAndEncode(tuple0_0, ((...args) => {
      const state = getOrCreateAsyncState(0);
      const previousMayLeave = state.mayLeave;
      state.mayLeave = false;
      let result;
      try {
        result = realloc0(...args);
      } catch (err) {
        state.mayLeave = previousMayLeave;
        throw err;
      }
      if (result && typeof result.then === 'function') {
        return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
      }
      state.mayLeave = previousMayLeave;
      return result;
    }), memory0);
    var ptr1= encodeRes.ptr;
    var len1 = encodeRes.len;
    
    dataView(memory0).setUint32((base) + 4, len1, true);
    dataView(memory0).setUint32((base) + 0, ptr1, true);
    
    var encodeRes = _utf8AllocateAndEncode(tuple0_1, ((...args) => {
      const state = getOrCreateAsyncState(0);
      const previousMayLeave = state.mayLeave;
      state.mayLeave = false;
      let result;
      try {
        result = realloc0(...args);
      } catch (err) {
        state.mayLeave = previousMayLeave;
        throw err;
      }
      if (result && typeof result.then === 'function') {
        return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
      }
      state.mayLeave = previousMayLeave;
      return result;
    }), memory0);
    var ptr2= encodeRes.ptr;
    var len2 = encodeRes.len;
    
    dataView(memory0).setUint32((base) + 12, len2, true);
    dataView(memory0).setUint32((base) + 8, ptr2, true);
  }
  dataView(memory0).setUint32(((arg0 >>> 0)) + 4, len3, true);
  dataView(memory0).setUint32(((arg0 >>> 0)) + 0, result3, true);
  _debugLog('[iface="wasi:cli/environment@0.2.9", function="get-environment"][Instruction::Return]', {
    funcName: 'get-environment',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline20.fnName = 'wasi:cli/environment@0.2.9#getEnvironment';

const handleTable4 = [T_FLAG, 0];
handleTable4._createdReps = new Set();
handleTable4._componentIdx = 0;


const captureTable4= new Map();
let captureCnt4= 0;

HANDLE_TABLES[4] = handleTable4;

const _trampoline21 = function(arg0) {
  _debugLog('[iface="wasi:cli/terminal-stdin@0.2.9", function="get-terminal-stdin"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getTerminalStdin',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getTerminalStdin()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  var variant1 = ret;
  if (variant1 === null || variant1=== undefined) {
    dataView(memory0).setInt8(((arg0 >>> 0)) + 0, 0, true);
  } else {
    const e = variant1;
    dataView(memory0).setInt8(((arg0 >>> 0)) + 0, 1, true);
    
    if (!(e instanceof TerminalInput)) {
      throw new TypeError('Resource error: Not a valid \"TerminalInput\" resource.');
    }
    
    
    var handle0 = e[symbolRscHandle];
    if (!handle0) {
      const rep = (e[symbolRscRep] ?? ++captureCnt4) >>> 0;
      captureTable4.set(rep, e);
      handle0 = rscTableCreateOwn(handleTable4, rep);
    }
    
    dataView(memory0).setInt32(((arg0 >>> 0)) + 4, handle0, true);
  }
  _debugLog('[iface="wasi:cli/terminal-stdin@0.2.9", function="get-terminal-stdin"][Instruction::Return]', {
    funcName: 'get-terminal-stdin',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline21.fnName = 'wasi:cli/terminal-stdin@0.2.9#getTerminalStdin';

const handleTable5 = [T_FLAG, 0];
handleTable5._createdReps = new Set();
handleTable5._componentIdx = 0;


const captureTable5= new Map();
let captureCnt5= 0;

HANDLE_TABLES[5] = handleTable5;

const _trampoline22 = function(arg0) {
  _debugLog('[iface="wasi:cli/terminal-stdout@0.2.9", function="get-terminal-stdout"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getTerminalStdout',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getTerminalStdout()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  var variant1 = ret;
  if (variant1 === null || variant1=== undefined) {
    dataView(memory0).setInt8(((arg0 >>> 0)) + 0, 0, true);
  } else {
    const e = variant1;
    dataView(memory0).setInt8(((arg0 >>> 0)) + 0, 1, true);
    
    if (!(e instanceof TerminalOutput)) {
      throw new TypeError('Resource error: Not a valid \"TerminalOutput\" resource.');
    }
    
    
    var handle0 = e[symbolRscHandle];
    if (!handle0) {
      const rep = (e[symbolRscRep] ?? ++captureCnt5) >>> 0;
      captureTable5.set(rep, e);
      handle0 = rscTableCreateOwn(handleTable5, rep);
    }
    
    dataView(memory0).setInt32(((arg0 >>> 0)) + 4, handle0, true);
  }
  _debugLog('[iface="wasi:cli/terminal-stdout@0.2.9", function="get-terminal-stdout"][Instruction::Return]', {
    funcName: 'get-terminal-stdout',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline22.fnName = 'wasi:cli/terminal-stdout@0.2.9#getTerminalStdout';

const _trampoline23 = function(arg0) {
  _debugLog('[iface="wasi:cli/terminal-stderr@0.2.9", function="get-terminal-stderr"] [Instruction::CallInterface] (sync, @ enter)');
  const hostProvided = true;
  
  let parentTask;
  let task;
  let threadID;
  let subtask;
  
  const createTask = () => {
    ({ task, threadID } = createNewCurrentImplicitThread({
      componentIdx: -1,
      isAsync: false,
      entryFnName: 'getTerminalStderr',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: false,
    }));
  };
  
  taskCreation: {
    parentTask = getCurrentTask(
    0,
    _getGlobalCurrentThreadMeta(0)?.taskID,
    )?.task;
    
    if (!parentTask) {
      createTask();
      break taskCreation;
    }
    
    createTask();
    
    if (hostProvided) {
      subtask = parentTask.getLatestSubtask();
      if (!subtask) {
        throw new Error(`Missing subtask (in parent task [${parentTask.id()}]) for host import, has the import been lowered? (ensure asyncImports are set properly)`);
      }
      task.setParentSubtask(subtask);
    }
  }
  
  const started = task.enterSync();
  let ret;
  
  
  try {
    ret = _withGlobalCurrentThreadMeta({
      componentIdx: task.componentIdx(),
      taskID: task.id(),
      threadID,
      fn: () => _trackHostOperation(() => getTerminalStderr()),
    })
    ;
  } catch (err) {
    
    _debugLog('[Instruction::CallInterface] error during sync call', {
      taskID: task.id(),
      subtaskID: task.getParentSubtask()?.id(),
      err,
    });
    getOrCreateAsyncState(0).markTrapped(err);
    task.setErrored(err);
    task.reject(err);
    task.exit();
    throw err;
    
  }
  
  var variant1 = ret;
  if (variant1 === null || variant1=== undefined) {
    dataView(memory0).setInt8(((arg0 >>> 0)) + 0, 0, true);
  } else {
    const e = variant1;
    dataView(memory0).setInt8(((arg0 >>> 0)) + 0, 1, true);
    
    if (!(e instanceof TerminalOutput)) {
      throw new TypeError('Resource error: Not a valid \"TerminalOutput\" resource.');
    }
    
    
    var handle0 = e[symbolRscHandle];
    if (!handle0) {
      const rep = (e[symbolRscRep] ?? ++captureCnt5) >>> 0;
      captureTable5.set(rep, e);
      handle0 = rscTableCreateOwn(handleTable5, rep);
    }
    
    dataView(memory0).setInt32(((arg0 >>> 0)) + 4, handle0, true);
  }
  _debugLog('[iface="wasi:cli/terminal-stderr@0.2.9", function="get-terminal-stderr"][Instruction::Return]', {
    funcName: 'get-terminal-stderr',
    paramCount: 0,
    async: false,
    postReturn: false
  });
  task.resolve([ret]);
  task.exit();
}
_trampoline23.fnName = 'wasi:cli/terminal-stderr@0.2.9#getTerminalStderr';
let exports2;
let postReturn0;
let postReturn0Async;
let postReturn1;
let postReturn1Async;
let postReturn2;
let postReturn2Async;
let postReturn3;
let postReturn3Async;
let postReturn4;
let postReturn4Async;
let postReturn5;
let postReturn5Async;
let postReturn6;
let postReturn6Async;
let exports1GenerateAst;

function generateAst(arg0) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'exports1GenerateAst',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(20);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        var val0 = arg0;
        var len0 = Array.isArray(val0) ? val0.length : val0.byteLength;
        var ptr0 = ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        })(0, 0, 1, len0 * 1);
        
        let valData0;
        const valLenBytes0 = len0 * 1;
        if (Array.isArray(val0)) {
          // Regular array likely containing numbers, write values to memory
          let offset = 0;
          const dv0 = new DataView(memory0.buffer);
          for (const v of val0) {
            _requireValidNumericPrimitive.bind(null, 'u8')(v);
            dv0.setUint8(ptr0+ offset, v, true);
            offset += 1;
          }
        } else {
          // TypedArray / ArrayBuffer-like, direct copy
          valData0 = new Uint8Array(val0.buffer || val0, val0.byteOffset, valLenBytes0);
          const out0 = new Uint8Array(memory0.buffer, ptr0, valLenBytes0);
          out0.set(valData0);
        }
        
        _debugLog('[iface="generate-ast", function="generate-ast"][Instruction::CallWasm] enter', {
          funcName: 'generate-ast',
          paramCount: 2,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => exports1GenerateAst(ptr0, len0),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant3;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            var ptr1 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len1 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result1 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr1, len1));
            variant3= {
              tag: 'ok',
              val: result1
            };
            break;
          }
          case 1: {
            var ptr2 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len2 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result2 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr2, len2));
            variant3= {
              tag: 'err',
              val: result2
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="generate-ast", function="generate-ast"][Instruction::Return]', {
          funcName: 'generate-ast',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant3;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn0(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
}
let exports1Demangle;

function demangle(arg0) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'exports1Demangle',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'none',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(22);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        var encodeRes = _utf8AllocateAndEncode(arg0, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr0= encodeRes.ptr;
        var len0 = encodeRes.len;
        
        _debugLog('[iface="demangle", function="demangle"][Instruction::CallWasm] enter', {
          funcName: 'demangle',
          paramCount: 2,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => exports1Demangle(ptr0, len0),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant2;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            variant2 = undefined;
            break;
          }
          case 1: {
            var ptr1 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len1 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result1 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr1, len1));
            variant2 = result1;
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for option');
          }
        }
        _debugLog('[iface="demangle", function="demangle"][Instruction::Return]', {
          funcName: 'demangle',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        task.resolve([variant2]);
        const retCopy = variant2;
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn1(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        return retCopy;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
}
let waveFormat;

function format(arg0, arg1) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'waveFormat',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(20);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        var vec16 = arg0;
        var len16 = vec16.length;
        var result16 = ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        })(0, 0, 4, len16 * 20);
        if (result16 < 0 || len16 < 0 || len16 > 13421772 || result16 > memory0.buffer.byteLength || len16 > Math.floor((memory0.buffer.byteLength - result16) / 20)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
        for (let i = 0; i < vec16.length; i++) {
          const e = vec16[i];
          const base = result16 + i * 20;var variant15 = e;
          switch (variant15.tag) {
            case 'bool': {
              dataView(memory0).setInt8((base) + 0, 0, true);
              break;
            }
            case 's8': {
              dataView(memory0).setInt8((base) + 0, 1, true);
              break;
            }
            case 's16': {
              dataView(memory0).setInt8((base) + 0, 2, true);
              break;
            }
            case 's32': {
              dataView(memory0).setInt8((base) + 0, 3, true);
              break;
            }
            case 's64': {
              dataView(memory0).setInt8((base) + 0, 4, true);
              break;
            }
            case 'u8': {
              dataView(memory0).setInt8((base) + 0, 5, true);
              break;
            }
            case 'u16': {
              dataView(memory0).setInt8((base) + 0, 6, true);
              break;
            }
            case 'u32': {
              dataView(memory0).setInt8((base) + 0, 7, true);
              break;
            }
            case 'u64': {
              dataView(memory0).setInt8((base) + 0, 8, true);
              break;
            }
            case 'f32': {
              dataView(memory0).setInt8((base) + 0, 9, true);
              break;
            }
            case 'f64': {
              dataView(memory0).setInt8((base) + 0, 10, true);
              break;
            }
            case 'char': {
              dataView(memory0).setInt8((base) + 0, 11, true);
              break;
            }
            case 'string': {
              dataView(memory0).setInt8((base) + 0, 12, true);
              break;
            }
            case 'list': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 13, true);
              dataView(memory0).setInt32((base) + 4, toUint32(e), true);
              break;
            }
            case 'record': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 14, true);
              var vec2 = e;
              var len2 = vec2.length;
              var result2 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len2 * 12);
              if (result2 < 0 || len2 < 0 || len2 > 22369621 || result2 > memory0.buffer.byteLength || len2 > Math.floor((memory0.buffer.byteLength - result2) / 12)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec2.length; i++) {
                const e = vec2[i];
                const base = result2 + i * 12;var [tuple0_0, tuple0_1] = e;
                
                var encodeRes = _utf8AllocateAndEncode(tuple0_0, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr1= encodeRes.ptr;
                var len1 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len1, true);
                dataView(memory0).setUint32((base) + 0, ptr1, true);
                dataView(memory0).setInt32((base) + 8, toUint32(tuple0_1), true);
              }
              dataView(memory0).setUint32((base) + 8, len2, true);
              dataView(memory0).setUint32((base) + 4, result2, true);
              break;
            }
            case 'tuple': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 15, true);
              var val3 = e;
              var len3 = val3.length;
              var ptr3 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len3 * 4);
              
              let valData3;
              const valLenBytes3 = len3 * 4;
              if (Array.isArray(val3)) {
                // Regular array likely containing numbers, write values to memory
                let offset = 0;
                const dv3 = new DataView(memory0.buffer);
                for (const v of val3) {
                  _requireValidNumericPrimitive.bind(null, 'u32')(v);
                  dv3.setUint32(ptr3+ offset, v, true);
                  offset += 4;
                }
              } else {
                // TypedArray / ArrayBuffer-like, direct copy
                valData3 = new Uint8Array(val3.buffer || val3, val3.byteOffset, valLenBytes3);
                const out3 = new Uint8Array(memory0.buffer, ptr3, valLenBytes3);
                out3.set(valData3);
              }
              
              dataView(memory0).setUint32((base) + 8, len3, true);
              dataView(memory0).setUint32((base) + 4, ptr3, true);
              break;
            }
            case 'variant': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 16, true);
              var vec7 = e;
              var len7 = vec7.length;
              var result7 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len7 * 16);
              if (result7 < 0 || len7 < 0 || len7 > 16777215 || result7 > memory0.buffer.byteLength || len7 > Math.floor((memory0.buffer.byteLength - result7) / 16)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec7.length; i++) {
                const e = vec7[i];
                const base = result7 + i * 16;var [tuple4_0, tuple4_1] = e;
                
                var encodeRes = _utf8AllocateAndEncode(tuple4_0, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr5= encodeRes.ptr;
                var len5 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len5, true);
                dataView(memory0).setUint32((base) + 0, ptr5, true);
                var variant6 = tuple4_1;
                if (variant6 === null || variant6=== undefined) {
                  dataView(memory0).setInt8((base) + 8, 0, true);
                } else {
                  const e = variant6;
                  dataView(memory0).setInt8((base) + 8, 1, true);
                  dataView(memory0).setInt32((base) + 12, toUint32(e), true);
                }
              }
              dataView(memory0).setUint32((base) + 8, len7, true);
              dataView(memory0).setUint32((base) + 4, result7, true);
              break;
            }
            case 'enum': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 17, true);
              var vec9 = e;
              var len9 = vec9.length;
              var result9 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len9 * 8);
              if (result9 < 0 || len9 < 0 || len9 > 33554431 || result9 > memory0.buffer.byteLength || len9 > Math.floor((memory0.buffer.byteLength - result9) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec9.length; i++) {
                const e = vec9[i];
                const base = result9 + i * 8;
                var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr8= encodeRes.ptr;
                var len8 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len8, true);
                dataView(memory0).setUint32((base) + 0, ptr8, true);
              }
              dataView(memory0).setUint32((base) + 8, len9, true);
              dataView(memory0).setUint32((base) + 4, result9, true);
              break;
            }
            case 'option': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 18, true);
              dataView(memory0).setInt32((base) + 4, toUint32(e), true);
              break;
            }
            case 'result': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 19, true);
              var [tuple10_0, tuple10_1] = e;
              var variant11 = tuple10_0;
              if (variant11 === null || variant11=== undefined) {
                dataView(memory0).setInt8((base) + 4, 0, true);
              } else {
                const e = variant11;
                dataView(memory0).setInt8((base) + 4, 1, true);
                dataView(memory0).setInt32((base) + 8, toUint32(e), true);
              }
              var variant12 = tuple10_1;
              if (variant12 === null || variant12=== undefined) {
                dataView(memory0).setInt8((base) + 12, 0, true);
              } else {
                const e = variant12;
                dataView(memory0).setInt8((base) + 12, 1, true);
                dataView(memory0).setInt32((base) + 16, toUint32(e), true);
              }
              break;
            }
            case 'flags': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 20, true);
              var vec14 = e;
              var len14 = vec14.length;
              var result14 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len14 * 8);
              if (result14 < 0 || len14 < 0 || len14 > 33554431 || result14 > memory0.buffer.byteLength || len14 > Math.floor((memory0.buffer.byteLength - result14) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec14.length; i++) {
                const e = vec14[i];
                const base = result14 + i * 8;
                var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr13= encodeRes.ptr;
                var len13 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len13, true);
                dataView(memory0).setUint32((base) + 0, ptr13, true);
              }
              dataView(memory0).setUint32((base) + 8, len14, true);
              dataView(memory0).setUint32((base) + 4, result14, true);
              break;
            }
            case 'handle': {
              dataView(memory0).setInt8((base) + 0, 21, true);
              break;
            }
            default: {
              throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant15.tag)}\` (received \`${variant15}\`) specified for \`TypeNode\``);
            }
          }
        }
        var vec33 = arg1;
        var len33 = vec33.length;
        var result33 = ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        })(0, 0, 8, len33 * 24);
        if (result33 < 0 || len33 < 0 || len33 > 11184810 || result33 > memory0.buffer.byteLength || len33 > Math.floor((memory0.buffer.byteLength - result33) / 24)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
        for (let i = 0; i < vec33.length; i++) {
          const e = vec33[i];
          const base = result33 + i * 24;var variant32 = e;
          switch (variant32.tag) {
            case 'bool': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 0, true);
              dataView(memory0).setInt8((base) + 8, e ? 1 : 0, true);
              break;
            }
            case 's8': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 1, true);
              dataView(memory0).setInt8((base) + 8, toInt8(e), true);
              break;
            }
            case 's16': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 2, true);
              dataView(memory0).setInt16((base) + 8, toInt16(e), true);
              break;
            }
            case 's32': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 3, true);
              dataView(memory0).setInt32((base) + 8, toInt32(e), true);
              break;
            }
            case 's64': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 4, true);
              dataView(memory0).setBigInt64((base) + 8, toInt64(e), true);
              break;
            }
            case 'u8': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 5, true);
              dataView(memory0).setInt8((base) + 8, toUint8(e), true);
              break;
            }
            case 'u16': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 6, true);
              dataView(memory0).setInt16((base) + 8, toUint16(e), true);
              break;
            }
            case 'u32': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 7, true);
              dataView(memory0).setInt32((base) + 8, toUint32(e), true);
              break;
            }
            case 'u64': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 8, true);
              dataView(memory0).setBigInt64((base) + 8, toUint64(e), true);
              break;
            }
            case 'f32': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 9, true);
              dataView(memory0).setFloat32((base) + 8, +e, true);
              break;
            }
            case 'f64': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 10, true);
              dataView(memory0).setFloat64((base) + 8, +e, true);
              break;
            }
            case 'char': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 11, true);
              dataView(memory0).setInt32((base) + 8, validateHostChar(e), true);
              break;
            }
            case 'string': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 12, true);
              
              var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              }), memory0);
              var ptr17= encodeRes.ptr;
              var len17 = encodeRes.len;
              
              dataView(memory0).setUint32((base) + 12, len17, true);
              dataView(memory0).setUint32((base) + 8, ptr17, true);
              break;
            }
            case 'list': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 13, true);
              var val18 = e;
              var len18 = val18.length;
              var ptr18 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len18 * 4);
              
              let valData18;
              const valLenBytes18 = len18 * 4;
              if (Array.isArray(val18)) {
                // Regular array likely containing numbers, write values to memory
                let offset = 0;
                const dv18 = new DataView(memory0.buffer);
                for (const v of val18) {
                  _requireValidNumericPrimitive.bind(null, 'u32')(v);
                  dv18.setUint32(ptr18+ offset, v, true);
                  offset += 4;
                }
              } else {
                // TypedArray / ArrayBuffer-like, direct copy
                valData18 = new Uint8Array(val18.buffer || val18, val18.byteOffset, valLenBytes18);
                const out18 = new Uint8Array(memory0.buffer, ptr18, valLenBytes18);
                out18.set(valData18);
              }
              
              dataView(memory0).setUint32((base) + 12, len18, true);
              dataView(memory0).setUint32((base) + 8, ptr18, true);
              break;
            }
            case 'record': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 14, true);
              var val19 = e;
              var len19 = val19.length;
              var ptr19 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len19 * 4);
              
              let valData19;
              const valLenBytes19 = len19 * 4;
              if (Array.isArray(val19)) {
                // Regular array likely containing numbers, write values to memory
                let offset = 0;
                const dv19 = new DataView(memory0.buffer);
                for (const v of val19) {
                  _requireValidNumericPrimitive.bind(null, 'u32')(v);
                  dv19.setUint32(ptr19+ offset, v, true);
                  offset += 4;
                }
              } else {
                // TypedArray / ArrayBuffer-like, direct copy
                valData19 = new Uint8Array(val19.buffer || val19, val19.byteOffset, valLenBytes19);
                const out19 = new Uint8Array(memory0.buffer, ptr19, valLenBytes19);
                out19.set(valData19);
              }
              
              dataView(memory0).setUint32((base) + 12, len19, true);
              dataView(memory0).setUint32((base) + 8, ptr19, true);
              break;
            }
            case 'tuple': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 15, true);
              var val20 = e;
              var len20 = val20.length;
              var ptr20 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len20 * 4);
              
              let valData20;
              const valLenBytes20 = len20 * 4;
              if (Array.isArray(val20)) {
                // Regular array likely containing numbers, write values to memory
                let offset = 0;
                const dv20 = new DataView(memory0.buffer);
                for (const v of val20) {
                  _requireValidNumericPrimitive.bind(null, 'u32')(v);
                  dv20.setUint32(ptr20+ offset, v, true);
                  offset += 4;
                }
              } else {
                // TypedArray / ArrayBuffer-like, direct copy
                valData20 = new Uint8Array(val20.buffer || val20, val20.byteOffset, valLenBytes20);
                const out20 = new Uint8Array(memory0.buffer, ptr20, valLenBytes20);
                out20.set(valData20);
              }
              
              dataView(memory0).setUint32((base) + 12, len20, true);
              dataView(memory0).setUint32((base) + 8, ptr20, true);
              break;
            }
            case 'variant': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 16, true);
              var [tuple21_0, tuple21_1] = e;
              
              var encodeRes = _utf8AllocateAndEncode(tuple21_0, ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              }), memory0);
              var ptr22= encodeRes.ptr;
              var len22 = encodeRes.len;
              
              dataView(memory0).setUint32((base) + 12, len22, true);
              dataView(memory0).setUint32((base) + 8, ptr22, true);
              var variant23 = tuple21_1;
              if (variant23 === null || variant23=== undefined) {
                dataView(memory0).setInt8((base) + 16, 0, true);
              } else {
                const e = variant23;
                dataView(memory0).setInt8((base) + 16, 1, true);
                dataView(memory0).setInt32((base) + 20, toUint32(e), true);
              }
              break;
            }
            case 'enum': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 17, true);
              
              var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              }), memory0);
              var ptr24= encodeRes.ptr;
              var len24 = encodeRes.len;
              
              dataView(memory0).setUint32((base) + 12, len24, true);
              dataView(memory0).setUint32((base) + 8, ptr24, true);
              break;
            }
            case 'option': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 18, true);
              var variant25 = e;
              if (variant25 === null || variant25=== undefined) {
                dataView(memory0).setInt8((base) + 8, 0, true);
              } else {
                const e = variant25;
                dataView(memory0).setInt8((base) + 8, 1, true);
                dataView(memory0).setInt32((base) + 12, toUint32(e), true);
              }
              break;
            }
            case 'result': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 19, true);
              var variant28 = e;
              switch (variant28.tag) {
                case 'ok': {
                  const e = variant28.val;
                  dataView(memory0).setInt8((base) + 8, 0, true);
                  var variant26 = e;
                  if (variant26 === null || variant26=== undefined) {
                    dataView(memory0).setInt8((base) + 12, 0, true);
                  } else {
                    const e = variant26;
                    dataView(memory0).setInt8((base) + 12, 1, true);
                    dataView(memory0).setInt32((base) + 16, toUint32(e), true);
                  }
                  
                  break;
                }
                case 'err': {
                  const e = variant28.val;
                  dataView(memory0).setInt8((base) + 8, 1, true);
                  var variant27 = e;
                  if (variant27 === null || variant27=== undefined) {
                    dataView(memory0).setInt8((base) + 12, 0, true);
                  } else {
                    const e = variant27;
                    dataView(memory0).setInt8((base) + 12, 1, true);
                    dataView(memory0).setInt32((base) + 16, toUint32(e), true);
                  }
                  
                  break;
                }
                default: {
                  _debugLog("ERROR: invalid value (expected result as object with 'tag' member)", { value: variant28, valueType: typeof variant28});
                  throw new TypeError('invalid variant specified for result');
                }
              }
              break;
            }
            case 'flags': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 20, true);
              var vec30 = e;
              var len30 = vec30.length;
              var result30 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len30 * 8);
              if (result30 < 0 || len30 < 0 || len30 > 33554431 || result30 > memory0.buffer.byteLength || len30 > Math.floor((memory0.buffer.byteLength - result30) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec30.length; i++) {
                const e = vec30[i];
                const base = result30 + i * 8;
                var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr29= encodeRes.ptr;
                var len29 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len29, true);
                dataView(memory0).setUint32((base) + 0, ptr29, true);
              }
              dataView(memory0).setUint32((base) + 12, len30, true);
              dataView(memory0).setUint32((base) + 8, result30, true);
              break;
            }
            case 'handle': {
              const e = variant32.val;
              dataView(memory0).setInt8((base) + 0, 21, true);
              
              var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              }), memory0);
              var ptr31= encodeRes.ptr;
              var len31 = encodeRes.len;
              
              dataView(memory0).setUint32((base) + 12, len31, true);
              dataView(memory0).setUint32((base) + 8, ptr31, true);
              break;
            }
            default: {
              throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant32.tag)}\` (received \`${variant32}\`) specified for \`ValueNode\``);
            }
          }
        }
        _debugLog('[iface="local:bindgen/wave", function="format"][Instruction::CallWasm] enter', {
          funcName: 'format',
          paramCount: 4,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => waveFormat(result16, len16, result33, len33),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant36;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            var ptr34 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len34 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result34 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr34, len34));
            variant36= {
              tag: 'ok',
              val: result34
            };
            break;
          }
          case 1: {
            var ptr35 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len35 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result35 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr35, len35));
            variant36= {
              tag: 'err',
              val: result35
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/wave", function="format"][Instruction::Return]', {
          funcName: 'format',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant36;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn0(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
}
let waveParse;

function parse(arg0, arg1) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'waveParse',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(28);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        var vec16 = arg0;
        var len16 = vec16.length;
        var result16 = ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        })(0, 0, 4, len16 * 20);
        if (result16 < 0 || len16 < 0 || len16 > 13421772 || result16 > memory0.buffer.byteLength || len16 > Math.floor((memory0.buffer.byteLength - result16) / 20)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
        for (let i = 0; i < vec16.length; i++) {
          const e = vec16[i];
          const base = result16 + i * 20;var variant15 = e;
          switch (variant15.tag) {
            case 'bool': {
              dataView(memory0).setInt8((base) + 0, 0, true);
              break;
            }
            case 's8': {
              dataView(memory0).setInt8((base) + 0, 1, true);
              break;
            }
            case 's16': {
              dataView(memory0).setInt8((base) + 0, 2, true);
              break;
            }
            case 's32': {
              dataView(memory0).setInt8((base) + 0, 3, true);
              break;
            }
            case 's64': {
              dataView(memory0).setInt8((base) + 0, 4, true);
              break;
            }
            case 'u8': {
              dataView(memory0).setInt8((base) + 0, 5, true);
              break;
            }
            case 'u16': {
              dataView(memory0).setInt8((base) + 0, 6, true);
              break;
            }
            case 'u32': {
              dataView(memory0).setInt8((base) + 0, 7, true);
              break;
            }
            case 'u64': {
              dataView(memory0).setInt8((base) + 0, 8, true);
              break;
            }
            case 'f32': {
              dataView(memory0).setInt8((base) + 0, 9, true);
              break;
            }
            case 'f64': {
              dataView(memory0).setInt8((base) + 0, 10, true);
              break;
            }
            case 'char': {
              dataView(memory0).setInt8((base) + 0, 11, true);
              break;
            }
            case 'string': {
              dataView(memory0).setInt8((base) + 0, 12, true);
              break;
            }
            case 'list': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 13, true);
              dataView(memory0).setInt32((base) + 4, toUint32(e), true);
              break;
            }
            case 'record': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 14, true);
              var vec2 = e;
              var len2 = vec2.length;
              var result2 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len2 * 12);
              if (result2 < 0 || len2 < 0 || len2 > 22369621 || result2 > memory0.buffer.byteLength || len2 > Math.floor((memory0.buffer.byteLength - result2) / 12)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec2.length; i++) {
                const e = vec2[i];
                const base = result2 + i * 12;var [tuple0_0, tuple0_1] = e;
                
                var encodeRes = _utf8AllocateAndEncode(tuple0_0, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr1= encodeRes.ptr;
                var len1 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len1, true);
                dataView(memory0).setUint32((base) + 0, ptr1, true);
                dataView(memory0).setInt32((base) + 8, toUint32(tuple0_1), true);
              }
              dataView(memory0).setUint32((base) + 8, len2, true);
              dataView(memory0).setUint32((base) + 4, result2, true);
              break;
            }
            case 'tuple': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 15, true);
              var val3 = e;
              var len3 = val3.length;
              var ptr3 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len3 * 4);
              
              let valData3;
              const valLenBytes3 = len3 * 4;
              if (Array.isArray(val3)) {
                // Regular array likely containing numbers, write values to memory
                let offset = 0;
                const dv3 = new DataView(memory0.buffer);
                for (const v of val3) {
                  _requireValidNumericPrimitive.bind(null, 'u32')(v);
                  dv3.setUint32(ptr3+ offset, v, true);
                  offset += 4;
                }
              } else {
                // TypedArray / ArrayBuffer-like, direct copy
                valData3 = new Uint8Array(val3.buffer || val3, val3.byteOffset, valLenBytes3);
                const out3 = new Uint8Array(memory0.buffer, ptr3, valLenBytes3);
                out3.set(valData3);
              }
              
              dataView(memory0).setUint32((base) + 8, len3, true);
              dataView(memory0).setUint32((base) + 4, ptr3, true);
              break;
            }
            case 'variant': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 16, true);
              var vec7 = e;
              var len7 = vec7.length;
              var result7 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len7 * 16);
              if (result7 < 0 || len7 < 0 || len7 > 16777215 || result7 > memory0.buffer.byteLength || len7 > Math.floor((memory0.buffer.byteLength - result7) / 16)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec7.length; i++) {
                const e = vec7[i];
                const base = result7 + i * 16;var [tuple4_0, tuple4_1] = e;
                
                var encodeRes = _utf8AllocateAndEncode(tuple4_0, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr5= encodeRes.ptr;
                var len5 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len5, true);
                dataView(memory0).setUint32((base) + 0, ptr5, true);
                var variant6 = tuple4_1;
                if (variant6 === null || variant6=== undefined) {
                  dataView(memory0).setInt8((base) + 8, 0, true);
                } else {
                  const e = variant6;
                  dataView(memory0).setInt8((base) + 8, 1, true);
                  dataView(memory0).setInt32((base) + 12, toUint32(e), true);
                }
              }
              dataView(memory0).setUint32((base) + 8, len7, true);
              dataView(memory0).setUint32((base) + 4, result7, true);
              break;
            }
            case 'enum': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 17, true);
              var vec9 = e;
              var len9 = vec9.length;
              var result9 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len9 * 8);
              if (result9 < 0 || len9 < 0 || len9 > 33554431 || result9 > memory0.buffer.byteLength || len9 > Math.floor((memory0.buffer.byteLength - result9) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec9.length; i++) {
                const e = vec9[i];
                const base = result9 + i * 8;
                var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr8= encodeRes.ptr;
                var len8 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len8, true);
                dataView(memory0).setUint32((base) + 0, ptr8, true);
              }
              dataView(memory0).setUint32((base) + 8, len9, true);
              dataView(memory0).setUint32((base) + 4, result9, true);
              break;
            }
            case 'option': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 18, true);
              dataView(memory0).setInt32((base) + 4, toUint32(e), true);
              break;
            }
            case 'result': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 19, true);
              var [tuple10_0, tuple10_1] = e;
              var variant11 = tuple10_0;
              if (variant11 === null || variant11=== undefined) {
                dataView(memory0).setInt8((base) + 4, 0, true);
              } else {
                const e = variant11;
                dataView(memory0).setInt8((base) + 4, 1, true);
                dataView(memory0).setInt32((base) + 8, toUint32(e), true);
              }
              var variant12 = tuple10_1;
              if (variant12 === null || variant12=== undefined) {
                dataView(memory0).setInt8((base) + 12, 0, true);
              } else {
                const e = variant12;
                dataView(memory0).setInt8((base) + 12, 1, true);
                dataView(memory0).setInt32((base) + 16, toUint32(e), true);
              }
              break;
            }
            case 'flags': {
              const e = variant15.val;
              dataView(memory0).setInt8((base) + 0, 20, true);
              var vec14 = e;
              var len14 = vec14.length;
              var result14 = ((...args) => {
                const state = getOrCreateAsyncState(0);
                const previousMayLeave = state.mayLeave;
                state.mayLeave = false;
                let result;
                try {
                  result = realloc0(...args);
                } catch (err) {
                  state.mayLeave = previousMayLeave;
                  throw err;
                }
                if (result && typeof result.then === 'function') {
                  return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                }
                state.mayLeave = previousMayLeave;
                return result;
              })(0, 0, 4, len14 * 8);
              if (result14 < 0 || len14 < 0 || len14 > 33554431 || result14 > memory0.buffer.byteLength || len14 > Math.floor((memory0.buffer.byteLength - result14) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
              for (let i = 0; i < vec14.length; i++) {
                const e = vec14[i];
                const base = result14 + i * 8;
                var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
                  const state = getOrCreateAsyncState(0);
                  const previousMayLeave = state.mayLeave;
                  state.mayLeave = false;
                  let result;
                  try {
                    result = realloc0(...args);
                  } catch (err) {
                    state.mayLeave = previousMayLeave;
                    throw err;
                  }
                  if (result && typeof result.then === 'function') {
                    return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
                  }
                  state.mayLeave = previousMayLeave;
                  return result;
                }), memory0);
                var ptr13= encodeRes.ptr;
                var len13 = encodeRes.len;
                
                dataView(memory0).setUint32((base) + 4, len13, true);
                dataView(memory0).setUint32((base) + 0, ptr13, true);
              }
              dataView(memory0).setUint32((base) + 8, len14, true);
              dataView(memory0).setUint32((base) + 4, result14, true);
              break;
            }
            case 'handle': {
              dataView(memory0).setInt8((base) + 0, 21, true);
              break;
            }
            default: {
              throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant15.tag)}\` (received \`${variant15}\`) specified for \`TypeNode\``);
            }
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(arg1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr17= encodeRes.ptr;
        var len17 = encodeRes.len;
        
        _debugLog('[iface="local:bindgen/wave", function="parse"][Instruction::CallWasm] enter', {
          funcName: 'parse',
          paramCount: 4,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => waveParse(result16, len16, ptr17, len17),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant36;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            var len34 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var base34 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            if (base34 < 0 || len34 < 0 || len34 > 11184810 || base34 > memory0.buffer.byteLength || len34 > Math.floor((memory0.buffer.byteLength - base34) / 24)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
            if (base34 % 8 !== 0) throw new TypeError(`list pointer [${base34}] is not aligned to 8`);
            var result34 = [];
            for (let i = 0; i < len34; i++) {
              const base = base34 + i * 24;
              let variant33;
              switch (dataView(memory0).getUint8((base) + 0, true)) {
                case 0: {
                  var bool18 = dataView(memory0).getUint8((base) + 8, true);
                  variant33= {
                    tag: 'bool',
                    val: bool18 == 0 ? false : (bool18 == 1 ? true : throwInvalidBool())
                  };
                  break;
                }
                case 1: {
                  variant33= {
                    tag: 's8',
                    val: clampGuest(dataView(memory0).getInt8((base) + 8, true), -128, 127)
                  };
                  break;
                }
                case 2: {
                  variant33= {
                    tag: 's16',
                    val: clampGuest(dataView(memory0).getInt16((base) + 8, true), -32768, 32767)
                  };
                  break;
                }
                case 3: {
                  variant33= {
                    tag: 's32',
                    val: dataView(memory0).getInt32((base) + 8, true)
                  };
                  break;
                }
                case 4: {
                  variant33= {
                    tag: 's64',
                    val: dataView(memory0).getBigInt64((base) + 8, true)
                  };
                  break;
                }
                case 5: {
                  variant33= {
                    tag: 'u8',
                    val: clampGuest(dataView(memory0).getUint8((base) + 8, true), 0, 255)
                  };
                  break;
                }
                case 6: {
                  variant33= {
                    tag: 'u16',
                    val: clampGuest(dataView(memory0).getUint16((base) + 8, true), 0, 65535)
                  };
                  break;
                }
                case 7: {
                  variant33= {
                    tag: 'u32',
                    val: dataView(memory0).getInt32((base) + 8, true) >>> 0
                  };
                  break;
                }
                case 8: {
                  variant33= {
                    tag: 'u64',
                    val: BigInt.asUintN(64, BigInt(dataView(memory0).getBigInt64((base) + 8, true)))
                  };
                  break;
                }
                case 9: {
                  variant33= {
                    tag: 'f32',
                    val: dataView(memory0).getFloat32((base) + 8, true)
                  };
                  break;
                }
                case 10: {
                  variant33= {
                    tag: 'f64',
                    val: dataView(memory0).getFloat64((base) + 8, true)
                  };
                  break;
                }
                case 11: {
                  variant33= {
                    tag: 'char',
                    val: validateGuestChar(dataView(memory0).getInt32((base) + 8, true))
                  };
                  break;
                }
                case 12: {
                  var ptr19 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len19 = dataView(memory0).getUint32((base) + 12, true);
                  var result19 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr19, len19));
                  variant33= {
                    tag: 'string',
                    val: result19
                  };
                  break;
                }
                case 13: {
                  var ptr20 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len20 = dataView(memory0).getUint32((base) + 12, true);
                  if (ptr20 < 0 || len20 < 0 || len20 > 67108863 || ptr20 > memory0.buffer.byteLength || len20 > Math.floor((memory0.buffer.byteLength - ptr20) / 4)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
                  if (ptr20 % 4 !== 0) throw new TypeError(`list pointer [${ptr20}] is not aligned to 4`);
                  var result20 = new Uint32Array(memory0.buffer.slice(ptr20, ptr20 + len20 * 4));
                  variant33= {
                    tag: 'list',
                    val: result20
                  };
                  break;
                }
                case 14: {
                  var ptr21 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len21 = dataView(memory0).getUint32((base) + 12, true);
                  if (ptr21 < 0 || len21 < 0 || len21 > 67108863 || ptr21 > memory0.buffer.byteLength || len21 > Math.floor((memory0.buffer.byteLength - ptr21) / 4)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
                  if (ptr21 % 4 !== 0) throw new TypeError(`list pointer [${ptr21}] is not aligned to 4`);
                  var result21 = new Uint32Array(memory0.buffer.slice(ptr21, ptr21 + len21 * 4));
                  variant33= {
                    tag: 'record',
                    val: result21
                  };
                  break;
                }
                case 15: {
                  var ptr22 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len22 = dataView(memory0).getUint32((base) + 12, true);
                  if (ptr22 < 0 || len22 < 0 || len22 > 67108863 || ptr22 > memory0.buffer.byteLength || len22 > Math.floor((memory0.buffer.byteLength - ptr22) / 4)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
                  if (ptr22 % 4 !== 0) throw new TypeError(`list pointer [${ptr22}] is not aligned to 4`);
                  var result22 = new Uint32Array(memory0.buffer.slice(ptr22, ptr22 + len22 * 4));
                  variant33= {
                    tag: 'tuple',
                    val: result22
                  };
                  break;
                }
                case 16: {
                  var ptr23 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len23 = dataView(memory0).getUint32((base) + 12, true);
                  var result23 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr23, len23));
                  let variant24;
                  switch (dataView(memory0).getUint8((base) + 16, true)) {
                    case 0: {
                      variant24 = undefined;
                      break;
                    }
                    case 1: {
                      variant24 = dataView(memory0).getInt32((base) + 20, true) >>> 0;
                      break;
                    }
                    default: {
                      throw new TypeError('invalid variant discriminant for option');
                    }
                  }
                  variant33= {
                    tag: 'variant',
                    val: [result23, variant24]
                  };
                  break;
                }
                case 17: {
                  var ptr25 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len25 = dataView(memory0).getUint32((base) + 12, true);
                  var result25 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr25, len25));
                  variant33= {
                    tag: 'enum',
                    val: result25
                  };
                  break;
                }
                case 18: {
                  let variant26;
                  switch (dataView(memory0).getUint8((base) + 8, true)) {
                    case 0: {
                      variant26 = undefined;
                      break;
                    }
                    case 1: {
                      variant26 = dataView(memory0).getInt32((base) + 12, true) >>> 0;
                      break;
                    }
                    default: {
                      throw new TypeError('invalid variant discriminant for option');
                    }
                  }
                  variant33= {
                    tag: 'option',
                    val: variant26
                  };
                  break;
                }
                case 19: {
                  let variant29;
                  switch (dataView(memory0).getUint8((base) + 8, true)) {
                    case 0: {
                      let variant27;
                      switch (dataView(memory0).getUint8((base) + 12, true)) {
                        case 0: {
                          variant27 = undefined;
                          break;
                        }
                        case 1: {
                          variant27 = dataView(memory0).getInt32((base) + 16, true) >>> 0;
                          break;
                        }
                        default: {
                          throw new TypeError('invalid variant discriminant for option');
                        }
                      }
                      variant29= {
                        tag: 'ok',
                        val: variant27
                      };
                      break;
                    }
                    case 1: {
                      let variant28;
                      switch (dataView(memory0).getUint8((base) + 12, true)) {
                        case 0: {
                          variant28 = undefined;
                          break;
                        }
                        case 1: {
                          variant28 = dataView(memory0).getInt32((base) + 16, true) >>> 0;
                          break;
                        }
                        default: {
                          throw new TypeError('invalid variant discriminant for option');
                        }
                      }
                      variant29= {
                        tag: 'err',
                        val: variant28
                      };
                      break;
                    }
                    default: {
                      throw new TypeError('invalid variant discriminant for expected');
                    }
                  }
                  variant33= {
                    tag: 'result',
                    val: variant29
                  };
                  break;
                }
                case 20: {
                  var len31 = dataView(memory0).getUint32((base) + 12, true);
                  var base31 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  if (base31 < 0 || len31 < 0 || len31 > 33554431 || base31 > memory0.buffer.byteLength || len31 > Math.floor((memory0.buffer.byteLength - base31) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
                  if (base31 % 4 !== 0) throw new TypeError(`list pointer [${base31}] is not aligned to 4`);
                  var result31 = [];
                  for (let i = 0; i < len31; i++) {
                    const base = base31 + i * 8;
                    var ptr30 = dataView(memory0).getUint32((base) + 0, true) >>> 0;
                    var len30 = dataView(memory0).getUint32((base) + 4, true);
                    var result30 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr30, len30));
                    result31.push(result30);
                  }
                  variant33= {
                    tag: 'flags',
                    val: result31
                  };
                  break;
                }
                case 21: {
                  var ptr32 = dataView(memory0).getUint32((base) + 8, true) >>> 0;
                  var len32 = dataView(memory0).getUint32((base) + 12, true);
                  var result32 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr32, len32));
                  variant33= {
                    tag: 'handle',
                    val: result32
                  };
                  break;
                }
                default: {
                  throw new TypeError('invalid variant discriminant for ValueNode');
                }
              }
              result34.push(variant33);
            }
            variant36= {
              tag: 'ok',
              val: result34
            };
            break;
          }
          case 1: {
            var ptr35 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len35 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result35 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr35, len35));
            variant36= {
              tag: 'err',
              val: result35
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/wave", function="parse"][Instruction::Return]', {
          funcName: 'parse',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant36;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn2(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
}

const handleTable6 = [T_FLAG, 0];
handleTable6._createdReps = new Set();
handleTable6._componentIdx = 0;
const finalizationRegistry6 = finalizationRegistryCreate((handle) => {
  const { rep } = rscTableRemove(handleTable6, handle);
  exports0["9"](rep);
});

HANDLE_TABLES[6] = handleTable6;
let gammaConstructorContext;

class Context{
  constructor() {
    
    const hostProvided = false;
    getOrCreateAsyncState(0).throwIfTrapped();
    
    const { task, threadID } = createNewCurrentImplicitThread({
      componentIdx: 0,
      isAsync: false,
      isManualAsync: false,
      preserveFutureResult: false,
      entryFnName: 'gammaConstructorContext',
      getCallbackFn: () => null,
      callbackFnName: null,
      errHandling: 'none',
      callingWasmExport: true,
    });
    task.setCalleeIsAsync(false);
    task.setFuncTypeIsAsync(false);
    task.setReturnResultTypeIdx(29);
    
    const started = task.enterSync();
    CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
    
    if (null!== null) {
      task.setReturnMemoryIdx(null);
      task.setReturnMemory((() => null)());
    }
    
    
    return _withGlobalCurrentThreadMeta({
      taskID: task.id(),
      threadID,
      componentIdx: task.componentIdx(),
      fn: () => {
        try {
          
          _debugLog('[iface="local:bindgen/gamma", function="[constructor]context"][Instruction::CallWasm] enter', {
            funcName: '[constructor]context',
            paramCount: 0,
            async: false,
            postReturn: false,
          });
          
          let ret;
          
          try {
            ret =  _withGlobalCurrentThreadMeta({
              taskID: task.id(),
              threadID,
              componentIdx: task.componentIdx(),
              fn: () => gammaConstructorContext(),
            });
          } catch (err) {
            
            _debugLog('[Instruction::CallWasm] error during sync call', {
              taskID: task.id(),
              err,
            });
            getOrCreateAsyncState(0).markTrapped(err);
            task.setErrored(err);
            task.reject(err);
            task.exit();
            throw err;
            
          }
          task.endFirstSlice();
          
          var handle1 = ret;
          var rsc0 = new.target === Context ? this : Object.create(Context.prototype);
          Object.defineProperty(rsc0, symbolRscHandle, { writable: true, value: handle1});
          finalizationRegistry6.register(rsc0, handle1, rsc0);
          Object.defineProperty(rsc0, symbolDispose, { writable: true, value: function () {
            finalizationRegistry6.unregister(rsc0);
            const handleEntry = rscTableRemove(handleTable6, handle1);
            rsc0[symbolDispose] = emptyFunc;
            rsc0[symbolRscHandle] = undefined;
            exports0["9"](handleEntry.rep);
          }});
          _debugLog('[iface="local:bindgen/gamma", function="[constructor]context"][Instruction::Return]', {
            funcName: '[constructor]context',
            paramCount: 1,
            async: false,
            postReturn: false
          });
          task.resolve([rsc0]);
          task.exit();
          return rsc0;
          
        } catch (err) {
          if (!task.isResolvedState()) {
            task.setErrored(err);
            task.reject(err);
          }
          if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
          throw err;
        }
      },
    });
    
  }
}
let gammaMethodContextRelate;

Context.prototype.relate = function relate(arg1, arg2, arg3, arg4, arg5) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextRelate',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(20);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        var {owner: v2_0, name: v2_1 } = arg1;
        var val3 = v2_0;
        let enum3;
        switch (val3) {
          case "host": {
            enum3 = 0;
            break;
          }
          case "guest": {
            enum3 = 1;
            break;
          }
          default: {
            if ((v2_0) instanceof Error) {
              console.error(v2_0);
            }
            
            throw new TypeError(`"${val3}" is not one of the cases of owner`);
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(v2_1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr4= encodeRes.ptr;
        var len4 = encodeRes.len;
        
        var val5 = arg4;
        let enum5;
        switch (val5) {
          case "host": {
            enum5 = 0;
            break;
          }
          case "guest": {
            enum5 = 1;
            break;
          }
          default: {
            if ((arg4) instanceof Error) {
              console.error(arg4);
            }
            
            throw new TypeError(`"${val5}" is not one of the cases of sender`);
          }
        }
        var variant7 = arg5;
        let variant7_0;
        let variant7_1;
        let variant7_2;
        if (variant7 === null || variant7=== undefined) {
          variant7_0 = 0;
          variant7_1 = 0;
          variant7_2 = 0;
        } else {
          const e = variant7;
          
          var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
            const state = getOrCreateAsyncState(0);
            const previousMayLeave = state.mayLeave;
            state.mayLeave = false;
            let result;
            try {
              result = realloc0(...args);
            } catch (err) {
              state.mayLeave = previousMayLeave;
              throw err;
            }
            if (result && typeof result.then === 'function') {
              return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
            }
            state.mayLeave = previousMayLeave;
            return result;
          }), memory0);
          var ptr6= encodeRes.ptr;
          var len6 = encodeRes.len;
          
          variant7_0 = 1;
          variant7_1 = ptr6;
          variant7_2 = len6;
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.relate"][Instruction::CallWasm] enter', {
          funcName: '[method]context.relate',
          paramCount: 10,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextRelate(handle0, enum3, ptr4, len4, toUint32(arg2), arg3 ? 1 : 0, enum5, variant7_0, variant7_1, variant7_2),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant10;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            var ptr8 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len8 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result8 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr8, len8));
            variant10= {
              tag: 'ok',
              val: result8
            };
            break;
          }
          case 1: {
            var ptr9 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len9 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result9 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr9, len9));
            variant10= {
              tag: 'err',
              val: result9
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.relate"][Instruction::Return]', {
          funcName: '[method]context.relate',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant10;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn0(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextElab;

Context.prototype.elab = function elab(arg1, arg2, arg3) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextElab',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(32);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        
        var encodeRes = _utf8AllocateAndEncode(arg1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr2= encodeRes.ptr;
        var len2 = encodeRes.len;
        
        var {owner: v3_0, name: v3_1 } = arg2;
        var val4 = v3_0;
        let enum4;
        switch (val4) {
          case "host": {
            enum4 = 0;
            break;
          }
          case "guest": {
            enum4 = 1;
            break;
          }
          default: {
            if ((v3_0) instanceof Error) {
              console.error(v3_0);
            }
            
            throw new TypeError(`"${val4}" is not one of the cases of owner`);
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(v3_1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr5= encodeRes.ptr;
        var len5 = encodeRes.len;
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.elab"][Instruction::CallWasm] enter', {
          funcName: '[method]context.elab',
          paramCount: 7,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextElab(handle0, ptr2, len2, enum4, ptr5, len5, arg3 ? 1 : 0),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant10;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            let variant8;
            switch (dataView(memory0).getUint8(((ret >>> 0)) + 4, true)) {
              case 0: {
                var ptr6 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true) >>> 0;
                var len6 = dataView(memory0).getUint32(((ret >>> 0)) + 12, true);
                var result6 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr6, len6));
                var bool7 = dataView(memory0).getUint8(((ret >>> 0)) + 16, true);
                variant8= {
                  tag: 'new',
                  val: {
                    label: result6,
                    scoped: bool7 == 0 ? false : (bool7 == 1 ? true : throwInvalidBool()),
                  }
                };
                break;
              }
              case 1: {
                variant8= {
                  tag: 'existing',
                  val: dataView(memory0).getInt32(((ret >>> 0)) + 8, true) >>> 0
                };
                break;
              }
              default: {
                throw new TypeError('invalid variant discriminant for Elaborated');
              }
            }
            variant10= {
              tag: 'ok',
              val: variant8
            };
            break;
          }
          case 1: {
            var ptr9 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len9 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result9 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr9, len9));
            variant10= {
              tag: 'err',
              val: result9
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.elab"][Instruction::Return]', {
          funcName: '[method]context.elab',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant10;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn3(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextBind;

Context.prototype.bind = function bind(arg1, arg2, arg3, arg4) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextBind',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(34);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        
        var encodeRes = _utf8AllocateAndEncode(arg1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr2= encodeRes.ptr;
        var len2 = encodeRes.len;
        
        var {owner: v3_0, name: v3_1 } = arg2;
        var val4 = v3_0;
        let enum4;
        switch (val4) {
          case "host": {
            enum4 = 0;
            break;
          }
          case "guest": {
            enum4 = 1;
            break;
          }
          default: {
            if ((v3_0) instanceof Error) {
              console.error(v3_0);
            }
            
            throw new TypeError(`"${val4}" is not one of the cases of owner`);
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(v3_1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr5= encodeRes.ptr;
        var len5 = encodeRes.len;
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.bind"][Instruction::CallWasm] enter', {
          funcName: '[method]context.bind',
          paramCount: 8,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextBind(handle0, ptr2, len2, enum4, ptr5, len5, toUint32(arg3), arg4 ? 1 : 0),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant7;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            variant7= {
              tag: 'ok',
              val: undefined
            };
            break;
          }
          case 1: {
            var ptr6 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len6 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result6 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr6, len6));
            variant7= {
              tag: 'err',
              val: result6
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.bind"][Instruction::Return]', {
          funcName: '[method]context.bind',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant7;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn1(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextTake;

Context.prototype.take = function take(arg1) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextTake',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(37);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        
        var encodeRes = _utf8AllocateAndEncode(arg1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr2= encodeRes.ptr;
        var len2 = encodeRes.len;
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.take"][Instruction::CallWasm] enter', {
          funcName: '[method]context.take',
          paramCount: 3,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextTake(handle0, ptr2, len2),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant6;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            let enum3;
            switch (dataView(memory0).getUint8(((ret >>> 0)) + 4, true)) {
              case 0: {
                enum3 = 'host';
                break;
              }
              case 1: {
                enum3 = 'guest';
                break;
              }
              default: {
                throw new TypeError('invalid discriminant specified for Owner');
              }
            }
            var ptr4 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true) >>> 0;
            var len4 = dataView(memory0).getUint32(((ret >>> 0)) + 12, true);
            var result4 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr4, len4));
            variant6= {
              tag: 'ok',
              val: [{
                owner: enum3,
                name: result4,
              }, dataView(memory0).getInt32(((ret >>> 0)) + 16, true) >>> 0]
            };
            break;
          }
          case 1: {
            var ptr5 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len5 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result5 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr5, len5));
            variant6= {
              tag: 'err',
              val: result5
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.take"][Instruction::Return]', {
          funcName: '[method]context.take',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant6;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn4(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextEndScope;

Context.prototype.endScope = function endScope() {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextEndScope',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'none',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(1);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (null!== null) {
    task.setReturnMemoryIdx(null);
    task.setReturnMemory((() => null)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.end-scope"][Instruction::CallWasm] enter', {
          funcName: '[method]context.end-scope',
          paramCount: 1,
          async: false,
          postReturn: false,
        });
        
        let ret;
        
        try {
          _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextEndScope(handle0),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.end-scope"][Instruction::Return]', {
          funcName: '[method]context.end-scope',
          paramCount: 0,
          async: false,
          postReturn: false
        });
        task.resolve([ret]);
        task.exit();
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextLabelOf;

Context.prototype.labelOf = function labelOf(arg1, arg2) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextLabelOf',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'none',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(22);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        var {owner: v2_0, name: v2_1 } = arg1;
        var val3 = v2_0;
        let enum3;
        switch (val3) {
          case "host": {
            enum3 = 0;
            break;
          }
          case "guest": {
            enum3 = 1;
            break;
          }
          default: {
            if ((v2_0) instanceof Error) {
              console.error(v2_0);
            }
            
            throw new TypeError(`"${val3}" is not one of the cases of owner`);
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(v2_1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr4= encodeRes.ptr;
        var len4 = encodeRes.len;
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.label-of"][Instruction::CallWasm] enter', {
          funcName: '[method]context.label-of',
          paramCount: 5,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextLabelOf(handle0, enum3, ptr4, len4, toUint32(arg2)),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant6;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            variant6 = undefined;
            break;
          }
          case 1: {
            var ptr5 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len5 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result5 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr5, len5));
            variant6 = result5;
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for option');
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.label-of"][Instruction::Return]', {
          funcName: '[method]context.label-of',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        task.resolve([variant6]);
        const retCopy = variant6;
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn1(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        return retCopy;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextChoices;

Context.prototype.choices = function choices(arg1, arg2, arg3) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextChoices',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'none',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(41);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        var {owner: v2_0, name: v2_1 } = arg1;
        var val3 = v2_0;
        let enum3;
        switch (val3) {
          case "host": {
            enum3 = 0;
            break;
          }
          case "guest": {
            enum3 = 1;
            break;
          }
          default: {
            if ((v2_0) instanceof Error) {
              console.error(v2_0);
            }
            
            throw new TypeError(`"${val3}" is not one of the cases of owner`);
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(v2_1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr4= encodeRes.ptr;
        var len4 = encodeRes.len;
        
        var vec6 = arg3;
        var len6 = vec6.length;
        var result6 = ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        })(0, 0, 4, len6 * 8);
        if (result6 < 0 || len6 < 0 || len6 > 33554431 || result6 > memory0.buffer.byteLength || len6 > Math.floor((memory0.buffer.byteLength - result6) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
        for (let i = 0; i < vec6.length; i++) {
          const e = vec6[i];
          const base = result6 + i * 8;
          var encodeRes = _utf8AllocateAndEncode(e, ((...args) => {
            const state = getOrCreateAsyncState(0);
            const previousMayLeave = state.mayLeave;
            state.mayLeave = false;
            let result;
            try {
              result = realloc0(...args);
            } catch (err) {
              state.mayLeave = previousMayLeave;
              throw err;
            }
            if (result && typeof result.then === 'function') {
              return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
            }
            state.mayLeave = previousMayLeave;
            return result;
          }), memory0);
          var ptr5= encodeRes.ptr;
          var len5 = encodeRes.len;
          
          dataView(memory0).setUint32((base) + 4, len5, true);
          dataView(memory0).setUint32((base) + 0, ptr5, true);
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.choices"][Instruction::CallWasm] enter', {
          funcName: '[method]context.choices',
          paramCount: 7,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextChoices(handle0, enum3, ptr4, len4, arg2 ? 1 : 0, result6, len6),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        var len8 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true);
        var base8 = dataView(memory0).getUint32(((ret >>> 0)) + 0, true) >>> 0;
        if (base8 < 0 || len8 < 0 || len8 > 33554431 || base8 > memory0.buffer.byteLength || len8 > Math.floor((memory0.buffer.byteLength - base8) / 8)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
        if (base8 % 4 !== 0) throw new TypeError(`list pointer [${base8}] is not aligned to 4`);
        var result8 = [];
        for (let i = 0; i < len8; i++) {
          const base = base8 + i * 8;
          var ptr7 = dataView(memory0).getUint32((base) + 0, true) >>> 0;
          var len7 = dataView(memory0).getUint32((base) + 4, true);
          var result7 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr7, len7));
          result8.push(result7);
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.choices"][Instruction::Return]', {
          funcName: '[method]context.choices',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        task.resolve([result8]);
        const retCopy = result8;
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn5(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        return retCopy;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaMethodContextBindings;

Context.prototype.bindings = function bindings() {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaMethodContextBindings',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'none',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(42);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        
        if (!(this instanceof Context)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        
        
        var handle1 = this[symbolRscHandle];
        if (!handle1 || !(handleTable6[(handle1 << 1) + 1] >= T_OWN)) {
          throw new TypeError('Resource error: Not a valid \"Context\" resource.');
        }
        var handle0 = handleTable6[(handle1 << 1) + 1] - T_OWN;
        
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.bindings"][Instruction::CallWasm] enter', {
          funcName: '[method]context.bindings',
          paramCount: 1,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaMethodContextBindings(handle0),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        var len6 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true);
        var base6 = dataView(memory0).getUint32(((ret >>> 0)) + 0, true) >>> 0;
        if (base6 < 0 || len6 < 0 || len6 > 9586980 || base6 > memory0.buffer.byteLength || len6 > Math.floor((memory0.buffer.byteLength - base6) / 28)) throw new WebAssemblyRuntimeError('wasm trap: out of bounds memory access');
        if (base6 % 4 !== 0) throw new TypeError(`list pointer [${base6}] is not aligned to 4`);
        var result6 = [];
        for (let i = 0; i < len6; i++) {
          const base = base6 + i * 28;
          var ptr2 = dataView(memory0).getUint32((base) + 0, true) >>> 0;
          var len2 = dataView(memory0).getUint32((base) + 4, true);
          var result2 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr2, len2));
          let enum3;
          switch (dataView(memory0).getUint8((base) + 8, true)) {
            case 0: {
              enum3 = 'host';
              break;
            }
            case 1: {
              enum3 = 'guest';
              break;
            }
            default: {
              throw new TypeError('invalid discriminant specified for Owner');
            }
          }
          var ptr4 = dataView(memory0).getUint32((base) + 12, true) >>> 0;
          var len4 = dataView(memory0).getUint32((base) + 16, true);
          var result4 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr4, len4));
          var bool5 = dataView(memory0).getUint8((base) + 24, true);
          result6.push({
            label: result2,
            ty: {
              owner: enum3,
              name: result4,
            },
            id: dataView(memory0).getInt32((base) + 20, true) >>> 0,
            scoped: bool5 == 0 ? false : (bool5 == 1 ? true : throwInvalidBool()),
          });
        }
        _debugLog('[iface="local:bindgen/gamma", function="[method]context.bindings"][Instruction::Return]', {
          funcName: '[method]context.bindings',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        task.resolve([result6]);
        const retCopy = result6;
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn6(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        return retCopy;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
};
let gammaRuleOf;

function ruleOf(arg0, arg1, arg2) {
  
  const hostProvided = false;
  getOrCreateAsyncState(0).throwIfTrapped();
  
  const { task, threadID } = createNewCurrentImplicitThread({
    componentIdx: 0,
    isAsync: false,
    isManualAsync: false,
    preserveFutureResult: false,
    entryFnName: 'gammaRuleOf',
    getCallbackFn: () => null,
    callbackFnName: null,
    errHandling: 'throw-result-err',
    callingWasmExport: true,
  });
  task.setCalleeIsAsync(false);
  task.setFuncTypeIsAsync(false);
  task.setReturnResultTypeIdx(44);
  
  const started = task.enterSync();
  CURRENT_TASK_MAY_BLOCK.value = task.mayBlock() ? 1 : 0;
  
  if (0!== null) {
    task.setReturnMemoryIdx(0);
    task.setReturnMemory((() => memory0)());
  }
  
  
  return _withGlobalCurrentThreadMeta({
    taskID: task.id(),
    threadID,
    componentIdx: task.componentIdx(),
    fn: () => {
      try {
        
        var {owner: v0_0, name: v0_1 } = arg0;
        var val1 = v0_0;
        let enum1;
        switch (val1) {
          case "host": {
            enum1 = 0;
            break;
          }
          case "guest": {
            enum1 = 1;
            break;
          }
          default: {
            if ((v0_0) instanceof Error) {
              console.error(v0_0);
            }
            
            throw new TypeError(`"${val1}" is not one of the cases of owner`);
          }
        }
        
        var encodeRes = _utf8AllocateAndEncode(v0_1, ((...args) => {
          const state = getOrCreateAsyncState(0);
          const previousMayLeave = state.mayLeave;
          state.mayLeave = false;
          let result;
          try {
            result = realloc0(...args);
          } catch (err) {
            state.mayLeave = previousMayLeave;
            throw err;
          }
          if (result && typeof result.then === 'function') {
            return Promise.resolve(result).finally(() => { state.mayLeave = previousMayLeave; });
          }
          state.mayLeave = previousMayLeave;
          return result;
        }), memory0);
        var ptr2= encodeRes.ptr;
        var len2 = encodeRes.len;
        
        var val3 = arg2;
        let enum3;
        switch (val3) {
          case "host": {
            enum3 = 0;
            break;
          }
          case "guest": {
            enum3 = 1;
            break;
          }
          default: {
            if ((arg2) instanceof Error) {
              console.error(arg2);
            }
            
            throw new TypeError(`"${val3}" is not one of the cases of sender`);
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="rule-of"][Instruction::CallWasm] enter', {
          funcName: 'rule-of',
          paramCount: 5,
          async: false,
          postReturn: true,
        });
        
        let ret;
        
        try {
          ret =  _withGlobalCurrentThreadMeta({
            taskID: task.id(),
            threadID,
            componentIdx: task.componentIdx(),
            fn: () => gammaRuleOf(enum1, ptr2, len2, arg1 ? 1 : 0, enum3),
          });
        } catch (err) {
          
          _debugLog('[Instruction::CallWasm] error during sync call', {
            taskID: task.id(),
            err,
          });
          getOrCreateAsyncState(0).markTrapped(err);
          task.setErrored(err);
          task.reject(err);
          task.exit();
          throw err;
          
        }
        task.endFirstSlice();
        
        let variant6;
        switch (dataView(memory0).getUint8(((ret >>> 0)) + 0, true)) {
          case 0: {
            let enum4;
            switch (dataView(memory0).getUint8(((ret >>> 0)) + 4, true)) {
              case 0: {
                enum4 = 'bind';
                break;
              }
              case 1: {
                enum4 = 'lend';
                break;
              }
              case 2: {
                enum4 = 'move';
                break;
              }
              case 3: {
                enum4 = 'borrow';
                break;
              }
              default: {
                throw new TypeError('invalid discriminant specified for Rule');
              }
            }
            variant6= {
              tag: 'ok',
              val: enum4
            };
            break;
          }
          case 1: {
            var ptr5 = dataView(memory0).getUint32(((ret >>> 0)) + 4, true) >>> 0;
            var len5 = dataView(memory0).getUint32(((ret >>> 0)) + 8, true);
            var result5 = TEXT_DECODER_UTF8.decode(new Uint8Array(memory0.buffer, ptr5, len5));
            variant6= {
              tag: 'err',
              val: result5
            };
            break;
          }
          default: {
            throw new TypeError('invalid variant discriminant for expected');
          }
        }
        _debugLog('[iface="local:bindgen/gamma", function="rule-of"][Instruction::Return]', {
          funcName: 'rule-of',
          paramCount: 1,
          async: false,
          postReturn: true
        });
        const retCopy = variant6;
        task.resolve([retCopy]);
        
        let cstate = getOrCreateAsyncState(0);
        cstate.mayLeave = false;
        try {
          postReturn1(ret);
        } catch (err) {
          err = _postReturnTrap(0, err);
          // Cleanup can fail after the result was recorded.
          task.reject(err);
          throw err;
        }
        cstate.mayLeave = true;
        task.exit();
        
        
        
        if (typeof retCopy === 'object' && retCopy.tag === 'err') {
          throw new ComponentError(retCopy.val);
        }
        return retCopy.val;
        
        
      } catch (err) {
        if (!task.isResolvedState()) {
          task.setErrored(err);
          task.reject(err);
        }
        if (!task.isExited()) { task.exit({ skipExclusiveLockCheck: true }); }
        throw err;
      }
    },
  });
  
}
const trampoline0 = rscTableCreateOwn.bind(null, handleTable6);
function trampoline1(handle) {
  const handleEntry = rscTableRemove(handleTable6, handle);
  if (handleEntry.own) {
    exports0["9"](handleEntry.rep);
  }
}
function trampoline2(handle) {
  const handleEntry = rscTableRemove(handleTable1, handle);
  if (handleEntry.own) {
    
    const rsc = captureTable1.get(handleEntry.rep);
    if (rsc) {
      if (rsc[symbolDispose]) rsc[symbolDispose]();
      captureTable1.delete(handleEntry.rep);
    } else if (Error$1[symbolCabiDispose]) {
      Error$1[symbolCabiDispose](handleEntry.rep);
    }
  }
}
function trampoline3(handle) {
  const handleEntry = rscTableRemove(handleTable0, handle);
  if (handleEntry.own) {
    
    const rsc = captureTable0.get(handleEntry.rep);
    if (rsc) {
      if (rsc[symbolDispose]) rsc[symbolDispose]();
      captureTable0.delete(handleEntry.rep);
    } else if (Pollable[symbolCabiDispose]) {
      Pollable[symbolCabiDispose](handleEntry.rep);
    }
  }
}
function trampoline4(handle) {
  const handleEntry = rscTableRemove(handleTable2, handle);
  if (handleEntry.own) {
    
    const rsc = captureTable2.get(handleEntry.rep);
    if (rsc) {
      if (rsc[symbolDispose]) rsc[symbolDispose]();
      captureTable2.delete(handleEntry.rep);
    } else if (InputStream[symbolCabiDispose]) {
      InputStream[symbolCabiDispose](handleEntry.rep);
    }
  }
}
function trampoline5(handle) {
  const handleEntry = rscTableRemove(handleTable3, handle);
  if (handleEntry.own) {
    
    const rsc = captureTable3.get(handleEntry.rep);
    if (rsc) {
      if (rsc[symbolDispose]) rsc[symbolDispose]();
      captureTable3.delete(handleEntry.rep);
    } else if (OutputStream[symbolCabiDispose]) {
      OutputStream[symbolCabiDispose](handleEntry.rep);
    }
  }
}
function trampoline6(handle) {
  const handleEntry = rscTableRemove(handleTable4, handle);
  if (handleEntry.own) {
    
    const rsc = captureTable4.get(handleEntry.rep);
    if (rsc) {
      if (rsc[symbolDispose]) rsc[symbolDispose]();
      captureTable4.delete(handleEntry.rep);
    } else if (TerminalInput[symbolCabiDispose]) {
      TerminalInput[symbolCabiDispose](handleEntry.rep);
    }
  }
}
function trampoline7(handle) {
  const handleEntry = rscTableRemove(handleTable5, handle);
  if (handleEntry.own) {
    
    const rsc = captureTable5.get(handleEntry.rep);
    if (rsc) {
      if (rsc[symbolDispose]) rsc[symbolDispose]();
      captureTable5.delete(handleEntry.rep);
    } else if (TerminalOutput[symbolCabiDispose]) {
      TerminalOutput[symbolCabiDispose](handleEntry.rep);
    }
  }
}
let trampoline8 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 8,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline8.manuallyAsync,
  paramLiftFns: [
  _liftFlatResult({
    caseMetas: [['ok', null, 0, 0, 0, []],['err', null, 0, 0, 0, []],],
    variantSize32: 1,
    variantAlign32: 1,
    variantPayloadOffset32: 1,
    variantFlatCount: 1,
    variantPayloadFlatTypes: [],
  })
  ],
  resultLowerFns: [],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline8,
},
);
let trampoline9 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 9,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline9.manuallyAsync,
  paramLiftFns: [_liftFlatBorrow.bind(null, 0)],
  resultLowerFns: [],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline9,
},
);
let trampoline10 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 10,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline10.manuallyAsync,
  paramLiftFns: [_liftFlatBorrow.bind(null, 3)],
  resultLowerFns: [_lowerFlatOwn({
    componentIdx: 0,
    tableIdx: 0,
    lowerFn: 
    function lowerImportedOwnedHost_Pollable(obj) {
      if (!(obj instanceof Pollable)) {
        throw new TypeError('Resource error: Not a valid \"Pollable\" resource.');
      }
      let handle = obj[symbolRscHandle];
      if (!handle) {
        const rep = (obj[symbolRscRep] ?? ++captureCnt0) >>> 0;
        captureTable0.set(rep, obj);
        handle = rscTableCreateOwn(handleTable0, rep);
      }
      return handle;
    }
    ,
  })],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline10,
},
);
let trampoline11 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 11,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline11.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [_lowerFlatOwn({
    componentIdx: 0,
    tableIdx: 2,
    lowerFn: 
    function lowerImportedOwnedHost_InputStream(obj) {
      if (!(obj instanceof InputStream)) {
        throw new TypeError('Resource error: Not a valid \"InputStream\" resource.');
      }
      let handle = obj[symbolRscHandle];
      if (!handle) {
        const rep = (obj[symbolRscRep] ?? ++captureCnt2) >>> 0;
        captureTable2.set(rep, obj);
        handle = rscTableCreateOwn(handleTable2, rep);
      }
      return handle;
    }
    ,
  })],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline11,
},
);
let trampoline12 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 12,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline12.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [_lowerFlatOwn({
    componentIdx: 0,
    tableIdx: 3,
    lowerFn: 
    function lowerImportedOwnedHost_OutputStream(obj) {
      if (!(obj instanceof OutputStream)) {
        throw new TypeError('Resource error: Not a valid \"OutputStream\" resource.');
      }
      let handle = obj[symbolRscHandle];
      if (!handle) {
        const rep = (obj[symbolRscRep] ?? ++captureCnt3) >>> 0;
        captureTable3.set(rep, obj);
        handle = rscTableCreateOwn(handleTable3, rep);
      }
      return handle;
    }
    ,
  })],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline12,
},
);
let trampoline13 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 13,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline13.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [_lowerFlatOwn({
    componentIdx: 0,
    tableIdx: 3,
    lowerFn: 
    function lowerImportedOwnedHost_OutputStream(obj) {
      if (!(obj instanceof OutputStream)) {
        throw new TypeError('Resource error: Not a valid \"OutputStream\" resource.');
      }
      let handle = obj[symbolRscHandle];
      if (!handle) {
        const rep = (obj[symbolRscRep] ?? ++captureCnt3) >>> 0;
        captureTable3.set(rep, obj);
        handle = rscTableCreateOwn(handleTable3, rep);
      }
      return handle;
    }
    ,
  })],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline13,
},
);
let trampoline14 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 14,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline14.manuallyAsync,
  paramLiftFns: [_liftFlatU64],
  resultLowerFns: [_lowerFlatOwn({
    componentIdx: 0,
    tableIdx: 0,
    lowerFn: 
    function lowerImportedOwnedHost_Pollable(obj) {
      if (!(obj instanceof Pollable)) {
        throw new TypeError('Resource error: Not a valid \"Pollable\" resource.');
      }
      let handle = obj[symbolRscHandle];
      if (!handle) {
        const rep = (obj[symbolRscRep] ?? ++captureCnt0) >>> 0;
        captureTable0.set(rep, obj);
        handle = rscTableCreateOwn(handleTable0, rep);
      }
      return handle;
    }
    ,
  })],
  hasResultPointer: false,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: null,
  stringEncoding: 'utf8',
  getMemoryFn: () => null,
  getReallocFn: undefined,
  importFn: _trampoline14,
},
);
let trampoline15 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 15,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline15.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [_lowerFlatTuple({ elemLowerMetas: [[_lowerFlatU64, 8, 8],[_lowerFlatU64, 8, 8],], size32: 16, align32: 8 })],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline15,
},
);
let trampoline16 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 16,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline16.manuallyAsync,
  paramLiftFns: [_liftFlatList({
    elemLiftFn: _liftFlatBorrow.bind(null, 0),
    elemAlign32: 4,
    elemSize32: 4,
    typedArray: undefined,
  })],
  resultLowerFns: [_lowerFlatList({
    elemLowerFn: _lowerFlatU32,
    elemSize32: 4,
    elemAlign32: 4,
  })],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: () => realloc0,
  importFn: _trampoline16,
},
);
let trampoline17 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 17,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline17.manuallyAsync,
  paramLiftFns: [_liftFlatBorrow.bind(null, 3)],
  resultLowerFns: [
  _lowerFlatResult({
    caseMetas: [
    [ 'ok', _lowerFlatU64, 16, 8, 8 ],
    [ 'err', _lowerFlatVariant({
      caseMetas: [[ "last-operation-failed", _lowerFlatOwn({
        componentIdx: 0,
        tableIdx: 1,
        lowerFn: 
        function lowerImportedOwnedHost_Error$1(obj) {
          if (!(obj instanceof Error$1)) {
            throw new TypeError('Resource error: Not a valid \"Error$1\" resource.');
          }
          let handle = obj[symbolRscHandle];
          if (!handle) {
            const rep = (obj[symbolRscRep] ?? ++captureCnt1) >>> 0;
            captureTable1.set(rep, obj);
            handle = rscTableCreateOwn(handleTable1, rep);
          }
          return handle;
        }
        ,
      }), 4, 4, 1 ],[ "closed", null, 0, 0, 0 ],],
      variantSize32: 8,
      variantAlign32: 4,
      variantPayloadOffset32: 4,
      variantFlatCount: 2,
    } ), 16, 8, 8 ],
    ],
    variantSize32: 16,
    variantAlign32: 8,
    variantPayloadOffset32: 8,
    variantFlatCount: 3,
  })
  ],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline17,
},
);
let trampoline18 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 18,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline18.manuallyAsync,
  paramLiftFns: [_liftFlatBorrow.bind(null, 3),_liftFlatList({
    elemLiftFn: _liftFlatU8,
    elemAlign32: 1,
    elemSize32: 1,
    typedArray: Uint8Array,
  })],
  resultLowerFns: [
  _lowerFlatResult({
    caseMetas: [
    [ 'ok', null, 12, 4, 4 ],
    [ 'err', _lowerFlatVariant({
      caseMetas: [[ "last-operation-failed", _lowerFlatOwn({
        componentIdx: 0,
        tableIdx: 1,
        lowerFn: 
        function lowerImportedOwnedHost_Error$1(obj) {
          if (!(obj instanceof Error$1)) {
            throw new TypeError('Resource error: Not a valid \"Error$1\" resource.');
          }
          let handle = obj[symbolRscHandle];
          if (!handle) {
            const rep = (obj[symbolRscRep] ?? ++captureCnt1) >>> 0;
            captureTable1.set(rep, obj);
            handle = rscTableCreateOwn(handleTable1, rep);
          }
          return handle;
        }
        ,
      }), 4, 4, 1 ],[ "closed", null, 0, 0, 0 ],],
      variantSize32: 8,
      variantAlign32: 4,
      variantPayloadOffset32: 4,
      variantFlatCount: 2,
    } ), 12, 4, 4 ],
    ],
    variantSize32: 12,
    variantAlign32: 4,
    variantPayloadOffset32: 4,
    variantFlatCount: 3,
  })
  ],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline18,
},
);
let trampoline19 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 19,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline19.manuallyAsync,
  paramLiftFns: [_liftFlatBorrow.bind(null, 3)],
  resultLowerFns: [
  _lowerFlatResult({
    caseMetas: [
    [ 'ok', null, 12, 4, 4 ],
    [ 'err', _lowerFlatVariant({
      caseMetas: [[ "last-operation-failed", _lowerFlatOwn({
        componentIdx: 0,
        tableIdx: 1,
        lowerFn: 
        function lowerImportedOwnedHost_Error$1(obj) {
          if (!(obj instanceof Error$1)) {
            throw new TypeError('Resource error: Not a valid \"Error$1\" resource.');
          }
          let handle = obj[symbolRscHandle];
          if (!handle) {
            const rep = (obj[symbolRscRep] ?? ++captureCnt1) >>> 0;
            captureTable1.set(rep, obj);
            handle = rscTableCreateOwn(handleTable1, rep);
          }
          return handle;
        }
        ,
      }), 4, 4, 1 ],[ "closed", null, 0, 0, 0 ],],
      variantSize32: 8,
      variantAlign32: 4,
      variantPayloadOffset32: 4,
      variantFlatCount: 2,
    } ), 12, 4, 4 ],
    ],
    variantSize32: 12,
    variantAlign32: 4,
    variantPayloadOffset32: 4,
    variantFlatCount: 3,
  })
  ],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline19,
},
);
let trampoline20 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 20,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline20.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [_lowerFlatList({
    elemLowerFn: _lowerFlatTuple({ elemLowerMetas: [[_lowerFlatStringAny, 8, 4],[_lowerFlatStringAny, 8, 4],], size32: 16, align32: 4 }),
    elemSize32: 16,
    elemAlign32: 4,
  })],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: () => realloc0,
  importFn: _trampoline20,
},
);
let trampoline21 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 21,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline21.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [
  _lowerFlatOption({
    caseMetas: [
    [ 'none', null, 0, 0, 0 ],
    [ 'some', _lowerFlatOwn({
      componentIdx: 0,
      tableIdx: 4,
      lowerFn: 
      function lowerImportedOwnedHost_TerminalInput(obj) {
        if (!(obj instanceof TerminalInput)) {
          throw new TypeError('Resource error: Not a valid \"TerminalInput\" resource.');
        }
        let handle = obj[symbolRscHandle];
        if (!handle) {
          const rep = (obj[symbolRscRep] ?? ++captureCnt4) >>> 0;
          captureTable4.set(rep, obj);
          handle = rscTableCreateOwn(handleTable4, rep);
        }
        return handle;
      }
      ,
    }), 4, 4, 1],
    ],
    variantSize32: 8,
    variantAlign32: 4,
    variantPayloadOffset32: 4,
    variantFlatCount: 2,
    payloadMaybeNull: false,
  })
  ],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline21,
},
);
let trampoline22 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 22,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline22.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [
  _lowerFlatOption({
    caseMetas: [
    [ 'none', null, 0, 0, 0 ],
    [ 'some', _lowerFlatOwn({
      componentIdx: 0,
      tableIdx: 5,
      lowerFn: 
      function lowerImportedOwnedHost_TerminalOutput(obj) {
        if (!(obj instanceof TerminalOutput)) {
          throw new TypeError('Resource error: Not a valid \"TerminalOutput\" resource.');
        }
        let handle = obj[symbolRscHandle];
        if (!handle) {
          const rep = (obj[symbolRscRep] ?? ++captureCnt5) >>> 0;
          captureTable5.set(rep, obj);
          handle = rscTableCreateOwn(handleTable5, rep);
        }
        return handle;
      }
      ,
    }), 4, 4, 1],
    ],
    variantSize32: 8,
    variantAlign32: 4,
    variantPayloadOffset32: 4,
    variantFlatCount: 2,
    payloadMaybeNull: false,
  })
  ],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline22,
},
);
let trampoline23 = _lowerImportBackwardsCompat.bind(
null,
{
  trampolineIdx: 23,
  componentIdx: 0,
  isAsync: false,
  isManualAsync: _trampoline23.manuallyAsync,
  paramLiftFns: [],
  resultLowerFns: [
  _lowerFlatOption({
    caseMetas: [
    [ 'none', null, 0, 0, 0 ],
    [ 'some', _lowerFlatOwn({
      componentIdx: 0,
      tableIdx: 5,
      lowerFn: 
      function lowerImportedOwnedHost_TerminalOutput(obj) {
        if (!(obj instanceof TerminalOutput)) {
          throw new TypeError('Resource error: Not a valid \"TerminalOutput\" resource.');
        }
        let handle = obj[symbolRscHandle];
        if (!handle) {
          const rep = (obj[symbolRscRep] ?? ++captureCnt5) >>> 0;
          captureTable5.set(rep, obj);
          handle = rscTableCreateOwn(handleTable5, rep);
        }
        return handle;
      }
      ,
    }), 4, 4, 1],
    ],
    variantSize32: 8,
    variantAlign32: 4,
    variantPayloadOffset32: 4,
    variantFlatCount: 2,
    payloadMaybeNull: false,
  })
  ],
  hasResultPointer: true,
  funcTypeIsAsync: false,
  getCallbackFn: () => null,
  getPostReturnFn: () => null,
  isCancellable: false,
  memoryIdx: 0,
  stringEncoding: 'utf8',
  getMemoryFn: () => memory0,
  getReallocFn: undefined,
  importFn: _trampoline23,
},
);

const $init = (() => {
  let gen= (function* _initGenerator () {
    const module0 = fetchCompile(new URL('./bindgen.core.wasm', import.meta.url));
    Promise.resolve(module0).catch(() => {});
    const module1 = base64Compile('AGFzbQEAAAABGwVgAX8AYAN/f38AYAJ/fwBgBH9/f38AYAF/AAMLCgABAgMCAAAAAAQEBQFwAQoKBzQLATAAAAExAAEBMgACATMAAwE0AAQBNQAFATYABgE3AAcBOAAIATkACQgkaW1wb3J0cwEACnMKCQAgAEEAEQAACw0AIAAgASACQQERAQALCwAgACABQQIRAgALDwAgACABIAIgA0EDEQMACwsAIAAgAUEEEQIACwkAIABBBREAAAsJACAAQQYRAAALCQAgAEEHEQAACwkAIABBCBEAAAsJACAAQQkRBAALAC8JcHJvZHVjZXJzAQxwcm9jZXNzZWQtYnkBDXdpdC1jb21wb25lbnQHMC4yNDYuMg');
    Promise.resolve(module1).catch(() => {});
    const module2 = base64Compile('AGFzbQEAAAABGwVgAX8AYAN/f38AYAJ/fwBgBH9/f38AYAF/AAJCCwABMAAAAAExAAEAATIAAgABMwADAAE0AAIAATUAAAABNgAAAAE3AAAAATgAAAABOQAEAAgkaW1wb3J0cwFwAQoKCRABAEEACwoAAQIDBAUGBwgJAC8JcHJvZHVjZXJzAQxwcm9jZXNzZWQtYnkBDXdpdC1jb21wb25lbnQHMC4yNDYuMg');
    Promise.resolve(module2).catch(() => {});
    const instanceFlags0 = new WebAssembly.Global({ value: "i32", mutable: true }, 1);
    INSTANCE_FLAGS.set(0, instanceFlags0);
    ({ exports: exports0 } = yield instantiateCore(yield module1));
    ({ exports: exports1 } = yield instantiateCore(yield module0, {
      "[export]local:bindgen/gamma": {
        "[resource-drop]context": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline1), true), { _jcoMaySuspend: false }),
        "[resource-new]context": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline0), true), { _jcoMaySuspend: false }),
      },
      "wasi:cli/environment@0.2.0": {
        "get-environment": Object.assign(exports0["5"], { _jcoMaySuspend: false }),
      },
      "wasi:cli/exit@0.2.0": {
        exit: Object.assign(_guardTrap(0, trampoline8, false), { _jcoMaySuspend: false }),
      },
      "wasi:cli/stderr@0.2.0": {
        "get-stderr": Object.assign(_guardTrap(0, trampoline13, false), { _jcoMaySuspend: false }),
      },
      "wasi:cli/stdin@0.2.0": {
        "get-stdin": Object.assign(_guardTrap(0, trampoline11, false), { _jcoMaySuspend: false }),
      },
      "wasi:cli/stdout@0.2.0": {
        "get-stdout": Object.assign(_guardTrap(0, trampoline12, false), { _jcoMaySuspend: false }),
      },
      "wasi:cli/terminal-input@0.2.0": {
        "[resource-drop]terminal-input": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline6), true), { _jcoMaySuspend: false }),
      },
      "wasi:cli/terminal-output@0.2.0": {
        "[resource-drop]terminal-output": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline7), true), { _jcoMaySuspend: false }),
      },
      "wasi:cli/terminal-stderr@0.2.0": {
        "get-terminal-stderr": Object.assign(exports0["8"], { _jcoMaySuspend: false }),
      },
      "wasi:cli/terminal-stdin@0.2.0": {
        "get-terminal-stdin": Object.assign(exports0["6"], { _jcoMaySuspend: false }),
      },
      "wasi:cli/terminal-stdout@0.2.0": {
        "get-terminal-stdout": Object.assign(exports0["7"], { _jcoMaySuspend: false }),
      },
      "wasi:clocks/monotonic-clock@0.2.0": {
        "subscribe-duration": Object.assign(_guardTrap(0, trampoline14, false), { _jcoMaySuspend: false }),
      },
      "wasi:io/error@0.2.0": {
        "[resource-drop]error": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline2), true), { _jcoMaySuspend: false }),
      },
      "wasi:io/poll@0.2.0": {
        "[method]pollable.block": Object.assign(_guardTrap(0, trampoline9, false), { _jcoMaySuspend: false }),
        "[resource-drop]pollable": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline3), true), { _jcoMaySuspend: false }),
        poll: Object.assign(exports0["1"], { _jcoMaySuspend: false }),
      },
      "wasi:io/streams@0.2.0": {
        "[method]output-stream.blocking-flush": Object.assign(exports0["4"], { _jcoMaySuspend: false }),
        "[method]output-stream.check-write": Object.assign(exports0["2"], { _jcoMaySuspend: false }),
        "[method]output-stream.subscribe": Object.assign(_guardTrap(0, trampoline10, false), { _jcoMaySuspend: false }),
        "[method]output-stream.write": Object.assign(exports0["3"], { _jcoMaySuspend: false }),
        "[resource-drop]input-stream": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline4), true), { _jcoMaySuspend: false }),
        "[resource-drop]output-stream": Object.assign(_guardTrap(0, _guardMayLeave(0, trampoline5), true), { _jcoMaySuspend: false }),
      },
      "wasi:random/insecure-seed@0.2.9": {
        "insecure-seed": Object.assign(exports0["0"], { _jcoMaySuspend: false }),
      },
    }));
    memory0 = exports1.memory;
    realloc0 = (oldPtr, oldSize, align, newSize) => exports1.cabi_realloc(oldPtr, oldSize, align, newSize) >>> 0;
    
    try {
      const realloc0Promising = WebAssembly.promising(exports1.cabi_realloc);
      realloc0Async = async (oldPtr, oldSize, align, newSize) => (await realloc0Promising(oldPtr, oldSize, align, newSize)) >>> 0;
    } catch(err) {
      realloc0Async = realloc0;
    }
    
    ({ exports: exports2 } = yield instantiateCore(yield module2, {
      "": {
        $imports: exports0.$imports,
        "0": Object.assign(_guardTrap(0, trampoline15, false), { _jcoMaySuspend: false }),
        "1": Object.assign(_guardTrap(0, trampoline16, false), { _jcoMaySuspend: false }),
        "2": Object.assign(_guardTrap(0, trampoline17, false), { _jcoMaySuspend: false }),
        "3": Object.assign(_guardTrap(0, trampoline18, false), { _jcoMaySuspend: false }),
        "4": Object.assign(_guardTrap(0, trampoline19, false), { _jcoMaySuspend: false }),
        "5": Object.assign(_guardTrap(0, trampoline20, false), { _jcoMaySuspend: false }),
        "6": Object.assign(_guardTrap(0, trampoline21, false), { _jcoMaySuspend: false }),
        "7": Object.assign(_guardTrap(0, trampoline22, false), { _jcoMaySuspend: false }),
        "8": Object.assign(_guardTrap(0, trampoline23, false), { _jcoMaySuspend: false }),
        "9": Object.assign(exports1["local:bindgen/gamma#[dtor]context"], { _jcoMaySuspend: false }),
      },
    }));
    postReturn0 = exports1["cabi_post_generate-ast"];
    
    try {
      postReturn0Async = WebAssembly.promising(exports1["cabi_post_generate-ast"]);
    } catch(err) {
      postReturn0Async = exports1["cabi_post_generate-ast"];
    }
    
    postReturn1 = exports1.cabi_post_demangle;
    
    try {
      postReturn1Async = WebAssembly.promising(exports1.cabi_post_demangle);
    } catch(err) {
      postReturn1Async = exports1.cabi_post_demangle;
    }
    
    postReturn2 = exports1["cabi_post_local:bindgen/wave#parse"];
    
    try {
      postReturn2Async = WebAssembly.promising(exports1["cabi_post_local:bindgen/wave#parse"]);
    } catch(err) {
      postReturn2Async = exports1["cabi_post_local:bindgen/wave#parse"];
    }
    
    postReturn3 = exports1["cabi_post_local:bindgen/gamma#[method]context.elab"];
    
    try {
      postReturn3Async = WebAssembly.promising(exports1["cabi_post_local:bindgen/gamma#[method]context.elab"]);
    } catch(err) {
      postReturn3Async = exports1["cabi_post_local:bindgen/gamma#[method]context.elab"];
    }
    
    postReturn4 = exports1["cabi_post_local:bindgen/gamma#[method]context.take"];
    
    try {
      postReturn4Async = WebAssembly.promising(exports1["cabi_post_local:bindgen/gamma#[method]context.take"]);
    } catch(err) {
      postReturn4Async = exports1["cabi_post_local:bindgen/gamma#[method]context.take"];
    }
    
    postReturn5 = exports1["cabi_post_local:bindgen/gamma#[method]context.choices"];
    
    try {
      postReturn5Async = WebAssembly.promising(exports1["cabi_post_local:bindgen/gamma#[method]context.choices"]);
    } catch(err) {
      postReturn5Async = exports1["cabi_post_local:bindgen/gamma#[method]context.choices"];
    }
    
    postReturn6 = exports1["cabi_post_local:bindgen/gamma#[method]context.bindings"];
    
    try {
      postReturn6Async = WebAssembly.promising(exports1["cabi_post_local:bindgen/gamma#[method]context.bindings"]);
    } catch(err) {
      postReturn6Async = exports1["cabi_post_local:bindgen/gamma#[method]context.bindings"];
    }
    
    exports1GenerateAst = exports1["generate-ast"];
    exports1Demangle = exports1.demangle;
    waveFormat = exports1["local:bindgen/wave#format"];
    waveParse = exports1["local:bindgen/wave#parse"];
    gammaConstructorContext = exports1["local:bindgen/gamma#[constructor]context"];
    gammaMethodContextRelate = exports1["local:bindgen/gamma#[method]context.relate"];
    gammaMethodContextElab = exports1["local:bindgen/gamma#[method]context.elab"];
    gammaMethodContextBind = exports1["local:bindgen/gamma#[method]context.bind"];
    gammaMethodContextTake = exports1["local:bindgen/gamma#[method]context.take"];
    gammaMethodContextEndScope = exports1["local:bindgen/gamma#[method]context.end-scope"];
    gammaMethodContextLabelOf = exports1["local:bindgen/gamma#[method]context.label-of"];
    gammaMethodContextChoices = exports1["local:bindgen/gamma#[method]context.choices"];
    gammaMethodContextBindings = exports1["local:bindgen/gamma#[method]context.bindings"];
    gammaRuleOf = exports1["local:bindgen/gamma#rule-of"];
  })();
  let promise, resolve, reject;
  function normalizeInstantiationError(e) {
    // Native JSPI rejects a suspending import called from a
    // core start function before entering its JS wrapper.
    // At component instantiation time that always means the
    // implicit synchronous task attempted to block.
    if (typeof WebAssembly !== 'undefined' && typeof WebAssembly.SuspendError === 'function' && e instanceof WebAssembly.SuspendError) {
      return new WebAssembly.RuntimeError('cannot block a synchronous task before returning');
    }
    return e;
  }
  function runNext(value) {
    try {
      let done;
      do {
        ({ value, done } = gen.next(value));
      } while (!(value instanceof Promise) && !done);
      if (done) {
        if (resolve) resolve(value);
        else return value;
      }
      if (!promise) promise = new Promise((_resolve, _reject) => (resolve = _resolve, reject= _reject));
      value.then(runNext, e => reject(normalizeInstantiationError(e)));
    }
    catch (e) {
      e = normalizeInstantiationError(e);
      if (reject) reject(e);
      else throw e;
    }
  }
  const maybeSyncReturn = runNext(null);
  return promise || maybeSyncReturn;
})();

await $init;
const gamma = {
  Context: Context,
  ruleOf: ruleOf,
  
};
const wave = {
  format: format,
  parse: parse,
  
};

export { gamma, wave, demangle, generateAst, gamma as "local:bindgen/gamma", wave as "local:bindgen/wave",  }
export const _util = {
  
}

