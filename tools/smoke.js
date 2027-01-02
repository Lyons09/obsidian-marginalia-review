#!/usr/bin/env node
/**
 * Marginalia Review · 运行时冒烟测试（零依赖）
 *
 * 用最小桩件模拟 obsidian / @codemirror/* ，在 node 里真实执行拼接后的 main.js，
 * 校验：顶层无 TDZ/未定义引用、StateField.create/update 可跑、装饰集与边槽能生成、
 * 段落标记在编辑后仍正确重锚。
 *
 * 这不是替代 Obsidian 内实测，只用来兜住「加载即崩」和「装饰构建抛错」两类硬伤。
 *
 * 用法：node tools/smoke.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SAMPLE = path.join(__dirname, 'fixtures/sample-note.md');

/* --------------------------------------------------------------------------
 * 桩件
 * -------------------------------------------------------------------------- */

function deco(type, spec) {
	return {
		type,
		spec,
		range(from, to) {
			return { from, to, value: { type, spec } };
		},
	};
}

const cmState = {
	StateField: {
		define(spec) {
			return { __field: spec, __isField: true };
		},
	},
	StateEffect: {
		define() {
			const desc = {
				of(value) {
					return { __effect: true, type: desc, value, is: (other) => other === desc };
				},
				is(effect) {
					return !!(effect && effect.type === desc);
				},
			};
			return desc;
		},
	},
	EditorState: { create: () => ({}) },
};

const cmView = {
	Decoration: {
		none: { __none: true, ranges: [] },
		line: (spec) => deco('line', spec),
		widget: (spec) => deco('widget', spec),
		mark: (spec) => deco('mark', spec),
		set: (ranges, sort) => ({ __set: true, ranges, sort }),
	},
	WidgetType: class {},
	GutterMarker: class {
		eq() {
			return false;
		}
		toDOM() {
			return null;
		}
	},
	ViewPlugin: { fromClass: (cls) => ({ __plugin: cls }) },
	gutter: (spec) => ({ __gutter: spec }),
	hoverTooltip: (fn, opts) => ({ __hover: fn, __opts: opts }),
	EditorView: {
		decorations: { from: (field, fn) => ({ __decorationsFrom: fn }) },
		domEventHandlers: (obj) => ({ __handlers: obj }),
		scrollIntoView: (pos, opts) => ({ __scroll: true, pos, opts, is: () => false }),
		updateListener: { of: (fn) => ({ __listener: fn }) },
	},
};

class StubPlugin {
	constructor(app, manifest) {
		this.app = app;
		this.manifest = manifest;
	}
	registerEditorExtension() {}
	registerEvent() {}
	register() {}
	addCommand(cmd) {
		(this.__commands || (this.__commands = [])).push(cmd);
	}
	addSettingTab() {}
	async loadData() {
		return null;
	}
	async saveData() {}
}

class StubNotice {
	constructor(message, timeout) {
		this.message = message;
		this.timeout = timeout;
		const el = {
			textContent: message,
			createSpan: () => ({ addClass() {}, textContent: '' }),
			createEl: () => ({ addEventListener() {} }),
		};
		this.messageEl = el;
		this.noticeEl = el;
	}
	hide() {}
}

class StubComponent {
	constructor() {
		this.loaded = false;
		this.unloaded = false;
	}
	load() {
		this.loaded = true;
	}
	unload() {
		this.unloaded = true;
	}
}

const obsidianStub = {
	Plugin: StubPlugin,
	PluginSettingTab: class {
		constructor(app, plugin) {
			this.app = app;
			this.plugin = plugin;
			this.containerEl = { empty() {}, addClass() {} };
		}
	},
	Setting: class {
		setName() {
			return this;
		}
		setDesc() {
			return this;
		}
		addToggle() {
			return this;
		}
		addSlider() {
			return this;
		}
	},
	Notice: StubNotice,
	MarkdownRenderer: { render: () => Promise.resolve() },
	MarkdownView: class {},
	TFile: class {},
	Component: StubComponent,
	setIcon: () => {},
	normalizePath: (p) => String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+|\/+$/g, ''),
};

function makeRequire(name) {
	if (name === 'obsidian') return obsidianStub;
	if (name === '@codemirror/state') return cmState;
	if (name === '@codemirror/view') return cmView;
	if (name === '@codemirror/language') return {};
	return {};
}

/* --------------------------------------------------------------------------
 * 载入 main.js
 * -------------------------------------------------------------------------- */

