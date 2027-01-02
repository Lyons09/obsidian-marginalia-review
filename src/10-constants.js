'use strict';
/* ==========================================================================
 * Marginalia Review · 10-constants
 * 常量、默认状态配置、哈希与通用小工具。
 * 本文件是拼接后的 main.js 的第一个片段，负责 'use strict'。
 * ========================================================================== */

const NR_ID = 'marginalia-review';
const NR_SCHEMA_VERSION = 1;

/** 规范化相对路径（运行期优先用 Obsidian normalizePath，纯函数环境自动回退） */
function nrNormalizeRelPath(p) {
	const raw = String(p == null ? '' : p);
	if (typeof nrObsidian !== 'undefined' && nrObsidian && typeof nrObsidian.normalizePath === 'function') {
		return nrObsidian.normalizePath(raw);
	}
	return raw.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
}

/** 动态解析审阅数据目录（兼容自定义 configDir 与 Obsidian 社区审核规范） */
function nrResolveReviewDir(app, manifest) {
	const id = (manifest && manifest.id) || NR_ID;
	if (manifest && manifest.dir) {
		return nrNormalizeRelPath(`${manifest.dir}/reviews`);
	}
	const configDir = app && app.vault && app.vault.configDir ? app.vault.configDir : '';
	if (configDir) {
		return nrNormalizeRelPath(`${configDir}/plugins/${id}/reviews`);
	}
	return nrNormalizeRelPath(`plugins/${id}/reviews`);
}

/** 特殊保留状态：显式覆盖为「未审」 */
const NR_UNMARKED = '__unmarked__';

const NR_NEUTRAL_COLOR = '#94a3b8';

const NR_DEFAULT_STATUSES = [
	{ id: 'confirmed', label: 'Confirmed', color: '#4d9a78', icon: 'check', countsAsDone: true },
	{ id: 'pending', label: 'Pending', color: '#f59e0b', icon: 'clock', countsAsDone: false },
	{ id: 'issue', label: 'Issue', color: '#ef4444', icon: 'alert-circle', countsAsDone: false },
];

/** 划词预设色板 */
const NR_PRESET_COLORS = ['#f59e0b', '#4d9a78', '#3b82f6', '#ef4444', '#8b5cf6'];

const NR_INLINE_STYLES = [
	{ id: 'highlight', icon: 'highlighter' },
	{ id: 'underline', icon: 'underline' },
	{ id: 'strikethrough', icon: 'strikethrough' },
	{ id: 'bold', icon: 'bold' },
];

const NR_TOPBAR_TOOLS = [
	{ id: 'furthest', icon: 'arrow-down-to-line', i18nKey: 'settings.toolFurthest' },
	{ id: 'dim', icon: 'eye', i18nKey: 'settings.toolDim' },
	{ id: 'auto', icon: 'book-open-check', i18nKey: 'settings.toolAuto' },
	{ id: 'markrest', icon: 'check-check', i18nKey: 'settings.toolMarkRest' },
	{ id: 'memo', icon: 'notebook-pen', i18nKey: 'settings.toolMemo' },
	{ id: 'drawer', icon: 'panel-right', i18nKey: 'settings.toolDrawer' },
	{ id: 'clear', icon: 'trash-2', i18nKey: 'settings.toolClear' },
];

