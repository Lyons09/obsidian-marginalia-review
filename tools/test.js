#!/usr/bin/env node
/**
 * Marginalia Review · 纯函数自动化测试（零依赖）
 *
 * 直接读取真实样本笔记 350-Research/1-Literature/Lv2025-RAG_WM.md 作为输入，
 * 校验 DESIGN.md §8.2 中列出的解析、树继承、局部覆盖、块合并与 100% 进度断言。
 *
 * 用法：node tools/test.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SAMPLE = path.join(__dirname, 'fixtures/sample-note.md');

/* --------------------------------------------------------------------------
 * 把纯函数模块拼进沙箱执行，取出内部函数
 * -------------------------------------------------------------------------- */

const PURE_MODULES = [
	'10-constants.js',
	'15-i18n.js',
	'20-dom-env.js',
	'30-block-parser.js',
	'35-status-cascade.js',
	'40-reconciler.js',
];

const EXPORTS = [
	'NR_UNMARKED',
	'NR_DEFAULT_STATUSES',
	'NR_I18N',
	'nrSetLocale',
	'nrGetLocale',
	'nrT',
	'nrNormalizeLocale',
	'nrDefaultStatusesForLocale',
	'nrColorName',
	'nrContrastTextColor',
	'nrToggleMarkdownTask',
	'nrHashHex',
	'nrPathHashHex',
	'nrResolveReviewDir',
	'nrBindDismiss',
	'nrParseBlocks',
	'nrSplitLines',
	'nrFingerprint',
	'nrCalcIndentCols',
	'nrHeadingText',
	'nrFindNodeIndexForPos',
	'nrBuildExplicitMap',
	'nrComputeEffective',
	'nrComputeDerived',
	'nrComputeProgress',
	'nrIsSubstantiveBlock',
	'nrIsBlockActionResolved',
	'nrAnchorMarks',
	'nrScoreBlockMatch',
	'nrDiceSimilarity',
	'nrBuildOffsetMapper',
	'nrResyncBlockMarks',
	'nrAnchorInlineMarks',
	'nrResyncInlineMarks',
	'nrComputeInlineCoords',
	'nrInlineStylesOf',
	'nrToggleStyleInList',
	'nrInlineIsPending',
	'nrNormalizeInlineMark',
	'nrIsPointInRect',
	'nrNativeLineNumbersOn',
	'nrShouldSplitSingleLine',
	'nrSyncGutterLayout',
	'nrFormatProgressLabel',
	'nrPickOutermostUnmarked',
	'nrIsAutoMarkable',
	'nrPickDwellReady',
	'nrStatusById',
	'nrFindFurthestMarkedRange',
];

