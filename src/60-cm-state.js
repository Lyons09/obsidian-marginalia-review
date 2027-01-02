/* ==========================================================================
 * Marginalia Review · 60-cm-state
 * CM6 StateField / StateEffect 与编辑器扩展装配。
 * 状态值持有：段落树、段落标记、划词标记、派生进度、装饰集、边槽信息。
 * ========================================================================== */

const nrCMState = require('@codemirror/state');
const nrCMView = require('@codemirror/view');

const nrEffectPatch = nrCMState.StateEffect.define();
const nrEffectPulse = nrCMState.StateEffect.define();

/* --------------------------------------------------------------------------
 * 标记水合：把持久化数据（只有行号/指纹）绑到当前节点
 * -------------------------------------------------------------------------- */

function nrCloneMark(mark) {
	return Object.assign({}, mark);
}

function nrHydrateMarks(nodes, marks) {
	const byLine = new Map();
	for (const node of nodes) byLine.set(node.startLine, node);
	const pending = [];
	const occupied = new Set();

	for (const mark of marks) {
		const node = byLine.get(mark.startLine);
		const hashOk = !mark.textHash || !node || node.textHash === mark.textHash;
		const typeOk = !mark.blockType || (node && node.type === mark.blockType);
		if (node && hashOk && typeOk && !occupied.has(node.index)) {
			mark._nodeIndex = node.index;
			mark._pos = node.from;
			mark.isOrphaned = false;
			occupied.add(node.index);
			nrSyncMarkMeta(mark, node);
		} else {
			pending.push(mark);
		}
	}
	if (pending.length) nrAnchorMarks(nodes, pending, 52, occupied);
	return marks;
}

function nrHydrateInline(text, nodes, marks) {
	// 旧数据只有单值 style，水合时统一升级为 styles 数组
	for (const mark of marks) nrNormalizeInlineMark(mark);
	return nrAnchorInlineMarks(text, nodes, marks, 62);
}

/* --------------------------------------------------------------------------
 * 状态值构造与更新
 * -------------------------------------------------------------------------- */

function nrMakeValue(doc, patch, state) {
	const text = doc.toString();
	const singleLineParagraphs =
		'singleLineParagraphs' in patch
			? patch.singleLineParagraphs === true
			: !!(
					NR_RUNTIME.plugin &&
					NR_RUNTIME.plugin.shouldSplitSingleLine &&
					NR_RUNTIME.plugin.shouldSplitSingleLine()
			  );
	const nodes = nrParseBlocks(text, { singleLineParagraphs });
	const marks = (patch.marks || []).map(nrCloneMark);
	nrHydrateMarks(nodes, marks);
	const inlineMarks = (patch.inlineMarks || []).map(nrCloneMark);
	nrHydrateInline(text, nodes, inlineMarks);
	return nrFinalize(
		{
			key: patch.key || null,
			enabled: patch.enabled === true,
			dim: patch.dim === true,
			autoMark: patch.autoMark === true,
			noteMemo: typeof patch.noteMemo === 'string' ? patch.noteMemo : '',
			singleLineParagraphs,
			externalBulk: false,
			externalDrop: null,
			statuses: patch.statuses || NR_DEFAULT_STATUSES,
			statusSig: nrStatusSignature(patch.statuses || NR_DEFAULT_STATUSES),
			nodes,
			marks,
			inlineMarks,
			pulse: null,
			nodesStale: false,
			rev: 1,
		},
		state || null
	);
}