const code = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const smokeExports = `
;globalThis.__NR_SMOKE__ = {
	nrStateField,
	nrEffectPatch,
	nrParseBlocks,
	nrComputeEffective,
	nrBuildExplicitMap,
	nrIsSubstantiveBlock,
	nrIsBlockActionResolved,
	nrBlockIndexAtCursor,
	nrFinalize,
	nrBuildGutterMap,
	nrBuildDecorations,
	NR_UNMARKED,
	NR_DEFAULT_STATUSES,
	NrReviewStore,
	nrResolveReviewDir,
	nrPathHashHex,
	nrMarkSignature,
	nrGutterExtension,
	nrCollectTodoItems,
	nrCollectCommentItems,
	nrPlaceFloating,
	NR_RUNTIME,
	nrIsCapsuleOpenFor,
	nrShowSelectionToolbar,
	nrHideSelectionToolbar,
	nrHideBlockCapsule,
	nrScheduleCapsuleShow,
	nrOpenClearDialog,
	nrCloseClearDialog,
	nrShowInlineBar,
	nrHideInlineBar,
	nrOpenCommentPopover,
	nrOpenMemoPopover,
	nrComputeMemoCoords,
	nrIsMemoPopoverOpenFor,
	nrCloseActivePopover,
	nrRefreshTopbar,
	nrGetTopbarTools,
	nrHandleTopbarFilter,
	nrFindFurthestMarkedRange,
	nrRefreshDrawer,
	nrRefreshViewShell,
	nrSyncDrawerBottomInset,
	nrCollectExportData,
	nrOpenExportOptionsPopover,
	nrIsExportPopoverOpenFor,
	nrCloseExportPopover,
	nrFormatExportTooltip,
	nrGetExportOptions,
	nrBuildPendingMarkdown,
	nrFindInlineMarkAtPos,
	nrSetLocale,
	nrGetLocale,
	nrBindDismiss,
	isNarrowContent,
	nrIsDoneStatus,
	nrApplyEditorVars,
	nrStatusSignature,
	nrNotifyPlugin,
	nrClassPlugin,
	nrFindDotEl,
};
`;
const sandbox = {
	module: { exports: {} },
	exports: {},
	console,
	require: makeRequire,
	setTimeout,
	clearTimeout,
	globalThis: null,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

let loadError = null;
try {
	vm.runInContext(code + smokeExports, sandbox, { filename: 'marginalia-review-main.js' });
} catch (e) {
	loadError = e;
}

let passed = 0;
const failures = [];

function check(label, fn) {
	try {
		fn();
		passed += 1;
		console.log(`  \x1b[32m✓\x1b[0m ${label}`);
	} catch (e) {
		failures.push({ label, error: e });
		console.log(`  \x1b[31m✗\x1b[0m ${label}\n      ${e.message}`);
	}
}

function assert(cond, message) {
	if (!cond) throw new Error(message || 'assertion failed');
}

/** 按首行文本定位块：样本笔记会被外部工具改写，行号不能写死 */
function nodeByHead(nodes, substr) {
	const node = nodes.find((n) => (n.rawHeadLine || '').includes(substr));
	if (!node) throw new Error(`找不到包含「${substr}」的块`);
	return node;
}

/**
 * 构造「外部 AI 增量 diff 改写中段」的场景。
 * 取 Prior 小节整段重写（保留大部分原文、改一行、插一行），
 * 返回新旧文本、变更区间与可用的未改动段落。
 */
function makeExternalRewrite(h) {
	const lines = text.split('\n');
	const headIdx = lines.findIndex((l) => l.includes('Prior Watermark Lineages'));
	if (headIdx < 0) throw new Error('样本缺少 Prior Watermark Lineages 小节');
	let tailIdx = headIdx + 1;
	while (tailIdx < lines.length && !/^##\s/.test(lines[tailIdx])) tailIdx += 1;

	const block = lines.slice(headIdx, tailIdx);
	const rewritten = block.map((l, i) => (i === 4 ? `${l} — 外部 AI 改写补语` : l));
	rewritten.splice(7, 0, '- 外部 AI 新增的一行说明');
	const modifiedLine = headIdx + 4;

	const inside = h.value.nodes.filter(
		(n) =>
			n.startLine >= headIdx &&
			n.startLine < tailIdx &&
			(n.endLine < modifiedLine || n.startLine > modifiedLine) &&
			n.type === 'list-item'
	);
	if (inside.length < 3) throw new Error(`可用段落不足：${inside.length}`);
	const picked = [inside[0], inside[Math.floor(inside.length / 2)], inside[inside.length - 1]];

	const src = picked[0].rawHeadLine.replace(/^\s+/, '').slice(0, 32);
	const oldStart = lines.slice(0, headIdx).join('\n').length + 1;
	const oldLen = block.join('\n').length;
	const newLen = rewritten.join('\n').length;
	const body = lines.slice(0, headIdx).concat(rewritten, lines.slice(tailIdx)).join('\n');

	return { lines, headIdx, tailIdx, block, rewritten, body, oldStart, oldLen, newLen, picked, src };
}

/** 由节点元数据造一条「已锚定」的段落标记 */
function markFromNode(node, statusId, id, extra) {
	return Object.assign(
		{
			id: id || `bm_${node.startLine}_${statusId}`,
			statusId,
			note: '',
			resolved: false,
			startLine: node.startLine,
			blockType: node.type,
			headingPath: node.headingPath.slice(),
			fingerprint: node.fingerprint,
			textHash: node.textHash,
			isOrphaned: false,
		},
		extra || {}
	);
}

function assertEq(actual, expected, message) {
	const a = JSON.stringify(actual);
	const b = JSON.stringify(expected);
	if (a !== b) throw new Error(`${message || 'not equal'}: 期望 ${b}，实际 ${a}`);
}

console.log('\n\x1b[1mmain.js 运行时冒烟\x1b[0m');

check('main.js 可在桩件环境下完整加载（无 TDZ / 未定义引用）', () => {
	if (loadError) throw loadError;
});

if (loadError) {
	console.log(`\n\x1b[31m加载失败，后续用例跳过\x1b[0m`);
	process.exit(1);
}

check('module.exports 是插件类', () => {
	assert(typeof sandbox.module.exports === 'function', `实际类型：${typeof sandbox.module.exports}`);
});

const S = sandbox.__NR_SMOKE__;
const text = fs.readFileSync(SAMPLE, 'utf8');

/* --------------------------------------------------------------------------
 * 伪造 EditorState / Transaction
 * -------------------------------------------------------------------------- */

function makeDoc(src) {
	const lines = src.split('\n');
	const starts = [];
	let off = 0;
	for (const line of lines) {
		starts.push(off);
		off += line.length + 1;
	}
	return {
		length: src.length,
		lines: lines.length,
		toString: () => src,
		sliceString: (from, to) => src.slice(from, to),
		line(n) {
			const i = n - 1;
			return { number: n, from: starts[i], to: starts[i] + lines[i].length, text: lines[i] };
		},
		lineAt(pos) {
			let i = 0;
			while (i + 1 < starts.length && starts[i + 1] <= pos) i += 1;
			return this.line(i + 1);
		},
	};
}

function makeState(src, head) {
	return {
		doc: makeDoc(src),
		selection: { main: { head: head || 0, from: head || 0, to: head || 0 } },
		field: () => null,
	};
}

const fieldSpec = S.nrStateField.__field;
let value = null;

check('StateField.create 能在真实样本上构建段落树', () => {
	const state = makeState(text, 0);
	value = fieldSpec.create(state);
	assert(value.nodes.length > 200, `节点数异常：${value.nodes.length}`);
	assert(value.progress.total > 0, '进度分母为 0');
	assert(value.enabled === false, '默认应为未开启');
});

check('未开启审阅时装饰集为空（对普通笔记零打扰）', () => {
	assert(value.decorations && value.decorations.__none === true, '装饰集应为 Decoration.none');
	assert(value.gutter.size === 0, '边槽应为空');
});

const patchEffect = S.nrEffectPatch;

function applyPatch(patch, state) {
	const tr = {
		docChanged: false,
		effects: [patchEffect.of(patch)],
		state,
		startState: state,
	};
	return fieldSpec.update(value, tr);
}

check('开启审阅 + 标题确认 → 边槽与装饰集生成、进度可算', () => {
	const state = makeState(text, 0);
	const prior = value.nodes.find((n) => n.rawHeadLine.includes('Prior Watermark Lineages'));
	assert(prior, '找不到样本标题');
	value = applyPatch(
		{
			enabled: true,
			marks: [
				{
					id: 'bm_test',
					statusId: 'confirmed',
					note: '',
					startLine: prior.startLine,
					blockType: prior.type,
					headingPath: prior.headingPath,
					fingerprint: prior.fingerprint,
					textHash: prior.textHash,
					resolved: false,
				},
			],
		},
		state
	);
	assert(value.enabled === true, '未开启');
	assert(value.gutter.size > 100, `边槽条目过少：${value.gutter.size}`);
	assert(value.decorations.__set === true, '装饰集未构建');
	assert(value.decorations.ranges.length > 20, `装饰过少：${value.decorations.ranges.length}`);
	assert(value.progress.done > 5, `完成数异常：${value.progress.done}`);
	const eff = value.effective[prior.index];
	assert(eff.statusId === 'confirmed' && eff.source === 'explicit', '标题自身应为显式确认');
});

check('段尾备注胶囊会生成 widget 装饰', () => {
	const state = makeState(text, 0);
	const target = value.nodes.find((n) => n.type === 'list-item' && n.startLine > 30);
	value = applyPatch(
		{
			marks: [
				{
					id: 'bm_note',
					statusId: 'issue',
					note: '核对原文 §5.2',
					startLine: target.startLine,
					blockType: target.type,
					headingPath: target.headingPath,
					fingerprint: target.fingerprint,
					textHash: target.textHash,
					resolved: false,
				},
			],
		},
		state
	);
	const widgets = value.decorations.ranges.filter((r) => r.value.type === 'widget');
	assert(widgets.length >= 1, '没有生成备注胶囊 widget');
});

check('「弱化已读」会为已确认行加 dim 类', () => {
	const state = makeState(text, 0);
	const prior = value.nodes.find((n) => n.rawHeadLine.includes('Prior Watermark Lineages'));
	value = applyPatch(
		{
			dim: true,
			marks: [
				{
					id: 'bm_dim',
					statusId: 'confirmed',
					note: '',
					startLine: prior.startLine,
					blockType: prior.type,
					headingPath: prior.headingPath,
					fingerprint: prior.fingerprint,
					textHash: prior.textHash,
					resolved: false,
				},
			],
		},
		state
	);
	const lines = value.decorations.ranges.filter((r) => r.value.type === 'line');
	const dimmed = lines.filter((r) => r.value.spec.class.includes('nr-line--dim'));
	assert(dimmed.length > 0, '没有 dim 行');
	const pulseFree = lines.filter((r) => r.value.spec.class.includes('nr-line--explicit'));
	assert(pulseFree.length > 0, '显式状态竖线类缺失');
});

check('文档插入后标记跟随原块（偏移映射生效）', () => {
	const before = value.marks[0];
	const beforeLine = before.startLine;
	const insert = '# 前置插入\n\n';
	const newText = insert + text;
	const newState = makeState(newText, 0);
	const tr = {
		docChanged: true,
		changes: {
			iterChanges(cb) {
				cb(0, 0, 0, insert.length);
			},
		},
		startState: makeState(text, 0),
		state: newState,
		effects: [],
	};
	value = fieldSpec.update(value, tr);
	assert(value.marks[0].startLine === beforeLine + 2, `行号未跟随：${value.marks[0].startLine} vs ${beforeLine + 2}`);
	assert(value.marks[0].isOrphaned === false, '标记被误判为孤立');
});

check('外部整体替换后模糊重锚定不丢标记', () => {
	const before = value.marks[0].fingerprint;
	const newText = text.replace('## Elevator Pitch', '## Elevator Pitch\n\n> 外部插入的引用段');
	const newState = makeState(newText, 0);
	const tr = {
		docChanged: true,
		changes: {
			iterChanges(cb) {
				cb(0, text.length, 0, newText.length);
			},
		},
		startState: makeState(text, 0),
		state: newState,
		effects: [],
	};
	value = fieldSpec.update(value, tr);
	const attached = value.marks.find((m) => !m.isOrphaned);
	assert(attached, '全部标记变成孤立');
	assert(
		attached.fingerprint.includes(before.slice(0, 10)) || before.includes(attached.fingerprint.slice(0, 10)),
		`重锚定到了别的块：${attached.fingerprint}`
	);
});

check('关闭审阅后装饰与边槽立即清空', () => {
	const state = makeState(text, 0);
	value = applyPatch({ enabled: false }, state);
	assert(value.decorations.__none === true, '装饰未清空');
	assert(value.gutter.size === 0, '边槽未清空');
});

/* ==========================================================================
 * 5. GutterMarker 协议
 * ========================================================================== */

const fakeWin = {
	innerWidth: 1200,
	innerHeight: 800,
	PointerEvent: function PointerEvent() {},
	setTimeout: (fn, ms) => setTimeout(fn, ms),
	clearTimeout: (id) => clearTimeout(id),
	requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
	cancelAnimationFrame: (id) => clearTimeout(id),
	// 自动标记的轮询在测试里不需要真的跑
	setInterval: () => 1,
	clearInterval: () => {},
};

function makeFakeEl(doc) {
	const el = {
		ownerDocument: doc,
		className: '',
		textContent: '',
		title: '',
		children: [],
		get childNodes() {
			return this.children;
		},
		listeners: {},
		style: {
			_props: {},
			setProperty(k, v) {
				this._props[k] = v;
			},
			removeProperty(k) {
				delete this._props[k];
			},
			getPropertyValue(k) {
				return this._props[k] || '';
			},
		},
		classList: {
			_set: new Set(),
			add(c) {
				this._set.add(c);
			},
			remove(...cs) {
				for (const c of cs) this._set.delete(c);
			},
			toggle(c, force) {
				const on = force === undefined ? !this._set.has(c) : !!force;
				if (on) this._set.add(c);
				else this._set.delete(c);
				return on;
			},
			contains(c) {
				return this._set.has(c);
			},
		},
		attrs: {},
		setAttribute(k, v) {
			this.attrs[k] = v;
		},
		getAttribute(k) {
			return this.attrs[k] == null ? null : this.attrs[k];
		},
		appendChild(c) {
			this.children.push(c);
			if (c) c.parentNode = this;
			return c;
		},
		removeChild(c) {
			const at = this.children.indexOf(c);
			if (at >= 0) this.children.splice(at, 1);
			if (c) c.parentNode = null;
			return c;
		},
		addEventListener(type, fn) {
			(this.listeners[type] || (this.listeners[type] = [])).push(fn);
		},
		removeEventListener(type, fn) {
			const list = this.listeners[type] || [];
			const at = list.indexOf(fn);
			if (at >= 0) list.splice(at, 1);
		},
		fire(type, ev) {
			const list = this.listeners[type] || [];
			const event = Object.assign(
				{
					type,
					preventDefault() {},
					stopPropagation() {},
					clientX: 0,
					clientY: 0,
					target: this,
					pointerType: 'touch',
					button: 0,
				},
				ev || {}
			);
			for (const fn of list.slice()) fn(event);
			return event;
		},
		querySelector: () => null,
		querySelectorAll: () => [],
		getBoundingClientRect: () => ({ left: 0, top: 0, right: 120, bottom: 30, width: 120, height: 30 }),
		isConnected: true,
	};
	return el;
}

const fakeDoc = {
	createElement() {
		return makeFakeEl(fakeDoc);
	},
	addEventListener() {},
	removeEventListener() {},
	body: null,
	defaultView: fakeWin,
};
fakeDoc.body = makeFakeEl(fakeDoc);

const gutterSpec = S.nrGutterExtension.__gutter;

check('lineMarker 返回 GutterMarker 实例（而非裸 DOM 节点）', () => {
	const state = makeState(text, 0);
	value = applyPatch({ enabled: true, marks: [] }, state);
	const firstNode = value.nodes[0];
	const cmLike = { state: { doc: state.doc, field: () => value }, dom: { ownerDocument: fakeDoc } };
	const marker = gutterSpec.lineMarker(cmLike, { from: firstNode.from });
	assert(marker, 'lineMarker 返回 null');
	assert(marker instanceof cmView.GutterMarker, `类型错误：${marker && marker.constructor && marker.constructor.name}`);
});

check('GutterMarker.toDOM 能建出圆点，eq 能正确区分状态', () => {
	const cmLike = { state: { doc: makeState(text, 0).doc, field: () => value }, dom: { ownerDocument: fakeDoc } };
	const node = value.nodes[0];
	const MarkerCtor = gutterSpec.lineMarker(cmLike, { from: node.from }).constructor;
	const a = new MarkerCtor({
		nodeIndex: node.index,
		kind: 'explicit',
		statusId: 'confirmed',
		color: '#10b981',
		icon: 'check',
		label: '确认',
		hasNote: false,
		active: false,
	});
	const el = a.toDOM(cmLike);
	assert(el && el.className.includes('nr-dot'), 'toDOM 未产出圆点');
	assert(el.className.includes('nr-dot--explicit'), 'kind 类名丢失');
	const b = new a.constructor({
		nodeIndex: node.index,
		kind: 'explicit',
		statusId: 'confirmed',
		color: '#10b981',
		icon: 'check',
		label: '确认',
		hasNote: false,
		active: false,
	});
	const c = new a.constructor({
		nodeIndex: node.index,
		kind: 'issue',
		statusId: 'issue',
		color: '#ef4444',
		icon: 'alert-circle',
		label: '有问题',
		hasNote: false,
		active: false,
	});
	assert(a.eq(b) === true, '同状态 eq 应为 true');
	assert(a.eq(c) === false, '不同状态 eq 应为 false');
});

check('标题行圆点带 data-nr-heading，正文行不带（首行对齐按整行高度算）', () => {
	const state = makeState(text, 0);
	const heading = value.nodes.find((n) => n.type === 'heading');
	const body = value.nodes.find((n) => n.type !== 'heading' && n.startLine > heading.startLine);
	assert(heading && body, '样本缺少标题 / 正文块');
	const map = S.nrBuildGutterMap(state, value, new Map(), value.effective, value.derived);
	const hInfo = map.get(heading.startLine + 1);
	const bInfo = map.get(body.startLine + 1);
	assert(hInfo && hInfo.type === 'heading', `标题节点缺 type：${hInfo && hInfo.type}`);
	assert(bInfo && bInfo.type !== 'heading', `正文节点 type 异常：${bInfo && bInfo.type}`);

	const cmLike = { state: { doc: state.doc, field: () => value }, dom: { ownerDocument: fakeDoc } };
	const MarkerCtor = gutterSpec.lineMarker(cmLike, { from: heading.from }).constructor;
	const hEl = new MarkerCtor(hInfo).toDOM(cmLike);
	assert(hEl.getAttribute('data-nr-heading') === '1', '标题圆点未标记 data-nr-heading');
	const bEl = new MarkerCtor(bInfo).toDOM(cmLike);
	assert(bEl.getAttribute('data-nr-heading') == null, '正文圆点不该带 data-nr-heading');
});

/* ==========================================================================
 * 6. 插件动作层：EditorView 入参必须被正确解析（回归 Bug 1）
 * ========================================================================== */

const PluginClass = sandbox.module.exports;

function makePluginHarness(src, selFrom, selTo) {
	const doc = makeDoc(src);
	const state = {
		doc,
		selection: { main: { from: selFrom || 0, to: selTo || selFrom || 0, head: selFrom || 0 } },
		field: (f) => (f === S.nrStateField ? holder.value : null),
	};
	const cm = {
		state,
		dom: {
			ownerDocument: fakeDoc,
			isConnected: true,
			style: { setProperty() {} },
			classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
		},
		dispatch(tr) {
			// CM6 允许 effects 传单个 StateEffect 或数组，这里统一成数组
			const effects = tr && tr.effects ? (Array.isArray(tr.effects) ? tr.effects : [tr.effects]) : [];
			holder.value = fieldSpec.update(holder.value, {
				docChanged: false,
				effects,
				state,
				startState: state,
			});
		},
		focus() {},
		coordsAtPos: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
		scrollDOM: {
			scrollTop: 0,
			addEventListener() {},
			removeEventListener() {},
			getBoundingClientRect: () => ({ top: 0, bottom: 800, left: 0, right: 600, width: 600, height: 800 }),
		},
		hasFocus: true,
	};
	const holder = { value: null };
	holder.value = fieldSpec.create(state);

	const select = (from, to) => {
		state.selection.main = { from, to, head: to };
	};
	const patch = (obj) => {
		cm.dispatch({ effects: [S.nrEffectPatch.of(obj)] });
	};
	/** 模拟一次文档变更（changes 用朴素 {fromA,toA,fromB,toB}） */
	const change = (newText, changes) => {
		const nextState = makeState(newText, 0);
		holder.value = fieldSpec.update(holder.value, {
			docChanged: true,
			changes: {
				iterChanges(cb) {
					for (const c of changes) cb(c.fromA, c.toA, c.fromB, c.toB);
				},
			},
			startState: state,
			state: nextState,
			effects: [],
		});
	};

	const filePath = '350-Research/1-Literature/Lv2025-RAG_WM.md';
	const view = {
		editor: { cm },
		file: { path: filePath, basename: 'Lv2025-RAG_WM' },
		contentEl: null,
		containerEl: null,
		getViewType: () => 'markdown',
		getMode: () => 'source',
		__nrActionEl: null,
	};
	const leaf = { view };
	const app = {
		workspace: {
			getLeavesOfType: () => [leaf],
			iterateAllLeaves: (cb) => cb(leaf),
			getActiveViewOfType: () => view,
			on: () => ({}),
			onLayoutReady: (cb) => cb(),
			containerEl: { ownerDocument: fakeDoc },
		},
		vault: {
			adapter: {
				exists: async () => false,
				read: async () => '',
				write: async () => {},
				mkdir: async () => {},
				remove: async () => {},
			},
			on: () => ({}),
		},
	};

	const plugin = Object.create(PluginClass.prototype);
	plugin.app = app;
	plugin.settings = {
		statuses: S.NR_DEFAULT_STATUSES.map((x) => Object.assign({}, x)),
		autoIssueOnNote: true,
		dimOpacity: 0.48,
		hoverDelay: 120,
	};
	plugin.cmViews = new WeakMap();
	plugin.cmViews.set(cm, view);
	plugin.cmBindings = new WeakMap();
	plugin.lastClear = null;
	plugin._capTimer = null;
	plugin.store = {
		cache: new Map(),
		timers: new Map(),
		loaded: new Set([filePath]),
		isLoaded: (p) => plugin.store.loaded.has(p),
		isFailed: () => false,
		get: () => null,
		emptyData: (p) => ({
			schemaVersion: 1,
			filePath: p,
			reviewEnabled: false,
			dimConfirmed: false,
			updatedAt: 0,
			blockMarks: [],
			inlineMarks: [],
		}),
		load: async (p) => plugin.store.emptyData(p),
		scheduleSave() {},
		flush: async () => {},
		saveNow: async () => {},
		remove: async () => {},
	};

	return { plugin, cm, view, select, patch, change, get value() { return holder.value; } };
}

async function runPluginTests() {
	await checkAsync('handleGutterClick(EditorView) 能真正落标（不再静默早退）', async () => {
		const h = makePluginHarness(text, 0, 0);
		const target = h.value.nodes.find((n) => n.rawHeadLine.includes('Prior Watermark Lineages'));
		h.plugin.handleGutterClick(h.cm, target.index);
		await tick();
		const v = h.cm.state.field(S.nrStateField);
		assert(v.marks.length === 1, `未写入标记：${v.marks.length}`);
		assert(v.marks[0].statusId === 'confirmed', `状态不对：${v.marks[0].statusId}`);
		assert(v.marks[0]._nodeIndex === target.index, '锚到了别的块');
		assert(v.enabled === true, '打标应自动开启审阅');
	});

	await checkAsync('applyInlineStyle(EditorView) 能写入划词标记', async () => {
		const needle = 'the weakest verification cell is TREC-COVID';
		const at = text.indexOf(needle);
		const h = makePluginHarness(text, at, at + needle.length);
		await h.plugin.applyInlineStyle(h.cm, 'underline', '#3b82f6');
		const v = h.cm.state.field(S.nrStateField);
		assert(v.inlineMarks.length === 1, `未写入划词：${v.inlineMarks.length}`);
		assertEq(v.inlineMarks[0].styles, ['underline'], '样式不对');
		assert(v.inlineMarks[0].color === '#3b82f6', '颜色不对');
		assert(v.inlineMarks[0].selectedText === needle, '选区文本不对');
	});

	await checkAsync('同款同色再点一次 = 取消该划词标记', async () => {
		const needle = 'the weakest verification cell is TREC-COVID';
		const at = text.indexOf(needle);
		const h = makePluginHarness(text, at, at + needle.length);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		const v = h.cm.state.field(S.nrStateField);
		assert(v.inlineMarks.length === 0, `应已取消，实际剩 ${v.inlineMarks.length}`);
	});

	await checkAsync('只换色时保留原样式', async () => {
		const needle = 'the weakest verification cell is TREC-COVID';
		const at = text.indexOf(needle);
		const h = makePluginHarness(text, at, at + needle.length);
		await h.plugin.applyInlineStyle(h.cm, 'strikethrough', '#f59e0b');
		await h.plugin.applyInlineStyle(h.cm, null, '#ef4444');
		const v = h.cm.state.field(S.nrStateField);
		assert(v.inlineMarks.length === 1, '标记数量异常');
		assertEq(v.inlineMarks[0].styles, ['strikethrough'], `样式被改掉了：${JSON.stringify(v.inlineMarks[0].styles)}`);
		assert(v.inlineMarks[0].color === '#ef4444', '颜色未更新');
	});

	await checkAsync('setBlockStatus 传入 EditorView 也可用（快捷路径回归）', async () => {
		const h = makePluginHarness(text, 0, 0);
		const target = nodeByHead(h.value.nodes, 'Red-Green List & WARD');
		await h.plugin.setBlockStatus(h.cm, target.index, 'issue');
		const v = h.cm.state.field(S.nrStateField);
		assert(v.marks.length === 1 && v.marks[0].statusId === 'issue', '未落标');
	});

	await checkAsync('resolveMarkdownView 双向可用', async () => {
		const h = makePluginHarness(text, 0, 0);
		assert(h.plugin.resolveMarkdownView(h.cm) === h.view, 'EditorView 未解析出 MarkdownView');
		assert(h.plugin.resolveMarkdownView(h.view) === h.view, 'MarkdownView 未原样返回');
		assert(h.plugin.resolveMarkdownView(null) === null, 'null 应返回 null');
	});

	/* ---------------- 多样式叠加 / 单项取消 / 橡皮擦 ---------------- */

	const NEEDLE_A = 'the weakest verification cell is TREC-COVID';
	const NEEDLE_B = 'Binomial Verification';

	await checkAsync('多样式叠加：highlight + underline 共存于同一条标记', async () => {
		const at = text.indexOf(NEEDLE_A);
		const h = makePluginHarness(text, at, at + NEEDLE_A.length);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		await h.plugin.applyInlineStyle(h.cm, 'underline', '#f59e0b', { toggle: true });
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 1, '应只有一条标记');
		assertEq(v.inlineMarks[0].styles, ['highlight', 'underline']);
	});

	await checkAsync('再点已激活样式只移除该项，其余样式保留', async () => {
		const at = text.indexOf(NEEDLE_A);
		const h = makePluginHarness(text, at, at + NEEDLE_A.length);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		await h.plugin.applyInlineStyle(h.cm, 'underline', '#f59e0b', { toggle: true });
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 1, '标记不该被删');
		assertEq(v.inlineMarks[0].styles, ['underline']);
	});

	await checkAsync('样式清空且无批注 → 整条标记自动删除', async () => {
		const at = text.indexOf(NEEDLE_A);
		const h = makePluginHarness(text, at, at + NEEDLE_A.length);
		await h.plugin.applyInlineStyle(h.cm, 'bold', '#f59e0b', { toggle: true });
		await h.plugin.applyInlineStyle(h.cm, 'bold', '#f59e0b', { toggle: true });
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 0);
	});

	await checkAsync('有批注时清空样式只留批注，不删标记', async () => {
		const at = text.indexOf(NEEDLE_A);
		const h = makePluginHarness(text, at, at + NEEDLE_A.length);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		let v = h.cm.state.field(S.nrStateField);
		const id = v.inlineMarks[0].id;
		await h.plugin.setInlineComment(h.cm, id, '核对原文');
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 1, '带批注的标记不应被删');
		assertEq(v.inlineMarks[0].styles, []);
		assertEq(v.inlineMarks[0].comment, '核对原文');
	});

	await checkAsync('橡皮擦：无批注直接删、有批注先清样式、再擦彻底删', async () => {
		const atA = text.indexOf(NEEDLE_A);
		const atB = text.indexOf(NEEDLE_B);
		const h = makePluginHarness(text, atA, atA + NEEDLE_A.length);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		h.select(atB, atB + NEEDLE_B.length);
		await h.plugin.applyInlineStyle(h.cm, 'underline', '#3b82f6', { toggle: true });
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 2, '应有两条标记');
		const withComment = v.inlineMarks.find((m) => m._from === atB);
		await h.plugin.setInlineComment(h.cm, withComment.id, '这条要留批注');

		// 一次擦掉两个区间（注意 atB 在文档中位于 atA 之前，取真正的包围区间）
		const lo = Math.min(atA, atB);
		const hi = Math.max(atA + NEEDLE_A.length, atB + NEEDLE_B.length);
		await h.plugin.clearInlineMarksInRange(h.cm, lo, hi);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 1, '无批注的应被删除');
		assertEq(v.inlineMarks[0].styles, [], '有批注的应清空样式');
		assertEq(v.inlineMarks[0].comment, '这条要留批注');

		// 再擦一次 → 纯批注也移除
		await h.plugin.clearInlineMarksInRange(h.cm, atB, atB + NEEDLE_B.length);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 0);
	});

	/* ---------------- 待办口径 ---------------- */

	await checkAsync('纯高亮不进待处理队列，带文字批注才进', async () => {
		const at = text.indexOf(NEEDLE_A);
		const h = makePluginHarness(text, at, at + NEEDLE_A.length);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b', { toggle: true });
		let v = h.cm.state.field(S.nrStateField);
		assertEq(S.nrCollectTodoItems(v).length, 0, '纯高亮不应进待办');

		const id = v.inlineMarks[0].id;
		await h.plugin.setInlineComment(h.cm, id, '核对原文 §5.2');
		v = h.cm.state.field(S.nrStateField);
		const items = S.nrCollectTodoItems(v);
		assertEq(items.length, 1);
		assertEq(items[0].kind, 'inline');

		// 标记为已解决 → 退出待办
		await h.plugin.toggleInlineResolved(h.cm, id);
		v = h.cm.state.field(S.nrStateField);
		assertEq(S.nrCollectTodoItems(v).length, 0, '已解决批注不应留在待办');
	});

	/* ---------------- 已解决 / 未解决双向 + rev ---------------- */

	await checkAsync('段落「已解决 / 撤回未解决」原子切换且 rev 自增', async () => {
		const h = makePluginHarness(text, 0, 0);
		const target = nodeByHead(h.value.nodes, 'Red-Green List & WARD');
		await h.plugin.setBlockStatus(h.cm, target.index, 'issue');
		let v = h.cm.state.field(S.nrStateField);
		const rev0 = v.rev;
		assert(v.marks[0].statusId === 'issue', '前置状态不对');

		await h.plugin.toggleBlockActionResolved(h.cm, target.index);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks[0].resolved, true, '应标为已解决');
		assertEq(v.marks[0].statusId, 'confirmed', '状态应切到 confirmed');
		assert(v.rev > rev0, `rev 未自增：${rev0} → ${v.rev}`);

		await h.plugin.toggleBlockActionResolved(h.cm, target.index);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks[0].resolved, false, '应撤回未解决');
		assertEq(v.marks[0].statusId, 'issue', '状态应切回 issue');
	});

	await checkAsync('继承态条目也能一键解决（自动落显式标记）', async () => {
		const h = makePluginHarness(text, 0, 0);
		const heading = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');
		const child = h.value.nodes.find((n) => n.parentIndex === heading.index && n.type === 'list-item');
		await h.plugin.setBlockStatus(h.cm, heading.index, 'issue');
		let v = h.cm.state.field(S.nrStateField);
		assert(v.effective[child.index].statusId === 'issue', '前置：子项应继承 issue');

		await h.plugin.toggleBlockActionResolved(h.cm, child.index);
		v = h.cm.state.field(S.nrStateField);
		const childMark = v.marks.find((m) => m._nodeIndex === child.index);
		assert(childMark, '应自动创建显式标记');
		assertEq(childMark.resolved, true);
		assertEq(v.effective[child.index].statusId, 'confirmed', '子项应局部覆盖为 confirmed');
	});

	/* ---------------- 设置默认值与迁移 ---------------- */

	await checkAsync('「弱化已读」默认不透明度为 0.6，旧默认值 0.48 会迁移，且 rev<2 的旧默认绿迁移为 #4d9a78', async () => {
		const p = Object.create(PluginClass.prototype);
		p.loadData = async () => ({});
		await p.loadSettings();
		assertEq(p.settings.dimOpacity, 0.6, '空设置应为 0.6');
		assertEq(p.settings.gutterGap, 4, '圆点间距默认 4px');
		assertEq(p.settings.barGap, 4, '竖线与正文间距默认 4px');
		assertEq(p.settings.gutterPosition, 'left-of-numbers', '圆点默认在行号左侧');
		assertEq(p.settings.statuses[0].color, '#4d9a78', '默认确认绿应为低饱和 #4d9a78');

		const legacy = Object.create(PluginClass.prototype);
		legacy.loadData = async () => ({ dimOpacity: 0.48, statuses: [] });
		await legacy.loadSettings();
		assertEq(legacy.settings.dimOpacity, 0.6, '旧默认值应迁移到 0.6');
		assertEq(legacy.settings.rev, 2, '迁移后应打上 rev 2');

		const oldGreen = Object.create(PluginClass.prototype);
		oldGreen.loadData = async () => ({
			rev: 1,
			statuses: [{ id: 'confirmed', label: 'Confirmed', color: '#10b981', icon: 'check', countsAsDone: true }],
		});
		await oldGreen.loadSettings();
		assertEq(oldGreen.settings.statuses[0].color, '#4d9a78', 'rev<2 的旧默认绿应迁移到 #4d9a78');
		assertEq(oldGreen.settings.rev, 2);

		const customGreen = Object.create(PluginClass.prototype);
		customGreen.loadData = async () => ({
			rev: 2,
			statuses: [{ id: 'confirmed', label: 'Confirmed', color: '#10b981', icon: 'check', countsAsDone: true }],
		});
		await customGreen.loadSettings();
		assertEq(customGreen.settings.statuses[0].color, '#10b981', 'rev>=2 用户主动选择的 #10b981 不应被覆盖');

		const tuned = Object.create(PluginClass.prototype);
		tuned.loadData = async () => ({ dimOpacity: 0.48, rev: 1, statuses: [] });
		await tuned.loadSettings();
		assertEq(tuned.settings.dimOpacity, 0.48, '已迁移过的用户自定义值不应被改动');
	});

	/* ---------------- 设置默认值与迁移 ---------------- */

	await checkAsync('「弱化已读」默认不透明度为 0.6，旧默认值 0.48 会迁移（重复校验）', async () => {
		const p = Object.create(PluginClass.prototype);
		p.loadData = async () => ({});
		await p.loadSettings();
		assertEq(p.settings.dimOpacity, 0.6, '空设置应为 0.6');
		assertEq(p.settings.gutterGap, 4, '圆点间距默认 4px');
		assertEq(p.settings.barGap, 4, '竖线与正文间距默认 4px');
		assertEq(p.settings.gutterPosition, 'left-of-numbers', '圆点默认在行号左侧');

		const legacy = Object.create(PluginClass.prototype);
		legacy.loadData = async () => ({ dimOpacity: 0.48, statuses: [] });
		await legacy.loadSettings();
		assertEq(legacy.settings.dimOpacity, 0.6, '旧默认值应迁移到 0.6');
		assertEq(legacy.settings.rev, 2, '迁移后应打上 rev 2');

		const tuned = Object.create(PluginClass.prototype);
		tuned.loadData = async () => ({ dimOpacity: 0.48, rev: 1, statuses: [] });
		await tuned.loadSettings();
		assertEq(tuned.settings.dimOpacity, 0.48, '已迁移过的用户自定义值不应被改动');
	});

	/* ---------------- 快捷键展示 ---------------- */

	/* ---------------- 外部 AI 改写：标记与划词不能丢 ---------------- */

	await checkAsync('外部 AI 单条大范围改写中段：未改动段落的标记与划词全部保留', async () => {
		const h = makePluginHarness(text, 0, 0);
		const sc = makeExternalRewrite(h);
		const statuses = ['confirmed', 'pending', 'issue'];
		const marks = sc.picked.map((n, i) => markFromNode(n, statuses[i], `bm_ext_${i}`));
		const inlineMark = {
			id: 'im_ext',
			styles: ['highlight'],
			color: '#f59e0b',
			comment: '',
			resolved: false,
			startLine: 0,
			startChar: 0,
			endLine: 0,
			endChar: 0,
			selectedText: sc.src,
			contextBefore: '',
			contextAfter: '',
			headingPath: [],
			occurrenceIndex: 0,
		};

		h.patch({ enabled: true, marks, inlineMarks: [inlineMark] });
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.length, 3, '前置：标记未落库');
		assertEq(v.inlineMarks.length, 1, '前置：划词未落库');

		// 单条大范围替换：模拟 Obsidian 把外部改动的整段 diff 推给编辑器
		h.change(sc.body, [
			{
				fromA: sc.oldStart,
				toA: sc.oldStart + sc.oldLen,
				fromB: sc.oldStart,
				toB: sc.oldStart + sc.newLen,
			},
		]);

		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.length, 3, `标记丢失：${v.marks.length}/3`);
		sc.picked.forEach((node, i) => {
			const m = v.marks.find((x) => x.id === `bm_ext_${i}`);
			assert(m, `bm_ext_${i} 被删除`);
			assertEq(m.isOrphaned, false, `bm_ext_${i} 变成孤立`);
			assertEq(m.statusId, statuses[i], `bm_ext_${i} 状态被改`);
			assertEq(v.nodes[m._nodeIndex].textHash, node.textHash, `bm_ext_${i} 锚到了别的段落`);
		});
		assertEq(v.inlineMarks.length, 1, '划词被删除');
		assertEq(v.inlineMarks[0].isOrphaned, false, '划词变成孤立');
		assertEq(v.inlineMarks[0].selectedText, sc.src);
		assertEq(sc.body.slice(v.inlineMarks[0]._from, v.inlineMarks[0]._to), sc.src);
	});

	await checkAsync('外部 AI 多处改写（≥3 处、跨大半篇）走整体重锚定，标记仍全部保留', async () => {
		const h = makePluginHarness(text, 0, 0);
		const sc = makeExternalRewrite(h);
		const statuses = ['confirmed', 'pending', 'issue'];
		const marks = sc.picked.map((n, i) => markFromNode(n, statuses[i], `bm_ext_${i}`));
		const inlineMark = {
			id: 'im_ext2',
			styles: ['underline'],
			color: '#3b82f6',
			comment: '',
			resolved: false,
			startLine: 0,
			startChar: 0,
			endLine: 0,
			endChar: 0,
			selectedText: sc.src,
			contextBefore: '',
			contextAfter: '',
			headingPath: [],
			occurrenceIndex: 0,
		};
		h.patch({ enabled: true, marks, inlineMarks: [inlineMark] });

		const header = '<!-- 外部工具同步 -->\n';
		const footer = '\n<!-- 外部工具同步结束 -->';
		const newText = header + sc.body + footer;
		const bodyStart = header.length;
		const changes = [
			{ fromA: 0, toA: 0, fromB: 0, toB: header.length },
			{
				fromA: sc.oldStart,
				toA: sc.oldStart + sc.oldLen,
				fromB: bodyStart + sc.oldStart,
				toB: bodyStart + sc.oldStart + sc.newLen,
			},
			{
				fromA: text.length,
				toA: text.length,
				fromB: newText.length - footer.length,
				toB: newText.length,
			},
		];
		h.change(newText, changes);

		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.length, 3, `标记丢失：${v.marks.length}/3`);
		sc.picked.forEach((node, i) => {
			const m = v.marks.find((x) => x.id === `bm_ext_${i}`);
			assert(m, `bm_ext_${i} 被删除`);
			assertEq(m.isOrphaned, false, `bm_ext_${i} 变成孤立`);
			assertEq(v.nodes[m._nodeIndex].textHash, node.textHash, `bm_ext_${i} 锚到了别的段落`);
		});
		assertEq(v.inlineMarks.length, 1, '划词被删除');
		assertEq(v.inlineMarks[0].isOrphaned, false, '划词变成孤立');
		assertEq(newText.slice(v.inlineMarks[0]._from, v.inlineMarks[0]._to), sc.src);
	});

	await checkAsync('单段被外部 AI 原地重写（行号未变）仍保留标记', async () => {
		const doc = [
			'# 标题',
			'',
			'## 小节',
			'',
			'- 原句：量子纠缠与超导约瑟夫森结的相位演化',
			'',
			'- 另一段：烘焙面包需要控制面团发酵温度',
		].join('\n');
		const h = makePluginHarness(doc, 0, 0);
		const target = nodeByHead(h.value.nodes, '量子纠缠');
		h.patch({ enabled: true, marks: [markFromNode(target, 'issue', 'bm_rw')] });

		const lines = doc.split('\n');
		const newLine = '- 改写后：完全不同的另一句话，用来模拟外部工具整行重写';
		const newText = lines
			.slice(0, target.startLine)
			.concat([newLine], lines.slice(target.endLine + 1))
			.join('\n');
		h.change(newText, [
			{ fromA: target.from, toA: target.to, fromB: target.from, toB: target.from + newLine.length },
		]);

		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.length, 1, '标记被删除');
		assertEq(v.marks[0].isOrphaned, false, '同段重写不应转孤立');
		assertEq(v.nodes[v.marks[0]._nodeIndex].startLine, target.startLine, '应仍在原来那段');
	});

	await checkAsync('外部改写删掉整段：该段无备注标记被清理，其余标记保留', async () => {
		const doc = [
			'# 标题',
			'',
			'## 小节',
			'',
			'- 量子纠缠与超导约瑟夫森结的相位演化实验记录',
			'',
			'- 烘焙面包需要控制面团发酵温度与湿度',
			'',
			'- 第三段：城市轨道交通的客流调度算法',
		].join('\n');
		const h = makePluginHarness(doc, 0, 0);
		const gone = nodeByHead(h.value.nodes, '量子纠缠');
		const keep = nodeByHead(h.value.nodes, '烘焙面包');
		h.patch({
			enabled: true,
			marks: [markFromNode(gone, 'issue', 'bm_gone'), markFromNode(keep, 'confirmed', 'bm_keep')],
		});

		const lines = doc.split('\n');
		const newText = lines.filter((_, i) => i !== gone.startLine).join('\n');
		h.change(newText, [{ fromA: gone.from, toA: gone.to + 1, fromB: gone.from, toB: gone.from }]);

		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.some((m) => m.id === 'bm_gone'), false, '无备注的孤立标记应被清理');
		assertEq(v.marks.length, 1, '其余标记不应被牵连');
		assertEq(v.marks[0].id, 'bm_keep');
		assertEq(v.marks[0].isOrphaned, false, '其余标记不应转孤立');
	});

	/* ---------------- v1.3：批量落标 / 自动标记 / 备份 / 滚动 ---------------- */

	await checkAsync('一键把剩余未标记段落标为完成：继承落标，不覆盖问题段', async () => {
		const h = makePluginHarness(text, 0, 0);
		const issueNode = nodeByHead(h.value.nodes, 'Red-Green List & WARD');
		await h.plugin.setBlockStatus(h.cm, issueNode.index, 'issue');
		let v = h.cm.state.field(S.nrStateField);
		assert(v.progress.unmarked > 100, `前置：未标记块太少（${v.progress.unmarked}）`);

		await h.plugin.markRemainingAsDone(h.cm);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.progress.unmarked, 0, '应全部落标');
		assertEq(v.marks.filter((m) => m.statusId === 'issue').length, 1, '问题标记应保留');
		assertEq(v.effective[issueNode.index].statusId, 'issue', '问题段状态被改');
		assert(v.marks.length < 30, `落标过多：${v.marks.length} 条`);
	});

	await checkAsync('一键落标会清掉显式「未标记」覆盖', async () => {
		const h = makePluginHarness(text, 0, 0);
		const heading = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');
		const child = h.value.nodes.find((n) => n.parentIndex === heading.index && n.type === 'list-item');
		await h.plugin.setBlockStatus(h.cm, heading.index, 'confirmed');
		await h.plugin.setBlockStatus(h.cm, child.index, S.NR_UNMARKED);
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[child.index].statusId, null, '前置：应为未标记');

		await h.plugin.markRemainingAsDone(h.cm);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.progress.unmarked, 0);
		assertEq(v.marks.some((m) => m.statusId === S.NR_UNMARKED), false, '显式未标记应被清除');
	});

	await checkAsync('随阅读自动标记：停留满 1.5 秒才落标，并跳过手动取消的块', async () => {
		const h = makePluginHarness(text, 0, 0);
		// 先完成首次读盘（loadInto 会用磁盘数据重置 autoMark），再打开开关
		await h.plugin.ensureReady(h.view);
		h.patch({ enabled: true, autoMark: true });
		const nodeA = nodeByHead(h.value.nodes, 'Prior Paradigm & Assumptions');
		const nodeB = nodeByHead(h.value.nodes, 'Text Watermarks');
		await h.plugin.setBlockStatus(h.cm, nodeB.index, S.NR_UNMARKED);
		h.plugin.collectVisibleBlocks = () => [nodeA.index, nodeB.index];

		h.plugin.autoMarkTick(h.view, 1000);
		h.plugin.autoMarkTick(h.view, 2200);
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.some((m) => m._nodeIndex === nodeA.index && m.statusId === 'confirmed'), false, '不足 1.5 秒不应落标');

		h.plugin.autoMarkTick(h.view, 2600);
		v = h.cm.state.field(S.nrStateField);
		const marked = v.marks.find((m) => m._nodeIndex === nodeA.index);
		assert(marked, '达标块应落标');
		assertEq(marked.statusId, 'confirmed');
		assertEq(
			v.marks.some((m) => m._nodeIndex === nodeB.index && m.statusId === 'confirmed'),
			false,
			'手动取消的块不应被自动标记'
		);
		h.plugin.stopAutoMarkTimer(h.view);
	});

	await checkAsync('「随阅读自动标记」写入单篇数据', async () => {
		const h = makePluginHarness(text, 0, 0);
		await h.plugin.toggleAutoMark(h.cm);
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.autoMark, true, '状态未切换');
		const data = h.plugin.store.cache.get(h.view.file.path);
		assert(data, '未写入缓存');
		assertEq(data.autoMarkOnScroll, true, 'autoMarkOnScroll 未持久化');
	});

	await checkAsync('外部改写缩水：写入 .bak.json，可从备份恢复', async () => {
		const h = makePluginHarness(text, 0, 0);
		const files = {};
		const store = new S.NrReviewStore({ app: { vault: { adapter: makeMemAdapter(files) } } });
		h.plugin.store = store;
		h.plugin.showRestoreNotice = () => {};

		const path = h.view.file.path;
		const heading = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');
		store.cache.set(path, {
			schemaVersion: 1,
			filePath: path,
			reviewEnabled: true,
			dimConfirmed: false,
			autoMarkOnScroll: false,
			updatedAt: 1,
			blockMarks: [markFromNode(heading, 'confirmed', 'bm_bak')],
			inlineMarks: [],
		});
		store.loaded.add(path);
		await store.saveNow(path);

		h.plugin.backupBeforeOverwrite(path, { lost: 2 });
		await tick();
		const bakPath = store.pathForBackup(path);
		assert(bakPath in files, '未生成 .bak.json');
		assertEq(JSON.parse(files[bakPath]).blockMarks.length, 1, '备份内容不对');

		// 主数据被覆盖后，从备份恢复
		store.cache.set(path, store.emptyData(path));
		await store.saveNow(path);
		await h.plugin.restoreBackup(h.view);
		const restored = store.get(path);
		assert(restored, '恢复后缓存为空');
		assertEq(restored.blockMarks.length, 1, '未恢复标记');
		assertEq(restored.reviewEnabled, true);

		await store.remove(path);
		assert(!(bakPath in files), '删除笔记时应清理备份');
	});

	await checkAsync('外部改写丢标记时自动落备份（端到端）', async () => {
		const doc = [
			'# 标题',
			'',
			'## 小节',
			'',
			'- 段落一：量子纠缠与超导约瑟夫森结的相位演化实验记录',
			'',
			'- 段落二：烘焙面包需要控制面团发酵温度与湿度',
			'',
			'- 段落三：城市轨道交通的客流调度算法',
		].join('\n');
		const h = makePluginHarness(doc, 0, 0);
		const files = {};
		const store = new S.NrReviewStore({ app: { vault: { adapter: makeMemAdapter(files) } } });
		h.plugin.store = store;
		h.plugin.showRestoreNotice = () => {};

		await h.plugin.ensureReady(h.view);
		const path = h.view.file.path;
		const marks = ['量子纠缠', '烘焙面包', '轨道交通'].map((needle, i) =>
			markFromNode(nodeByHead(h.value.nodes, needle), 'confirmed', `bm_e2e_${i}`)
		);
		h.patch({ enabled: true, marks });
		h.plugin.persistView(h.view);
		await store.flush(path);
		assertEq(store.get(path).blockMarks.length, 3, '前置：应有 3 条');

		// 外部工具把整篇重写，只留下第三段
		const newDoc = ['# 标题', '', '## 小节', '', '- 段落三：城市轨道交通的客流调度算法（改写版）'].join('\n');
		h.change(newDoc, [{ fromA: 0, toA: doc.length, fromB: 0, toB: newDoc.length }]);
		const value = h.cm.state.field(S.nrStateField);
		assert(value.externalDrop && value.externalDrop.lost >= 2, '未识别出标记缩水');

		h.plugin.persistView(h.view, { fromDocChange: true });
		await tick();
		const bakPath = store.pathForBackup(path);
		assert(bakPath in files, '未生成备份');
		assertEq(JSON.parse(files[bakPath]).blockMarks.length, 3, '备份应是改写前的 3 条');
	});

	await checkAsync('外部改写后找不到对应块时回退到原 scrollTop', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.cm.scrollDOM.scrollTop = 0;
		h.view.__nrAnchor = { line: 12, hash: 'deadbeef', scrollTop: 321 };
		h.plugin.restoreScroll(h.view, { nodes: [] });
		await tick();
		assertEq(h.cm.scrollDOM.scrollTop, 321);
	});

	/* ---------------- v1.3.1：同一文件多视图写盘守卫 ---------------- */

	await checkAsync('多视图：非聚焦视图在文档变更时不写盘，避免覆盖聚焦视图', async () => {
		const h = makePluginHarness(text, 0, 0);
		const path = h.view.file.path;
		// 视图必须先绑定文件，否则会被「未加载不写盘」的守卫拦下
		h.patch({ key: path });
		let saves = 0;
		h.plugin.store.scheduleSave = () => {
			saves += 1;
		};

		const focusedSibling = {
			view: { file: { path }, editor: { cm: { hasFocus: true } } },
		};
		h.plugin.app.workspace.getLeavesOfType = () => [{ view: h.view }, focusedSibling];

		h.cm.hasFocus = false;
		assertEq(h.plugin.hasFocusedSibling(path, h.cm), true, '应识别到聚焦的兄弟视图');
		h.plugin.persistView(h.view, { fromDocChange: true });
		assertEq(saves, 0, '非聚焦视图不应写盘');

		// 聚焦时照常写（兄弟视图失焦）
		focusedSibling.view.editor.cm.hasFocus = false;
		h.cm.hasFocus = true;
		assertEq(h.plugin.hasFocusedSibling(path, h.cm), false);
		h.plugin.persistView(h.view, { fromDocChange: true });
		assertEq(saves, 1, '聚焦视图应正常写盘');

		// 用户主动操作（非文档变更）不受守卫影响
		h.cm.hasFocus = false;
		h.plugin.persistView(h.view);
		assertEq(saves, 2, '主动操作应写盘');
	});

	await checkAsync('编辑器还没装上扩展时读盘会重试，最终恢复标记', async () => {
		const h = makePluginHarness(text, 0, 0);
		const path = h.view.file.path;
		const target = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');
		h.plugin.store.load = async (p) => ({
			schemaVersion: 1,
			filePath: p,
			reviewEnabled: true,
			dimConfirmed: false,
			autoMarkOnScroll: false,
			updatedAt: 1,
			blockMarks: [markFromNode(target, 'confirmed', 'bm_retry')],
			inlineMarks: [],
		});

		// 第一次 dispatch 被丢弃：模拟插件重载时扩展尚未装回编辑器
		let drops = 1;
		const origDispatch = h.cm.dispatch;
		h.cm.dispatch = (tr) => {
			if (drops > 0) {
				drops -= 1;
				return;
			}
			origDispatch(tr);
		};

		await h.plugin.ensureReady(h.view);
		assertEq(h.cm.state.field(S.nrStateField).key, null, '前置：第一次 patch 应被丢弃');

		await new Promise((r) => setTimeout(r, 260));
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.key, path, '重试后应完成绑定');
		assertEq(v.marks.length, 1, '重试后应恢复标记');
		assertEq(v.enabled, true, '重试后应恢复开启态');
	});

	await checkAsync('编辑器状态被重建时不写空状态，ensureReady 会重新读盘', async () => {
		const h = makePluginHarness(text, 0, 0);
		await h.plugin.ensureReady(h.view);
		assertEq(h.cm.state.field(S.nrStateField).key, h.view.file.path, '前置：应已绑定');

		// 模拟 Obsidian 重建 EditorState：StateField 重新 create 成空值
		h.patch({ key: null, marks: [], inlineMarks: [] });
		let saves = 0;
		h.plugin.store.scheduleSave = () => {
			saves += 1;
		};
		h.plugin.persistView(h.view);
		assertEq(saves, 0, '未绑定的状态不应写盘');

		await h.plugin.ensureReady(h.view);
		assertEq(h.cm.state.field(S.nrStateField).key, h.view.file.path, '应重新绑定');
	});

	await checkAsync('多视图：写盘后把标记同步给其它视图', async () => {
		const h = makePluginHarness(text, 0, 0);
		const h2 = makePluginHarness(text, 0, 0);
		const path = h.view.file.path;
		const target = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');

		h.plugin.store.cache.set(path, {
			schemaVersion: 1,
			filePath: path,
			reviewEnabled: true,
			dimConfirmed: false,
			autoMarkOnScroll: false,
			updatedAt: 1,
			blockMarks: [markFromNode(target, 'confirmed', 'bm_sync')],
			inlineMarks: [],
		});
		h.plugin.store.loaded.add(path);
		h.plugin.store.get = (p) => h.plugin.store.cache.get(p) || null;
		h.plugin.app.workspace.getLeavesOfType = () => [{ view: h.view }, { view: h2.view }];

		h.plugin.syncSiblingViews(path, h.cm);
		const v2 = h2.cm.state.field(S.nrStateField);
		assertEq(v2.marks.length, 1, '兄弟视图未收到标记');
		assertEq(v2.marks[0].id, 'bm_sync');
		assertEq(v2.enabled, true, '兄弟视图未同步开启态');
	});

	/* ---------------- 存储层：未加载绝不写盘 ---------------- */

	await checkAsync('未从磁盘读完时 saveNow 不写盘（防止空状态覆盖）', async () => {
		const store = new S.NrReviewStore({ app: { vault: { adapter: null } } });
		const file = store.pathFor('a.md');
		const stored = {
			schemaVersion: 1,
			filePath: 'a.md',
			reviewEnabled: true,
			dimConfirmed: false,
			updatedAt: 1,
			blockMarks: [{ id: 'bm_1', statusId: 'confirmed', note: '', startLine: 3 }],
			inlineMarks: [],
		};
		const files = {};
		files[file] = JSON.stringify(stored);
		const adapter = {
			async exists(p) {
				return Object.prototype.hasOwnProperty.call(files, p);
			},
			async read(p) {
				if (!(p in files)) throw new Error('ENOENT');
				return files[p];
			},
			async write(p, d) {
				files[p] = d;
			},
			async remove(p) {
				delete files[p];
			},
			async mkdir() {},
		};
		store.app.vault.adapter = adapter;

		assertEq(store.isLoaded('a.md'), false, '初始应为未加载');
		// 模拟 persistView 之前把空对象塞进缓存
		store.cache.set('a.md', store.emptyData('a.md'));
		await store.saveNow('a.md');
		assert(file in files, '未加载时不应写盘/删文件');
		assert(JSON.parse(files[file]).blockMarks.length === 1, '磁盘数据被抹掉了');
	});

	await checkAsync('加载后写入正常，清空后删除文件', async () => {
		const store = new S.NrReviewStore({ app: { vault: { adapter: null } } });
		const file = store.pathFor('b.md');
		const files = {};
		files[file] = JSON.stringify({
			schemaVersion: 1,
			filePath: 'b.md',
			reviewEnabled: true,
			dimConfirmed: false,
			updatedAt: 1,
			blockMarks: [{ id: 'bm_1', statusId: 'confirmed', note: '', startLine: 3 }],
			inlineMarks: [],
		});
		const adapter = {
			async exists(p) {
				return Object.prototype.hasOwnProperty.call(files, p);
			},
			async read(p) {
				if (!(p in files)) throw new Error('ENOENT');
				return files[p];
			},
			async write(p, d) {
				files[p] = d;
			},
			async remove(p) {
				delete files[p];
			},
			async mkdir() {},
		};
		store.app.vault.adapter = adapter;
		const data = await store.load('b.md');
		assertEq(store.isLoaded('b.md'), true, '加载后应标记为已加载');
		assertEq(data.blockMarks.length, 1, '应读到磁盘标记');

		// 并发加载只读一次，返回同一份对象
		const again = await store.load('b.md');
		assert(again === data, '重复 load 应命中缓存');

		// 合法清空 → 删文件
		data.blockMarks = [];
		data.reviewEnabled = false;
		await store.saveNow('b.md');
		assert(!(file in files), '空数据应删除 JSON');
	});

	await checkAsync('读取失败时停写，不用空数据覆盖磁盘', async () => {
		const store = new S.NrReviewStore({ app: { vault: { adapter: null } } });
		const file = store.pathFor('c.md');
		const files = {};
		files[file] = '{ 这不是合法 JSON';
		const adapter = {
			async exists(p) {
				return Object.prototype.hasOwnProperty.call(files, p);
			},
			async read(p) {
				return files[p];
			},
			async write(p, d) {
				files[p] = d;
			},
			async remove(p) {
				delete files[p];
			},
			async mkdir() {},
		};
		store.app.vault.adapter = adapter;
		const origError = console.error;
		console.error = () => {};
		let data;
		try {
			data = await store.load('c.md');
		} finally {
			console.error = origError;
		}
		assertEq(data.blockMarks.length, 0, '失败时返回空数据');
		assertEq(store.isLoaded('c.md'), false, '失败不应标记为已加载');
		assertEq(store.isFailed('c.md'), true, '应记录失败');
		await store.saveNow('c.md');
		assert(files[file] === '{ 这不是合法 JSON', '原文件不应被覆盖');
	});

	/* ---------------- 插件重载：EditorView 不变也要重新读盘 ---------------- */

	await checkAsync('插件重载后（EditorView 未变）会重新读盘恢复标记', async () => {
		const h = makePluginHarness(text, 0, 0);
		const priorHeading = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');
		// 旧实例先绑定一次（模拟重载前）
		h.plugin.attachEditor(h.cm);
		await tick();
		assertEq(h.cm.state.field(S.nrStateField).marks.length, 0, '前置：桩件 store 为空');

		// 新实例：同一个 EditorView，全新的绑定表
		const p2 = Object.create(PluginClass.prototype);
		p2.app = h.plugin.app;
		p2.settings = h.plugin.settings;
		p2.cmViews = new WeakMap([[h.cm, h.view]]);
		p2.cmBindings = new WeakMap();
		p2.lastClear = null;
		p2.store = {
			cache: new Map(),
			timers: new Map(),
			loaded: new Set(),
			isLoaded: () => true,
			isFailed: () => false,
			get: () => null,
			emptyData: (p) => ({
				schemaVersion: 1,
				filePath: p,
				reviewEnabled: false,
				dimConfirmed: false,
				updatedAt: 0,
				blockMarks: [],
				inlineMarks: [],
			}),
			load: async (p) => ({
				schemaVersion: 1,
				filePath: p,
				reviewEnabled: true,
				dimConfirmed: false,
				updatedAt: 0,
				blockMarks: [
					{
						id: 'bm_disk',
						statusId: 'confirmed',
						note: '',
						resolved: false,
						startLine: priorHeading.startLine,
						blockType: priorHeading.type,
						headingPath: priorHeading.headingPath.slice(),
						fingerprint: '',
						textHash: '',
						isOrphaned: false,
					},
				],
				inlineMarks: [],
			}),
			scheduleSave() {},
			flush: async () => {},
			saveNow: async () => {},
			remove: async () => {},
		};

		await p2.ensureReady(h.view);
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.enabled, true, '应恢复开启态');
		assertEq(v.marks.length, 1, '应恢复磁盘上的标记');
		assertEq(v.marks[0].statusId, 'confirmed');
		assertEq(v.marks[0]._nodeIndex, priorHeading.index);
	});

	/* ---------------- v1.1：存储与重命名 ---------------- */

	function makeMemAdapter(files) {
		return {
			async exists(p) {
				return Object.prototype.hasOwnProperty.call(files, p);
			},
			async read(p) {
				if (!(p in files)) throw new Error('ENOENT');
				return files[p];
			},
			async write(p, d) {
				files[p] = d;
			},
			async remove(p) {
				delete files[p];
			},
			async mkdir() {},
			async list(p) {
				return { files: Object.keys(files).filter((f) => f.startsWith(p)), folders: [] };
			},
		};
	}

	function makeStore(files) {
		const store = new S.NrReviewStore({ app: { vault: { adapter: makeMemAdapter(files) } } });
		return store;
	}

	await checkAsync('saveNow 清空后再次 load 不返回 undefined', async () => {
		const files = {};
		const store = makeStore(files);
		const file = store.pathFor('x.md');
		files[file] = JSON.stringify({
			schemaVersion: 1,
			filePath: 'x.md',
			reviewEnabled: true,
			dimConfirmed: false,
			updatedAt: 1,
			blockMarks: [{ id: 'bm_1', statusId: 'confirmed', note: '', startLine: 3 }],
			inlineMarks: [],
		});
		const data = await store.load('x.md');
		assertEq(data.blockMarks.length, 1);

		data.blockMarks = [];
		data.reviewEnabled = false;
		await store.saveNow('x.md');
		assert(!(file in files), '空数据应删除文件');
		assertEq(store.isLoaded('x.md'), false, 'loaded 应同步清理');

		const again = await store.load('x.md');
		assert(again && typeof again === 'object', 'load 不应返回 undefined');
		assertEq(again.blockMarks.length, 0);
	});

	await checkAsync('undoLastClear 能写盘恢复（loaded 守卫不拦截）', async () => {
		const files = {};
		const plugin = Object.create(PluginClass.prototype);
		plugin.app = { vault: { adapter: makeMemAdapter(files) } };
		plugin.store = new S.NrReviewStore({ app: plugin.app });
		plugin.reloadPath = () => {};
		plugin.lastClear = {
			filePath: 'undo.md',
			reviewEnabled: true,
			dimConfirmed: false,
			blockMarks: [{ id: 'bm_u', statusId: 'confirmed', note: '', startLine: 7 }],
			inlineMarks: [],
		};
		await plugin.undoLastClear();
		const file = plugin.store.pathFor('undo.md');
		assert(file in files, '撤销后应重新写盘');
		assertEq(JSON.parse(files[file]).blockMarks.length, 1);
	});

	await checkAsync('未打开过的笔记改名时磁盘审阅文件跟随迁移', async () => {
		const files = {};
		const store = makeStore(files);
		const oldFile = store.pathFor('old.md');
		files[oldFile] = JSON.stringify({
			schemaVersion: 1,
			filePath: 'old.md',
			reviewEnabled: true,
			dimConfirmed: false,
			updatedAt: 1,
			blockMarks: [{ id: 'bm_r', statusId: 'confirmed', note: '', startLine: 2 }],
			inlineMarks: [],
		});
		assertEq(store.cache.has('old.md'), false, '前置：缓存里没有这篇');

		await store.rename('old.md', 'new.md');
		const newFile = store.pathFor('new.md');
		assert(!(oldFile in files), '旧文件应删除');
		assert(newFile in files, '新文件应写入');
		assertEq(JSON.parse(files[newFile]).filePath, 'new.md');
		assertEq(JSON.parse(files[newFile]).blockMarks.length, 1);
	});

	/* ---------------- v1.1：关闭审阅时跳过解析 ---------------- */

	await checkAsync('未开启审阅且无标记时编辑不解析，开启后重建段落树', async () => {
		const st0 = makeState(text, 0);
		const newText = '# 新开头\n\n' + text;
		const st1 = makeState(newText, 0);
		let v = fieldSpec.create(st0);

		const tr = {
			docChanged: true,
			changes: {
				iterChanges(cb) {
					cb(0, 0, 0, newText.length - text.length);
				},
			},
			startState: st0,
			state: st1,
			effects: [],
		};
		v = fieldSpec.update(v, tr);
		assertEq(v.nodesStale, true, '未开启审阅时应跳过解析');
		assertEq(v.nodes[0].rawHeadLine.includes('Elevator Pitch'), true, '应保留旧快照');

		const tr2 = {
			docChanged: false,
			effects: [S.nrEffectPatch.of({ enabled: true })],
			startState: st1,
			state: st1,
		};
		v = fieldSpec.update(v, tr2);
		assertEq(v.nodesStale, false, '开启后应重建段落树');
		assertEq(v.nodes[0].rawHeadLine, '# 新开头');
	});

	/* ---------------- v1.1：自定义状态泛化 ---------------- */

	await checkAsync('自定义非完成态进入待处理、可跳转、文案取 label', async () => {
		const h = makePluginHarness(text, 0, 0);
		S.NR_RUNTIME.plugin = h.plugin;
		h.plugin.settings.statuses.push({
			id: 'verify',
			label: '核对',
			color: '#8b5cf6',
			icon: 'search',
			countsAsDone: false,
		});
		const target = nodeByHead(h.value.nodes, 'Prior Paradigm & Assumptions');
		await h.plugin.setBlockStatus(h.cm, target.index, 'verify');

		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[target.index].statusId, 'verify');
		assertEq(v.progress.counts.verify > 0, true, '应计入自定义状态计数');
		assertEq(v.progress.actionableTotal > 0, true, '应计入待处理总数');
		assertEq(S.nrIsDoneStatus(v.statuses, 'verify'), false);

		const items = S.nrCollectTodoItems(v);
		assert(items.some((i) => i.kind === 'block' && i.nodeIndex === target.index), '自定义状态应进入待处理');

		h.plugin.jumpToNextOfKind(h.cm, 'verify');
		assertEq(v.progress.done, 0, '非完成态不计入完成数');
	});

	/* ---------------- v1.1：触屏交互 ---------------- */

	await checkAsync('触屏长按圆点 380ms 展开操作条', async () => {
		const h = makePluginHarness(text, 0, 0);
		S.NR_RUNTIME.plugin = h.plugin;
		h.patch({ enabled: true });
		const node = nodeByHead(h.value.nodes, '## Background & Motivation');
		const cmLike = {
			state: h.cm.state,
			dom: h.cm.dom,
			scrollDOM: h.cm.scrollDOM,
		};
		const marker = S.nrGutterExtension.__gutter.lineMarker(cmLike, { from: node.from });
		const el = marker.toDOM(cmLike);
		el.fire('pointerdown', { pointerType: 'touch', clientX: 10, clientY: 20 });
		await new Promise((r) => setTimeout(r, 420));
		assert(S.nrIsCapsuleOpenFor(cmLike, node.index) === true, '长按应展开操作条');
		S.nrHideBlockCapsule();
		S.NR_RUNTIME.plugin = null;
	});

	await checkAsync('橡皮擦使用点击时的最新选区', async () => {
		const atA = text.indexOf('the weakest verification cell is TREC-COVID');
		const atB = text.indexOf('Binomial Verification');
		const h = makePluginHarness(text, atA, atA + 30);
		S.NR_RUNTIME.plugin = h.plugin;
		h.patch({ enabled: true });

		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#f59e0b');
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 1);

		// 用 A 选区创建工具条（旧实现会把 A 的区间锁进闭包）
		S.nrShowSelectionToolbar(h.cm);
		const toolbar = fakeDoc.body.children[fakeDoc.body.children.length - 1];
		const findBtn = (root) => {
			if (root.className && String(root.className).includes('nr-sel-btn--eraser')) return root;
			for (const child of root.children || []) {
				const hit = findBtn(child);
				if (hit) return hit;
			}
			return null;
		};
		const eraser = findBtn(toolbar);
		assert(eraser, '找不到橡皮擦按钮');

		// 选区移到 B，再点橡皮擦：不应擦掉 A 的标记
		h.select(atB, atB + 20);
		eraser.fire('pointerdown');
		await new Promise((r) => setTimeout(r, 0));
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 1, '旧选区不应被擦除');
		S.nrHideSelectionToolbar();
		S.NR_RUNTIME.plugin = null;
	});

	check('窄屏判定：<640px 或不可见时切换覆盖式抽屉', () => {
		assertEq(S.isNarrowContent({ clientWidth: 500 }), true);
		assertEq(S.isNarrowContent({ clientWidth: 900 }), false);
		assertEq(S.isNarrowContent({ clientWidth: 0 }), false);
	});

	/* ---------------- 浮层定位（胶囊不盖圆点） ---------------- */

	check('nrPlaceFloating 先固定定位再测量：胶囊落在圆点右侧且垂直居中', () => {
		const el = {
			isConnected: false,
			style: { position: '', left: '', top: '', width: '', maxWidth: '', setProperty() {} },
			_w: 220,
			_h: 32,
			classList: { contains: (c) => c === 'nr-capsule' },
			getBoundingClientRect() {
				// 未建立 fixed 上下文时，flex 容器会按整行宽度测量（这正是旧 bug）
				const w = this.style.position === 'fixed' ? this._w : 1200;
				return { width: w, height: this._h, left: 0, top: 0, right: w, bottom: this._h };
			},
		};
		const doc = { body: { appendChild: (node) => { node.isConnected = true; } } };
		const win = { innerWidth: 1440, innerHeight: 900 };
		const anchor = { left: 40, right: 54, top: 300, bottom: 314, width: 14, height: 14 };

		S.nrPlaceFloating(el, anchor, doc, win, { prefer: 'right', gap: 6 });

		const left = parseInt(el.style.left, 10);
		const top = parseInt(el.style.top, 10);
		assertEq(el.style.width, 'max-content', '应先给出自然宽度');
		assert(left >= anchor.right + 6, `胶囊被挤到左侧盖住圆点：left=${left}`);
		assert(Math.abs(top - (anchor.top + 7 - 16)) <= 1, `垂直未居中：top=${top}`);
	});

	check('窄窗口下胶囊回落到锚点下方，不复盖圆点', () => {
		const el = {
			isConnected: false,
			style: { position: '', left: '', top: '', width: '', maxWidth: '', setProperty() {} },
			_w: 220,
			_h: 32,
			classList: { contains: (c) => c === 'nr-capsule' },
			getBoundingClientRect() {
				const w = this.style.position === 'fixed' ? this._w : 1200;
				return { width: w, height: this._h, left: 0, top: 0, right: w, bottom: this._h };
			},
		};
		const doc = { body: { appendChild: (node) => { node.isConnected = true; } } };
		const win = { innerWidth: 200, innerHeight: 600 };
		const anchor = { left: 40, right: 54, top: 300, bottom: 314, width: 14, height: 14 };

		S.nrPlaceFloating(el, anchor, doc, win, { prefer: 'right', gap: 6 });

		const left = parseInt(el.style.left, 10);
		const top = parseInt(el.style.top, 10);
		// 右侧放不下（54+6+220 > 192），左侧也放不下 → 落到锚点下方
		assert(top >= anchor.bottom, `应回落到下方：top=${top}`);
		assert(left >= 8, `不应贴死左边缘：left=${left}`);
	});

	/* ---------------- 阶段一回归：安全 / 兼容 / 生命周期 ---------------- */

	await checkAsync('旧 32-bit 审阅文件自动迁移到 64-bit，且拦截哈希冲突', async () => {
		const files = {};
		const store = new S.NrReviewStore({
			app: { vault: { configDir: '.custom', adapter: makeMemAdapter(files) } },
			manifest: { id: 'marginalia-review', dir: '.custom/plugins/marginalia-review' },
		});
		assertEq(store.reviewDir, '.custom/plugins/marginalia-review/reviews');

		const legacyPath = store.legacyPathFor('notes/migrate.md');
		const newPath = store.pathFor('notes/migrate.md');
		assert(legacyPath !== newPath, '旧新路径应不同');
		files[legacyPath] = JSON.stringify({
			schemaVersion: 1,
			filePath: 'notes/migrate.md',
			reviewEnabled: true,
			blockMarks: [{ id: 'bm_m', statusId: 'confirmed', startLine: 0 }],
			inlineMarks: [],
		});
		const loaded = await store.load('notes/migrate.md');
		assertEq(loaded.blockMarks.length, 1);
		assert(newPath in files, '应写入新 64-bit 文件');
		assert(!(legacyPath in files), '应删除旧 32-bit 文件');

		// 哈希冲突：磁盘上的 filePath 与请求不符 → 标 failed 并拒绝覆盖
		const colPath = store.pathFor('notes/collide.md');
		files[colPath] = JSON.stringify({
			schemaVersion: 1,
			filePath: 'notes/other.md',
			reviewEnabled: true,
			blockMarks: [{ id: 'bm_other', statusId: 'issue', startLine: 0 }],
			inlineMarks: [],
		});
		await store.load('notes/collide.md');
		assertEq(store.isFailed('notes/collide.md'), true, '冲突时应暂停写入');
		assertEq(store.isLoaded('notes/collide.md'), false, '冲突时不应标为已加载');
		assertEq(JSON.parse(files[colPath]).filePath, 'notes/other.md', '不应覆盖原文件');
	});

	check('nrMarkSignature 覆盖状态/备注/已解决/模式开关变更', () => {
		const a = S.nrMarkSignature([{ id: '1', statusId: 'pending', note: '', resolved: false }], [], {
			enabled: true,
			dim: false,
			autoMark: false,
		});
		const b = S.nrMarkSignature([{ id: '1', statusId: 'confirmed', note: '', resolved: false }], [], {
			enabled: true,
			dim: false,
			autoMark: false,
		});
		const c = S.nrMarkSignature([{ id: '1', statusId: 'pending', note: 'hi', resolved: false }], [], {
			enabled: true,
			dim: false,
			autoMark: false,
		});
		const d = S.nrMarkSignature([{ id: '1', statusId: 'pending', note: '', resolved: false }], [], {
			enabled: true,
			dim: true,
			autoMark: false,
		});
		assert(a !== b, '状态变更应改变签名');
		assert(a !== c, '备注变更应改变签名');
		assert(a !== d, '模式开关变更应改变签名');
	});

	check('nrOpenClearDialog 点击按钮后解绑 doc 上的 Escape 监听', () => {
		const doc = {
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768 };

		const h = makePluginHarness(text, 0, 0);
		h.view.contentEl = makeFakeEl(doc);
		h.plugin.clearAll = () => {};

		const dlg = S.nrOpenClearDialog(h.plugin, h.view, h.view.contentEl);
		assertEq((doc.listeners.keydown || []).length, 1, '打开后应绑定 Escape');
		const actions = dlg.children[dlg.children.length - 1];
		const cancelBtn = actions.children[actions.children.length - 1];
		cancelBtn.fire('click');
		assertEq((doc.listeners.keydown || []).length, 0, '点取消后应解绑 Escape');
	});

	check('nrShowInlineBar 先取 rect 再隐藏浮条，且纯高亮不显示「已解决」按钮', () => {
		const doc = {
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 800, innerHeight: 600 };

		const h = makePluginHarness(text, 0, 0);
		h.cm.dom.ownerDocument = doc;
		h.cm.scrollDOM = makeFakeEl(doc);
		h.patch({
			enabled: true,
			inlineMarks: [
				{ id: 'im_plain_bar', styles: ['highlight'], color: '#f59e0b', comment: '', resolved: false, _from: 10, _to: 20 },
			],
		});
		let gotAnchor = null;
		let gotRect = null;
		h.plugin.openInlineEditor = (v, id, anchorEl, rect) => {
			gotAnchor = anchorEl;
			gotRect = rect;
		};
		S.NR_RUNTIME.plugin = h.plugin;
		S.nrShowInlineBar(h.cm, 'im_plain_bar', { left: 100, right: 140, top: 200, bottom: 220, width: 40, height: 20 });
		const bar = doc.body.children[0];
		assert(bar, '浮条应挂载');
		const buttons = bar.children.filter((c) => c.className && c.className.includes('nr-tip-btn'));
		assertEq(buttons.length, 2, '纯高亮应只有编辑与删除按钮，无已解决按钮');
		buttons[0].fire('click');
		assert(gotAnchor === h.cm.dom, '应传编辑器 DOM 作为 anchorEl');
		assert(gotRect && gotRect.width === 120, '应在移除前捕获 rect');
		S.nrHideInlineBar();
	});

	await checkAsync('hoverDelay 为 0 时不被强制回退为 120', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.settings.hoverDelay = 0;
		const delays = [];
		const anchor = makeFakeEl({
			defaultView: {
				setTimeout(fn, ms) {
					delays.push(ms);
					return 1;
				},
				clearTimeout() {},
			},
		});
		h.plugin.handleGutterHover(h.cm, 0, anchor, true);
		assertEq(delays[0], 0, 'hoverDelay=0 不应被 || 120 覆盖');
		S.nrHideBlockCapsule();
	});

	await checkAsync('setBlockNote 给继承待处理态的子段写备注时保留原状态', async () => {
		const h = makePluginHarness(text, 0, 0);
		const heading = nodeByHead(h.value.nodes, 'Prior Watermark Lineages');
		const child = h.value.nodes.find((n) => n.parentIndex === heading.index && n.type === 'list-item');
		await h.plugin.setBlockStatus(h.cm, heading.index, 'pending');
		await h.plugin.setBlockNote(h.cm, child.index, '需要再看一眼');
		const v = h.cm.state.field(S.nrStateField);
		const mark = v.marks.find((m) => m._nodeIndex === child.index);
		assert(mark, '应创建备注标记');
		assertEq(mark.statusId, null, '不应把继承的 pending 强行覆写为 issue');
		assertEq(v.effective[child.index].statusId, 'pending');
	});

	await checkAsync('setInlineComment 清空纯批注文本时删除僵尸记录', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.patch({
			enabled: true,
			inlineMarks: [
				{ id: 'im_only_note', styles: [], color: '#f59e0b', comment: '待删', resolved: false, _from: 10, _to: 20 },
			],
		});
		await h.plugin.setInlineComment(h.cm, 'im_only_note', '   ');
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.inlineMarks.length, 0, '无样式且清空批注后应移除记录');
	});

	await checkAsync('countReviewFiles 忽略 .bak.json 与 index.json', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.store = {
			reviewDir: 'plugins/marginalia-review/reviews',
		};
		h.plugin.app.vault.adapter = {
			list: async () => ({
				files: [
					'plugins/marginalia-review/reviews/a.json',
					'plugins/marginalia-review/reviews/a.bak.json',
					'plugins/marginalia-review/reviews/index.json',
					'plugins/marginalia-review/reviews/b.json',
					'plugins/marginalia-review/reviews/readme.txt',
				],
			}),
		};
		assertEq(await h.plugin.countReviewFiles(), 2);
	});

	await checkAsync('autoMarkTick 跳过同窗口分屏下的非激活窗格', async () => {
		const h = makePluginHarness(text, 0, 0);
		const sharedDoc = { hasFocus: () => true };
		h.cm.dom.ownerDocument = sharedDoc;
		h.cm.scrollDOM = { getBoundingClientRect: () => ({ top: 0, bottom: 500, height: 500 }) };
		h.cm.viewport = { from: 0, to: text.length };
		h.cm.coordsAtPos = () => ({ top: 10, bottom: 30 });
		h.patch({ enabled: true, autoMark: true });
		h.plugin.app.workspace.activeLeaf = { view: { contentEl: { ownerDocument: sharedDoc } } };

		h.plugin.autoMarkTick(h.view, 1000);
		h.plugin.autoMarkTick(h.view, 4000);
		assertEq(h.cm.state.field(S.nrStateField).marks.length, 0, '非激活窗格不应自动打标');
	});

	await checkAsync('restoreBackup(path) 在切换标签页后仍恢复指定笔记', async () => {
		const files = {};
		const h = makePluginHarness(text, 0, 0);
		const store = new S.NrReviewStore({ app: { vault: { adapter: makeMemAdapter(files) } } });
		h.plugin.store = store;
		await store.writeBackup('target.md', {
			reviewEnabled: true,
			blockMarks: [{ id: 'bm_target', statusId: 'issue', startLine: 0 }],
			inlineMarks: [],
		});
		h.plugin.app.workspace.getActiveViewOfType = () => ({ file: { path: 'other.md' } });
		await h.plugin.restoreBackup('target.md');
		assertEq(store.get('target.md').blockMarks[0].id, 'bm_target');
	});

	check('onunload 清理 _syncTimer、cm 类名、__nrAnchorBound 与浮层', () => {
		const doc = {
			listeners: {},
			addEventListener() {},
			removeEventListener() {},
			createElement() {
				return makeFakeEl(doc);
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = {
			innerWidth: 800,
			innerHeight: 600,
			clearTimeout() {},
			setTimeout: () => 1,
			cancelAnimationFrame() {},
		};
		const h = makePluginHarness(text, 0, 0);
		h.cm.dom = makeFakeEl(doc);
		h.cm.dom.classList.add('nr-on');
		h.cm.dom.classList.add('nr-hide-linenums');
		h.cm.dom.__nrVarSig = '0.6|4';
		h.cm.__nrAnchorBound = true;
		h.plugin._syncTimer = { win: doc.defaultView, id: 42 };
		h.plugin._scrollBindings = [() => { h.cm.__nrAnchorBound = false; }];
		h.plugin.onunload();
		assertEq(h.plugin._syncTimer.id, 0, '_syncTimer 应被清除');
		assertEq(h.cm.__nrAnchorBound, false, '__nrAnchorBound 应重置');
		assertEq(h.cm.dom.classList.contains('nr-on'), false, 'nr-on 应移除');
		assertEq(h.cm.dom.classList.contains('nr-hide-linenums'), false, 'nr-hide-linenums 应移除');
		assertEq('__nrVarSig' in h.cm.dom, false, '__nrVarSig 应移除');
	});

	/* ---------------- 阶段二回归：阅读视图守卫 / 无障碍 / 草稿保护 / i18n ---------------- */

	await checkAsync('toggleReviewMode 在阅读视图下不开启并提示', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.view.getMode = () => 'preview';
		await h.plugin.toggleReviewMode(h.view);
		assertEq(h.cm.state.field(S.nrStateField).enabled, false, '阅读视图不应开启审阅');
	});

	check('nrOpenCommentPopover 支持 role=dialog、关闭自动保存与安全清空保护', () => {
		const makeNode = (tag) => {
			const el = makeFakeEl(doc);
			el.tagName = String(tag || 'div').toUpperCase();
			el.value = '';
			el.focus = () => {
				doc.activeElement = el;
			};
			el.setSelectionRange = () => {};
			el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
			el.querySelectorAll = () => [];
			return el;
		};
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement(tag) {
				return makeNode(tag);
			},
			body: null,
		};
		doc.body = makeNode('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, setTimeout: (fn) => { fn(); return 1; } };

		const anchor = makeNode('span');
		let submitted = [];
		let deleted = 0;
		let closedCount = 0;

		// 1. 新建备注：输入后点外部立即自动保存并关闭，无 allowResolve 时不渲染 footer
		const pop1 = S.nrOpenCommentPopover({
			anchorEl: anchor,
			doc,
			win: doc.defaultView,
			title: 'Test',
			initialText: '',
			onSubmit(t) { submitted.push(t); },
			onClose() { closedCount += 1; },
		});
		assertEq(pop1.el.getAttribute('role'), 'dialog');
		assertEq(pop1.el.getAttribute('aria-modal'), 'true');
		assert(pop1.el.getAttribute('aria-labelledby'), '应关联标题 id');
		assert(!pop1.el.children.some((c) => c.className === 'nr-popover-footer'), '无 allowResolve 时不应渲染 footer');
		const area1 = pop1.el.children.find((c) => c.tagName === 'TEXTAREA');
		area1.value = 'draft comment';
		for (const fn of (doc.listeners.pointerdown || []).slice()) fn({ target: doc.body });
		assertEq(closedCount, 1, '点外部应直接关闭');
		assertEq(submitted, ['draft comment'], '点外部应自动保存新内容');

		// 2. 已有备注：误清空后点外部不静默删除原记录
		submitted = [];
		const pop2 = S.nrOpenCommentPopover({
			anchorEl: anchor,
			doc,
			win: doc.defaultView,
			title: 'Test',
			initialText: 'existing',
			allowDelete: true,
			onSubmit(t) { submitted.push(t); },
			onDelete() { deleted += 1; },
		});
		const area2 = pop2.el.children.find((c) => c.tagName === 'TEXTAREA');
		area2.value = '   ';
		for (const fn of (doc.listeners.pointerdown || []).slice()) fn({ target: doc.body });
		assertEq(submitted.length, 0, '误清空已有备注后点外部不应静默提交空串');
		assertEq(deleted, 0, '误清空已有备注后点外部不应触发删除');

		// 3. 点击顶栏垃圾桶图标：仅触发 onDelete，不触发 onSubmit
		submitted = [];
		deleted = 0;
		const pop3 = S.nrOpenCommentPopover({
			anchorEl: anchor,
			doc,
			win: doc.defaultView,
			title: 'Test',
			initialText: 'to delete',
			allowDelete: true,
			onSubmit(t) { submitted.push(t); },
			onDelete() { deleted += 1; },
		});
		const head3 = pop3.el.children.find((c) => c.className === 'nr-popover-head');
		const headActs3 = head3.children.find((c) => c.className === 'nr-popover-head-actions');
		const delBtn3 = headActs3.children.find((c) => String(c.className).includes('nr-popover-x--danger'));
		assert(delBtn3, 'allowDelete 时标题栏应包含垃圾桶删除按钮');
		delBtn3.fire('click', { preventDefault() {}, stopPropagation() {} });
		assertEq(deleted, 1, '点击垃圾桶应触发 onDelete');
		assertEq(submitted.length, 0, '点击垃圾桶不应触发 onSubmit');

		// 4. allowResolve 时 footer 仅渲染解决按钮；编辑后点解决先保存再触发 onResolve
		const order = [];
		const pop4 = S.nrOpenCommentPopover({
			anchorEl: anchor,
			doc,
			win: doc.defaultView,
			title: 'Test',
			initialText: 'old',
			allowResolve: true,
			onSubmit(t) { order.push(`submit:${t}`); },
			onResolve() { order.push('resolve'); },
		});
		const footer4 = pop4.el.children.find((c) => c.className === 'nr-popover-footer');
		const actions4 = footer4.children.find((c) => c.className === 'nr-popover-actions');
		assertEq(actions4.children.length, 1, 'footer 应仅保留「标为已解决」按钮');
		const area4 = pop4.el.children.find((c) => c.tagName === 'TEXTAREA');
		area4.value = 'edited';
		actions4.children[0].fire('click', { preventDefault() {}, stopPropagation() {} });
		// Promise.resolve().then runs in microtask; verify submit ran synchronously first
		assertEq(order[0], 'submit:edited', '点解决前应先保存新编辑内容');
		S.nrCloseActivePopover();
	});

	check('nrOpenClearDialog 设置 role=dialog / aria-modal / aria-labelledby', () => {
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.focus = () => {};
				el.querySelectorAll = () => [];
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768 };

		const h = makePluginHarness(text, 0, 0);
		h.view.contentEl = makeFakeEl(doc);
		const dlg = S.nrOpenClearDialog(h.plugin, h.view, h.view.contentEl);
		assertEq(dlg.getAttribute('role'), 'dialog');
		assertEq(dlg.getAttribute('aria-modal'), 'true');
		assert(dlg.getAttribute('aria-labelledby'), '清除弹窗应设置 aria-labelledby');
		assert(doc.body.children.some((c) => c.className === 'nr-backdrop'), '清除弹窗应挂载背景遮罩');
		S.nrCloseClearDialog();
		assertEq(doc.body.children.some((c) => c.className === 'nr-backdrop'), false, '关闭清除弹窗应移除背景遮罩');
	});

	check('英文模式下顶栏 / 抽屉 / 导出清单无中文残留且具备 ARIA 属性', () => {
		S.nrSetLocale('en');
		const doc = {
			activeElement: null,
			addEventListener() {},
			removeEventListener() {},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1200, innerHeight: 800 };

		const h = makePluginHarness(text, 0, 0);
		const node = h.value.nodes[2];
		h.patch({
			enabled: true,
			statuses: [
				{ id: 'confirmed', label: 'Confirmed', color: '#10b981', icon: 'check', countsAsDone: true },
				{ id: 'issue', label: 'Issue', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
			],
			marks: [markFromNode(node, 'issue', 'bm_en', { note: 'Check this line' })],
		});
		h.view.__nrShell = {
			topbar: makeFakeEl(doc),
			drawer: makeFakeEl(doc),
			drawerInner: makeFakeEl(doc),
			contentEl: makeFakeEl(doc),
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'todo',
		};
		h.view.__nrShell.topbar.ownerDocument = doc;
		h.view.__nrShell.drawer.ownerDocument = doc;

		const v = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, v);
		S.nrRefreshDrawer(h.plugin, h.view);
		const md = S.nrBuildPendingMarkdown(h.plugin, h.view, v);

		assert(md.includes('Review summary'), `导出标题未英文化：${md}`);
		assert(!/[\u4e00-\u9fff]/.test(md), `导出清单不应含中文：${md}`);

		const tabs = h.view.__nrShell.drawerInner.children.find((c) => c.className === 'nr-drawer-tabs');
		assertEq(tabs.getAttribute('role'), 'tablist');
		assertEq(tabs.children[0].getAttribute('role'), 'tab');
		assertEq(tabs.children[0].getAttribute('aria-selected'), 'true');
		const list = h.view.__nrShell.drawerInner.children.find((c) => c.className === 'nr-drawer-list');
		assertEq(list.children[0].getAttribute('role'), 'article');
		const firstCardMain = list.children[0].children.find((c) => c.className === 'nr-card-main');
		assertEq(firstCardMain.getAttribute('role'), 'button');
		assertEq(firstCardMain.getAttribute('tabindex'), '0');
	});

	await checkAsync('loadSettings 在英文模式下初始化英文默认状态', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.loadData = async () => ({ language: 'en' });
		await h.plugin.loadSettings();
		assertEq(S.nrGetLocale(), 'en');
		assertEq(h.plugin.settings.statuses.map((s) => s.label), ['Confirmed', 'Pending', 'Issue']);
	});

	/* ---------------- 阶段 2.5 回归：整篇备忘 Note Memo & 抽屉批注 Tab ---------------- */

	await checkAsync('noteMemo 持久化、判空、多视图签名与清除/撤销闭环', async () => {
		const files = {};
		const h = makePluginHarness(text, 0, 0);
		const store = new S.NrReviewStore({ app: { vault: { adapter: makeMemAdapter(files) } } });
		h.plugin.store = store;
		await h.plugin.ensureReady(h.view);

		await h.plugin.setNoteMemo(h.view, 'Next: check Table 2 assumptions');
		const data = store.get(h.view.file.path);
		assertEq(data.noteMemo, 'Next: check Table 2 assumptions');
		assertEq(store.isEmpty(Object.assign({}, data, { reviewEnabled: false, blockMarks: [], inlineMarks: [] })), false, '仅有 noteMemo 时不应判空');

		const sigA = S.nrMarkSignature([], [], { enabled: true, dim: false, autoMark: false, noteMemo: 'A' });
		const sigB = S.nrMarkSignature([], [], { enabled: true, dim: false, autoMark: false, noteMemo: 'B' });
		assert(sigA !== sigB, 'noteMemo 变化应改变签名');

		// 仅清除已完成标记时保留 noteMemo
		await h.plugin.clearAll(h.view, 'confirmed');
		assertEq(h.cm.state.field(S.nrStateField).noteMemo, 'Next: check Table 2 assumptions');

		// 清除全部清空 noteMemo，撤销后完整恢复
		await h.plugin.clearAll(h.view, 'all');
		assertEq(h.cm.state.field(S.nrStateField).noteMemo, '');
		await h.plugin.undoLastClear();
		assertEq(h.cm.state.field(S.nrStateField).noteMemo, 'Next: check Table 2 assumptions');
	});

	check('nrBuildPendingMarkdown 在无待处理项时仍导出 Note memo（中英双语）', () => {
		const h = makePluginHarness(text, 0, 0);
		h.patch({ enabled: true, noteMemo: '- Follow up with advisor', marks: [], inlineMarks: [] });
		const v = h.cm.state.field(S.nrStateField);

		S.nrSetLocale('en');
		const enMd = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assert(enMd.includes('### Note memo'), `英文缺少 Note memo 标题：${enMd}`);
		assert(enMd.includes('Follow up with advisor'));

		S.nrSetLocale('zh');
		const zhMd = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assert(zhMd.includes('### 整篇备忘'), `中文缺少整篇备忘标题：${zhMd}`);
	});

	check('nrOpenMemoPopover 支持固定尺寸、Markdown 预览切换、拖拽缩放与关闭 flush', () => {
		const makeNode = (tag) => {
			const el = makeFakeEl(doc);
			el.tagName = String(tag || 'div').toUpperCase();
			el.value = '';
			el.focus = () => {
				doc.activeElement = el;
			};
			el.setSelectionRange = () => {};
			el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
			el.querySelectorAll = () => [];
			el.getBoundingClientRect = () => ({
				left: parseInt(el.style.left, 10) || 100,
				top: parseInt(el.style.top, 10) || 100,
				width: parseInt(el.style.width, 10) || 420,
				height: parseInt(el.style.height, 10) || 280,
				right: (parseInt(el.style.left, 10) || 100) + (parseInt(el.style.width, 10) || 420),
				bottom: (parseInt(el.style.top, 10) || 100) + (parseInt(el.style.height, 10) || 280),
			});
			return el;
		};
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement: (tag) => makeNode(tag),
			body: null,
		};
		doc.body = makeNode('body');
		doc.defaultView = {
			innerWidth: 1024,
			innerHeight: 768,
			setTimeout: () => 1,
			clearTimeout() {},
		};
		const fakePlugin = { app: {} };
		let saved = null;
		let resized = null;
		const pop = S.nrOpenMemoPopover({
			anchorEl: makeNode('button'),
			key: 'memo.md',
			plugin: fakePlugin,
			doc,
			win: doc.defaultView,
			width: 420,
			height: 280,
			initialText: '- [ ] item',
			onChange(val) {
				saved = val;
			},
			onResize(w, h) {
				resized = { w, h };
			},
		});
		assertEq(S.nrIsMemoPopoverOpenFor('memo.md'), true);
		assertEq(S.nrIsMemoPopoverOpenFor('other.md'), false);
		assertEq(pop.el.style.width, '420px', '不应被 max-content 压扁');
		assertEq(pop.el.style.height, '280px');
		assertEq(pop.mode, 'preview', '已有内容且有 plugin 时默认进入预览态');

		// 切回编辑态并改动文本，关闭时自动 flush
		pop.setMode('edit', false);
		assertEq(pop.mode, 'edit');
		const body = pop.el.children.find((c) => c.className === 'nr-memo-body');
		const area = body.children.find((c) => c.tagName === 'TEXTAREA');
		area.value = 'updated draft';
		area.fire('input');

		// 拖拽右下角调整大小
		const br = pop.el.children.find((c) => String(c.className).includes('nr-memo-resize--br'));
		assert(br, '应有右下角缩放手柄');
		br.fire('pointerdown', { button: 0, pointerType: 'mouse', pointerId: 1, clientX: 520, clientY: 380 });
		doc.listeners.pointermove[0]({ clientX: 600, clientY: 440 });
		doc.listeners.pointerup[0]({});
		assertEq(pop.el.style.width, '500px');
		assertEq(pop.el.style.height, '340px');
		assertEq(resized, { w: 500, h: 340 });

		S.nrCloseActivePopover();
		assertEq(saved, 'updated draft', '关闭时应立即 flush 保存最新草稿');
		assertEq(S.nrIsMemoPopoverOpenFor('memo.md'), false);

		// 空备忘默认进编辑态
		const emptyPop = S.nrOpenMemoPopover({
			anchorEl: makeNode('button'),
			key: 'empty.md',
			plugin: fakePlugin,
			doc,
			win: doc.defaultView,
			initialText: '',
		});
		assertEq(emptyPop.mode, 'edit', '空备忘应直接进编辑态');
		S.nrCloseActivePopover();
	});

	check('nrOpenMemoPopover 预览态默认聚焦切换按钮且顶栏具备 ARIA 与危险分隔线', () => {
		const makeNode = (tag) => {
			const el = makeFakeEl(doc);
			el.tagName = tag.toUpperCase();
			el.focused = false;
			el.focus = () => {
				el.focused = true;
			};
			el.setSelectionRange = () => {};
			el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
			el.querySelectorAll = () => [];
			el.querySelector = () => null;
			return el;
		};
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement(tag) {
				return makeNode(tag);
			},
			body: null,
		};
		doc.body = makeNode('body');
		doc.defaultView = {
			innerWidth: 1024,
			innerHeight: 768,
			setTimeout: (fn) => { fn(); return 1; },
			clearTimeout() {},
		};
		const pop = S.nrOpenMemoPopover({
			anchorEl: makeNode('button'),
			key: 'focus-memo.md',
			plugin: { app: {} },
			doc,
			win: doc.defaultView,
			initialText: '- [ ] item',
		});
		const head = pop.el.children.find((c) => c.className === 'nr-popover-head');
		const headActions = head.children.find((c) => c.className === 'nr-popover-head-actions');
		const modeBtn = headActions.children.find((c) => String(c.className).includes('nr-memo-mode-btn'));
		assertEq(pop.mode, 'preview');
		assertEq(modeBtn.focused, true, '预览态打开时应聚焦模式切换按钮以接管键盘焦点');
		assert(headActions.children.some((c) => c.className === 'nr-popover-head-divider'), '清空按钮前应有分隔线');
		const body = pop.el.children.find((c) => c.className === 'nr-memo-body');
		const previewEl = body.children.find((c) => String(c.className).includes('nr-memo-preview'));
		assertEq(previewEl.getAttribute('tabindex'), '0');
		assertEq(previewEl.getAttribute('role'), 'region');
		assertEq(
			pop.el.children.some((c) => String(c.className).includes('nr-popover-footer')),
			false,
			'备忘浮窗不应保留常驻底部说明栏'
		);
		let modEPrevented = false;
		pop.el.fire('keydown', {
			key: 'e',
			metaKey: true,
			isComposing: false,
			keyCode: 69,
			preventDefault() { modEPrevented = true; },
			stopPropagation() {},
		});
		assertEq(modEPrevented, false, '不应拦截 Cmd/Ctrl+E');
		assertEq(pop.mode, 'preview', 'Cmd/Ctrl+E 不应切换备忘模式');
		S.nrCloseActivePopover();

		const h = makePluginHarness(text, 0, 0);
		h.view.file = { path: 'sample.md' };
		const bar = makeNode('div');
		bar.className = 'nr-topbar';
		h.view.__nrShell = { topbar: bar, topSig: '', drawerOpen: false };
		const stateVal = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, stateVal);
		const tools = bar.children.find((c) => c.className === 'nr-topbar-tools');
		assert(tools.children.some((c) => c.className === 'nr-topbar-divider'), '清除按钮前应有分隔线');
		const dimBtn = tools.children.find((c) => c.getAttribute('data-act') === 'dim');
		const drawerBtn = tools.children.find((c) => c.getAttribute('data-act') === 'drawer');
		const memoBtn = tools.children.find((c) => c.getAttribute('data-act') === 'memo');
		assertEq(dimBtn.getAttribute('aria-pressed'), 'false');
		assertEq(drawerBtn.getAttribute('aria-expanded'), 'false');
		assertEq(memoBtn.getAttribute('aria-haspopup'), 'dialog');
	});

	await checkAsync('loadSettings 默认 memoWidth/memoHeight 并钳制越界值', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.loadData = async () => ({});
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.memoWidth, 420);
		assertEq(h.plugin.settings.memoHeight, 280);
		assertEq(h.plugin.settings.memoPosition, 'top-right');
		assertEq(h.plugin.settings.memoCustomPos, null);

		h.plugin.loadData = async () => ({ memoWidth: 9999, memoHeight: 10, memoPosition: 'bogus', memoCustomPos: { rx: 2.5, ry: -1 } });
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.memoWidth, 720);
		assertEq(h.plugin.settings.memoHeight, 180);
		assertEq(h.plugin.settings.memoPosition, 'top-right');
		assertEq(h.plugin.settings.memoCustomPos, { rx: 1, ry: 0 });

		h.plugin.loadData = async () => ({ memoPosition: 'custom', memoCustomPos: null });
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.memoPosition, 'top-right', '无有效 customPos 时应回退到 top-right');
	});

	check('nrComputeMemoCoords 支持四角预设、自定义比例与视口钳制', () => {
		const win = { innerWidth: 1200, innerHeight: 800 };
		const c = { left: 100, top: 80, right: 1100, bottom: 780, width: 1000, height: 700 };
		const tr = S.nrComputeMemoCoords(c, win, 400, 260, 'top-right', null, 0);
		assertEq(tr.left, 684);
		assertEq(tr.top, 96);
		const tl = S.nrComputeMemoCoords(c, win, 400, 260, 'top-left', null, 0);
		assertEq(tl.left, 116);
		assertEq(tl.top, 96);
		const br = S.nrComputeMemoCoords(c, win, 400, 260, 'bottom-right', null, 36);
		assertEq(br.left, 684);
		assertEq(br.top, 468);
		const bl = S.nrComputeMemoCoords(c, win, 400, 260, 'bottom-left', null, 0);
		assertEq(bl.left, 116);
		assertEq(bl.top, 504);
		const custom = S.nrComputeMemoCoords(c, win, 400, 260, 'custom', { rx: 0.5, ry: 0.5 }, 0);
		assertEq(custom.left, 400);
		assertEq(custom.top, 300);
		const clamped = S.nrComputeMemoCoords(
			{ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 },
			{ innerWidth: 500, innerHeight: 400 },
			420,
			280,
			'top-right',
			null,
			0
		);
		assertEq(clamped.left, 16);
		assertEq(clamped.top, 16);
	});

	check('nrOpenMemoPopover 为非模态悬浮窗，支持标题栏拖拽、双击复位与右侧缩放', () => {
		const makeNode = (tag) => {
			const el = makeFakeEl(doc);
			el.tagName = String(tag || 'div').toUpperCase();
			el.value = '';
			el.focus = () => {
				doc.activeElement = el;
			};
			el.setSelectionRange = () => {};
			el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
			el.querySelectorAll = () => [];
			el.getBoundingClientRect = () => ({
				left: parseInt(el.style.left, 10) || 100,
				top: parseInt(el.style.top, 10) || 100,
				width: parseInt(el.style.width, 10) || 420,
				height: parseInt(el.style.height, 10) || 280,
				right: (parseInt(el.style.left, 10) || 100) + (parseInt(el.style.width, 10) || 420),
				bottom: (parseInt(el.style.top, 10) || 100) + (parseInt(el.style.height, 10) || 280),
			});
			return el;
		};
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement: (tag) => makeNode(tag),
			querySelector: () => null,
			body: null,
		};
		doc.body = makeNode('body');
		doc.defaultView = {
			innerWidth: 1200,
			innerHeight: 800,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			setTimeout: () => 1,
			clearTimeout() {},
		};
		const container = makeNode('div');
		container.isConnected = true;
		container.style.left = '100px';
		container.style.top = '80px';
		container.style.width = '1000px';
		container.style.height = '680px';
		let moved = null;
		let resetCount = 0;
		let resized = null;
		const pop = S.nrOpenMemoPopover({
			anchorEl: makeNode('button'),
			containerEl: container,
			key: 'drag-memo.md',
			doc,
			win: doc.defaultView,
			width: 400,
			height: 260,
			initialText: 'hello',
			onMove(pos) {
				moved = pos;
			},
			onResetPosition() {
				resetCount += 1;
			},
			onResize(w, h) {
				resized = { w, h };
			},
		});
		assertEq(pop.el.getAttribute('aria-modal'), null, '悬浮备忘不应为 aria-modal');
		assertEq(pop.el.style.left, '684px');
		assertEq(pop.el.style.top, '96px');
		// 点击外部不应自动关闭
		const outsideListeners = doc.listeners.pointerdown || [];
		assertEq(outsideListeners.length, 0, '不应绑定外部点击关闭监听');
		assertEq(S.nrIsMemoPopoverOpenFor('drag-memo.md'), true);

		// 拖拽标题栏：应存在抓手图标且 <4px 微抖不触发移动
		const head = pop.el.children.find((c) => c.className === 'nr-popover-head');
		assert(head.children.some((c) => c.className === 'nr-memo-grip'), '标题栏应显示拖拽抓手图标');
		head.fire('pointerdown', { button: 0, pointerId: 1, clientX: 720, clientY: 110, target: head });
		doc.listeners.pointermove[0]({ clientX: 722, clientY: 111 });
		doc.listeners.pointerup[0]({});
		assertEq(pop.el.style.left, '684px', '<4px 微抖不应触发位移');
		assertEq(moved, null, '<4px 微抖不应回调 onMove');

		// 超过 4px 后正常拖动并回调归一化比例
		head.fire('pointerdown', { button: 0, pointerId: 2, clientX: 720, clientY: 110, target: head });
		doc.listeners.pointermove[0]({ clientX: 620, clientY: 170 });
		doc.listeners.pointerup[0]({});
		assertEq(pop.el.style.left, '584px');
		assertEq(pop.el.style.top, '156px');
		assert(moved && moved.rx >= 0 && moved.rx <= 1 && moved.ry >= 0 && moved.ry <= 1, '拖动后应回调归一化比例');

		// 窗口变窄时自动钳制位置不飞出视口
		doc.defaultView.innerWidth = 700;
		doc.defaultView.innerHeight = 400;
		doc.defaultView.listeners.resize[0]();
		assertEq(pop.el.style.left, '292px', '窗口变窄后 left 应钳制到视口内');
		assertEq(pop.el.style.top, '132px', '窗口变矮后 top 应钳制到视口内');
		doc.defaultView.innerWidth = 1200;
		doc.defaultView.innerHeight = 800;

		// 右侧缩放手柄
		const rHandle = pop.el.children.find((c) => String(c.className).includes('nr-memo-resize--r'));
		assert(rHandle, '应有右侧缩放手柄');
		rHandle.fire('pointerdown', { button: 0, pointerId: 2, clientX: 984, clientY: 220 });
		doc.listeners.pointermove[0]({ clientX: 1044, clientY: 220 });
		doc.listeners.pointerup[0]({});
		assertEq(pop.el.style.width, '460px');
		assertEq(resized.w, 460);

		// 双击标题栏复位
		head.fire('dblclick', { target: head });
		assertEq(resetCount, 1);
		assertEq(pop.el.style.left, '624px');
		assertEq(pop.el.style.top, '96px');

		// Escape 仍可关闭
		pop.el.fire('keydown', { key: 'Escape', isComposing: false, keyCode: 27, preventDefault() {}, stopPropagation() {} });
		assertEq(S.nrIsMemoPopoverOpenFor('drag-memo.md'), false);
	});

	check('nrSyncDrawerBottomInset 在原生状态栏重叠时自动抬高抽屉底部', () => {
		let sRect = { left: 960, top: 770, right: 1200, bottom: 798, width: 240, height: 28 };
		const dRect = { left: 950, top: 70, right: 1200, bottom: 800, width: 250, height: 730 };
		const statusBar = { getBoundingClientRect: () => sRect };
		const doc = { querySelector: (sel) => (sel === '.status-bar' ? statusBar : null) };
		const drawer = makeFakeEl(doc);
		drawer.ownerDocument = doc;
		drawer.isConnected = true;
		drawer.getBoundingClientRect = () => dRect;
		const shell = { drawer, drawerOpen: true };

		const inset = S.nrSyncDrawerBottomInset(shell);
		assertEq(inset, 36);
		assertEq(drawer.style.getPropertyValue('--nr-drawer-bottom-inset'), '36px');

		// 状态栏不在抽屉下方时归零
		sRect = { left: 200, top: 770, right: 440, bottom: 798, width: 240, height: 28 };
		assertEq(S.nrSyncDrawerBottomInset(shell), 0);
		assertEq(drawer.style.getPropertyValue('--nr-drawer-bottom-inset'), '0px');

		// 抽屉关闭时归零
		sRect = { left: 960, top: 770, right: 1200, bottom: 798, width: 240, height: 28 };
		shell.drawerOpen = false;
		assertEq(S.nrSyncDrawerBottomInset(shell), 0);
		assertEq(drawer.style.getPropertyValue('--nr-drawer-bottom-inset'), '0px');
	});

	check('nrCollectCommentItems 只返回带文字的记录，且抽屉渲染 3 个 Tab 和置顶备忘卡', () => {
		S.nrSetLocale('en');
		const doc = {
			activeElement: null,
			addEventListener() {},
			removeEventListener() {},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1200, innerHeight: 800 };

		const h = makePluginHarness(text, 0, 0);
		const n1 = h.value.nodes[2];
		const n2 = h.value.nodes[3];
		const n3 = h.value.nodes[4];
		h.patch({
			enabled: true,
			noteMemo: 'Overall note memo',
			marks: [
				markFromNode(n1, 'confirmed', 'bm_plain_done', { note: '' }),
				markFromNode(n2, 'confirmed', 'bm_resolved_note', { note: 'Fixed typo', resolved: true }),
				markFromNode(n3, 'issue', 'bm_open_note', { note: 'Need citation' }),
			],
			inlineMarks: [
				{ id: 'im_plain', styles: ['highlight'], color: '#f59e0b', comment: '', resolved: false, _from: 10, _to: 20, startLine: 1 },
				{ id: 'im_note', styles: ['underline'], color: '#3b82f6', comment: 'Verify number', resolved: true, _from: 30, _to: 40, startLine: 2 },
			],
		});

		const v = h.cm.state.field(S.nrStateField);
		const comments = S.nrCollectCommentItems(v);
		assertEq(comments.length, 3, '应仅包含 2 条段落备注 + 1 条划词批注（含已解决）');
		assertEq(comments.some((c) => c.id === 'bm_plain_done'), false);
		assertEq(comments.some((c) => c.id === 'im_plain'), false);

		h.view.__nrShell = {
			topbar: makeFakeEl(doc),
			drawer: makeFakeEl(doc),
			drawerInner: makeFakeEl(doc),
			contentEl: makeFakeEl(doc),
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'comments',
		};
		h.view.__nrShell.topbar.ownerDocument = doc;
		h.view.__nrShell.drawer.ownerDocument = doc;
		S.nrRefreshDrawer(h.plugin, h.view);

		const tabs = h.view.__nrShell.drawerInner.children.find((c) => c.className === 'nr-drawer-tabs');
		assertEq(tabs.children.length, 3, '抽屉应有 3 个 Tab');
		assertEq(tabs.children[1].getAttribute('data-tab'), 'comments');
		assertEq(tabs.children[1].getAttribute('aria-selected'), 'true');
		assert(tabs.children[1].textContent.includes('3'), `Comments 计数应为 3：${tabs.children[1].textContent}`);

		const list = h.view.__nrShell.drawerInner.children.find((c) => c.className === 'nr-drawer-list');
		assertEq(list.children[0].className, 'nr-memo-card', '顶部第一张应为 Note memo 卡片');
		assertEq(list.children.length, 4, '1 张备忘卡 + 3 张批注卡');
	});

	await checkAsync('clearAll(all) 后重新打标能重新 loaded 并落盘，且重置 dim / autoMark', async () => {
		const files = new Map();
		const h = makePluginHarness(text, 0, 0);
		h.plugin.app.vault.configDir = '.obsidian';
		h.plugin.app.vault.adapter = {
			exists: async (p) => files.has(p),
			read: async (p) => files.get(p),
			write: async (p, c) => { files.set(p, c); },
			mkdir: async () => {},
			remove: async (p) => { files.delete(p); },
		};
		h.plugin.manifest = { id: 'marginalia-review', dir: 'plugins/marginalia-review' };
		h.plugin.store = new S.NrReviewStore(h.plugin);
		h.view.file = { path: 'relog.md', basename: 'relog', extension: 'md' };
		await h.plugin.ensureReady(h.view);
		h.plugin.dispatchMarks(h.view, [h.plugin.makeBlockMark(h.cm.state.field(S.nrStateField).nodes[0], 'confirmed')], {
			enabled: true,
			dim: true,
			autoMark: true,
		});
		await h.plugin.store.flush('relog.md');
		assertEq(h.plugin.store.isLoaded('relog.md'), true);

		await h.plugin.clearAll(h.view, 'all');
		assertEq(h.plugin.store.isLoaded('relog.md'), false, '清空后 store 应移除 loaded');
		const afterClear = h.cm.state.field(S.nrStateField);
		assertEq(afterClear.enabled, false);
		assertEq(afterClear.dim, false, 'clearAll(all) 应重置 dim');
		assertEq(afterClear.autoMark, false, 'clearAll(all) 应重置 autoMark');

		await h.plugin.setBlockStatus(h.view, 0, 'pending');
		await h.plugin.store.flush('relog.md');
		assertEq(h.plugin.store.isLoaded('relog.md'), true, '重新打标前 ensureReady 应恢复 loaded');
		const diskPath = h.plugin.store.pathFor('relog.md');
		assert(files.has(diskPath), '重新打标的数据必须真正落盘');
		const saved = JSON.parse(files.get(diskPath));
		assertEq(saved.blockMarks.length, 1);
		assertEq(saved.blockMarks[0].statusId, 'pending');
	});

	await checkAsync('setNoteMemoForPath 在同标签切文件后只恢复原文件不串写', async () => {
		const files = new Map();
		const h = makePluginHarness(text, 0, 0);
		h.plugin.app.vault.adapter = {
			exists: async (p) => files.has(p),
			read: async (p) => files.get(p),
			write: async (p, c) => { files.set(p, c); },
			mkdir: async () => {},
			remove: async (p) => { files.delete(p); },
		};
		h.plugin.manifest = { id: 'marginalia-review', dir: 'plugins/marginalia-review' };
		h.plugin.store = new S.NrReviewStore(h.plugin);
		const pathA = 'a.md';
		const pathB = 'b.md';
		files.set(
			h.plugin.store.pathFor(pathA),
			JSON.stringify({ schemaVersion: 1, filePath: pathA, reviewEnabled: true, noteMemo: '' })
		);
		files.set(
			h.plugin.store.pathFor(pathB),
			JSON.stringify({ schemaVersion: 1, filePath: pathB, reviewEnabled: true, noteMemo: 'B memo' })
		);
		// 模拟同一标签页已从 a.md 切到 b.md
		h.view.file = { path: pathB, basename: 'b', extension: 'md' };
		await h.plugin.ensureReady(h.view);

		await h.plugin.setNoteMemoForPath(pathA, 'A restored', h.view);
		const diskA = JSON.parse(files.get(h.plugin.store.pathFor(pathA)));
		const diskB = JSON.parse(files.get(h.plugin.store.pathFor(pathB)));
		assertEq(diskA.noteMemo, 'A restored', '原文件备忘应被恢复');
		assertEq(diskB.noteMemo, 'B memo', '当前文件备忘不得被串写');
	});

	check('openInlineCommentForSelection 命中已有划词批注时保留原文字不弹空白框', () => {
		const h = makePluginHarness(text, 10, 20);
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener() {},
			removeEventListener() {},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.focus = () => {};
				el.setSelectionRange = () => {};
				el.querySelectorAll = () => [];
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, setTimeout: () => 1 };
		h.cm.dom = makeFakeEl(doc);
		h.cm.dom.ownerDocument = doc;
		h.plugin.dispatchInline(h.view, [
			{
				id: 'im_exist',
				styles: ['highlight'],
				color: '#f59e0b',
				comment: 'Keep me!',
				resolved: false,
				startLine: 0,
				startChar: 10,
				endLine: 0,
				endChar: 20,
				selectedText: text.slice(10, 20),
				_from: 10,
				_to: 20,
				isOrphaned: false,
			},
		]);
		h.cm.state.selection = { main: { from: 10, to: 20, head: 20 } };
		h.plugin.openInlineCommentForSelection(h.view, null);
		const popEl = doc.body.children.find((c) => c.className === 'nr-popover');
		assert(popEl, '应打开批注浮窗');
		const area = popEl.children.find((c) => c.className === 'nr-popover-input');
		assertEq(area.value, 'Keep me!', '应打开已有批注而不是空白框');
		S.nrCloseActivePopover();
	});

	check('孤立未解决段落备注进入 Pending Tab 与导出清单', () => {
		const h = makePluginHarness(text, 0, 0);
		h.view.file = { path: 'orphan.md', basename: 'orphan', extension: 'md' };
		h.plugin.dispatchMarks(h.view, [
			{
				id: 'bm_orphan',
				statusId: 'issue',
				note: 'Check deleted paragraph',
				resolved: false,
				startLine: 4,
				fingerprint: 'Deleted heading text',
				headingPath: ['Intro'],
				textHash: 'deadbeef',
				isOrphaned: true,
			},
		]);
		const v = h.cm.state.field(S.nrStateField);
		const todo = S.nrCollectTodoItems(v);
		assert(
			todo.some((it) => it.kind === 'orphan-block' && it.id === 'bm_orphan'),
			'nrCollectTodoItems 应包含未解决的孤立段落备注'
		);
		const md = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assert(md.includes('Check deleted paragraph'), '导出清单应包含孤立段落备注正文');
	});

	check('抽屉刷新与备忘关闭会卸载独立的渲染 Component', () => {
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener() {},
			removeEventListener() {},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.focus = () => {};
				el.setSelectionRange = () => {};
				el.querySelectorAll = () => [];
				el.querySelector = () => null;
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, setTimeout: () => 1, clearTimeout() {} };

		const h = makePluginHarness(text, 0, 0);
		h.view.file = { path: 'comp.md', basename: 'comp', extension: 'md' };
		h.view.__nrShell = {
			topbar: makeFakeEl(doc),
			drawer: makeFakeEl(doc),
			drawerInner: makeFakeEl(doc),
			contentEl: makeFakeEl(doc),
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'all',
			renderComp: null,
		};
		h.view.__nrShell.topbar.ownerDocument = doc;
		h.view.__nrShell.drawer.ownerDocument = doc;
		S.nrRefreshDrawer(h.plugin, h.view);
		const firstComp = h.view.__nrShell.renderComp;
		assert(firstComp && firstComp.loaded === true && firstComp.unloaded === false, '抽屉应创建已加载的 Component');

		h.view.__nrShell.drawerSig = '';
		S.nrRefreshDrawer(h.plugin, h.view);
		assertEq(firstComp.unloaded, true, '重新渲染抽屉前应卸载旧 Component');
		assert(h.view.__nrShell.renderComp !== firstComp, '应替换为新的 Component');

		const foot = h.view.__nrShell.drawerInner.children.find((c) => c.className === 'nr-drawer-foot');
		assert(foot, '抽屉底部应存在导出栏');
		const split = foot.children.find((c) => c.className === 'nr-export-split');
		assert(split, '抽屉底部应为一体式分段导出按钮');
		assert(
			split.children.some((b) => b.getAttribute('data-act') === 'copy-export'),
			'分段按钮应包含「复制导出」主按钮'
		);
		assert(
			split.children.some((b) => b.getAttribute('data-act') === 'export-menu'),
			'分段按钮应包含选项展开箭头按钮'
		);
	});

	await checkAsync('NrReviewStore 自动维护 reviews/index.json（写入 / 重命名 / 删除 / 回填）', async () => {
		const files = new Map();
		const h = makePluginHarness(text, 0, 0);
		h.plugin.manifest = { id: 'marginalia-review', dir: 'plugins/marginalia-review' };
		h.plugin.app.vault.adapter = {
			exists: async (p) => files.has(p),
			read: async (p) => files.get(p),
			write: async (p, c) => { files.set(p, c); },
			mkdir: async () => {},
			remove: async (p) => { files.delete(p); },
			list: async (dir) => ({
				files: Array.from(files.keys()).filter((k) => k.startsWith(`${dir}/`)),
			}),
		};
		const store = new S.NrReviewStore(h.plugin);
		const idxPath = store.indexPath();

		// 1) 写入后自动生成 index.json
		const data = store.emptyData('notes/a.md');
		data.reviewEnabled = true;
		store.cache.set('notes/a.md', data);
		store.loaded.add('notes/a.md');
		await store.saveNow('notes/a.md');
		assert(files.has(idxPath), '写入审阅数据后应生成 index.json');
		let idx = JSON.parse(files.get(idxPath));
		assertEq(idx.files['notes/a.md'], `${S.nrPathHashHex('notes/a.md')}.json`);

		// 2) 重命名后索引同步迁移
		await store.rename('notes/a.md', 'notes/b.md');
		idx = JSON.parse(files.get(idxPath));
		assertEq('notes/a.md' in idx.files, false);
		assertEq(idx.files['notes/b.md'], `${S.nrPathHashHex('notes/b.md')}.json`);

		// 3) 删掉 index.json 后 ensureIndex() 能自动回填
		files.delete(idxPath);
		store._index = null;
		await store.ensureIndex();
		assert(files.has(idxPath), 'ensureIndex 应回填缺失的 index.json');
		idx = JSON.parse(files.get(idxPath));
		assertEq(idx.files['notes/b.md'], `${S.nrPathHashHex('notes/b.md')}.json`);

		// 4) 移除最后一个记录后自动删除空 index.json
		await store.remove('notes/b.md');
		assertEq(files.has(idxPath), false, '全部清空后应删除空 index.json');
	});

	check('nrBuildPendingMarkdown 统一导出支持全部状态折叠、自定义 AI 提示词与选项切换', () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.manifest = { id: 'marginalia-review', dir: 'plugins/marginalia-review' };
		h.plugin.store = new S.NrReviewStore(h.plugin);
		h.plugin.settings.statuses = [
			{ id: 'confirmed', label: 'Confirmed', color: '#10b981', icon: 'check', countsAsDone: true },
			{ id: 'pending', label: 'Pending', color: '#f59e0b', icon: 'clock', countsAsDone: false },
			{ id: 'issue', label: 'Issue', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
			{ id: 'verify', label: 'Verify', color: '#3b82f6', icon: 'help-circle', countsAsDone: false },
		];
		h.plugin.settings.exportOptions = {
			includeMemo: true,
			includeComments: true,
			includeStatusIds: [],
			includeAiPrompt: true,
		};
		h.plugin.settings.aiPromptTemplate = '';
		h.view.file = { path: '350-Research/paper.md', basename: 'paper', extension: 'md' };
		const baseVal = h.cm.state.field(S.nrStateField);
		const h2s = baseVal.nodes.filter((n) => n.type === 'heading' && n.headingLevel === 2);
		const childNode = baseVal.nodes.find((n) => n.parentIndex === h2s[0].index);
		h.patch({
			enabled: true,
			noteMemo: 'Tighten the intro',
			statuses: h.plugin.settings.statuses,
			marks: [
				{
					id: 'bm_confirmed_h2',
					statusId: 'confirmed',
					note: '',
					resolved: false,
					startLine: h2s[0].startLine,
					blockType: 'heading',
				},
				{
					id: 'bm_child_override',
					statusId: 'verify',
					note: '',
					resolved: false,
					startLine: childNode.startLine,
					blockType: childNode.type,
				},
				{
					id: 'bm_ai',
					statusId: 'issue',
					note: 'Verify equation (2)',
					resolved: false,
					startLine: h2s[2].startLine,
					blockType: 'heading',
				},
				{
					id: 'bm_bare_pending',
					statusId: 'pending',
					note: '',
					resolved: false,
					startLine: h2s[1].startLine,
					blockType: 'heading',
				},
			],
			inlineMarks: [],
		});
		const v = h.cm.state.field(S.nrStateField);

		// 默认：包含整篇备忘、有备注段落与默认 AI 提示词，排除无备注状态
		S.nrSetLocale('en');
		const enAi = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assert(enAi.includes('Please revise the note below'), '英文默认 AI 模式缺少修订指令');
		assert(enAi.includes('350-Research/paper.md'), '英文 AI 模式缺少目标文件路径');
		assert(enAi.includes(h.plugin.store.pathFor('350-Research/paper.md')), '英文 AI 模式缺少 JSON 参考路径');
		assert(enAi.includes('Tighten the intro'), '应包含整篇备忘');
		assert(enAi.includes('Verify equation (2)'), '应包含带文字的段落备注');
		assertEq(enAi.includes('[Pending]'), false, '默认不应把无备注的 Pending 导出');
		assertEq(enAi.includes('[Confirmed]'), false, '默认不应导出 Confirmed');

		// 自定义 AI 提示词
		h.plugin.settings.aiPromptTemplate = 'CUSTOM PROMPT HEADER';
		const enCustomPrompt = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assert(enCustomPrompt.startsWith('CUSTOM PROMPT HEADER'), '应优先使用自定义 AI 提示词');
		h.plugin.settings.aiPromptTemplate = '';

		// 勾选全部 4 类状态（含 countsAsDone confirmed 与自定义 verify），验证折叠继承但保留子级覆盖
		h.plugin.settings.exportOptions.includeStatusIds = ['confirmed', 'pending', 'verify'];
		const collected = S.nrCollectExportData(h.plugin, v, h.plugin.settings.exportOptions);
		const blockNodes = collected.items.filter((it) => it.kind === 'block').map((it) => it.nodeIndex);
		assert(blockNodes.includes(h2s[0].index), '应包含已勾选的 Confirmed 标题');
		assert(blockNodes.includes(childNode.index), '子级覆盖为 Verify 后仍应单独列出');
		assert(blockNodes.includes(h2s[1].index), '应包含 Pending 标题');

		// 关闭备注但保留状态时，不输出备注文字
		h.plugin.settings.exportOptions.includeComments = false;
		h.plugin.settings.exportOptions.includeStatusIds = ['pending'];
		const statusOnlyMd = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assert(statusOnlyMd.includes('[Pending]'));
		assertEq(statusOnlyMd.includes('Verify equation (2)'), false, '关闭备注后不应导出段落备注');

		// 关闭整篇备忘与 AI 提示词：输出纯净列表并附带文件引用行
		S.nrSetLocale('zh');
		h.plugin.settings.exportOptions = {
			includeMemo: false,
			includeComments: true,
			includeStatusIds: ['pending'],
			includeAiPrompt: false,
		};
		const plainZh = S.nrBuildPendingMarkdown(h.plugin, h.view, v);
		assertEq(plainZh.includes('请根据以下审阅意见修订'), false, '关闭 AI 提示词后不应包含提示词');
		assert(plainZh.includes('> 文件：`350-Research/paper.md`'), '无 AI 提示词模式应附带文件路径');
		assertEq(plainZh.includes('Tighten the intro'), false, '关闭整篇备忘后不应输出');
		assert(plainZh.includes('[Pending]'));
	});

	await checkAsync('nrOpenExportOptionsPopover 动态渲染全部状态并实时持久化选项', async () => {
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement(tag) {
				const el = makeFakeEl(doc);
				el.tagName = String(tag || 'div').toUpperCase();
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.querySelectorAll = () => [];
				el.querySelector = () => null;
				return el;
			},
			body: null,
		};
		doc.body = doc.createElement('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768 };

		const h = makePluginHarness(text, 0, 0);
		let openedSettings = false;
		let openedTabId = null;
		h.plugin.manifest = { id: 'marginalia-review' };
		h.plugin.app.setting = {
			open() { openedSettings = true; },
			openTabById(id) { openedTabId = id; },
		};
		h.plugin.settings.statuses = [
			{ id: 'confirmed', label: 'Confirmed', color: '#10b981', icon: 'check', countsAsDone: true },
			{ id: 'pending', label: 'Pending', color: '#f59e0b', icon: 'clock', countsAsDone: false },
			{ id: 'issue', label: 'Issue', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
			{ id: 'custom4', label: 'Idea', color: '#8b5cf6', icon: 'sparkles', countsAsDone: false },
		];
		h.plugin.settings.exportOptions = { includeMemo: true, includeComments: true, includeStatusIds: [], includeAiPrompt: true };
		let saves = 0;
		h.plugin.saveSettings = async () => { saves += 1; };

		const anchor = doc.createElement('button');
		anchor.isConnected = true;
		let anchorFocused = false;
		anchor.focus = () => { anchorFocused = true; };
		const pop = S.nrOpenExportOptionsPopover(h.plugin, h.view, anchor);
		const body = pop.el.children.find((c) => c.className === 'nr-export-body');
		const rows = body.children.filter((c) => c.className === 'nr-export-check');
		const promptRow = body.children.find((c) => c.className === 'nr-export-prompt-row');
		assert(promptRow, '应包含前置提示词行');
		// 1 memo + 1 comments + 4 statuses = 6 direct checkboxes + 1 in promptRow
		assertEq(rows.length, 6, '应动态渲染 4 个自定义状态共 6 个直接勾选项');

		// 取消全部内容勾选项时，「立即复制」应禁用且提示文案给出空态指引
		const memoInput = rows[0].children[0];
		const commentsInput = rows[1].children[0];
		memoInput.checked = false;
		memoInput.fire('change');
		commentsInput.checked = false;
		commentsInput.fire('change');
		await tick();
		const popFoot = pop.el.children.find((c) => c.className === 'nr-export-pop-foot');
		const copyNowBtn = popFoot.children[0];
		assertEq(copyNowBtn.disabled, true, '全不选时应禁用立即复制按钮');
		S.nrSetLocale('zh');
		assert(S.nrFormatExportTooltip(h.plugin).includes('未勾选'), '全不选 tooltip 应提示用户选择');

		// 恢复勾选并测试自定义状态 Idea 与取消前置提示词
		memoInput.checked = true;
		memoInput.fire('change');
		commentsInput.checked = true;
		commentsInput.fire('change');
		const ideaInput = rows[5].children[0];
		ideaInput.checked = true;
		ideaInput.fire('change');
		const promptLabel = promptRow.children.find((c) => c.className === 'nr-export-check');
		const aiInput = promptLabel.children[0];
		aiInput.checked = false;
		aiInput.fire('change');
		await tick();

		assertEq(copyNowBtn.disabled, false);
		assert(S.nrFormatExportTooltip(h.plugin).includes('Idea'), 'tooltip 应包含已选自定义状态');
		assertEq(h.plugin.settings.exportOptions.includeStatusIds, ['custom4']);
		assertEq(h.plugin.settings.exportOptions.includeAiPrompt, false);
		assertEq(saves, 6);
		assertEq(S.nrIsExportPopoverOpenFor(h.view), true, '连续勾选多项时浮层应保持打开');

		// 模拟另一个未开启审阅的标签页触发 nrRefreshViewShell（如 saveSettings -> syncAllViews）
		const attachMockShell = (v) => {
			const contentEl = doc.createElement('div');
			contentEl.ownerDocument = doc;
			const topbar = doc.createElement('div');
			topbar.isConnected = true;
			topbar.ownerDocument = doc;
			const drawer = doc.createElement('div');
			drawer.ownerDocument = doc;
			v.contentEl = contentEl;
			v.__nrShell = { topbar, drawer, contentEl, drawerOpen: false, topSig: '', drawerSig: '', renderComp: null };
		};
		attachMockShell(h.view);
		const other = makePluginHarness(text, 0, 0);
		other.view.file = { path: 'other.md', basename: 'other', extension: 'md' };
		attachMockShell(other.view);

		S.nrRefreshViewShell(h.plugin, other.view);
		assertEq(S.nrIsExportPopoverOpenFor(h.view), true, '其他未审阅标签页刷新不应关闭当前浮层');

		// 点击展开箭头自身（anchorEl）的 pointerdown 不应提前触发外部关闭
		doc.listeners.pointerdown[0]({ target: anchor });
		assertEq(S.nrIsExportPopoverOpenFor(h.view), true, '点击触发按钮本身不应被当作外部点击');

		// 按 Escape 关闭应归还焦点给触发按钮
		doc.listeners.keydown[0]({ key: 'Escape', isComposing: false, keyCode: 27, preventDefault() {}, stopPropagation() {} });
		assertEq(S.nrIsExportPopoverOpenFor(h.view), false);
		assertEq(anchorFocused, true, '按 Escape 关闭后应归还焦点给触发按钮');

		// 重新打开，当前视图本身关闭审阅模式时应自动关闭浮层
		const pop2 = S.nrOpenExportOptionsPopover(h.plugin, h.view, anchor);
		h.patch({ enabled: false });
		S.nrRefreshViewShell(h.plugin, h.view);
		assertEq(S.nrIsExportPopoverOpenFor(h.view), false, '当前视图退出审阅模式时应关闭浮层');

		// 重新打开验证编辑图标跳转设置页并收起浮层
		const pop3 = S.nrOpenExportOptionsPopover(h.plugin, h.view, anchor);
		const body3 = pop3.el.children.find((c) => c.className === 'nr-export-body');
		const promptRow3 = body3.children.find((c) => c.className === 'nr-export-prompt-row');
		const editBtn = promptRow3.children.find((c) => c.className === 'nr-export-edit-btn');
		assert(editBtn, '提示词行右侧应有编辑图标按钮');
		editBtn.fire('click');
		assertEq(openedSettings, true);
		assertEq(openedTabId, 'marginalia-review');
		assert(pop2);
	});

	await checkAsync('loadSettings 迁移旧 aiExport 到 exportOptions 并保留 aiPromptTemplate', async () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.loadData = async () => ({
			aiExport: { includeMemo: false, includeComments: true, includeStatusIds: ['issue'] },
			aiPromptTemplate: 'My custom prompt',
		});
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.exportOptions, {
			includeMemo: false,
			includeComments: true,
			includeStatusIds: ['issue'],
			includeAiPrompt: true,
		});
		assertEq(h.plugin.settings.aiPromptTemplate, 'My custom prompt');
		assertEq('aiExport' in h.plugin.settings, false);
	});

	await checkAsync('并发 rename 保留全部 index.json 条目，且写盘失败时不删除旧审阅文件', async () => {
		const files = new Map();
		let failWrite = false;
		const adapter = {
			exists: async (p) => files.has(p),
			read: async (p) => {
				if (!files.has(p)) throw new Error('missing');
				return files.get(p);
			},
			write: async (p, content) => {
				await Promise.resolve();
				if (failWrite && p.endsWith('.json') && !p.endsWith('index.json')) {
					throw new Error('disk locked');
				}
				files.set(p, content);
			},
			remove: async (p) => {
				files.delete(p);
			},
			mkdir: async () => {},
			list: async () => ({ files: Array.from(files.keys()) }),
		};
		const plugin = { app: { vault: { adapter, configDir: '.cfg' } }, manifest: { id: 'marginalia-review', dir: '.cfg/plugins/marginalia-review' } };
		const store = new S.NrReviewStore(plugin);
		for (const p of ['dir/a.md', 'dir/b.md', 'dir/c.md']) {
			const data = store.emptyData(p);
			data.noteMemo = `memo ${p}`;
			store.cache.set(p, data);
			store.loaded.add(p);
			assertEq(await store.saveNow(p), true);
		}
		// 模拟冷启动 index 未加载时并发重命名整个文件夹
		store._index = null;
		await Promise.all([
			store.rename('dir/a.md', 'moved/a.md'),
			store.rename('dir/b.md', 'moved/b.md'),
			store.rename('dir/c.md', 'moved/c.md'),
		]);
		const idx = JSON.parse(files.get(store.indexPath()));
		assertEq(Object.keys(idx.files).sort(), ['moved/a.md', 'moved/b.md', 'moved/c.md']);

		// 模拟写盘失败：旧文件必须保留
		const oldDiskPath = store.pathFor('moved/a.md');
		assert(files.has(oldDiskPath), 'rename 前旧文件应存在');
		failWrite = true;
		await store.rename('moved/a.md', 'broken/a.md');
		assert(files.has(oldDiskPath), 'saveNow 失败时绝不能删除旧审阅 JSON');
		assert(!files.has(store.pathFor('broken/a.md')), '失败的目标文件不应存在');
	});

	check('nrCollectTodoItems 在待定父标题下仍保留独立备注或不同状态的子段', () => {
		const sample = ['# Parent', '', 'Child note line', '', 'Child issue line', '', 'Child inherited line'].join('\n');
		const st = makeState(sample, 0);
		let v = fieldSpec.create(st);
		v = fieldSpec.update(v, {
			docChanged: false,
			selectionSet: false,
			startState: st,
			state: st,
			effects: [
				patchEffect.of({
					enabled: true,
					marks: [
						{ id: 'm0', statusId: 'pending', note: '', resolved: false, startLine: 0 },
						{ id: 'm1', statusId: 'pending', note: 'Check this detail', resolved: false, startLine: 2 },
						{ id: 'm2', statusId: 'issue', note: '', resolved: false, startLine: 4 },
					],
				}),
			],
		});
		const todo = S.nrCollectTodoItems(v);
		assertEq(todo.map((it) => it.nodeIndex), [0, 1, 2], '父标题、带备注子段、不同状态子段均应列出，同状态继承子段应折叠');
	});

	check('nrBuildPendingMarkdown 不导出已解决的段落备注（即使勾选了所属状态）', () => {
		const h = makePluginHarness('# Section\n\nParagraph text.', 0, 0);
		h.plugin.settings.exportOptions = {
			includeMemo: false,
			includeComments: true,
			includeStatusIds: ['confirmed'],
			includeAiPrompt: false,
		};
		h.patch({
			enabled: true,
			marks: [
				{ id: 'bm_res', statusId: 'confirmed', note: 'Already resolved note', resolved: true, startLine: 2 },
			],
		});
		const md = S.nrBuildPendingMarkdown(h.plugin, h.view, h.cm.state.field(S.nrStateField));
		assert(md.includes('Paragraph text.'), '勾选的状态段落本身应导出');
		assert(!md.includes('Already resolved note'), '已解决的段落备注不应泄露进导出结果');
	});

	check('nrGetExportOptions 与 tooltip 自动过滤已删除的状态 ID', () => {
		const h = makePluginHarness(text, 0, 0);
		h.plugin.settings.exportOptions = {
			includeMemo: false,
			includeComments: false,
			includeStatusIds: ['deleted_status_xyz', 'issue'],
			includeAiPrompt: false,
		};
		const cfg = S.nrGetExportOptions(h.plugin);
		assertEq(cfg.includeStatusIds, ['issue']);
		const tip = S.nrFormatExportTooltip(h.plugin);
		assert(!tip.includes('deleted_status_xyz'), '悬停提示不应残留已删除的状态 ID');
	});

	check('无关段落输入递增 rev 时，顶栏与抽屉签名保持稳定不重绘', () => {
		const h = makePluginHarness('# Heading\n\nUnmarked paragraph', 0, 0);
		const doc = {
			activeElement: null,
			addEventListener() {},
			removeEventListener() {},
			createElement(tag) {
				const el = makeFakeEl(doc);
				el.tagName = String(tag || 'div').toUpperCase();
				el.querySelectorAll = () => [];
				el.querySelector = () => null;
				return el;
			},
			querySelector: () => null,
			body: null,
		};
		doc.body = doc.createElement('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768 };
		const contentEl = doc.createElement('div');
		const topbar = doc.createElement('div');
		topbar.isConnected = true;
		const drawer = doc.createElement('div');
		drawer.isConnected = true;
		const drawerInner = doc.createElement('div');
		h.view.__nrShell = {
			topbar,
			drawer,
			drawerInner,
			contentEl,
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'todo',
			renderComp: null,
		};
		h.patch({ enabled: true });
		S.nrRefreshTopbar(h.plugin, h.view, h.cm.state.field(S.nrStateField));
		S.nrRefreshDrawer(h.plugin, h.view);
		const prevTopSig = h.view.__nrShell.topSig;
		const prevDrawerSig = h.view.__nrShell.drawerSig;
		const prevRev = h.cm.state.field(S.nrStateField).rev;

		// 模拟一次仅变更 rev 的文档输入（未改统计与标记内容）
		const nextVal = Object.assign({}, h.cm.state.field(S.nrStateField), { rev: prevRev + 1 });
		const origField = h.cm.state.field;
		h.cm.state.field = (f, req) => (f === S.nrStateField ? nextVal : origField.call(h.cm.state, f, req));
		S.nrRefreshTopbar(h.plugin, h.view, nextVal);
		S.nrRefreshDrawer(h.plugin, h.view);
		assertEq(h.view.__nrShell.topSig, prevTopSig);
		assertEq(h.view.__nrShell.drawerSig, prevDrawerSig);
	});

	check('nrFindInlineMarkAtPos 在重叠划词中优先命中更短的内层标记', () => {
		const outer = { id: 'outer', _from: 0, _to: 20, comment: '', isOrphaned: false };
		const inner = { id: 'inner', _from: 5, _to: 10, comment: 'detail', isOrphaned: false };
		const v = { inlineMarks: [outer, inner] };
		assertEq(S.nrFindInlineMarkAtPos(v, 7).id, 'inner');
		assertEq(S.nrFindInlineMarkAtPos(v, 2).id, 'outer');
		assertEq(S.nrFindInlineMarkAtPos(v, 25), null);
	});

	check('审阅关闭期间打开备忘后刷新视图不自动关闭，切到阅读视图才关闭', () => {
		const h = makePluginHarness(text, 0, 0);
		const doc = {
			activeElement: null,
			addEventListener() {},
			removeEventListener() {},
			createElement(tag) {
				const el = makeFakeEl(doc);
				el.tagName = String(tag || 'div').toUpperCase();
				el.querySelectorAll = () => [];
				el.querySelector = () => null;
				return el;
			},
			querySelector: () => null,
			body: null,
		};
		doc.body = doc.createElement('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, addEventListener() {}, removeEventListener() {} };
		const contentEl = doc.createElement('div');
		const topbar = doc.createElement('div');
		topbar.isConnected = true;
		const drawer = doc.createElement('div');
		h.view.contentEl = contentEl;
		h.view.getMode = () => 'source';
		h.view.__nrShell = { topbar, drawer, drawerInner: drawer, contentEl, topSig: '', drawerSig: '', drawerOpen: false, tab: 'todo', renderComp: null };
		h.patch({ enabled: false });
		S.nrOpenMemoPopover({ anchorEl: contentEl, doc, win: doc.defaultView, key: h.view.file.path, initialText: 'draft' });
		assertEq(S.nrIsMemoPopoverOpenFor(h.view.file.path), true);
		S.nrRefreshViewShell(h.plugin, h.view);
		assertEq(S.nrIsMemoPopoverOpenFor(h.view.file.path), true, '仍在编辑视图时不应因未开启审阅而自动关闭备忘');
		h.view.getMode = () => 'preview';
		S.nrRefreshViewShell(h.plugin, h.view);
		assertEq(S.nrIsMemoPopoverOpenFor(h.view.file.path), false, '切到阅读视图时应关闭备忘');
	});

	check('UI/UX 无障碍回归：导出浮层焦点陷阱、顶栏色点与卡片分离、备忘复位按钮', () => {
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement(tag) {
				const el = makeFakeEl(doc);
				el.tagName = String(tag || 'div').toUpperCase();
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.querySelectorAll = () => [];
				el.querySelector = () => null;
				return el;
			},
			querySelector: () => null,
			body: null,
		};
		doc.body = doc.createElement('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, addEventListener() {}, removeEventListener() {} };

		// 1) 导出浮层设 aria-modal 且绑定焦点陷阱 Tab 监听
		const h = makePluginHarness('# Heading\n\nBody text.', 0, 0);
		h.patch({
			enabled: true,
			marks: [{ id: 'bm_a11y', statusId: 'issue', note: 'Check this', resolved: false, startLine: 2 }],
		});
		const anchor = doc.createElement('button');
		anchor.isConnected = true;
		const expPop = S.nrOpenExportOptionsPopover(h.plugin, h.view, anchor);
		assertEq(expPop.el.getAttribute('aria-modal'), 'true', '导出浮层应设 aria-modal=true');
		assert(expPop.el.listeners && expPop.el.listeners.keydown && expPop.el.listeners.keydown.length > 0, '导出浮层应绑定焦点陷阱 keydown');
		S.nrCloseExportPopover();

		// 2) 顶栏彩色状态胶囊含 .nr-chip-dot；抽屉卡片为 article 且 .nr-card-main 与 .nr-card-actions 分离
		const contentEl = doc.createElement('div');
		const topbar = doc.createElement('div');
		topbar.isConnected = true;
		const drawer = doc.createElement('div');
		drawer.isConnected = true;
		const drawerInner = doc.createElement('div');
		h.view.contentEl = contentEl;
		h.view.getMode = () => 'source';
		h.view.__nrShell = { topbar, drawer, drawerInner, contentEl, topSig: '', drawerSig: '', drawerOpen: true, tab: 'todo', renderComp: null };
		S.nrRefreshTopbar(h.plugin, h.view, h.cm.state.field(S.nrStateField));
		const filters = topbar.children.find((c) => c.className === 'nr-topbar-filters');
		const issueChip = filters.children.find((c) => c.getAttribute('data-filter') === 'issue');
		assert(issueChip.children.some((c) => c.className === 'nr-chip-dot'), '顶栏彩色状态胶囊应渲染 .nr-chip-dot');

		S.nrRefreshDrawer(h.plugin, h.view);
		const list = drawerInner.children.find((c) => c.className === 'nr-drawer-list');
		const card = list.children.find((c) => c.className === 'nr-card');
		assert(card, '抽屉应渲染卡片');
		assertEq(card.getAttribute('role'), 'article', '卡片外层不应使用 role=button 嵌套子按钮');
		const cardMain = card.children.find((c) => c.className === 'nr-card-main');
		const cardActions = card.children.find((c) => c.className === 'nr-card-actions');
		assert(cardMain && cardMain.getAttribute('role') === 'button', '卡片主区应承担 role=button');
		assert(cardActions && cardActions.children.length > 0, '卡片操作按钮应作为主区的平级兄弟存在');

		// 3) 批注弹窗与备忘弹窗 textarea 改用 aria-labelledby 关联标题（避免 Obsidian 悬停弹黑气泡）；备忘在 custom 位置显示复位按钮且点击后隐藏
		const commentPop = S.nrOpenCommentPopover({ anchorEl: anchor, doc, win: doc.defaultView, title: 'Block note' });
		const commentArea = commentPop.el.children.find((c) => c.tagName === 'TEXTAREA');
		assertEq(commentArea.getAttribute('aria-labelledby'), commentPop.el.getAttribute('aria-labelledby'));
		assert(!commentArea.getAttribute('aria-label'), '批注 textarea 不应挂 aria-label 以免触发 Obsidian 悬停气泡');
		S.nrCloseActivePopover();

		let resetCalls = 0;
		const memoPop = S.nrOpenMemoPopover({
			anchorEl: anchor,
			doc,
			win: doc.defaultView,
			key: 'reset-btn.md',
			position: 'custom',
			customPos: { rx: 0.2, ry: 0.2 },
			initialText: 'memo text',
			onResetPosition: () => { resetCalls += 1; },
		});
		const memoBody = memoPop.el.children.find((c) => c.className === 'nr-memo-body');
		const memoArea = memoBody.children.find((c) => c.tagName === 'TEXTAREA');
		assertEq(memoArea.getAttribute('aria-labelledby'), memoPop.el.getAttribute('aria-labelledby'));
		assert(!memoArea.getAttribute('aria-label'), '备忘 textarea 不应挂 aria-label 以免触发 Obsidian 悬停气泡');
		const memoHead = memoPop.el.children.find((c) => c.className === 'nr-popover-head');
		const memoHeadActions = memoHead.children.find((c) => c.className === 'nr-popover-head-actions');
		const resetBtn = memoHeadActions.children.find((c) => String(c.className).includes('nr-memo-reset-pos-btn'));
		assert(resetBtn, '备忘标题栏应包含复位按钮');
		assertEq(resetBtn.style.display, '', 'custom 位置时应显示复位按钮');
		resetBtn.fire('click', { preventDefault() {}, stopPropagation() {} });
		assertEq(resetCalls, 1);
		assertEq(resetBtn.style.display, 'none', '点击复位后应隐藏复位按钮');
		S.nrCloseActivePopover();
	});

	await checkAsync('顶栏功能按钮可自定义显隐且联动分隔线与 AI 提示词跳转聚焦标记', async () => {
		const h = makePluginHarness('# Heading\n\nBody text.', 0, 0);
		h.plugin.loadData = async () => ({
			topbarTools: { furthest: false, dim: false, auto: false, markrest: false, memo: false, drawer: false, clear: true },
		});
		await h.plugin.loadSettings();
		assertEq(S.nrGetTopbarTools(h.plugin), {
			furthest: false,
			dim: false,
			auto: false,
			markrest: false,
			memo: false,
			drawer: false,
			clear: true,
		});

		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement(tag) {
				const el = makeFakeEl(doc);
				el.tagName = String(tag || 'div').toUpperCase();
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.querySelectorAll = () => [];
				el.querySelector = () => null;
				return el;
			},
			querySelector: () => null,
			body: null,
		};
		doc.body = doc.createElement('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, addEventListener() {}, removeEventListener() {} };

		const contentEl = doc.createElement('div');
		const topbar = doc.createElement('div');
		topbar.isConnected = true;
		const drawer = doc.createElement('div');
		h.view.contentEl = contentEl;
		h.view.getMode = () => 'source';
		h.view.__nrShell = { topbar, drawer, drawerInner: drawer, contentEl, topSig: '', drawerSig: '', drawerOpen: false, tab: 'todo', renderComp: null };
		h.patch({ enabled: true });

		// 只剩「清除」时，不应出现孤立分隔线
		S.nrRefreshTopbar(h.plugin, h.view, h.cm.state.field(S.nrStateField));
		const tools1 = topbar.children.find((c) => c.className === 'nr-topbar-tools');
		assert(tools1, '只留清除按钮时应渲染 tools 容器');
		assertEq(tools1.children.some((c) => c.className === 'nr-topbar-divider'), false, '只留清除按钮时不应有孤立分隔线');
		assertEq(tools1.children.length, 1);

		// 隐藏全部功能按钮时，整个 tools 容器不挂载
		topbar.children = [];
		h.plugin.settings.topbarTools.clear = false;
		S.nrRefreshTopbar(h.plugin, h.view, h.cm.state.field(S.nrStateField));
		assertEq(topbar.children.some((c) => c.className === 'nr-topbar-tools'), false, '全部隐藏时不应渲染空的 tools 容器');

		// 仅留 memo + clear 时，分隔线应正常出现
		topbar.children = [];
		h.plugin.settings.topbarTools.memo = true;
		h.plugin.settings.topbarTools.clear = true;
		S.nrRefreshTopbar(h.plugin, h.view, h.cm.state.field(S.nrStateField));
		const tools3 = topbar.children.find((c) => c.className === 'nr-topbar-tools');
		assert(tools3.children.some((c) => c.className === 'nr-topbar-divider'), '常规按钮与清除按钮同时显示时应保留分隔线');

		// 导出浮层编辑提示词按钮应标记自动聚焦
		h.plugin.manifest = { id: 'marginalia-review' };
		h.plugin.app.setting = { open() {}, openTabById() {} };
		const anchor = doc.createElement('button');
		anchor.isConnected = true;
		const pop = S.nrOpenExportOptionsPopover(h.plugin, h.view, anchor);
		const body = pop.el.children.find((c) => c.className === 'nr-export-body');
		const promptRow = body.children.find((c) => c.className === 'nr-export-prompt-row');
		const editBtn = promptRow.children.find((c) => c.className === 'nr-export-edit-btn');
		editBtn.fire('click', { preventDefault() {}, stopPropagation() {} });
		assertEq(h.plugin._focusAiPromptOnOpen, true, '点击编辑提示词应设置自动聚焦标记');
	});

	await checkAsync('loadSettings 迁移 autoIssueOnNote、自愈全未勾完成态，且 doneStatusId/issueStatusId 语义严格', async () => {
		const h = makePluginHarness('# H\n\nBody', 0, 0);
		// 旧 autoIssueOnNote: false -> autoNoteStatusId: ''
		h.plugin.loadData = async () => ({ autoIssueOnNote: false });
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.autoNoteStatusId, '');
		assertEq(h.plugin.autoNoteStatusId(), null);

		// 旧 autoIssueOnNote: true 且 issue 被勾成完成态 -> 自动落到最后一个非完成态 (pending)
		h.plugin.loadData = async () => ({
			autoIssueOnNote: true,
			statuses: [
				{ id: 'confirmed', label: '确认', color: '#4d9a78', icon: 'check', countsAsDone: true },
				{ id: 'pending', label: '待定', color: '#f59e0b', icon: 'clock', countsAsDone: false },
				{ id: 'issue', label: '跳过', color: '#94a3b8', icon: 'x', countsAsDone: true },
			],
		});
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.autoNoteStatusId, 'pending');
		assertEq(h.plugin.issueStatusId(), 'pending');

		// 全部未勾 countsAsDone -> loadSettings 自愈为第一个状态 countsAsDone = true
		h.plugin.loadData = async () => ({
			statuses: [
				{ id: 'a', label: 'A', color: '#111111', icon: 'circle', countsAsDone: false },
				{ id: 'b', label: 'B', color: '#222222', icon: 'circle', countsAsDone: false },
			],
		});
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.statuses[0].countsAsDone, true);

		// 若运行时手工清空 countsAsDone，doneStatusId 不得拿非完成态 list[0] 兜底
		h.plugin.settings.statuses.forEach((s) => (s.countsAsDone = false));
		assertEq(h.plugin.doneStatusId(), null);
	});

	await checkAsync('setBlockNote 对显式已确认段落也自动切换状态，关闭时不改动，已有待定态保留', async () => {
		const h = makePluginHarness('# H\n\nAlpha\n\nBeta\n\nGamma', 0, 0);
		h.plugin.settings.autoNoteStatusId = 'issue';
		const alpha = h.value.nodes.find((n) => n.rawHeadLine === 'Alpha');
		const beta = h.value.nodes.find((n) => n.rawHeadLine === 'Beta');
		const gamma = h.value.nodes.find((n) => n.rawHeadLine === 'Gamma');

		// Alpha 显式确认后写备注 → 应切到 issue
		await h.plugin.setBlockStatus(h.view, alpha.index, 'confirmed');
		await h.plugin.setBlockNote(h.view, alpha.index, 'Needs fix');
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[alpha.index].statusId, 'issue');

		// Beta 显式待定后写备注 → 保留 pending
		await h.plugin.setBlockStatus(h.view, beta.index, 'pending');
		await h.plugin.setBlockNote(h.view, beta.index, 'Check later');
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[beta.index].statusId, 'pending');

		// 关闭自动标记后，Gamma 显式确认写备注 → 保持 confirmed
		h.plugin.settings.autoNoteStatusId = '';
		await h.plugin.setBlockStatus(h.view, gamma.index, 'confirmed');
		await h.plugin.setBlockNote(h.view, gamma.index, 'Note only');
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[gamma.index].statusId, 'confirmed');
	});

	check('nrOpenClearDialog 在多完成态下显示「仅清除已完成标记」', () => {
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.focus = () => {};
				el.querySelectorAll = () => [];
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768 };

		S.nrSetLocale('zh');
		const h = makePluginHarness('# H\n\nBody', 0, 0);
		h.view.contentEl = makeFakeEl(doc);
		h.plugin.settings.statuses = [
			{ id: 'confirmed', label: '确认', color: '#4d9a78', icon: 'check', countsAsDone: true },
			{ id: 'skipped', label: '跳过', color: '#94a3b8', icon: 'skip-forward', countsAsDone: true },
			{ id: 'issue', label: '有问题', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
		];
		h.patch({ enabled: true, statuses: h.plugin.settings.statuses });
		const dlg = S.nrOpenClearDialog(h.plugin, h.view, h.view.contentEl);
		const actions = dlg.children.find((c) => c.className === 'nr-dialog-actions');
		const onlyDoneBtn = actions.children[1];
		assert(onlyDoneBtn.textContent.includes('仅清除已完成标记'), `多完成态文案错误：${onlyDoneBtn.textContent}`);
		S.nrCloseClearDialog();

		// 单完成态仍显示具体名称
		h.plugin.settings.statuses[1].countsAsDone = false;
		h.patch({ statuses: h.plugin.settings.statuses });
		const dlg2 = S.nrOpenClearDialog(h.plugin, h.view, h.view.contentEl);
		const actions2 = dlg2.children.find((c) => c.className === 'nr-dialog-actions');
		const onlyDoneBtn2 = actions2.children[1];
		assert(onlyDoneBtn2.textContent.includes('仅清除「确认」标记'), `单完成态文案错误：${onlyDoneBtn2.textContent}`);
		S.nrCloseClearDialog();
	});

	check('syncStatusCommands 按状态数量动态注册命令且保留前 3 个历史 ID', () => {
		const h = makePluginHarness('# H\n\nBody', 0, 0);
		const registered = new Map();
		h.plugin.addCommand = (cmd) => registered.set(cmd.id, cmd);
		h.plugin.removeCommand = (id) => registered.delete(id);
		h.plugin._makeMarkSlotCallback = (i) => () => i;

		// 2 个状态：不注册第 3 个空命令
		h.plugin.settings.statuses = [
			{ id: 'confirmed', label: 'OK', color: '#4d9a78', icon: 'check', countsAsDone: true },
			{ id: 'pending', label: 'Wait', color: '#f59e0b', icon: 'clock', countsAsDone: false },
		];
		h.plugin.syncStatusCommands();
		assertEq(Array.from(registered.keys()), ['mark-block-confirmed', 'mark-block-pending']);

		// 4 个状态：前 3 个沿用历史 ID，第 4 个用 mark-block-slot-4
		h.plugin.settings.statuses.push(
			{ id: 'issue', label: 'Issue', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
			{ id: 'later', label: 'Later', color: '#3b82f6', icon: 'clock', countsAsDone: false }
		);
		h.plugin.syncStatusCommands();
		assertEq(Array.from(registered.keys()), [
			'mark-block-confirmed',
			'mark-block-pending',
			'mark-block-issue',
			'mark-block-slot-4',
		]);
	});

	await checkAsync('顶栏筛选胶囊统一直接跳转且不展开抽屉，跳过同状态继承子项，支持跳到最远已标记', async () => {
		const sample = ['# Sec 1', '- child 1', '- child 2', '', '# Sec 2', '- child 3'].join('\n');
		const h = makePluginHarness(sample, 0, 0);
		const sec1 = h.value.nodes.find((n) => n.rawHeadLine === '# Sec 1');
		const sec2 = h.value.nodes.find((n) => n.rawHeadLine === '# Sec 2');
		const child3 = h.value.nodes.find((n) => n.rawHeadLine === '- child 3');
		await h.plugin.setBlockStatus(h.view, sec1.index, 'pending');
		await h.plugin.setBlockStatus(h.view, sec2.index, 'pending');

		const pulsed = [];
		h.plugin.pulseRange = (_v, from, to) => pulsed.push({ from, to });
		h.view.__nrShell = { drawerOpen: false };

		// 从 Sec 1（head=0）首次点击 pending 胶囊：不打开抽屉，跳过继承的 child 1/2 直接跳到 Sec 2
		S.nrHandleTopbarFilter(h.plugin, h.view, 'pending', null);
		assertEq(h.view.__nrShell.drawerOpen, false, '点击筛选胶囊不应自动展开抽屉');
		assertEq(pulsed[0].from, sec2.from);

		// 光标移到 Sec 2 后再点：跳过继承的 child 3，回绕到 Sec 1
		h.select(sec2.from, sec2.from);
		S.nrHandleTopbarFilter(h.plugin, h.view, 'pending', null);
		assertEq(pulsed[1].from, sec1.from);

		// 跳到最远已标记位置：命中 child 3（继承自 Sec 2）
		h.plugin.jumpToFurthestMarked(h.view);
		assertEq(pulsed[2].from, child3.from);
	});

	check('reconcileAutoNoteStatus 运行期迁回可用非完成态或空串，且 syncStatusCommands 无变化时跳过重注册', () => {
		const h = makePluginHarness('# H\n\nBody', 0, 0);
		h.plugin.settings.statuses = [
			{ id: 'confirmed', label: '确认', color: '#4d9a78', icon: 'check', countsAsDone: true },
			{ id: 'pending', label: '待定', color: '#f59e0b', icon: 'clock', countsAsDone: false },
			{ id: 'issue', label: '有问题', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
		];
		h.plugin.settings.autoNoteStatusId = 'issue';

		// 把当前 autoNoteStatusId 改勾为完成态 → 回退到剩余非完成态 pending
		h.plugin.settings.statuses[2].countsAsDone = true;
		h.plugin.reconcileAutoNoteStatus();
		assertEq(h.plugin.settings.autoNoteStatusId, 'pending');

		// 删除剩余非完成态 → 回退为空串 ''
		h.plugin.settings.statuses = h.plugin.settings.statuses.filter((s) => s.id !== 'pending');
		h.plugin.reconcileAutoNoteStatus();
		assertEq(h.plugin.settings.autoNoteStatusId, '');

		// syncStatusCommands 签名未变时不得重复 remove/addCommand
		let addCalls = 0;
		let removeCalls = 0;
		h.plugin._makeMarkSlotCallback = (i) => () => i;
		h.plugin.addCommand = () => { addCalls += 1; };
		h.plugin.removeCommand = () => { removeCalls += 1; };
		h.plugin.syncStatusCommands();
		assertEq(addCalls, 2);
		assertEq(removeCalls, 0);
		h.plugin.syncStatusCommands();
		assertEq(addCalls, 2, '状态与语言未变时不应重复注册命令');
		assertEq(removeCalls, 0, '状态与语言未变时不应重复注销命令');
		h.plugin.settings.statuses[0].label = '已确认';
		h.plugin.syncStatusCommands();
		assertEq(removeCalls, 2, '状态改名后应注销旧命令并重注册');
		assertEq(addCalls, 4);
	});

	await checkAsync('Shift+点击支持连续区间标记、层级去重、保留备注、反向区间与跨文件隔离', async () => {
		const rangeText = [
			'# Heading A',
			'',
			'- Child 1',
			'- Child 2',
			'',
			'# Heading B',
			'',
			'Sibling 1',
			'',
			'Sibling 2',
			'',
			'Sibling 3',
		].join('\n');
		const h = makePluginHarness(rangeText, 0, 0);
		const nodes = h.cm.state.field(S.nrStateField).nodes;
		assertEq(nodes.length, 7);

		// 子节点 1 先标 issue 并写备注，验证区间标记时去重且保留备注
		await h.plugin.setBlockStatus(h.cm, 1, 'issue');
		await h.plugin.setBlockNote(h.cm, 1, 'keep this note');
		await h.plugin.handleGutterClick(h.cm, 0);
		await h.plugin.handleGutterClick(h.cm, 2, { shiftKey: true });

		let v = h.cm.state.field(S.nrStateField);
		for (let i = 0; i <= 2; i++) {
			assertEq(v.effective[i].statusId, 'confirmed', `节点 ${i} 应生效为 confirmed`);
		}
		const m1 = v.marks.find((m) => m._nodeIndex === 1);
		assert(m1 && m1.note === 'keep this note', '子节点备注应保留');
		assertEq(m1.statusId, null, '已被区间祖先覆盖的子节点不应保留冗余显式状态');
		assert(!v.marks.find((m) => m._nodeIndex === 2), '已被区间祖先覆盖的空子节点不应落标');

		// 反向区间（锚点在上一步停在 2，Shift+点击 0 改为 pending）
		await h.plugin.setBlockStatus(h.cm, 0, 'pending', { shiftKey: true });
		v = h.cm.state.field(S.nrStateField);
		for (let i = 0; i <= 2; i++) {
			assertEq(v.effective[i].statusId, 'pending', `反向区间节点 ${i} 应生效为 pending`);
		}
		assertEq(v.marks.find((m) => m._nodeIndex === 1).note, 'keep this note', '反向区间应保留备注');

		// 取消起点后 Shift+点击终点：批量清空区间状态但保留备注
		await h.plugin.setBlockNote(h.cm, 5, 'sibling note');
		await h.plugin.setBlockStatus(h.cm, 4, 'confirmed');
		await h.plugin.setBlockStatus(h.cm, 6, 'confirmed');
		await h.plugin.handleGutterClick(h.cm, 4); // 取消 4 -> cleared: true
		await h.plugin.handleGutterClick(h.cm, 6, { shiftKey: true });
		v = h.cm.state.field(S.nrStateField);
		for (let i = 4; i <= 6; i++) {
			assertEq(v.effective[i].statusId, null, `节点 ${i} 状态应被清空`);
		}
		const m5 = v.marks.find((m) => m._nodeIndex === 5);
		assert(m5 && m5.note === 'sibling note' && m5.statusId === null, '清空区间时应保留备注并清状态');
		assert(!v.marks.find((m) => m._nodeIndex === 4), '清空区间应移除无备注标记 4');
		assert(!v.marks.find((m) => m._nodeIndex === 6), '清空区间应移除无备注标记 6');

		// 跨文件隔离：锚点停在原文件节点 4，切路径后 Shift+点击 6 仅标记节点 6
		await h.plugin.handleGutterClick(h.cm, 4);
		h.view.file.path = 'notes/other.md';
		await h.plugin.handleGutterClick(h.cm, 6, { shiftKey: true });
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[6].statusId, 'confirmed', '切文件后 Shift+点击应单标当前节点');
		assertEq(v.effective[5].statusId, null, '跨文件不应误连标中间节点');

		// 退出 anchor.cleared 陷阱：清空区间后全程按住 Shift 点未标起点再点终点，仍能正常连标
		await h.plugin.handleGutterClick(h.cm, 6); // 取消 6 -> cleared: true
		await h.plugin.handleGutterClick(h.cm, 4, { shiftKey: true }); // 4 未标 → 应重新标 confirmed
		await h.plugin.handleGutterClick(h.cm, 6, { shiftKey: true }); // 连标 4..6
		v = h.cm.state.field(S.nrStateField);
		for (let i = 4; i <= 6; i++) {
			assertEq(v.effective[i].statusId, 'confirmed', `cleared 后按住 Shift 起标节点 ${i} 应为 confirmed`);
		}

		// clearAll 重置锚点：清空后全程按住 Shift 点起点 4 与终点 6 立即生效
		h.plugin.store.removeBackup = async () => {};
		await h.plugin.clearAll(h.view, 'all');
		assertEq(h.plugin.lastGutterAnchor, null, 'clearAll 应重置 lastGutterAnchor');
		await h.plugin.handleGutterClick(h.cm, 4, { shiftKey: true });
		await h.plugin.handleGutterClick(h.cm, 6, { shiftKey: true });
		v = h.cm.state.field(S.nrStateField);
		for (let i = 4; i <= 6; i++) {
			assertEq(v.effective[i].statusId, 'confirmed', `clearAll 后全程按住 Shift 节点 ${i} 应为 confirmed`);
		}
	});

	await checkAsync('paragraphSplit 在 blank / single / auto 间实时切换并重水合标记', async () => {
		const transcript = 'Speaker1 00:02\n第一句。\nSpeaker2 00:03\n第二句。';
		const h = makePluginHarness(transcript, 0, 0);
		h.plugin.app.vault.getConfig = (k) => (k === 'strictLineBreaks' ? false : undefined);

		// blank：4 行合并为 1 块
		h.plugin.settings.paragraphSplit = 'blank';
		h.plugin.refreshView(h.view);
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.nodes.length, 1, 'blank 模式应合并为 1 块');
		await h.plugin.setBlockStatus(h.cm, 0, 'pending');

		// single：拆成 4 块并保留原有标记（重锚到首行）
		h.plugin.settings.paragraphSplit = 'single';
		h.plugin.refreshView(h.view);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.nodes.length, 4, 'single 模式应拆为 4 块');
		assertEq(v.effective[0].statusId, 'pending', '切换后原有标记应重水合到首块');

		// auto + strictLineBreaks: true → 合并回 1 块
		h.plugin.app.vault.getConfig = (k) => (k === 'strictLineBreaks' ? true : undefined);
		h.plugin.settings.paragraphSplit = 'auto';
		h.plugin.refreshView(h.view);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.nodes.length, 1, 'auto 且开启严格换行时应合并为 1 块');
		assertEq(v.effective[0].statusId, 'pending', '合并后标记仍应保留');

		// auto + strictLineBreaks: false → 拆回 4 块
		h.plugin.app.vault.getConfig = (k) => (k === 'strictLineBreaks' ? false : undefined);
		h.plugin.refreshView(h.view);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.nodes.length, 4, 'auto 且关闭严格换行时应拆为 4 块');
	});

	check('备注/备忘浮窗关闭不触发滚动，点外部关闭不抢回旧焦点', () => {
		const makeNode = (tag) => {
			const el = makeFakeEl(doc);
			el.tagName = String(tag || 'div').toUpperCase();
			el.value = '';
			el.focus = () => {
				doc.activeElement = el;
			};
			el.setSelectionRange = () => {};
			el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
			el.querySelectorAll = () => [];
			return el;
		};
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) {
				(this.listeners[type] || (this.listeners[type] = [])).push(fn);
			},
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const idx = list.indexOf(fn);
				if (idx >= 0) list.splice(idx, 1);
			},
			createElement: makeNode,
		};
		doc.body = makeNode('body');
		doc.defaultView = {
			innerWidth: 1024,
			innerHeight: 768,
			setTimeout: () => 0,
			clearTimeout: () => {},
		};
		const focusCalls = [];
		const prevFocus = makeNode('div');
		prevFocus.isConnected = true;
		prevFocus.focus = (opts) => {
			focusCalls.push(opts);
			doc.activeElement = prevFocus;
		};
		const anchorEl = makeNode('span');
		anchorEl.isConnected = true;
		anchorEl.getBoundingClientRect = () => ({ left: 100, right: 120, top: 100, bottom: 120, width: 20, height: 20 });

		// 1. 备注浮窗点击关闭按钮 → 归还焦点且 preventScroll: true
		doc.activeElement = prevFocus;
		const pop1 = S.nrOpenCommentPopover({
			anchorEl,
			doc,
			win: doc.defaultView,
			title: 'Note',
			initialText: 'hello',
		});
		const headActions = pop1.el.children[0].children.find((c) => c.className === 'nr-popover-head-actions');
		const closeBtn = headActions.children.find((c) => c.className === 'nr-popover-x');
		assert(closeBtn, '未找到备注浮窗关闭按钮');
		closeBtn.fire('click', { preventDefault() {}, stopPropagation() {} });
		assertEq(focusCalls.length, 1, '点击关闭按钮应归还焦点');
		assertEq(focusCalls[0], { preventScroll: true }, '关闭备注浮窗必须 preventScroll: true');

		// 2. 备注浮窗点外部关闭 → 不抢回旧焦点
		focusCalls.length = 0;
		doc.activeElement = prevFocus;
		S.nrOpenCommentPopover({
			anchorEl,
			doc,
			win: doc.defaultView,
			title: 'Note',
			initialText: 'hello',
		});
		const outside = makeNode('p');
		for (const fn of (doc.listeners.pointerdown || []).slice()) {
			fn({ target: outside });
		}
		assertEq(focusCalls.length, 0, '点外部关闭备注浮窗不应抢回旧焦点');

		// 3. 备忘浮窗关闭 → 归还焦点且 preventScroll: true
		focusCalls.length = 0;
		doc.activeElement = prevFocus;
		const memo = S.nrOpenMemoPopover({
			anchorEl,
			doc,
			win: doc.defaultView,
			key: 'notes/test.md',
			initialText: 'memo',
			onSave() {},
		});
		memo.close();
		assertEq(focusCalls.length, 1, '关闭备忘浮窗应归还焦点');
		assertEq(focusCalls[0], { preventScroll: true }, '关闭备忘浮窗必须 preventScroll: true');
	});

	await checkAsync('顶栏批注胶囊统一计入未解决段落备注与划词批注并可逐条跳转', async () => {
		const noteText = ['# Heading', '', 'Alpha sentence here.', '', 'Beta sentence here.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.view.__nrShell = {
			topbar: makeFakeEl(fakeDoc),
			drawer: makeFakeEl(fakeDoc),
			drawerInner: makeFakeEl(fakeDoc),
			contentEl: makeFakeEl(fakeDoc),
			topSig: '',
			drawerSig: '',
			drawerOpen: false,
			tab: 'todo',
		};
		h.view.__nrShell.topbar.ownerDocument = fakeDoc;
		h.view.__nrShell.drawer.ownerDocument = fakeDoc;

		const getCommentsChip = () => {
			const filtersList = h.view.__nrShell.topbar.children.filter((c) => c.className === 'nr-topbar-filters');
			const filters = filtersList[filtersList.length - 1];
			return filters.children.find((c) => c.getAttribute('data-filter') === 'inline');
		};
		const getChipCount = (chip) =>
			Number(chip.children.find((c) => c.className === 'nr-chip-count').textContent);

		// 1. 容器标题上的段落备注也计入顶栏批注胶囊，aria-label 明确未解决语义
		await h.plugin.setBlockNote(h.cm, 0, 'Heading note');
		let v = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, v);
		let chip = getCommentsChip();
		assertEq(getChipCount(chip), 1, '段落备注应计入顶栏批注数量');
		assert(/未解决|Unresolved/i.test(chip.getAttribute('aria-label')), `aria-label 应说明未解决：${chip.getAttribute('aria-label')}`);

		// 2. 再加一条未解决划词批注 → 计数变 2
		const from = noteText.indexOf('Beta');
		h.select(from, from + 4);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#facc15');
		const inlineId = h.cm.state.field(S.nrStateField).inlineMarks[0].id;
		await h.plugin.setInlineComment(h.cm, inlineId, 'Inline note');
		v = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, v);
		assertEq(getChipCount(getCommentsChip()), 2, '顶栏批注应合计段落备注与划词批注');

		// 3. jumpToNextOfKind('inline') 按文档顺序依次跳段落备注与划词批注
		const pulsed = [];
		h.plugin.pulseRange = (_view, f, t) => pulsed.push([f, t]);
		h.select(0, 0);
		h.plugin.jumpToNextOfKind(h.cm, 'inline'); // head=0, 应跳到 from > 0 的划词批注（heading from=0）
		assertEq(pulsed[0], [from, from + 4], '从开头跳转应命中下一处划词批注');
		h.select(from, from);
		h.plugin.jumpToNextOfKind(h.cm, 'inline'); // 回绕到段落备注（节点 0）
		assertEq(pulsed[1], [v.nodes[0].from, v.nodes[0].to], '末尾跳转应回绕到段落备注');

		// 4. 段落备注标为已解决 → 顶栏降回 1，侧栏批注 Tab 仍保留 2
		await h.plugin.toggleBlockActionResolved(h.cm, 0);
		v = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, v);
		assertEq(getChipCount(getCommentsChip()), 1, '已解决段落备注不应再计入顶栏未解决批注');
		assertEq(S.nrCollectCommentItems(v).length, 2, '侧栏批注 Tab 应保留已解决项');
	});

	await checkAsync('备注解决解耦、改措辞与切状态不复活已解决备注', async () => {
		const noteText = ['# Title', '', 'First paragraph.', '', 'Second paragraph.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		await h.plugin.setBlockStatus(h.cm, 1, 'issue');
		await h.plugin.setBlockNote(h.cm, 1, 'Original note');
		let v = h.cm.state.field(S.nrStateField);
		const markId = v.marks.find((m) => m._nodeIndex === 1).id;

		// 1. toggleBlockNoteResolved / resolveItem(noteOnly) 只切 resolved，不改 statusId
		await h.plugin.resolveItem(h.view, 'block', markId, { noteOnly: true });
		v = h.cm.state.field(S.nrStateField);
		let m = v.marks.find((x) => x.id === markId);
		assertEq(m.resolved, true, 'noteOnly 应把备注标为已解决');
		assertEq(m.statusId, 'issue', 'noteOnly 不应改动段落审阅状态');

		// 2. 修改已有已解决备注措辞 → 保留 resolved 与原 statusId
		h.plugin.settings.autoNoteStatusId = 'pending';
		await h.plugin.setBlockNote(h.cm, 1, 'Edited note', markId);
		v = h.cm.state.field(S.nrStateField);
		m = v.marks.find((x) => x.id === markId);
		assertEq(m.note, 'Edited note');
		assertEq(m.resolved, true, '改措辞不应重置 resolved');
		assertEq(m.statusId, 'issue', '改措辞不应重新触发自动改态');

		// 3. 切换段落状态 → 不把已解决备注打回未解决
		await h.plugin.setBlockStatus(h.cm, 1, 'confirmed');
		v = h.cm.state.field(S.nrStateField);
		m = v.marks.find((x) => x.id === markId);
		assertEq(m.statusId, 'confirmed');
		assertEq(m.resolved, true, '切换段落状态不应复活已解决备注');
	});

	await checkAsync('autoInlineCommentStatusId 仅在写入非空批注时自动标记所属段落', async () => {
		const noteText = ['First paragraph here.', '', 'Second paragraph here.', '', 'Third paragraph here.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.plugin.loadData = async () => ({});
		await h.plugin.loadSettings();
		assertEq(h.plugin.settings.autoInlineCommentStatusId, '', '默认应为不自动标记');

		h.plugin.settings.autoInlineCommentStatusId = 'issue';
		// 1. 纯高亮不触发
		const f1 = noteText.indexOf('First');
		h.select(f1, f1 + 5);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#facc15');
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[0].statusId, null, '纯高亮不应自动标记段落');

		// 2. 写入非空批注触发（未标记 → issue）
		const im1 = v.inlineMarks[0].id;
		await h.plugin.setInlineComment(h.cm, im1, 'Fix wording');
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[0].statusId, 'issue', '写入非空行内批注应自动标为 issue');

		// 3. 已完成段落写入非空批注 → 改为 issue
		await h.plugin.setBlockStatus(h.cm, 1, 'confirmed');
		const f2 = noteText.indexOf('Second');
		h.select(f2, f2 + 6);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#facc15');
		const im2 = h.cm.state.field(S.nrStateField).inlineMarks.find((x) => x._from === f2).id;
		await h.plugin.setInlineComment(h.cm, im2, 'Re-check');
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[1].statusId, 'issue', '已完成段落写入非空批注应自动标为 issue');

		// 4. 已是其他非完成态（pending）→ 保持不变
		await h.plugin.setBlockStatus(h.cm, 2, 'pending');
		const f3 = noteText.indexOf('Third');
		h.select(f3, f3 + 5);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#facc15');
		const im3 = h.cm.state.field(S.nrStateField).inlineMarks.find((x) => x._from === f3).id;
		await h.plugin.setInlineComment(h.cm, im3, 'Keep pending');
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[2].statusId, 'pending', '已有未完成态时不应覆盖');
	});

	check('topbarChips 可单独隐藏进度条与各分类/批注胶囊，断开锚点仍兜底 fixed 定位', () => {
		const h = makePluginHarness('# H\n\nBody.', 0, 0);
		h.view.__nrShell = {
			topbar: makeFakeEl(fakeDoc),
			drawer: makeFakeEl(fakeDoc),
			drawerInner: makeFakeEl(fakeDoc),
			contentEl: makeFakeEl(fakeDoc),
			topSig: '',
			drawerSig: '',
			drawerOpen: false,
			tab: 'todo',
		};
		h.view.__nrShell.topbar.ownerDocument = fakeDoc;
		h.plugin.settings.topbarChips = { progress: false, unmarked: false, pending: false, comments: false };
		const v = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, v);
		const bar = h.view.__nrShell.topbar;
		assert(!bar.children.some((c) => c.className === 'nr-topbar-progress'), '隐藏 progress 后不应渲染进度条');
		const filters = bar.children.find((c) => c.className === 'nr-topbar-filters');
		assert(filters, '仍有未隐藏的状态胶囊 issue');
		const ids = filters.children.map((c) => c.getAttribute('data-filter'));
		assertEq(ids, ['issue'], '仅应保留未隐藏的 issue 胶囊');

		// 断开的旧锚点仍应调用 nrPlaceFloating 并设为 position: fixed
		const makeNode = (tag) => {
			const el = makeFakeEl(doc);
			el.tagName = String(tag || 'div').toUpperCase();
			el.value = '';
			el.focus = () => {};
			el.setSelectionRange = () => {};
			el.contains = (t) => t === el;
			el.querySelectorAll = () => [];
			return el;
		};
		const doc = {
			activeElement: null,
			addEventListener() {},
			removeEventListener() {},
			createElement: makeNode,
		};
		doc.body = makeNode('body');
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, setTimeout: () => 0, clearTimeout: () => {} };
		const deadAnchor = makeNode('span');
		deadAnchor.isConnected = false;
		const pop = S.nrOpenCommentPopover({
			anchorEl: deadAnchor,
			doc,
			win: doc.defaultView,
			title: 'Note',
		});
		assertEq(pop.el.style.position, 'fixed', '锚点断开时也必须兜底设为 fixed 定位');
		pop.close();
	});

	await checkAsync('抽屉批注 Tab 支持全部/未解决/已解决二级筛选', async () => {
		const noteText = ['First paragraph.', '', 'Second paragraph.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.view.__nrShell = {
			topbar: makeFakeEl(fakeDoc),
			drawer: makeFakeEl(fakeDoc),
			drawerInner: makeFakeEl(fakeDoc),
			contentEl: makeFakeEl(fakeDoc),
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'comments',
			commentFilter: 'all',
		};
		h.view.__nrShell.topbar.ownerDocument = fakeDoc;
		h.view.__nrShell.drawer.ownerDocument = fakeDoc;

		await h.plugin.setBlockNote(h.cm, 0, 'Open block note');
		const from = noteText.indexOf('Second');
		h.select(from, from + 6);
		await h.plugin.applyInlineStyle(h.cm, 'highlight', '#facc15');
		const imId = h.cm.state.field(S.nrStateField).inlineMarks[0].id;
		await h.plugin.setInlineComment(h.cm, imId, 'Resolved inline');
		await h.plugin.toggleInlineResolved(h.cm, imId);

		const v = h.cm.state.field(S.nrStateField);
		assertEq(S.nrCollectCommentItems(v).length, 2);
		assertEq(S.nrCollectCommentItems(v, 'all').length, 2);
		assertEq(S.nrCollectCommentItems(v, 'open').length, 1);
		assertEq(S.nrCollectCommentItems(v, 'resolved').length, 1);

		const renderFresh = () => {
			h.view.__nrShell.drawerInner.children = [];
			h.view.__nrShell.drawerSig = '';
			S.nrRefreshDrawer(h.plugin, h.view);
			return h.view.__nrShell.drawerInner;
		};

		let inner = renderFresh();
		const sub = inner.children.find((c) => c.className === 'nr-drawer-subfilters');
		assert(sub && sub.children.length === 3, '批注 Tab 应渲染 3 个二级筛选按钮');
		assertEq(inner.children.find((c) => c.className === 'nr-drawer-list').children.length, 2, 'all 应显示 2 条');

		h.view.__nrShell.commentFilter = 'open';
		inner = renderFresh();
		assertEq(inner.children.find((c) => c.className === 'nr-drawer-list').children.length, 1, 'open 应显示 1 条');

		h.view.__nrShell.commentFilter = 'resolved';
		inner = renderFresh();
		assertEq(inner.children.find((c) => c.className === 'nr-drawer-list').children.length, 1, 'resolved 应显示 1 条');

		// 全部解决后再切 open → 应显示空态文案
		await h.plugin.toggleBlockNoteResolved(h.cm, 0);
		h.view.__nrShell.commentFilter = 'open';
		inner = renderFresh();
		const emptyEl = inner.children.find((c) => c.className === 'nr-drawer-list').children[0];
		assertEq(emptyEl.className, 'nr-drawer-empty', 'open 无结果时应展示空态');
		assert(/未解决|unresolved/i.test(emptyEl.textContent), `空态文案不对：${emptyEl.textContent}`);

		// todo Tab 不显示二级筛选
		h.view.__nrShell.tab = 'todo';
		inner = renderFresh();
		assert(!inner.children.some((c) => c.className === 'nr-drawer-subfilters'), '待处理 Tab 不应渲染二级筛选');
	});

	await checkAsync('解耦回归：待处理/全部 Tab 解决按钮、标完剩余与自动标记不复活已解决备注', async () => {
		const noteText = ['Alpha paragraph.', '', 'Beta paragraph.', '', 'Gamma paragraph.', '', 'Delta paragraph.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.view.__nrShell = {
			topbar: makeFakeEl(fakeDoc),
			drawer: makeFakeEl(fakeDoc),
			drawerInner: makeFakeEl(fakeDoc),
			contentEl: makeFakeEl(fakeDoc),
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'todo',
			commentFilter: 'all',
		};
		h.view.__nrShell.topbar.ownerDocument = fakeDoc;
		h.view.__nrShell.drawer.ownerDocument = fakeDoc;

		const renderFresh = () => {
			h.view.__nrShell.drawerInner.children = [];
			h.view.__nrShell.drawerSig = '';
			S.nrRefreshDrawer(h.plugin, h.view);
			return h.view.__nrShell.drawerInner.children.find((c) => c.className === 'nr-drawer-list');
		};
		const findCardById = (list, id) => list.children.find((c) => c.getAttribute('data-id') === id);
		const resolveBtnOf = (card) =>
			card.children.find((c) => c.className === 'nr-card-actions').children.find((b) => b.getAttribute('data-act') === 'resolve');
		const badgesTextOf = (card) => {
			const main = card.children.find((c) => c.className === 'nr-card-main');
			const row = main.children.find((c) => c.className === 'nr-card-badges');
			return row ? row.children.map((b) => b.textContent).join('|') : '';
		};

		// 1a. issue + noteOnly 解决备注 → 待处理 Tab 仍为未解决，点一次 resolveItem 直接标 confirmed（不复活备注）
		await h.plugin.setBlockStatus(h.cm, 0, 'issue');
		await h.plugin.setBlockNote(h.cm, 0, 'Fix typo');
		let v = h.cm.state.field(S.nrStateField);
		const id0 = v.marks.find((m) => m._nodeIndex === 0).id;
		await h.plugin.resolveItem(h.view, 'block', id0, { noteOnly: true });
		let list = renderFresh();
		let card0 = findCardById(list, id0);
		assert(card0, 'issue 段落即使备注已解决仍应留在待处理 Tab');
		assertEq(resolveBtnOf(card0).getAttribute('data-resolved'), '0', '待处理 Tab 解决按钮应为未解决状态');
		await h.plugin.resolveItem(h.view, 'block', id0);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.find((m) => m.id === id0).statusId, 'confirmed', '点一次应把段落标为 confirmed');
		assertEq(v.marks.find((m) => m.id === id0).resolved, true, '不应把已解决备注打回未解决');

		// 1b. 无备注 issue 解决后再改回 issue（残留 resolved=true）→ 无「已解决」徽章，btn=0，点一次即解决
		await h.plugin.setBlockStatus(h.cm, 1, 'issue');
		await h.plugin.toggleBlockActionResolved(h.cm, 1);
		await h.plugin.setBlockStatus(h.cm, 1, 'issue');
		v = h.cm.state.field(S.nrStateField);
		const id1 = v.marks.find((m) => m._nodeIndex === 1).id;
		list = renderFresh();
		const card1 = findCardById(list, id1);
		assert(!/已解决|Resolved/i.test(badgesTextOf(card1)), `无备注 issue 不应显示已解决徽章：${badgesTextOf(card1)}`);
		assertEq(resolveBtnOf(card1).getAttribute('data-resolved'), '0', '残留 resolved=true 的 issue 按钮应为未解决');
		await h.plugin.toggleBlockActionResolved(h.cm, 1);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.find((m) => m.id === id1).statusId, 'confirmed', '点一次即可解决');

		// 1c. 全部 Tab 中边槽直标 confirmed（resolved=false）→ 按钮应为 data-resolved=1，点一次撤回为 issue
		await h.plugin.setBlockStatus(h.cm, 2, 'confirmed');
		v = h.cm.state.field(S.nrStateField);
		const id2 = v.marks.find((m) => m._nodeIndex === 2).id;
		h.view.__nrShell.tab = 'all';
		list = renderFresh();
		const card2 = findCardById(list, id2);
		assertEq(resolveBtnOf(card2).getAttribute('data-resolved'), '1', '全部 Tab 中 confirmed 应显示为已解决');
		await h.plugin.toggleBlockActionResolved(h.cm, 2);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.find((m) => m.id === id2).statusId, 'issue', '再次切换应撤回为 issue');

		// 2. 纯备注且已解决 → markRemainingAsDone 与 autoMarkTick 不复活 resolved
		h.plugin.settings.autoNoteStatusId = '';
		await h.plugin.setBlockNote(h.cm, 3, 'Resolved pure note');
		await h.plugin.toggleBlockNoteResolved(h.cm, 3);
		v = h.cm.state.field(S.nrStateField);
		const id3 = v.marks.find((m) => m._nodeIndex === 3).id;
		assertEq(v.marks.find((m) => m.id === id3).resolved, true);
		await h.plugin.markRemainingAsDone(h.view);
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.marks.find((m) => m.id === id3).statusId, 'confirmed', 'markRemainingAsDone 应补上完成态');
		assertEq(v.marks.find((m) => m.id === id3).resolved, true, 'markRemainingAsDone 不应复活已解决备注');

		// autoMarkTick 也不复活已解决纯备注
		const h2 = makePluginHarness('Solo paragraph.', 0, 0);
		h2.plugin.settings.autoNoteStatusId = '';
		await h2.plugin.setBlockNote(h2.cm, 0, 'Checked');
		await h2.plugin.toggleBlockNoteResolved(h2.cm, 0);
		h2.patch({ autoMark: true, enabled: true });
		h2.cm.coordsAtPos = () => ({ top: 10, bottom: 30, left: 0, right: 100 });
		h2.cm.viewport = { from: 0, to: 15 };
		const prevDoc = fakeDoc.hasFocus;
		fakeDoc.hasFocus = () => true;
		try {
			h2.plugin.autoMarkTick(h2.view, 1000);
			h2.plugin.autoMarkTick(h2.view, 3000);
		} finally {
			fakeDoc.hasFocus = prevDoc;
		}
		v = h2.cm.state.field(S.nrStateField);
		assertEq(v.marks[0].statusId, 'confirmed', 'autoMarkTick 应自动标记完成态');
		assertEq(v.marks[0].resolved, true, 'autoMarkTick 不应复活已解决备注');
	});

	await checkAsync('ensureReady 在 nodesStale 时刷新段落树', async () => {
		const h = makePluginHarness('First line.', 0, 0);
		h.patch({ key: h.view.file.path, enabled: false, marks: [], inlineMarks: [] });
		h.plugin.store.loaded.add(h.view.file.path);
		const updated = 'First line.\n\nSecond newly typed paragraph.';
		h.change(updated, [{ fromA: 11, toA: 11, fromB: 11, toB: updated.length }]);
		// 同步更新 mock state.doc 以模拟真实 CM6 事务后的最新文档
		h.cm.state.doc = makeDoc(updated);
		assertEq(h.cm.state.field(S.nrStateField).nodesStale, true, '关闭期间编辑应标记 nodesStale');
		await h.plugin.ensureReady(h.view);
		const v = h.cm.state.field(S.nrStateField);
		assertEq(v.nodesStale, false, 'ensureReady 后 nodesStale 应清除');
		assertEq(v.nodes.length, 2, 'ensureReady 后应解析出新增的第二段');
		const pos = updated.indexOf('Second');
		h.select(pos, pos);
		assertEq(S.nrBlockIndexAtCursor(h.cm.state), 1, '光标在新段落时应命中节点 1');
	});

	await checkAsync('顶栏批注胶囊排除失锚划词批注，清除弹窗含纯备注提醒，全隐藏顶栏塌陷为 0', async () => {
		const noteText = ['First paragraph.', '', 'Second paragraph.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.view.__nrShell = {
			topbar: makeFakeEl(fakeDoc),
			drawer: makeFakeEl(fakeDoc),
			drawerInner: makeFakeEl(fakeDoc),
			contentEl: makeFakeEl(fakeDoc),
			topSig: '',
			drawerSig: '',
			drawerOpen: false,
			tab: 'todo',
		};
		h.view.__nrShell.topbar.ownerDocument = fakeDoc;
		h.view.__nrShell.drawer.ownerDocument = fakeDoc;

		// #4 失锚划词批注不计入顶栏批注胶囊，但阻止 allDone
		await h.plugin.setBlockStatus(h.cm, 0, 'confirmed');
		await h.plugin.setBlockStatus(h.cm, 1, 'confirmed');
		h.patch({
			inlineMarks: [
				{
					id: 'im_orphan',
					styles: ['highlight'],
					color: '#f59e0b',
					comment: 'Ghost comment',
					resolved: false,
					isOrphaned: true,
					startLine: 0,
					startChar: 0,
					endLine: 0,
					endChar: 5,
					selectedText: 'Gone',
				},
			],
		});
		let v = h.cm.state.field(S.nrStateField);
		S.nrRefreshTopbar(h.plugin, h.view, v);
		const filters = h.view.__nrShell.topbar.children.find((c) => c.className === 'nr-topbar-filters');
		const commentsChip = filters.children.find((c) => c.getAttribute('data-filter') === 'inline');
		const chipCount = Number(commentsChip.children.find((c) => c.className === 'nr-chip-count').textContent);
		assertEq(chipCount, 0, '失锚划词批注不应计入可跳转的顶栏批注胶囊');
		const progressEl = h.view.__nrShell.topbar.children.find((c) => c.className === 'nr-topbar-progress');
		const progressText = progressEl.children.find((c) => c.className.includes('nr-progress-text')).textContent;
		assert(!/All done|全部完成/.test(progressText), `存在未解决失锚批注时不应误判全部完成：${progressText}`);

		// #8 全部隐藏顶栏项 → contentEl 带 nr-topbar-empty，重新开启任一项则移除
		h.plugin.settings.topbarChips = { progress: false, unmarked: false, pending: false, issue: false, comments: false };
		h.plugin.settings.topbarTools = { furthest: false, dim: false, auto: false, markrest: false, memo: false, drawer: false, clear: false };
		h.view.__nrShell.topbar.children = [];
		h.view.__nrShell.topSig = '';
		S.nrRefreshTopbar(h.plugin, h.view, v);
		assertEq(h.view.__nrShell.topbar.children.length, 0, '全部隐藏后顶栏应无子元素');
		assertEq(h.view.__nrShell.contentEl.classList.contains('nr-topbar-empty'), true, '全空顶栏应加 nr-topbar-empty');
		h.plugin.settings.topbarChips.progress = true;
		h.view.__nrShell.topbar.children = [];
		S.nrRefreshTopbar(h.plugin, h.view, v);
		assertEq(h.view.__nrShell.contentEl.classList.contains('nr-topbar-empty'), false, '恢复任一项应移除 nr-topbar-empty');

		// #6 仅有未解决纯备注时，清除弹窗仍应渲染 .nr-dialog-warn
		const h3 = makePluginHarness('# Heading\n\nBody.', 0, 0);
		h3.plugin.settings.autoNoteStatusId = '';
		await h3.plugin.setBlockNote(h3.cm, 0, 'Unresolved heading note');
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement() {
				const el = makeFakeEl(doc);
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.focus = () => {};
				el.querySelectorAll = () => [];
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768 };
		h3.view.contentEl = makeFakeEl(doc);
		const dlg = S.nrOpenClearDialog(h3.plugin, h3.view, h3.view.contentEl);
		const warn = dlg.children.find((c) => c.className === 'nr-dialog-warn');
		assert(warn, '仅含未解决段落纯备注时，清除弹窗也应显示风险警告');
		S.nrCloseClearDialog();
	});

	await checkAsync('openInlineCommentForSelection 遵循 autoInlineCommentStatusId 并避开 frontmatter / 前导空行', async () => {
		const noteText = ['---', 'title: Test', '---', '', 'First paragraph.', '', 'Second paragraph.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.plugin.settings.autoInlineCommentStatusId = 'issue';
		const doc = {
			activeElement: null,
			listeners: {},
			addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
			removeEventListener(type, fn) {
				const list = this.listeners[type] || [];
				const at = list.indexOf(fn);
				if (at >= 0) list.splice(at, 1);
			},
			createElement(tag) {
				const el = makeFakeEl(doc);
				el.tagName = String(tag || 'div').toUpperCase();
				el.value = '';
				el.focus = () => {};
				el.setSelectionRange = () => {};
				el.contains = (t) => t === el || el.children.some((c) => c === t || (c.contains && c.contains(t)));
				el.querySelectorAll = () => [];
				return el;
			},
			body: null,
		};
		doc.body = makeFakeEl(doc);
		doc.defaultView = { innerWidth: 1024, innerHeight: 768, setTimeout: () => 0, clearTimeout: () => {} };
		h.cm.dom.ownerDocument = doc;

		const submitComment = async (from, to, text) => {
			h.select(from, to);
			h.plugin.openInlineCommentForSelection(h.view, { left: 10, right: 50, top: 10, bottom: 20, width: 40, height: 10 });
			const pop = doc.body.children.find((c) => c.className === 'nr-popover');
			assert(pop, '应打开划词批注浮窗');
			const area = pop.children.find((c) => c.tagName === 'TEXTAREA');
			area.value = text;
			area.fire('keydown', { key: 'Enter', metaKey: true, ctrlKey: false, isComposing: false, keyCode: 13, preventDefault() {}, stopPropagation() {} });
			await tick();
			await tick();
		};

		// 1. 选区在 YAML frontmatter 内 → 不应误标正文第 0 段
		const fmFrom = noteText.indexOf('title');
		await submitComment(fmFrom, fmFrom + 5, 'Frontmatter note');
		let v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[0].statusId, null, 'frontmatter 批注不应误标正文第一段');

		// 2. 选区从第二段前的空行开始、跨入第二段 → 应标第二段（node 1），而非第一段（node 0）
		const secondPos = noteText.indexOf('Second');
		await submitComment(secondPos - 1, secondPos + 6, 'Second note');
		v = h.cm.state.field(S.nrStateField);
		assertEq(v.effective[0].statusId, null, '跨前导空行起选不应误标上一段');
		assertEq(v.effective[1].statusId, 'issue', '跨前导空行起选应标真正覆盖的第二段');
	});

	await checkAsync('UI/UX 统一性回归：大容器无悬停 aria-label、摘录清洗 Markdown、解决语义统一、失锚段落可编辑', async () => {
		const noteText = ['**Jamming Attack** [[Ref|Alias]] text.', '', 'Second line.'].join('\n');
		const h = makePluginHarness(noteText, 0, 0);
		h.view.__nrShell = {
			topbar: makeFakeEl(fakeDoc),
			drawer: makeFakeEl(fakeDoc),
			drawerInner: makeFakeEl(fakeDoc),
			contentEl: makeFakeEl(fakeDoc),
			topSig: '',
			drawerSig: '',
			drawerOpen: true,
			tab: 'comments',
			commentFilter: 'all',
		};
		h.view.__nrShell.topbar.ownerDocument = fakeDoc;
		h.view.__nrShell.drawer.ownerDocument = fakeDoc;

		await h.plugin.setNoteMemo(h.cm, 'Memo content');
		await h.plugin.setBlockNote(h.cm, 0, 'Open block note');
		await h.plugin.setBlockNote(h.cm, 1, 'Resolved block note');
		await h.plugin.toggleBlockNoteResolved(h.cm, 1);

		const renderFresh = () => {
			h.view.__nrShell.drawerInner.children = [];
			h.view.__nrShell.drawerSig = '';
			S.nrRefreshDrawer(h.plugin, h.view);
			return h.view.__nrShell.drawerInner;
		};

		const inner = renderFresh();
		const sub = inner.children.find((c) => c.className === 'nr-drawer-subfilters');
		const list = inner.children.find((c) => c.className === 'nr-drawer-list');
		const memoCard = list.children.find((c) => c.className === 'nr-memo-card');
		assert(sub && !sub.getAttribute('aria-label') && sub.getAttribute('aria-labelledby'), 'subfilters 应改用 aria-labelledby');
		assert(list && !list.getAttribute('aria-label') && list.getAttribute('aria-labelledby'), 'drawer-list 应改用 aria-labelledby');
		assert(memoCard && !memoCard.getAttribute('aria-label') && memoCard.getAttribute('aria-labelledby'), 'memo-card 应改用 aria-labelledby');

		const cards = list.children.filter((c) => c.className === 'nr-card');
		const openCard = cards[0];
		const resolvedCard = cards[1];
		const openMain = openCard.children.find((c) => c.className === 'nr-card-main');
		assert(!openMain.getAttribute('aria-label'), 'card-main 不应挂 aria-label 以免触发 Obsidian 大黑块气泡');
		const excerpt = openMain.children.find((c) => c.className === 'nr-card-excerpt');
		assertEq(excerpt.textContent, 'Jamming Attack Alias text.', '摘录应清洗 Markdown 粗体与双链语法');

		const openResolveBtn = openCard.children.find((c) => c.className === 'nr-card-actions').children.find((b) => b.getAttribute('data-act') === 'resolve');
		assert(String(openResolveBtn.className).includes('nr-card-btn--resolve'), '未解决按钮应使用绿色引导类 nr-card-btn--resolve');

		const resolvedMain = resolvedCard.children.find((c) => c.className === 'nr-card-main');
		const resolvedBadges = resolvedMain.children.find((c) => c.className === 'nr-card-badges');
		assert(resolvedBadges.children.some((b) => String(b.className).includes('nr-badge--success')), '已解决徽章应使用 nr-badge--success');
		const resolvedBtn = resolvedCard.children.find((c) => c.className === 'nr-card-actions').children.find((b) => b.getAttribute('data-act') === 'resolve');
		assert(!String(resolvedBtn.className).includes('nr-card-btn--resolve'), '已解决（撤回）按钮不应再使用绿色引导类');

		// 失锚段落备注点击 editItem 应能打开备注弹窗
		const orphanMark = {
			id: 'bm_orphan_edit',
			_nodeIndex: -1,
			statusId: null,
			note: 'Orphaned note to edit',
			resolved: false,
			isOrphaned: true,
			startLine: 999,
			blockType: 'fenced',
			textHash: '00000000',
			fingerprint: 'Completely unrelated removed fenced code block zzzzzzzz',
		};
		h.patch({ marks: [orphanMark] });
		assertEq(h.cm.state.field(S.nrStateField).marks[0]._nodeIndex, -1, '前置：该标记应保持失锚');
		const prevOpen = h.plugin.openBlockNote;
		let openedArgs = null;
		h.plugin.openBlockNote = (...args) => { openedArgs = args; };
		try {
			h.plugin.editItem(h.view, 'block', 'bm_orphan_edit', fakeDoc.body);
		} finally {
			h.plugin.openBlockNote = prevOpen;
		}
		assert(openedArgs && openedArgs[1] === -1 && openedArgs[3] === 'bm_orphan_edit', '失锚段落备注应允许打开编辑弹窗');
	});
}