function loadPure() {
	const body = PURE_MODULES.map((name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8')).join('\n\n');
	const code = `${body}\n;module.exports = { ${EXPORTS.join(', ')} };\n`;
	const sandbox = {
		module: { exports: {} },
		exports: {},
		console,
		require: () => ({}),
	};
	vm.createContext(sandbox);
	vm.runInContext(code, sandbox, { filename: 'marginalia-review-pure.js' });
	return sandbox.module.exports;
}

const L = loadPure();

/* --------------------------------------------------------------------------
 * 迷你断言框架
 * -------------------------------------------------------------------------- */

let passed = 0;
const failures = [];
let currentGroup = '';

function group(name) {
	currentGroup = name;
	console.log(`\n\x1b[1m${name}\x1b[0m`);
}

function check(label, fn) {
	try {
		fn();
		passed += 1;
		console.log(`  \x1b[32m✓\x1b[0m ${label}`);
	} catch (e) {
		failures.push({ group: currentGroup, label, error: e });
		console.log(`  \x1b[31m✗\x1b[0m ${label}\n      ${e.message}`);
	}
}

function assert(cond, message) {
	if (!cond) throw new Error(message || 'assertion failed');
}

function assertEq(actual, expected, message) {
	const a = JSON.stringify(actual);
	const b = JSON.stringify(expected);
	if (a !== b) throw new Error(`${message || 'not equal'}: 期望 ${b}，实际 ${a}`);
}

/* --------------------------------------------------------------------------
 * 载入样本
 * -------------------------------------------------------------------------- */

const sampleText = fs.readFileSync(SAMPLE, 'utf8');
const sampleLines = sampleText.split('\n');
const nodes = L.nrParseBlocks(sampleText);

/** 用节点元数据构造一个「已锚定」的段落标记 */
function makeMark(node, statusId, extra) {
	return Object.assign(
		{
			id: `bm_${node.startLine}`,
			statusId: statusId == null ? null : statusId,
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

function nodeAtLine(line) {
	const idx = nodes.findIndex((n) => n.startLine === line);
	assert(idx >= 0, `找不到 startLine=${line} 的块`);
	return nodes[idx];
}

/**
 * 按首行文本定位块。
 * 样本笔记会被外部工具改写（行号会整体平移），断言不应依赖写死的行号。
 */
function findByHead(substr) {
	const idx = nodes.findIndex((n) => (n.rawHeadLine || '').includes(substr));
	assert(idx >= 0, `找不到包含「${substr}」的块`);
	return nodes[idx];
}

/** frontmatter 结束行（第二个 --- 的 0-based 行号） */
const FRONTMATTER_END = (() => {
	let seen = 0;
	for (let i = 0; i < sampleLines.length; i++) {
		if (sampleLines[i].trim() === '---') {
			seen += 1;
			if (seen === 2) return i;
		}
	}
	return -1;
})();

function effectiveFor(marks) {
	const anchored = L.nrAnchorMarks(nodes, marks);
	const explicit = L.nrBuildExplicitMap(nodes, anchored);
	const effective = L.nrComputeEffective(nodes, explicit);
	const derived = L.nrComputeDerived(nodes, explicit, effective, L.NR_DEFAULT_STATUSES);
	const progress = L.nrComputeProgress(nodes, explicit, effective, L.NR_DEFAULT_STATUSES);
	return { anchored, explicit, effective, derived, progress };
}

function descendants(idx) {
	const out = [];
	const stack = nodes[idx].childIndices.slice();
	while (stack.length) {
		const i = stack.pop();
		out.push(i);
		for (const c of nodes[i].childIndices) stack.push(c);
	}
	return out.sort((a, b) => a - b);
}

/* ==========================================================================
 * 1. 解析器
 * ========================================================================== */

group('1. block-parser · 切分');

check('YAML frontmatter 不产生任何块', () => {
	assert(FRONTMATTER_END > 0, '样本缺少 frontmatter');
	const bad = nodes.filter((n) => n.startLine <= FRONTMATTER_END);
	assertEq(bad.length, 0, 'frontmatter 区间内出现块');
});

check('首个块是 `## Elevator Pitch` 标题', () => {
	const first = nodes[0];
	assertEq(first.startLine, FRONTMATTER_END + 1);
	assertEq(first.rawHeadLine.trim(), '## Elevator Pitch');
	assertEq(first.type, 'heading');
	assertEq(first.headingLevel, 2);
});

check('空行与水平分割线不计入块', () => {
	for (const n of nodes) {
		const raw = sampleLines[n.startLine] || '';
		assert(raw.trim().length > 0, `块 ${n.startLine} 落在空行上`);
		assert(!/^(?:-{3,}|\*{3,}|_{3,})$/.test(raw.trim()), `块 ${n.startLine} 是分割线`);
	}
});

check('块之间不重叠且严格递增', () => {
	for (let i = 1; i < nodes.length; i++) {
		assert(nodes[i].startLine > nodes[i - 1].endLine, `块 ${i} 与前一块重叠`);
	}
});

check('表格（表头 + 分隔 + 5 行）合并为单个 table 块', () => {
	const tables = nodes.filter((n) => n.type === 'table');
	assertEq(tables.length, 1, 'table 块数量');
	assertEq(tables[0].endLine - tables[0].startLine, 6, '表格应合并 7 行');
	assertEq(tables[0].headingPath, ['Experiments & Evaluation', 'Verification Efficacy, Fidelity & Design Ablation']);
});

check('\\t\\t> 引用块合并为 1 块且 indentCols=8', () => {
	const q = nodes.find((n) => n.type === 'blockquote' && n.indentCols === 8);
	assert(q, '找不到缩进 8 列的引用块');
	assertEq(q.endLine - q.startLine, 1, '两行引用应合并为 1 块');
});

check('\\t> 引用块合并为 1 块且 indentCols=4', () => {
	const q = nodes.find(
		(n) => n.type === 'blockquote' && n.indentCols === 4 && n.endLine - n.startLine >= 5
	);
	assert(q, '找不到多行缩进引用块');
	assertEq(q.indentCols, 4);
	assertEq(q.endLine - q.startLine, 6, '七行引用应合并为 1 块');
});

check('缩进引用块挂在父列表项之下（而非独立顶级块）', () => {
	const q = nodes.find((n) => n.type === 'blockquote' && n.indentCols === 8);
	const parent = nodes[q.parentIndex];
	assertEq(parent.type, 'list-item');
	assertEq(parent.startLine, q.startLine - 1);
});

check('单行内联 $$…$$ 不被误判为公式块', () => {
	const fenced = nodes.filter((n) => n.type === 'fenced');
	assertEq(fenced.length, 0, '样本中不应有 fenced 块');
});

check('合成样本：围栏代码块合并为 1 个 fenced 块', () => {
	const text = ['# T', '```js', 'const a = 1;', '', 'const b = 2;', '```', '- after'].join('\n');
	const ns = L.nrParseBlocks(text);
	const f = ns.filter((n) => n.type === 'fenced');
	assertEq(f.length, 1);
	assertEq(f[0].startLine, 1);
	assertEq(f[0].endLine, 5);
});

check('合成样本：多行 $$ 公式块合并为 1 个 fenced 块', () => {
	const text = ['## H', '$$', 'a = b + c', 'd = e', '$$', 'tail'].join('\n');
	const ns = L.nrParseBlocks(text);
	const f = ns.filter((n) => n.type === 'fenced');
	assertEq(f.length, 1);
	assertEq(f[0].startLine, 1);
	assertEq(f[0].endLine, 4);
});

check('合成样本：未闭合围栏一路吃到文末', () => {
	const text = ['# T', '~~~', 'x', 'y'].join('\n');
	const ns = L.nrParseBlocks(text);
	const f = ns.find((n) => n.type === 'fenced');
	assertEq(f.startLine, 1);
	assertEq(f.endLine, 3);
});

check('合成样本：无闭合 --- 的 frontmatter 只吞掉首行', () => {
	const text = ['---', 'title: x', 'body text'].join('\n');
	const ns = L.nrParseBlocks(text);
	assertEq(ns.length, 1);
	assertEq(ns[0].startLine, 1);
	assertEq(ns[0].type, 'paragraph');
});

/* ==========================================================================
 * 2. 统一建树
 * ========================================================================== */

group('2. block-parser · 标题 + 缩进统一树');

check('标题层级：### 挂在 ## 之下，## 结束 ### 子树', () => {
	const h2 = findByHead('## Background & Motivation');
	const h3 = findByHead('### Why RAG Needs Its Own IP Protection');
	assertEq(h2.type, 'heading');
	assertEq(h3.type, 'heading');
	assertEq(h3.parentIndex, h2.index);
});

check('缩进子 Bullet 挂在父 Bullet 下', () => {
	const parent = findByHead('- Knowledge base is');
	const child = nodes.find((n) => n.parentIndex === parent.index && n.type === 'list-item');
	assert(parent.type === 'list-item', '父项不是 list-item');
	assert(child, '找不到缩进子项');
	assertEq(child.parentIndex, parent.index);
});

check('内容块永远隶属最近上级标题，不会被更深缩进串走', () => {
	const table = nodes.find((n) => n.type === 'table');
	assertEq(nodes[table.parentIndex].type, 'heading');
	assertEq(nodes[table.parentIndex].rawHeadLine.startsWith('### '), true);
});

check('headingPath 反映各级标题纯文本', () => {
	const t = findByHead('- **RAG Two-Stage Workflow');
	assertEq(t.headingPath, ['Background & Motivation', 'Why RAG Needs Its Own IP Protection']);
});

check('每个节点的 parentIndex 指向更早的块（无环）', () => {
	for (const n of nodes) {
		if (n.parentIndex !== null) assert(n.parentIndex < n.index, `块 ${n.index} 的父节点不是更早的块`);
	}
});

check('childIndices 与 parentIndex 双向一致', () => {
	for (const n of nodes) {
		for (const c of n.childIndices) assertEq(nodes[c].parentIndex, n.index);
	}
});

/* ==========================================================================
 * 3. 状态继承与局部覆盖
 * ========================================================================== */

group('3. status-cascade · 继承 / 覆盖 / 派生 / 进度');

// ### ==Prior Watermark Lineages and Why They Fail==
const PRIOR_HEADING = findByHead('Prior Watermark Lineages').index;
/** Prior 小节下第一个实质块（不受外部改写造成的行号平移影响） */
const PRIOR_LEAF = nodes[descendants(PRIOR_HEADING).find((i) => L.nrIsSubstantiveBlock(nodes[i]))];

check('小标题打 confirmed → 整棵子树 inherited confirmed', () => {
	const heading = nodes[PRIOR_HEADING];
	assertEq(heading.rawHeadLine.includes('Prior Watermark Lineages'), true);
	const { effective } = effectiveFor([makeMark(heading, 'confirmed')]);
	assertEq(effective[PRIOR_HEADING].statusId, 'confirmed');
	assertEq(effective[PRIOR_HEADING].source, 'explicit');
	const kids = descendants(PRIOR_HEADING);
	assert(kids.length > 15, `子树太小：${kids.length}`);
	for (const i of kids) {
		assertEq(effective[i].statusId, 'confirmed');
		assertEq(effective[i].source, 'inherited');
		assertEq(effective[i].sourceNodeIndex, PRIOR_HEADING);
	}
});

check('父级确认后在子项打 issue → 仅该子树局部覆盖', () => {
	const heading = nodes[PRIOR_HEADING];
	const redGreen = findByHead('Red-Green List & WARD');
	const textWm = findByHead('Text Watermarks');
	assertEq(redGreen.rawHeadLine.includes('Red-Green List & WARD'), true);
	assertEq(textWm.rawHeadLine.includes('Text Watermarks'), true);

	const { effective } = effectiveFor([makeMark(heading, 'confirmed'), makeMark(redGreen, 'issue')]);

	assertEq(effective[redGreen.index].statusId, 'issue');
	assertEq(effective[redGreen.index].source, 'explicit');
	for (const i of descendants(redGreen.index)) {
		assertEq(effective[i].statusId, 'issue');
		assertEq(effective[i].source, 'inherited');
		assertEq(effective[i].sourceNodeIndex, redGreen.index);
	}
	// 同节上方保持 confirmed
	assertEq(effective[textWm.index].statusId, 'confirmed');
	for (const i of descendants(textWm.index)) assertEq(effective[i].statusId, 'confirmed');
});

check('__unmarked__ 显式覆盖为未审（大节确认后单独抠出一段）', () => {
	const heading = nodes[PRIOR_HEADING];
	const target = PRIOR_LEAF;
	const { effective } = effectiveFor([makeMark(heading, 'confirmed'), makeMark(target, L.NR_UNMARKED)]);
	assertEq(effective[target.index].statusId, null);
	assertEq(effective[target.index].source, 'explicit-unmarked');
});

check('只写 note 不改变继承链', () => {
	const heading = nodes[PRIOR_HEADING];
	const target = PRIOR_LEAF;
	const { effective } = effectiveFor([
		makeMark(heading, 'confirmed'),
		makeMark(target, null, { note: '这里要核对' }),
	]);
	assertEq(effective[target.index].statusId, 'confirmed');
	assertEq(effective[target.index].source, 'inherited');
});

check('容器标题不重复计入分母，空标题才计入', () => {
	const heading = nodes[PRIOR_HEADING];
	assertEq(L.nrIsSubstantiveBlock(heading), false);
	assertEq(L.nrIsSubstantiveBlock(PRIOR_LEAF), true);
});

check('进度：全部实质块逐个确认后达到 100%', () => {
	const substantive = nodes.filter((n) => L.nrIsSubstantiveBlock(n));
	const marks = substantive.map((n) => makeMark(n, 'confirmed'));
	const { progress, derived } = effectiveFor(marks);
	assertEq(progress.total, substantive.length);
	assertEq(progress.done, substantive.length);
	assertEq(progress.percent, 100);
	assertEq(progress.unmarked, 0);
	// 容器标题无需点击自身即派生完成
	assertEq(derived[PRIOR_HEADING], true);
	const h2 = findByHead('## Background & Motivation');
	assertEq(derived[h2.index], true);
});

check('进度：只标完一个章节后该章节派生完成、全篇未满', () => {
	const kids = descendants(PRIOR_HEADING).filter((i) => L.nrIsSubstantiveBlock(nodes[i]));
	const { progress, derived } = effectiveFor(kids.map((i) => makeMark(nodes[i], 'confirmed')));
	assertEq(derived[PRIOR_HEADING], true);
	assert(progress.percent > 0 && progress.percent < 100, `percent=${progress.percent}`);
});

check('进度：有未解决备注的章节不派生完成', () => {
	const kids = descendants(PRIOR_HEADING).filter((i) => L.nrIsSubstantiveBlock(nodes[i]));
	const marks = kids.map((i) => makeMark(nodes[i], 'confirmed'));
	marks[0].note = '待核对';
	marks[0].resolved = false;
	const { derived, progress } = effectiveFor(marks);
	assertEq(derived[PRIOR_HEADING], false);
	assertEq(progress.unresolvedNotes, 1);
});

check('进度：pending / issue 不计入完成数', () => {
	const substantive = nodes.filter((n) => L.nrIsSubstantiveBlock(n));
	const marks = substantive.map((n, i) => makeMark(n, i === 0 ? 'issue' : i === 1 ? 'pending' : 'confirmed'));
	const { progress } = effectiveFor(marks);
	assertEq(progress.done, substantive.length - 2);
	assertEq(progress.issues, 1);
	assertEq(progress.pendings, 1);
});

/* ==========================================================================
 * 4. Reconciler
 * ========================================================================== */

group('4. reconciler · 偏移映射与模糊重锚定');

check('纯插入：块标记随行下移且仍锚在原块', () => {
	const target = nodes[PRIOR_HEADING];
	const marks = L.nrAnchorMarks(nodes, [makeMark(target, 'confirmed')]);
	const insertAt = 0;
	const newText = '# 新插入的标题\n\n' + sampleText;
	const newNodes = L.nrParseBlocks(newText);
	const mapper = L.nrBuildOffsetMapper([
		{ fromA: 0, toA: 0, fromB: 0, toB: insertAt + '# 新插入的标题\n\n'.length },
	]);
	L.nrResyncBlockMarks(newNodes, marks, mapper);
	const anchored = newNodes[marks[0]._nodeIndex];
	assert(anchored, '标记变成孤立');
	assertEq(anchored.rawHeadLine.includes('Prior Watermark Lineages'), true);
	assertEq(marks[0].startLine, target.startLine + 2);
});

check('块内编辑：标记仍跟随同一块并刷新指纹', () => {
	const target = findByHead('- Knowledge base is');
	const marks = L.nrAnchorMarks(nodes, [makeMark(target, 'pending')]);
	const pos = target.from + 2;
	const inserted = 'EXTRA ';
	const newText = sampleText.slice(0, pos) + inserted + sampleText.slice(pos);
	const newNodes = L.nrParseBlocks(newText);
	const mapper = L.nrBuildOffsetMapper([
		{ fromA: pos, toA: pos, fromB: pos, toB: pos + inserted.length },
	]);
	L.nrResyncBlockMarks(newNodes, marks, mapper);
	assertEq(marks[0].isOrphaned, false);
	assertEq(newNodes[marks[0]._nodeIndex].startLine, target.startLine);
	assert(newNodes[marks[0]._nodeIndex].rawHeadLine.includes('EXTRA'));
});

check('外部整体替换：模糊重锚定仍能找回同一段', () => {
	const target = nodes[PRIOR_HEADING];
	const marks = L.nrAnchorMarks(nodes, [makeMark(target, 'confirmed')]);
	// 模拟 AI 在别处插入大段内容（整体替换文档）
	const newText = sampleText.replace('## Elevator Pitch', '## Elevator Pitch\n\n> 外部插入的一段话\n\n> 再来一段');
	const newNodes = L.nrParseBlocks(newText);
	L.nrAnchorMarks(newNodes, marks);
	assertEq(marks[0].isOrphaned, false);
	assertEq(newNodes[marks[0]._nodeIndex].rawHeadLine.includes('Prior Watermark Lineages'), true);
});

check('段落被整段删除 → 标记转为孤立而非误吸附', () => {
	// 用合成样本：样本笔记会被外部工具改写，相邻段落相似度会漂移，断言不稳定
	const t = [
		'# 标题',
		'',
		'## 小节',
		'',
		'- 完全独立的一句话：量子纠缠与超导约瑟夫森结的相位演化',
		'',
		'- 另一句毫不相干的话：烘焙面包需要控制面团发酵温度',
	].join('\n');
	const ns = L.nrParseBlocks(t);
	const target = ns.find((n) => (n.rawHeadLine || '').includes('量子纠缠'));
	assert(target, '找不到待删除段落');
	const marks = L.nrAnchorMarks(ns, [makeMark(target, 'issue')]);
	assertEq(marks[0].isOrphaned, false, '前置：应先正常锚定');

	const newText = t
		.split('\n')
		.filter((_, i) => i !== target.startLine)
		.join('\n');
	L.nrAnchorMarks(L.nrParseBlocks(newText), marks);
	assertEq(marks[0].isOrphaned, true, '被删段落的标记应转孤立');
});

check('划词标记：原坐标精确命中', () => {
	const needle = 'the weakest verification cell is TREC-COVID';
	const at = sampleText.indexOf(needle);
	assert(at >= 0, '样本缺少划词目标');
	const coords = L.nrComputeInlineCoords(sampleText, at, at + needle.length);
	const mark = {
		id: 'im_1',
		style: 'highlight',
		color: '#f59e0b',
		comment: '',
		resolved: false,
		startLine: coords.startLine,
		startChar: coords.startChar,
		endLine: coords.endLine,
		endChar: coords.endChar,
		selectedText: needle,
		contextBefore: sampleText.slice(Math.max(0, at - 40), at),
		contextAfter: sampleText.slice(at + needle.length, at + needle.length + 40),
		headingPath: [],
		occurrenceIndex: 0,
	};
	L.nrAnchorInlineMarks(sampleText, nodes, [mark]);
	assertEq(mark.isOrphaned, false);
	assertEq(sampleText.slice(mark._from, mark._to), mark.selectedText);
});

check('划词标记：正文前置插入后仍精确重锚', () => {
	const needle = 'the weakest verification cell is TREC-COVID';
	const at = sampleText.indexOf(needle);
	assert(at >= 0, '样本缺少划词目标');
	const coords = L.nrComputeInlineCoords(sampleText, at, at + needle.length);
	const mark = {
		id: 'im_2',
		style: 'underline',
		color: '#3b82f6',
		comment: '核对',
		resolved: false,
		startLine: coords.startLine,
		startChar: coords.startChar,
		endLine: coords.endLine,
		endChar: coords.endChar,
		selectedText: needle,
		contextBefore: sampleText.slice(Math.max(0, at - 40), at),
		contextAfter: sampleText.slice(at + needle.length, at + needle.length + 40),
		headingPath: [],
		occurrenceIndex: 0,
	};
	const newText = 'PRELUDE\n\n' + sampleText;
	const newNodes = L.nrParseBlocks(newText);
	L.nrAnchorInlineMarks(newText, newNodes, [mark]);
	assertEq(mark.isOrphaned, false);
	assertEq(newText.slice(mark._from, mark._to), needle);
	assertEq(mark._from, at + 'PRELUDE\n\n'.length);
});

check('划词标记：文字被删空 → 孤立', () => {
	const needle = 'the weakest verification cell is TREC-COVID';
	const mark = {
		id: 'im_3',
		style: 'strikethrough',
		color: '#ef4444',
		comment: '删掉这句',
		resolved: false,
		startLine: 205,
		startChar: 24,
		endLine: 205,
		endChar: 24 + needle.length,
		selectedText: needle,
		contextBefore: '',
		contextAfter: '',
		headingPath: [],
		occurrenceIndex: 0,
	};
	const newText = sampleText.split(needle).join('XXXX');
	L.nrAnchorInlineMarks(newText, L.nrParseBlocks(newText), [mark]);
	assertEq(mark.isOrphaned, true);
});

check('偏移映射器：删除区间把内部位置收拢到删除点', () => {
	const mapper = L.nrBuildOffsetMapper([{ fromA: 10, toA: 20, fromB: 10, toB: 10 }]);
	assertEq(mapper.mapPos(5, 1), 5);
	assertEq(mapper.mapPos(15, 1), 10);
	assertEq(mapper.mapPos(25, 1), 15);
});

check('偏移映射器：assoc 决定插入点归属', () => {
	const mapper = L.nrBuildOffsetMapper([{ fromA: 5, toA: 5, fromB: 5, toB: 9 }]);
	assertEq(mapper.mapPos(5, 1), 9);
	assertEq(mapper.mapPos(5, -1), 5);
});

check('Dice 相似度对称且自比为 1', () => {
	assertEq(L.nrDiceSimilarity('abcd', 'abcd'), 1);
	assertEq(
		Math.round(L.nrDiceSimilarity('abcd', 'abce') * 1000),
		Math.round(L.nrDiceSimilarity('abce', 'abcd') * 1000)
	);
});

check('指纹归一化：去掉 Markdown 标记', () => {
	const fp = L.nrFingerprint('- **==Headline Results==**: 100% TPR and 0% FPR');
	assert(!fp.includes('**'), `仍含 **：${fp}`);
	assert(!fp.includes('=='), `仍含 ==：${fp}`);
	assert(fp.startsWith('Headline Results'), `前缀不对：${fp}`);
});

/* ==========================================================================
 * 4b. 解析器边界（围栏长度）
 * ========================================================================== */

group('4b. block-parser · 围栏闭合');

check('4 反引号代码块内的 3 反引号不会提前截断', () => {
	const t = ['# T', '````md', '```js', 'const a = 1;', '```', '````', 'after'].join('\n');
	const ns = L.nrParseBlocks(t);
	const fenced = ns.find((n) => n.type === 'fenced');
	assert(fenced, '未识别为 fenced 块');
	assertEq(fenced.startLine, 1);
	assertEq(fenced.endLine, 5, '应一直吃到 4 反引号的闭合行');
	const tail = ns.find((n) => n.type === 'paragraph');
	assertEq(tail.startLine, 6);
});

/* ==========================================================================
 * 4c. 编辑期锚定：删除整段 / 划词删空
 * ========================================================================== */

group('4c. reconciler · 删除与孤立');

check('删除整段已打标段落：不覆盖相邻段落，带备注者转孤立', () => {
	const a = findByHead('Red-Green List & WARD');
	const b = nodes.find((n) => n.startLine === a.startLine + 1);
	const marks = L.nrAnchorMarks(nodes, [
		makeMark(a, 'issue', { note: 'A 的备注' }),
		makeMark(b, 'confirmed'),
	]);
	assertEq(marks[0]._nodeIndex, a.index);
	assertEq(marks[1]._nodeIndex, b.index);

	const newText = sampleText
		.split('\n')
		.filter((_, i) => i !== a.startLine)
		.join('\n');
	const newNodes = L.nrParseBlocks(newText);
	const mapper = L.nrBuildOffsetMapper([{ fromA: a.from, toA: a.to + 1, fromB: a.from, toB: a.from }]);
	L.nrResyncBlockMarks(newNodes, marks, mapper);

	assertEq(marks[0].isOrphaned, true, '被删段的标记应转孤立');
	assertEq(marks[1].isOrphaned, false, '相邻段落的标记不应被顶掉');
	const bNode = newNodes[marks[1]._nodeIndex];
	assertEq(bNode.textHash, b.textHash, '相邻段落指纹不应被覆写');
});

check('划词被删空：纯视觉移除，带批注转孤立', () => {
	const needle = 'the weakest verification cell is TREC-COVID';
	const at = sampleText.indexOf(needle);
	const plain = {
		id: 'im_plain',
		styles: ['highlight'],
		comment: '',
		_from: at,
		_to: at + needle.length,
		startLine: 0,
		startChar: 0,
		endLine: 0,
		endChar: 0,
	};
	const noted = Object.assign({}, plain, { id: 'im_note', comment: '核对原文' });
	const newText = sampleText.slice(0, at) + sampleText.slice(at + needle.length);
	const mapper = L.nrBuildOffsetMapper([{ fromA: at, toA: at + needle.length, fromB: at, toB: at }]);
	const kept = L.nrResyncInlineMarks(newText, [plain, noted], mapper);

	assertEq(kept.length, 1, '纯视觉标记应被移除');
	assertEq(kept[0].id, 'im_note', '带批注的应保留');
	assertEq(kept[0].isOrphaned, true, '带批注的应转孤立');
});

/* ==========================================================================
 * 4d. 自定义状态泛化
 * ========================================================================== */

group('4d. status-cascade · 自定义状态');

check('自定义非完成态计入 counts 与 actionableTotal', () => {
	const statuses = L.NR_DEFAULT_STATUSES.concat([
		{ id: 'verify', label: '核对', color: '#8b5cf6', icon: 'search', countsAsDone: false },
	]);
	const target = PRIOR_LEAF;
	const anchored = L.nrAnchorMarks(nodes, [makeMark(target, 'verify')]);
	const explicit = L.nrBuildExplicitMap(nodes, anchored);
	const effective = L.nrComputeEffective(nodes, explicit);
	const progress = L.nrComputeProgress(nodes, explicit, effective, statuses);

	assertEq(progress.counts.verify > 0, true, '应统计自定义状态');
	assertEq(progress.actionableTotal >= progress.counts.verify, true, '应计入待处理总数');
	assertEq(progress.done, 0, '非完成态不计完成');
	assertEq(progress.percent, 0);
});

/* ==========================================================================
 * 5. 划词多样式模型（纯函数）
 * ========================================================================== */

group('5. inline-mark · 多样式与待办口径');

check('styles 数组原样返回（过滤空值）', () => {
	assertEq(L.nrInlineStylesOf({ styles: ['highlight', 'underline'] }), ['highlight', 'underline']);
	assertEq(L.nrInlineStylesOf({ styles: ['highlight', '', null] }), ['highlight']);
});

check('旧数据单字段 style 自动升级为数组', () => {
	assertEq(L.nrInlineStylesOf({ style: 'underline' }), ['underline']);
	const mark = { style: 'bold' };
	L.nrNormalizeInlineMark(mark);
	assertEq(mark.styles, ['bold']);
	assertEq('style' in mark, false, '旧字段应被清除');
});

check('无样式无批注返回空数组', () => {
	assertEq(L.nrInlineStylesOf({}), []);
	assertEq(L.nrInlineStylesOf(null), []);
});

check('样式切换：未激活则叠加，已激活则移除', () => {
	assertEq(L.nrToggleStyleInList(['highlight'], 'underline'), ['highlight', 'underline']);
	assertEq(L.nrToggleStyleInList(['highlight', 'underline'], 'highlight'), ['underline']);
	assertEq(L.nrToggleStyleInList([], 'bold'), ['bold']);
	// 不修改入参
	const base = ['highlight'];
	L.nrToggleStyleInList(base, 'bold');
	assertEq(base, ['highlight']);
});

check('只有带非空文字且未解决的批注才算待处理', () => {
	assertEq(L.nrInlineIsPending({ comment: '核对', resolved: false }), true);
	assertEq(L.nrInlineIsPending({ comment: '  ', resolved: false }), false);
	assertEq(L.nrInlineIsPending({ comment: '', resolved: false }), false);
	assertEq(L.nrInlineIsPending({ comment: '核对', resolved: true }), false);
	// 纯视觉标记
	assertEq(L.nrInlineIsPending({ styles: ['highlight'], comment: '' }), false);
});

/* ==========================================================================
 * 6. 浮层热区判定
 * ========================================================================== */

group('6. dom-env · 热区判定');

const RECT = { left: 100, right: 140, top: 200, bottom: 230 };

check('矩形内的点命中', () => {
	assertEq(L.nrIsPointInRect(RECT, 120, 215, 0), true);
});

check('外扩容差让边缘附近的点也算命中', () => {
	assertEq(L.nrIsPointInRect(RECT, 95, 215, 10), true);
	assertEq(L.nrIsPointInRect(RECT, 145, 215, 10), true);
	assertEq(L.nrIsPointInRect(RECT, 120, 236, 10), true);
	// 容差外不命中
	assertEq(L.nrIsPointInRect(RECT, 88, 215, 10), false);
	assertEq(L.nrIsPointInRect(RECT, 120, 245, 10), false);
});

check('矩形缺省时安全返回 false', () => {
	assertEq(L.nrIsPointInRect(null, 1, 1, 10), false);
});

/* ==========================================================================
 * 7. 行号与边槽布局
 * ========================================================================== */

group('7. dom-env · 行号与边槽布局');

function makeClassHost() {
	const set = new Set();
	return {
		set,
		dom: {
			classList: {
				toggle(name, on) {
					if (on) set.add(name);
					else set.delete(name);
				},
				contains: (name) => set.has(name),
			},
		},
	};
}

check('用户开启行号：不隐藏行号，圆点默认在行号左侧', () => {
	const host = makeClassHost();
	L.nrSyncGutterLayout(host, { gutterPosition: 'left-of-numbers' }, true);
	assertEq(host.set.has('nr-native-linenums'), true);
	assertEq(host.set.has('nr-gutter-left-of-numbers'), true);
	assertEq(host.set.has('nr-hide-linenums'), false, '不应隐藏用户开启的行号');
});

check('用户关闭行号：边槽仍显示，但把行号藏住', () => {
	const host = makeClassHost();
	L.nrSyncGutterLayout(host, { gutterPosition: 'left-of-numbers' }, false);
	assertEq(host.set.has('nr-hide-linenums'), true, '关闭行号时不应被审阅模式带出来');
});

check('审阅时隐藏行号：即使用户开着行号也隐藏', () => {
	const host = makeClassHost();
	L.nrSyncGutterLayout(host, { gutterPosition: 'hide-numbers' }, true);
	assertEq(host.set.has('nr-hide-linenums'), true);
	assertEq(host.set.has('nr-gutter-left-of-numbers'), false);
});

check('圆点在行号右侧：切换布局类名', () => {
	const host = makeClassHost();
	L.nrSyncGutterLayout(host, { gutterPosition: 'right-of-numbers' }, true);
	assertEq(host.set.has('nr-gutter-right-of-numbers'), true);
	assertEq(host.set.has('nr-gutter-left-of-numbers'), false);
	assertEq(host.set.has('nr-hide-linenums'), false);
});

check('未知 gutterPosition 回落到行号左侧', () => {
	const host = makeClassHost();
	L.nrSyncGutterLayout(host, { gutterPosition: 'nonsense' }, true);
	assertEq(host.set.has('nr-gutter-left-of-numbers'), true);
});

check('行号开关优先读 vault.getConfig', () => {
	assertEq(L.nrNativeLineNumbersOn({ vault: { getConfig: () => true } }, null), true);
	assertEq(L.nrNativeLineNumbersOn({ vault: { getConfig: () => false } }, null), false);
});

check('无 getConfig 时退回类名探测', () => {
	const withClass = {
		dom: {
			ownerDocument: { body: { classList: { contains: (c) => c === 'show-line-numbers' } } },
			closest: () => null,
		},
	};
	assertEq(L.nrNativeLineNumbersOn({}, withClass), true);

	const without = {
		dom: {
			ownerDocument: { body: { classList: { contains: () => false } } },
			closest: () => null,
		},
	};
	assertEq(L.nrNativeLineNumbersOn({}, without), false);
});

/* ==========================================================================
 * 8. 顶栏文案与批量 / 自动标记
 * ========================================================================== */

group('8. status-cascade · 文案与批量');

const SINGLE_DONE = [{ id: 'confirmed', label: '确认', countsAsDone: true }];
const MULTI_DONE = [
	{ id: 'confirmed', label: '确认', countsAsDone: true },
	{ id: 'read', label: '已读', countsAsDone: true },
];

check('进度文案：单个完成态用它的名称', () => {
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 5, percent: 50, unresolvedNotes: 0 }, SINGLE_DONE),
		'确认 5/10 (50%)'
	);
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 5, percent: 50, unresolvedNotes: 0 }, [
			{ id: 'confirmed', label: '已读', countsAsDone: true },
		]),
		'已读 5/10 (50%)'
	);
});

