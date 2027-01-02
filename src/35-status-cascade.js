/* ==========================================================================
 * Marginalia Review · 35-status-cascade
 * 纯函数：最近祖先继承、局部覆盖、容器标题派生完成态、整篇进度统计。
 * ========================================================================== */

/** 是否计入进度的「实质块」：所有非标题块 + 没有子节点的空标题 */
function nrIsSubstantiveBlock(node) {
	if (!node) return false;
	if (node.type !== 'heading') return true;
	return !node.childIndices || node.childIndices.length === 0;
}

/** 段落级「是否已处理完成」（用于待处理/全部抽屉卡片与 toggleBlockActionResolved） */
function nrIsBlockActionResolved(value, nodeIndex, mark) {
	const eff = value && value.effective ? value.effective[nodeIndex] : null;
	const hasOpenNote = !!(mark && String(mark.note || '').trim() && !mark.resolved);
	if (hasOpenNote) return false;
	if (eff && eff.statusId) return nrIsDoneStatus(value.statuses, eff.statusId);
	return !!(mark && mark.resolved);
}

/**
 * 由「节点下标 -> 显式标记」构造显式状态表。
 * 只有 statusId 非空（含 __unmarked__）才参与覆盖；仅写 note 不改变继承链。
 */
function nrBuildExplicitMap(nodes, marks) {
	const map = new Map();
	for (const mark of marks || []) {
		const idx = mark && typeof mark._nodeIndex === 'number' ? mark._nodeIndex : -1;
		if (idx < 0 || idx >= nodes.length) continue;
		map.set(idx, mark);
	}
	return map;
}

/**
 * Closest-Ancestor Cascade：沿 parentIndex 向上回溯，第一个显式状态决定有效状态。
 * @returns {Array<{statusId: string|null, source: string, sourceNodeIndex: number|null}>}
 */
function nrComputeEffective(nodes, explicitMap) {
	const out = new Array(nodes.length);
	for (let i = 0; i < nodes.length; i++) {
		let p = i;
		let guard = 0;
		let resolved = null;
		while (p !== null && p !== undefined && guard < 10000) {
			guard += 1;
			const mark = explicitMap.get(p);
			if (mark && mark.statusId) {
				if (mark.statusId === NR_UNMARKED) {
					resolved = {
						statusId: null,
						source: p === i ? 'explicit-unmarked' : 'inherited-unmarked',
						sourceNodeIndex: p,
					};
				} else {
					resolved = {
						statusId: mark.statusId,
						source: p === i ? 'explicit' : 'inherited',
						sourceNodeIndex: p,
					};
				}
				break;
			}
			p = nodes[p].parentIndex;
		}
		out[i] = resolved || { statusId: null, source: 'none', sourceNodeIndex: null };
	}
	return out;
}

/**
 * 容器标题派生完成态：标题自身无显式状态，但子树内所有实质块都已完成且无未解决备注。
 * @returns {boolean[]} 与 nodes 等长
 */
function nrComputeDerived(nodes, explicitMap, effective, statuses) {
	const doneIds = new Set(
		(Array.isArray(statuses) ? statuses : NR_DEFAULT_STATUSES)
			.filter((s) => s.countsAsDone)
			.map((s) => s.id)
	);
	const memo = new Array(nodes.length).fill(null);

	const subtreeDone = (i) => {
		if (memo[i] !== null) return memo[i];
		const node = nodes[i];
		const eff = effective[i];
		const mark = explicitMap.get(i);
		let ok = true;

		if (node.type === 'heading') {
			// 空标题才需要自己完成；容器标题只看子树
			if (!node.childIndices.length) {
				if (!eff.statusId || !doneIds.has(eff.statusId)) ok = false;
			}
		} else {
			if (!eff.statusId || !doneIds.has(eff.statusId)) ok = false;
		}
		if (mark && mark.note && !mark.resolved) ok = false;

		if (ok) {
			for (const child of node.childIndices) {
				if (!subtreeDone(child)) {
					ok = false;
					break;
				}
			}
		}
		memo[i] = ok;
		return ok;
	};

	const derived = new Array(nodes.length).fill(false);
	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i];
		if (node.type !== 'heading' || !node.childIndices.length) continue;
		const mark = explicitMap.get(i);
		if (mark && mark.statusId) continue; // 已有显式状态，不再派生
		derived[i] = subtreeDone(i);
	}
	return derived;
}

/**
 * 整篇进度与各状态计数。
 * @returns {{total:number, done:number, percent:number, unmarked:number,
 *            counts:Object<string,number>, unresolvedNotes:number, issues:number,
 *            pendings:number}}
 */
function nrComputeProgress(nodes, explicitMap, effective, statuses) {
	const doneIds = new Set(
		(Array.isArray(statuses) ? statuses : NR_DEFAULT_STATUSES)
			.filter((s) => s.countsAsDone)
			.map((s) => s.id)
	);
	let total = 0;
	let done = 0;
	let unmarked = 0;
	let unresolvedNotes = 0;
	/** 所有「非完成态」状态的实质块总数（不依赖具体状态 id） */
	let actionableTotal = 0;
	const counts = {};

	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i];
		const mark = explicitMap.get(i);
		if (mark && String(mark.note || '').trim() && !mark.resolved) unresolvedNotes += 1;
		if (!nrIsSubstantiveBlock(node)) continue;
		total += 1;
		const eff = effective[i];
		if (eff.statusId) {
			counts[eff.statusId] = (counts[eff.statusId] || 0) + 1;
			if (doneIds.has(eff.statusId)) done += 1;
			else actionableTotal += 1;
		} else {
			unmarked += 1;
		}
	}

	const percent = total > 0 ? Math.round((done / total) * 100) : 0;
	return {
		total,
		done,
		percent,
		unmarked,
		counts,
		unresolvedNotes,
		actionableTotal,
		// 兼容旧字段（早期版本按固定 id 取数）
		issues: counts.issue || 0,
		pendings: counts.pending || 0,
	};
}