/* ==========================================================================
 * 滚动性能：无关事务零重算 / 零重复写样式
 * ========================================================================== */

function freshValue(enabled) {
	const state = makeState(text, 0);
	let v = fieldSpec.create(state);
	if (enabled) {
		v = fieldSpec.update(v, {
			docChanged: false,
			effects: [patchEffect.of({ enabled: true })],
			selectionSet: false,
			state,
			startState: state,
		});
	}
	return v;
}

check('无关事务（滚动 / 测量）不重算状态，直接返回原引用', () => {
	const base = freshValue(true);
	const tr = {
		docChanged: false,
		effects: [],
		selectionSet: false,
		state: makeState(text, 0),
		startState: makeState(text, 0),
	};
	assert(fieldSpec.update(base, tr) === base, '无关事务不应产生新状态对象');
});

check('光标行内移动不重算，跨行才重算（active 圆点跟随）', () => {
	const base = freshValue(true);
	const st0 = makeState(text, 0);
	const line1 = st0.doc.line(1);
	const sameLine = {
		docChanged: false,
		effects: [],
		selectionSet: true,
		startState: st0,
		state: makeState(text, line1.to),
	};
	assert(fieldSpec.update(base, sameLine) === base, '行内移动不应重算');

	const target = base.nodes.find((n) => n.startLine > 5);
	assert(target, '找不到用于跨行测试的块');
	const crossLine = {
		docChanged: false,
		effects: [],
		selectionSet: true,
		startState: st0,
		state: makeState(text, target.from),
	};
	const next = fieldSpec.update(base, crossLine);
	assert(next !== base, '跨行移动应重算');
	assert(next.decorations === base.decorations, '未开启弱化已读时跨行移动应复用 decorations');
	assert(next.progress === base.progress, '跨行移动应复用 progress');
	const active = Array.from(next.gutter.values()).filter((e) => e.active);
	assert(active.length === 1, `active 圆点数量异常：${active.length}`);
	assert(active[0].nodeIndex === target.index, 'active 圆点没跟到光标所在块');
});