check('进度文案：多个完成态显示「已完成 / Done」', () => {
	L.nrSetLocale('zh');
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 5, percent: 50, unresolvedNotes: 0 }, MULTI_DONE),
		'已完成 5/10 (50%)'
	);
	L.nrSetLocale('en');
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 5, percent: 50, unresolvedNotes: 0 }, MULTI_DONE),
		'Done 5/10 (50%)'
	);
});

check('进度文案：全部完成无 emoji，有未解决批注时不算完成', () => {
	L.nrSetLocale('zh');
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 10, percent: 100, unresolvedNotes: 0 }, SINGLE_DONE),
		'全部完成 10/10'
	);
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 10, percent: 100, unresolvedNotes: 1 }, SINGLE_DONE),
		'确认 10/10 (100%)'
	);
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 10, percent: 100, unresolvedNotes: 0 }, SINGLE_DONE, {
			inlineOpen: 2,
		}),
		'确认 10/10 (100%)'
	);
	L.nrSetLocale('en');
	assertEq(
		L.nrFormatProgressLabel({ total: 10, done: 10, percent: 100, unresolvedNotes: 0 }, [
			{ id: 'confirmed', label: 'Confirmed', countsAsDone: true },
		]),
		'All done 10/10'
	);
});

check('一键标完剩余：只挑最外层未标记节点，子树靠继承', () => {
	const effective = L.nrComputeEffective(nodes, new Map());
	const derived = L.nrComputeDerived(nodes, new Map(), effective, L.NR_DEFAULT_STATUSES);
	const picked = L.nrPickOutermostUnmarked(nodes, effective, derived);
	assert(picked.length > 0, '没有挑出任何节点');
	assert(picked.length < nodes.length / 5, `落标过多：${picked.length}/${nodes.length}`);
	for (const i of picked) {
		assertEq(nodes[i].parentIndex, null, `节点 ${i} 不是最外层`);
		const set = new Set(picked);
		for (const d of descendants(i)) assertEq(set.has(d), false, `子树重复落标：${d}`);
	}
});

