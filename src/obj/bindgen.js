"use components";
const $cm$RESOURCE_TABLE_FLAG = 1 << 30;
function $cm$checkedEntryValue(context, table, handle, scope) {
	const value = table[handle * 2 + 1];
	if (value === void 0 || (scope & 0x40000000) !== 0) {
		const owner = table._resourcePeers?.find((peer) => peer[handle * 2 + 1] !== void 0 && (peer[handle * 2] & 0x40000000) === 0);
		if (owner) throw new context.RuntimeError(`handle index ${handle} used with the wrong type, expected ${table._resourceKind} but found a different ${owner._resourceKind}`);
		throw new context.RuntimeError(`unknown handle index ${handle >>> 0}`);
	}
	return value;
}
function $cm$promiseWithResolvers() {
	if (Promise.withResolvers) return Promise.withResolvers();
	let resolve;
	let reject;
	return {
		promise: new Promise((res, rej) => {
			resolve = res;
			reject = rej;
		}),
		resolve,
		reject
	};
}
function $cm$isPromiseLike(value) {
	return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}
const $cm$initializeTaskRegisters = () => ({});
function $cm$withConstructorStatics(constructor, statics) {
	Object.defineProperties(constructor, statics);
	return constructor;
}
function $cm$onNextMacrotask(callback) {
	if (typeof MessageChannel === "function") {
		const channel = new MessageChannel();
		let cancelled = false;
		channel.port1.onmessage = () => {
			channel.port1.close();
			if (!cancelled) callback();
		};
		channel.port2.postMessage(null);
		return () => {
			cancelled = true;
			channel.port1.close();
		};
	}
	const handle = setTimeout(callback, 0);
	return () => clearTimeout(handle);
}
const $cm$reportTrap = (context, err) => {
	const { storeTrap, RuntimeError } = context;
	if (storeTrap.onTrap === null || storeTrap.stopped) return;
	if (!(err instanceof RuntimeError) || storeTrap.trapsReported.has(err)) return;
	storeTrap.trapsReported.add(err);
	const trap = $cm$normalizeCoreTrap(context.normalization, err);
	try {
		storeTrap.onTrap(trap);
	} catch (e) {
		queueMicrotask(() => {
			throw e;
		});
	}
};
function $cm$isIdle(context) {
	if (context.storeTrap.error !== null) return true;
	for (const [componentIdx, metas] of context.tasks) if (componentIdx !== -1 && metas.length > 0) return false;
	return true;
}
const $cm$checkIdle = (context) => {
	context.checkCalls?.();
	const { idleWaiters } = context.storeAsyncState;
	if (idleWaiters.size === 0 || !$cm$isIdle(context)) return;
	const waiters = [...idleWaiters];
	idleWaiters.clear();
	for (const resolve of waiters) resolve();
};
const $cm$whenIdle = (context) => {
	if ($cm$isIdle(context)) return Promise.resolve();
	return new Promise((resolve) => {
		context.storeAsyncState.idleWaiters.add(resolve);
	});
};
const $cm$stopInstance = (context) => {
	const { storeTrap, storeAsyncState, asyncState, symbolDispose } = context;
	if (storeTrap.stopped) return;
	storeTrap.stopped = true;
	const err = new context.RuntimeError("component instance has been stopped");
	storeTrap.error ??= err;
	clearTimeout(storeAsyncState.deadlockCheck);
	storeAsyncState.deadlockCheck = null;
	for (const state of asyncState.values()) state.markTrapped(err);
	for (const reject of storeTrap.stopWaiters) reject(err);
	storeTrap.stopWaiters.clear();
	const pending = [...context.tasks.values()].flat().map((meta) => meta.task);
	for (const task of pending) task.stop(err);
	for (const state of asyncState.values()) state.stop();
	const errors = [];
	for (const channels of context.channels) for (let i = 2, data = channels.data(); i < data.length; i += 2) {
		const channel = data[i];
		if (channel === void 0 || channel === context.RepTable.FREE) continue;
		try {
			channel.onInstanceStop?.();
		} catch (e) {
			errors.push(e);
		}
	}
	const resources = new Set();
	for (const { handles, captures } of storeTrap.resourceTables) for (let i = 2; i < handles.length; i += 2) {
		if ((handles[i] & $cm$tableFlag) !== 0 || !(handles[i + 1] >= $cm$tableOwn)) continue;
		const resource = captures.get(handles[i + 1] - $cm$tableOwn);
		if (resource !== void 0) resources.add(resource);
	}
	for (const { captures } of storeTrap.resourceTables) captures.clear();
	storeTrap.resourceTables.length = 0;
	for (const resource of resources) {
		if (storeTrap.disposed.has(resource)) continue;
		try {
			resource[symbolDispose]?.();
		} catch (error) {
			errors.push(error);
		}
	}
	if (errors.length) throw new AggregateError(errors, "failed to dispose stopped instance resources");
};
const $cm$initializeInstanceFlags = () => new Map();
const $cm$initializeStoreTrap = (onTrap = null) => ({
	error: null,
	stopped: false,
	resourceTables: [],
	stopWaiters: new Set(),
	disposed: new WeakSet(),
	onTrap,
	trapsReported: new WeakSet()
});
const $cm$initializeStoreAsyncState = () => ({
	deadlockCheck: null,
	pendingHostOperations: 0,
	hostOperationsByComponent: null,
	hostWakeupScheduled: false,
	idleWaiters: new Set(),
	syncCalls: [],
	heldResumptions: []
});
const $cm$initializeComponentAsyncStates = () => new Map();
const $cm$initializeCoreTrapMessages = (messages) => new Map(Object.entries(messages));
function $cm$normalizeCoreTrap(context, err) {
	const { RuntimeError, messages: trapMessages } = context;
	if (!(err instanceof RuntimeError)) return err;
	const message = trapMessages.get(err.message);
	if (message !== void 0) err.message = message;
	return err;
}
function $cm$describeTask(task) {
	return {
		taskID: task.id(),
		componentIdx: task.componentIdx(),
		state: task.taskState(),
		rootTaskID: task.getRootTask().id()
	};
}
function $cm$attachDeadlockDetail(err, pendingHostOperations, suspendedTasks, exitedTasks, unresolvedRoots) {
	err.deadlockDetail = {
		pendingHostOperations,
		suspendedTasks: [...suspendedTasks].map($cm$describeTask),
		exitedTasks: [...exitedTasks].map($cm$describeTask),
		unresolvedRootTaskIDs: [...unresolvedRoots].map((root) => root.id())
	};
}
function $cm$checkForDeadlock(context) {
	const { storeAsyncState, storeTrap, asyncState } = context;
	if (storeAsyncState.deadlockCheck !== null || storeTrap.error !== null) return;
	storeAsyncState.deadlockCheck = setTimeout(() => {
		storeAsyncState.deadlockCheck = null;
		if (storeTrap.error !== null) return;
		if ($cm$currentSyncCall(storeAsyncState) !== void 0) {
			$cm$checkSyncCallBlocked(context);
			return;
		}
		if (storeAsyncState.pendingHostOperations > 0) return;
		for (const state of asyncState.values()) if (state.hasPendingSchedulerWork()) {
			state.runTickLoop();
			return;
		}
		$cm$trapBlockedStore(context, void 0);
	}, 0);
}
function $cm$currentSyncCall(storeAsyncState) {
	const call = storeAsyncState.syncCalls.at(-1);
	if (call === void 0 || call.task.isResolvedState() || call.task.isRejected()) return;
	return call;
}
function $cm$checkSyncCallBlocked(context) {
	const { storeAsyncState, storeTrap, asyncState } = context;
	if (storeTrap.error !== null || storeTrap.stopped) return false;
	const call = $cm$currentSyncCall(storeAsyncState);
	if (call === void 0) return false;
	const hostOperations = storeAsyncState.hostOperationsByComponent;
	if (hostOperations?.has(call.componentIdx) || hostOperations?.has(-1)) return false;
	for (const state of asyncState.values()) {
		if (state.componentIdx() === call.componentIdx && state.hasSyncCallCandidate()) return false;
		if (state.hasRunningStackWithin(call)) return false;
	}
	$cm$trapBlockedStore(context, call);
	return true;
}
function $cm$trapBlockedStore(context, syncCall) {
	const { RuntimeError, storeAsyncState, storeTrap, asyncState } = context;
	const suspendedTasks = new Set();
	for (const state of asyncState.values()) for (const meta of state.suspendedTaskMetas()) suspendedTasks.add(meta.task);
	const unresolvedRoots = new Set();
	for (const task of suspendedTasks) {
		const root = task.getRootTask();
		if (!root.isResolvedState()) unresolvedRoots.add(root);
	}
	const exitedTasks = new Set();
	for (const state of asyncState.values()) for (const task of state.unresolvedExitedTasks()) {
		exitedTasks.add(task);
		unresolvedRoots.add(task.getRootTask());
	}
	if (syncCall !== void 0) unresolvedRoots.add(syncCall.task.getRootTask());
	if (unresolvedRoots.size === 0) return;
	const err = new RuntimeError(syncCall === void 0 ? "wasm trap: deadlock detected: event loop cannot make further progress" : "cannot block a synchronous task before returning");
	$cm$attachDeadlockDetail(err, storeAsyncState.pendingHostOperations, suspendedTasks, exitedTasks, unresolvedRoots);
	storeTrap.error = err;
	for (const root of unresolvedRoots) {
		root.setErrored(err);
		root.reject(err);
	}
	for (const task of [...suspendedTasks, ...exitedTasks]) if (!task.isResolvedState() && unresolvedRoots.has(task.getRootTask())) {
		task.setErrored(err);
		task.reject(err);
	}
	for (const state of asyncState.values()) state.markTrapped(err);
	for (const state of asyncState.values()) {
		state.abandonLockWaiters();
		state.abandonEntrySlotWaiters();
	}
	for (const state of asyncState.values()) state.runTickLoop();
}
function $cm$isWithinSyncCall(task, call) {
	let current = task;
	for (;;) {
		if (current === call.task || current.componentIdx() === call.componentIdx) return true;
		const subtask = current.getParentSubtask();
		if (!subtask || subtask.isAsync) return false;
		current = subtask.getParentTask();
	}
}
function $cm$trackHostOperation(context, operation, componentIdx) {
	const { storeAsyncState, asyncState, symbolDispose, storeTrap } = context;
	if (storeTrap.stopped) throw storeTrap.error;
	const result = operation();
	if (!$cm$isPromiseLike(result)) {
		if (storeTrap.stopped) throw storeTrap.error;
		return result;
	}
	return $cm$trackHostPromise(context, result, storeTrap, storeAsyncState, asyncState, symbolDispose, componentIdx);
}
function $cm$trackHostPromise(context, result, storeTrap, storeAsyncState, asyncState, symbolDispose, componentIdx) {
	storeAsyncState.pendingHostOperations++;
	const owner = componentIdx ?? -1;
	const byComponent = storeAsyncState.hostOperationsByComponent ??= new Map();
	byComponent.set(owner, (byComponent.get(owner) ?? 0) + 1);
	let rejectStopped;
	const stopped = new Promise((_, reject) => {
		rejectStopped = reject;
	});
	storeTrap.stopWaiters.add(rejectStopped);
	if (storeTrap.stopped) rejectStopped(storeTrap.error);
	const tracked = Promise.race([result, stopped]).finally(() => {
		storeTrap.stopWaiters.delete(rejectStopped);
		storeAsyncState.pendingHostOperations--;
		const remaining = (byComponent.get(owner) ?? 0) - 1;
		if (remaining > 0) byComponent.set(owner, remaining);
		else byComponent.delete(owner);
		if (storeAsyncState.pendingHostOperations < 0) throw new Error("negative pending host operation count");
		if (!storeAsyncState.hostWakeupScheduled) {
			storeAsyncState.hostWakeupScheduled = true;
			queueMicrotask(() => {
				storeAsyncState.hostWakeupScheduled = false;
				if (storeTrap.stopped) return;
				for (const state of asyncState.values()) state.runTickLoop();
				$cm$checkForDeadlock(context);
			});
		}
	});
	for (const sym of [Symbol.asyncDispose, symbolDispose]) if (typeof sym === "symbol" && typeof result[sym] === "function") tracked[sym] = () => result[sym]();
	return tracked;
}
function $cm$checkMayLeave(context, componentIdx) {
	const { RuntimeError, instanceFlags } = context;
	if (instanceFlags.get(componentIdx)?.value !== 1) throw new RuntimeError("cannot leave component instance");
}
function $cm$guardMayLeave(context, componentIdx, fn) {
	return function(...args) {
		$cm$checkMayLeave(context, componentIdx);
		return fn.apply(this, args);
	};
}
function $cm$recordTrap(context, componentIdx, err, convertsRangeErrors = false) {
	const { RuntimeError, registers: currentTaskMeta } = context;
	if (convertsRangeErrors && err instanceof RangeError) err = new RuntimeError("out of bounds memory access");
	if (err instanceof RuntimeError) {
		const idx = componentIdx ?? currentTaskMeta.current?.componentIdx;
		if (idx !== void 0 && idx !== null) $cm$getOrCreateAsyncState(context.lookup, idx).markTrapped(err);
	}
	return err;
}
function $cm$guardTrap(context, componentIdx, fn, convertsRangeErrors = false) {
	return function(...args) {
		try {
			return fn.apply(this, args);
		} catch (err) {
			throw $cm$recordTrap(context, componentIdx, err, convertsRangeErrors);
		}
	};
}
function $cm$getOrCreateAsyncState(context, componentIdx) {
	const { asyncState, ComponentAsyncState } = context;
	let state = asyncState.get(componentIdx);
	if (state === void 0 && !asyncState.has(componentIdx)) {
		state = new ComponentAsyncState({ componentIdx });
		asyncState.set(componentIdx, state);
	}
	return state;
}
const $cm$TICK_DONE = "done";
const $cm$TICK_RESUMED = "resumed";
const $cm$TICK_IDLE = "idle";
const $cm$IDLE_POLL_MS = 10;
function $cm$afterDelay(callback, ms) {
	const handle = setTimeout(callback, ms);
	return () => clearTimeout(handle);
}
function $cm$defineComponentAsyncState() {
	return class ComponentAsyncState {
		#$16;
		static EVENT_HANDLER_EVENTS = ["backpressure-change"];
		static TickResult = {
			DONE: $cm$TICK_DONE,
			RESUMED: $cm$TICK_RESUMED,
			IDLE: $cm$TICK_IDLE
		};
		#$15;
		#$b = false;
		#$8d;
		#$4f = null;
		#$50 = [];
		#$56 = 0;
		#$21 = null;
		#$24 = [];
		#$23 = null;
		#$4e = false;
		#$62 = 0;
		#$8b = new Map();
		#$96 = new Set();
		#$26 = null;
		#$95 = false;
		#$94 = null;
		#$3 = 0;
		#$4 = 0n;
		#$31 = [];
		#$54 = 0n;
		#$92 = null;
		#$57;
		#$51 = true;
		handles;
		subtasks;
		threads;
		constructor(context, args) {
			this.#$16 = context;
			this.#$15 = args.componentIdx;
			this.handles = new this.#$16.RepTable({
				target: `component [${this.#$15}] handles (waitable objects)`,
				space: $cm$getHandleIndexSpace(this.#$16.indexSpaces, this.#$15)
			});
			this.subtasks = new this.#$16.RepTable({ target: `component [${this.#$15}] subtasks` });
			this.threads = new this.#$16.RepTable({ target: `component [${this.#$15}] threads` });
		}
		componentIdx() {
			return this.#$15;
		}
		get mayLeave() {
			const flags = this.#$16.instanceFlags.get(this.#$15);
			return flags === void 0 ? this.#$51 : flags.value === 1;
		}
		set mayLeave(value) {
			if (typeof value !== "boolean") throw new TypeError("mayLeave must be a boolean");
			this.#$51 = value;
			const flags = this.#$16.instanceFlags.get(this.#$15);
			if (flags !== void 0) flags.value = value ? 1 : 0;
		}
		errored() {
			return this.#$26 !== null;
		}
		setErrored(err) {
			if (this.#$26) return;
			if (!err) err = Object.assign(new Error("error elswehere (see other component instance error)"), { componentIdx: this.#$15 });
			this.#$26 = err;
		}
		markTrapped(err) {
			if (!(err instanceof this.#$16.RuntimeError)) return false;
			const trap = $cm$normalizeCoreTrap(this.#$16.normalization, err);
			this.#$95 = true;
			if (this.#$94 === null) this.#$94 = trap;
			if (this.#$16.storeTrap.error === null) this.#$16.storeTrap.error = trap;
			this.#$16.reportTrap?.(trap);
			this.#$16.checkIdle?.();
			return true;
		}
		isTrapped() {
			return this.#$95;
		}
		throwIfInterrupted() {
			if (this.#$16.storeTrap.stopped) throw this.#$16.storeTrap.error;
			if (this.#$95) throw this.#$94 ?? new this.#$16.RuntimeError(this.#$16.cannotEnter);
		}
		throwIfTrapped() {
			if (this.#$16.storeTrap.stopped) throw this.#$16.storeTrap.error;
			if (this.#$95) throw new this.#$16.RuntimeError(this.#$16.cannotEnter);
		}
		callingSyncImport(val) {
			if (val === void 0) return this.#$b;
			if (typeof val !== "boolean") throw new TypeError("invalid setting for async import");
			const prev = this.#$b;
			this.#$b = val;
			if (prev === true && this.#$b === false) this.#notifySyncImportEnd();
		}
		#notifySyncImportEnd() {
			const existing = this.#$8d;
			this.#$8d = void 0;
			existing?.resolve();
		}
		async waitForSyncImportCallEnd() {
			await (this.#$8d ??= $cm$promiseWithResolvers()).promise;
		}
		setBackpressure(v) {
			this.#$3 = v;
			for (const handler of this.#$31.filter((handler) => handler.event === "backpressure-change")) handler.fn(v);
			return this.#$3;
		}
		getBackpressure() {
			return this.#$3;
		}
		incrementBackpressure() {
			const current = this.#$3;
			if (current < 0 || current > 2 ** 16) throw new Error(`invalid current backpressure value [${current}]`);
			const newValue = this.getBackpressure() + 1;
			if (newValue >= 2 ** 16) throw new this.#$16.RuntimeError("backpressure counter overflow");
			return this.setBackpressure(newValue);
		}
		decrementBackpressure() {
			const current = this.#$3;
			if (current < 0 || current > 2 ** 16) throw new Error(`invalid current backpressure value [${current}]`);
			const newValue = current - 1;
			if (newValue < 0) throw new this.#$16.RuntimeError("backpressure counter underflow");
			return this.setBackpressure(newValue);
		}
		hasBackpressure() {
			return this.#$3 > 0;
		}
		waitForBackpressure() {
			if (!this.hasBackpressure()) return Promise.resolve(null);
			this.addBackpressureWaiter();
			return new Promise((resolve) => {
				let pending = true;
				const handlerID = this.registerHandler({
					event: "backpressure-change",
					fn: (bp) => {
						if (bp !== 0 || !pending) return;
						pending = false;
						this.removeHandler({
							event: "backpressure-change",
							handlerID
						});
						this.removeBackpressureWaiter();
						resolve(null);
					}
				});
			});
		}
		registerHandler(args) {
			const { event, fn } = args;
			if (!event) throw new Error("missing handler event");
			if (!fn) throw new Error("missing handler fn");
			if (!ComponentAsyncState.EVENT_HANDLER_EVENTS.includes(event)) throw new Error(`unrecognized event handler [${event}]`);
			const handlerID = this.#$54++;
			this.#$31.push({
				id: handlerID,
				fn,
				event
			});
			return handlerID;
		}
		removeHandler(args) {
			const { event, handlerID } = args;
			this.#$31 = this.#$31.filter((handler) => handler.event !== event || handler.id !== handlerID);
		}
		getBackpressureWaiters() {
			return this.#$4;
		}
		addBackpressureWaiter() {
			this.#$4++;
		}
		removeBackpressureWaiter() {
			this.#$4--;
			if (this.#$4 < 0) throw new Error("unexepctedly negative number of backpressure waiters");
		}
		isExclusivelyLocked() {
			return this.#$4f !== null;
		}
		exclusivelyLockedBy(taskID) {
			return this.#$4f === taskID;
		}
		exclusiveLock(taskID) {
			if (taskID === void 0 || taskID === null) throw new Error("exclusive lock requires the acquiring task id");
			if (this.#$4f !== null) throw new Error(`component [${this.#$15}] exclusive lock held by task [${this.#$4f}], requested by [${taskID}]`);
			this.#$4f = taskID;
		}
		acquireExclusiveLock(taskID) {
			if (taskID === void 0 || taskID === null) throw new Error("exclusive lock requires the acquiring task id");
			if (this.#$4f === null) {
				this.#$4f = taskID;
				return;
			}
			if (this.#$4f === taskID) throw new Error(`task [${taskID}] already holds the lock for component [${this.#$15}]`);
			return new Promise((resolve) => {
				this.#$50.push({
					taskID,
					resolve
				});
			});
		}
		numWaitingToEnter() {
			return this.#$56;
		}
		addWaitingToEnter() {
			this.#$56++;
		}
		removeWaitingToEnter() {
			if (this.#$56 === 0) throw new Error("unexpectedly negative number of tasks waiting to enter");
			this.#$56--;
		}
		hasEnteringTask() {
			return this.#$21 !== null;
		}
		entrySlotBusy(taskID) {
			if (this.#$21 !== null) return true;
			if (this.#$23 !== null) return this.#$23 !== taskID;
			return this.#$24.length > 0;
		}
		waitForEntrySlot(taskID) {
			return new Promise((resolve) => {
				this.#$24.push({
					taskID,
					resolve
				});
			});
		}
		passEntrySlot(taskID) {
			if (this.#$23 !== taskID) return false;
			this.#$23 = null;
			this.#handOffEntrySlot();
			return true;
		}
		#handOffEntrySlot() {
			if (this.#$21 !== null || this.#$23 !== null) return;
			const next = this.#$24.shift();
			if (!next) {
				if (this.#$8b.size > 0) this.runTickLoop();
				return;
			}
			this.#$23 = next.taskID;
			next.resolve();
		}
		abandonEntrySlotWaiters() {
			this.#$23 = null;
			for (const waiter of this.#$24.splice(0)) waiter.resolve();
		}
		beginEntry(taskID) {
			if (this.#$21 !== null) throw new Error(`task [${taskID}] cannot enter component [${this.#$15}] while task [${this.#$21}] is entering`);
			if (this.#$23 === taskID) this.#$23 = null;
			this.#$21 = taskID;
		}
		endEntry(taskID) {
			if (this.#$21 !== taskID) return false;
			this.#$21 = null;
			this.#handOffEntrySlot();
			return true;
		}
		abandonLockWaiters() {
			const waiters = this.#$50.splice(0);
			for (const waiter of waiters) waiter.resolve();
		}
		cancelExclusiveLockWaiter(taskID) {
			const idx = this.#$50.findIndex((waiter) => waiter.taskID === taskID);
			if (idx === -1) return false;
			const [waiter] = this.#$50.splice(idx, 1);
			waiter.resolve();
			return true;
		}
		exclusiveRelease(taskID) {
			if (this.#$4f !== taskID) return false;
			this.#$4f = null;
			const handlers = this.#$57;
			if (handlers?.callbacks.length) {
				while (handlers.next < handlers.callbacks.length) {
					const index = handlers.next++;
					const fn = handlers.callbacks[index];
					handlers.callbacks[index] = void 0;
					try {
						fn();
					} catch (err) {
						throw err;
					}
				}
				handlers.callbacks.length = 0;
				handlers.next = 0;
			}
			this.#scheduleLockHandoff();
			return true;
		}
		#scheduleLockHandoff() {
			if (this.#$4e || this.#$50.length === 0) return;
			this.#$4e = true;
			queueMicrotask(() => {
				this.#$4e = false;
				if (this.#$4f !== null) return;
				const next = this.#$50.shift();
				if (!next) return;
				this.#$4f = next.taskID;
				next.resolve();
			});
		}
		onNextExclusiveRelease(fn) {
			(this.#$57 ??= {
				callbacks: [],
				next: 0
			}).callbacks.push(fn);
		}
		async waitForExclusiveRelease() {
			while (this.isExclusivelyLocked()) await new Promise((resolve) => this.onNextExclusiveRelease(resolve));
		}
		#getSuspendedTaskMeta(taskID) {
			const metas = [...this.#$8b.values()].filter((meta) => meta.thread.taskID() === taskID);
			return metas.find((meta) => meta.cancellable && this.suspendedThreadReady(meta.thread)) ?? metas[0];
		}
		suspendTask(args) {
			const { task, ...opts } = args;
			task.endInitialInvocationOnBlock();
			return this.suspendThread({
				thread: task.defaultThread(),
				...opts
			});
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
			for (const meta of this.#$8b.values()) yield {
				...meta,
				task: meta.thread.task()
			};
		}
		noteUnresolvedExit(task) {
			this.#$96.add(task);
			$cm$checkForDeadlock(this.#$16.deadlock);
		}
		*unresolvedExitedTasks() {
			for (const task of this.#$96) {
				const root = task.getRootTask();
				if (root.isResolvedState() || root.isRejected()) this.#$96.delete(task);
				else yield task;
			}
		}
		#removeSuspendedThreadMeta(thread) {
			const meta = this.#$8b.get(thread);
			this.#$8b.delete(thread);
			return meta;
		}
		suspendThread(args) {
			const { thread, readyFn, cancellable, onResume, suspended = false, switching = false } = args;
			if (thread.componentIdx() !== this.#$15) throw new Error("assert: thread component idx should match async state");
			if (this.#$8b.has(thread)) throw new Error(`thread [${thread.id()}] already suspended`);
			let promise;
			let resume;
			if (onResume) resume = () => onResume(!thread.isCancelled() && !thread.isRejected() && !this.isTrapped());
			else {
				const resolvers = $cm$promiseWithResolvers();
				promise = resolvers.promise;
				resume = () => resolvers.resolve(!thread.isCancelled() && !thread.isRejected() && !this.isTrapped());
			}
			if (this.#$16.storeTrap.stopped) {
				this.markTrapped(this.#$16.storeTrap.error);
				resume();
				return promise;
			}
			this.#$8b.set(thread, {
				thread,
				cancellable,
				readyFn,
				resume,
				suspended
			});
			thread.notifyProgress();
			this.runTickLoop();
			$cm$checkForDeadlock(this.#$16.deadlock);
			if (!switching) this.checkSyncCallBlocked();
			return promise;
		}
		resumeThread(thread) {
			const meta = this.#removeSuspendedThreadMeta(thread);
			if (!meta) return false;
			meta.resume();
			return true;
		}
		markThreadReady(thread) {
			const meta = this.#$8b.get(thread);
			if (!meta || !meta.suspended) return false;
			meta.suspended = false;
			meta.readyFn = () => true;
			this.runTickLoop();
			return true;
		}
		isThreadSuspended(thread) {
			return this.#$8b.get(thread)?.suspended ?? false;
		}
		isThreadReady(thread) {
			const meta = this.#$8b.get(thread);
			return !!meta && !meta.suspended && this.suspendedThreadReady(thread);
		}
		suspendedThreadReady(thread) {
			const meta = this.#$8b.get(thread);
			if (!meta) return false;
			if (!meta.readyFn) throw new Error(`suspended thread [${thread.id()}] is missing a readiness function`);
			if (this.isTrapped() || meta.thread.isRejected()) return true;
			if (!meta.readyFn()) return false;
			if (!meta.thread.isImplicit()) return true;
			const task = meta.thread.task();
			return !task.needsExclusiveLock() || !this.isExclusivelyLocked() || this.exclusivelyLockedBy(task.id());
		}
		addPendingTaskStart() {
			this.#$62++;
		}
		removePendingTaskStart() {
			this.#$62--;
		}
		hasPendingSchedulerWork() {
			if (this.#$62 > 0) return true;
			if (this.#$4e) return true;
			if (this.#$8b.size === 0 || this.#heldBySyncCall()) return false;
			for (const meta of this.#$8b.values()) if (this.suspendedThreadReady(meta.thread)) return true;
			return false;
		}
		hasSyncCallCandidate() {
			for (const thread of this.#$8b.keys()) {
				if (!thread.hasIndex()) continue;
				if (this.suspendedThreadReady(thread)) return true;
			}
			return false;
		}
		hasRunningStackWithin(call) {
			if (this.#$62 > 0 || this.#$4e) return true;
			const data = this.threads.data();
			for (let i = 2; i < data.length; i += 2) {
				const thread = data[i];
				if (thread === null || typeof thread !== "object") continue;
				if (this.#$8b.has(thread) || !$cm$isWithinSyncCall(thread.task(), call)) continue;
				const callee = thread.awaitedCallee();
				if (callee !== null && !this.#calleeLetsCallerRun(callee)) continue;
				return true;
			}
			return false;
		}
		#calleeLetsCallerRun(callee) {
			if (callee.isResolvedState() || callee.isRejected()) return true;
			if (callee.hasEntered()) return false;
			for (const state of this.#$16.deadlock.asyncState.values()) if (state.componentIdx() === callee.componentIdx()) return !state.isTaskSuspended(callee.id());
			return true;
		}
		checkSyncCallBlocked() {
			return $cm$checkSyncCallBlocked(this.#$16.deadlock);
		}
		beginSyncCall(task) {
			this.#$16.deadlock.storeAsyncState.syncCalls.push({
				componentIdx: this.#$15,
				task
			});
		}
		endSyncCall(task) {
			const storeAsyncState = this.#$16.deadlock.storeAsyncState;
			const syncCalls = storeAsyncState.syncCalls;
			if (syncCalls.length === 1 && syncCalls[0].task === task) syncCalls.pop();
			else {
				const idx = syncCalls.findIndex((call) => call.task === task);
				if (idx === -1) return;
				syncCalls.splice(idx, 1);
			}
			const top = syncCalls.at(-1);
			const held = storeAsyncState.heldResumptions;
			for (let i = 0; i < held.length;) {
				const { task: heldTask, resume } = held[i];
				if (top !== void 0 && !$cm$isWithinSyncCall(heldTask, top)) {
					i++;
					continue;
				}
				held.splice(i, 1);
				resume();
			}
			for (const state of this.#$16.deadlock.asyncState.values()) if (state.hasPendingSchedulerWork()) state.runTickLoop();
		}
		resumeWhenNotHeld(task, resume) {
			const storeAsyncState = this.#$16.deadlock.storeAsyncState;
			const call = storeAsyncState.syncCalls.at(-1);
			if (call === void 0 || task === null || task === void 0 || $cm$isWithinSyncCall(task, call)) {
				resume();
				return;
			}
			storeAsyncState.heldResumptions.push({
				task,
				resume
			});
		}
		#heldBySyncCall() {
			const top = this.#$16.deadlock.storeAsyncState.syncCalls.at(-1);
			return top !== void 0 && top.componentIdx !== this.#$15;
		}
		stop() {
			this.#$92?.();
			this.#$92 = null;
			this.abandonLockWaiters();
			this.abandonEntrySlotWaiters();
			const held = this.#$16.deadlock.storeAsyncState.heldResumptions;
			for (let i = 0; i < held.length;) {
				if (held[i].task.componentIdx() !== this.#$15) {
					i++;
					continue;
				}
				const [{ resume }] = held.splice(i, 1);
				resume();
			}
			for (const thread of [...this.#$8b.keys()]) this.resumeThread(thread);
		}
		runTickLoop() {
			if (this.#$16.storeTrap.stopped || this.#$92 !== null) return;
			const run = () => {
				if (this.#$16.storeTrap.stopped) {
					this.#$92 = null;
					return;
				}
				const result = this.tick();
				if (this.#$16.storeTrap.stopped || result === $cm$TICK_DONE) {
					this.#$92 = null;
					return;
				}
				if (result === $cm$TICK_IDLE) $cm$checkForDeadlock(this.#$16.deadlock);
				this.#$92 = result === $cm$TICK_RESUMED ? $cm$onNextMacrotask(run) : $cm$afterDelay(run, $cm$IDLE_POLL_MS);
			};
			this.#$92 = $cm$onNextMacrotask(run);
		}
		tick() {
			const held = this.#heldBySyncCall();
			for (const [thread, meta] of this.#$8b) {
				if (!meta || !meta.readyFn) throw new Error(`missing/invalid thread meta despite thread [${thread.id()}] being present`);
				if (this.isTrapped() || meta.thread.isRejected()) {
					this.resumeThread(thread);
					return $cm$TICK_RESUMED;
				}
				if (held || !this.suspendedThreadReady(thread)) continue;
				this.resumeThread(thread);
				return $cm$TICK_RESUMED;
			}
			return this.#$8b.size > 0 ? $cm$TICK_IDLE : $cm$TICK_DONE;
		}
		createWaitable(args) {
			const Waitable = this.#$16.Waitable;
			if (!Waitable) throw new TypeError("this component state does not support waitables");
			return new Waitable({ target: args?.target });
		}
	};
}
let $cm$sharedComponentAsyncState;
function $cm$initializeComponentAsyncStateClass(context) {
	const ComponentAsyncState = $cm$sharedComponentAsyncState ??= $cm$defineComponentAsyncState();
	class ContextComponentAsyncState extends ComponentAsyncState {
		constructor(options) {
			super(context, options);
		}
	}
	return $cm$withConstructorStatics(ContextComponentAsyncState, {
		EVENT_HANDLER_EVENTS: {
			value: [...ComponentAsyncState.EVENT_HANDLER_EVENTS],
			enumerable: true
		},
		TickResult: {
			value: { ...ComponentAsyncState.TickResult },
			enumerable: true
		}
	});
}
const $cm$postReturnTrap = (context, componentIdx, error) => {
	let trap;
	if (error instanceof context.RuntimeError) trap = error;
	else {
		const message = /call stack|stack overflow|too much recursion/i.test(error?.message ?? "") ? context.stackOverflow : context.uncaughtException;
		trap = new context.RuntimeError(message, { cause: error });
	}
	$cm$getOrCreateAsyncState(context.lookup, componentIdx).markTrapped(trap);
	return trap;
};
const $cm$RESOURCE_TABLE_OWN = 2 ** 32;
const $cm$MAX_HANDLE_INDEX = 2 ** 28 - 1;
const $cm$tableGet = (context, table, handle) => {
	const scope = table[handle * 2];
	const value = $cm$checkedEntryValue(context, table, handle, scope);
	const own = value >= $cm$RESOURCE_TABLE_OWN;
	return {
		rep: own ? value - $cm$RESOURCE_TABLE_OWN : value,
		scope,
		own
	};
};
const $cm$tableFlag = $cm$RESOURCE_TABLE_FLAG;
const $cm$tableOwn = $cm$RESOURCE_TABLE_OWN;
const $cm$initializeHandleIndexSpaces = () => new Map();
const $cm$initializeHandleTables = () => [];
const $cm$initializeCurrentBorrows = () => ({ borrows: [] });
const $cm$initializeResourceScopeTasks = () => new Map();
const $cm$getHandleIndexSpace = (spaces, key) => {
	let space = spaces.get(key);
	if (space === void 0) {
		space = {
			next: 1,
			free: [],
			alloc() {
				if (this.free.length > 0) return this.free.pop();
				if (this.next > $cm$MAX_HANDLE_INDEX) throw new WebAssembly.RuntimeError("handle table full");
				return this.next++;
			},
			release(index) {
				this.free.push(index);
			}
		};
		spaces.set(key, space);
	}
	return space;
};
const $cm$tableCreateOwn = (spaces, table, rep, trackRep = true) => {
	rep >>>= 0;
	if (trackRep) table._createdReps.add(rep);
	const handle = $cm$getHandleIndexSpace(spaces, table._componentIdx ?? table).alloc();
	table[handle * 2] = 0;
	table[handle * 2 + 1] = rep + $cm$RESOURCE_TABLE_OWN;
	return handle;
};
const $cm$tableRemove = (context, table, handle, requireOwn = false) => {
	const scope = table[handle * 2];
	const value = $cm$checkedEntryValue(context, table, handle, scope);
	const own = value >= $cm$RESOURCE_TABLE_OWN;
	const rep = own ? value - $cm$RESOURCE_TABLE_OWN : value;
	if (requireOwn && !own) throw new context.RuntimeError("cannot lift a borrow handle as own");
	if (own && scope !== 0) throw new context.RuntimeError("cannot remove owned resource while borrowed");
	const borrowTask = own ? void 0 : context.scopeTasks.get(scope);
	table[handle * 2] = $cm$RESOURCE_TABLE_FLAG;
	table[handle * 2 + 1] = 0;
	$cm$getHandleIndexSpace(context.indexSpaces, table._componentIdx ?? table).release(handle);
	borrowTask?.removeBorrowedHandle();
	return {
		rep,
		scope,
		own
	};
};
const $cm$isInt8 = (value) => typeof value === "number" && value === value << 24 >> 24;
const $cm$isUint8 = (value) => typeof value === "number" && value === (value & 255);
const $cm$isInt16 = (value) => typeof value === "number" && value === value << 16 >> 16;
const $cm$isUint16 = (value) => typeof value === "number" && value === (value & 65535);
const $cm$isInt32 = (value) => typeof value === "number" && value === value >> 0;
const $cm$isUint32 = (value) => typeof value === "number" && value === value >>> 0;
const $cm$isInt64 = (value) => typeof value === "bigint" && value === BigInt.asIntN(64, value);
const $cm$isUint64 = (value) => typeof value === "bigint" && value === BigInt.asUintN(64, value);
function $cm$invalidNumericPrimitive(type, value) {
	throw new TypeError(`invalid ${type} value [${value}]`);
}
const $cm$toInt8 = (context, value) => {
	if (context.strict && !$cm$isInt8(value)) $cm$invalidNumericPrimitive("s8", value);
	return value << 24 >> 24;
};
const $cm$toUint8 = (context, value) => {
	if (context.strict && !$cm$isUint8(value)) $cm$invalidNumericPrimitive("u8", value);
	return value & 255;
};
const $cm$toInt16 = (context, value) => {
	if (context.strict && !$cm$isInt16(value)) $cm$invalidNumericPrimitive("s16", value);
	return value << 16 >> 16;
};
const $cm$toUint16 = (context, value) => {
	if (context.strict && !$cm$isUint16(value)) $cm$invalidNumericPrimitive("u16", value);
	return value & 65535;
};
const $cm$toInt32 = (context, value) => {
	if (context.strict && !$cm$isInt32(value)) $cm$invalidNumericPrimitive("s32", value);
	return value >> 0;
};
const $cm$toUint32 = (context, value) => {
	if (context.strict && !$cm$isUint32(value)) $cm$invalidNumericPrimitive("u32", value);
	return value >>> 0;
};
const $cm$toInt64 = (context, value) => {
	const converted = BigInt(value);
	if (context.strict && !$cm$isInt64(converted)) $cm$invalidNumericPrimitive("s64", converted);
	return BigInt.asIntN(64, converted);
};
const $cm$toUint64 = (context, value) => {
	const converted = BigInt(value);
	if (context.strict && !$cm$isUint64(converted)) $cm$invalidNumericPrimitive("u64", converted);
	return BigInt.asUintN(64, converted);
};
const $cm$isValidNumericPrimitive = (type, value) => {
	switch (type) {
		case "bool": return value === 0 || value === 1;
		case "s8": return $cm$isInt8(value);
		case "u8": return $cm$isUint8(value);
		case "s16": return $cm$isInt16(value);
		case "u16": return $cm$isUint16(value);
		case "s32": return $cm$isInt32(value);
		case "u32": return $cm$isUint32(value);
		case "s64": return $cm$isInt64(value);
		case "u64": return $cm$isUint64(value);
		case "f32":
		case "f64": return typeof value === "number";
		default: return false;
	}
};
const $cm$requireValidNumericPrimitive = (type, value) => {
	if (!$cm$isValidNumericPrimitive(type, value)) $cm$invalidNumericPrimitive(type, value);
	return true;
};
const $cm$emptyFunc = () => {};
const $cm$initializeDataViewCache = () => ({ view: new DataView(new ArrayBuffer(0)) });
const $cm$dataView = (context, memory) => context.view.buffer === memory.buffer ? context.view : context.view = new DataView(memory.buffer);
const $cm$nonAscii = /[^\x00-\x7f]/;
function $cm$requireString(value) {
	if (typeof value !== "string") throw new TypeError("expected a string, received [" + typeof value + "]");
	return value;
}
function $cm$utf8Size(s) {
	if (s.length >= 256 && !$cm$nonAscii.test(s)) return s.length;
	let len = 0;
	for (let i = 0; i < s.length; i++) {
		const ch = s.charCodeAt(i);
		if (ch < 128) len += 1;
		else if (ch < 2048) len += 2;
		else if (ch >= 55296 && ch <= 56319 && i + 1 < s.length && (s.charCodeAt(i + 1) & 64512) === 56320) {
			len += 4;
			i++;
		} else len += 3;
	}
	return len;
}
const $cm$initializeUtf8Decoder = () => new TextDecoder("utf-8", {
	fatal: true,
	ignoreBOM: true
});
const $cm$initializeUtf8Encoder = () => new TextEncoder();
function $cm$writeUtf8(encoder, s, ptr, len, memory, shortAscii = false) {
	const out = new Uint8Array(memory.buffer, ptr, len);
	if (shortAscii && len <= 32 && len === s.length) {
		for (let i = 0; i < len; i++) out[i] = s.charCodeAt(i);
		return {
			ptr,
			len
		};
	}
	const { read, written } = encoder.encodeInto(s, out);
	if (read !== s.length || written !== len) $cm$finishUtf8(s, read, out, written);
	return {
		ptr,
		len
	};
}
function $cm$finishUtf8(s, read, out, written) {
	const failure = "failed to encode whole string";
	if (read >>> 0 !== read || read > s.length || written >>> 0 !== written || written > out.length) throw new Error(failure);
	if (read > 0 && (s.charCodeAt(read - 1) & 64512) === 55296 && (s.charCodeAt(read) & 64512) === 56320) throw new Error(failure);
	for (let i = read; i < s.length; i++) {
		let scalar = s.charCodeAt(i);
		let size = 3;
		if (scalar < 128) size = 1;
		else if (scalar < 2048) size = 2;
		else if ((scalar & 63488) === 55296) {
			const next = s.charCodeAt(i + 1);
			if (scalar < 56320 && (next & 64512) === 56320) {
				scalar = 65536 + (scalar - 55296 << 10) + (next - 56320);
				size = 4;
				i++;
			} else scalar = 65533;
		}
		if (written + size > out.length) throw new Error(failure);
		if (size === 1) {
			out[written++] = scalar;
			continue;
		}
		if (size === 2) out[written++] = 192 | scalar >> 6;
		else if (size === 3) out[written++] = 224 | scalar >> 12;
		else {
			out[written++] = 240 | scalar >> 18;
			out[written++] = 128 | scalar >> 12 & 63;
		}
		if (size > 2) out[written++] = 128 | scalar >> 6 & 63;
		out[written++] = 128 | scalar & 63;
	}
	if (written !== out.length) throw new Error(failure);
}
const $cm$utf8Encode = (encoder, value, realloc, memory, shortAscii = false) => {
	const s = $cm$requireString(value);
	if (s.length === 0) return {
		ptr: 1,
		len: 0
	};
	const len = $cm$utf8Size(s);
	return $cm$writeUtf8(encoder, s, realloc(0, 0, 1, len), len, memory, shortAscii);
};
const $cm$validateGuestChar = (value) => {
	if (value > 1114111 || value >= 55296 && value <= 57343) throw new TypeError("not a valid char");
	return String.fromCodePoint(value);
};
const $cm$validateHostChar = (value) => {
	if (typeof value !== "string") throw new TypeError("must be a string");
	const codePoint = value.codePointAt(0);
	if (codePoint === void 0 || codePoint >= 55296 && codePoint <= 57343 || value.length !== (codePoint > 65535 ? 2 : 1)) throw new TypeError("not a valid char");
	return codePoint;
};
const $cm$MAX_LENGTH = 2 ** 28 - 1;
function $cm$defineRepTable() {
	return class RepTable {
		#$16;
		#$87;
		#$18 = [0, null];
		#$7f = 0;
		target;
		#$82 = null;
		constructor(context, store, args) {
			this.#$16 = context;
			this.#$87 = store;
			this.target = args?.target;
			this.#$82 = args?.space ?? null;
		}
		data() {
			return this.#$18;
		}
		#slot(rep) {
			if (!Number.isInteger(rep) || rep <= 0 || rep > $cm$MAX_LENGTH) return -1;
			const idx = rep * 2;
			return idx < this.#$18.length ? idx : -1;
		}
		insert(val) {
			if (this.#$82 !== null) {
				const rep = this.#$82.alloc();
				this.#$18[rep * 2] = val;
				this.#$18[rep * 2 + 1] = null;
				this.#$7f += 1;
				return rep;
			}
			const freeIdx = this.#$18[0];
			if (freeIdx === 0) {
				const rep = this.#$18.length >> 1;
				if (rep > $cm$MAX_LENGTH) throw new this.#$16.RuntimeError("handle table full");
				this.#$18.push(val);
				this.#$18.push(null);
				this.#$7f += 1;
				return rep;
			}
			const placementIdx = freeIdx * 2;
			SAFETY: if (this.#$18[placementIdx] !== this.#$87.free) throw new Error("corrupt rep table freelist: head does not point at a freed slot");
			this.#$18[0] = this.#$18[placementIdx + 1];
			this.#$18[placementIdx] = val;
			this.#$18[placementIdx + 1] = null;
			this.#$7f += 1;
			return freeIdx;
		}
		get(rep) {
			if (rep === 0) throw new this.#$16.RuntimeError("invalid resource rep during get, (cannot be 0)");
			const baseIdx = this.#slot(rep);
			if (baseIdx < 0) return;
			const val = this.#$18[baseIdx];
			if (val === this.#$87.free) return;
			return val;
		}
		contains(rep) {
			if (rep === 0) throw new this.#$16.RuntimeError("invalid resource rep during contains, (cannot be 0)");
			const baseIdx = this.#slot(rep);
			if (baseIdx < 0) return false;
			const val = this.#$18[baseIdx];
			return val !== this.#$87.free && !!val;
		}
		remove(rep) {
			if (rep === 0) throw new this.#$16.RuntimeError("invalid resource rep during remove, (cannot be 0)");
			const baseIdx = this.#slot(rep);
			if (baseIdx < 0) throw new this.#$16.RuntimeError(`unknown handle index ${rep >>> 0}`);
			if (this.#$82 !== null) {
				const val = this.#$18[baseIdx];
				if (val === void 0 || val === this.#$87.free) throw new this.#$16.RuntimeError(`unknown handle index ${rep >>> 0}`);
				this.#$18[baseIdx] = this.#$87.free;
				this.#$18[baseIdx + 1] = null;
				this.#$7f -= 1;
				this.#$82.release(rep);
				return val;
			}
			const val = this.#$18[baseIdx];
			if (val === this.#$87.free) throw new this.#$16.RuntimeError(`double removal of rep [${rep >>> 0}] (already freed)`);
			this.#$18[baseIdx] = this.#$87.free;
			this.#$18[baseIdx + 1] = this.#$18[0];
			this.#$18[0] = rep;
			this.#$7f -= 1;
			return val;
		}
		size() {
			return this.#$7f;
		}
		clear() {
			if (this.#$82) {
				for (let rep = 1; rep < this.#$18.length / 2; rep++) if (this.#$18[rep * 2 + 1] === null && this.#$18[rep * 2] !== this.#$87.free) this.#$82.release(rep);
			}
			this.#$7f = 0;
			this.#$18 = [0, null];
		}
	};
}
let $cm$sharedRepTable;
function $cm$initializeRepTableClass(context) {
	const RepTable = $cm$sharedRepTable ??= $cm$defineRepTable();
	const store = { free: Symbol("RepTable.free") };
	class ContextRepTable extends RepTable {
		constructor(options) {
			super(context, store, options);
		}
	}
	return $cm$withConstructorStatics(ContextRepTable, { FREE: {
		value: store.free,
		enumerable: true
	} });
}
const $cm$initializeRuntimeErrorConstructor = (platform) => platform.RuntimeError;
const $cm$initializeComponentErrorClass = () => {
	class ComponentError extends Error {
		constructor(value) {
			const enumerable = typeof value !== "string";
			super(enumerable ? `${String(value)} (see error.payload)` : value);
			Object.defineProperty(this, "payload", {
				value,
				enumerable
			});
		}
	}
	return ComponentError;
};
const $cm$initializeSymbolCabiDispose = () => Symbol.for("cabiDispose");
const $cm$initializeSymbolResourceHandle = () => Symbol("handle");
const $cm$initializeSymbolResourceRep = () => Symbol.for("cabiRep");
const $cm$initializeSymbolDispose = () => Symbol.dispose || Symbol.for("dispose");
const $cm$initializeHasOwnProperty = () => Object.prototype.hasOwnProperty;
const $cm$initializeFileCompileCache = (nodejsCompat) => {
	return {
		node: !!(nodejsCompat && globalThis.process?.versions?.node),
		fs: void 0
	};
};
const $cm$fetchCompile = async (context, url) => {
	if (url.protocol === "file:" && context.nodejsCompat && context.fileCache.node) {
		const moduleUrl = new URL("node:fs/promises");
		context.fileCache.fs ??= await import(moduleUrl.href);
		return context.WebAssembly.compile(await context.fileCache.fs.readFile(url));
	}
	return fetch(url).then(context.WebAssembly.compileStreaming);
};
const $cm$getErrorPayload = (hasOwnProperty, error) => {
	if (error && hasOwnProperty.call(error, "payload")) return error.payload;
	if (error instanceof Error) throw error;
	return error;
};
const $cm$finalizationRegistryCreate = (cleanup) => {
	if (typeof FinalizationRegistry === "undefined") return { unregister() {} };
	return new FinalizationRegistry(cleanup);
};
function $cm$defineWaitable() {
	return class Waitable {
		#$15;
		#$60 = null;
		#$67;
		#$71;
		#$6b;
		#$99 = null;
		#$33 = false;
		#idx = null;
		target;
		constructor(args) {
			const { componentIdx } = args;
			this.#$15 = componentIdx;
			this.target = args.target;
			this.#resetPromise();
		}
		componentIdx() {
			return this.#$15;
		}
		isInSet() {
			return this.#$99 !== null;
		}
		hasSyncWaiter() {
			return this.#$33;
		}
		setSyncWaiter(value) {
			this.#$33 = value;
		}
		idx() {
			return this.#idx;
		}
		setIdx(idx) {
			if (idx === 0) throw new Error("waitable idx cannot be zero");
			this.#idx = idx;
		}
		setTarget(tgt) {
			this.target = tgt;
		}
		#resetPromise() {
			const { promise, resolve, reject } = $cm$promiseWithResolvers();
			this.#$67 = promise;
			this.#$71 = resolve;
			this.#$6b = reject;
		}
		resolve() {
			this.#$71();
		}
		reject(err) {
			this.#$6b(err);
		}
		promise() {
			return this.#$67;
		}
		hasPendingEvent() {
			return this.#$60 !== null;
		}
		setPendingEvent(fn) {
			this.#$60 = fn;
		}
		getPendingEvent() {
			if (this.#$60 === null) return null;
			const eventFn = this.#$60;
			this.#$60 = null;
			const e = eventFn();
			this.#resetPromise();
			return e;
		}
		join(waitableSet) {
			if (waitableSet === void 0) throw new TypeError("waitable set must be not be undefined");
			if (this.#$99) this.#$99.removeWaitable(this);
			this.#$99 = waitableSet;
			if (waitableSet) waitableSet.addWaitable(this);
		}
		drop() {
			this.join(null);
		}
		async waitForPendingEvent(args) {
			const { cstate } = args;
			if (!cstate) throw new TypeError("missing component state");
			if (this.#$99 !== null || this.#$33) throw new Error("waitable is already in a set/has a sync waiter");
			this.#$33 = true;
			try {
				await cstate.waitUntil({
					cancellable: false,
					readyFn: () => this.hasPendingEvent()
				});
			} finally {
				this.#$33 = false;
			}
		}
	};
}
let $cm$sharedWaitable;
function $cm$initializeWaitableClass() {
	const Waitable = $cm$sharedWaitable ??= $cm$defineWaitable();
	return class StoreWaitable extends Waitable {};
}
const $cm$initializeTasksByComponent = () => new Map();
const $cm$SLOT_COUNT = 2;
function $cm$loadSlots(globals, next) {
	const previous = globals.storage;
	if (previous === next) return;
	for (let slot = 0; slot < $cm$SLOT_COUNT; slot++) {
		if (previous !== void 0) previous[slot] = globals.slots[slot].value;
		if (next !== void 0) globals.slots[slot].value = next[slot];
	}
	globals.storage = next;
	globals.loaded.value = next === void 0 ? 0 : 1;
}
function $cm$guardCannotLeave(context, componentIdx, fn, freshContextSlots = false) {
	const { registers } = context;
	return (...args) => {
		const state = $cm$getOrCreateAsyncState(context.lookup, componentIdx);
		const previousMayLeave = state.mayLeave;
		state.mayLeave = false;
		if (freshContextSlots) {
			const slots = [0, 0];
			registers.freshContextSlots = slots;
			const globals = registers.contextSlots?.components.find((other) => other.componentIdx === componentIdx);
			if (globals !== void 0) $cm$loadSlots(globals, slots);
		}
		try {
			return fn(...args);
		} finally {
			if (freshContextSlots) registers.freshContextSlots = void 0;
			state.mayLeave = previousMayLeave;
		}
	};
}
const $cm$initializeStreams = (RepTable) => new RepTable({ target: "global stream map" });
const $cm$initializeFutures = (RepTable) => new RepTable({ target: "global future map" });
const $cm$decodeUtf8 = (RuntimeError, decoder, input, shortAscii = false) => {
	ascii: if (shortAscii && input instanceof Uint8Array && input.length > 0 && input.length <= 32) {
		const length = input.length;
		if (length === 2) {
			const a = input[0], b = input[1];
			if ((a | b) >= 128) break ascii;
			return String.fromCharCode(a, b);
		}
		let text = "";
		let i = 0;
		for (; i + 4 <= length; i += 4) {
			const a = input[i], b = input[i + 1], c = input[i + 2], d = input[i + 3];
			if ((a | b | c | d) >= 128) break ascii;
			text += String.fromCharCode(a, b, c, d);
		}
		for (; i < length; i++) {
			const byte = input[i];
			if (byte >= 128) break ascii;
			text += String.fromCharCode(byte);
		}
		return text;
	}
	try {
		return decoder.decode(input);
	} catch (error) {
		if (!(error instanceof TypeError)) throw error;
		let bytes;
		try {
			bytes = ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
		} catch {
			throw error;
		}
		for (let i = 0; i < bytes.length; i++) {
			const lead = bytes[i];
			if (lead < 128) continue;
			const count = lead >= 194 && lead <= 223 ? 1 : lead >= 224 && lead <= 239 ? 2 : lead >= 240 && lead <= 244 ? 3 : -1;
			if (count < 0) throw new RuntimeError("invalid utf-8");
			for (let j = 1; j <= count; j++) {
				if (i + j >= bytes.length) throw new RuntimeError("incomplete utf-8 byte sequence");
				const byte = bytes[i + j];
				if (byte < 128 || byte > 191 || j === 1 && (lead === 224 && byte < 160 || lead === 237 && byte > 159 || lead === 240 && byte < 144 || lead === 244 && byte > 143)) throw new RuntimeError("invalid utf-8");
			}
			i += count;
		}
		throw error;
	}
};
const guardCannotLeave = $cm$guardCannotLeave;
const _jcoInitializeTasksByComponent = $cm$initializeTasksByComponent;
const _checkIdle = $cm$checkIdle;
const _checkMayLeave = $cm$checkMayLeave;
const getOrCreateAsyncState = $cm$getOrCreateAsyncState;
const _guardMayLeave = $cm$guardMayLeave;
const _guardTrap = $cm$guardTrap;
const _jcoInitializeComponentAsyncStateClass = $cm$initializeComponentAsyncStateClass;
const _jcoInitializeComponentAsyncStates = $cm$initializeComponentAsyncStates;
const _jcoInitializeCoreTrapMessages = $cm$initializeCoreTrapMessages;
const _jcoInitializeInstanceFlags = $cm$initializeInstanceFlags;
const _jcoInitializeStoreAsyncState = $cm$initializeStoreAsyncState;
const _jcoInitializeStoreTrap = $cm$initializeStoreTrap;
const _postReturnTrap = $cm$postReturnTrap;
const _recordTrap = $cm$recordTrap;
const _reportTrap = $cm$reportTrap;
const _stopInstance = $cm$stopInstance;
const _trackHostOperation = $cm$trackHostOperation;
const _whenIdle = $cm$whenIdle;
const _requireValidNumericPrimitive = $cm$requireValidNumericPrimitive;
const toInt16 = $cm$toInt16;
const toInt32 = $cm$toInt32;
const toInt64 = $cm$toInt64;
const toInt8 = $cm$toInt8;
const toUint16 = $cm$toUint16;
const toUint32 = $cm$toUint32;
const toUint64 = $cm$toUint64;
const toUint8 = $cm$toUint8;
const fetchCompile = $cm$fetchCompile;
const finalizationRegistryCreate = $cm$finalizationRegistryCreate;
const getErrorPayload = $cm$getErrorPayload;
const _jcoInitializeComponentErrorClass = $cm$initializeComponentErrorClass;
const _jcoInitializeFileCompileCache = $cm$initializeFileCompileCache;
const _jcoInitializeHasOwnProperty = $cm$initializeHasOwnProperty;
const _jcoInitializeRepTableClass = $cm$initializeRepTableClass;
const _jcoInitializeRuntimeErrorConstructor = $cm$initializeRuntimeErrorConstructor;
const _jcoInitializeSymbolCabiDispose = $cm$initializeSymbolCabiDispose;
const _jcoInitializeSymbolDispose = $cm$initializeSymbolDispose;
const _jcoInitializeSymbolResourceHandle = $cm$initializeSymbolResourceHandle;
const _jcoInitializeSymbolResourceRep = $cm$initializeSymbolResourceRep;
const _jcoInitializeTaskRegisters = $cm$initializeTaskRegisters;
const _jcoInitializeFutures = $cm$initializeFutures;
const dataView = $cm$dataView;
const emptyFunc = $cm$emptyFunc;
const _jcoInitializeDataViewCache = $cm$initializeDataViewCache;
const _decodeUtf8 = $cm$decodeUtf8;
const _jcoInitializeCurrentBorrows = $cm$initializeCurrentBorrows;
const _jcoInitializeHandleIndexSpaces = $cm$initializeHandleIndexSpaces;
const _jcoInitializeHandleTables = $cm$initializeHandleTables;
const _jcoInitializeResourceScopeTasks = $cm$initializeResourceScopeTasks;
const rscTableCreateOwn = $cm$tableCreateOwn;
const T_FLAG = $cm$tableFlag;
const rscTableGet = $cm$tableGet;
const T_OWN = $cm$tableOwn;
const rscTableRemove = $cm$tableRemove;
const _jcoInitializeStreams = $cm$initializeStreams;
const _jcoInitializeUtf8Decoder = $cm$initializeUtf8Decoder;
const _jcoInitializeUtf8Encoder = $cm$initializeUtf8Encoder;
const _utf8AllocateAndEncode = $cm$utf8Encode;
const validateGuestChar = $cm$validateGuestChar;
const validateHostChar = $cm$validateHostChar;
const _jcoInitializeWaitableClass = $cm$initializeWaitableClass;
export function instantiate(getCoreModule, imports, instantiateCore, options) {
	const WebAssembly = options?.shim?.globals?.WebAssembly ?? globalThis.WebAssembly;
	if (typeof instantiateCore === "undefined") {
		if (typeof WebAssembly === "undefined") throw new Error("no WebAssembly implementation is available: pass instantiateCore or options.shim.globals.WebAssembly");
		instantiateCore = (module, importObject) => WebAssembly.instantiate(module, importObject);
	}
	const _jcoDataViewCacheContext = _jcoInitializeDataViewCache();
	const _jcoStrictNumericContext = { strict: false };
	const TEXT_DECODER_UTF8 = _jcoInitializeUtf8Decoder();
	const TEXT_ENCODER_UTF8 = _jcoInitializeUtf8Encoder();
	const HANDLE_INDEX_SPACES = _jcoInitializeHandleIndexSpaces();
	const _jcoResourceTableGetContext = { RuntimeError: WebAssembly.RuntimeError };
	const RESOURCE_SCOPE_TASKS = _jcoInitializeResourceScopeTasks();
	const _jcoResourceRemoveContext = {
		RuntimeError: WebAssembly.RuntimeError,
		indexSpaces: HANDLE_INDEX_SPACES,
		scopeTasks: RESOURCE_SCOPE_TASKS
	};
	const _jcoCurrentBorrowContext = _jcoInitializeCurrentBorrows();
	const ASYNC_STATE = _jcoInitializeComponentAsyncStates();
	const Waitable = _jcoInitializeWaitableClass();
	const RepTable = _jcoInitializeRepTableClass(_jcoResourceTableGetContext);
	const INSTANCE_FLAGS = _jcoInitializeInstanceFlags();
	const STORE_TRAP = _jcoInitializeStoreTrap(options?.onTrap ?? null);
	const CORE_TRAP_MESSAGES = _jcoInitializeCoreTrapMessages({
		"unreachable": "wasm trap: wasm `unreachable` instruction executed",
		"memory access out of bounds": "wasm trap: out of bounds memory access",
		"divide by zero": "wasm trap: integer divide by zero",
		"remainder by zero": "wasm trap: integer divide by zero",
		"divide result unrepresentable": "wasm trap: integer overflow",
		"float unrepresentable in integer range": "wasm trap: invalid conversion to integer",
		"table index is out of bounds": "wasm trap: undefined element: out of bounds table access",
		"function signature mismatch": "wasm trap: indirect call type mismatch",
		"call stack exhausted": "wasm trap: call stack exhausted"
	});
	const _jcoComponentNormalizeTrapContext = {
		RuntimeError: WebAssembly.RuntimeError,
		messages: CORE_TRAP_MESSAGES
	};
	const STORE_ASYNC_STATE = _jcoInitializeStoreAsyncState();
	const _jcoComponentDeadlockContext = {
		RuntimeError: WebAssembly.RuntimeError,
		storeTrap: STORE_TRAP,
		storeAsyncState: STORE_ASYNC_STATE,
		asyncState: ASYNC_STATE
	};
	const _jcoComponentStateLookupContext = {
		asyncState: ASYNC_STATE,
		ComponentAsyncState: _jcoInitializeComponentAsyncStateClass({
			RuntimeError: WebAssembly.RuntimeError,
			RepTable,
			indexSpaces: HANDLE_INDEX_SPACES,
			instanceFlags: INSTANCE_FLAGS,
			storeTrap: STORE_TRAP,
			normalization: _jcoComponentNormalizeTrapContext,
			cannotEnter: "wasm trap: cannot enter component instance",
			deadlock: _jcoComponentDeadlockContext,
			Waitable,
			reportTrap: (err) => _reportTrap(_jcoComponentReportTrapContext, err),
			checkIdle: () => _checkIdle(_jcoComponentIdleContext)
		})
	};
	const CURRENT_TASK_META = _jcoInitializeTaskRegisters();
	const _jcoThreadLookupContext = {
		lookup: _jcoComponentStateLookupContext,
		registers: CURRENT_TASK_META
	};
	const WebAssemblyRuntimeError = _jcoInitializeRuntimeErrorConstructor(WebAssembly);
	const ASYNC_TASKS_BY_COMPONENT_IDX = _jcoInitializeTasksByComponent();
	const symbolDispose = _jcoInitializeSymbolDispose();
	const STREAMS = _jcoInitializeStreams(RepTable);
	const FUTURES = _jcoInitializeFutures(RepTable);
	const _jcoComponentStopContext = {
		RuntimeError: WebAssembly.RuntimeError,
		storeTrap: STORE_TRAP,
		storeAsyncState: STORE_ASYNC_STATE,
		asyncState: ASYNC_STATE,
		tasks: ASYNC_TASKS_BY_COMPONENT_IDX,
		symbolDispose,
		RepTable,
		channels: [STREAMS, FUTURES]
	};
	const _jcoComponentIdleContext = {
		storeTrap: STORE_TRAP,
		storeAsyncState: STORE_ASYNC_STATE,
		tasks: ASYNC_TASKS_BY_COMPONENT_IDX
	};
	const _jcoComponentReportTrapContext = {
		RuntimeError: WebAssembly.RuntimeError,
		storeTrap: STORE_TRAP,
		normalization: _jcoComponentNormalizeTrapContext
	};
	const _jcoComponentHostOperationContext = {
		RuntimeError: WebAssembly.RuntimeError,
		storeTrap: STORE_TRAP,
		storeAsyncState: STORE_ASYNC_STATE,
		asyncState: ASYNC_STATE,
		symbolDispose
	};
	const _jcoComponentPostReturnTrapContext = {
		RuntimeError: WebAssembly.RuntimeError,
		lookup: _jcoComponentStateLookupContext,
		stackOverflow: "wasm trap: call stack exhausted",
		uncaughtException: "wasm trap: uncaught exception propagated out of component"
	};
	const _jcoComponentMayLeaveContext = {
		RuntimeError: WebAssembly.RuntimeError,
		instanceFlags: INSTANCE_FLAGS
	};
	const _jcoComponentRecordTrapContext = {
		RuntimeError: WebAssembly.RuntimeError,
		registers: CURRENT_TASK_META,
		lookup: _jcoComponentStateLookupContext
	};
	const _jcoFetchCompileContext = {
		WebAssembly,
		nodejsCompat: true,
		fileCache: _jcoInitializeFileCompileCache(true)
	};
	const symbolCabiDispose = _jcoInitializeSymbolCabiDispose();
	const symbolRscHandle = _jcoInitializeSymbolResourceHandle();
	const symbolRscRep = _jcoInitializeSymbolResourceRep();
	const HANDLE_TABLES = _jcoInitializeHandleTables();
	const ComponentError = _jcoInitializeComponentErrorClass();
	const hasOwnProperty = _jcoInitializeHasOwnProperty();
	if (!getCoreModule) getCoreModule = (name) => fetchCompile(_jcoFetchCompileContext, new URL("./" + name, import.meta.url));
	const module0 = getCoreModule("bindgen.core.wasm");
	Promise.resolve(module0).catch(() => {});
	const module1 = getCoreModule("bindgen.core2.wasm");
	Promise.resolve(module1).catch(() => {});
	const module2 = getCoreModule("bindgen.core3.wasm");
	Promise.resolve(module2).catch(() => {});
	const { pairId } = imports["local:bindgen/pairs"];
	if (pairId === void 0) {
		const err = new Error("unexpectedly undefined instance import 'pairId', was 'pairId' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getEnvironment } = imports["wasi:cli/environment"];
	if (getEnvironment === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getEnvironment', was 'getEnvironment' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { exit } = imports["wasi:cli/exit"];
	if (exit === void 0) {
		const err = new Error("unexpectedly undefined instance import 'exit', was 'exit' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getStderr } = imports["wasi:cli/stderr"];
	if (getStderr === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getStderr', was 'getStderr' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getStdin } = imports["wasi:cli/stdin"];
	if (getStdin === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getStdin', was 'getStdin' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getStdout } = imports["wasi:cli/stdout"];
	if (getStdout === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getStdout', was 'getStdout' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { TerminalInput } = imports["wasi:cli/terminal-input"];
	if (TerminalInput === void 0) {
		const err = new Error("unexpectedly undefined instance import 'TerminalInput', was 'TerminalInput' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { TerminalOutput } = imports["wasi:cli/terminal-output"];
	if (TerminalOutput === void 0) {
		const err = new Error("unexpectedly undefined instance import 'TerminalOutput', was 'TerminalOutput' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getTerminalStderr } = imports["wasi:cli/terminal-stderr"];
	if (getTerminalStderr === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getTerminalStderr', was 'getTerminalStderr' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getTerminalStdin } = imports["wasi:cli/terminal-stdin"];
	if (getTerminalStdin === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getTerminalStdin', was 'getTerminalStdin' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { getTerminalStdout } = imports["wasi:cli/terminal-stdout"];
	if (getTerminalStdout === void 0) {
		const err = new Error("unexpectedly undefined instance import 'getTerminalStdout', was 'getTerminalStdout' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { now, subscribeDuration } = imports["wasi:clocks/monotonic-clock"];
	if (now === void 0) {
		const err = new Error("unexpectedly undefined instance import 'now', was 'now' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	if (subscribeDuration === void 0) {
		const err = new Error("unexpectedly undefined instance import 'subscribeDuration', was 'subscribeDuration' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { now: now$1 } = imports["wasi:clocks/wall-clock"];
	if (now$1 === void 0) {
		const err = new Error("unexpectedly undefined instance import 'now$1', was 'now' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { Error: Error$1 } = imports["wasi:io/error"];
	if (Error$1 === void 0) {
		const err = new Error("unexpectedly undefined instance import 'Error$1', was 'Error' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { Pollable, poll } = imports["wasi:io/poll"];
	if (Pollable === void 0) {
		const err = new Error("unexpectedly undefined instance import 'Pollable', was 'Pollable' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	if (poll === void 0) {
		const err = new Error("unexpectedly undefined instance import 'poll', was 'poll' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { InputStream, OutputStream } = imports["wasi:io/streams"];
	if (InputStream === void 0) {
		const err = new Error("unexpectedly undefined instance import 'InputStream', was 'InputStream' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	if (OutputStream === void 0) {
		const err = new Error("unexpectedly undefined instance import 'OutputStream', was 'OutputStream' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	const { insecureSeed } = imports["wasi:random/insecure-seed"];
	if (insecureSeed === void 0) {
		const err = new Error("unexpectedly undefined instance import 'insecureSeed', was 'insecureSeed' available at instantiation?");
		console.error("ERROR:", err.toString());
		throw err;
	}
	let gen = (function* _initGenerator() {
		const instanceFlags0 = new WebAssembly.Global({
			value: "i32",
			mutable: true
		}, 1);
		INSTANCE_FLAGS.set(0, instanceFlags0);
		let _jcoSyncCallFailure = null;
		let exports0;
		const _trampoline10 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let variant0;
				switch (arg0) {
					case 0:
						variant0 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						variant0 = {
							tag: "err",
							val: void 0
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				try {
					_trackHostOperation(_jcoComponentHostOperationContext, () => exit(variant0));
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline10.fnName = "wasi:cli/exit@0.2.9#exit";
		const handleTable0 = [T_FLAG, 0];
		handleTable0._createdReps = new Set();
		handleTable0._componentIdx = 0;
		handleTable0._resourceKind = "host-defined resource";
		const captureTable0 = new Map();
		let captureCnt0 = 0;
		STORE_TRAP.resourceTables.push({
			handles: handleTable0,
			captures: captureTable0
		});
		HANDLE_TABLES[0] = handleTable0;
		const _trampoline11 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				var handle1 = arg0;
				var rep2 = rscTableGet(_jcoResourceTableGetContext, handleTable0, handle1).rep;
				var rsc0 = captureTable0.get(rep2);
				if (!rsc0) {
					rsc0 = Object.create(Pollable.prototype);
					Object.defineProperty(rsc0, symbolRscHandle, {
						writable: true,
						value: handle1
					});
					Object.defineProperty(rsc0, symbolRscRep, {
						writable: true,
						value: rep2
					});
				}
				_jcoCurrentBorrowContext.borrows.push(rsc0);
				try {
					_trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.block());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				for (const entry of _jcoCurrentBorrowContext.borrows) {
					const rsc = entry.rsc ?? entry;
					if (entry.drop) {
						if (rsc[symbolRscHandle]) entry.drop(rsc[symbolRscHandle]);
					}
					rsc[symbolRscHandle] = void 0;
				}
				_jcoCurrentBorrowContext.borrows = [];
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline11.fnName = "wasi:io/poll@0.2.9#block";
		const handleTable3 = [T_FLAG, 0];
		handleTable3._createdReps = new Set();
		handleTable3._componentIdx = 0;
		handleTable3._resourceKind = "host-defined resource";
		handleTable3._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable3._resourcePeers.push(handleTable3);
		const captureTable3 = new Map();
		let captureCnt3 = 0;
		STORE_TRAP.resourceTables.push({
			handles: handleTable3,
			captures: captureTable3
		});
		HANDLE_TABLES[3] = handleTable3;
		const _trampoline12 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				var handle1 = arg0;
				var rep2 = rscTableGet(_jcoResourceTableGetContext, handleTable3, handle1).rep;
				var rsc0 = captureTable3.get(rep2);
				if (!rsc0) {
					rsc0 = Object.create(OutputStream.prototype);
					Object.defineProperty(rsc0, symbolRscHandle, {
						writable: true,
						value: handle1
					});
					Object.defineProperty(rsc0, symbolRscRep, {
						writable: true,
						value: rep2
					});
				}
				_jcoCurrentBorrowContext.borrows.push(rsc0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.subscribe());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				for (const entry of _jcoCurrentBorrowContext.borrows) {
					const rsc = entry.rsc ?? entry;
					if (entry.drop) {
						if (rsc[symbolRscHandle]) entry.drop(rsc[symbolRscHandle]);
					}
					rsc[symbolRscHandle] = void 0;
				}
				_jcoCurrentBorrowContext.borrows = [];
				if (!(ret instanceof Pollable)) throw new TypeError("Resource error: Not a valid \"Pollable\" resource.");
				var handle3 = ret[symbolRscHandle];
				if (!handle3) {
					const rep = (ret[symbolRscRep] ?? ++captureCnt0) >>> 0;
					captureTable0.set(rep, ret);
					handle3 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable0, rep);
				}
				return handle3;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline12.fnName = "wasi:io/streams@0.2.9#subscribe";
		const handleTable2 = [T_FLAG, 0];
		handleTable2._createdReps = new Set();
		handleTable2._componentIdx = 0;
		handleTable2._resourceKind = "host-defined resource";
		handleTable2._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable2._resourcePeers.push(handleTable2);
		const captureTable2 = new Map();
		let captureCnt2 = 0;
		STORE_TRAP.resourceTables.push({
			handles: handleTable2,
			captures: captureTable2
		});
		HANDLE_TABLES[2] = handleTable2;
		const _trampoline13 = function() {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getStdin());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				if (!(ret instanceof InputStream)) throw new TypeError("Resource error: Not a valid \"InputStream\" resource.");
				var handle0 = ret[symbolRscHandle];
				if (!handle0) {
					const rep = (ret[symbolRscRep] ?? ++captureCnt2) >>> 0;
					captureTable2.set(rep, ret);
					handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable2, rep);
				}
				return handle0;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline13.fnName = "wasi:cli/stdin@0.2.9#getStdin";
		const _trampoline14 = function() {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getStdout());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				if (!(ret instanceof OutputStream)) throw new TypeError("Resource error: Not a valid \"OutputStream\" resource.");
				var handle0 = ret[symbolRscHandle];
				if (!handle0) {
					const rep = (ret[symbolRscRep] ?? ++captureCnt3) >>> 0;
					captureTable3.set(rep, ret);
					handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable3, rep);
				}
				return handle0;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline14.fnName = "wasi:cli/stdout@0.2.9#getStdout";
		const _trampoline15 = function() {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getStderr());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				if (!(ret instanceof OutputStream)) throw new TypeError("Resource error: Not a valid \"OutputStream\" resource.");
				var handle0 = ret[symbolRscHandle];
				if (!handle0) {
					const rep = (ret[symbolRscRep] ?? ++captureCnt3) >>> 0;
					captureTable3.set(rep, ret);
					handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable3, rep);
				}
				return handle0;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline15.fnName = "wasi:cli/stderr@0.2.9#getStderr";
		const _trampoline16 = function() {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => now());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				return toUint64(_jcoStrictNumericContext, ret);
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline16.fnName = "wasi:clocks/monotonic-clock@0.2.9#now";
		const _trampoline17 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => subscribeDuration(BigInt.asUintN(64, BigInt(arg0))));
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				if (!(ret instanceof Pollable)) throw new TypeError("Resource error: Not a valid \"Pollable\" resource.");
				var handle0 = ret[symbolRscHandle];
				if (!handle0) {
					const rep = (ret[symbolRscRep] ?? ++captureCnt0) >>> 0;
					captureTable0.set(rep, ret);
					handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable0, rep);
				}
				return handle0;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline17.fnName = "wasi:clocks/monotonic-clock@0.2.9#subscribeDuration";
		let exports1;
		let memory0;
		let realloc0;
		const _trampoline18 = function(arg0, arg1, arg2) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => pairId(arg0 >>> 0, arg1 >>> 0));
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var variant0 = ret;
				if (variant0 === null || variant0 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(arg2 >>> 0, 0, true);
				else {
					const e = variant0;
					dataView(_jcoDataViewCacheContext, memory0).setInt8(arg2 >>> 0, 1, true);
					dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg2 >>> 0) + 8, toUint64(_jcoStrictNumericContext, e), true);
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline18.fnName = "local:bindgen/pairs#pairId";
		const _trampoline19 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => insecureSeed());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var [tuple0_0, tuple0_1] = ret;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64(arg0 >>> 0, toUint64(_jcoStrictNumericContext, tuple0_0), true);
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg0 >>> 0) + 8, toUint64(_jcoStrictNumericContext, tuple0_1), true);
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline19.fnName = "wasi:random/insecure-seed@0.2.9#insecureSeed";
		const _trampoline20 = function(arg0, arg1, arg2) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				var len3 = arg1;
				var base3 = arg0 >>> 0 >>> 0;
				if (base3 < 0 || len3 < 0 || len3 > 67108863 || base3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - base3) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				if (base3 % 4 !== 0) throw new TypeError(`list pointer [${base3}] is not aligned to 4`);
				var result3 = [];
				for (let i = 0; i < len3; i++) {
					const base = base3 + i * 4;
					var handle1 = dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 0, true);
					var rep2 = rscTableGet(_jcoResourceTableGetContext, handleTable0, handle1).rep;
					var rsc0 = captureTable0.get(rep2);
					if (!rsc0) {
						rsc0 = Object.create(Pollable.prototype);
						Object.defineProperty(rsc0, symbolRscHandle, {
							writable: true,
							value: handle1
						});
						Object.defineProperty(rsc0, symbolRscRep, {
							writable: true,
							value: rep2
						});
					}
					_jcoCurrentBorrowContext.borrows.push(rsc0);
					result3.push(rsc0);
				}
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => poll(result3));
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				for (const entry of _jcoCurrentBorrowContext.borrows) {
					const rsc = entry.rsc ?? entry;
					if (entry.drop) {
						if (rsc[symbolRscHandle]) entry.drop(rsc[symbolRscHandle]);
					}
					rsc[symbolRscHandle] = void 0;
				}
				_jcoCurrentBorrowContext.borrows = [];
				var val4 = ret;
				var len4 = val4.length;
				var ptr4 = realloc0(0, 0, 4, len4 * 4);
				ptr4 >>>= 0;
				if (ptr4 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - ptr4;
					if (remaining < 0 || len4 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				let valData4;
				const valLenBytes4 = len4 * 4;
				if (Array.isArray(val4)) {
					let offset = 0;
					const dv4 = new DataView(memory0.buffer);
					for (const v of val4) {
						_requireValidNumericPrimitive("u32", v);
						dv4.setUint32(ptr4 + offset, v, true);
						offset += 4;
					}
				} else {
					valData4 = new Uint8Array(val4.buffer || val4, val4.byteOffset, valLenBytes4);
					new Uint8Array(memory0.buffer, ptr4, valLenBytes4).set(valData4);
				}
				dataView(_jcoDataViewCacheContext, memory0).setUint32((arg2 >>> 0) + 4, len4, true);
				dataView(_jcoDataViewCacheContext, memory0).setUint32(arg2 >>> 0, ptr4, true);
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline20.fnName = "wasi:io/poll@0.2.9#poll";
		const handleTable1 = [T_FLAG, 0];
		handleTable1._createdReps = new Set();
		handleTable1._componentIdx = 0;
		handleTable1._resourceKind = "host-defined resource";
		handleTable1._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable1._resourcePeers.push(handleTable1);
		const captureTable1 = new Map();
		let captureCnt1 = 0;
		STORE_TRAP.resourceTables.push({
			handles: handleTable1,
			captures: captureTable1
		});
		HANDLE_TABLES[1] = handleTable1;
		const _trampoline21 = function(arg0, arg1) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				var handle1 = arg0;
				var rep2 = rscTableGet(_jcoResourceTableGetContext, handleTable3, handle1).rep;
				var rsc0 = captureTable3.get(rep2);
				if (!rsc0) {
					rsc0 = Object.create(OutputStream.prototype);
					Object.defineProperty(rsc0, symbolRscHandle, {
						writable: true,
						value: handle1
					});
					Object.defineProperty(rsc0, symbolRscRep, {
						writable: true,
						value: rep2
					});
				}
				_jcoCurrentBorrowContext.borrows.push(rsc0);
				let ret;
				try {
					const hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.checkWrite());
					ret = hostRet3 !== null && typeof hostRet3 === "object" && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
						tag: "ok",
						val: hostRet3
					};
				} catch (e) {
					if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
					ret = {
						tag: "err",
						val: getErrorPayload(hasOwnProperty, e)
					};
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				for (const entry of _jcoCurrentBorrowContext.borrows) {
					const rsc = entry.rsc ?? entry;
					if (entry.drop) {
						if (rsc[symbolRscHandle]) entry.drop(rsc[symbolRscHandle]);
					}
					rsc[symbolRscHandle] = void 0;
				}
				_jcoCurrentBorrowContext.borrows = [];
				var variant6 = ret;
				switch (variant6.tag) {
					case "ok": {
						const e = variant6.val;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(arg1 >>> 0, 0, true);
						dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 8, toUint64(_jcoStrictNumericContext, e), true);
						break;
					}
					case "err": {
						const e = variant6.val;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(arg1 >>> 0, 1, true);
						var variant5 = e;
						switch (variant5.tag) {
							case "last-operation-failed": {
								const e = variant5.val;
								dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, 0, true);
								if (!(e instanceof Error$1)) throw new TypeError("Resource error: Not a valid \"Error\" resource.");
								var handle4 = e[symbolRscHandle];
								if (!handle4) {
									const rep = (e[symbolRscRep] ?? ++captureCnt1) >>> 0;
									captureTable1.set(rep, e);
									handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep);
								}
								dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 12, handle4, true);
								break;
							}
							case "closed":
								dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, 1, true);
								break;
							default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant5.tag)}\` (received \`${variant5}\`) specified for \`StreamError\``);
						}
						break;
					}
					default: throw new TypeError("invalid variant specified for result");
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline21.fnName = "wasi:io/streams@0.2.9#checkWrite";
		const _trampoline22 = function(arg0, arg1, arg2, arg3) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				var handle1 = arg0;
				var rep2 = rscTableGet(_jcoResourceTableGetContext, handleTable3, handle1).rep;
				var rsc0 = captureTable3.get(rep2);
				if (!rsc0) {
					rsc0 = Object.create(OutputStream.prototype);
					Object.defineProperty(rsc0, symbolRscHandle, {
						writable: true,
						value: handle1
					});
					Object.defineProperty(rsc0, symbolRscRep, {
						writable: true,
						value: rep2
					});
				}
				_jcoCurrentBorrowContext.borrows.push(rsc0);
				var ptr3 = arg1 >>> 0 >>> 0;
				var len3 = arg2;
				if (ptr3 < 0 || len3 < 0 || len3 > 0xfffffff || ptr3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - ptr3) / 1)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				if (ptr3 % 1 !== 0) throw new TypeError(`list pointer [${ptr3}] is not aligned to 1`);
				var result3 = new Uint8Array(memory0.buffer, ptr3, len3).slice();
				let ret;
				try {
					const hostRet4 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.write(result3));
					ret = hostRet4 !== null && typeof hostRet4 === "object" && (hostRet4.tag === "ok" || hostRet4.tag === "err") ? hostRet4 : {
						tag: "ok",
						val: hostRet4
					};
				} catch (e) {
					if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
					ret = {
						tag: "err",
						val: getErrorPayload(hasOwnProperty, e)
					};
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				for (const entry of _jcoCurrentBorrowContext.borrows) {
					const rsc = entry.rsc ?? entry;
					if (entry.drop) {
						if (rsc[symbolRscHandle]) entry.drop(rsc[symbolRscHandle]);
					}
					rsc[symbolRscHandle] = void 0;
				}
				_jcoCurrentBorrowContext.borrows = [];
				var variant7 = ret;
				switch (variant7.tag) {
					case "ok":
						variant7.val;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(arg3 >>> 0, 0, true);
						break;
					case "err": {
						const e = variant7.val;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(arg3 >>> 0, 1, true);
						var variant6 = e;
						switch (variant6.tag) {
							case "last-operation-failed": {
								const e = variant6.val;
								dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 4, 0, true);
								if (!(e instanceof Error$1)) throw new TypeError("Resource error: Not a valid \"Error\" resource.");
								var handle5 = e[symbolRscHandle];
								if (!handle5) {
									const rep = (e[symbolRscRep] ?? ++captureCnt1) >>> 0;
									captureTable1.set(rep, e);
									handle5 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep);
								}
								dataView(_jcoDataViewCacheContext, memory0).setInt32((arg3 >>> 0) + 8, handle5, true);
								break;
							}
							case "closed":
								dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 4, 1, true);
								break;
							default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant6.tag)}\` (received \`${variant6}\`) specified for \`StreamError\``);
						}
						break;
					}
					default: throw new TypeError("invalid variant specified for result");
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline22.fnName = "wasi:io/streams@0.2.9#write";
		const _trampoline23 = function(arg0, arg1) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				var handle1 = arg0;
				var rep2 = rscTableGet(_jcoResourceTableGetContext, handleTable3, handle1).rep;
				var rsc0 = captureTable3.get(rep2);
				if (!rsc0) {
					rsc0 = Object.create(OutputStream.prototype);
					Object.defineProperty(rsc0, symbolRscHandle, {
						writable: true,
						value: handle1
					});
					Object.defineProperty(rsc0, symbolRscRep, {
						writable: true,
						value: rep2
					});
				}
				_jcoCurrentBorrowContext.borrows.push(rsc0);
				let ret;
				try {
					const hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.blockingFlush());
					ret = hostRet3 !== null && typeof hostRet3 === "object" && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
						tag: "ok",
						val: hostRet3
					};
				} catch (e) {
					if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
					ret = {
						tag: "err",
						val: getErrorPayload(hasOwnProperty, e)
					};
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				for (const entry of _jcoCurrentBorrowContext.borrows) {
					const rsc = entry.rsc ?? entry;
					if (entry.drop) {
						if (rsc[symbolRscHandle]) entry.drop(rsc[symbolRscHandle]);
					}
					rsc[symbolRscHandle] = void 0;
				}
				_jcoCurrentBorrowContext.borrows = [];
				var variant6 = ret;
				switch (variant6.tag) {
					case "ok":
						variant6.val;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(arg1 >>> 0, 0, true);
						break;
					case "err": {
						const e = variant6.val;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(arg1 >>> 0, 1, true);
						var variant5 = e;
						switch (variant5.tag) {
							case "last-operation-failed": {
								const e = variant5.val;
								dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 4, 0, true);
								if (!(e instanceof Error$1)) throw new TypeError("Resource error: Not a valid \"Error\" resource.");
								var handle4 = e[symbolRscHandle];
								if (!handle4) {
									const rep = (e[symbolRscRep] ?? ++captureCnt1) >>> 0;
									captureTable1.set(rep, e);
									handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep);
								}
								dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 8, handle4, true);
								break;
							}
							case "closed":
								dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 4, 1, true);
								break;
							default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant5.tag)}\` (received \`${variant5}\`) specified for \`StreamError\``);
						}
						break;
					}
					default: throw new TypeError("invalid variant specified for result");
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline23.fnName = "wasi:io/streams@0.2.9#blockingFlush";
		const _trampoline24 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getEnvironment());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var vec3 = ret;
				var len3 = vec3.length;
				var result3 = realloc0(0, 0, 4, len3 * 16);
				result3 >>>= 0;
				if (result3 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result3;
					if (remaining < 0 || len3 > Math.floor(remaining / 16)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result3 < 0 || len3 < 0 || len3 > 0xffffff || result3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - result3) / 16)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len3; i++) {
					const e = vec3[i];
					const base = result3 + i * 16;
					var [tuple0_0, tuple0_1] = e;
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple0_0, realloc0, memory0);
					var ptr1 = encodeRes.ptr;
					var len1 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len1, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr1, true);
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple0_1, realloc0, memory0);
					var ptr2 = encodeRes.ptr;
					var len2 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len2, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr2, true);
				}
				dataView(_jcoDataViewCacheContext, memory0).setUint32((arg0 >>> 0) + 4, len3, true);
				dataView(_jcoDataViewCacheContext, memory0).setUint32(arg0 >>> 0, result3, true);
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline24.fnName = "wasi:cli/environment@0.2.9#getEnvironment";
		const handleTable4 = [T_FLAG, 0];
		handleTable4._createdReps = new Set();
		handleTable4._componentIdx = 0;
		handleTable4._resourceKind = "host-defined resource";
		handleTable4._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable4._resourcePeers.push(handleTable4);
		const captureTable4 = new Map();
		let captureCnt4 = 0;
		STORE_TRAP.resourceTables.push({
			handles: handleTable4,
			captures: captureTable4
		});
		HANDLE_TABLES[4] = handleTable4;
		const _trampoline25 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getTerminalStdin());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var variant1 = ret;
				if (variant1 === null || variant1 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(arg0 >>> 0, 0, true);
				else {
					const e = variant1;
					dataView(_jcoDataViewCacheContext, memory0).setInt8(arg0 >>> 0, 1, true);
					if (!(e instanceof TerminalInput)) throw new TypeError("Resource error: Not a valid \"TerminalInput\" resource.");
					var handle0 = e[symbolRscHandle];
					if (!handle0) {
						const rep = (e[symbolRscRep] ?? ++captureCnt4) >>> 0;
						captureTable4.set(rep, e);
						handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable4, rep);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 4, handle0, true);
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline25.fnName = "wasi:cli/terminal-stdin@0.2.9#getTerminalStdin";
		const handleTable5 = [T_FLAG, 0];
		handleTable5._createdReps = new Set();
		handleTable5._componentIdx = 0;
		handleTable5._resourceKind = "host-defined resource";
		handleTable5._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable5._resourcePeers.push(handleTable5);
		const captureTable5 = new Map();
		let captureCnt5 = 0;
		STORE_TRAP.resourceTables.push({
			handles: handleTable5,
			captures: captureTable5
		});
		HANDLE_TABLES[5] = handleTable5;
		const _trampoline26 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getTerminalStdout());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var variant1 = ret;
				if (variant1 === null || variant1 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(arg0 >>> 0, 0, true);
				else {
					const e = variant1;
					dataView(_jcoDataViewCacheContext, memory0).setInt8(arg0 >>> 0, 1, true);
					if (!(e instanceof TerminalOutput)) throw new TypeError("Resource error: Not a valid \"TerminalOutput\" resource.");
					var handle0 = e[symbolRscHandle];
					if (!handle0) {
						const rep = (e[symbolRscRep] ?? ++captureCnt5) >>> 0;
						captureTable5.set(rep, e);
						handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable5, rep);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 4, handle0, true);
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline26.fnName = "wasi:cli/terminal-stdout@0.2.9#getTerminalStdout";
		const _trampoline27 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getTerminalStderr());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var variant1 = ret;
				if (variant1 === null || variant1 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(arg0 >>> 0, 0, true);
				else {
					const e = variant1;
					dataView(_jcoDataViewCacheContext, memory0).setInt8(arg0 >>> 0, 1, true);
					if (!(e instanceof TerminalOutput)) throw new TypeError("Resource error: Not a valid \"TerminalOutput\" resource.");
					var handle0 = e[symbolRscHandle];
					if (!handle0) {
						const rep = (e[symbolRscRep] ?? ++captureCnt5) >>> 0;
						captureTable5.set(rep, e);
						handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable5, rep);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 4, handle0, true);
				}
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline27.fnName = "wasi:cli/terminal-stderr@0.2.9#getTerminalStderr";
		const _trampoline28 = function(arg0) {
			try {
				_checkMayLeave(_jcoComponentMayLeaveContext, 0);
				let ret;
				try {
					ret = _trackHostOperation(_jcoComponentHostOperationContext, () => now$1());
				} catch (err) {
					if (!STORE_TRAP.stopped && _jcoSyncCallFailure === null) _jcoSyncCallFailure = { error: err };
					throw err;
				}
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
				var { seconds: v0_0, nanoseconds: v0_1 } = ret;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64(arg0 >>> 0, toUint64(_jcoStrictNumericContext, v0_0), true);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 8, toUint32(_jcoStrictNumericContext, v0_1), true);
				return;
			} catch (err) {
				throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, false);
			}
		};
		_trampoline28.fnName = "wasi:clocks/wall-clock@0.2.9#now$1";
		let exports2;
		let postReturn0;
		let postReturn1;
		let postReturn2;
		let postReturn3;
		let postReturn4;
		let postReturn5;
		let postReturn6;
		let postReturn7;
		let postReturn8;
		let postReturn9;
		let postReturn10;
		let postReturn11;
		let postReturn12;
		const handleTable6 = [T_FLAG, 0];
		handleTable6._createdReps = new Set();
		handleTable6._componentIdx = 0;
		handleTable6._resourceKind = "guest-defined resource";
		handleTable6._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable6._resourcePeers.push(handleTable6);
		const finalizationRegistry6 = finalizationRegistryCreate((handle) => {
			const { rep } = rscTableRemove(_jcoResourceRemoveContext, handleTable6, handle);
			if (!STORE_TRAP.stopped) exports0["12"](rep);
		});
		HANDLE_TABLES[6] = handleTable6;
		const handleTable7 = [T_FLAG, 0];
		handleTable7._createdReps = new Set();
		handleTable7._componentIdx = 0;
		handleTable7._resourceKind = "guest-defined resource";
		handleTable7._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
		handleTable7._resourcePeers.push(handleTable7);
		const finalizationRegistry7 = finalizationRegistryCreate((handle) => {
			const { rep } = rscTableRemove(_jcoResourceRemoveContext, handleTable7, handle);
			if (!STORE_TRAP.stopped) exports0["11"](rep);
		});
		HANDLE_TABLES[7] = handleTable7;
		const handleTable8 = [T_FLAG, 0];
		handleTable8._createdReps = new Set();
		handleTable8._componentIdx = 3;
		handleTable8._resourceKind = "guest-defined resource";
		finalizationRegistryCreate((handle) => {
			const { rep } = rscTableRemove(_jcoResourceRemoveContext, handleTable8, handle);
			if (!STORE_TRAP.stopped) exports0["12"](rep);
		});
		HANDLE_TABLES[8] = handleTable8;
		const handleTable9 = [T_FLAG, 0];
		handleTable9._createdReps = new Set();
		handleTable9._componentIdx = 4;
		handleTable9._resourceKind = "guest-defined resource";
		finalizationRegistryCreate((handle) => {
			const { rep } = rscTableRemove(_jcoResourceRemoveContext, handleTable9, handle);
			if (!STORE_TRAP.stopped) exports0["11"](rep);
		});
		HANDLE_TABLES[9] = handleTable9;
		let exports1GenerateAst;
		function generateAst(arg0) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var val0 = arg0;
				var len0 = Array.isArray(val0) ? val0.length : val0.byteLength;
				var ptr0 = realloc0(0, 0, 1, len0 * 1);
				ptr0 >>>= 0;
				{
					const remaining = memory0.buffer.byteLength - ptr0;
					if (remaining < 0 || len0 > remaining) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				let valData0;
				const valLenBytes0 = len0 * 1;
				if (Array.isArray(val0)) {
					let offset = 0;
					const dv0 = new DataView(memory0.buffer);
					for (const v of val0) {
						_requireValidNumericPrimitive("u8", v);
						dv0.setUint8(ptr0 + offset, v, true);
						offset += 1;
					}
				} else {
					valData0 = new Uint8Array(val0.buffer || val0, val0.byteOffset, valLenBytes0);
					new Uint8Array(memory0.buffer, ptr0, valLenBytes0).set(valData0);
				}
				let ret;
				try {
					ret = exports1GenerateAst(ptr0, len0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr1 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len1 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer1 = memory0.buffer;
						if (ptr1 + len1 * 1 > buffer1.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer1, ptr1, len1))
						};
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant3;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		let exports1Demangle;
		function demangle(arg0) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg0, realloc0, memory0);
				var ptr0 = encodeRes.ptr;
				var len0 = encodeRes.len;
				let ret;
				try {
					ret = exports1Demangle(ptr0, len0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant2;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant2 = void 0;
						break;
					case 1:
						var ptr1 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len1 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer1 = memory0.buffer;
						if (ptr1 + len1 * 1 > buffer1.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant2 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer1, ptr1, len1));
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = variant2;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		let waveFormat;
		function format(arg0, arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var vec16 = arg0;
				var len16 = vec16.length;
				var result16 = realloc0(0, 0, 4, len16 * 20);
				result16 >>>= 0;
				if (result16 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result16;
					if (remaining < 0 || len16 > Math.floor(remaining / 20)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result16 < 0 || len16 < 0 || len16 > 0xcccccc || result16 > memory0.buffer.byteLength || len16 > Math.floor((memory0.buffer.byteLength - result16) / 20)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len16; i++) {
					const e = vec16[i];
					const base = result16 + i * 20;
					var variant15 = e;
					switch (variant15.tag) {
						case "bool":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 0, true);
							break;
						case "s8":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 1, true);
							break;
						case "s16":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 2, true);
							break;
						case "s32":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 3, true);
							break;
						case "s64":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 4, true);
							break;
						case "u8":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 5, true);
							break;
						case "u16":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 6, true);
							break;
						case "u32":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 7, true);
							break;
						case "u64":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 8, true);
							break;
						case "f32":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 9, true);
							break;
						case "f64":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 10, true);
							break;
						case "char":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 11, true);
							break;
						case "string":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 12, true);
							break;
						case "list": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 13, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 4, toUint32(_jcoStrictNumericContext, e), true);
							break;
						}
						case "record": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 14, true);
							var vec2 = e;
							var len2 = vec2.length;
							var result2 = realloc0(0, 0, 4, len2 * 12);
							result2 >>>= 0;
							if (result2 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result2;
								if (remaining < 0 || len2 > Math.floor(remaining / 12)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result2 < 0 || len2 < 0 || len2 > 22369621 || result2 > memory0.buffer.byteLength || len2 > Math.floor((memory0.buffer.byteLength - result2) / 12)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len2; i++) {
								const e = vec2[i];
								const base = result2 + i * 12;
								var [tuple0_0, tuple0_1] = e;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple0_0, realloc0, memory0);
								var ptr1 = encodeRes.ptr;
								var len1 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len1, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, toUint32(_jcoStrictNumericContext, tuple0_1), true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len2, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result2, true);
							break;
						}
						case "tuple": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 15, true);
							var val3 = e;
							var len3 = val3.length;
							var ptr3 = realloc0(0, 0, 4, len3 * 4);
							ptr3 >>>= 0;
							if (ptr3 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - ptr3;
								if (remaining < 0 || len3 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							let valData3;
							const valLenBytes3 = len3 * 4;
							if (Array.isArray(val3)) {
								let offset = 0;
								const dv3 = new DataView(memory0.buffer);
								for (const v of val3) {
									_requireValidNumericPrimitive("u32", v);
									dv3.setUint32(ptr3 + offset, v, true);
									offset += 4;
								}
							} else {
								valData3 = new Uint8Array(val3.buffer || val3, val3.byteOffset, valLenBytes3);
								new Uint8Array(memory0.buffer, ptr3, valLenBytes3).set(valData3);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len3, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, ptr3, true);
							break;
						}
						case "variant": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 16, true);
							var vec7 = e;
							var len7 = vec7.length;
							var result7 = realloc0(0, 0, 4, len7 * 16);
							result7 >>>= 0;
							if (result7 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result7;
								if (remaining < 0 || len7 > Math.floor(remaining / 16)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result7 < 0 || len7 < 0 || len7 > 0xffffff || result7 > memory0.buffer.byteLength || len7 > Math.floor((memory0.buffer.byteLength - result7) / 16)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len7; i++) {
								const e = vec7[i];
								const base = result7 + i * 16;
								var [tuple4_0, tuple4_1] = e;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple4_0, realloc0, memory0);
								var ptr5 = encodeRes.ptr;
								var len5 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len5, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr5, true);
								var variant6 = tuple4_1;
								if (variant6 === null || variant6 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 0, true);
								else {
									const e = variant6;
									dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 1, true);
									dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 12, toUint32(_jcoStrictNumericContext, e), true);
								}
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len7, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result7, true);
							break;
						}
						case "enum": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 17, true);
							var vec9 = e;
							var len9 = vec9.length;
							var result9 = realloc0(0, 0, 4, len9 * 8);
							result9 >>>= 0;
							if (result9 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result9;
								if (remaining < 0 || len9 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result9 < 0 || len9 < 0 || len9 > 33554431 || result9 > memory0.buffer.byteLength || len9 > Math.floor((memory0.buffer.byteLength - result9) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len9; i++) {
								const e = vec9[i];
								const base = result9 + i * 8;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
								var ptr8 = encodeRes.ptr;
								var len8 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len8, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr8, true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len9, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result9, true);
							break;
						}
						case "option": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 18, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 4, toUint32(_jcoStrictNumericContext, e), true);
							break;
						}
						case "result": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 19, true);
							var [tuple10_0, tuple10_1] = e;
							var variant11 = tuple10_0;
							if (variant11 === null || variant11 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 4, 0, true);
							else {
								const e = variant11;
								dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 4, 1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, toUint32(_jcoStrictNumericContext, e), true);
							}
							var variant12 = tuple10_1;
							if (variant12 === null || variant12 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 0, true);
							else {
								const e = variant12;
								dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 16, toUint32(_jcoStrictNumericContext, e), true);
							}
							break;
						}
						case "flags": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 20, true);
							var vec14 = e;
							var len14 = vec14.length;
							var result14 = realloc0(0, 0, 4, len14 * 8);
							result14 >>>= 0;
							if (result14 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result14;
								if (remaining < 0 || len14 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result14 < 0 || len14 < 0 || len14 > 33554431 || result14 > memory0.buffer.byteLength || len14 > Math.floor((memory0.buffer.byteLength - result14) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len14; i++) {
								const e = vec14[i];
								const base = result14 + i * 8;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
								var ptr13 = encodeRes.ptr;
								var len13 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len13, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr13, true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len14, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result14, true);
							break;
						}
						case "handle":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 21, true);
							break;
						default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant15.tag)}\` (received \`${variant15}\`) specified for \`TypeNode\``);
					}
				}
				var vec33 = arg1;
				var len33 = vec33.length;
				var result33 = realloc0(0, 0, 8, len33 * 24);
				result33 >>>= 0;
				if (result33 % 8 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result33;
					if (remaining < 0 || len33 > Math.floor(remaining / 24)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result33 < 0 || len33 < 0 || len33 > 0xaaaaaa || result33 > memory0.buffer.byteLength || len33 > Math.floor((memory0.buffer.byteLength - result33) / 24)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len33; i++) {
					const e = vec33[i];
					const base = result33 + i * 24;
					var variant32 = e;
					switch (variant32.tag) {
						case "bool": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 0, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, e ? 1 : 0, true);
							break;
						}
						case "s8": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 1, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, toInt8(_jcoStrictNumericContext, e), true);
							break;
						}
						case "s16": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 2, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt16(base + 8, toInt16(_jcoStrictNumericContext, e), true);
							break;
						}
						case "s32": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 3, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, toInt32(_jcoStrictNumericContext, e), true);
							break;
						}
						case "s64": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 4, true);
							dataView(_jcoDataViewCacheContext, memory0).setBigInt64(base + 8, toInt64(_jcoStrictNumericContext, e), true);
							break;
						}
						case "u8": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 5, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, toUint8(_jcoStrictNumericContext, e), true);
							break;
						}
						case "u16": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 6, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt16(base + 8, toUint16(_jcoStrictNumericContext, e), true);
							break;
						}
						case "u32": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 7, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, toUint32(_jcoStrictNumericContext, e), true);
							break;
						}
						case "u64": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 8, true);
							dataView(_jcoDataViewCacheContext, memory0).setBigInt64(base + 8, toUint64(_jcoStrictNumericContext, e), true);
							break;
						}
						case "f32": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 9, true);
							dataView(_jcoDataViewCacheContext, memory0).setFloat32(base + 8, +e, true);
							break;
						}
						case "f64": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 10, true);
							dataView(_jcoDataViewCacheContext, memory0).setFloat64(base + 8, +e, true);
							break;
						}
						case "char": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 11, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, validateHostChar(e), true);
							break;
						}
						case "string": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 12, true);
							var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
							var ptr17 = encodeRes.ptr;
							var len17 = encodeRes.len;
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len17, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr17, true);
							break;
						}
						case "list": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 13, true);
							var val18 = e;
							var len18 = val18.length;
							var ptr18 = realloc0(0, 0, 4, len18 * 4);
							ptr18 >>>= 0;
							if (ptr18 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - ptr18;
								if (remaining < 0 || len18 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							let valData18;
							const valLenBytes18 = len18 * 4;
							if (Array.isArray(val18)) {
								let offset = 0;
								const dv18 = new DataView(memory0.buffer);
								for (const v of val18) {
									_requireValidNumericPrimitive("u32", v);
									dv18.setUint32(ptr18 + offset, v, true);
									offset += 4;
								}
							} else {
								valData18 = new Uint8Array(val18.buffer || val18, val18.byteOffset, valLenBytes18);
								new Uint8Array(memory0.buffer, ptr18, valLenBytes18).set(valData18);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len18, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr18, true);
							break;
						}
						case "record": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 14, true);
							var val19 = e;
							var len19 = val19.length;
							var ptr19 = realloc0(0, 0, 4, len19 * 4);
							ptr19 >>>= 0;
							if (ptr19 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - ptr19;
								if (remaining < 0 || len19 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							let valData19;
							const valLenBytes19 = len19 * 4;
							if (Array.isArray(val19)) {
								let offset = 0;
								const dv19 = new DataView(memory0.buffer);
								for (const v of val19) {
									_requireValidNumericPrimitive("u32", v);
									dv19.setUint32(ptr19 + offset, v, true);
									offset += 4;
								}
							} else {
								valData19 = new Uint8Array(val19.buffer || val19, val19.byteOffset, valLenBytes19);
								new Uint8Array(memory0.buffer, ptr19, valLenBytes19).set(valData19);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len19, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr19, true);
							break;
						}
						case "tuple": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 15, true);
							var val20 = e;
							var len20 = val20.length;
							var ptr20 = realloc0(0, 0, 4, len20 * 4);
							ptr20 >>>= 0;
							if (ptr20 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - ptr20;
								if (remaining < 0 || len20 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							let valData20;
							const valLenBytes20 = len20 * 4;
							if (Array.isArray(val20)) {
								let offset = 0;
								const dv20 = new DataView(memory0.buffer);
								for (const v of val20) {
									_requireValidNumericPrimitive("u32", v);
									dv20.setUint32(ptr20 + offset, v, true);
									offset += 4;
								}
							} else {
								valData20 = new Uint8Array(val20.buffer || val20, val20.byteOffset, valLenBytes20);
								new Uint8Array(memory0.buffer, ptr20, valLenBytes20).set(valData20);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len20, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr20, true);
							break;
						}
						case "variant": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 16, true);
							var [tuple21_0, tuple21_1] = e;
							var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple21_0, realloc0, memory0);
							var ptr22 = encodeRes.ptr;
							var len22 = encodeRes.len;
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len22, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr22, true);
							var variant23 = tuple21_1;
							if (variant23 === null || variant23 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 16, 0, true);
							else {
								const e = variant23;
								dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 16, 1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 20, toUint32(_jcoStrictNumericContext, e), true);
							}
							break;
						}
						case "enum": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 17, true);
							var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
							var ptr24 = encodeRes.ptr;
							var len24 = encodeRes.len;
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len24, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr24, true);
							break;
						}
						case "option": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 18, true);
							var variant25 = e;
							if (variant25 === null || variant25 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 0, true);
							else {
								const e = variant25;
								dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 12, toUint32(_jcoStrictNumericContext, e), true);
							}
							break;
						}
						case "result": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 19, true);
							var variant28 = e;
							switch (variant28.tag) {
								case "ok": {
									const e = variant28.val;
									dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 0, true);
									var variant26 = e;
									if (variant26 === null || variant26 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 0, true);
									else {
										const e = variant26;
										dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 1, true);
										dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 16, toUint32(_jcoStrictNumericContext, e), true);
									}
									break;
								}
								case "err": {
									const e = variant28.val;
									dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 1, true);
									var variant27 = e;
									if (variant27 === null || variant27 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 0, true);
									else {
										const e = variant27;
										dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 1, true);
										dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 16, toUint32(_jcoStrictNumericContext, e), true);
									}
									break;
								}
								default: throw new TypeError("invalid variant specified for result");
							}
							break;
						}
						case "flags": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 20, true);
							var vec30 = e;
							var len30 = vec30.length;
							var result30 = realloc0(0, 0, 4, len30 * 8);
							result30 >>>= 0;
							if (result30 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result30;
								if (remaining < 0 || len30 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result30 < 0 || len30 < 0 || len30 > 33554431 || result30 > memory0.buffer.byteLength || len30 > Math.floor((memory0.buffer.byteLength - result30) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len30; i++) {
								const e = vec30[i];
								const base = result30 + i * 8;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
								var ptr29 = encodeRes.ptr;
								var len29 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len29, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr29, true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len30, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, result30, true);
							break;
						}
						case "handle": {
							const e = variant32.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 21, true);
							var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
							var ptr31 = encodeRes.ptr;
							var len31 = encodeRes.len;
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len31, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr31, true);
							break;
						}
						default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant32.tag)}\` (received \`${variant32}\`) specified for \`ValueNode\``);
					}
				}
				let ret;
				try {
					ret = waveFormat(result16, len16, result33, len33);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant36;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr34 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len34 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer34 = memory0.buffer;
						if (ptr34 + len34 * 1 > buffer34.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant36 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer34, ptr34, len34))
						};
						break;
					case 1:
						var ptr35 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len35 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer35 = memory0.buffer;
						if (ptr35 + len35 * 1 > buffer35.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant36 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer35, ptr35, len35))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant36;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		let waveParse;
		function parse(arg0, arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var vec16 = arg0;
				var len16 = vec16.length;
				var result16 = realloc0(0, 0, 4, len16 * 20);
				result16 >>>= 0;
				if (result16 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result16;
					if (remaining < 0 || len16 > Math.floor(remaining / 20)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result16 < 0 || len16 < 0 || len16 > 0xcccccc || result16 > memory0.buffer.byteLength || len16 > Math.floor((memory0.buffer.byteLength - result16) / 20)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len16; i++) {
					const e = vec16[i];
					const base = result16 + i * 20;
					var variant15 = e;
					switch (variant15.tag) {
						case "bool":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 0, true);
							break;
						case "s8":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 1, true);
							break;
						case "s16":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 2, true);
							break;
						case "s32":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 3, true);
							break;
						case "s64":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 4, true);
							break;
						case "u8":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 5, true);
							break;
						case "u16":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 6, true);
							break;
						case "u32":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 7, true);
							break;
						case "u64":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 8, true);
							break;
						case "f32":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 9, true);
							break;
						case "f64":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 10, true);
							break;
						case "char":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 11, true);
							break;
						case "string":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 12, true);
							break;
						case "list": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 13, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 4, toUint32(_jcoStrictNumericContext, e), true);
							break;
						}
						case "record": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 14, true);
							var vec2 = e;
							var len2 = vec2.length;
							var result2 = realloc0(0, 0, 4, len2 * 12);
							result2 >>>= 0;
							if (result2 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result2;
								if (remaining < 0 || len2 > Math.floor(remaining / 12)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result2 < 0 || len2 < 0 || len2 > 22369621 || result2 > memory0.buffer.byteLength || len2 > Math.floor((memory0.buffer.byteLength - result2) / 12)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len2; i++) {
								const e = vec2[i];
								const base = result2 + i * 12;
								var [tuple0_0, tuple0_1] = e;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple0_0, realloc0, memory0);
								var ptr1 = encodeRes.ptr;
								var len1 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len1, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, toUint32(_jcoStrictNumericContext, tuple0_1), true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len2, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result2, true);
							break;
						}
						case "tuple": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 15, true);
							var val3 = e;
							var len3 = val3.length;
							var ptr3 = realloc0(0, 0, 4, len3 * 4);
							ptr3 >>>= 0;
							if (ptr3 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - ptr3;
								if (remaining < 0 || len3 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							let valData3;
							const valLenBytes3 = len3 * 4;
							if (Array.isArray(val3)) {
								let offset = 0;
								const dv3 = new DataView(memory0.buffer);
								for (const v of val3) {
									_requireValidNumericPrimitive("u32", v);
									dv3.setUint32(ptr3 + offset, v, true);
									offset += 4;
								}
							} else {
								valData3 = new Uint8Array(val3.buffer || val3, val3.byteOffset, valLenBytes3);
								new Uint8Array(memory0.buffer, ptr3, valLenBytes3).set(valData3);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len3, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, ptr3, true);
							break;
						}
						case "variant": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 16, true);
							var vec7 = e;
							var len7 = vec7.length;
							var result7 = realloc0(0, 0, 4, len7 * 16);
							result7 >>>= 0;
							if (result7 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result7;
								if (remaining < 0 || len7 > Math.floor(remaining / 16)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result7 < 0 || len7 < 0 || len7 > 0xffffff || result7 > memory0.buffer.byteLength || len7 > Math.floor((memory0.buffer.byteLength - result7) / 16)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len7; i++) {
								const e = vec7[i];
								const base = result7 + i * 16;
								var [tuple4_0, tuple4_1] = e;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, tuple4_0, realloc0, memory0);
								var ptr5 = encodeRes.ptr;
								var len5 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len5, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr5, true);
								var variant6 = tuple4_1;
								if (variant6 === null || variant6 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 0, true);
								else {
									const e = variant6;
									dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 1, true);
									dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 12, toUint32(_jcoStrictNumericContext, e), true);
								}
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len7, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result7, true);
							break;
						}
						case "enum": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 17, true);
							var vec9 = e;
							var len9 = vec9.length;
							var result9 = realloc0(0, 0, 4, len9 * 8);
							result9 >>>= 0;
							if (result9 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result9;
								if (remaining < 0 || len9 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result9 < 0 || len9 < 0 || len9 > 33554431 || result9 > memory0.buffer.byteLength || len9 > Math.floor((memory0.buffer.byteLength - result9) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len9; i++) {
								const e = vec9[i];
								const base = result9 + i * 8;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
								var ptr8 = encodeRes.ptr;
								var len8 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len8, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr8, true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len9, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result9, true);
							break;
						}
						case "option": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 18, true);
							dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 4, toUint32(_jcoStrictNumericContext, e), true);
							break;
						}
						case "result": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 19, true);
							var [tuple10_0, tuple10_1] = e;
							var variant11 = tuple10_0;
							if (variant11 === null || variant11 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 4, 0, true);
							else {
								const e = variant11;
								dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 4, 1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 8, toUint32(_jcoStrictNumericContext, e), true);
							}
							var variant12 = tuple10_1;
							if (variant12 === null || variant12 === void 0) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 0, true);
							else {
								const e = variant12;
								dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 12, 1, true);
								dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 16, toUint32(_jcoStrictNumericContext, e), true);
							}
							break;
						}
						case "flags": {
							const e = variant15.val;
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 20, true);
							var vec14 = e;
							var len14 = vec14.length;
							var result14 = realloc0(0, 0, 4, len14 * 8);
							result14 >>>= 0;
							if (result14 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
							{
								const remaining = memory0.buffer.byteLength - result14;
								if (remaining < 0 || len14 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
							}
							if (result14 < 0 || len14 < 0 || len14 > 33554431 || result14 > memory0.buffer.byteLength || len14 > Math.floor((memory0.buffer.byteLength - result14) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							for (let i = 0; i < len14; i++) {
								const e = vec14[i];
								const base = result14 + i * 8;
								var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
								var ptr13 = encodeRes.ptr;
								var len13 = encodeRes.len;
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len13, true);
								dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr13, true);
							}
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len14, true);
							dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, result14, true);
							break;
						}
						case "handle":
							dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 0, 21, true);
							break;
						default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant15.tag)}\` (received \`${variant15}\`) specified for \`TypeNode\``);
					}
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr17 = encodeRes.ptr;
				var len17 = encodeRes.len;
				let ret;
				try {
					ret = waveParse(result16, len16, ptr17, len17);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant35;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var len33 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true);
						var base33 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						if (base33 < 0 || len33 < 0 || len33 > 0xaaaaaa || base33 > memory0.buffer.byteLength || len33 > Math.floor((memory0.buffer.byteLength - base33) / 24)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
						if (base33 % 8 !== 0) throw new TypeError(`list pointer [${base33}] is not aligned to 8`);
						var result33 = [];
						for (let i = 0; i < len33; i++) {
							const base = base33 + i * 24;
							let variant32;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 0, true)) {
								case 0:
									variant32 = {
										tag: "bool",
										val: dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true) !== 0
									};
									break;
								case 1:
									variant32 = {
										tag: "s8",
										val: dataView(_jcoDataViewCacheContext, memory0).getInt8(base + 8, true) << 24 >> 24
									};
									break;
								case 2:
									variant32 = {
										tag: "s16",
										val: dataView(_jcoDataViewCacheContext, memory0).getInt16(base + 8, true) << 16 >> 16
									};
									break;
								case 3:
									variant32 = {
										tag: "s32",
										val: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 8, true)
									};
									break;
								case 4:
									variant32 = {
										tag: "s64",
										val: dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 8, true)
									};
									break;
								case 5:
									variant32 = {
										tag: "u8",
										val: dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true) & 255
									};
									break;
								case 6:
									variant32 = {
										tag: "u16",
										val: dataView(_jcoDataViewCacheContext, memory0).getUint16(base + 8, true) & 65535
									};
									break;
								case 7:
									variant32 = {
										tag: "u32",
										val: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 8, true) >>> 0
									};
									break;
								case 8:
									variant32 = {
										tag: "u64",
										val: BigInt.asUintN(64, BigInt(dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 8, true)))
									};
									break;
								case 9:
									variant32 = {
										tag: "f32",
										val: dataView(_jcoDataViewCacheContext, memory0).getFloat32(base + 8, true)
									};
									break;
								case 10:
									variant32 = {
										tag: "f64",
										val: dataView(_jcoDataViewCacheContext, memory0).getFloat64(base + 8, true)
									};
									break;
								case 11:
									variant32 = {
										tag: "char",
										val: validateGuestChar(dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 8, true))
									};
									break;
								case 12:
									var ptr18 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len18 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
									var buffer18 = memory0.buffer;
									if (ptr18 + len18 * 1 > buffer18.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant32 = {
										tag: "string",
										val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer18, ptr18, len18))
									};
									break;
								case 13:
									var ptr19 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len19 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true);
									if (ptr19 < 0 || len19 < 0 || len19 > 67108863 || ptr19 > memory0.buffer.byteLength || len19 > Math.floor((memory0.buffer.byteLength - ptr19) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
									if (ptr19 % 4 !== 0) throw new TypeError(`list pointer [${ptr19}] is not aligned to 4`);
									variant32 = {
										tag: "list",
										val: new Uint32Array(memory0.buffer, ptr19, len19).slice()
									};
									break;
								case 14:
									var ptr20 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len20 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true);
									if (ptr20 < 0 || len20 < 0 || len20 > 67108863 || ptr20 > memory0.buffer.byteLength || len20 > Math.floor((memory0.buffer.byteLength - ptr20) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
									if (ptr20 % 4 !== 0) throw new TypeError(`list pointer [${ptr20}] is not aligned to 4`);
									variant32 = {
										tag: "record",
										val: new Uint32Array(memory0.buffer, ptr20, len20).slice()
									};
									break;
								case 15:
									var ptr21 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len21 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true);
									if (ptr21 < 0 || len21 < 0 || len21 > 67108863 || ptr21 > memory0.buffer.byteLength || len21 > Math.floor((memory0.buffer.byteLength - ptr21) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
									if (ptr21 % 4 !== 0) throw new TypeError(`list pointer [${ptr21}] is not aligned to 4`);
									variant32 = {
										tag: "tuple",
										val: new Uint32Array(memory0.buffer, ptr21, len21).slice()
									};
									break;
								case 16: {
									var ptr22 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len22 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
									var buffer22 = memory0.buffer;
									if (ptr22 + len22 * 1 > buffer22.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									var result22 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer22, ptr22, len22));
									let variant23;
									switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 16, true)) {
										case 0:
											variant23 = void 0;
											break;
										case 1:
											variant23 = dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 20, true) >>> 0;
											break;
										default: throw new TypeError("invalid variant discriminant for option");
									}
									variant32 = {
										tag: "variant",
										val: [result22, variant23]
									};
									break;
								}
								case 17:
									var ptr24 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len24 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
									var buffer24 = memory0.buffer;
									if (ptr24 + len24 * 1 > buffer24.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant32 = {
										tag: "enum",
										val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer24, ptr24, len24))
									};
									break;
								case 18: {
									let variant25;
									switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true)) {
										case 0:
											variant25 = void 0;
											break;
										case 1:
											variant25 = dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 12, true) >>> 0;
											break;
										default: throw new TypeError("invalid variant discriminant for option");
									}
									variant32 = {
										tag: "option",
										val: variant25
									};
									break;
								}
								case 19: {
									let variant28;
									switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true)) {
										case 0: {
											let variant26;
											switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 12, true)) {
												case 0:
													variant26 = void 0;
													break;
												case 1:
													variant26 = dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 16, true) >>> 0;
													break;
												default: throw new TypeError("invalid variant discriminant for option");
											}
											variant28 = {
												tag: "ok",
												val: variant26
											};
											break;
										}
										case 1: {
											let variant27;
											switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 12, true)) {
												case 0:
													variant27 = void 0;
													break;
												case 1:
													variant27 = dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 16, true) >>> 0;
													break;
												default: throw new TypeError("invalid variant discriminant for option");
											}
											variant28 = {
												tag: "err",
												val: variant27
											};
											break;
										}
										default: throw new TypeError("invalid variant discriminant for expected");
									}
									variant32 = {
										tag: "result",
										val: variant28
									};
									break;
								}
								case 20:
									var len30 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true);
									var base30 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									if (base30 < 0 || len30 < 0 || len30 > 33554431 || base30 > memory0.buffer.byteLength || len30 > Math.floor((memory0.buffer.byteLength - base30) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
									if (base30 % 4 !== 0) throw new TypeError(`list pointer [${base30}] is not aligned to 4`);
									var result30 = [];
									for (let i = 0; i < len30; i++) {
										const base = base30 + i * 8;
										var ptr29 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
										var len29 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var buffer29 = memory0.buffer;
										if (ptr29 + len29 * 1 > buffer29.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										var result29 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer29, ptr29, len29));
										result30.push(result29);
									}
									variant32 = {
										tag: "flags",
										val: result30
									};
									break;
								case 21:
									var ptr31 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
									var len31 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
									var buffer31 = memory0.buffer;
									if (ptr31 + len31 * 1 > buffer31.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant32 = {
										tag: "handle",
										val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer31, ptr31, len31))
									};
									break;
								default: throw new TypeError("invalid variant discriminant for ValueNode");
							}
							result33.push(variant32);
						}
						variant35 = {
							tag: "ok",
							val: result33
						};
						break;
					case 1:
						var ptr34 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len34 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer34 = memory0.buffer;
						if (ptr34 + len34 * 1 > buffer34.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant35 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer34, ptr34, len34))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant35;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn2(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		let gammaRuleOf;
		function ruleOf(arg0, arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var { owner: v0_0, name: v0_1 } = arg0;
				var val1 = v0_0;
				let enum1;
				switch (val1) {
					case "host":
						enum1 = 0;
						break;
					case "guest":
						enum1 = 1;
						break;
					default:
						if (v0_0 instanceof Error) console.error(v0_0);
						throw new TypeError(`"${val1}" is not one of the cases of owner`);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v0_1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var val3 = arg2;
				let enum3;
				switch (val3) {
					case "host":
						enum3 = 0;
						break;
					case "guest":
						enum3 = 1;
						break;
					default:
						if (arg2 instanceof Error) console.error(arg2);
						throw new TypeError(`"${val3}" is not one of the cases of sender`);
				}
				let ret;
				try {
					ret = gammaRuleOf(enum1, ptr2, len2, arg1 ? 1 : 0, enum3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0: {
						let enum4;
						switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 4, true)) {
							case 0:
								enum4 = "bind";
								break;
							case 1:
								enum4 = "lend";
								break;
							case 2:
								enum4 = "move";
								break;
							case 3:
								enum4 = "borrow";
								break;
							default: throw new TypeError("invalid discriminant specified for Rule");
						}
						variant6 = {
							tag: "ok",
							val: enum4
						};
						break;
					}
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		let traceStaticCursorParse;
		class Cursor {
			static {
				Object.setPrototypeOf(this.prototype, null);
				Object.setPrototypeOf(this, null);
			}
			constructor() {
				throw new Error("\"Cursor\" resource does not define a constructor");
			}
		}
		Cursor.parse = function parse(arg0) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg0, realloc0, memory0);
				var ptr0 = encodeRes.ptr;
				var len0 = encodeRes.len;
				let ret;
				try {
					ret = traceStaticCursorParse(ptr0, len0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var handle2 = dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true);
						var handle2Entry = rscTableGet(_jcoResourceTableGetContext, handleTable6, handle2);
						if (!handle2Entry.own) throw new WebAssemblyRuntimeError("cannot lift a borrow handle as own");
						if (handle2Entry.scope !== 0) throw new WebAssemblyRuntimeError("cannot remove owned resource while borrowed");
						var rsc1 = new.target === Cursor ? this : Object.create(Cursor.prototype);
						Object.defineProperty(rsc1, symbolRscHandle, {
							writable: true,
							value: handle2
						});
						finalizationRegistry6.register(rsc1, handle2, rsc1);
						Object.defineProperty(rsc1, symbolDispose, {
							writable: true,
							value: function() {
								finalizationRegistry6.unregister(rsc1);
								const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable6, handle2);
								rsc1[symbolDispose] = emptyFunc;
								rsc1[symbolRscHandle] = void 0;
								if (!STORE_TRAP.stopped) exports0["12"](handleEntry.rep);
							}
						});
						variant4 = {
							tag: "ok",
							val: rsc1
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let traceMethodCursorNext;
		Cursor.prototype.next = function next() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Cursor)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable6[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle0 = handleTable6[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = traceMethodCursorNext(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = void 0;
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = variant3;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let traceMethodCursorNextOf;
		Cursor.prototype.nextOf = function nextOf(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Cursor)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable6[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle0 = handleTable6[handle1 * 2 + 1] - T_OWN;
				var variant4 = arg1;
				let variant4_0;
				let variant4_1;
				let variant4_2;
				switch (variant4.tag) {
					case "host": {
						const e = variant4.val;
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr2 = encodeRes.ptr;
						var len2 = encodeRes.len;
						variant4_0 = 0;
						variant4_1 = ptr2;
						variant4_2 = len2;
						break;
					}
					case "guest": {
						const e = variant4.val;
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr3 = encodeRes.ptr;
						var len3 = encodeRes.len;
						variant4_0 = 1;
						variant4_1 = ptr3;
						variant4_2 = len3;
						break;
					}
					default: throw new TypeError(`invalid variant tag value \`${JSON.stringify(variant4.tag)}\` (received \`${variant4}\`) specified for \`Side\``);
				}
				let ret;
				try {
					ret = traceMethodCursorNextOf(handle0, variant4_0, variant4_1, variant4_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant6 = void 0;
						break;
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5));
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = variant6;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let traceMethodCursorPending;
		Cursor.prototype.pending = function pending() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Cursor)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable6[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle0 = handleTable6[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = traceMethodCursorPending(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = void 0;
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = variant3;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let traceMethodCursorPush;
		Cursor.prototype.push = function push(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Cursor)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable6[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle0 = handleTable6[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = traceMethodCursorPush(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant4 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let traceMethodCursorFinish;
		Cursor.prototype.finish = function finish() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Cursor)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable6[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Cursor\" resource.");
				var handle0 = handleTable6[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = traceMethodCursorFinish(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant3;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let traceInspect;
		function inspect(arg0) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg0, realloc0, memory0);
				var ptr0 = encodeRes.ptr;
				var len0 = encodeRes.len;
				let ret;
				try {
					ret = traceInspect(ptr0, len0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant32;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var len28 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true);
						var base28 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						if (base28 < 0 || len28 < 0 || len28 > 1597830 || base28 > memory0.buffer.byteLength || len28 > Math.floor((memory0.buffer.byteLength - base28) / 168)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
						if (base28 % 8 !== 0) throw new TypeError(`list pointer [${base28}] is not aligned to 8`);
						var result28 = [];
						for (let i = 0; i < len28; i++) {
							const base = base28 + i * 168;
							var ptr1 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
							var len1 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
							var buffer1 = memory0.buffer;
							if (ptr1 + len1 * 1 > buffer1.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
							var result1 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer1, ptr1, len1));
							var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 16, true) >>> 0;
							var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 20, true) >>> 0;
							var buffer2 = memory0.buffer;
							if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
							var result2 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
							let variant5;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 24, true)) {
								case 0:
									var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 28, true) >>> 0;
									var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 32, true) >>> 0;
									var buffer3 = memory0.buffer;
									if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant5 = {
										tag: "host",
										val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
									};
									break;
								case 1:
									var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 28, true) >>> 0;
									var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 32, true) >>> 0;
									var buffer4 = memory0.buffer;
									if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant5 = {
										tag: "guest",
										val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
									};
									break;
								default: throw new TypeError("invalid variant discriminant for Side");
							}
							let variant7;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 36, true)) {
								case 0:
									variant7 = void 0;
									break;
								case 1:
									var ptr6 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 40, true) >>> 0;
									var len6 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 44, true) >>> 0;
									var buffer6 = memory0.buffer;
									if (ptr6 + len6 * 1 > buffer6.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant7 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer6, ptr6, len6));
									break;
								default: throw new TypeError("invalid variant discriminant for option");
							}
							var len15 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 52, true);
							var base15 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 48, true) >>> 0;
							if (base15 < 0 || len15 < 0 || len15 > 22369621 || base15 > memory0.buffer.byteLength || len15 > Math.floor((memory0.buffer.byteLength - base15) / 12)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							if (base15 % 4 !== 0) throw new TypeError(`list pointer [${base15}] is not aligned to 4`);
							var result15 = [];
							for (let i = 0; i < len15; i++) {
								const base = base15 + i * 12;
								let variant14;
								switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 0, true)) {
									case 0:
										var ptr8 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var len8 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
										var buffer8 = memory0.buffer;
										if (ptr8 + len8 * 1 > buffer8.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant14 = {
											tag: "bind",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer8, ptr8, len8))
										};
										break;
									case 1:
										var ptr9 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var len9 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
										var buffer9 = memory0.buffer;
										if (ptr9 + len9 * 1 > buffer9.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant14 = {
											tag: "lend",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer9, ptr9, len9))
										};
										break;
									case 2:
										var ptr10 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var len10 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
										var buffer10 = memory0.buffer;
										if (ptr10 + len10 * 1 > buffer10.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant14 = {
											tag: "move",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer10, ptr10, len10))
										};
										break;
									case 3:
										var ptr11 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var len11 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
										var buffer11 = memory0.buffer;
										if (ptr11 + len11 * 1 > buffer11.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant14 = {
											tag: "borrow",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer11, ptr11, len11))
										};
										break;
									case 4:
										var ptr12 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var len12 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
										var buffer12 = memory0.buffer;
										if (ptr12 + len12 * 1 > buffer12.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant14 = {
											tag: "readable",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer12, ptr12, len12))
										};
										break;
									case 5:
										var ptr13 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
										var len13 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
										var buffer13 = memory0.buffer;
										if (ptr13 + len13 * 1 > buffer13.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant14 = {
											tag: "writable",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer13, ptr13, len13))
										};
										break;
									default: throw new TypeError("invalid variant discriminant for Effect");
								}
								result15.push(variant14);
							}
							let variant17;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 56, true)) {
								case 0:
									variant17 = void 0;
									break;
								case 1:
									var ptr16 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 60, true) >>> 0;
									var len16 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 64, true) >>> 0;
									var buffer16 = memory0.buffer;
									if (ptr16 + len16 * 1 > buffer16.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
									variant17 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer16, ptr16, len16));
									break;
								default: throw new TypeError("invalid variant discriminant for option");
							}
							var len19 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 72, true);
							var base19 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 68, true) >>> 0;
							if (base19 < 0 || len19 < 0 || len19 > 33554431 || base19 > memory0.buffer.byteLength || len19 > Math.floor((memory0.buffer.byteLength - base19) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							if (base19 % 4 !== 0) throw new TypeError(`list pointer [${base19}] is not aligned to 4`);
							var result19 = [];
							for (let i = 0; i < len19; i++) {
								const base = base19 + i * 8;
								var ptr18 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
								var len18 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
								var buffer18 = memory0.buffer;
								if (ptr18 + len18 * 1 > buffer18.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
								var result18 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer18, ptr18, len18));
								result19.push(result18);
							}
							var len21 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 80, true);
							var base21 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 76, true) >>> 0;
							if (base21 < 0 || len21 < 0 || len21 > 33554431 || base21 > memory0.buffer.byteLength || len21 > Math.floor((memory0.buffer.byteLength - base21) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							if (base21 % 4 !== 0) throw new TypeError(`list pointer [${base21}] is not aligned to 4`);
							var result21 = [];
							for (let i = 0; i < len21; i++) {
								const base = base21 + i * 8;
								var ptr20 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
								var len20 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
								var buffer20 = memory0.buffer;
								if (ptr20 + len20 * 1 > buffer20.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
								var result20 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer20, ptr20, len20));
								result21.push(result20);
							}
							var ptr22 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 84, true) >>> 0;
							var len22 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 88, true);
							if (ptr22 < 0 || len22 < 0 || len22 > 67108863 || ptr22 > memory0.buffer.byteLength || len22 > Math.floor((memory0.buffer.byteLength - ptr22) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							if (ptr22 % 4 !== 0) throw new TypeError(`list pointer [${ptr22}] is not aligned to 4`);
							var result22 = new Uint32Array(memory0.buffer, ptr22, len22).slice();
							var ptr23 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 92, true) >>> 0;
							var len23 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 96, true);
							if (ptr23 < 0 || len23 < 0 || len23 > 67108863 || ptr23 > memory0.buffer.byteLength || len23 > Math.floor((memory0.buffer.byteLength - ptr23) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							if (ptr23 % 4 !== 0) throw new TypeError(`list pointer [${ptr23}] is not aligned to 4`);
							var result23 = new Uint32Array(memory0.buffer, ptr23, len23).slice();
							let variant24;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 104, true)) {
								case 0:
									variant24 = void 0;
									break;
								case 1:
									variant24 = BigInt.asUintN(64, BigInt(dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 112, true)));
									break;
								default: throw new TypeError("invalid variant discriminant for option");
							}
							let variant25;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 120, true)) {
								case 0:
									variant25 = void 0;
									break;
								case 1:
									variant25 = BigInt.asUintN(64, BigInt(dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 128, true)));
									break;
								default: throw new TypeError("invalid variant discriminant for option");
							}
							let variant26;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 136, true)) {
								case 0:
									variant26 = void 0;
									break;
								case 1:
									variant26 = BigInt.asUintN(64, BigInt(dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 144, true)));
									break;
								default: throw new TypeError("invalid variant discriminant for option");
							}
							let variant27;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 152, true)) {
								case 0:
									variant27 = void 0;
									break;
								case 1:
									variant27 = BigInt.asUintN(64, BigInt(dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 160, true)));
									break;
								default: throw new TypeError("invalid variant discriminant for option");
							}
							result28.push({
								number: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 0, true) >>> 0,
								sourceLine: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 4, true) >>> 0,
								raw: result1,
								display: result2,
								side: variant5,
								returnValue: variant7,
								effects: result15,
								pair: variant17,
								handoffs: result19,
								pairs: result21,
								causal: result22,
								stability: result23,
								at: variant24,
								overhead: variant25,
								calledAt: variant26,
								returnedAt: variant27
							});
						}
						var len30 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 16, true);
						var base30 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
						if (base30 < 0 || len30 < 0 || len30 > 22369621 || base30 > memory0.buffer.byteLength || len30 > Math.floor((memory0.buffer.byteLength - base30) / 12)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
						if (base30 % 4 !== 0) throw new TypeError(`list pointer [${base30}] is not aligned to 4`);
						var result30 = [];
						for (let i = 0; i < len30; i++) {
							const base = base30 + i * 12;
							var ptr29 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
							var len29 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 8, true) >>> 0;
							var buffer29 = memory0.buffer;
							if (ptr29 + len29 * 1 > buffer29.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
							var result29 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer29, ptr29, len29));
							result30.push({
								sourceLine: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 0, true) >>> 0,
								message: result29
							});
						}
						variant32 = {
							tag: "ok",
							val: {
								observations: result28,
								skipped: result30
							}
						};
						break;
					case 1:
						var ptr31 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len31 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer31 = memory0.buffer;
						if (ptr31 + len31 * 1 > buffer31.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant32 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer31, ptr31, len31))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant32;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn3(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		let abiStaticSessionRecordRun;
		class Session {
			static {
				Object.setPrototypeOf(this.prototype, null);
				Object.setPrototypeOf(this, null);
			}
			constructor() {
				throw new Error("\"Session\" resource does not define a constructor");
			}
		}
		Session.recordRun = function recordRun(arg0, arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var vec5 = arg0;
				var len5 = vec5.length;
				var result5 = realloc0(0, 0, 8, len5 * 40);
				result5 >>>= 0;
				if (result5 % 8 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result5;
					if (remaining < 0 || len5 > Math.floor(remaining / 40)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result5 < 0 || len5 < 0 || len5 > 6710886 || result5 > memory0.buffer.byteLength || len5 > Math.floor((memory0.buffer.byteLength - result5) / 40)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len5; i++) {
					const e = vec5[i];
					const base = result5 + i * 40;
					var { offset: v0_0, kind: v0_1, op: v0_2, functions: v0_3, instance: v0_4, definition: v0_5 } = e;
					dataView(_jcoDataViewCacheContext, memory0).setBigInt64(base + 0, toUint64(_jcoStrictNumericContext, v0_0), true);
					var val1 = v0_1;
					let enum1;
					switch (val1) {
						case "canonical":
							enum1 = 0;
							break;
						case "entry":
							enum1 = 1;
							break;
						case "callback":
							enum1 = 2;
							break;
						case "post-return":
							enum1 = 3;
							break;
						default:
							if (v0_1 instanceof Error) console.error(v0_1);
							throw new TypeError(`"${val1}" is not one of the cases of site-kind`);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, enum1, true);
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v0_2, realloc0, memory0);
					var ptr2 = encodeRes.ptr;
					var len2 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 16, len2, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, ptr2, true);
					var vec4 = v0_3;
					var len4 = vec4.length;
					var result4 = realloc0(0, 0, 4, len4 * 8);
					result4 >>>= 0;
					if (result4 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
					{
						const remaining = memory0.buffer.byteLength - result4;
						if (remaining < 0 || len4 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
					}
					if (result4 < 0 || len4 < 0 || len4 > 33554431 || result4 > memory0.buffer.byteLength || len4 > Math.floor((memory0.buffer.byteLength - result4) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
					for (let i = 0; i < len4; i++) {
						const e = vec4[i];
						const base = result4 + i * 8;
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr3 = encodeRes.ptr;
						var len3 = encodeRes.len;
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len3, true);
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr3, true);
					}
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 24, len4, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 20, result4, true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 28, toUint32(_jcoStrictNumericContext, v0_4), true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 32, toUint32(_jcoStrictNumericContext, v0_5), true);
				}
				let ret;
				try {
					ret = abiStaticSessionRecordRun(result5, len5, arg1 ? 1 : 0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant9;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var handle7 = dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true);
						var handle7Entry = rscTableGet(_jcoResourceTableGetContext, handleTable7, handle7);
						if (!handle7Entry.own) throw new WebAssemblyRuntimeError("cannot lift a borrow handle as own");
						if (handle7Entry.scope !== 0) throw new WebAssemblyRuntimeError("cannot remove owned resource while borrowed");
						var rsc6 = new.target === Session ? this : Object.create(Session.prototype);
						Object.defineProperty(rsc6, symbolRscHandle, {
							writable: true,
							value: handle7
						});
						finalizationRegistry7.register(rsc6, handle7, rsc6);
						Object.defineProperty(rsc6, symbolDispose, {
							writable: true,
							value: function() {
								finalizationRegistry7.unregister(rsc6);
								const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable7, handle7);
								rsc6[symbolDispose] = emptyFunc;
								rsc6[symbolRscHandle] = void 0;
								if (!STORE_TRAP.stopped) exports0["11"](handleEntry.rep);
							}
						});
						variant9 = {
							tag: "ok",
							val: rsc6
						};
						break;
					case 1:
						var ptr8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer8 = memory0.buffer;
						if (ptr8 + len8 * 1 > buffer8.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant9 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer8, ptr8, len8))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant9;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiStaticSessionReplay;
		Session.replay = function replay(arg0, arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var vec5 = arg0;
				var len5 = vec5.length;
				var result5 = realloc0(0, 0, 8, len5 * 40);
				result5 >>>= 0;
				if (result5 % 8 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result5;
					if (remaining < 0 || len5 > Math.floor(remaining / 40)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result5 < 0 || len5 < 0 || len5 > 6710886 || result5 > memory0.buffer.byteLength || len5 > Math.floor((memory0.buffer.byteLength - result5) / 40)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len5; i++) {
					const e = vec5[i];
					const base = result5 + i * 40;
					var { offset: v0_0, kind: v0_1, op: v0_2, functions: v0_3, instance: v0_4, definition: v0_5 } = e;
					dataView(_jcoDataViewCacheContext, memory0).setBigInt64(base + 0, toUint64(_jcoStrictNumericContext, v0_0), true);
					var val1 = v0_1;
					let enum1;
					switch (val1) {
						case "canonical":
							enum1 = 0;
							break;
						case "entry":
							enum1 = 1;
							break;
						case "callback":
							enum1 = 2;
							break;
						case "post-return":
							enum1 = 3;
							break;
						default:
							if (v0_1 instanceof Error) console.error(v0_1);
							throw new TypeError(`"${val1}" is not one of the cases of site-kind`);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, enum1, true);
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v0_2, realloc0, memory0);
					var ptr2 = encodeRes.ptr;
					var len2 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 16, len2, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, ptr2, true);
					var vec4 = v0_3;
					var len4 = vec4.length;
					var result4 = realloc0(0, 0, 4, len4 * 8);
					result4 >>>= 0;
					if (result4 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
					{
						const remaining = memory0.buffer.byteLength - result4;
						if (remaining < 0 || len4 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
					}
					if (result4 < 0 || len4 < 0 || len4 > 33554431 || result4 > memory0.buffer.byteLength || len4 > Math.floor((memory0.buffer.byteLength - result4) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
					for (let i = 0; i < len4; i++) {
						const e = vec4[i];
						const base = result4 + i * 8;
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr3 = encodeRes.ptr;
						var len3 = encodeRes.len;
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len3, true);
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr3, true);
					}
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 24, len4, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 20, result4, true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 28, toUint32(_jcoStrictNumericContext, v0_4), true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 32, toUint32(_jcoStrictNumericContext, v0_5), true);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg2, realloc0, memory0);
				var ptr6 = encodeRes.ptr;
				var len6 = encodeRes.len;
				let ret;
				try {
					ret = abiStaticSessionReplay(result5, len5, arg1 ? 1 : 0, ptr6, len6);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant10;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var handle8 = dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true);
						var handle8Entry = rscTableGet(_jcoResourceTableGetContext, handleTable7, handle8);
						if (!handle8Entry.own) throw new WebAssemblyRuntimeError("cannot lift a borrow handle as own");
						if (handle8Entry.scope !== 0) throw new WebAssemblyRuntimeError("cannot remove owned resource while borrowed");
						var rsc7 = new.target === Session ? this : Object.create(Session.prototype);
						Object.defineProperty(rsc7, symbolRscHandle, {
							writable: true,
							value: handle8
						});
						finalizationRegistry7.register(rsc7, handle8, rsc7);
						Object.defineProperty(rsc7, symbolDispose, {
							writable: true,
							value: function() {
								finalizationRegistry7.unregister(rsc7);
								const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable7, handle8);
								rsc7[symbolDispose] = emptyFunc;
								rsc7[symbolRscHandle] = void 0;
								if (!STORE_TRAP.stopped) exports0["11"](handleEntry.rep);
							}
						});
						variant10 = {
							tag: "ok",
							val: rsc7
						};
						break;
					case 1:
						var ptr9 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len9 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer9 = memory0.buffer;
						if (ptr9 + len9 * 1 > buffer9.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant10 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer9, ptr9, len9))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant10;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionRelate;
		Session.prototype.relate = function relate(arg1, arg2, arg3, arg4, arg5, arg6) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var { owner: v2_0, name: v2_1 } = arg1;
				var val3 = v2_0;
				let enum3;
				switch (val3) {
					case "host":
						enum3 = 0;
						break;
					case "guest":
						enum3 = 1;
						break;
					default:
						if (v2_0 instanceof Error) console.error(v2_0);
						throw new TypeError(`"${val3}" is not one of the cases of owner`);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v2_1, realloc0, memory0);
				var ptr4 = encodeRes.ptr;
				var len4 = encodeRes.len;
				var val5 = arg4;
				let enum5;
				switch (val5) {
					case "host":
						enum5 = 0;
						break;
					case "guest":
						enum5 = 1;
						break;
					default:
						if (arg4 instanceof Error) console.error(arg4);
						throw new TypeError(`"${val5}" is not one of the cases of sender`);
				}
				var variant7 = arg5;
				let variant7_0;
				let variant7_1;
				let variant7_2;
				if (variant7 === null || variant7 === void 0) {
					variant7_0 = 0;
					variant7_1 = 0;
					variant7_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant7, realloc0, memory0);
					var ptr6 = encodeRes.ptr;
					var len6 = encodeRes.len;
					variant7_0 = 1;
					variant7_1 = ptr6;
					variant7_2 = len6;
				}
				var variant9 = arg6;
				let variant9_0;
				let variant9_1;
				let variant9_2;
				if (variant9 === null || variant9 === void 0) {
					variant9_0 = 0;
					variant9_1 = 0;
					variant9_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant9, realloc0, memory0);
					var ptr8 = encodeRes.ptr;
					var len8 = encodeRes.len;
					variant9_0 = 1;
					variant9_1 = ptr8;
					variant9_2 = len8;
				}
				let ret;
				try {
					ret = abiMethodSessionRelate(handle0, enum3, ptr4, len4, toUint32(_jcoStrictNumericContext, arg2), arg3 ? 1 : 0, enum5, variant7_0, variant7_1, variant7_2, variant9_0, variant9_1, variant9_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant12;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr10 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len10 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer10 = memory0.buffer;
						if (ptr10 + len10 * 1 > buffer10.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant12 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer10, ptr10, len10))
						};
						break;
					case 1:
						var ptr11 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len11 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer11 = memory0.buffer;
						if (ptr11 + len11 * 1 > buffer11.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant12 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer11, ptr11, len11))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant12;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionRelateReader;
		Session.prototype.relateReader = function relateReader(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var val3 = arg2;
				let enum3;
				switch (val3) {
					case "host":
						enum3 = 0;
						break;
					case "guest":
						enum3 = 1;
						break;
					default:
						if (arg2 instanceof Error) console.error(arg2);
						throw new TypeError(`"${val3}" is not one of the cases of sender`);
				}
				let ret;
				try {
					ret = abiMethodSessionRelateReader(handle0, ptr2, len2, enum3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant5;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant5 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant5 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant5;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionElab;
		Session.prototype.elab = function elab(arg1, arg2, arg3, arg4) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var { owner: v3_0, name: v3_1 } = arg2;
				var val4 = v3_0;
				let enum4;
				switch (val4) {
					case "host":
						enum4 = 0;
						break;
					case "guest":
						enum4 = 1;
						break;
					default:
						if (v3_0 instanceof Error) console.error(v3_0);
						throw new TypeError(`"${val4}" is not one of the cases of owner`);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v3_1, realloc0, memory0);
				var ptr5 = encodeRes.ptr;
				var len5 = encodeRes.len;
				var variant7 = arg4;
				let variant7_0;
				let variant7_1;
				let variant7_2;
				if (variant7 === null || variant7 === void 0) {
					variant7_0 = 0;
					variant7_1 = 0;
					variant7_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant7, realloc0, memory0);
					var ptr6 = encodeRes.ptr;
					var len6 = encodeRes.len;
					variant7_0 = 1;
					variant7_1 = ptr6;
					variant7_2 = len6;
				}
				let ret;
				try {
					ret = abiMethodSessionElab(handle0, ptr2, len2, enum4, ptr5, len5, arg3 ? 1 : 0, variant7_0, variant7_1, variant7_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant11;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0: {
						let variant9;
						switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 4, true)) {
							case 0:
								var ptr8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
								var len8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
								var buffer8 = memory0.buffer;
								if (ptr8 + len8 * 1 > buffer8.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
								variant9 = {
									tag: "new",
									val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer8, ptr8, len8))
								};
								break;
							case 1:
								variant9 = {
									tag: "existing",
									val: dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 8, true) >>> 0
								};
								break;
							default: throw new TypeError("invalid variant discriminant for Elaborated");
						}
						variant11 = {
							tag: "ok",
							val: variant9
						};
						break;
					}
					case 1:
						var ptr10 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len10 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer10 = memory0.buffer;
						if (ptr10 + len10 * 1 > buffer10.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant11 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer10, ptr10, len10))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant11;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn4(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionAttach;
		Session.prototype.attach = function attach(arg1, arg2, arg3) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var { owner: v3_0, name: v3_1 } = arg2;
				var val4 = v3_0;
				let enum4;
				switch (val4) {
					case "host":
						enum4 = 0;
						break;
					case "guest":
						enum4 = 1;
						break;
					default:
						if (v3_0 instanceof Error) console.error(v3_0);
						throw new TypeError(`"${val4}" is not one of the cases of owner`);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v3_1, realloc0, memory0);
				var ptr5 = encodeRes.ptr;
				var len5 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionAttach(handle0, ptr2, len2, enum4, ptr5, len5, toUint32(_jcoStrictNumericContext, arg3));
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant7;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant7 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer6 = memory0.buffer;
						if (ptr6 + len6 * 1 > buffer6.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant7 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer6, ptr6, len6))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant7;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionTake;
		Session.prototype.take = function take(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionTake(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0: {
						let enum3;
						switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 4, true)) {
							case 0:
								enum3 = "host";
								break;
							case 1:
								enum3 = "guest";
								break;
							default: throw new TypeError("invalid discriminant specified for Owner");
						}
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						var result4 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4));
						variant6 = {
							tag: "ok",
							val: [{
								owner: enum3,
								name: result4
							}, dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 16, true) >>> 0]
						};
						break;
					}
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn5(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionLabelOf;
		Session.prototype.labelOf = function labelOf(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var { owner: v2_0, name: v2_1 } = arg1;
				var val3 = v2_0;
				let enum3;
				switch (val3) {
					case "host":
						enum3 = 0;
						break;
					case "guest":
						enum3 = 1;
						break;
					default:
						if (v2_0 instanceof Error) console.error(v2_0);
						throw new TypeError(`"${val3}" is not one of the cases of owner`);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v2_1, realloc0, memory0);
				var ptr4 = encodeRes.ptr;
				var len4 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionLabelOf(handle0, enum3, ptr4, len4, toUint32(_jcoStrictNumericContext, arg2));
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant6 = void 0;
						break;
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5));
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = variant6;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionChoices;
		Session.prototype.choices = function choices(arg1, arg2, arg3) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var { owner: v2_0, name: v2_1 } = arg1;
				var val3 = v2_0;
				let enum3;
				switch (val3) {
					case "host":
						enum3 = 0;
						break;
					case "guest":
						enum3 = 1;
						break;
					default:
						if (v2_0 instanceof Error) console.error(v2_0);
						throw new TypeError(`"${val3}" is not one of the cases of owner`);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v2_1, realloc0, memory0);
				var ptr4 = encodeRes.ptr;
				var len4 = encodeRes.len;
				var vec6 = arg3;
				var len6 = vec6.length;
				var result6 = realloc0(0, 0, 4, len6 * 8);
				result6 >>>= 0;
				if (result6 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result6;
					if (remaining < 0 || len6 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result6 < 0 || len6 < 0 || len6 > 33554431 || result6 > memory0.buffer.byteLength || len6 > Math.floor((memory0.buffer.byteLength - result6) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len6; i++) {
					const e = vec6[i];
					const base = result6 + i * 8;
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
					var ptr5 = encodeRes.ptr;
					var len5 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len5, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr5, true);
				}
				let ret;
				try {
					ret = abiMethodSessionChoices(handle0, enum3, ptr4, len4, arg2 ? 1 : 0, result6, len6);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				var len8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true);
				var base8 = dataView(_jcoDataViewCacheContext, memory0).getUint32(ret >>> 0, true) >>> 0;
				if (base8 < 0 || len8 < 0 || len8 > 33554431 || base8 > memory0.buffer.byteLength || len8 > Math.floor((memory0.buffer.byteLength - base8) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				if (base8 % 4 !== 0) throw new TypeError(`list pointer [${base8}] is not aligned to 4`);
				var result8 = [];
				for (let i = 0; i < len8; i++) {
					const base = base8 + i * 8;
					var ptr7 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
					var len7 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
					var buffer7 = memory0.buffer;
					if (ptr7 + len7 * 1 > buffer7.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
					var result7 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer7, ptr7, len7));
					result8.push(result7);
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = result8;
				try {
					postReturn6(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionBindings;
		Session.prototype.bindings = function bindings() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionBindings(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				var len7 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true);
				var base7 = dataView(_jcoDataViewCacheContext, memory0).getUint32(ret >>> 0, true) >>> 0;
				if (base7 < 0 || len7 < 0 || len7 > 7456540 || base7 > memory0.buffer.byteLength || len7 > Math.floor((memory0.buffer.byteLength - base7) / 36)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				if (base7 % 4 !== 0) throw new TypeError(`list pointer [${base7}] is not aligned to 4`);
				var result7 = [];
				for (let i = 0; i < len7; i++) {
					const base = base7 + i * 36;
					var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
					var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
					var buffer2 = memory0.buffer;
					if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
					var result2 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
					let enum3;
					switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true)) {
						case 0:
							enum3 = "host";
							break;
						case 1:
							enum3 = "guest";
							break;
						default: throw new TypeError("invalid discriminant specified for Owner");
					}
					var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
					var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 16, true) >>> 0;
					var buffer4 = memory0.buffer;
					if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
					var result4 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4));
					let variant6;
					switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 24, true)) {
						case 0:
							variant6 = void 0;
							break;
						case 1:
							var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 28, true) >>> 0;
							var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 32, true) >>> 0;
							var buffer5 = memory0.buffer;
							if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
							variant6 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5));
							break;
						default: throw new TypeError("invalid variant discriminant for option");
					}
					result7.push({
						label: result2,
						ty: {
							owner: enum3,
							name: result4
						},
						id: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 20, true) >>> 0,
						scope: variant6
					});
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = result7;
				try {
					postReturn7(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionCheckFree;
		Session.prototype.checkFree = function checkFree(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionCheckFree(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant4 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionEndScope;
		Session.prototype.endScope = function endScope(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				try {
					abiMethodSessionEndScope(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionBeginWork;
		Session.prototype.beginWork = function beginWork() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionBeginWork(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				const taskResult2 = BigInt.asUintN(64, BigInt(ret));
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return taskResult2;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionEndWork;
		Session.prototype.endWork = function endWork() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionEndWork(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				const taskResult2 = BigInt.asUintN(64, BigInt(ret));
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return taskResult2;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionGuestDrop;
		Session.prototype.guestDrop = function guestDrop(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionGuestDrop(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant4 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionOpenExport;
		Session.prototype.openExport = function openExport() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionOpenExport(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionStartExport;
		Session.prototype.startExport = function startExport(arg1, arg2, arg3) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg2, realloc0, memory0);
				var ptr3 = encodeRes.ptr;
				var len3 = encodeRes.len;
				var vec5 = arg3;
				var len5 = vec5.length;
				var result5 = realloc0(0, 0, 4, len5 * 8);
				result5 >>>= 0;
				if (result5 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result5;
					if (remaining < 0 || len5 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result5 < 0 || len5 < 0 || len5 > 33554431 || result5 > memory0.buffer.byteLength || len5 > Math.floor((memory0.buffer.byteLength - result5) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len5; i++) {
					const e = vec5[i];
					const base = result5 + i * 8;
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
					var ptr4 = encodeRes.ptr;
					var len4 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len4, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr4, true);
				}
				let ret;
				try {
					ret = abiMethodSessionStartExport(handle0, ptr2, len2, ptr3, len3, result5, len5);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant7;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant7 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer6 = memory0.buffer;
						if (ptr6 + len6 * 1 > buffer6.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant7 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer6, ptr6, len6))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant7;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionExportRet;
		Session.prototype.exportRet = function exportRet(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var variant4 = arg2;
				let variant4_0;
				let variant4_1;
				let variant4_2;
				if (variant4 === null || variant4 === void 0) {
					variant4_0 = 0;
					variant4_1 = 0;
					variant4_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant4, realloc0, memory0);
					var ptr3 = encodeRes.ptr;
					var len3 = encodeRes.len;
					variant4_0 = 1;
					variant4_1 = ptr3;
					variant4_2 = len3;
				}
				let ret;
				try {
					ret = abiMethodSessionExportRet(handle0, ptr2, len2, variant4_0, variant4_1, variant4_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant6 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionBefore;
		Session.prototype.before = function before(arg1, arg2, arg3, arg4, arg5) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionBefore(handle0, toUint32(_jcoStrictNumericContext, arg1), toUint32(_jcoStrictNumericContext, arg2), toUint32(_jcoStrictNumericContext, arg3), toUint32(_jcoStrictNumericContext, arg4), toUint32(_jcoStrictNumericContext, arg5));
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant3;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionAfter;
		Session.prototype.after = function after(arg1, arg2, arg3, arg4, arg5, arg6) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionAfter(handle0, toUint32(_jcoStrictNumericContext, arg1), toUint32(_jcoStrictNumericContext, arg2), toUint32(_jcoStrictNumericContext, arg3), toUint32(_jcoStrictNumericContext, arg4), toUint32(_jcoStrictNumericContext, arg5), toUint64(_jcoStrictNumericContext, arg6));
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant9;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0: {
						let variant7;
						switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 4, true)) {
							case 0:
								variant7 = void 0;
								break;
							case 1: {
								let variant6;
								switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 8, true)) {
									case 0:
										var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
										var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 16, true) >>> 0;
										var buffer2 = memory0.buffer;
										if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant6 = {
											tag: "created",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
										};
										break;
									case 1:
										var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
										var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 16, true) >>> 0;
										var buffer3 = memory0.buffer;
										if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										var result3 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3));
										var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 20, true) >>> 0;
										var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 24, true) >>> 0;
										var buffer4 = memory0.buffer;
										if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant6 = {
											tag: "joined",
											val: [result3, _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))]
										};
										break;
									case 2:
										var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
										var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 16, true) >>> 0;
										var buffer5 = memory0.buffer;
										if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
										variant6 = {
											tag: "dropped",
											val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
										};
										break;
									default: throw new TypeError("invalid variant discriminant for SetChange");
								}
								variant7 = variant6;
								break;
							}
							default: throw new TypeError("invalid variant discriminant for option");
						}
						variant9 = {
							tag: "ok",
							val: variant7
						};
						break;
					}
					case 1:
						var ptr8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len8 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer8 = memory0.buffer;
						if (ptr8 + len8 * 1 > buffer8.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant9 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer8, ptr8, len8))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant9;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn8(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionEvent;
		Session.prototype.event = function event(arg1, arg2, arg3, arg4, arg5) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var vec3 = arg5;
				var len3 = vec3.length;
				var result3 = realloc0(0, 0, 4, len3 * 8);
				result3 >>>= 0;
				if (result3 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result3;
					if (remaining < 0 || len3 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result3 < 0 || len3 < 0 || len3 > 33554431 || result3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - result3) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len3; i++) {
					const e = vec3[i];
					const base = result3 + i * 8;
					var [tuple2_0, tuple2_1] = e;
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 0, toUint32(_jcoStrictNumericContext, tuple2_0), true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 4, toUint32(_jcoStrictNumericContext, tuple2_1), true);
				}
				let ret;
				try {
					ret = abiMethodSessionEvent(handle0, toUint32(_jcoStrictNumericContext, arg1), toUint32(_jcoStrictNumericContext, arg2), toUint32(_jcoStrictNumericContext, arg3), toUint32(_jcoStrictNumericContext, arg4), result3, len3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant5;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant5 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant5 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant5;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionCall;
		Session.prototype.call = function call(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var vec4 = arg2;
				var len4 = vec4.length;
				var result4 = realloc0(0, 0, 4, len4 * 8);
				result4 >>>= 0;
				if (result4 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result4;
					if (remaining < 0 || len4 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result4 < 0 || len4 < 0 || len4 > 33554431 || result4 > memory0.buffer.byteLength || len4 > Math.floor((memory0.buffer.byteLength - result4) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len4; i++) {
					const e = vec4[i];
					const base = result4 + i * 8;
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
					var ptr3 = encodeRes.ptr;
					var len3 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len3, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr3, true);
				}
				let ret;
				try {
					ret = abiMethodSessionCall(handle0, ptr2, len2, result4, len4);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant7;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant7 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					case 1:
						var ptr6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer6 = memory0.buffer;
						if (ptr6 + len6 * 1 > buffer6.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant7 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer6, ptr6, len6))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant7;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionRet;
		Session.prototype.ret = function ret(arg1, arg2, arg3) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var variant4 = arg2;
				let variant4_0;
				let variant4_1;
				let variant4_2;
				if (variant4 === null || variant4 === void 0) {
					variant4_0 = 0;
					variant4_1 = 0;
					variant4_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant4, realloc0, memory0);
					var ptr3 = encodeRes.ptr;
					var len3 = encodeRes.len;
					variant4_0 = 1;
					variant4_1 = ptr3;
					variant4_2 = len3;
				}
				var variant6 = arg3;
				let variant6_0;
				let variant6_1;
				let variant6_2;
				if (variant6 === null || variant6 === void 0) {
					variant6_0 = 0;
					variant6_1 = 0n;
					variant6_2 = 0n;
				} else {
					var { calledAt: v5_0, returnedAt: v5_1 } = variant6;
					variant6_0 = 1;
					variant6_1 = toUint64(_jcoStrictNumericContext, v5_0);
					variant6_2 = toUint64(_jcoStrictNumericContext, v5_1);
				}
				let ret;
				try {
					ret = abiMethodSessionRet(handle0, ptr2, len2, variant4_0, variant4_1, variant4_2, variant6_0, variant6_1, variant6_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant8;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant8 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr7 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len7 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer7 = memory0.buffer;
						if (ptr7 + len7 * 1 > buffer7.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant8 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer7, ptr7, len7))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant8;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionHostLabel;
		Session.prototype.hostLabel = function hostLabel(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var variant3 = arg2;
				let variant3_0;
				let variant3_1;
				let variant3_2;
				if (variant3 === null || variant3 === void 0) {
					variant3_0 = 0;
					variant3_1 = 0;
					variant3_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant3, realloc0, memory0);
					var ptr2 = encodeRes.ptr;
					var len2 = encodeRes.len;
					variant3_0 = 1;
					variant3_1 = ptr2;
					variant3_2 = len2;
				}
				let ret;
				try {
					ret = abiMethodSessionHostLabel(handle0, arg1 ? 1 : 0, variant3_0, variant3_1, variant3_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionOpenPair;
		Session.prototype.openPair = function openPair(arg1, arg2, arg3) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var variant3 = arg3;
				let variant3_0;
				let variant3_1;
				let variant3_2;
				if (variant3 === null || variant3 === void 0) {
					variant3_0 = 0;
					variant3_1 = 0;
					variant3_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant3, realloc0, memory0);
					var ptr2 = encodeRes.ptr;
					var len2 = encodeRes.len;
					variant3_0 = 1;
					variant3_1 = ptr2;
					variant3_2 = len2;
				}
				let ret;
				try {
					ret = abiMethodSessionOpenPair(handle0, toUint64(_jcoStrictNumericContext, arg1), arg2 ? 1 : 0, variant3_0, variant3_1, variant3_2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionPairBindings;
		Session.prototype.pairBindings = function pairBindings() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionPairBindings(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				var len7 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true);
				var base7 = dataView(_jcoDataViewCacheContext, memory0).getUint32(ret >>> 0, true) >>> 0;
				if (base7 < 0 || len7 < 0 || len7 > 22369621 || base7 > memory0.buffer.byteLength || len7 > Math.floor((memory0.buffer.byteLength - base7) / 12)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				if (base7 % 4 !== 0) throw new TypeError(`list pointer [${base7}] is not aligned to 4`);
				var result7 = [];
				for (let i = 0; i < len7; i++) {
					const base = base7 + i * 12;
					var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
					var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
					var buffer2 = memory0.buffer;
					if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
					var result2 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
					let variant4;
					switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true)) {
						case 0:
							variant4 = void 0;
							break;
						case 1: {
							let enum3;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 9, true)) {
								case 0:
									enum3 = "guest";
									break;
								case 1:
									enum3 = "out";
									break;
								default: throw new TypeError("invalid discriminant specified for Place");
							}
							variant4 = enum3;
							break;
						}
						default: throw new TypeError("invalid variant discriminant for option");
					}
					let variant6;
					switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 10, true)) {
						case 0:
							variant6 = void 0;
							break;
						case 1: {
							let enum5;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 11, true)) {
								case 0:
									enum5 = "guest";
									break;
								case 1:
									enum5 = "out";
									break;
								default: throw new TypeError("invalid discriminant specified for Place");
							}
							variant6 = enum5;
							break;
						}
						default: throw new TypeError("invalid variant discriminant for option");
					}
					result7.push([result2, {
						readable: variant4,
						writable: variant6
					}]);
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = result7;
				try {
					postReturn9(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionMoveReader;
		Session.prototype.moveReader = function moveReader(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var val3 = arg2;
				let enum3;
				switch (val3) {
					case "guest":
						enum3 = 0;
						break;
					case "out":
						enum3 = 1;
						break;
					default:
						if (arg2 instanceof Error) console.error(arg2);
						throw new TypeError(`"${val3}" is not one of the cases of place`);
				}
				let ret;
				try {
					ret = abiMethodSessionMoveReader(handle0, ptr2, len2, enum3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant5;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant5 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant5 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant5;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionDropEnd;
		Session.prototype.dropEnd = function dropEnd(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var val3 = arg2;
				let enum3;
				switch (val3) {
					case "readable":
						enum3 = 0;
						break;
					case "writable":
						enum3 = 1;
						break;
					default:
						if (arg2 instanceof Error) console.error(arg2);
						throw new TypeError(`"${val3}" is not one of the cases of end-kind`);
				}
				let ret;
				try {
					ret = abiMethodSessionDropEnd(handle0, ptr2, len2, enum3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0: {
						let enum4;
						switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 4, true)) {
							case 0:
								enum4 = "guest";
								break;
							case 1:
								enum4 = "out";
								break;
							default: throw new TypeError("invalid discriminant specified for Place");
						}
						variant6 = {
							tag: "ok",
							val: enum4
						};
						break;
					}
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionHostWrite;
		Session.prototype.hostWrite = function hostWrite(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg2, realloc0, memory0);
				var ptr3 = encodeRes.ptr;
				var len3 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionHostWrite(handle0, ptr2, len2, ptr3, len3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant5;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant5 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant5 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant5;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionHostRead;
		Session.prototype.hostRead = function hostRead(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionHostRead(handle0, ptr2, len2, toUint32(_jcoStrictNumericContext, arg2));
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant4 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionHostDone;
		Session.prototype.hostDone = function hostDone(arg1, arg2, arg3, arg4) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var variant4 = arg3;
				let variant4_0;
				let variant4_1;
				let variant4_2;
				if (variant4 === null || variant4 === void 0) {
					variant4_0 = 0;
					variant4_1 = 0;
					variant4_2 = 0;
				} else {
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, variant4, realloc0, memory0);
					var ptr3 = encodeRes.ptr;
					var len3 = encodeRes.len;
					variant4_0 = 1;
					variant4_1 = ptr3;
					variant4_2 = len3;
				}
				var val5 = arg4;
				let enum5;
				switch (val5) {
					case "completed":
						enum5 = 0;
						break;
					case "dropped":
						enum5 = 1;
						break;
					case "cancelled":
						enum5 = 2;
						break;
					default:
						if (arg4 instanceof Error) console.error(arg4);
						throw new TypeError(`"${val5}" is not one of the cases of copy-result`);
				}
				let ret;
				try {
					ret = abiMethodSessionHostDone(handle0, ptr2, len2, toUint32(_jcoStrictNumericContext, arg2), variant4_0, variant4_1, variant4_2, enum5);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant7;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant7 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer6 = memory0.buffer;
						if (ptr6 + len6 * 1 > buffer6.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant7 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer6, ptr6, len6))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant7;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionStartResourceDrop;
		Session.prototype.startResourceDrop = function startResourceDrop(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionStartResourceDrop(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant4 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionEndResourceDrop;
		Session.prototype.endResourceDrop = function endResourceDrop() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionEndResourceDrop(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant3;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionHostEndDrop;
		Session.prototype.hostEndDrop = function hostEndDrop(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				var val3 = arg2;
				let enum3;
				switch (val3) {
					case "readable":
						enum3 = 0;
						break;
					case "writable":
						enum3 = 1;
						break;
					default:
						if (arg2 instanceof Error) console.error(arg2);
						throw new TypeError(`"${val3}" is not one of the cases of end-kind`);
				}
				let ret;
				try {
					ret = abiMethodSessionHostEndDrop(handle0, ptr2, len2, enum3);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant5;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant5 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer4 = memory0.buffer;
						if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant5 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant5;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionNextOnObject;
		Session.prototype.nextOnObject = function nextOnObject(arg1) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg1, realloc0, memory0);
				var ptr2 = encodeRes.ptr;
				var len2 = encodeRes.len;
				let ret;
				try {
					ret = abiMethodSessionNextOnObject(handle0, ptr2, len2);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = void 0;
						break;
					case 1:
						variant3 = dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true) >>> 0;
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return variant3;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionNextDelivery;
		Session.prototype.nextDelivery = function nextDelivery() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionNextDelivery(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant6;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0: {
						let variant4;
						switch (dataView(_jcoDataViewCacheContext, memory0).getUint8((ret >>> 0) + 4, true)) {
							case 0:
								variant4 = void 0;
								break;
							case 1:
								var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
								var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
								var buffer2 = memory0.buffer;
								if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
								var result2 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
								var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 16, true) >>> 0;
								var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 20, true) >>> 0;
								var buffer3 = memory0.buffer;
								if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
								variant4 = {
									set: result2,
									source: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
								};
								break;
							default: throw new TypeError("invalid variant discriminant for option");
						}
						variant6 = {
							tag: "ok",
							val: variant4
						};
						break;
					}
					case 1:
						var ptr5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer5 = memory0.buffer;
						if (ptr5 + len5 * 1 > buffer5.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant6 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer5, ptr5, len5))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant6;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn10(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiStaticSessionReplayPrefix;
		Session.replayPrefix = function replayPrefix(arg0, arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var vec5 = arg0;
				var len5 = vec5.length;
				var result5 = realloc0(0, 0, 8, len5 * 40);
				result5 >>>= 0;
				if (result5 % 8 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					const remaining = memory0.buffer.byteLength - result5;
					if (remaining < 0 || len5 > Math.floor(remaining / 40)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result5 < 0 || len5 < 0 || len5 > 6710886 || result5 > memory0.buffer.byteLength || len5 > Math.floor((memory0.buffer.byteLength - result5) / 40)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len5; i++) {
					const e = vec5[i];
					const base = result5 + i * 40;
					var { offset: v0_0, kind: v0_1, op: v0_2, functions: v0_3, instance: v0_4, definition: v0_5 } = e;
					dataView(_jcoDataViewCacheContext, memory0).setBigInt64(base + 0, toUint64(_jcoStrictNumericContext, v0_0), true);
					var val1 = v0_1;
					let enum1;
					switch (val1) {
						case "canonical":
							enum1 = 0;
							break;
						case "entry":
							enum1 = 1;
							break;
						case "callback":
							enum1 = 2;
							break;
						case "post-return":
							enum1 = 3;
							break;
						default:
							if (v0_1 instanceof Error) console.error(v0_1);
							throw new TypeError(`"${val1}" is not one of the cases of site-kind`);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, enum1, true);
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v0_2, realloc0, memory0);
					var ptr2 = encodeRes.ptr;
					var len2 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 16, len2, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, ptr2, true);
					var vec4 = v0_3;
					var len4 = vec4.length;
					var result4 = realloc0(0, 0, 4, len4 * 8);
					result4 >>>= 0;
					if (result4 % 4 !== 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
					{
						const remaining = memory0.buffer.byteLength - result4;
						if (remaining < 0 || len4 > Math.floor(remaining / 8)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
					}
					if (result4 < 0 || len4 < 0 || len4 > 33554431 || result4 > memory0.buffer.byteLength || len4 > Math.floor((memory0.buffer.byteLength - result4) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
					for (let i = 0; i < len4; i++) {
						const e = vec4[i];
						const base = result4 + i * 8;
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr3 = encodeRes.ptr;
						var len3 = encodeRes.len;
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len3, true);
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr3, true);
					}
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 24, len4, true);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 20, result4, true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 28, toUint32(_jcoStrictNumericContext, v0_4), true);
					dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 32, toUint32(_jcoStrictNumericContext, v0_5), true);
				}
				var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, arg2, realloc0, memory0);
				var ptr6 = encodeRes.ptr;
				var len6 = encodeRes.len;
				let ret;
				try {
					ret = abiStaticSessionReplayPrefix(result5, len5, arg1 ? 1 : 0, ptr6, len6);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant10;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var handle8 = dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true);
						var handle8Entry = rscTableGet(_jcoResourceTableGetContext, handleTable7, handle8);
						if (!handle8Entry.own) throw new WebAssemblyRuntimeError("cannot lift a borrow handle as own");
						if (handle8Entry.scope !== 0) throw new WebAssemblyRuntimeError("cannot remove owned resource while borrowed");
						var rsc7 = new.target === Session ? this : Object.create(Session.prototype);
						Object.defineProperty(rsc7, symbolRscHandle, {
							writable: true,
							value: handle8
						});
						finalizationRegistry7.register(rsc7, handle8, rsc7);
						Object.defineProperty(rsc7, symbolDispose, {
							writable: true,
							value: function() {
								finalizationRegistry7.unregister(rsc7);
								const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable7, handle8);
								rsc7[symbolDispose] = emptyFunc;
								rsc7[symbolRscHandle] = void 0;
								if (!STORE_TRAP.stopped) exports0["11"](handleEntry.rep);
							}
						});
						variant10 = {
							tag: "ok",
							val: rsc7
						};
						break;
					case 1:
						var ptr9 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len9 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer9 = memory0.buffer;
						if (ptr9 + len9 * 1 > buffer9.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant10 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer9, ptr9, len9))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant10;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionReplayState;
		Session.prototype.replayState = function replayState() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionReplayState(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let enum2;
				switch (ret) {
					case 0:
						enum2 = "live";
						break;
					case 1:
						enum2 = "checking";
						break;
					case 2:
						enum2 = "released";
						break;
					default: throw new TypeError("invalid discriminant specified for ReplayMode");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return enum2;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionRelaxReplay;
		Session.prototype.relaxReplay = function relaxReplay() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				try {
					abiMethodSessionRelaxReplay(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionReleaseSchedule;
		Session.prototype.releaseSchedule = function releaseSchedule() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				try {
					abiMethodSessionReleaseSchedule(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionResume;
		Session.prototype.resume = function resume() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionResume(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = {
							tag: "ok",
							val: void 0
						};
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant3;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionNextScheduled;
		Session.prototype.nextScheduled = function nextScheduled() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionNextScheduled(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant2;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant2 = void 0;
						break;
					case 1:
						variant2 = dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true) >>> 0;
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return variant2;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionGuestProgress;
		Session.prototype.guestProgress = function guestProgress() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionGuestProgress(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = {
							tag: "ok",
							val: dataView(_jcoDataViewCacheContext, memory0).getInt32((ret >>> 0) + 4, true) >>> 0
						};
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant3;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionPairLabel;
		Session.prototype.pairLabel = function pairLabel(arg1, arg2) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionPairLabel(handle0, toUint32(_jcoStrictNumericContext, arg1), toUint32(_jcoStrictNumericContext, arg2));
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionOmitTiming;
		Session.prototype.omitTiming = function omitTiming() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				try {
					abiMethodSessionOmitTiming(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				return;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionSnapshot;
		Session.prototype.snapshot = function snapshot() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionSnapshot(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32(ret >>> 0, true) >>> 0;
				var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
				var buffer2 = memory0.buffer;
				if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
				var result2 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = result2;
				try {
					postReturn11(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionDivergentEvent;
		Session.prototype.divergentEvent = function divergentEvent() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionDivergentEvent(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant3;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						variant3 = void 0;
						break;
					case 1:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant3 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2));
						break;
					default: throw new TypeError("invalid variant discriminant for option");
				}
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				const retCopy = variant3;
				try {
					postReturn1(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				return retCopy;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiMethodSessionFinish;
		Session.prototype.finish = function finish() {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				if (!(this instanceof Session)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle1 = this[symbolRscHandle];
				if (!handle1 || !(handleTable7[handle1 * 2 + 1] >= T_OWN)) throw new TypeError("Resource error: Not a valid \"Session\" resource.");
				var handle0 = handleTable7[handle1 * 2 + 1] - T_OWN;
				let ret;
				try {
					ret = abiMethodSessionFinish(handle0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant4;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len2 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer2 = memory0.buffer;
						if (ptr2 + len2 * 1 > buffer2.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "ok",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer2, ptr2, len2))
						};
						break;
					case 1:
						var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer3 = memory0.buffer;
						if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant4 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant4;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		};
		let abiPrepare;
		function prepare(arg0) {
			const callerFailure = _jcoSyncCallFailure;
			_jcoSyncCallFailure = null;
			try {
				getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
				var val0 = arg0;
				var len0 = Array.isArray(val0) ? val0.length : val0.byteLength;
				var ptr0 = realloc0(0, 0, 1, len0 * 1);
				ptr0 >>>= 0;
				{
					const remaining = memory0.buffer.byteLength - ptr0;
					if (remaining < 0 || len0 > remaining) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				let valData0;
				const valLenBytes0 = len0 * 1;
				if (Array.isArray(val0)) {
					let offset = 0;
					const dv0 = new DataView(memory0.buffer);
					for (const v of val0) {
						_requireValidNumericPrimitive("u8", v);
						dv0.setUint8(ptr0 + offset, v, true);
						offset += 1;
					}
				} else {
					valData0 = new Uint8Array(val0.buffer || val0, val0.byteOffset, valLenBytes0);
					new Uint8Array(memory0.buffer, ptr0, valLenBytes0).set(valData0);
				}
				let ret;
				try {
					ret = abiPrepare(ptr0, len0);
				} catch (err) {
					if (typeof WebAssembly.Exception === "function" && err instanceof WebAssembly.Exception) err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err });
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					throw err;
				}
				let variant8;
				switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(ret >>> 0, true)) {
					case 0:
						var ptr1 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len1 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true);
						if (ptr1 < 0 || len1 < 0 || len1 > 0xfffffff || ptr1 > memory0.buffer.byteLength || len1 > Math.floor((memory0.buffer.byteLength - ptr1) / 1)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
						if (ptr1 % 1 !== 0) throw new TypeError(`list pointer [${ptr1}] is not aligned to 1`);
						var result1 = new Uint8Array(memory0.buffer, ptr1, len1).slice();
						var len6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 16, true);
						var base6 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 12, true) >>> 0;
						if (base6 < 0 || len6 < 0 || len6 > 6710886 || base6 > memory0.buffer.byteLength || len6 > Math.floor((memory0.buffer.byteLength - base6) / 40)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
						if (base6 % 8 !== 0) throw new TypeError(`list pointer [${base6}] is not aligned to 8`);
						var result6 = [];
						for (let i = 0; i < len6; i++) {
							const base = base6 + i * 40;
							let enum2;
							switch (dataView(_jcoDataViewCacheContext, memory0).getUint8(base + 8, true)) {
								case 0:
									enum2 = "canonical";
									break;
								case 1:
									enum2 = "entry";
									break;
								case 2:
									enum2 = "callback";
									break;
								case 3:
									enum2 = "post-return";
									break;
								default: throw new TypeError("invalid discriminant specified for SiteKind");
							}
							var ptr3 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 12, true) >>> 0;
							var len3 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 16, true) >>> 0;
							var buffer3 = memory0.buffer;
							if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
							var result3 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3));
							var len5 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 24, true);
							var base5 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 20, true) >>> 0;
							if (base5 < 0 || len5 < 0 || len5 > 33554431 || base5 > memory0.buffer.byteLength || len5 > Math.floor((memory0.buffer.byteLength - base5) / 8)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
							if (base5 % 4 !== 0) throw new TypeError(`list pointer [${base5}] is not aligned to 4`);
							var result5 = [];
							for (let i = 0; i < len5; i++) {
								const base = base5 + i * 8;
								var ptr4 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 0, true) >>> 0;
								var len4 = dataView(_jcoDataViewCacheContext, memory0).getUint32(base + 4, true) >>> 0;
								var buffer4 = memory0.buffer;
								if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
								var result4 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4));
								result5.push(result4);
							}
							result6.push({
								offset: BigInt.asUintN(64, BigInt(dataView(_jcoDataViewCacheContext, memory0).getBigInt64(base + 0, true))),
								kind: enum2,
								op: result3,
								functions: result5,
								instance: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 28, true) >>> 0,
								definition: dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 32, true) >>> 0
							});
						}
						variant8 = {
							tag: "ok",
							val: {
								component: result1,
								sites: result6
							}
						};
						break;
					case 1:
						var ptr7 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, true) >>> 0;
						var len7 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 8, true) >>> 0;
						var buffer7 = memory0.buffer;
						if (ptr7 + len7 * 1 > buffer7.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
						variant8 = {
							tag: "err",
							val: _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer7, ptr7, len7))
						};
						break;
					default: throw new TypeError("invalid variant discriminant for expected");
				}
				const retCopy = variant8;
				if (_jcoSyncCallFailure !== null) throw _jcoSyncCallFailure.error;
				if (STORE_TRAP.stopped) throw STORE_TRAP.error;
				try {
					postReturn12(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					throw err;
				}
				if (typeof retCopy === "object" && retCopy.tag === "err") throw new ComponentError(retCopy.val);
				return retCopy.val;
			} finally {
				_jcoSyncCallFailure = callerFailure;
			}
		}
		const trampoline0 = (rep) => rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable6, rep);
		function trampoline1(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable6, handle);
			if (handleEntry.own) exports0["12"](handleEntry.rep);
		}
		const trampoline2 = (rep) => rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable7, rep);
		function trampoline3(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable7, handle);
			if (handleEntry.own) exports0["11"](handleEntry.rep);
		}
		function trampoline4(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable1, handle);
			if (handleEntry.own) {
				const rsc = captureTable1.get(handleEntry.rep);
				if (rsc) {
					captureTable1.delete(handleEntry.rep);
					STORE_TRAP.disposed.add(rsc);
					if (rsc[symbolDispose]) rsc[symbolDispose]();
				} else if (Error$1[symbolCabiDispose]) Error$1[symbolCabiDispose](handleEntry.rep);
			}
		}
		function trampoline5(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable0, handle);
			if (handleEntry.own) {
				const rsc = captureTable0.get(handleEntry.rep);
				if (rsc) {
					captureTable0.delete(handleEntry.rep);
					STORE_TRAP.disposed.add(rsc);
					if (rsc[symbolDispose]) rsc[symbolDispose]();
				} else if (Pollable[symbolCabiDispose]) Pollable[symbolCabiDispose](handleEntry.rep);
			}
		}
		function trampoline6(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable2, handle);
			if (handleEntry.own) {
				const rsc = captureTable2.get(handleEntry.rep);
				if (rsc) {
					captureTable2.delete(handleEntry.rep);
					STORE_TRAP.disposed.add(rsc);
					if (rsc[symbolDispose]) rsc[symbolDispose]();
				} else if (InputStream[symbolCabiDispose]) InputStream[symbolCabiDispose](handleEntry.rep);
			}
		}
		function trampoline7(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable3, handle);
			if (handleEntry.own) {
				const rsc = captureTable3.get(handleEntry.rep);
				if (rsc) {
					captureTable3.delete(handleEntry.rep);
					STORE_TRAP.disposed.add(rsc);
					if (rsc[symbolDispose]) rsc[symbolDispose]();
				} else if (OutputStream[symbolCabiDispose]) OutputStream[symbolCabiDispose](handleEntry.rep);
			}
		}
		function trampoline8(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable4, handle);
			if (handleEntry.own) {
				const rsc = captureTable4.get(handleEntry.rep);
				if (rsc) {
					captureTable4.delete(handleEntry.rep);
					STORE_TRAP.disposed.add(rsc);
					if (rsc[symbolDispose]) rsc[symbolDispose]();
				} else if (TerminalInput[symbolCabiDispose]) TerminalInput[symbolCabiDispose](handleEntry.rep);
			}
		}
		function trampoline9(handle) {
			const handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable5, handle);
			if (handleEntry.own) {
				const rsc = captureTable5.get(handleEntry.rep);
				if (rsc) {
					captureTable5.delete(handleEntry.rep);
					STORE_TRAP.disposed.add(rsc);
					if (rsc[symbolDispose]) rsc[symbolDispose]();
				} else if (TerminalOutput[symbolCabiDispose]) TerminalOutput[symbolCabiDispose](handleEntry.rep);
			}
		}
		const trampoline10 = _trampoline10;
		const trampoline11 = _trampoline11;
		const trampoline12 = _trampoline12;
		const trampoline13 = _trampoline13;
		const trampoline14 = _trampoline14;
		const trampoline15 = _trampoline15;
		const trampoline16 = _trampoline16;
		const trampoline17 = _trampoline17;
		const trampoline18 = _trampoline18;
		const trampoline19 = _trampoline19;
		const trampoline20 = _trampoline20;
		const trampoline21 = _trampoline21;
		const trampoline22 = _trampoline22;
		const trampoline23 = _trampoline23;
		const trampoline24 = _trampoline24;
		const trampoline25 = _trampoline25;
		const trampoline26 = _trampoline26;
		const trampoline27 = _trampoline27;
		const trampoline28 = _trampoline28;
		({exports: exports0} = yield instantiateCore(yield module1));
		({exports: exports1} = yield instantiateCore(yield module0, {
			__proto__: null,
			["[export]local:bindgen/abi"]: {
				__proto__: null,
				["[resource-drop]session"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline3), true), { _jcoMaySuspend: false }),
				["[resource-new]session"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline2), true), { _jcoMaySuspend: false })
			},
			["[export]local:bindgen/trace"]: {
				__proto__: null,
				["[resource-drop]cursor"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline1), true), { _jcoMaySuspend: false }),
				["[resource-new]cursor"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline0), true), { _jcoMaySuspend: false })
			},
			["local:bindgen/pairs"]: {
				__proto__: null,
				["pair-id"]: Object.assign(exports0["0"], { _jcoMaySuspend: false })
			},
			["wasi:cli/environment@0.2.0"]: {
				__proto__: null,
				["get-environment"]: Object.assign(exports0["6"], { _jcoMaySuspend: false })
			},
			["wasi:cli/exit@0.2.0"]: {
				__proto__: null,
				["exit"]: Object.assign(trampoline10, { _jcoMaySuspend: false })
			},
			["wasi:cli/stderr@0.2.0"]: {
				__proto__: null,
				["get-stderr"]: Object.assign(trampoline15, { _jcoMaySuspend: false })
			},
			["wasi:cli/stdin@0.2.0"]: {
				__proto__: null,
				["get-stdin"]: Object.assign(trampoline13, { _jcoMaySuspend: false })
			},
			["wasi:cli/stdout@0.2.0"]: {
				__proto__: null,
				["get-stdout"]: Object.assign(trampoline14, { _jcoMaySuspend: false })
			},
			["wasi:cli/terminal-input@0.2.0"]: {
				__proto__: null,
				["[resource-drop]terminal-input"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline8), true), { _jcoMaySuspend: false })
			},
			["wasi:cli/terminal-output@0.2.0"]: {
				__proto__: null,
				["[resource-drop]terminal-output"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline9), true), { _jcoMaySuspend: false })
			},
			["wasi:cli/terminal-stderr@0.2.0"]: {
				__proto__: null,
				["get-terminal-stderr"]: Object.assign(exports0["9"], { _jcoMaySuspend: false })
			},
			["wasi:cli/terminal-stdin@0.2.0"]: {
				__proto__: null,
				["get-terminal-stdin"]: Object.assign(exports0["7"], { _jcoMaySuspend: false })
			},
			["wasi:cli/terminal-stdout@0.2.0"]: {
				__proto__: null,
				["get-terminal-stdout"]: Object.assign(exports0["8"], { _jcoMaySuspend: false })
			},
			["wasi:clocks/monotonic-clock@0.2.0"]: {
				__proto__: null,
				["now"]: Object.assign(trampoline16, { _jcoMaySuspend: false }),
				["subscribe-duration"]: Object.assign(trampoline17, { _jcoMaySuspend: false })
			},
			["wasi:clocks/wall-clock@0.2.0"]: {
				__proto__: null,
				["now"]: Object.assign(exports0["10"], { _jcoMaySuspend: false })
			},
			["wasi:io/error@0.2.0"]: {
				__proto__: null,
				["[resource-drop]error"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline4), true), { _jcoMaySuspend: false })
			},
			["wasi:io/poll@0.2.0"]: {
				__proto__: null,
				["[method]pollable.block"]: Object.assign(trampoline11, { _jcoMaySuspend: false }),
				["[resource-drop]pollable"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline5), true), { _jcoMaySuspend: false }),
				["poll"]: Object.assign(exports0["2"], { _jcoMaySuspend: false })
			},
			["wasi:io/streams@0.2.0"]: {
				__proto__: null,
				["[method]output-stream.blocking-flush"]: Object.assign(exports0["5"], { _jcoMaySuspend: false }),
				["[method]output-stream.check-write"]: Object.assign(exports0["3"], { _jcoMaySuspend: false }),
				["[method]output-stream.subscribe"]: Object.assign(trampoline12, { _jcoMaySuspend: false }),
				["[method]output-stream.write"]: Object.assign(exports0["4"], { _jcoMaySuspend: false }),
				["[resource-drop]input-stream"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline6), true), { _jcoMaySuspend: false }),
				["[resource-drop]output-stream"]: Object.assign(_guardTrap(_jcoComponentRecordTrapContext, 0, _guardMayLeave(_jcoComponentMayLeaveContext, 0, trampoline7), true), { _jcoMaySuspend: false })
			},
			["wasi:random/insecure-seed@0.2.9"]: {
				__proto__: null,
				["insecure-seed"]: Object.assign(exports0["1"], { _jcoMaySuspend: false })
			}
		}));
		memory0 = exports1.memory;
		realloc0 = guardCannotLeave(_jcoThreadLookupContext, 0, (oldPtr, oldSize, align, newSize) => exports1.cabi_realloc(oldPtr, oldSize, align, newSize) >>> 0, true);
		let hasJspi = false;
		try {
			hasJspi = typeof WebAssembly !== "undefined" && typeof WebAssembly.promising === "function";
		} catch {}
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1.cabi_realloc), true);
		} catch (err) {}
		({exports: exports2} = yield instantiateCore(yield module2, {
			__proto__: null,
			[""]: {
				__proto__: null,
				["$imports"]: exports0.$imports,
				["0"]: Object.assign(trampoline18, { _jcoMaySuspend: false }),
				["1"]: Object.assign(trampoline19, { _jcoMaySuspend: false }),
				["10"]: Object.assign(trampoline28, { _jcoMaySuspend: false }),
				["11"]: Object.assign(exports1["local:bindgen/abi#[dtor]session"], { _jcoMaySuspend: false }),
				["12"]: Object.assign(exports1["local:bindgen/trace#[dtor]cursor"], { _jcoMaySuspend: false }),
				["2"]: Object.assign(trampoline20, { _jcoMaySuspend: false }),
				["3"]: Object.assign(trampoline21, { _jcoMaySuspend: false }),
				["4"]: Object.assign(trampoline22, { _jcoMaySuspend: false }),
				["5"]: Object.assign(trampoline23, { _jcoMaySuspend: false }),
				["6"]: Object.assign(trampoline24, { _jcoMaySuspend: false }),
				["7"]: Object.assign(trampoline25, { _jcoMaySuspend: false }),
				["8"]: Object.assign(trampoline26, { _jcoMaySuspend: false }),
				["9"]: Object.assign(trampoline27, { _jcoMaySuspend: false })
			}
		}));
		postReturn0 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_generate-ast"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_generate-ast"]), false);
		} catch (err) {}
		postReturn1 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1.cabi_post_demangle, false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1.cabi_post_demangle), false);
		} catch (err) {}
		postReturn2 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/wave#parse"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/wave#parse"]), false);
		} catch (err) {}
		postReturn3 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/trace#inspect"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/trace#inspect"]), false);
		} catch (err) {}
		postReturn4 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.elab"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.elab"]), false);
		} catch (err) {}
		postReturn5 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.take"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.take"]), false);
		} catch (err) {}
		postReturn6 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.choices"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.choices"]), false);
		} catch (err) {}
		postReturn7 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.bindings"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.bindings"]), false);
		} catch (err) {}
		postReturn8 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.after"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.after"]), false);
		} catch (err) {}
		postReturn9 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.pair-bindings"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.pair-bindings"]), false);
		} catch (err) {}
		postReturn10 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.next-delivery"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.next-delivery"]), false);
		} catch (err) {}
		postReturn11 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#[method]session.snapshot"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#[method]session.snapshot"]), false);
		} catch (err) {}
		postReturn12 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1["cabi_post_local:bindgen/abi#prepare"], false);
		if (hasJspi) try {
			guardCannotLeave(_jcoThreadLookupContext, 0, WebAssembly.promising(exports1["cabi_post_local:bindgen/abi#prepare"]), false);
		} catch (err) {}
		exports1GenerateAst = exports1["generate-ast"];
		exports1Demangle = exports1.demangle;
		waveFormat = exports1["local:bindgen/wave#format"];
		waveParse = exports1["local:bindgen/wave#parse"];
		gammaRuleOf = exports1["local:bindgen/gamma#rule-of"];
		traceStaticCursorParse = exports1["local:bindgen/trace#[static]cursor.parse"];
		traceMethodCursorNext = exports1["local:bindgen/trace#[method]cursor.next"];
		traceMethodCursorNextOf = exports1["local:bindgen/trace#[method]cursor.next-of"];
		traceMethodCursorPending = exports1["local:bindgen/trace#[method]cursor.pending"];
		traceMethodCursorPush = exports1["local:bindgen/trace#[method]cursor.push"];
		traceMethodCursorFinish = exports1["local:bindgen/trace#[method]cursor.finish"];
		traceInspect = exports1["local:bindgen/trace#inspect"];
		abiStaticSessionRecordRun = exports1["local:bindgen/abi#[static]session.record-run"];
		abiStaticSessionReplay = exports1["local:bindgen/abi#[static]session.replay"];
		abiMethodSessionRelate = exports1["local:bindgen/abi#[method]session.relate"];
		abiMethodSessionRelateReader = exports1["local:bindgen/abi#[method]session.relate-reader"];
		abiMethodSessionElab = exports1["local:bindgen/abi#[method]session.elab"];
		abiMethodSessionAttach = exports1["local:bindgen/abi#[method]session.attach"];
		abiMethodSessionTake = exports1["local:bindgen/abi#[method]session.take"];
		abiMethodSessionLabelOf = exports1["local:bindgen/abi#[method]session.label-of"];
		abiMethodSessionChoices = exports1["local:bindgen/abi#[method]session.choices"];
		abiMethodSessionBindings = exports1["local:bindgen/abi#[method]session.bindings"];
		abiMethodSessionCheckFree = exports1["local:bindgen/abi#[method]session.check-free"];
		abiMethodSessionEndScope = exports1["local:bindgen/abi#[method]session.end-scope"];
		abiMethodSessionBeginWork = exports1["local:bindgen/abi#[method]session.begin-work"];
		abiMethodSessionEndWork = exports1["local:bindgen/abi#[method]session.end-work"];
		abiMethodSessionGuestDrop = exports1["local:bindgen/abi#[method]session.guest-drop"];
		abiMethodSessionOpenExport = exports1["local:bindgen/abi#[method]session.open-export"];
		abiMethodSessionStartExport = exports1["local:bindgen/abi#[method]session.start-export"];
		abiMethodSessionExportRet = exports1["local:bindgen/abi#[method]session.export-ret"];
		abiMethodSessionBefore = exports1["local:bindgen/abi#[method]session.before"];
		abiMethodSessionAfter = exports1["local:bindgen/abi#[method]session.after"];
		abiMethodSessionEvent = exports1["local:bindgen/abi#[method]session.event"];
		abiMethodSessionCall = exports1["local:bindgen/abi#[method]session.call"];
		abiMethodSessionRet = exports1["local:bindgen/abi#[method]session.ret"];
		abiMethodSessionHostLabel = exports1["local:bindgen/abi#[method]session.host-label"];
		abiMethodSessionOpenPair = exports1["local:bindgen/abi#[method]session.open-pair"];
		abiMethodSessionPairBindings = exports1["local:bindgen/abi#[method]session.pair-bindings"];
		abiMethodSessionMoveReader = exports1["local:bindgen/abi#[method]session.move-reader"];
		abiMethodSessionDropEnd = exports1["local:bindgen/abi#[method]session.drop-end"];
		abiMethodSessionHostWrite = exports1["local:bindgen/abi#[method]session.host-write"];
		abiMethodSessionHostRead = exports1["local:bindgen/abi#[method]session.host-read"];
		abiMethodSessionHostDone = exports1["local:bindgen/abi#[method]session.host-done"];
		abiMethodSessionStartResourceDrop = exports1["local:bindgen/abi#[method]session.start-resource-drop"];
		abiMethodSessionEndResourceDrop = exports1["local:bindgen/abi#[method]session.end-resource-drop"];
		abiMethodSessionHostEndDrop = exports1["local:bindgen/abi#[method]session.host-end-drop"];
		abiMethodSessionNextOnObject = exports1["local:bindgen/abi#[method]session.next-on-object"];
		abiMethodSessionNextDelivery = exports1["local:bindgen/abi#[method]session.next-delivery"];
		abiStaticSessionReplayPrefix = exports1["local:bindgen/abi#[static]session.replay-prefix"];
		abiMethodSessionReplayState = exports1["local:bindgen/abi#[method]session.replay-state"];
		abiMethodSessionRelaxReplay = exports1["local:bindgen/abi#[method]session.relax-replay"];
		abiMethodSessionReleaseSchedule = exports1["local:bindgen/abi#[method]session.release-schedule"];
		abiMethodSessionResume = exports1["local:bindgen/abi#[method]session.resume"];
		abiMethodSessionNextScheduled = exports1["local:bindgen/abi#[method]session.next-scheduled"];
		abiMethodSessionGuestProgress = exports1["local:bindgen/abi#[method]session.guest-progress"];
		abiMethodSessionPairLabel = exports1["local:bindgen/abi#[method]session.pair-label"];
		abiMethodSessionOmitTiming = exports1["local:bindgen/abi#[method]session.omit-timing"];
		abiMethodSessionSnapshot = exports1["local:bindgen/abi#[method]session.snapshot"];
		abiMethodSessionDivergentEvent = exports1["local:bindgen/abi#[method]session.divergent-event"];
		abiMethodSessionFinish = exports1["local:bindgen/abi#[method]session.finish"];
		abiPrepare = exports1["local:bindgen/abi#prepare"];
		const abi = {
			Session,
			prepare
		};
		const gamma = { ruleOf };
		const trace = {
			Cursor,
			inspect
		};
		const wave = {
			format,
			parse
		};
		return {
			_util: {
				stop: _stopInstance.bind(void 0, _jcoComponentStopContext),
				whenIdle: _whenIdle.bind(void 0, _jcoComponentIdleContext),
				isComponentError: (value) => value instanceof ComponentError
			},
			abi,
			gamma,
			trace,
			wave,
			demangle,
			generateAst,
			"local:bindgen/abi": abi,
			"local:bindgen/gamma": gamma,
			"local:bindgen/trace": trace,
			"local:bindgen/wave": wave
		};
	})();
	let promise, resolve, reject;
	function normalizeInstantiationError(e) {
		if (typeof WebAssembly !== "undefined" && typeof WebAssembly.SuspendError === "function" && e instanceof WebAssembly.SuspendError) return new WebAssembly.RuntimeError("cannot block a synchronous task before returning");
		return e;
	}
	function runNext(value) {
		try {
			let done;
			do
				({value, done} = gen.next(value));
			while (!(value instanceof Promise) && !done);
			if (done) return resolve ? resolve(value) : value;
			if (!promise) promise = new Promise((_resolve, _reject) => (resolve = _resolve, reject = _reject));
			value.then(runNext, (e) => reject(normalizeInstantiationError(e)));
		} catch (e) {
			e = normalizeInstantiationError(e);
			if (reject) reject(e);
			else throw e;
		}
	}
	const maybeSyncReturn = runNext(null);
	return promise || maybeSyncReturn;
}
export const _util = {};