check('lineMarkerChange 只在状态对象换引用时才要求重建边槽', () => {
	const base = freshValue(true);
	const same = { startState: { field: () => base }, state: { field: () => base } };
	const changed = { startState: { field: () => base }, state: { field: () => ({}) } };
	assert(S.nrGutterExtension.__gutter.lineMarkerChange(same) === false, '无关事务不应重建边槽');
	assert(S.nrGutterExtension.__gutter.lineMarkerChange(changed) === true, '状态变了却没重建边槽');
});

check('nrApplyEditorVars 只在签名变化时写 CSS 变量', () => {
	let writes = 0;
	const classes = new Map();
	const dom = {
		style: {
			setProperty() {
				writes += 1;
			},
		},
		classList: {
			toggle(cls, val) {
				classes.set(cls, !!val);
			},
		},
	};
	const settings = { dimOpacity: 0.6, gutterAlign: 'top', gutterGap: 4, barGap: 4 };
	assert(S.nrApplyEditorVars({ dom }, settings) === true, '首次应写入');
	assert(writes === 3, `首次应写 3 个变量，实际 ${writes}`);
	assert(classes.get('nr-bar-gap-on') === true, 'barGap>0 应开启 nr-bar-gap-on');
	assert(S.nrApplyEditorVars({ dom }, settings) === false, '签名未变应跳过');
	assert(writes === 3, `重复调用不应再写，实际 ${writes}`);
	const changed = { dimOpacity: 0.8, gutterAlign: 'center', gutterGap: 6, barGap: 0 };
	assert(S.nrApplyEditorVars({ dom }, changed) === true, '签名变化应写入');
	assert(writes === 6, `签名变化后应再写 3 个，实际 ${writes}`);
	assert(classes.get('nr-bar-gap-on') === false, 'barGap=0 应关闭 nr-bar-gap-on');
});