check('一键标完剩余：不覆盖已有的问题 / 待定', () => {
	const issueNode = findByHead('Red-Green List & WARD');
	const pendingNode = findByHead('Text Watermarks');
	const marks = L.nrAnchorMarks(nodes, [makeMark(issueNode, 'issue'), makeMark(pendingNode, 'pending')]);
	const explicit = L.nrBuildExplicitMap(nodes, marks);
	const effective = L.nrComputeEffective(nodes, explicit);
	const derived = L.nrComputeDerived(nodes, explicit, effective, L.NR_DEFAULT_STATUSES);
	const picked = L.nrPickOutermostUnmarked(nodes, effective, derived);
	const set = new Set(picked);

	assertEq(set.has(issueNode.index), false, '问题节点被覆盖');
	assertEq(set.has(pendingNode.index), false, '待定节点被覆盖');
	for (const d of descendants(issueNode.index)) assertEq(set.has(d), false, '问题子树被覆盖');

	// 落标后：没有未标记块，且原状态保持不变
	const pickedMarks = picked.map((i) =>
		Object.assign(makeMark(nodes[i], 'confirmed'), { _nodeIndex: i })
	);
	const all = marks.concat(pickedMarks);
	const explicit2 = L.nrBuildExplicitMap(nodes, all);
	const eff2 = L.nrComputeEffective(nodes, explicit2);
	const progress = L.nrComputeProgress(nodes, explicit2, eff2, L.NR_DEFAULT_STATUSES);
	assertEq(progress.unmarked, 0, '仍有未标记块');
	assertEq(eff2[issueNode.index].statusId, 'issue');
	assertEq(eff2[pendingNode.index].statusId, 'pending');
});