function nrApplyPatch(value, patch, state) {
	const next = Object.assign({}, value);
	if ('key' in patch) next.key = patch.key;
	if ('enabled' in patch) next.enabled = patch.enabled === true;
	if ('dim' in patch) next.dim = patch.dim === true;
	if ('autoMark' in patch) next.autoMark = patch.autoMark === true;
	if ('noteMemo' in patch) next.noteMemo = typeof patch.noteMemo === 'string' ? patch.noteMemo : '';
	if (patch.statuses) {
		next.statuses = patch.statuses;
		next.statusSig = nrStatusSignature(patch.statuses);
	}

	const splitChanged =
		'singleLineParagraphs' in patch &&
		(patch.singleLineParagraphs === true) !== !!value.singleLineParagraphs;
	if (splitChanged) next.singleLineParagraphs = patch.singleLineParagraphs === true;

	// 关闭期间跳过了全量解析：一旦要显示、落标、强制刷新或切换段落切分方式，先用最新文档重建段落树
	const wantsData =
		patch.enabled === true ||
		patch.refreshNodes === true ||
		(patch.marks && patch.marks.length > 0) ||
		(patch.inlineMarks && patch.inlineMarks.length > 0);
	let reparsedText = null;
	if (splitChanged || (next.nodesStale && wantsData)) {
		reparsedText = state.doc.toString();
		next.nodes = nrParseBlocks(reparsedText, { singleLineParagraphs: !!next.singleLineParagraphs });
		next.nodesStale = false;
	}

	if ('marks' in patch) {
		next.marks = (patch.marks || []).map(nrCloneMark);
		nrHydrateMarks(next.nodes, next.marks);
	} else if (splitChanged) {
		next.marks = value.marks.map(nrCloneMark);
		nrHydrateMarks(next.nodes, next.marks);
	}
	if ('inlineMarks' in patch) {
		const text = reparsedText === null ? state.doc.toString() : reparsedText;
		next.inlineMarks = (patch.inlineMarks || []).map(nrCloneMark);
		nrHydrateInline(text, next.nodes, next.inlineMarks);
	} else if (splitChanged) {
		const text = reparsedText === null ? state.doc.toString() : reparsedText;
		next.inlineMarks = value.inlineMarks.map(nrCloneMark);
		nrHydrateInline(text, next.nodes, next.inlineMarks);
	}
	if ('pulse' in patch) next.pulse = patch.pulse || null;
	// 外部改写的标记只在「这一次文档变更」里有效，任何主动写入都应清掉，
	// 否则后续 persistView 会把旧的一次性信号重复消费。
	next.externalBulk = false;
	next.externalDrop = null;
	// 版本号：任何一次数据变更都自增，供视图壳层判断缓存是否失效
	next.rev = (value.rev || 0) + 1;
	return next;
}

/**
 * 判断这次文档变更是否属于「外部批量改写」而非普通输入。
 *
 * Obsidian 把外部文件改动同步到已打开的编辑器时，走的是增量 diff（多条
 * changes），不会给出「0 到末尾」的单条全量替换，因此不能只靠
 * `mapper.isFullReplace()`。这里的判据：
 *   · 明确的用户输入 / 删除 / 撤销 / 重做 → 一律实时映射；
 *   · 单条全量替换 → 外部改写；
 *   · 多条变更且覆盖范围大 → 外部改写（AI 改写、reload 文件）。
 */
function nrIsUserEdit(tr) {
	if (typeof tr.isUserEvent !== 'function') return false;
	return (
		tr.isUserEvent('input') ||
		tr.isUserEvent('delete') ||
		tr.isUserEvent('undo') ||
		tr.isUserEvent('redo')
	);
}

function nrIsBulkExternalChange(tr, changes, oldLen, mapper) {
	if (!changes.length) return false;
	if (nrIsUserEdit(tr)) return false;

	if (oldLen > 0 && mapper.isFullReplace(oldLen)) return true;

	let touched = 0;
	for (const ch of changes) touched += Math.max(0, ch.toA - ch.fromA);
	const first = changes[0];
	const last = changes[changes.length - 1];
	const span = Math.max(0, last.toA - first.fromA);
	const touchedRatio = oldLen > 0 ? touched / oldLen : 0;
	const spanRatio = oldLen > 0 ? span / oldLen : 0;

	if (changes.length >= 3 && (touchedRatio >= 0.25 || spanRatio >= 0.4)) return true;
	if (changes.length >= 2 && spanRatio >= 0.6) return true;
	if (touchedRatio >= 0.5) return true;
	return false;
}

function nrCountOrphans(list) {
	let n = 0;
	for (const mark of list || []) if (mark && mark.isOrphaned) n += 1;
	return n;
}