/* --------------------------------------------------------------------------
 * 批量操作与自动标记的纯函数
 * -------------------------------------------------------------------------- */

/**
 * 顶栏进度文案：
 *   · 只有一个完成态 → 用它的名称（`Confirmed 5/10 (50%)` / `确认 5/10 (50%)`）
 *   · 多个完成态 → `Done 5/10 (50%)` / `已完成 5/10 (50%)`
 *   · 全部完成 → `All done 10/10` / `全部完成 10/10`
 * @param {{total:number,done:number,percent:number,unresolvedNotes:number}} progress
 * @param {Array} statuses
 * @param {{inlineOpen?:number}} [opts]
 */
function nrFormatProgressLabel(progress, statuses, opts) {
	const doneList = (Array.isArray(statuses) ? statuses : []).filter((s) => s.countsAsDone);
	const label = doneList.length === 1 ? doneList[0].label : nrT('progress.doneFallback');
	const inlineOpen = opts && typeof opts.inlineOpen === 'number' ? opts.inlineOpen : 0;
	const allDone =
		progress.total > 0 &&
		progress.done >= progress.total &&
		!(progress.unresolvedNotes > 0) &&
		inlineOpen === 0;
	if (allDone) return nrT('progress.allDone', { done: progress.done, total: progress.total });
	return `${label} ${progress.done}/${progress.total} (${progress.percent}%)`;
}

/**
 * 挑出「最外层未标记节点」：自顶向下，一旦某个节点被选中，
 * 其子树全部靠继承覆盖，不再单独落标——这样标记数量最少。
 * @param {Array} nodes
 * @param {Array<{statusId:string|null}>} effective
 * @param {boolean[]} [derived] 已派生完成的容器标题，跳过
 * @returns {number[]} 需要落标的节点下标
 */
function nrPickOutermostUnmarked(nodes, effective, derived) {
	const picked = [];
	const covered = new Set();
	for (let i = 0; i < nodes.length; i++) {
		const eff = effective[i];
		if (!eff || eff.statusId !== null) continue;
		if (derived && derived[i]) continue;

		let p = nodes[i].parentIndex;
		let inherited = false;
		let guard = 0;
		while (p !== null && p !== undefined && guard++ < 10000) {
			if (covered.has(p)) {
				inherited = true;
				break;
			}
			p = nodes[p].parentIndex;
		}
		if (inherited) continue;

		covered.add(i);
		picked.push(i);
	}
	return picked;
}

/** 「随阅读自动标记」的候选块：实质块、当前无任何状态、且不是用户手动取消的 */
function nrIsAutoMarkable(value, i) {
	const node = value && value.nodes ? value.nodes[i] : null;
	if (!node || !nrIsSubstantiveBlock(node)) return false;
	const eff = value.effective ? value.effective[i] : null;
	if (!eff) return false;
	return eff.statusId === null && eff.source === 'none';
}

/**
 * 停留计时：把本帧可见的块写进 since（首次见到记当前时间），
 * 返回连续可见已达 needMs 的块。since 就地更新。
 * @param {Iterable<number>} visible
 * @param {Map<number, number>} since
 * @param {number} now
 * @param {number} needMs
 */
function nrPickDwellReady(visible, since, now, needMs) {
	const ready = [];
	const next = new Map();
	for (const i of visible || []) {
		const t = since.get(i);
		if (typeof t !== 'number') {
			next.set(i, now);
			continue;
		}
		next.set(i, t);
		if (now - t >= needMs) ready.push(i);
	}
	since.clear();
	for (const [k, v] of next) since.set(k, v);
	return ready;
}

/**
 * 找到文档中最远的已标记范围（用于「继续上次进度」）。
 * 覆盖：有有效状态（含继承）或非空备注的块，以及未失锚的行内标记。
 * @returns {{from:number, to:number}|null}
 */
function nrFindFurthestMarkedRange(value) {
	if (!value) return null;
	let best = null;
	const consider = (from, to) => {
		if (typeof from !== 'number' || typeof to !== 'number') return;
		if (!best || from > best.from || (from === best.from && to > best.to)) {
			best = { from, to };
		}
	};
	const nodes = Array.isArray(value.nodes) ? value.nodes : [];
	const effective = Array.isArray(value.effective) ? value.effective : [];
	const explicitMap = value.explicitMap instanceof Map ? value.explicitMap : null;
	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i];
		if (!node) continue;
		const eff = effective[i];
		const mark = explicitMap ? explicitMap.get(i) : null;
		const hasStatus = !!(eff && eff.statusId);
		const hasNote = !!(mark && String(mark.note || '').trim());
		if (hasStatus || hasNote) consider(node.from, node.to);
	}
	for (const mark of value.inlineMarks || []) {
		if (!mark || mark.isOrphaned) continue;
		if (typeof mark._from !== 'number' || typeof mark._to !== 'number') continue;
		consider(mark._from, mark._to);
	}
	return best;
}