check('自动标记候选：跳过已标记与手动取消的块', () => {
	const fake = {
		nodes: [
			{ type: 'list-item', childIndices: [] },
			{ type: 'list-item', childIndices: [] },
			{ type: 'list-item', childIndices: [] },
			{ type: 'heading', childIndices: [0] },
		],
		effective: [
			{ statusId: null, source: 'none' },
			{ statusId: 'confirmed', source: 'explicit' },
			{ statusId: null, source: 'explicit-unmarked' },
			{ statusId: null, source: 'none' },
		],
	};
	assertEq(L.nrIsAutoMarkable(fake, 0), true, '未标记块应可自动标记');
	assertEq(L.nrIsAutoMarkable(fake, 1), false, '已有状态不应再标');
	assertEq(L.nrIsAutoMarkable(fake, 2), false, '手动取消标记的块应跳过');
	assertEq(L.nrIsAutoMarkable(fake, 3), false, '容器标题不计入');
});

check('停留计时：连续可见满 1.5 秒才算达标', () => {
	const since = new Map();
	assertEq(L.nrPickDwellReady([3], since, 1000, 1500), [], '首次见到不应达标');
	assertEq(L.nrPickDwellReady([3], since, 2400, 1500), [], '1.4 秒不应达标');
	assertEq(L.nrPickDwellReady([3], since, 2600, 1500), [3], '1.6 秒应达标');

	// 中途离开视口：计时重置
	const since2 = new Map();
	L.nrPickDwellReady([5], since2, 0, 1500);
	L.nrPickDwellReady([], since2, 800, 1500);
	assertEq(since2.has(5), false, '离开后应清除计时');
	L.nrPickDwellReady([5], since2, 900, 1500);
	assertEq(L.nrPickDwellReady([5], since2, 2000, 1500), [], '重新进入应重新计时');
});