const NR_DEFAULT_SETTINGS = {
	language: 'auto',
	statuses: NR_DEFAULT_STATUSES.map((s) => Object.assign({}, s)),
	autoNoteStatusId: 'issue',
	autoInlineCommentStatusId: '',
	/** 「弱化已读」的**不透明度**（CSS opacity）：1 = 与正文一致，0 = 完全淡出 */
	dimOpacity: 0.6,
	hoverDelay: 120,
	/** 左侧圆点垂直对齐：'top' 首行对齐（与 Bullet / 折叠三角平齐）| 'center' 整段居中 */
	gutterAlign: 'top',
	/** 圆点与右侧内容（行号或正文）之间的距离（px），即 gutter 的右侧留白 */
	gutterGap: 4,
	/** 状态竖线与纯文本/标题首字之间的额外呼吸间距（px），0 为主题默认 */
	barGap: 4,
	/**
	 * 圆点相对原生行号的位置（仅在开启行号时生效）：
	 * 'left-of-numbers' | 'right-of-numbers' | 'hide-numbers'
	 */
	gutterPosition: 'left-of-numbers',
	/** 右侧汇总抽屉宽度（px） */
	drawerWidth: 250,
	/** 整篇备忘浮窗默认宽高（px）与位置 */
	memoWidth: 420,
	memoHeight: 280,
	memoPosition: 'top-right',
	memoCustomPos: null,
	/** 外部改写文档后，是否把阅读位置恢复到原来的段落 */
	preserveScrollOnExternalEdit: true,
	/** 普通自然段切分方式：'auto'（跟随严格换行）| 'single'（每次回车独立成段）| 'blank'（仅空行分段） */
	paragraphSplit: 'auto',
	/** 「复制导出」默认选项与自定义 AI 提示词（留空则使用当前语言内置默认） */
	exportOptions: {
		includeMemo: true,
		includeComments: true,
		includeStatusIds: [],
		includeAiPrompt: true,
	},
	aiPromptTemplate: '',
	topbarChips: {},
	topbarTools: {
		furthest: true,
		dim: true,
		auto: true,
		markrest: true,
		memo: true,
		drawer: true,
		clear: true,
	},
};

/** 运行时桥：CM6 扩展在纯函数里无法直接拿到插件实例，用单例登记。 */
const NR_RUNTIME = {
	plugin: null,
	onGutterClick: null,
	onGutterHover: null,
};

/* --------------------------------------------------------------------------
 * 哈希 / id / 工具
 * -------------------------------------------------------------------------- */

/** FNV-1a 32bit，返回无符号整数 */
function nrFnv1a32(str) {
	let h = 0x811c9dc5;
	const s = String(str == null ? '' : str);
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
	}
	return h >>> 0;
}

function nrHashHex(str) {
	return nrFnv1a32(str).toString(16).padStart(8, '0');
}