check('滚动触发的空更新不通知插件（不再逐帧 refreshView）', () => {
	const prevPlugin = S.NR_RUNTIME.plugin;
	let calls = 0;
	S.NR_RUNTIME.plugin = { onEditorUpdate: () => (calls += 1) };
	try {
		const Cls = S.nrNotifyPlugin.__plugin;
		const inst = new Cls();
		const bound = {
			docChanged: false,
			selectionSet: false,
			focusChanged: false,
			transactions: [],
			view: {},
			state: { field: () => ({ key: 'a.md' }) },
		};
		inst.update(bound);
		assert(calls === 0, `纯滚动更新不应刷新，实际调用 ${calls} 次`);

		const unbound = Object.assign({}, bound, { state: { field: () => ({ key: null }) } });
		inst.update(unbound);
		assert(calls === 1, '未绑定时仍应通知插件以自愈');

		const typed = Object.assign({}, bound, { docChanged: true });
		inst.update(typed);
		assert(calls === 2, '文档变更必须通知');
	} finally {
		S.NR_RUNTIME.plugin = prevPlugin;
	}
});

check('状态签名能识别名称 / 颜色改动', () => {
	const a = S.nrStatusSignature([{ id: 'x', label: '甲', color: '#111' }]);
	const b = S.nrStatusSignature([{ id: 'x', label: '乙', color: '#111' }]);
	assert(a !== b, '名称改动未体现在签名里');
	assert(a === S.nrStatusSignature([{ id: 'x', label: '甲', color: '#111' }]), '相同配置签名应稳定');
});