/* ==========================================================================
 * 9. 阶段一回归：目录解析 / 64-bit 哈希 / 解析器边界 / IME 守卫
 * ========================================================================== */

group('9. stage1 · 社区合规与边界修复');

check('nrResolveReviewDir 优先使用 manifest.dir，其次 vault.configDir', () => {
	assertEq(
		L.nrResolveReviewDir({ vault: { configDir: '.custom' } }, { id: 'marginalia-review', dir: '.cfg/plugins/nr' }),
		'.cfg/plugins/nr/reviews'
	);
	assertEq(
		L.nrResolveReviewDir({ vault: { configDir: '.custom' } }, { id: 'marginalia-review' }),
		'.custom/plugins/marginalia-review/reviews'
	);
	assertEq(L.nrResolveReviewDir({}, { id: 'marginalia-review' }), 'plugins/marginalia-review/reviews');
});

check('nrPathHashHex 返回 16 位确定性十六进制哈希', () => {
	const h1 = L.nrPathHashHex('notes/alpha.md');
	const h2 = L.nrPathHashHex('notes/alpha.md');
	const h3 = L.nrPathHashHex('notes/beta.md');
	assertEq(h1.length, 16);
	assert(/^[0-9a-f]{16}$/.test(h1), `非法哈希：${h1}`);
	assertEq(h1, h2);
	assert(h1 !== h3, '不同路径应产出不同哈希');
});

check('行内三反引号开头的段落不被误判为代码块', () => {
	const t = ['# T', '```code``` is an inline sample', '', 'next paragraph'].join('\n');
	const ns = L.nrParseBlocks(t);
	assertEq(ns.filter((n) => n.type === 'fenced').length, 0, '不应误判为 fenced');
	assertEq(ns.filter((n) => n.type === 'paragraph').length, 2, '应得到两个普通段落');
});

check('$$\\begin{aligned} ... \\end{aligned}$$ 合并为单个公式块且不吞后续正文', () => {
	const t = ['# T', '$$\\begin{aligned}', 'a &= b + c \\\\', 'd &= e', '\\end{aligned}$$', '', 'after'].join('\n');
	const ns = L.nrParseBlocks(t);
	const f = ns.filter((n) => n.type === 'fenced');
	assertEq(f.length, 1);
	assertEq(f[0].startLine, 1);
	assertEq(f[0].endLine, 4);
	const tail = ns.find((n) => n.type === 'paragraph');
	assertEq(tail.rawHeadLine, 'after');
});

check('两个不同多行 $$ 公式块的 fingerprint 与 textHash 不碰撞', () => {
	const t = ['# T', '$$', 'E = mc^2', '$$', '', '$$', 'a^2 + b^2 = c^2', '$$'].join('\n');
	const ns = L.nrParseBlocks(t).filter((n) => n.type === 'fenced');
	assertEq(ns.length, 2);
	assert(ns[0].fingerprint !== ns[1].fingerprint, '公式块指纹碰撞');
	assert(ns[0].textHash !== ns[1].textHash, '公式块哈希碰撞');
});

check('nrBindDismiss 在 IME 组合输入期间忽略 Escape', () => {
	const listeners = new Map();
	const doc = {
		addEventListener(type, fn) {
			listeners.set(type, fn);
		},
		removeEventListener(type) {
			listeners.delete(type);
		},
	};
	const el = { contains: () => false };
	let dismissed = 0;
	const off = L.nrBindDismiss(doc, el, () => {
		dismissed += 1;
	});
	const keydown = listeners.get('keydown');
	keydown({ key: 'Escape', isComposing: true, preventDefault() {}, stopPropagation() {} });
	keydown({ key: 'Escape', keyCode: 229, preventDefault() {}, stopPropagation() {} });
	assertEq(dismissed, 0, 'IME 组合期间不应关闭浮层');
	keydown({ key: 'Escape', isComposing: false, keyCode: 27, preventDefault() {}, stopPropagation() {} });
	assertEq(dismissed, 1, '正常 Escape 应关闭浮层');
	off();
	assertEq(listeners.size, 0, 'dispose 后应解绑所有监听');
});