/** 64-bit 确定性路径哈希（两趟独立 FNV-1a，降低大库文件名碰撞概率） */
function nrPathHashHex(str) {
	const s = String(str == null ? '' : str);
	const h1 = nrFnv1a32(s);
	let h2 = 0x9e3779b9;
	for (let i = s.length - 1; i >= 0; i--) {
		h2 ^= s.charCodeAt(i);
		h2 = (h2 + ((h2 << 1) + (h2 << 4) + (h2 << 7) + (h2 << 8) + (h2 << 24))) >>> 0;
	}
	h2 ^= 0x00;
	h2 = (h2 + ((h2 << 1) + (h2 << 4) + (h2 << 7) + (h2 << 8) + (h2 << 24))) >>> 0;
	return h1.toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function nrUid(prefix) {
	return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function nrClamp(v, min, max) {
	if (v < min) return min;
	if (v > max) return max;
	return v;
}

function nrRgba(hex, alpha) {
	const raw = String(hex || '').replace('#', '').trim();
	const full =
		raw.length === 3
			? raw
					.split('')
					.map((c) => c + c)
					.join('')
			: raw.padEnd(6, '0').slice(0, 6);
	const r = parseInt(full.slice(0, 2), 16) || 0;
	const g = parseInt(full.slice(2, 4), 16) || 0;
	const b = parseInt(full.slice(4, 6), 16) || 0;
	return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 计算给定 hex 背景色上满足可读对比度的前景色（深灰或纯白） */
function nrContrastTextColor(hex) {
	const raw = String(hex || '').replace('#', '').trim();
	const full =
		raw.length === 3
			? raw
					.split('')
					.map((c) => c + c)
					.join('')
			: raw.padEnd(6, '0').slice(0, 6);
	const lin = (v) => {
		const c = (Number.isFinite(v) ? v : 0) / 255;
		return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
	};
	const r = lin(parseInt(full.slice(0, 2), 16));
	const g = lin(parseInt(full.slice(2, 4), 16));
	const b = lin(parseInt(full.slice(4, 6), 16));
	const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return lum > 0.30 ? '#111827' : '#ffffff';
}

function nrTruncate(text, max) {
	const s = String(text || '').replace(/\s+/g, ' ').trim();
	if (s.length <= max) return s;
	return s.slice(0, max - 1) + '…';
}

/** 切换 Markdown 文本中第 targetIndex 个任务复选框（0-based） */
function nrToggleMarkdownTask(text, targetIndex) {
	const src = String(text == null ? '' : text);
	if (typeof targetIndex !== 'number' || targetIndex < 0) return src;
	const lines = src.split('\n');
	const re = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/;
	let count = 0;
	for (let i = 0; i < lines.length; i++) {
		const m = re.exec(lines[i]);
		if (!m) continue;
		if (count === targetIndex) {
			const next = m[2] === ' ' ? 'x' : ' ';
			lines[i] = lines[i].replace(re, `$1${next}$3`);
			return lines.join('\n');
		}
		count += 1;
	}
	return src;
}

/** 取状态配置，找不到时回退到一个中性占位，避免任何地方读到 undefined。 */
function nrStatusById(statuses, id) {
	if (!id || id === NR_UNMARKED) return null;
	const list = Array.isArray(statuses) && statuses.length ? statuses : NR_DEFAULT_STATUSES;
	for (const s of list) if (s.id === id) return s;
	const fallbackLabel = typeof nrT === 'function' ? nrT('common.removedStatus') : 'Removed status';
	return { id, label: fallbackLabel, color: NR_NEUTRAL_COLOR, icon: 'circle', countsAsDone: false, _removed: true };
}

function nrIsDoneStatus(statuses, id) {
	const s = nrStatusById(statuses, id);
	return !!(s && s.countsAsDone);
}

/* --------------------------------------------------------------------------
 * 划词标记：多样式模型（styles: string[]，兼容旧数据单字段 style）
 * -------------------------------------------------------------------------- */

/** 取一条划词标记的样式数组（永远返回新数组，调用方可安全修改） */
function nrInlineStylesOf(mark) {
	if (!mark) return [];
	if (Array.isArray(mark.styles)) {
		return mark.styles.filter((x) => typeof x === 'string' && x);
	}
	if (typeof mark.style === 'string' && mark.style) return [mark.style];
	return [];
}

/** 归一化写回：始终落 styles 数组，并清掉旧的单值 style 字段 */
function nrNormalizeInlineMark(mark) {
	if (!mark) return mark;
	const styles = nrInlineStylesOf(mark);
	mark.styles = styles;
	if ('style' in mark) delete mark.style;
	return mark;
}

/** 在样式数组里切换一项，返回新数组（不修改入参） */
function nrToggleStyleInList(styles, style) {
	const list = Array.isArray(styles) ? styles.slice() : [];
	const at = list.indexOf(style);
	if (at >= 0) list.splice(at, 1);
	else list.push(style);
	return list;
}

/**
 * 只有「带非空文字批注且未解决」的划词标记才算待处理。
 * 纯高亮 / 下划线 / 删除线 / 加粗只是视觉标记，不进待办队列。
 */
function nrInlineIsPending(mark) {
	if (!mark || mark.resolved) return false;
	return !!(mark.comment && String(mark.comment).trim());
}

/**
 * 状态配置签名：用来判断编辑器里的状态表是否已落后于设置。
 * 每次 refreshView 都做一次 JSON.stringify 比对太浪费，改成两侧各算一次字符串。
 */
function nrStatusSignature(statuses) {
	try {
		return JSON.stringify(statuses || []);
	} catch (e) {
		return '';
	}
}

/* --------------------------------------------------------------------------
 * 跨窗口安全的定时器槽位
 * 副屏窗口的 setTimeout 返回的 id 只能由同一个 window 清除，
 * 用全局 clearTimeout 清另一个窗口的 timer 是无效的（这正是胶囊闪烁的成因之一）。
 * -------------------------------------------------------------------------- */

function nrTimerSlot() {
	return { win: null, id: 0 };
}

function nrTimerClear(slot) {
	if (!slot) return;
	if (slot.win && slot.id) {
		try {
			slot.win.clearTimeout(slot.id);
		} catch (e) {
			/* 窗口已销毁 */
		}
	}
	slot.win = null;
	slot.id = 0;
}

function nrTimerSet(slot, win, fn, ms) {
	nrTimerClear(slot);
	const target = win || (typeof window !== 'undefined' ? window : null);
	if (!target) return;
	slot.win = target;
	slot.id = target.setTimeout(() => {
		slot.win = null;
		slot.id = 0;
		fn();
	}, ms);
}