function nrApplyDocChange(value, tr) {
	// 未开启审阅、也没有任何标记：每次按键都全量解析纯属浪费，直接跳过
	if (!value.enabled && value.marks.length === 0 && value.inlineMarks.length === 0) {
		return Object.assign({}, value, {
			nodesStale: true,
			externalBulk: false,
			externalDrop: null,
			rev: (value.rev || 0) + 1,
		});
	}

	const changes = [];
	tr.changes.iterChanges((fromA, toA, fromB, toB) => {
		changes.push({ fromA, toA, fromB, toB });
	});
	const oldLen = tr.startState.doc.length;
	const text = tr.state.doc.toString();
	const nodes = nrParseBlocks(text, { singleLineParagraphs: !!value.singleLineParagraphs });
	const mapper = nrBuildOffsetMapper(changes);
	const bulk = nrIsBulkExternalChange(tr, changes, oldLen, mapper);

	let marks = value.marks.map(nrCloneMark);
	let inlineMarks = value.inlineMarks.map(nrCloneMark);

	const beforeCount = value.marks.length + value.inlineMarks.length;
	const beforeOrphans = nrCountOrphans(value.marks) + nrCountOrphans(value.inlineMarks);

	if (bulk) {
		// 外部改写（AI skill 重写、reload 文件）：放弃偏移映射，整体多信号重锚定。
		// 增量 diff 会让落在区间内的标记被挤到同一个块或区间塌陷，必须绕开。
		nrHydrateMarks(nodes, marks);
		nrAnchorInlineMarks(text, nodes, inlineMarks, 62);
	} else {
		nrResyncBlockMarks(nodes, marks, mapper);

		const collapsed = [];
		inlineMarks = nrResyncInlineMarks(text, inlineMarks, mapper, collapsed);
		if (collapsed.length) {
			// 区间塌陷的划词先按原文重新搜索；确实找不到再按原规则处理
			nrAnchorInlineMarks(text, nodes, collapsed, 62);
			for (const mark of collapsed) {
				if (!mark.isOrphaned || String(mark.comment || '').trim()) inlineMarks.push(mark);
			}
		}
	}

	// 丢掉「已失去锚点且没有任何备注」的状态标记，避免孤立记录越积越多
	marks = marks.filter((m) => !(m.isOrphaned && !String(m.note || '').trim()));

	// 外部改写导致标记缩水：交给插件层落一份备份，避免用户数据被静默覆盖
	let externalDrop = null;
	// 不只看 bulk：程序性改写（AI 工具、模板、同步）可能只是细碎 diff，
	// 但同样会让标记掉锚。只要不是用户亲手输入/删除，缩水就留一份备份。
	const external = bulk || !nrIsUserEdit(tr);
	if (external) {
		const afterCount = marks.length + inlineMarks.length;
		const afterOrphans = nrCountOrphans(marks) + nrCountOrphans(inlineMarks);
		const lost = Math.max(0, beforeCount - afterCount);
		const newlyOrphaned = Math.max(0, afterOrphans - beforeOrphans);
		if (lost + newlyOrphaned > 0) externalDrop = { lost: lost + newlyOrphaned };
	}

	return Object.assign({}, value, {
		nodes,
		nodesStale: false,
		marks,
		inlineMarks,
		externalBulk: bulk,
		externalDrop,
		rev: (value.rev || 0) + 1,
	});
}

function nrFinalize(value, state) {
	const nodes = value.nodes;
	const explicitMap = nrBuildExplicitMap(nodes, value.marks);
	const effective = nrComputeEffective(nodes, explicitMap);
	const derived = nrComputeDerived(nodes, explicitMap, effective, value.statuses);
	const progress = nrComputeProgress(nodes, explicitMap, effective, value.statuses);

	let decorations = nrCMView.Decoration.none;
	let gutter = new Map();
	if (value.enabled) {
		decorations = nrBuildDecorations(state, value, explicitMap, effective, derived);
		gutter = nrBuildGutterMap(state, value, explicitMap, effective, derived);
	}
	return Object.assign({}, value, { explicitMap, effective, derived, progress, decorations, gutter });
}

const nrStateField = nrCMState.StateField.define({
	create(state) {
		return nrMakeValue(state.doc, {}, state);
	},
	update(value, tr) {
		let next = value;
		let dirty = false;

		if (tr.docChanged) {
			next = nrApplyDocChange(next, tr);
			dirty = true;
		}
		for (const effect of tr.effects) {
			if (effect.is(nrEffectPatch)) {
				next = nrApplyPatch(next, effect.value, tr.state);
				dirty = true;
			} else if (effect.is(nrEffectPulse)) {
				next = Object.assign({}, next, { pulse: effect.value });
				dirty = true;
			}
		}

		// 光标只有跨行才会改变「当前行高亮 / 已读弱化」的排除行；行内移动不必重算
		if (!dirty && value.enabled && tr.selectionSet) {
			const beforeLine = tr.startState.doc.lineAt(tr.startState.selection.main.head).number;
			const afterLine = tr.state.doc.lineAt(tr.state.selection.main.head).number;
			if (beforeLine !== afterLine) {
				const gutter = nrBuildGutterMap(tr.state, value, value.explicitMap, value.effective, value.derived);
				const decorations = value.dim
					? nrBuildDecorations(tr.state, value, value.explicitMap, value.effective, value.derived)
					: value.decorations;
				return Object.assign({}, value, { gutter, decorations });
			}
		}

		// 无关事务（滚动触发的 viewportChanged、纯测量、其他插件的空事务）
		// 保持原引用返回：零分配、零装饰重建
		if (!dirty) return value;
		return nrFinalize(next, tr.state);
	},
	provide: (field) => nrCMView.EditorView.decorations.from(field, (v) => v.decorations),
});