/* ==========================================================================
 * 10. 阶段二回归：i18n 双语 / 默认状态 / 颜色名
 * ========================================================================== */

group('10. stage2 · 国际化');

check('nrNormalizeLocale 识别 zh 与回退 en', () => {
	assertEq(L.nrNormalizeLocale('zh-CN'), 'zh');
	assertEq(L.nrNormalizeLocale('zh-TW'), 'zh');
	assertEq(L.nrNormalizeLocale('en-US'), 'en');
	assertEq(L.nrNormalizeLocale('fr'), 'en');
	assertEq(L.nrNormalizeLocale(''), 'en');
});

check('nrSetLocale / nrT 切换中英文并支持插值', () => {
	L.nrSetLocale('en');
	assertEq(L.nrGetLocale(), 'en');
	assertEq(L.nrT('topbar.unmarked'), 'Unmarked');
	assertEq(L.nrT('drawer.tabTodo', { count: 3 }), 'Pending (3)');

	L.nrSetLocale('zh');
	assertEq(L.nrGetLocale(), 'zh');
	assertEq(L.nrT('topbar.unmarked'), '未标记');
	assertEq(L.nrT('drawer.tabTodo', { count: 3 }), '待处理 (3)');
});

check('nrDefaultStatusesForLocale 保持 id 稳定且标签双语', () => {
	const en = L.nrDefaultStatusesForLocale('en');
	const zh = L.nrDefaultStatusesForLocale('zh');
	assertEq(en.map((s) => s.id), ['confirmed', 'pending', 'issue']);
	assertEq(zh.map((s) => s.id), ['confirmed', 'pending', 'issue']);
	assertEq(en.map((s) => s.label), ['Confirmed', 'Pending', 'Issue']);
	assertEq(zh.map((s) => s.label), ['确认', '待定', '有问题']);
});

check('nrColorName 返回可读颜色名称而非裸 hex', () => {
	L.nrSetLocale('en');
	assertEq(L.nrColorName('#f59e0b'), 'Amber');
	assertEq(L.nrColorName('#10b981'), 'Emerald');
	assertEq(L.nrColorName('#4d9a78'), 'Sage green');
	L.nrSetLocale('zh');
	assertEq(L.nrColorName('#f59e0b'), '琥珀黄');
	assertEq(L.nrColorName('#4d9a78'), '青绿');
	assertEq(L.nrColorName('#123456'), '#123456');
});

check('nrToggleMarkdownTask 正确切换任务列表复选框', () => {
	const src = ['- [ ] first', '  * [x] second', '1. [ ] third', '- plain'].join('\n');
	assertEq(L.nrToggleMarkdownTask(src, 0), ['- [x] first', '  * [x] second', '1. [ ] third', '- plain'].join('\n'));
	assertEq(L.nrToggleMarkdownTask(src, 1), ['- [ ] first', '  * [ ] second', '1. [ ] third', '- plain'].join('\n'));
	assertEq(L.nrToggleMarkdownTask(src, 2), ['- [ ] first', '  * [x] second', '1. [x] third', '- plain'].join('\n'));
	assertEq(L.nrToggleMarkdownTask(src, 9), src);
	assertEq(L.nrToggleMarkdownTask(src, -1), src);
});

check('nrContrastTextColor 为浅色状态返回深色文字、深色状态返回白色文字', () => {
	assertEq(L.nrContrastTextColor('#f59e0b'), '#111827');
	assertEq(L.nrContrastTextColor('#fde047'), '#111827');
	assertEq(L.nrContrastTextColor('#10b981'), '#111827');
	assertEq(L.nrContrastTextColor('#4d9a78'), '#ffffff');
	assertEq(L.nrContrastTextColor('#3b82f6'), '#ffffff');
	assertEq(L.nrContrastTextColor('#ef4444'), '#ffffff');
	assertEq(L.nrContrastTextColor('#1e293b'), '#ffffff');
	assertEq(L.nrContrastTextColor('#fff'), '#111827');
	assertEq(L.nrContrastTextColor('#000'), '#ffffff');
});

group('11. review-regressions · i18n 与孤立标记保护');