check('圆点被 CM6 重建后，胶囊能按 data-node 找回锚点', () => {
	const wanted = { isConnected: true, className: 'nr-dot' };
	let queried = null;
	const cm = {
		dom: {
			querySelector(sel) {
				queried = sel;
				return wanted;
			},
		},
	};
	assert(S.nrFindDotEl(cm, 7) === wanted, '未取到重建后的圆点');
	assert(queried === '.nr-dot[data-node="7"]', `选择器错误：${queried}`);
	const broken = { dom: { querySelector() { throw new Error('boom'); } } };
	assert(S.nrFindDotEl(broken, 1) === null, '异常时应返回 null');
});

function tick() {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

async function checkAsync(label, fn) {
	try {
		await fn();
		passed += 1;
		console.log(`  \x1b[32m✓\x1b[0m ${label}`);
	} catch (e) {
		failures.push({ label, error: e });
		console.log(`  \x1b[31m✗\x1b[0m ${label}\n      ${e.message}`);
	}
}

runPluginTests().then(() => {
	console.log('');
	if (failures.length) {
		console.log(`\x1b[31m${failures.length} 项失败\x1b[0m / ${passed + failures.length} 项`);
		for (const f of failures) console.log(`  · ${f.label}\n    ${f.error.stack.split('\n').slice(0, 3).join('\n    ')}`);
		process.exit(1);
	}
	console.log(`\x1b[32m全部 ${passed} 项冒烟断言通过\x1b[0m`);
});