/* --------------------------------------------------------------------------
 * 编辑器类名同步（enabled / dim）
 * -------------------------------------------------------------------------- */

const nrClassPlugin = nrCMView.ViewPlugin.fromClass(
	class {
		constructor(view) {
			this.apply(view);
		}
		update(update) {
			const before = update.startState.field(nrStateField, false);
			const after = update.state.field(nrStateField, false);
			this.apply(update.view);
			if (before && after && before.enabled !== after.enabled) update.view.requestMeasure();
		}
		apply(view) {
			const value = view.state.field(nrStateField, false);
			if (!value) return;
			// 类名 toggle 到相同值不会触发样式失效，可以每帧调；
			// CSS 变量则必须走签名缓存（见 nrApplyEditorVars）
			view.dom.classList.toggle('nr-on', !!value.enabled);
			view.dom.classList.toggle('nr-dim-on', !!value.dim);
			const plugin = NR_RUNTIME.plugin;
			if (!plugin || !plugin.settings) return;
			if (nrApplyEditorVars(view, plugin.settings)) plugin.applyGutterLayout(view);
		}
	}
);

/* --------------------------------------------------------------------------
 * 更新通知（供视图壳层刷新顶栏 / 抽屉）
 * -------------------------------------------------------------------------- */

const nrNotifyPlugin = nrCMView.ViewPlugin.fromClass(
	class {
		update(update) {
			const plugin = NR_RUNTIME.plugin;
			if (!plugin) return;
			// 纯视口更新（滚动、resize、测量）不产生事务，也不改选中/焦点。
			// 这类更新每秒几十次，一旦触发 onEditorUpdate → refreshView 就是逐帧写 DOM。
			const trivial =
				!update.docChanged &&
				!update.selectionSet &&
				!update.focusChanged &&
				!update.transactions.length;
			if (trivial) {
				// 状态已绑定到文件 → 无需任何刷新；
				// 未绑定（插件重载后 patch 被丢弃）→ 仍然通知一次，保住自愈能力。
				const value = update.state.field(nrStateField, false);
				if (value && value.key) return;
			}
			plugin.onEditorUpdate(update);
		}
	}
);

/* --------------------------------------------------------------------------
 * 段落边槽（gutter）
 * -------------------------------------------------------------------------- */

const nrGutterExtension = nrCMView.gutter({
	class: 'nr-gutter',
	lineMarker(view, line) {
		const value = view.state.field(nrStateField, false);
		if (!value || !value.gutter.size) return null;
		const lineNumber = view.state.doc.lineAt(line.from).number;
		const info = value.gutter.get(lineNumber);
		if (!info) return null;
		return new NrGutterMarker(info);
	},
	lineMarkerChange(update) {
		// 状态对象引用没变就说明段落标记 / 生效状态都没动，无需重建边槽
		return update.startState.field(nrStateField, false) !== update.state.field(nrStateField, false);
	},
});

/* --------------------------------------------------------------------------
 * 工具：光标所在块与扩展装配
 * -------------------------------------------------------------------------- */

/** 当前光标所在块下标 */
function nrBlockIndexAtCursor(state) {
	const value = state.field(nrStateField, false);
	if (!value || !value.nodes.length) return -1;
	const head = state.selection.main.head;
	const idx = nrFindNodeIndexForPos(value.nodes, head);
	const node = value.nodes[idx];
	if (node && head >= node.from && head <= node.to) return idx;
	return -1;
}

/** 组装编辑器扩展 */
function nrBuildEditorExtension() {
	return [
		nrStateField,
		nrGutterExtension,
		nrClassPlugin,
		nrNotifyPlugin,
		nrSelectionToolbarPlugin,
		nrInlineClickPlugin,
		nrInlineHoverExtension,
		nrInlineTouchPlugin,
		nrInlineBarWatcher,
	];
}