check('NR_I18N en 与 zh 键集合完全一致，且源码中所有字面量 nrT key 均存在', () => {
	const enKeys = Object.keys(L.NR_I18N.en).sort();
	const zhKeys = Object.keys(L.NR_I18N.zh).sort();
	assertEq(enKeys, zhKeys, 'en 与 zh 词典键集合不一致');

	const srcDir = path.join(ROOT, 'src');
	const srcFiles = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();
	const missing = [];
	for (const f of srcFiles) {
		const code = fs.readFileSync(path.join(srcDir, f), 'utf8');
		for (const m of code.matchAll(/\bnrT\(\s*(['"])([^'"]+)\1/g)) {
			const key = m[2];
			if (!(key in L.NR_I18N.en) || !(key in L.NR_I18N.zh)) {
				missing.push(`${f}:${key}`);
			}
		}
	}
	assertEq(missing, [], `存在未定义或仅单语存在的 nrT 键：${missing.join(', ')}`);
});

check('已孤立的段落标记在后续输入时保持孤立且不覆写指纹', () => {
	const text = '# Title\n\nCompletely unrelated paragraph about cooking pasta.\n\nFooter line.';
	const nodes = L.nrParseBlocks(text);
	const origFp = 'Theorem 3 states that all primes greater than two are odd';
	const mark = {
		id: 'bm_orphan',
		statusId: 'issue',
		note: 'Check proof of theorem 3',
		startLine: 2,
		blockType: 'paragraph',
		headingPath: ['Title'],
		fingerprint: origFp,
		textHash: L.nrHashHex(origFp),
		isOrphaned: false,
	};
	L.nrAnchorMarks(nodes, [mark], 52);
	assertEq(mark.isOrphaned, true);

	const text2 = text + '!';
	const nodes2 = L.nrParseBlocks(text2);
	const mapper = L.nrBuildOffsetMapper([
		{ fromA: text.length, toA: text.length, fromB: text.length, toB: text.length + 1 },
	]);
	L.nrResyncBlockMarks(nodes2, [mark], mapper);
	assertEq(mark.isOrphaned, true, '孤立段落标记不应因文末输入复活');
	assertEq(mark._nodeIndex, -1);
	assertEq(mark.fingerprint, origFp);
});

check('已孤立的划词标记在后续输入时保持孤立且不覆盖 selectedText', () => {
	const text = 'The conclusion shows that results vary widely.';
	const nodes = L.nrParseBlocks(text);
	const mark = {
		id: 'im_orphan',
		selectedText: 'quantum entanglement',
		comment: 'Verify this claim',
		startLine: 0,
		startChar: 4,
		endLine: 0,
		endChar: 24,
		styles: ['highlight'],
		color: '#f59e0b',
		resolved: false,
		isOrphaned: false,
	};
	L.nrAnchorInlineMarks(text, nodes, [mark], 62);
	assertEq(mark.isOrphaned, true);

	const text2 = text + '!';
	const mapper = L.nrBuildOffsetMapper([
		{ fromA: text.length, toA: text.length, fromB: text.length, toB: text.length + 1 },
	]);
	const collapsed = [];
	const kept = L.nrResyncInlineMarks(text2, [mark], mapper, collapsed);
	assertEq(kept.length, 0);
	assertEq(collapsed.length, 1);
	assertEq(collapsed[0].isOrphaned, true, '孤立划词标记不应因文末输入复活');
	assertEq(collapsed[0].selectedText, 'quantum entanglement');
});

group('自定义状态回退与最远已标记位置');

check('nrStatusById 对已移除状态返回友好文案而非裸 id', () => {
	L.nrSetLocale('zh');
	const zhFallback = L.nrStatusById(L.NR_DEFAULT_STATUSES, 'status_m5k9x2');
	assertEq(zhFallback.label, '已移除状态');
	assertEq(zhFallback._removed, true);
	L.nrSetLocale('en');
	const enFallback = L.nrStatusById(L.NR_DEFAULT_STATUSES, 'status_m5k9x2');
	assertEq(enFallback.label, 'Removed status');
	assertEq(enFallback._removed, true);
});

check('nrFindFurthestMarkedRange 返回最远的已标记/继承块或未失锚划词', () => {
	const sample = ['# Title', '', 'First para.', '', 'Second para.', '', 'Third para.'].join('\n');
	const ns = L.nrParseBlocks(sample);
	const emptyVal = {
		nodes: ns,
		effective: ns.map(() => ({ statusId: null, source: 'none' })),
		explicitMap: new Map(),
		inlineMarks: [],
	};
	assertEq(L.nrFindFurthestMarkedRange(emptyVal), null);

	// 标题标了确认，所有子节点继承确认 → 最远为 Third para
	const effAll = ns.map(() => ({ statusId: 'confirmed', source: 'inherited' }));
	effAll[0] = { statusId: 'confirmed', source: 'explicit' };
	const furthestAll = L.nrFindFurthestMarkedRange({
		nodes: ns,
		effective: effAll,
		explicitMap: new Map(),
		inlineMarks: [],
	});
	const third = ns.find((n) => n.rawHeadLine === 'Third para.');
	assertEq(furthestAll.from, third.from);
	assertEq(furthestAll.to, third.to);

	// 若最后一段显式取消（statusId=null），应回退到 Second para
	effAll[third.index] = { statusId: null, source: 'explicit' };
	const second = ns.find((n) => n.rawHeadLine === 'Second para.');
	const furthestSecond = L.nrFindFurthestMarkedRange({
		nodes: ns,
		effective: effAll,
		explicitMap: new Map(),
		inlineMarks: [],
	});
	assertEq(furthestSecond.from, second.from);

	// 行内标记比块更靠后时优先命中行内标记（失锚行内忽略）
	const inlinePos = sample.indexOf('Third');
	const furthestInline = L.nrFindFurthestMarkedRange({
		nodes: ns,
		effective: effAll,
		explicitMap: new Map(),
		inlineMarks: [
			{ isOrphaned: false, _from: inlinePos, _to: inlinePos + 5 },
			{ isOrphaned: true, _from: sample.length - 1, _to: sample.length },
		],
	});
	assertEq(furthestInline.from, inlinePos);
	assertEq(furthestInline.to, inlinePos + 5);
});

group('block-parser · 普通段落切分模式 & strictLineBreaks');
check('singleLineParagraphs 按单回车切分普通行，但仍合并引用/表格/代码块', () => {
	const transcript = [
		'Speaker1 00:02',
		'好的。',
		'Speaker2 00:03',
		'第一题。',
		'',
		'> 引用第一行',
		'> 引用第二行',
		'',
		'| A | B |',
		'| --- | --- |',
		'| 1 | 2 |',
		'',
		'```js',
		'const a = 1;',
		'const b = 2;',
		'```',
	].join('\n');

	const blankNodes = L.nrParseBlocks(transcript);
	assertEq(blankNodes.length, 4, '默认按空行分段应得到 4 个块');
	assertEq(blankNodes[0].type, 'paragraph');

	const singleNodes = L.nrParseBlocks(transcript, { singleLineParagraphs: true });
	assertEq(singleNodes.length, 7, 'singleLineParagraphs 应将 4 行普通文本拆为 4 块 + 引用/表格/代码块');
	assertEq(singleNodes.slice(0, 4).map((n) => n.type), ['paragraph', 'paragraph', 'paragraph', 'paragraph']);
	assertEq(singleNodes[4].type, 'blockquote');
	assertEq(singleNodes[5].type, 'table');
	assertEq(singleNodes[6].type, 'fenced');
});

check('nrShouldSplitSingleLine 尊重 single / blank / auto（跟随 strictLineBreaks）', () => {
	assertEq(L.nrShouldSplitSingleLine({ vault: { getConfig: () => true } }, 'single'), true);
	assertEq(L.nrShouldSplitSingleLine({ vault: { getConfig: () => false } }, 'blank'), false);
	assertEq(L.nrShouldSplitSingleLine({ vault: { getConfig: () => false } }, 'auto'), true);
	assertEq(L.nrShouldSplitSingleLine({ vault: { getConfig: () => true } }, 'auto'), false);
	assertEq(L.nrShouldSplitSingleLine({ vault: { getConfig: () => undefined } }, 'auto'), true);
	assertEq(L.nrShouldSplitSingleLine(null, 'auto'), true);
});

group('status-cascade · 容器标题未解决备注');
check('容器标题上的未解决备注计入 unresolvedNotes，阻止误判全部完成', () => {
	const md = '## Section\n\nBody paragraph.';
	const ns = L.nrParseBlocks(md);
	assertEq(ns.length, 2);
	const marks = [
		{ _nodeIndex: 0, statusId: null, note: 'Check title', resolved: false },
		{ _nodeIndex: 1, statusId: 'confirmed', note: '', resolved: false },
	];
	const explicitMap = L.nrBuildExplicitMap(ns, marks);
	const effective = L.nrComputeEffective(ns, explicitMap);
	const progress = L.nrComputeProgress(ns, explicitMap, effective, L.NR_DEFAULT_STATUSES);
	assertEq(progress.done, progress.total);
	assertEq(progress.unresolvedNotes, 1, '容器标题未解决备注应计入 unresolvedNotes');
	const label = L.nrFormatProgressLabel(progress, L.NR_DEFAULT_STATUSES);
	assert(!/All done|全部完成/.test(label), `不应误判为全部完成：${label}`);
});

check('nrIsBlockActionResolved 区分段落级完成态与备注解决态', () => {
	const statuses = L.NR_DEFAULT_STATUSES;
	const value = {
		statuses,
		effective: [
			{ statusId: 'issue' },
			{ statusId: 'confirmed' },
			{ statusId: 'confirmed' },
			{ statusId: 'issue' },
			{ statusId: null },
		],
	};
	assertEq(
		L.nrIsBlockActionResolved(value, 0, { note: 'Fixed', resolved: true }),
		false,
		'issue + 已解决备注：段落本身仍未完成'
	);
	assertEq(
		L.nrIsBlockActionResolved(value, 1, { note: 'Still open', resolved: false }),
		false,
		'confirmed + 未解决备注：段落本身仍待处理'
	);
	assertEq(
		L.nrIsBlockActionResolved(value, 2, { note: '', resolved: false }),
		true,
		'confirmed + 无备注：段落已完成'
	);
	assertEq(
		L.nrIsBlockActionResolved(value, 3, { note: '', resolved: true }),
		false,
		'issue + 无备注 + 残留 resolved=true：段落仍待处理'
	);
	assertEq(
		L.nrIsBlockActionResolved(value, 4, { note: 'Done', resolved: true }),
		true,
		'无状态纯备注且已解决：已完成'
	);
});

/* ==========================================================================
 * 结果
 * ========================================================================== */

console.log('');
if (failures.length) {
	console.log(`\x1b[31m${failures.length} 项失败\x1b[0m / ${passed + failures.length} 项`);
	for (const f of failures) {
		console.log(`  · [${f.group}] ${f.label}\n    ${f.error.stack.split('\n').slice(0, 3).join('\n    ')}`);
	}
	process.exit(1);
}
console.log(`\x1b[32m全部 ${passed} 项断言通过\x1b[0m`);
