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

/* ==========================================================================
 * Marginalia Review · 15-i18n
 * 零依赖中英文国际化（默认回退 en）。
 * 语言选择顺序：设置项 language ('en'|'zh') -> Obsidian getLanguage() ->
 *               window.moment.locale() -> navigator.language -> 'en'
 * ========================================================================== */

let nrActiveLocale = 'en';

function nrNormalizeLocale(raw) {
	const s = String(raw || '').trim().toLowerCase();
	if (s.startsWith('zh')) return 'zh';
	return 'en';
}

function nrDetectLocale() {
	let raw = '';
	try {
		if (
			typeof nrObsidian !== 'undefined' &&
			nrObsidian &&
			typeof nrObsidian.getLanguage === 'function'
		) {
			raw = nrObsidian.getLanguage() || '';
		}
	} catch (e) {
		/* 忽略 */
	}
	if (!raw) {
		try {
			if (
				typeof window !== 'undefined' &&
				window.moment &&
				typeof window.moment.locale === 'function'
			) {
				raw = window.moment.locale() || '';
			}
		} catch (e) {
			/* 忽略 */
		}
	}
	if (!raw) {
		try {
			if (typeof navigator !== 'undefined' && navigator.language) {
				raw = navigator.language;
			}
		} catch (e) {
			/* 忽略 */
		}
	}
	return nrNormalizeLocale(raw);
}

function nrSetLocale(pref) {
	if (pref === 'en' || pref === 'zh') nrActiveLocale = pref;
	else nrActiveLocale = nrDetectLocale();
	return nrActiveLocale;
}

function nrGetLocale() {
	return nrActiveLocale;
}

const NR_I18N = {
	en: {
		// Common
		'common.close': 'Close',
		'common.cancel': 'Cancel',
		'common.delete': 'Delete',
		'common.edit': 'Edit',
		'common.note': 'Note',
		'common.fallbackNoteName': 'Current note',
		'common.statusFallback': 'Status',
		'common.removedStatus': 'Removed status',
		'common.noSection': 'No section',

		// Default statuses
		'status.confirmed': 'Confirmed',
		'status.pending': 'Pending',
		'status.issue': 'Issue',

		// Inline styles & preset colors
		'style.highlight': 'Highlight',
		'style.underline': 'Underline',
		'style.strikethrough': 'Strikethrough',
		'style.bold': 'Bold',
		'color.#f59e0b': 'Amber',
		'color.#10b981': 'Emerald',
		'color.#4d9a78': 'Sage green',
		'color.#3b82f6': 'Blue',
		'color.#ef4444': 'Red',
		'color.#8b5cf6': 'Violet',

		// Progress
		'progress.doneFallback': 'Done',
		'progress.allDone': 'All done {done}/{total}',

		// View action toggle
		'action.toggle': 'Toggle review mode (Marginalia Review)',
		'action.disable': 'Disable review mode',
		'action.resume': 'This note has saved review progress. Click to resume.',
		'action.enable': 'Enable review mode',

		// Gutter & hover capsule
		'gutter.tipLabeled': '{label} (click to toggle "{done}", Shift+click another block for range, hover to change)',
		'gutter.tipEmpty': 'Click to mark "{done}" (Shift+click another block for range), hover for more',
		'capsule.note': 'Add or edit block note',
		'capsule.unmarkInherited': 'Unmark this block only (keeps parent)',
		'capsule.unmarkExplicit': 'Clear this block status',
		'block.noteChipAria': 'Block note: {text}. Click to edit.',

		// Inline badges, hover tooltip, mobile bar, selection toolbar
		'inline.badgeResolved': 'Comment resolved (click to edit)',
		'inline.badgeOpen': 'Open comment (click to view)',
		'inline.commentFallback': 'Comment',
		'inline.resolvedBadge': 'Resolved',
		'inline.editComment': 'Edit comment',
		'inline.addComment': 'Add comment',
		'inline.markResolved': 'Resolve',
		'inline.markUnresolved': 'Reopen',
		'inline.remove': 'Remove mark',
		'inline.barEdit': 'Edit',
		'inline.barComment': 'Comment',
		'toolbar.styleTip': '{label} (click again to toggle off)',
		'toolbar.comment': 'Add comment',
		'toolbar.eraser': 'Clear inline marks in selection',

		// Popover
		'popover.blockNoteTitle': 'Block note',
		'popover.inlineCommentTitle': 'Inline comment',
		'popover.placeholder': 'Write a question, check item, or revision note (Markdown supported)',

		// Topbar
		'topbar.unmarked': 'Unmarked',
		'topbar.comments': 'Comments',
		'topbar.chipAria': '{label}: {count}. Click to jump to next.',
		'topbar.commentsChipAria': 'Unresolved comments: {count} (block notes & inline comments). Click to jump to next.',
		'topbar.furthest': 'Jump to furthest marked position (resume reading)',
		'topbar.furthestEmpty': 'No marked blocks yet',
		'topbar.dimOff': 'Stop dimming completed blocks',
		'topbar.dimOn': 'Dim completed blocks',
		'topbar.autoOff': 'Disable auto-mark while reading',
		'topbar.autoOn': 'Auto-mark blocks while reading',
		'topbar.markRest': 'Mark remaining unmarked blocks as "{done}"',
		'topbar.markRestEmpty': 'No unmarked blocks left',
		'topbar.drawer': 'Toggle summary drawer',
		'topbar.clear': 'Clear all review marks in this note',
		'topbar.memo': 'Note memo',
		'topbar.memoHasData': 'Note memo (has content)',

		// Note memo
		'memo.title': 'Note memo',
		'memo.placeholder': 'Jot down overall thoughts, follow-ups, or next steps for this note (Markdown supported)',
		'memo.copy': 'Copy memo',
		'memo.copied': 'Note memo copied to clipboard',
		'memo.clear': 'Clear memo',
		'memo.editHint': 'Click to edit',
		'memo.preview': 'Preview Markdown',
		'memo.edit': 'Edit Markdown',
		'memo.resizeAria': 'Drag to resize note memo',
		'memo.dragHint': 'Drag to move · Double-click to reset position',
		'memo.resetPosition': 'Reset position',
		'memo.positionReset': 'Note memo position reset',
		'memo.clearedNotice': 'Note memo cleared',
		'memo.restoredNotice': 'Note memo restored',

		// Drawer
		'drawer.resizeAria': 'Drag to resize summary drawer',
		'drawer.title': 'Review summary',
		'drawer.close': 'Collapse summary drawer',
		'drawer.tabTodo': 'Pending ({count})',
		'drawer.tabComments': 'Comments ({count})',
		'drawer.tabAll': 'All',
		'drawer.emptyAll': 'No review records yet',
		'drawer.emptyComments': 'No written comments or notes yet',
		'drawer.emptyCommentsOpen': 'No unresolved comments',
		'drawer.emptyCommentsResolved': 'No resolved comments',
		'drawer.filterAll': 'All {count}',
		'drawer.filterOpen': 'Open {count}',
		'drawer.filterResolved': 'Resolved {count}',
		'drawer.emptyTodo': 'No pending blocks or comments',
		'drawer.inherited': 'Inherited',
		'drawer.commentOnly': 'Comment only',
		'drawer.orphan': 'Text changed',
		'drawer.orphanTip': 'The original text was edited or deleted and cannot be located automatically.',
		'drawer.copyExport': 'Copy to clipboard',
		'drawer.exportOptions': 'What to copy',
		'drawer.exportMemo': 'Note memo',
		'drawer.exportComments': 'All open block & inline notes',
		'drawer.exportStatusesHeading': 'Also include bare status blocks',
		'drawer.exportIncludeAiPrompt': 'Prepend prompt header',
		'drawer.exportPromptHint': 'Defaults to AI prompt · edit in Settings',
		'drawer.exportEditPrompt': 'Edit prompt in Settings',
		'drawer.exportCopyNow': 'Copy now',
		'drawer.copySummaryPrefix': 'Will copy: {items}',
		'drawer.copySummaryWithPrompt': '{items} (+ prompt)',
		'drawer.copySummaryEmpty': 'No content selected — open options to choose',

		// Clear dialog
		'dialog.clearTitle': 'Clear review marks',
		'dialog.clearWarn': '{count} pending items remain (including open comments)',
		'dialog.clearStatItem': '{label}: {count}',
		'dialog.clearStatInline': 'Inline marks/comments: {count}',
		'dialog.clearStatMemo': 'Note memo: {chars} chars',
		'dialog.clearNote': 'This never modifies note text — only review records are removed. Undo is available for 10 seconds.',
		'dialog.clearAll': 'Clear all and exit review',
		'dialog.clearDoneOnly': 'Clear "{done}" marks only (keep pending & comments)',
		'dialog.clearDoneOnlyMulti': 'Clear completed marks only (keep pending & comments)',

		// Pending Markdown export
		'export.title': '## {name} · Review summary',
		'export.fileLine': '> File: `{path}`',
		'export.aiIntro': 'Please revise the note below based on my review feedback. Preserve the original language and style, edit only the flagged blocks or passages, and leave all other sections untouched.',
		'export.aiTargetFile': '- **Target file**: `{path}`',
		'export.aiReviewData': '- **Review data**: `{path}` (optional JSON reference)',
		'export.aiCopied': 'Review content with prompt copied to clipboard',
		'export.jsonPathCopied': 'Review JSON path copied: {path}',
		'export.noReviewFile': 'No saved review data for this note yet',
		'export.emptyNotice': 'Nothing matches your selected copy options',
		'export.memoHeading': '### Note memo',
		'export.empty': '_No pending items._',
		'export.unmarkedTag': '[Unmarked]',
		'export.inlineLabel': 'Inline comment',
		'export.copied': 'Review content copied to clipboard',
		'export.copyFailed': 'Copy failed. Check clipboard permissions.',

		// Notices
		'notice.storeFailure': 'Marginalia Review: Failed to read review data for {path}. Writes are paused to avoid overwriting. Check the reviews folder.',
		'notice.readingViewUnsupported': 'Marginalia Review works in Live Preview and Source mode. Switch from Reading view to start reviewing.',
		'notice.blockUnlocated': 'This block can no longer be located. You can delete this record.',
		'notice.inlineOrphaned': 'This comment lost its anchor (the original text may have been deleted).',
		'notice.blockOrphaned': 'This block lost its anchor (the original text may have been deleted).',
		'notice.noUnmarked': 'No unmarked blocks left',
		'notice.noKind': 'No "{label}" items left',
		'notice.noActionable': 'No pending items left',
		'notice.reviewEnabled': 'Review mode enabled: click the left gutter dot to mark blocks',
		'notice.noDoneStatus': 'No completed status available. Check "Counts as done" for a status in settings.',
		'notice.markRestDone': 'Marked {count} remaining blocks as "{label}"',
		'notice.autoOn': 'Auto-mark enabled: blocks visible for 1.5s are marked automatically',
		'notice.autoOff': 'Auto-mark disabled',
		'notice.externalDrop': 'Document updated externally: {count} marks could not be re-anchored',
		'notice.restoreBackupBtn': 'Restore backup',
		'notice.openNoteToRestore': 'Open the note you want to restore first',
		'notice.noBackup': 'No backup available for this note',
		'notice.restoredBackup': 'Review marks restored from backup',
		'notice.clearedDone': 'Cleared completed marks',
		'notice.clearedAll': 'Cleared all review marks',
		'notice.undoBtn': 'Undo',
		'notice.noUndo': 'Nothing to undo',
		'notice.undone': 'Restored review marks',
		'notice.openMdFirst': 'Open a Markdown note first',
		'notice.statusMissing': 'That status no longer exists. Check plugin settings.',
		'notice.cursorNotOnBlock': 'Cursor is not on a markable block',
		'notice.reloaded': 'Review marks reloaded',
		'notice.minOneStatus': 'Keep at least one status',
		'notice.minOneDoneStatus': 'Keep at least one "Counts as done" status to track progress',
		'notice.noMarkedYet': 'No marked blocks or passages in this note yet',
		'notice.noteDeleted': 'Block note deleted',
		'notice.noteRestored': 'Block note restored',
		'notice.inlineDeleted': 'Inline mark removed',
		'notice.inlineRestored': 'Inline mark restored',

		// Settings
		'settings.headingGeneral': 'General & statuses',
		'settings.languageName': 'Language',
		'settings.languageDesc': 'Choose the display language for Marginalia Review. Reload the plugin to update command palette names.',
		'settings.langAuto': 'Follow Obsidian',
		'settings.langEn': 'English',
		'settings.langZh': '简体中文',
		'settings.languageReloadHint': 'Language updated. Reload the plugin to refresh command palette names.',
		'settings.headingStatuses': 'Statuses',
		'settings.addStatus': 'Add status',
		'settings.resetStatuses': 'Reset defaults',
		'settings.statusDefaultName': 'Status {n}',
		'settings.statusLabelAria': 'Status label',
		'settings.statusColorAria': 'Status color',
		'settings.statusIconPlaceholder': 'Icon name (e.g. check)',
		'settings.statusIconAria': 'Icon name',
		'settings.countsAsDone': 'Counts as done',
		'settings.moveUpAria': 'Move status up',
		'settings.moveDownAria': 'Move status down',
		'settings.deleteStatusAria': 'Delete status',
		'settings.statusesFootPrefix': 'Statuses marked "Counts as done" count toward review progress (typically just one). Icon names follow ',
		'settings.statusesFootLink': 'Lucide icons',
		'settings.statusesFootSuffix': '.',
		'settings.statusesResetNotice': 'Statuses reset to defaults',
		'settings.statusesRestoredNotice': 'Previous statuses restored',
		'settings.colName': 'Name',
		'settings.colColor': 'Color',
		'settings.colIcon': 'Lucide icon',
		'settings.colDone': 'Progress',
		'settings.invalidIconHint': 'Unknown Lucide icon — using fallback dot',
		'settings.headingToolbar': 'Toolbar & panels',
		'settings.topbarChipsName': 'Topbar progress & counter chips',
		'settings.topbarChipsDesc': 'Choose which progress bar and counter chips appear in the top review bar. Hidden items remain available in the summary drawer and hotkeys.',
		'settings.chipProgress': 'Progress bar',
		'settings.topbarToolsName': 'Topbar action buttons',
		'settings.topbarToolsDesc': 'Choose which action icons appear on the right side of the review bar. Hidden actions remain available in the command palette and hotkeys.',
		'settings.toolFurthest': 'Jump to furthest',
		'settings.toolDim': 'Dim completed',
		'settings.toolAuto': 'Auto-mark',
		'settings.toolMarkRest': 'Mark remaining',
		'settings.toolMemo': 'Note memo',
		'settings.toolDrawer': 'Summary drawer',
		'settings.toolClear': 'Clear marks',
		'settings.panelSizesSummary': 'Default panel & memo sizes',
		'settings.panelSizesHint': 'Dragging the drawer edge or memo corners updates these automatically.',
		'settings.drawerWidthName': 'Default summary drawer width',
		'settings.drawerWidthDesc': 'Initial width of the right-side summary drawer in pixels.',
		'settings.memoWidthName': 'Default note memo width',
		'settings.memoWidthDesc': 'Width of the floating note memo in pixels.',
		'settings.memoHeightName': 'Default note memo height',
		'settings.memoHeightDesc': 'Height of the floating note memo in pixels.',
		'settings.memoPosName': 'Note memo default position',
		'settings.memoPosDesc': 'Where the floating note memo opens inside the editor. Dragging its header remembers a custom position; click the header reset icon or double-click the header to reset.',
		'settings.memoPosTopRight': 'Top right (default)',
		'settings.memoPosBottomRight': 'Bottom right',
		'settings.memoPosTopLeft': 'Top left',
		'settings.memoPosBottomLeft': 'Bottom left',
		'settings.memoPosCustom': 'Remember dragged position (defaults to top right)',
		'settings.headingReview': 'Margin & review',
		'settings.autoNoteStatusName': 'Auto-mark status when adding a note',
		'settings.autoNoteStatusDesc': 'Assigned automatically when writing a note on an unmarked or completed block. Existing pending statuses are kept.',
		'settings.autoNoteStatusNone': 'Do not auto-mark',
		'settings.autoInlineStatusName': 'Auto-mark block when adding an inline comment',
		'settings.autoInlineStatusDesc': 'Assigned automatically to the block when writing a non-empty inline comment on an unmarked or completed block. Pure highlights do not trigger this.',
		'settings.dimOpacityName': 'Completed block opacity',
		'settings.dimOpacityDesc': 'Opacity (%) when dimming completed blocks. Hovering or editing restores full contrast. Default: 60%.',
		'settings.gutterAlignName': 'Gutter dot alignment',
		'settings.gutterAlignDesc': '"Top" aligns with the bullet or fold arrow; "Center" centers vertically on multi-line blocks.',
		'settings.gutterAlignTop': 'Top (aligned with first line, default)',
		'settings.gutterAlignCenter': 'Center vertically',
		'settings.gutterPosName': 'Dot position relative to line numbers',
		'settings.gutterPosDesc': 'Applies only when line numbers are enabled.',
		'settings.gutterPosDescDisabled': 'Editor line numbers are currently turned off, so this setting has no effect.',
		'settings.gutterPosLeft': 'Left of line numbers (default)',
		'settings.gutterPosRight': 'Right of line numbers (next to text)',
		'settings.gutterPosHide': 'Hide line numbers while reviewing',
		'settings.gutterGapName': 'Gap next to gutter dot',
		'settings.gutterGapToNumbers': 'Distance between the dot and line numbers (px).',
		'settings.gutterGapToText': 'Distance between the dot and note text (px). Too small may overlap fold arrows.',
		'settings.barGapName': 'Gap between status bar and text',
		'settings.barGapDesc': 'Extra horizontal space (px) between the left status bar and note content. Set to 0 to use theme default.',
		'settings.hoverDelayName': 'Status menu hover delay',
		'settings.hoverDelayDesc': 'Milliseconds to wait before opening the status menu when hovering a dot.',
		'settings.preserveScrollName': 'Preserve reading position on external edits',
		'settings.preserveScrollDesc': 'Keep the viewport anchored to the same block when an external tool updates the file.',
		'settings.paragraphSplitName': 'Plain paragraph splitting',
		'settings.paragraphSplitDesc': 'How consecutive plain-text lines without blank lines are split into review blocks.',
		'settings.paragraphSplitAuto': 'Follow Obsidian "Strict line breaks" (default)',
		'settings.paragraphSplitSingle': 'Every line break starts a new block (for notes without blank lines)',
		'settings.paragraphSplitBlank': 'Blank lines only (merge consecutive plain lines)',
		'settings.headingAi': 'AI & copy export',
		'settings.aiPromptName': 'Prompt template for clipboard copy',
		'settings.aiPromptDesc': 'Prepended when "Prepend prompt header" is checked in the summary drawer copy menu. Leave blank or click Reset default to restore the built-in AI revision prompt.',
		'settings.aiPromptReset': 'Reset default',
		'settings.aiPromptResetNotice': 'AI prompt reset to default',
		'settings.aiAgentName': 'Local AI agent instructions',
		'settings.aiDesc': 'Automatically maintains reviews/index.json mapping note paths to review files. Paste these instructions into CLAUDE.md or AGENTS.md so local AI agents can read your feedback directly without manual copying.',
		'settings.copyAiSnippet': 'Copy AI agent instructions',
		'settings.aiSnippetCopied': 'AI agent snippet copied (paste into CLAUDE.md / AGENTS.md)',
		'settings.aiSnippetBody': '## Review Feedback (Marginalia Review)\nWhen asked to revise a note based on my review comments:\n1. Look up the note path in `{indexPath}` to find its review JSON filename inside `{reviewDir}/`.\n2. Read `noteMemo`, unresolved `blockMarks` (with non-empty `note` or non-done `statusId`), and unresolved `inlineMarks` (with non-empty `comment`).\n3. Edit only the flagged sections or passages, keeping the rest of the note untouched.',
		'settings.headingStorage': 'Storage & hotkeys',
		'settings.dataCounting': 'Counting…',
		'settings.dataCount': '{count} notes have saved review data',
		'settings.dataDesc': 'Stored per note without touching Markdown files. Clearing all marks removes the record automatically.',
		'settings.headingHotkeys': 'Hotkeys',
		'settings.hotkeysDesc': 'Every action is registered as a command. Search for "Marginalia Review" in Settings → Hotkeys to bind keys. Common commands:',
		'settings.openHotkeysBtn': 'Open Hotkeys',
		'settings.cmdHint1': 'Toggle review mode',
		'settings.cmdHint2': 'Mark current block as "{label}"',
		'settings.cmdHint3': 'Add or edit block note',
		'settings.cmdHint4': 'Jump to next unmarked block',

		// Commands (Sentence case)
		'cmd.toggleReview': 'Toggle review mode',
		'cmd.markSlot': 'Mark current block as "{label}"',
		'cmd.markSlotFallback': 'status {n}',
		'cmd.editNote': 'Add or edit block note',
		'cmd.clearBlock': 'Clear current block mark',
		'cmd.jumpNextUnreviewed': 'Jump to next unmarked block',
		'cmd.jumpPrevUnreviewed': 'Jump to previous unmarked block',
		'cmd.jumpNextActionable': 'Jump to next pending item',
		'cmd.jumpFurthestMarked': 'Jump to furthest marked position (resume reading)',
		'cmd.toggleDim': 'Toggle dimming completed blocks',
		'cmd.toggleDrawer': 'Toggle review summary drawer',
		'cmd.clearAll': 'Clear all review marks in current note',
		'cmd.undoClear': 'Undo last clear',
		'cmd.markRemaining': 'Mark remaining unmarked blocks as done',
		'cmd.toggleAutoMark': 'Toggle auto-mark while reading',
		'cmd.reloadData': 'Reload review marks for current note',
		'cmd.restoreBackup': 'Restore review marks from backup',
		'cmd.openNoteMemo': 'Open note memo',
		'cmd.copyExport': 'Copy review content to clipboard',
		'cmd.copyReviewJsonPath': 'Copy review JSON file path',
	},

	zh: {
		// 通用
		'common.close': '关闭',
		'common.cancel': '取消',
		'common.delete': '删除',
		'common.edit': '编辑',
		'common.note': '备注',
		'common.fallbackNoteName': '当前笔记',
		'common.statusFallback': '状态',
		'common.removedStatus': '已移除状态',
		'common.noSection': '无章节',

		// 默认状态
		'status.confirmed': '确认',
		'status.pending': '待定',
		'status.issue': '有问题',

		// 划词样式与颜色名
		'style.highlight': '高亮',
		'style.underline': '下划线',
		'style.strikethrough': '删除线',
		'style.bold': '加粗',
		'color.#f59e0b': '琥珀黄',
		'color.#10b981': '翠绿',
		'color.#4d9a78': '青绿',
		'color.#3b82f6': '天蓝',
		'color.#ef4444': '珊瑚红',
		'color.#8b5cf6': '紫罗兰',

		// 进度
		'progress.doneFallback': '已完成',
		'progress.allDone': '全部完成 {done}/{total}',

		// 视图开关
		'action.toggle': '开启/关闭审阅模式 (Marginalia Review)',
		'action.disable': '关闭审阅模式',
		'action.resume': '本文档存有审阅进度，点击继续审阅',
		'action.enable': '开启审阅模式',

		// 边槽与胶囊
		'gutter.tipLabeled': '{label}（单击切换「{done}」，再 Shift+单击另一行连标区间，悬停修改）',
		'gutter.tipEmpty': '单击标为「{done}」（再 Shift+单击另一行连标区间），悬停更多',
		'capsule.note': '为整段写备注',
		'capsule.unmarkInherited': '单独取消本段状态（不影响上级）',
		'capsule.unmarkExplicit': '清除本段状态',
		'block.noteChipAria': '段落备注：{text}，点击编辑',

		// 划词微章、气泡、浮条、选区工具条
		'inline.badgeResolved': '批注已解决（点击编辑）',
		'inline.badgeOpen': '有待处理批注（点击查看）',
		'inline.commentFallback': '批注',
		'inline.resolvedBadge': '已解决',
		'inline.editComment': '编辑批注',
		'inline.addComment': '添加批注',
		'inline.markResolved': '标为已解决',
		'inline.markUnresolved': '标为未解决',
		'inline.remove': '移除标记',
		'inline.barEdit': '编辑',
		'inline.barComment': '批注',
		'toolbar.styleTip': '{label}（再点一次取消）',
		'toolbar.comment': '写批注',
		'toolbar.eraser': '清除选区内的划词标记',

		// 弹窗输入框
		'popover.blockNoteTitle': '段落备注',
		'popover.inlineCommentTitle': '划词批注',
		'popover.placeholder': '写下问题、待核对点或修改思路（支持 Markdown）',

		// 顶栏
		'topbar.unmarked': '未标记',
		'topbar.comments': '批注',
		'topbar.chipAria': '{label} {count}，点击跳转到下一处',
		'topbar.commentsChipAria': '未解决批注 {count}（含段落备注与划词批注），点击跳转到下一处',
		'topbar.furthest': '跳到最远已标记位置（继续阅读）',
		'topbar.furthestEmpty': '暂无已标记段落',
		'topbar.dimOff': '关闭「弱化已读」',
		'topbar.dimOn': '弱化已完成段落',
		'topbar.autoOff': '关闭「随阅读自动标记」',
		'topbar.autoOn': '开启「随阅读自动标记」',
		'topbar.markRest': '将剩余未标记段落标为「{done}」',
		'topbar.markRestEmpty': '没有未标记段落',
		'topbar.drawer': '展开/收起问题与批注汇总',
		'topbar.clear': '一键清除本笔记所有审阅标记',
		'topbar.memo': '整篇备忘',
		'topbar.memoHasData': '整篇备忘（已有内容）',

		// 整篇备忘
		'memo.title': '整篇备忘',
		'memo.placeholder': '随手记录对整篇笔记的想法、灵感或后续待办（支持 Markdown）',
		'memo.copy': '复制备忘',
		'memo.copied': '整篇备忘已复制到剪贴板',
		'memo.clear': '清空备忘',
		'memo.editHint': '点击编辑',
		'memo.preview': '预览 Markdown',
		'memo.edit': '编辑 Markdown',
		'memo.resizeAria': '拖动调整备忘窗口大小',
		'memo.dragHint': '按住拖动位置 · 双击复位',
		'memo.resetPosition': '复位位置',
		'memo.positionReset': '已重置整篇备忘位置',
		'memo.clearedNotice': '已清空整篇备忘',
		'memo.restoredNotice': '已恢复整篇备忘',

		// 抽屉
		'drawer.resizeAria': '拖动调整汇总面板宽度',
		'drawer.title': '审阅汇总',
		'drawer.close': '收起汇总面板',
		'drawer.tabTodo': '待处理 ({count})',
		'drawer.tabComments': '批注 ({count})',
		'drawer.tabAll': '全部',
		'drawer.emptyAll': '还没有任何审阅记录',
		'drawer.emptyComments': '还没有任何文字批注或备注',
		'drawer.emptyCommentsOpen': '没有未解决的批注',
		'drawer.emptyCommentsResolved': '没有已解决的批注',
		'drawer.filterAll': '全部 {count}',
		'drawer.filterOpen': '未解决 {count}',
		'drawer.filterResolved': '已解决 {count}',
		'drawer.emptyTodo': '没有待处理的段落或批注',
		'drawer.inherited': '继承',
		'drawer.commentOnly': '纯批注',
		'drawer.orphan': '原文已改',
		'drawer.orphanTip': '对应正文已被修改或删除，无法自动定位',
		'drawer.copyExport': '复制到剪贴板',
		'drawer.exportOptions': '选择复制内容',
		'drawer.exportMemo': '整篇备忘',
		'drawer.exportComments': '全部未解决的段落备注与行内批注',
		'drawer.exportStatusesHeading': '额外包含无备注的状态段落',
		'drawer.exportIncludeAiPrompt': '附带前置提示词',
		'drawer.exportPromptHint': '默认给 AI，可在设置中自定义',
		'drawer.exportEditPrompt': '在设置中编辑提示词',
		'drawer.exportCopyNow': '立即复制',
		'drawer.copySummaryPrefix': '将复制：{items}',
		'drawer.copySummaryWithPrompt': '{items}（附带前置提示词）',
		'drawer.copySummaryEmpty': '未勾选任何内容，请点右侧箭头选择',

		// 清除确认弹窗
		'dialog.clearTitle': '清除审阅标记',
		'dialog.clearWarn': '仍有 {count} 项待处理（含未解决批注）',
		'dialog.clearStatItem': '{label} {count} 段',
		'dialog.clearStatInline': '划词标记/批注 {count} 条',
		'dialog.clearStatMemo': '整篇备忘 {chars} 字',
		'dialog.clearNote': '清除后不修改笔记正文，仅移除审阅记录。10 秒内可撤销。',
		'dialog.clearAll': '清除全部并退出审阅',
		'dialog.clearDoneOnly': '仅清除「{done}」标记（保留待处理与批注）',
		'dialog.clearDoneOnlyMulti': '仅清除已完成标记（保留待处理与批注）',

		// 导出清单
		'export.title': '## {name} · 审阅汇总',
		'export.fileLine': '> 文件：`{path}`',
		'export.aiIntro': '请根据以下审阅意见修订该笔记正文，保持原有语言与写作风格，仅修改标注有问题或带批注的部分，其余未提及段落保持原样。',
		'export.aiTargetFile': '- **目标文件**：`{path}`',
		'export.aiReviewData': '- **审阅数据**：`{path}`（可选 JSON 参考）',
		'export.aiCopied': '已复制带前置提示词的审阅内容',
		'export.jsonPathCopied': '已复制审阅数据路径：{path}',
		'export.noReviewFile': '当前笔记还没有保存的审阅数据',
		'export.emptyNotice': '当前勾选项下没有可复制的内容',
		'export.memoHeading': '### 整篇备忘',
		'export.empty': '_没有待处理项。_',
		'export.unmarkedTag': '[未标记]',
		'export.inlineLabel': '划词批注',
		'export.copied': '审阅内容已复制到剪贴板',
		'export.copyFailed': '复制失败，请检查剪贴板权限',

		// 提示信息
		'notice.storeFailure': 'Marginalia Review：{path} 的审阅数据读取失败，已暂停写入以免覆盖。请检查 reviews 目录。',
		'notice.readingViewUnsupported': '审阅模式仅支持实时预览与源码模式，请先切换离开阅读视图。',
		'notice.blockUnlocated': '该段落已无法定位，可直接删除此条记录',
		'notice.inlineOrphaned': '该批注已失去正文定位（原文可能已被删除）',
		'notice.blockOrphaned': '该段落已失去正文定位（原文可能已被删除）',
		'notice.noUnmarked': '没有未标记段落了',
		'notice.noKind': '没有「{label}」项',
		'notice.noActionable': '没有待处理项',
		'notice.reviewEnabled': '审阅模式已开启：单击左侧圆点即可标记',
		'notice.noDoneStatus': '没有可用的完成态，请先在设置里勾选「计入完成」',
		'notice.markRestDone': '已将剩余 {count} 处未标记段落标为「{label}」',
		'notice.autoOn': '已开启「随阅读自动标记」：段落停留 1.5 秒后自动标记',
		'notice.autoOff': '已关闭「随阅读自动标记」',
		'notice.externalDrop': '文档已由外部更新，有 {count} 条标记未能自动定位',
		'notice.restoreBackupBtn': '恢复旧备份',
		'notice.openNoteToRestore': '请先打开要恢复的笔记',
		'notice.noBackup': '当前笔记没有可用备份',
		'notice.restoredBackup': '已从备份恢复审阅标记',
		'notice.clearedDone': '已清除完成态标记',
		'notice.clearedAll': '已清除全部审阅标记',
		'notice.undoBtn': '撤销',
		'notice.noUndo': '没有可撤销的清除操作',
		'notice.undone': '已恢复清除前的审阅标记',
		'notice.openMdFirst': '请先打开一篇 Markdown 笔记',
		'notice.statusMissing': '该状态类别不存在，请在设置中检查',
		'notice.cursorNotOnBlock': '光标不在可标记的段落上',
		'notice.reloaded': '已重新载入审阅标记',
		'notice.minOneStatus': '至少保留一个状态类别',
		'notice.minOneDoneStatus': '至少保留一个「计入进度」状态以统计完成度',
		'notice.noMarkedYet': '当前笔记还没有已标记的内容',
		'notice.noteDeleted': '已删除段落备注',
		'notice.noteRestored': '已恢复段落备注',
		'notice.inlineDeleted': '已移除划词标记',
		'notice.inlineRestored': '已恢复划词标记',

		// 设置页
		'settings.headingGeneral': '常规与状态类别',
		'settings.languageName': '界面语言',
		'settings.languageDesc': '选择 Marginalia Review 的界面语言。切换后重载插件可更新命令面板中的命令名称。',
		'settings.langAuto': '跟随 Obsidian',
		'settings.langEn': 'English',
		'settings.langZh': '简体中文',
		'settings.languageReloadHint': '界面语言已更新，重载插件后命令面板名称也会同步刷新。',
		'settings.headingStatuses': '状态类别',
		'settings.addStatus': '新增状态',
		'settings.resetStatuses': '恢复默认',
		'settings.statusDefaultName': '状态 {n}',
		'settings.statusLabelAria': '状态名称',
		'settings.statusColorAria': '状态颜色',
		'settings.statusIconPlaceholder': '图标名（如 check）',
		'settings.statusIconAria': '图标名',
		'settings.countsAsDone': '计入完成',
		'settings.moveUpAria': '上移该状态',
		'settings.moveDownAria': '下移该状态',
		'settings.deleteStatusAria': '删除该状态',
		'settings.statusesFootPrefix': '勾选「计入完成」的状态会计入审阅进度（通常只勾选「确认」）。图标名可参考 ',
		'settings.statusesFootLink': 'Lucide 图标库',
		'settings.statusesFootSuffix': '。',
		'settings.statusesResetNotice': '已恢复默认状态',
		'settings.statusesRestoredNotice': '已恢复之前的状态配置',
		'settings.colName': '名称',
		'settings.colColor': '颜色',
		'settings.colIcon': 'Lucide 图标',
		'settings.colDone': '计入进度',
		'settings.invalidIconHint': '未找到该 Lucide 图标，已回退为默认圆点',
		'settings.headingToolbar': '顶栏与面板',
		'settings.topbarChipsName': '顶栏进度与计数项',
		'settings.topbarChipsDesc': '选择在顶部审阅条中显示进度条和哪些分类计数；隐藏后仍可在右侧汇总面板与快捷键中使用。',
		'settings.chipProgress': '确认进度条',
		'settings.topbarToolsName': '顶栏功能按钮',
		'settings.topbarToolsDesc': '勾选要在审阅条右侧显示的功能按钮。隐藏后仍可通过命令面板或快捷键调用。',
		'settings.toolFurthest': '继续上次进度',
		'settings.toolDim': '弱化已完成',
		'settings.toolAuto': '随阅读标记',
		'settings.toolMarkRest': '标完剩余',
		'settings.toolMemo': '整篇备忘',
		'settings.toolDrawer': '汇总面板',
		'settings.toolClear': '清除标记',
		'settings.panelSizesSummary': '面板与备忘默认尺寸',
		'settings.panelSizesHint': '日常直接拖动汇总面板左边缘或备忘角落即会自动记住，一般无需手动调整。',
		'settings.drawerWidthName': '汇总面板默认宽度',
		'settings.drawerWidthDesc': '右侧汇总面板的初始宽度（像素）。',
		'settings.memoWidthName': '整篇备忘浮窗宽度',
		'settings.memoWidthDesc': '整篇备忘浮窗的宽度（像素）。',
		'settings.memoHeightName': '整篇备忘浮窗高度',
		'settings.memoHeightDesc': '整篇备忘浮窗的高度（像素）。',
		'settings.memoPosName': '整篇备忘默认位置',
		'settings.memoPosDesc': '整篇备忘浮窗打开时的默认位置。拖动标题栏会自动记住自定义位置，点标题栏复位图标或双击标题栏可复位。',
		'settings.memoPosTopRight': '右上角（默认）',
		'settings.memoPosBottomRight': '右下角',
		'settings.memoPosTopLeft': '左上角',
		'settings.memoPosBottomLeft': '左下角',
		'settings.memoPosCustom': '跟随上次拖动位置（默认右上角）',
		'settings.headingReview': '页边与审阅体验',
		'settings.autoNoteStatusName': '写段落备注时自动标记为',
		'settings.autoNoteStatusDesc': '给未标记或已完成段落写备注时自动设为该状态；已是其他未完成状态时保持不变。',
		'settings.autoNoteStatusNone': '不自动标记',
		'settings.autoInlineStatusName': '写行内批注时自动标记所属段落为',
		'settings.autoInlineStatusDesc': '给未标记或已完成段落内的文字写入非空批注时，自动将该段落设为所选状态（纯高亮/下划线不触发，已是其他未完成状态时保持不变）。',
		'settings.dimOpacityName': '已完成段落不透明度',
		'settings.dimOpacityDesc': '开启「弱化已完成」时的不透明度（%），鼠标移入或编辑该段自动恢复清晰。默认 60%。',
		'settings.gutterAlignName': '左侧圆点对齐方式',
		'settings.gutterAlignDesc': '「首行对齐」与列表圆点、折叠三角平齐；「整段居中」位于段落垂直中线。',
		'settings.gutterAlignTop': '首行对齐（与列表圆点平齐，默认）',
		'settings.gutterAlignCenter': '整段垂直居中',
		'settings.gutterPosName': '圆点与行号的位置',
		'settings.gutterPosDesc': '仅在开启行号时生效。',
		'settings.gutterPosDescDisabled': '当前未开启编辑器行号，此设置暂不生效。',
		'settings.gutterPosLeft': '行号左侧（默认）',
		'settings.gutterPosRight': '行号右侧，紧邻正文',
		'settings.gutterPosHide': '审阅时隐藏行号',
		'settings.gutterGapName': '圆点与右侧内容的间距',
		'settings.gutterGapToNumbers': '圆点到行号的距离（像素）。',
		'settings.gutterGapToText': '圆点到正文的距离（像素）。过小时标题的折叠三角可能压到圆点。',
		'settings.barGapName': '状态竖线与正文的间距',
		'settings.barGapDesc': '预留左侧状态竖线到正文的呼吸间距（像素）。设为 0 则保持主题默认。',
		'settings.hoverDelayName': '悬停展开状态菜单延迟',
		'settings.hoverDelayDesc': '鼠标停在左侧圆点后，等待多久展开状态菜单（毫秒）。',
		'settings.preserveScrollName': '外部修改文档后保持阅读位置',
		'settings.preserveScrollDesc': '文档被外部工具改写刷新时，自动回到当前阅读位置，避免跳回开头。',
		'settings.paragraphSplitName': '普通段落切分方式',
		'settings.paragraphSplitDesc': '控制无空行分隔的连续普通文本行如何切分为可标记段落。',
		'settings.paragraphSplitAuto': '跟随 Obsidian「严格换行」设置（默认）',
		'settings.paragraphSplitSingle': '每次回车独立成段（适合无空行长文）',
		'settings.paragraphSplitBlank': '仅空行分段（连续普通行合并为一段）',
		'settings.headingAi': 'AI 协作与复制导出',
		'settings.aiPromptName': '剪贴板前置提示词',
		'settings.aiPromptDesc': '在汇总面板勾选「附带前置提示词」复制时加在开头；留空或点击恢复默认即可还原内置 AI 修订指令。',
		'settings.aiPromptReset': '恢复默认',
		'settings.aiPromptResetNotice': '已恢复默认 AI 提示词',
		'settings.aiAgentName': '本地 AI 代理直读指引',
		'settings.aiDesc': '插件会自动在 reviews/ 目录下维护 index.json 映射（笔记路径 → 审阅文件）。将指引粘贴到项目的 CLAUDE.md / AGENTS.md 后，本地 AI 代理可直接读取批注，无需手动复制。',
		'settings.copyAiSnippet': '复制 AI 代理指引',
		'settings.aiSnippetCopied': '已复制 AI 代理指引（可粘贴到 CLAUDE.md / AGENTS.md）',
		'settings.aiSnippetBody': '## 审阅意见（Marginalia Review）\n当用户要求根据审阅批注修改某篇笔记时：\n1. 先在 `{indexPath}` 中查找该笔记路径对应的审阅 JSON 文件名（位于 `{reviewDir}/` 下）。\n2. 读取其中的 `noteMemo`、未解决的 `blockMarks`（有非空 `note` 或非完成态 `statusId`）以及未解决的 `inlineMarks`（有非空 `comment`）。\n3. 仅修改被标注的段落或划词位置，其余未提及内容保持原样。',
		'settings.headingStorage': '存储与快捷键',
		'settings.dataCounting': '统计中…',
		'settings.dataCount': '当前存有 {count} 篇笔记的审阅数据',
		'settings.dataDesc': '每篇笔记独立保存，不修改正文；清空全部标记后会自动移除对应记录。',
		'settings.headingHotkeys': '快捷键',
		'settings.hotkeysDesc': '所有审阅操作都已注册为命令，可在「设置 → 快捷键」中搜索 Marginalia Review 自行绑定。常用的有：',
		'settings.openHotkeysBtn': '打开快捷键设置',
		'settings.cmdHint1': '开启/关闭审阅模式',
		'settings.cmdHint2': '标记当前段落为「{label}」',
		'settings.cmdHint3': '为当前段落添加/编辑问题备注',
		'settings.cmdHint4': '跳转到下一处未审阅段落',

		// 命令
		'cmd.toggleReview': '开启/关闭审阅模式',
		'cmd.markSlot': '标记当前段落为「{label}」',
		'cmd.markSlotFallback': '第 {n} 个状态',
		'cmd.editNote': '为当前段落添加/编辑问题备注',
		'cmd.clearBlock': '清除当前段落的独立标记',
		'cmd.jumpNextUnreviewed': '跳转到下一处未审阅段落',
		'cmd.jumpPrevUnreviewed': '跳转到上一处未审阅段落',
		'cmd.jumpNextActionable': '跳转到下一处待处理项',
		'cmd.jumpFurthestMarked': '跳到最远已标记位置（继续阅读）',
		'cmd.toggleDim': '切换「弱化已确认段落」',
		'cmd.toggleDrawer': '展开/收起审阅问题汇总面板',
		'cmd.clearAll': '清除当前笔记所有审阅标记',
		'cmd.undoClear': '撤销上一次清除操作',
		'cmd.markRemaining': '将剩余未标记段落标为完成',
		'cmd.toggleAutoMark': '开启/关闭「随阅读自动标记」',
		'cmd.reloadData': '重新载入当前笔记的审阅标记',
		'cmd.restoreBackup': '从备份恢复当前笔记的审阅标记',
		'cmd.openNoteMemo': '打开整篇备忘',
		'cmd.copyExport': '复制审阅内容到剪贴板',
		'cmd.copyReviewJsonPath': '复制当前笔记审阅数据路径',
	},
};

function nrT(key, vars) {
	const dict = NR_I18N[nrActiveLocale] || NR_I18N.en;
	let str = dict[key];
	if (str === undefined) str = NR_I18N.en[key];
	if (str === undefined) return key;
	if (!vars) return str;
	return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''));
}

function nrDefaultStatusesForLocale(locale) {
	const lang = locale === 'zh' || locale === 'en' ? locale : nrActiveLocale;
	const dict = NR_I18N[lang] || NR_I18N.en;
	return NR_DEFAULT_STATUSES.map((s) => ({
		id: s.id,
		label: dict[`status.${s.id}`] || s.label,
		color: s.color,
		icon: s.icon,
		countsAsDone: !!s.countsAsDone,
	}));
}

function nrColorName(hex) {
	const key = `color.${String(hex || '').toLowerCase()}`;
	const label = nrT(key);
	return label === key ? String(hex || '') : label;
}

/* ==========================================================================
 * Marginalia Review · 20-dom-env
 * 多窗口（Popout Window）安全的 DOM 环境工具。
 * 铁律：任何挂载 DOM / 计算视口 / 绑定事件，都必须先取元素自己的
 *       ownerDocument 与 ownerDocument.defaultView，绝不直接用全局 document。
 * ========================================================================== */

/**
 * 从任意元素反查它所属的文档与窗口。
 * @param {Element|Node|null} el
 * @returns {{doc: Document, win: Window}}
 */
function nrGetDomEnv(el) {
	let doc = el && el.ownerDocument ? el.ownerDocument : null;
	if (!doc) {
		if (typeof activeDocument !== 'undefined' && activeDocument) doc = activeDocument;
		else if (typeof document !== 'undefined') doc = document;
	}
	let win = doc && doc.defaultView ? doc.defaultView : null;
	if (!win) {
		if (typeof activeWindow !== 'undefined' && activeWindow) win = activeWindow;
		else if (typeof window !== 'undefined') win = window;
	}
	return { doc, win };
}

/** 测算目标区域与 Obsidian 底部 .status-bar 的重叠高度（px，无重叠返回 0） */
function nrMeasureStatusBarOverlap(doc, targetRect, maxInset) {
	if (!doc || typeof doc.querySelector !== 'function' || !targetRect) return 0;
	if (!(targetRect.width > 0 && targetRect.height > 0)) return 0;
	const statusBar = doc.querySelector('.status-bar');
	if (!statusBar || typeof statusBar.getBoundingClientRect !== 'function') return 0;
	const sRect = statusBar.getBoundingClientRect();
	const overlaps =
		sRect.width > 0 &&
		sRect.height > 0 &&
		sRect.left < targetRect.right - 2 &&
		sRect.right > targetRect.left + 2 &&
		sRect.top < targetRect.bottom &&
		sRect.bottom > targetRect.top;
	if (!overlaps) return 0;
	return nrClamp(Math.ceil(targetRect.bottom - sRect.top) + 6, 0, typeof maxInset === 'number' ? maxInset : 72);
}

/** 展示带单个操作按钮的 Notice（撤销 / 恢复备份等复用） */
function nrShowActionNotice(message, buttonText, onClick, timeout) {
	const NoticeCtor = typeof nrObsidian !== 'undefined' && nrObsidian ? nrObsidian.Notice : null;
	if (typeof NoticeCtor !== 'function') return null;
	const notice = new NoticeCtor(message, typeof timeout === 'number' ? timeout : 8000);
	const el = notice && (notice.messageEl || notice.noticeEl);
	if (el && typeof el.createSpan === 'function' && typeof el.createEl === 'function') {
		el.textContent = '';
		const span = el.createSpan({ text: message });
		if (span && typeof span.addClass === 'function') span.addClass('nr-notice-text');
		const btn = el.createEl('button', { text: buttonText, cls: 'nr-notice-undo' });
		btn.type = 'button';
		btn.addEventListener('click', (ev) => {
			ev.preventDefault();
			if (notice.hide) notice.hide();
			if (onClick) onClick();
		});
	}
	return notice;
}

/**
 * 把浮层挂到指定文档的 body 上，并按锚点矩形定位、做视口防溢出。
 * @param {HTMLElement} el 浮层
 * @param {DOMRect|{left:number,top:number,right:number,bottom:number,width:number,height:number}} anchor
 * @param {Document} doc
 * @param {Window} win
 * @param {{gap?:number, prefer?:'above'|'below'|'right', align?:'start'|'center'|'end'}} [opts]
 */
function nrPlaceFloating(el, anchor, doc, win, opts) {
	const options = opts || {};
	const gap = typeof options.gap === 'number' ? options.gap : 8;
	const prefer = options.prefer || 'below';
	const align = options.align || 'start';

	if (!el.isConnected) doc.body.appendChild(el);

	// 关键：先建立 fixed 定位上下文并给出自然宽度，**再**测量。
	// 否则 display:flex 的胶囊会按 body 整行宽度测量（w≈vw-24），右侧放不下，
	// 被 clamp 挤到 left:8px 正好盖住左侧圆点 —— 这就是「悬停无限闪烁」的根因。
	el.style.position = 'fixed';
	el.style.left = '0px';
	el.style.top = '0px';
	if (options.naturalWidth !== false) el.style.width = 'max-content';
	el.style.maxWidth = `${Math.max(180, win.innerWidth - 24)}px`;

	const rect = el.getBoundingClientRect();
	const w = rect.width || el.offsetWidth || 0;
	const h = rect.height || el.offsetHeight || 0;
	const vw = win.innerWidth;
	const vh = win.innerHeight;
	const aW = typeof anchor.width === 'number' ? anchor.width : anchor.right - anchor.left;
	const aH = typeof anchor.height === 'number' ? anchor.height : anchor.bottom - anchor.top;

	let left;
	let top;

	if (prefer === 'right') {
		// 贴着锚点右侧、垂直与锚点居中对齐
		left = anchor.right + gap;
		top = anchor.top + aH / 2 - h / 2;
		if (left + w > vw - 8) {
			const flipped = anchor.left - w - gap;
			if (flipped >= 8) {
				// 左侧放得下：翻到左边
				left = flipped;
			} else {
				// 两侧都放不下（窄窗口 / 副屏）：落到锚点下方，绝不复盖圆点
				left = anchor.left;
				top = anchor.bottom + gap;
				if (top + h > vh - 8) top = anchor.top - h - gap;
			}
		}
	} else {
		if (align === 'center') left = anchor.left + aW / 2 - w / 2;
		else if (align === 'end') left = anchor.right - w;
		else left = anchor.left;

		if (prefer === 'above') {
			top = anchor.top - h - gap;
			if (top < 8) top = anchor.bottom + gap;
		} else {
			top = anchor.bottom + gap;
			if (top + h > vh - 8) top = anchor.top - h - gap;
		}
	}

	left = nrClamp(left, 8, Math.max(8, vw - w - 8));
	top = nrClamp(top, 8, Math.max(8, vh - h - 8));

	el.style.position = 'fixed';
	el.style.left = `${Math.round(left)}px`;
	el.style.top = `${Math.round(top)}px`;
	return el;
}

/**
 * 浮层的外部点击 / Escape 收起。事件一律绑定在浮层所属 doc 上。
 * @returns {() => void} dispose
 */
function nrBindDismiss(doc, el, onDismiss) {
	let disposed = false;
	const onPointerDown = (ev) => {
		if (disposed) return;
		if (el.contains(ev.target)) return;
		onDismiss('outside');
	};
	const onKeyDown = (ev) => {
		if (disposed) return;
		if (ev.isComposing || ev.keyCode === 229) return;
		if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			onDismiss('escape');
		}
	};
	doc.addEventListener('pointerdown', onPointerDown, true);
	doc.addEventListener('keydown', onKeyDown, true);
	return () => {
		if (disposed) return;
		disposed = true;
		doc.removeEventListener('pointerdown', onPointerDown, true);
		doc.removeEventListener('keydown', onKeyDown, true);
	};
}

/**
 * 弹窗/浮窗内的简易键盘焦点陷阱：Tab / Shift+Tab 在容器内循环，不跑回背后编辑器。
 * @returns {() => void} dispose
 */
function nrBindFocusTrap(el) {
	if (!el || typeof el.addEventListener !== 'function') return () => {};
	const selector =
		'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
	const onKeyDown = (ev) => {
		if (ev.key !== 'Tab') return;
		if (typeof el.querySelectorAll !== 'function') return;
		const list = Array.from(el.querySelectorAll(selector)).filter((node) => {
			if (!node) return false;
			if (node.style && node.style.display === 'none') return false;
			return true;
		});
		if (!list.length) return;
		const doc = el.ownerDocument;
		const active = doc ? doc.activeElement : null;
		const first = list[0];
		const last = list[list.length - 1];
		if (ev.shiftKey) {
			if (active === first || !el.contains(active)) {
				ev.preventDefault();
				if (typeof last.focus === 'function') last.focus();
			}
		} else if (active === last || !el.contains(active)) {
			ev.preventDefault();
			if (typeof first.focus === 'function') first.focus();
		}
	};
	el.addEventListener('keydown', onKeyDown);
	return () => {
		if (typeof el.removeEventListener === 'function') {
			el.removeEventListener('keydown', onKeyDown);
		}
	};
}

/**
 * 把「MarkdownView 或 CM6 EditorView」统一成 CM6 EditorView。
 * CM6 扩展回传的永远是 EditorView，插件内部动作拿到的是 MarkdownView，
 * 这个函数只做单向收敛，不做文件反查。
 */
function nrResolveCm(viewOrCm) {
	if (!viewOrCm) return null;
	if (viewOrCm.state && viewOrCm.dom) return viewOrCm;
	if (viewOrCm.editor && viewOrCm.editor.cm) return viewOrCm.editor.cm;
	return null;
}

/** 点是否落在矩形内（pad 为外扩容差，用于扩大热区） */
function nrIsPointInRect(rect, x, y, pad) {
	if (!rect) return false;
	const p = typeof pad === 'number' ? pad : 0;
	return (
		x >= rect.left - p && x <= rect.right + p && y >= rect.top - p && y <= rect.bottom + p
	);
}

/**
 * Obsidian 是否开启了原生行号。
 * 优先读 vault 配置；老版本没有 getConfig 时，退回类名探测
 * （不同版本把 show-line-numbers 挂在 .markdown-source-view 或 body 上）。
 */
function nrNativeLineNumbersOn(app, cm) {
	try {
		const vault = app && app.vault;
		if (vault && typeof vault.getConfig === 'function') {
			const flag = vault.getConfig('showLineNumber');
			if (typeof flag === 'boolean') return flag;
		}
	} catch (e) {
		/* 老版本无此 API */
	}

	const dom = cm && cm.dom;
	const doc = (dom && dom.ownerDocument) || null;
	const root = dom && dom.closest ? dom.closest('.markdown-source-view') : null;
	if (root && root.classList) {
		if (root.classList.contains('show-line-numbers')) return true;
		if (root.classList.contains('no-line-numbers')) return false;
	}
	const body = doc && doc.body;
	if (body && body.classList) {
		if (body.classList.contains('show-line-numbers')) return true;
		if (body.classList.contains('no-line-numbers')) return false;
	}
	return false;
}

/** 是否按单回车切分普通自然段（auto 时跟随 Obsidian 的 strictLineBreaks 设置） */
function nrShouldSplitSingleLine(app, mode) {
	if (mode === 'single') return true;
	if (mode === 'blank') return false;
	try {
		const vault = app && app.vault;
		if (vault && typeof vault.getConfig === 'function') {
			return vault.getConfig('strictLineBreaks') !== true;
		}
	} catch (e) {
		/* 老版本无此 API */
	}
	return true;
}

/**
 * 把外观相关的 CSS 变量写到 .cm-editor 上。
 *
 * 只在签名变化时写入：重复 `style.setProperty` 会让整棵子树样式失效，
 * 一旦落在滚动帧里（每秒几十次）就是肉眼可见的卡顿。签名缓存在 DOM 元素上，
 * 因此无论从 ViewPlugin 还是 refreshView 进来，都只会真正写一次。
 *
 * @returns {boolean} 是否真的写入了
 */
function nrApplyEditorVars(cm, settings) {
	const dom = cm && cm.dom;
	if (!dom || !dom.style || !settings) return false;
	const dim = settings.dimOpacity == null ? 0.6 : settings.dimOpacity;
	const align = settings.gutterAlign === 'center' ? 'center' : 'top';
	const gap = settings.gutterGap == null ? 4 : settings.gutterGap;
	const barGap = settings.barGap == null ? 4 : nrClamp(settings.barGap, 0, 24);
	// 类名 toggle 到相同值不会触发样式失效，每次进来都写一遍，
	// 避免任何一条路径漏写导致对齐方式停在旧值上。
	dom.classList.toggle('nr-gutter-top', align === 'top');
	dom.classList.toggle('nr-gutter-center', align === 'center');
	dom.classList.toggle('nr-bar-gap-on', barGap > 0);
	const sig = `${dim}|${gap}|${barGap}`;
	if (dom.__nrVarSig === sig) return false;
	dom.__nrVarSig = sig;
	dom.style.setProperty('--nr-dim-opacity', String(dim));
	dom.style.setProperty('--nr-gutter-gap', `${gap}px`);
	dom.style.setProperty('--nr-bar-gap', `${barGap}px`);
	return true;
}

/**
 * 把「圆点在行号左/右、是否隐藏行号」同步成 .cm-editor 上的类名。
 * 是否隐藏行号只看这里算出的结果，不再用 `:not(.show-line-numbers)` 猜。
 */
function nrSyncGutterLayout(cm, settings, nativeLinenums) {
	const dom = cm && cm.dom;
	if (!dom || !dom.classList) return;
	let pos = (settings && settings.gutterPosition) || 'left-of-numbers';
	if (pos !== 'right-of-numbers' && pos !== 'hide-numbers') pos = 'left-of-numbers';
	const native = !!nativeLinenums;
	dom.classList.toggle('nr-native-linenums', native);
	dom.classList.toggle('nr-gutter-left-of-numbers', pos === 'left-of-numbers');
	dom.classList.toggle('nr-gutter-right-of-numbers', pos === 'right-of-numbers');
	dom.classList.toggle('nr-hide-linenums', pos === 'hide-numbers' || !native);
}

/** 写入系统剪贴板（优先 navigator.clipboard，失败时回退 execCommand） */
function nrCopyToClipboard(text, doc, win, onOk, onFail) {
	const value = String(text == null ? '' : text);
	const nav = (win && win.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
	const done = () => {
		if (onOk) onOk();
	};
	const fail = () => {
		try {
			if (!doc || !doc.createElement || !doc.body) {
				if (onFail) onFail();
				return;
			}
			const ta = doc.createElement('textarea');
			ta.value = value;
			doc.body.appendChild(ta);
			ta.select();
			doc.execCommand('copy');
			doc.body.removeChild(ta);
			done();
		} catch (e) {
			if (onFail) onFail();
		}
	};
	if (nav && nav.clipboard && nav.clipboard.writeText) {
		nav.clipboard.writeText(value).then(done).catch(fail);
	} else {
		fail();
	}
}

/* ==========================================================================
 * Marginalia Review · 30-block-parser
 * 纯函数：Markdown 文本 -> BlockNode[]（原子块切分 + 单栈统一建树）。
 * 不依赖 obsidian / codemirror，可直接在 node 里单测。
 * ========================================================================== */

const NR_RE_HR = /^(?:-{3,}|\*{3,}|_{3,})$/;
const NR_RE_FENCE_OPEN = /^(\s*)(`{3,}|~{3,})/;
const NR_RE_MATH_FENCE_OPEN = /^\s*\$\$(.*)$/;
const NR_RE_MATH_FENCE_CLOSE = /\$\$\s*$/;
const NR_RE_HEADING = /^(\s{0,3})(#{1,6})\s+(.*)$/;
const NR_RE_TABLE = /^\s*\|/;
const NR_RE_QUOTE = /^(\s*)>/;
const NR_RE_LIST = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;

/** 判断是否为真正的围栏代码块开行（排除行内 ```code``` 开头的普通段落） */
function nrMatchFenceOpen(line) {
	const fence = NR_RE_FENCE_OPEN.exec(line);
	if (!fence) return null;
	if (fence[2][0] === '`' && line.slice(fence[0].length).includes('`')) return null;
	return fence;
}

/** 判断是否为多行 $$ 公式块开行（排除单行内联 $$...$$） */
function nrIsMathFenceOpen(line) {
	const m = NR_RE_MATH_FENCE_OPEN.exec(line);
	if (!m) return false;
	return !m[1].includes('$$');
}

/** \t 折算 4 列（跨设备持久化一致性要求固定值） */
function nrCalcIndentCols(text) {
	let cols = 0;
	const s = String(text || '');
	for (let i = 0; i < s.length; i++) {
		const ch = s[i];
		if (ch === '\t') cols += 4;
		else if (ch === ' ') cols += 1;
		else break;
	}
	return cols;
}

/** 去掉行内 Markdown 标记，得到可比较的纯文本 */
function nrStripMarkdown(raw) {
	let s = String(raw == null ? '' : raw);
	s = s.replace(/%%[\s\S]*?%%/g, ' ');
	s = s.replace(/<!--[\s\S]*?-->/g, ' ');
	s = s.replace(/<\/?[a-zA-Z][^>]*>/g, ' ');
	s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
	s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
	s = s.replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (m, a, b) => (b || a));
	s = s.replace(/\s\^[a-zA-Z0-9-]{4,}\s*$/g, ' ');
	s = s.replace(/^\s*(?:>\s*)+/, '');
	s = s.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '');
	s = s.replace(/^\s*#{1,6}\s+/, '');
	s = s.replace(/`{1,3}([^`]*)`{1,3}/g, '$1');
	s = s.replace(/[*_~=]{1,3}([^*_~=]+)[*_~=]{1,3}/g, '$1');
	s = s.replace(/[*_~=]+/g, '');
	s = s.replace(/\$\$?/g, '');
	s = s.replace(/\s+/g, ' ');
	return s.trim();
}

/** 归一化指纹：去标记后前 120 字符 */
function nrFingerprint(raw) {
	const stripped = nrStripMarkdown(raw);
	return stripped.slice(0, 120);
}

/** 把文本按行切开，同时给出每行起始字符偏移 */
function nrSplitLines(text) {
	const src = String(text == null ? '' : text);
	const lines = src.split('\n');
	const starts = new Array(lines.length);
	let off = 0;
	for (let i = 0; i < lines.length; i++) {
		starts[i] = off;
		off += lines[i].length + 1;
	}
	return { lines, starts, text: src };
}

function nrIsBlockStarter(line) {
	if (!line) return false;
	const t = line.trim();
	if (!t) return true;
	if (NR_RE_HR.test(t)) return true;
	if (nrMatchFenceOpen(line)) return true;
	if (nrIsMathFenceOpen(line)) return true;
	if (NR_RE_HEADING.test(line)) return true;
	if (NR_RE_TABLE.test(line)) return true;
	if (NR_RE_QUOTE.test(line)) return true;
	if (NR_RE_LIST.test(line)) return true;
	return false;
}

/**
 * 解析 Markdown 文本为有序 BlockNode[]（已建树）。
 * @param {string} text
 * @param {{singleLineParagraphs?: boolean}} [opts]
 * @returns {Array<object>}
 */
function nrParseBlocks(text, opts) {
	const singleLineParagraphs = !!(opts && opts.singleLineParagraphs);
	const { lines, starts } = nrSplitLines(text);
	const n = lines.length;
	const raw = [];
	let i = 0;

	// 1. YAML frontmatter 跳过
	if (n > 0 && /^---\s*$/.test(lines[0])) {
		let closed = -1;
		for (let j = 1; j < n; j++) {
			if (/^(---|\.\.\.)\s*$/.test(lines[j])) {
				closed = j;
				break;
			}
		}
		i = closed >= 0 ? closed + 1 : 1;
	}

	while (i < n) {
		const line = lines[i];
		const trimmed = line.trim();

		// 空行 / 分割线
		if (!trimmed) {
			i += 1;
			continue;
		}
		if (NR_RE_HR.test(trimmed)) {
			i += 1;
			continue;
		}

		// 围栏代码块
		const fence = nrMatchFenceOpen(line);
		if (fence) {
			const indent = nrCalcIndentCols(line);
			const marker = fence[2][0];
			const fenceLen = fence[2].length;
			let end = n - 1;
			for (let j = i + 1; j < n; j++) {
				const t = lines[j].trim();
				// 闭合围栏长度必须 >= 开启长度，否则 4 反引号块会被内部的 3 反引号提前截断
				if (t.length >= fenceLen && t[0] === marker && /^(`{3,}|~{3,})$/.test(t)) {
					end = j;
					break;
				}
			}
			raw.push({ type: 'fenced', startLine: i, endLine: end, headingLevel: 0, indentCols: indent });
			i = end + 1;
			continue;
		}

		// 多行 $$ 公式块（兼容裸 $$ 与 $$\begin{aligned} ... \end{aligned}$$）
		if (nrIsMathFenceOpen(line)) {
			const indent = nrCalcIndentCols(line);
			let end = n - 1;
			for (let j = i + 1; j < n; j++) {
				if (NR_RE_MATH_FENCE_CLOSE.test(lines[j])) {
					end = j;
					break;
				}
			}
			raw.push({ type: 'fenced', startLine: i, endLine: end, headingLevel: 0, indentCols: indent });
			i = end + 1;
			continue;
		}

		// 标题
		const heading = NR_RE_HEADING.exec(line);
		if (heading) {
			raw.push({
				type: 'heading',
				startLine: i,
				endLine: i,
				headingLevel: heading[2].length,
				indentCols: 0,
			});
			i += 1;
			continue;
		}

		// 表格
		if (NR_RE_TABLE.test(line)) {
			const indent = nrCalcIndentCols(line);
			let end = i;
			while (end + 1 < n && NR_RE_TABLE.test(lines[end + 1])) end += 1;
			raw.push({ type: 'table', startLine: i, endLine: end, headingLevel: 0, indentCols: indent });
			i = end + 1;
			continue;
		}

		// 引用块（同缩进连续 > 合并）
		const quote = NR_RE_QUOTE.exec(line);
		if (quote) {
			const indent = nrCalcIndentCols(line);
			let end = i;
			while (end + 1 < n) {
				const q = NR_RE_QUOTE.exec(lines[end + 1]);
				if (!q) break;
				if (nrCalcIndentCols(lines[end + 1]) !== indent) break;
				end += 1;
			}
			raw.push({ type: 'blockquote', startLine: i, endLine: end, headingLevel: 0, indentCols: indent });
			i = end + 1;
			continue;
		}

		// 列表项（含任务列表）
		const list = NR_RE_LIST.exec(line);
		if (list) {
			const indent = nrCalcIndentCols(line);
			let end = i;
			while (end + 1 < n) {
				const next = lines[end + 1];
				if (!next.trim()) break;
				if (nrIsBlockStarter(next)) break;
				if (nrCalcIndentCols(next) <= indent) break;
				end += 1;
			}
			raw.push({ type: 'list-item', startLine: i, endLine: end, headingLevel: 0, indentCols: indent });
			i = end + 1;
			continue;
		}

		// 普通自然段
		{
			const indent = nrCalcIndentCols(line);
			let end = i;
			if (!singleLineParagraphs) {
				while (end + 1 < n) {
					const next = lines[end + 1];
					if (!next.trim()) break;
					if (nrIsBlockStarter(next)) break;
					end += 1;
				}
			}
			raw.push({ type: 'paragraph', startLine: i, endLine: end, headingLevel: 0, indentCols: indent });
			i = end + 1;
		}
	}

	// 2. 补全节点元数据
	const nodes = raw.map((item, index) => {
		const head = lines[item.startLine] || '';
		const from = starts[item.startLine];
		const lastLine = Math.min(item.endLine, n - 1);
		const to = lastLine + 1 < n ? starts[lastLine + 1] - 1 : (starts[lastLine] || 0) + (lines[lastLine] || '').length;
		let fingerprint;
		if (lastLine === item.startLine) {
			fingerprint = nrFingerprint(head);
		} else if (item.type === 'fenced') {
			const parts = [];
			const mathOpen = NR_RE_MATH_FENCE_OPEN.exec(head);
			if (mathOpen && mathOpen[1].trim()) parts.push(mathOpen[1].trim());
			for (let j = item.startLine + 1; j < lastLine; j++) {
				if (lines[j].trim()) parts.push(lines[j].trim());
			}
			const tailLine = lines[lastLine] || '';
			const tailTrim = tailLine.trim();
			const isPureCodeClose = /^(`{3,}|~{3,})$/.test(tailTrim);
			if (mathOpen) {
				const strippedTail = tailLine.replace(NR_RE_MATH_FENCE_CLOSE, '').trim();
				if (strippedTail) parts.push(strippedTail);
			} else if (!isPureCodeClose && tailTrim) {
				parts.push(tailTrim);
			}
			fingerprint = nrFingerprint(parts.join(' '));
			if (!fingerprint) fingerprint = nrFingerprint(lines.slice(item.startLine, lastLine + 1).join(' '));
		} else {
			fingerprint = nrFingerprint(lines.slice(item.startLine, lastLine + 1).join(' '));
		}
		return {
			index,
			type: item.type,
			startLine: item.startLine,
			endLine: item.endLine,
			from,
			to,
			headingLevel: item.headingLevel,
			indentCols: item.indentCols,
			headingPath: [],
			rawHeadLine: head,
			fingerprint,
			textHash: nrHashHex(fingerprint),
			parentIndex: null,
			childIndices: [],
		};
	});

	// 3. headingPath
	const headingStack = [];
	for (const node of nodes) {
		if (node.type === 'heading') {
			while (headingStack.length && headingStack[headingStack.length - 1].level >= node.headingLevel) {
				headingStack.pop();
			}
			headingStack.push({ level: node.headingLevel, text: nrHeadingText(node.rawHeadLine) });
		}
		node.headingPath = headingStack.map((h) => h.text);
	}

	// 4. 单栈统一建树
	const stack = [];
	for (let k = 0; k < nodes.length; k++) {
		const cur = nodes[k];
		if (cur.type === 'heading') {
			while (stack.length > 0) {
				const top = nodes[stack[stack.length - 1]];
				if (top.type !== 'heading' || top.headingLevel >= cur.headingLevel) stack.pop();
				else break;
			}
		} else {
			while (stack.length > 0) {
				const top = nodes[stack[stack.length - 1]];
				if (top.type !== 'heading' && top.indentCols >= cur.indentCols) stack.pop();
				else break;
			}
		}
		cur.parentIndex = stack.length > 0 ? stack[stack.length - 1] : null;
		if (cur.parentIndex !== null) nodes[cur.parentIndex].childIndices.push(k);
		stack.push(k);
	}

	return nodes;
}

/** 取标题纯文本（去掉 #、尾部 # 与 ==高亮== 包裹保留原样） */
function nrHeadingText(rawHeadLine) {
	const m = NR_RE_HEADING.exec(String(rawHeadLine || ''));
	if (!m) return nrFingerprint(rawHeadLine);
	return m[3].replace(/\s+#+\s*$/, '').trim();
}

/** 找到包含指定字符偏移的节点（二分） */
function nrFindNodeIndexForPos(nodes, pos) {
	if (!nodes || !nodes.length) return -1;
	let lo = 0;
	let hi = nodes.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		const node = nodes[mid];
		if (pos < node.from) hi = mid - 1;
		else if (pos > node.to) lo = mid + 1;
		else return mid;
	}
	// 落在块间空隙（空行）时，取前一个节点
	const guess = Math.max(0, Math.min(nodes.length - 1, hi));
	return guess;
}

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

/* ==========================================================================
 * Marginalia Review · 40-reconciler
 * 纯函数：CM6 ChangeDesc 偏移映射（实时）+ 外部修改后的多信号模糊重锚定。
 * changes 用朴素结构 {fromA,toA,fromB,toB} 描述，插件侧从 tr.changes 转出来，
 * 这样本模块完全不依赖 @codemirror/state，可在 node 里直接单测。
 * ========================================================================== */

/**
 * 由变更列表构造偏移映射器。
 * @param {Array<{fromA:number,toA:number,fromB:number,toB:number}>} changes
 */
function nrBuildOffsetMapper(changes) {
	const list = (changes || [])
		.slice()
		.sort((a, b) => a.fromA - b.fromA || a.toA - b.toA);

	return {
		mapPos(pos, assoc) {
			const p = typeof pos === 'number' ? pos : 0;
			const dir = assoc == null ? 1 : assoc;
			let delta = 0;
			for (const ch of list) {
				const oldLen = ch.toA - ch.fromA;
				const newLen = ch.toB - ch.fromB;
				if (p < ch.fromA) break;
				if (p > ch.toA) {
					delta += newLen - oldLen;
					continue;
				}
				return dir > 0 ? ch.fromB + newLen : ch.fromB;
			}
			return p + delta;
		},
		isFullReplace(oldLength) {
			return (
				list.length === 1 &&
				list[0].fromA === 0 &&
				list[0].toA >= oldLength &&
				list[0].fromB === 0
			);
		},
	};
}

/** 把节点元数据同步回标记（位置、指纹、章节路径） */
function nrSyncMarkMeta(mark, node) {
	mark.startLine = node.startLine;
	mark.endLine = node.endLine;
	mark.blockType = node.type;
	mark.headingPath = node.headingPath.slice();
	mark.fingerprint = node.fingerprint;
	mark.textHash = node.textHash;
}

/**
 * 阶段一：编辑器内的实时偏移映射。
 * 就地更新 marks 的 _pos/_nodeIndex，返回 marks。
 */
function nrResyncBlockMarks(nodes, marks, mapper) {
	for (const mark of marks) {
		if (mark.isOrphaned) {
			mark._nodeIndex = -1;
			continue;
		}
		let pos = typeof mark._pos === 'number' ? mark._pos : null;
		if (pos === null) {
			const line = typeof mark.startLine === 'number' ? mark.startLine : 0;
			const guess = nodes.find((n) => line >= n.startLine && line <= n.endLine) || nodes[0];
			pos = guess ? guess.from : 0;
		}
		const mapped = mapper ? mapper.mapPos(pos, 1) : pos;
		mark._pos = mapped;
		const idx = nrFindNodeIndexForPos(nodes, mapped);
		const node = nodes[idx];
		if (node && mapped >= node.from && mapped <= node.to) {
			mark._nodeIndex = idx;
			mark.isOrphaned = false;
		} else {
			mark._nodeIndex = -1;
			mark.isOrphaned = true;
		}
	}

	// 冲突消解：整段被删除时 mapPos 会落到相邻段落，导致多条标记抢同一个块。
	// 每个块只保留一条（内容指纹一致者优先，其次行距最近），其余转为孤立，
	// 避免「静默覆盖」把相邻段落的标记顶掉。
	const byNode = new Map();
	for (const mark of marks) {
		if (mark._nodeIndex < 0) continue;
		const list = byNode.get(mark._nodeIndex);
		if (list) list.push(mark);
		else byNode.set(mark._nodeIndex, [mark]);
	}

	for (const [idx, list] of byNode) {
		if (list.length < 2) continue;
		const node = nodes[idx];
		const score = (mark) => {
			const hashHit = mark.textHash && node.textHash && mark.textHash === node.textHash ? 100 : 0;
			const lineGap = Math.abs((typeof mark.startLine === 'number' ? mark.startLine : 0) - node.startLine);
			return hashHit + Math.max(0, 20 - lineGap);
		};
		list.sort((a, b) => score(b) - score(a));
		for (let i = 1; i < list.length; i++) {
			list[i]._nodeIndex = -1;
			list[i].isOrphaned = true;
		}
	}

	// 内容指纹对不上，说明映射只是「落到了某个块里」，并不代表还是原来那段。
	// 两种情况仍视为原位编辑、直接接受：
	//   · 落点就是原来那一行（行号未变）；
	//   · 内容相似度足够高（改了措辞，但仍是同一段）。
	// 其余一律降级为未锚定，交给下面的强匹配重锚定——否则整段替换时，
	// 落在边界上的那条会静默占据别人的块。
	const suspects = [];
	for (const mark of marks) {
		if (mark._nodeIndex < 0) {
			suspects.push(mark);
			continue;
		}
		const node = nodes[mark._nodeIndex];
		const hashDiffers = !!(mark.textHash && node && node.textHash && mark.textHash !== node.textHash);
		if (!hashDiffers) continue;
		if (node.startLine === mark.startLine) continue;
		if (nrDiceSimilarity(mark.fingerprint || '', node.fingerprint || '') >= 0.55) continue;
		mark._nodeIndex = -1;
		mark.isOrphaned = true;
		suspects.push(mark);
	}

	if (suspects.length) {
		const occupied = new Set();
		for (const mark of marks) {
			if (!mark.isOrphaned && mark._nodeIndex >= 0) occupied.add(mark._nodeIndex);
		}
		// 阈值比冷启动更高：这里是「怀疑映射错了」的二次确认，
		// 只有内容高度相似才接受，避免把被删段落的标记吸到相邻段落上。
		nrAnchorMarks(nodes, suspects, 66, occupied);
	}

	// 最后同步元数据：否则 textHash 会被提前覆写，打分就失真了
	for (const mark of marks) {
		if (mark.isOrphaned || mark._nodeIndex < 0) continue;
		const node = nodes[mark._nodeIndex];
		if (node) nrSyncMarkMeta(mark, node);
	}
	return marks;
}

/* --------------------------------------------------------------------------
 * 模糊相似度
 * -------------------------------------------------------------------------- */

function nrBigrams(text) {
	const s = String(text || '');
	const out = [];
	for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
	return out;
}

/** Dice 系数（bigram） */
function nrDiceSimilarity(a, b) {
	const A = nrBigrams(a);
	const B = nrBigrams(b);
	if (!A.length || !B.length) return a && b && a === b ? 1 : 0;
	const counts = new Map();
	for (const g of A) counts.set(g, (counts.get(g) || 0) + 1);
	let overlap = 0;
	for (const g of B) {
		const c = counts.get(g) || 0;
		if (c > 0) {
			overlap += 1;
			counts.set(g, c - 1);
		}
	}
	return (2 * overlap) / (A.length + B.length);
}

/** 段落标记与候选块的综合打分（满分 100） */
function nrScoreBlockMatch(mark, node) {
	let score = 0;
	if (mark.textHash && node.textHash && mark.textHash === node.textHash) {
		score += 60;
	} else {
		score += nrDiceSimilarity(mark.fingerprint || '', node.fingerprint || '') * 55;
	}

	const mp = Array.isArray(mark.headingPath) ? mark.headingPath : [];
	const np = Array.isArray(node.headingPath) ? node.headingPath : [];
	if (mp.length === np.length && mp.every((t, i) => t === np[i])) {
		score += 20;
	} else if (mp.length || np.length) {
		let same = 0;
		const len = Math.min(mp.length, np.length);
		for (let i = 0; i < len; i++) if (mp[i] === np[i]) same += 1;
		score += Math.min(12, (same / Math.max(1, mp.length)) * 12);
	}

	if (mark.blockType && mark.blockType === node.type) score += 10;

	const lineDelta = Math.abs(node.startLine - (typeof mark.startLine === 'number' ? mark.startLine : 0));
	score += Math.max(0, 10 - lineDelta * 0.25);
	return score;
}

/**
 * 阶段二：冷启动 / 外部修改后的模糊重锚定。
 * @param {Array} nodes
 * @param {Array} marks
 * @param {number} [threshold=52]
 * @param {Iterable<number>} [occupied] 已被更高置信度占用的节点下标
 */
function nrAnchorMarks(nodes, marks, threshold, occupied) {
	const cut = typeof threshold === 'number' ? threshold : 52;
	const taken = new Set(occupied || []);
	const result = [];
	for (const mark of marks) {
		let bestIdx = -1;
		let bestScore = 0;
		for (let i = 0; i < nodes.length; i++) {
			if (taken.has(i)) continue;
			const s = nrScoreBlockMatch(mark, nodes[i]);
			if (s > bestScore) {
				bestScore = s;
				bestIdx = i;
			}
		}
		if (bestIdx >= 0 && bestScore >= cut) {
			taken.add(bestIdx);
			const node = nodes[bestIdx];
			mark._nodeIndex = bestIdx;
			mark._pos = node.from;
			mark.isOrphaned = false;
			nrSyncMarkMeta(mark, node);
		} else {
			mark._nodeIndex = -1;
			mark.isOrphaned = true;
		}
		result.push(mark);
	}
	return result;
}

/* --------------------------------------------------------------------------
 * 划词标记
 * -------------------------------------------------------------------------- */

/** 复用已算好的行起始偏移数组，二分查找行列坐标（0-based 行） */
function nrCoordsFromStarts(starts, from, to) {
	const locate = (pos) => {
		const target = Math.max(0, pos);
		let lo = 0;
		let hi = starts.length - 1;
		while (lo <= hi) {
			const mid = (lo + hi) >> 1;
			if (starts[mid] <= target) lo = mid + 1;
			else hi = mid - 1;
		}
		const line = Math.max(0, hi);
		return { line, ch: target - (starts[line] || 0) };
	};
	const a = locate(from);
	const b = locate(to);
	return { startLine: a.line, startChar: a.ch, endLine: b.line, endChar: b.ch };
}

/** 由字符偏移算行列坐标（0-based 行） */
function nrComputeInlineCoords(text, from, to) {
	return nrCoordsFromStarts(nrSplitLines(text).starts, from, to);
}

function nrOffsetForCoords(starts, line, ch) {
	const idx = nrClamp(line || 0, 0, starts.length - 1);
	return (starts[idx] || 0) + (ch || 0);
}

function nrCollectOccurrences(text, needle) {
	const out = [];
	if (!needle) return out;
	let at = text.indexOf(needle);
	while (at !== -1 && out.length < 500) {
		out.push(at);
		at = text.indexOf(needle, at + 1);
	}
	return out;
}

/**
 * 划词标记重锚定：先精确切片校验，再在章节范围内搜精确子串，最后用前后文夹逼打分。
 * @returns {Array} marks（就地更新 _from/_to）
 */
function nrAnchorInlineMarks(text, nodes, marks, threshold) {
	const cut = typeof threshold === 'number' ? threshold : 62;
	const { starts } = nrSplitLines(text);
	const total = text.length;

	for (const mark of marks) {
		const from = nrOffsetForCoords(starts, mark.startLine, mark.startChar);
		const to = nrOffsetForCoords(starts, mark.endLine, mark.endChar);
		const needle = mark.selectedText || '';
		if (!needle) {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = from >= to;
			continue;
		}

		if (to <= total && to > from && text.slice(from, to) === needle) {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = false;
			continue;
		}

		const candidates = nrCollectOccurrences(text, needle);
		if (!candidates.length) {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = true;
			continue;
		}

		const before = String(mark.contextBefore || '').slice(-40);
		const after = String(mark.contextAfter || '').slice(0, 40);
		let best = -1;
		let bestScore = 0;

		candidates.forEach((at, order) => {
			let score = 55;
			const bSlice = text.slice(Math.max(0, at - before.length), at);
			const aSlice = text.slice(at + needle.length, at + needle.length + after.length);
			if (before) score += nrDiceSimilarity(before, bSlice) * 15;
			if (after) score += nrDiceSimilarity(after, aSlice) * 15;

			const nodeIdx = nrFindNodeIndexForPos(nodes, at);
			const node = nodes[nodeIdx];
			if (node && mark.headingPath && node.headingPath) {
				const same =
					node.headingPath.length === mark.headingPath.length &&
					node.headingPath.every((t, i) => t === mark.headingPath[i]);
				if (same) score += 15;
			}
			score += Math.max(0, 15 - Math.abs(order - (mark.occurrenceIndex || 0)) * 3);
			if (at === from) score += 8;
			if (score > bestScore) {
				bestScore = score;
				best = at;
			}
		});

		if (best >= 0 && bestScore >= cut) {
			mark._from = best;
			mark._to = best + needle.length;
			mark.isOrphaned = false;
			const coords = nrCoordsFromStarts(starts, mark._from, mark._to);
			mark.startLine = coords.startLine;
			mark.startChar = coords.startChar;
			mark.endLine = coords.endLine;
			mark.endChar = coords.endChar;
			const nodeIdx = nrFindNodeIndexForPos(nodes, best);
			if (nodes[nodeIdx]) mark.headingPath = nodes[nodeIdx].headingPath.slice();
		} else {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = true;
		}
	}
	return marks;
}

/**
 * 实时映射划词标记（编辑器内输入）。
 * @param {Array} [collapsed] 传入时，把「区间塌陷」的标记收集到这里交给调用方
 *   重锚定；不传则沿用旧行为（无批注直接丢弃、有批注转孤立）。
 */
function nrResyncInlineMarks(text, marks, mapper, collapsed) {
	const total = text.length;
	const { starts } = nrSplitLines(text);
	const kept = [];
	for (const mark of marks) {
		if (mark.isOrphaned) {
			if (collapsed) collapsed.push(mark);
			else if (String(mark.comment || '').trim()) kept.push(mark);
			continue;
		}
		let from = typeof mark._from === 'number' ? mark._from : null;
		let to = typeof mark._to === 'number' ? mark._to : null;
		if (from === null || to === null) {
			from = nrOffsetForCoords(starts, mark.startLine, mark.startChar);
			to = nrOffsetForCoords(starts, mark.endLine, mark.endChar);
		}
		const nf = mapper ? mapper.mapPos(from, 1) : from;
		const nt = mapper ? mapper.mapPos(to, -1) : to;
		mark._from = nf;
		mark._to = nt;
		if (nt <= nf || nt > total) {
			mark.isOrphaned = true;
			if (collapsed) {
				// 交给调用方先尝试重锚定，捞不回来再按原规则处理
				collapsed.push(mark);
				continue;
			}
			// 文字被彻底删空：纯视觉标记直接移除；带文字的批注保留为孤立项，防误删
			if (String(mark.comment || '').trim()) kept.push(mark);
			continue;
		}
		mark.isOrphaned = false;
		mark.selectedText = text.slice(nf, nt);
		const coords = nrCoordsFromStarts(starts, nf, nt);
		mark.startLine = coords.startLine;
		mark.startChar = coords.startChar;
		mark.endLine = coords.endLine;
		mark.endChar = coords.endChar;
		kept.push(mark);
	}
	return kept;
}

/* ==========================================================================
 * Marginalia Review · 50-review-store
 * 单笔记单 JSON 稀疏存储：<configDir>/plugins/<id>/reviews/<hash>.json
 * 空数据自动删文件；重命名/删除跟随；500ms 防抖写盘；64-bit 哈希 + 旧 32-bit 文件无感迁移。
 * ========================================================================== */

class NrReviewStore {
	constructor(plugin) {
		this.plugin = plugin;
		this.app = plugin.app;
		/** @type {Map<string, object>} filePath -> data */
		this.cache = new Map();
		/** @type {Map<string, any>} filePath -> timer */
		this.timers = new Map();
		/** 已经从磁盘成功读过的笔记：只有这些才允许写盘 */
		this.loaded = new Set();
		/** 读取失败的笔记：宁可停写，也不要用空数据覆盖磁盘 */
		this.failed = new Set();
		/** 进行中的读取（同一篇并发只读一次） */
		this.loading = new Map();
		this.dirReady = false;
		this._readyDir = '';
		/** @type {Object<string, string>|null} 轻量路径映射：filePath -> hash.json */
		this._index = null;
		this._indexLoading = null;
		this._indexQueue = Promise.resolve();
	}

	get reviewDir() {
		return nrResolveReviewDir(this.app, this.plugin && this.plugin.manifest);
	}

	isLoaded(filePath) {
		return this.loaded.has(filePath);
	}

	isFailed(filePath) {
		return this.failed.has(filePath);
	}

	get adapter() {
		return this.app.vault.adapter;
	}

	pathFor(filePath) {
		return `${this.reviewDir}/${nrPathHashHex(filePath)}.json`;
	}

	/** 外部改写导致标记缩水时的单份备份（每篇最多一份） */
	pathForBackup(filePath) {
		return `${this.reviewDir}/${nrPathHashHex(filePath)}.bak.json`;
	}

	/** 兼容旧版 32-bit FNV-1a 哈希路径（仅用于无感迁移与清理） */
	legacyPathFor(filePath) {
		return `${this.reviewDir}/${nrHashHex(filePath)}.json`;
	}

	legacyPathForBackup(filePath) {
		return `${this.reviewDir}/${nrHashHex(filePath)}.bak.json`;
	}

	/** 供本地 AI 代理按笔记路径反查审阅 JSON 的轻量索引文件 */
	indexPath() {
		return `${this.reviewDir}/index.json`;
	}

	_enqueueIndex(fn) {
		const run = () => Promise.resolve().then(fn);
		const next = (this._indexQueue || Promise.resolve()).then(run, run);
		this._indexQueue = next.catch(() => {});
		return next;
	}

	async loadIndex() {
		if (this._index) return this._index;
		if (this._indexLoading) return this._indexLoading;
		this._indexLoading = (async () => {
			const map = {};
			try {
				const idxPath = this.indexPath();
				if (await this.adapter.exists(idxPath)) {
					const raw = JSON.parse(await this.adapter.read(idxPath));
					const files = raw && typeof raw.files === 'object' && raw.files ? raw.files : {};
					for (const k of Object.keys(files)) {
						if (typeof files[k] === 'string' && files[k]) map[k] = files[k];
					}
				}
			} catch (e) {
				/* 索引损坏时退回空映射，不阻塞主数据读写 */
			}
			this._index = map;
			return map;
		})().finally(() => {
			this._indexLoading = null;
		});
		return this._indexLoading;
	}

	async writeIndex(map) {
		const idxPath = this.indexPath();
		const keys = Object.keys(map).sort();
		if (!keys.length) {
			if (await this.adapter.exists(idxPath)) await this.adapter.remove(idxPath);
			return;
		}
		const sorted = {};
		for (const k of keys) sorted[k] = map[k];
		await this.ensureDir();
		await this.adapter.write(
			idxPath,
			JSON.stringify(
				{
					schemaVersion: NR_SCHEMA_VERSION,
					updatedAt: Date.now(),
					files: sorted,
				},
				null,
				2
			)
		);
	}

	async updateIndex(filePath, filename) {
		if (!filePath) return;
		return this._enqueueIndex(async () => {
			try {
				const map = await this.loadIndex();
				if (filename) {
					if (map[filePath] === filename) return;
					map[filePath] = filename;
				} else {
					if (!(filePath in map)) return;
					delete map[filePath];
				}
				await this.writeIndex(map);
			} catch (e) {
				console.error(`[${NR_ID}] 更新审阅索引失败`, e);
			}
		});
	}

	/** 首次升级时为已有的审阅 JSON 自动回填 index.json（已存在则直接跳过） */
	async ensureIndex() {
		return this._enqueueIndex(async () => {
			try {
				const idxPath = this.indexPath();
				if (await this.adapter.exists(idxPath)) return;
				if (!this.adapter || typeof this.adapter.list !== 'function') return;
				const listed = await this.adapter.list(this.reviewDir);
				const files = (listed && listed.files) || [];
				const map = this._index ? Object.assign({}, this._index) : {};
				for (const full of files) {
					const base = String(full).split('/').pop();
					if (!base || !base.endsWith('.json') || base.endsWith('.bak.json') || base === 'index.json') {
						continue;
					}
					try {
						const raw = JSON.parse(await this.adapter.read(full));
						if (raw && typeof raw.filePath === 'string' && raw.filePath && !(raw.filePath in map)) {
							map[raw.filePath] = base;
						}
					} catch (e) {
						/* 跳过损坏文件 */
					}
				}
				this._index = map;
				if (Object.keys(map).length) await this.writeIndex(map);
			} catch (e) {
				/* 目录尚不存在或不支持 list 时忽略 */
			}
		});
	}

	emptyData(filePath) {
		return {
			schemaVersion: NR_SCHEMA_VERSION,
			filePath: filePath || '',
			reviewEnabled: false,
			dimConfirmed: false,
			autoMarkOnScroll: false,
			noteMemo: '',
			updatedAt: Date.now(),
			blockMarks: [],
			inlineMarks: [],
		};
	}

	normalize(raw, filePath) {
		const base = this.emptyData(filePath);
		if (!raw || typeof raw !== 'object') return base;
		const out = Object.assign(base, {
			schemaVersion: raw.schemaVersion || NR_SCHEMA_VERSION,
			filePath: filePath || raw.filePath || '',
			reviewEnabled: raw.reviewEnabled === true,
			dimConfirmed: raw.dimConfirmed === true,
			autoMarkOnScroll: raw.autoMarkOnScroll === true,
			noteMemo: typeof raw.noteMemo === 'string' ? raw.noteMemo : '',
			updatedAt: raw.updatedAt || Date.now(),
			blockMarks: Array.isArray(raw.blockMarks) ? raw.blockMarks.filter(Boolean) : [],
			inlineMarks: Array.isArray(raw.inlineMarks) ? raw.inlineMarks.filter(Boolean) : [],
		});
		for (const m of out.blockMarks) {
			if (m.statusId === undefined) m.statusId = null;
			if (typeof m.note !== 'string') m.note = '';
			if (typeof m.startLine !== 'number') m.startLine = 0;
			m.resolved = m.resolved === true;
			m.isOrphaned = m.isOrphaned === true;
		}
		for (const m of out.inlineMarks) {
			if (typeof m.selectedText !== 'string') m.selectedText = '';
			if (typeof m.comment !== 'string') m.comment = '';
			m.resolved = m.resolved === true;
			m.isOrphaned = m.isOrphaned === true;
		}
		return out;
	}

	isEmpty(data) {
		if (!data) return true;
		return (
			!data.reviewEnabled &&
			!String(data.noteMemo || '').trim() &&
			(!data.blockMarks || data.blockMarks.length === 0) &&
			(!data.inlineMarks || data.inlineMarks.length === 0)
		);
	}

	has(filePath) {
		const data = this.cache.get(filePath);
		return !!data && !this.isEmpty(data);
	}

	/** 同步取缓存（未加载时返回 null） */
	get(filePath) {
		return this.cache.get(filePath) || null;
	}

	async ensureDir() {
		const dir = this.reviewDir;
		if (this.dirReady && this._readyDir === dir) return;
		try {
			const exists = await this.adapter.exists(dir);
			if (!exists) await this.adapter.mkdir(dir);
		} catch (e) {
			// 目录已存在时 mkdir 可能抛错，忽略
		}
		this.dirReady = true;
		this._readyDir = dir;
	}

	/**
	 * 读盘加载。**只认已从磁盘读过的缓存**：
	 * 之前这里用 cache.has() 直接短路，而 persistView 会先塞一个空对象进缓存，
	 * 结果「加载」拿到的是空数据，随后写盘把整篇标记抹掉。
	 */
	async load(filePath) {
		if (this.loaded.has(filePath)) return this.cache.get(filePath);
		if (this.loading.has(filePath)) return this.loading.get(filePath);

		const promise = this.readFromDisk(filePath);
		this.loading.set(filePath, promise);
		try {
			return await promise;
		} finally {
			this.loading.delete(filePath);
		}
	}

	/** 读取并校验 filePath，防止哈希碰撞误读/覆盖另一篇笔记的数据 */
	async readIfMatches(diskPath, expectedFilePath) {
		if (!(await this.adapter.exists(diskPath))) return null;
		const text = await this.adapter.read(diskPath);
		const raw = JSON.parse(text);
		if (raw && raw.filePath && raw.filePath !== expectedFilePath) {
			console.warn(
				`[${NR_ID}] 审阅文件哈希冲突：${diskPath} 记录的路径为 ${raw.filePath}，与 ${expectedFilePath} 不符`
			);
			return { mismatch: true, raw };
		}
		return { mismatch: false, raw, data: this.normalize(raw, expectedFilePath) };
	}

	async readFromDisk(filePath) {
		let data = null;
		let failed = false;
		let migrateLegacy = false;
		const path = this.pathFor(filePath);
		const legacyPath = this.legacyPathFor(filePath);
		try {
			const hit = await this.readIfMatches(path, filePath);
			if (hit) {
				if (hit.mismatch) {
					failed = true;
				} else {
					data = hit.data;
				}
			} else if (legacyPath !== path) {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) {
					data = legacyHit.data;
					migrateLegacy = true;
				} else if (legacyHit && legacyHit.mismatch) {
					console.warn(`[${NR_ID}] 已跳过不匹配的旧版审阅文件：${legacyPath}`);
				}
			}
		} catch (e) {
			failed = true;
			console.error(`[${NR_ID}] 读取审阅数据失败，已暂停该笔记的写入以免覆盖`, e);
		}

		if (failed) {
			// 读失败或哈希冲突 → 绝不标记为已加载，后续 persistView / saveNow 全部跳过
			this.failed.add(filePath);
			const fallback = this.cache.get(filePath) || this.emptyData(filePath);
			this.cache.set(filePath, fallback);
			if (this.plugin && this.plugin.notifyStoreFailure) this.plugin.notifyStoreFailure(filePath);
			return fallback;
		}

		const out = data || this.emptyData(filePath);
		this.cache.set(filePath, out);
		this.loaded.add(filePath);
		this.failed.delete(filePath);

		if (migrateLegacy) {
			try {
				if (!this.isEmpty(out)) {
					await this.saveNow(filePath);
				}
				if (await this.adapter.exists(legacyPath)) await this.adapter.remove(legacyPath);
				await this.migrateLegacyBackup(filePath);
			} catch (e) {
				console.error(`[${NR_ID}] 迁移旧版审阅文件失败`, e);
			}
		}
		return out;
	}

	/** 迁移旧 32-bit 备份文件到 64-bit 文件名（仅当路径匹配时） */
	async migrateLegacyBackup(filePath) {
		const oldBak = this.legacyPathForBackup(filePath);
		const newBak = this.pathForBackup(filePath);
		if (oldBak === newBak) return;
		try {
			const hit = await this.readIfMatches(oldBak, filePath);
			if (hit && !hit.mismatch) {
				if (!(await this.adapter.exists(newBak))) {
					await this.ensureDir();
					await this.adapter.write(newBak, JSON.stringify(hit.raw, null, 2));
				}
				await this.adapter.remove(oldBak);
			}
		} catch (e) {
			/* 忽略 */
		}
	}

	/** 直接写入（不做防抖），空数据则删文件 */
	async saveNow(filePath) {
		// 没有成功读过磁盘就绝不写：否则会用内存里的空状态覆盖真实数据
		if (!this.loaded.has(filePath)) return false;
		const data = this.cache.get(filePath);
		if (!data) return false;
		data.updatedAt = Date.now();
		const path = this.pathFor(filePath);
		try {
			if (this.isEmpty(data)) {
				if (await this.adapter.exists(path)) await this.adapter.remove(path);
				this.cache.delete(filePath);
				// 必须同步清 loaded：否则下一次 store.load() 命中 loaded 却拿不到 cache，
				// 返回 undefined，loadInto() 访问 data.reviewEnabled 直接抛错
				this.loaded.delete(filePath);
				await this.updateIndex(filePath, null);
				return true;
			}
			await this.ensureDir();
			const payload = {
				schemaVersion: NR_SCHEMA_VERSION,
				filePath: data.filePath || filePath,
				reviewEnabled: !!data.reviewEnabled,
				dimConfirmed: !!data.dimConfirmed,
				autoMarkOnScroll: !!data.autoMarkOnScroll,
				noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
				updatedAt: data.updatedAt,
				blockMarks: (data.blockMarks || []).map(nrStripRuntimeFields),
				inlineMarks: (data.inlineMarks || []).map(nrStripRuntimeFields),
			};
			await this.adapter.write(path, JSON.stringify(payload, null, 2));
			await this.updateIndex(filePath, `${nrPathHashHex(filePath)}.json`);
			return true;
		} catch (e) {
			console.error(`[${NR_ID}] 写入审阅数据失败`, e);
			return false;
		}
	}

	/** 500ms 防抖写盘（坚果云同步友好） */
	scheduleSave(filePath, delay) {
		if (this.timers.has(filePath)) clearTimeout(this.timers.get(filePath));
		const timer = setTimeout(() => {
			this.timers.delete(filePath);
			this.saveNow(filePath);
		}, typeof delay === 'number' ? delay : 500);
		this.timers.set(filePath, timer);
	}

	flush(filePath) {
		const timer = this.timers.get(filePath);
		if (timer) {
			clearTimeout(timer);
			this.timers.delete(filePath);
		}
		return this.saveNow(filePath);
	}

	async remove(filePath) {
		this.loaded.delete(filePath);
		this.failed.delete(filePath);
		this.loading.delete(filePath);
		const timer = this.timers.get(filePath);
		if (timer) {
			clearTimeout(timer);
			this.timers.delete(filePath);
		}
		this.cache.delete(filePath);
		const path = this.pathFor(filePath);
		const legacyPath = this.legacyPathFor(filePath);
		try {
			const hit = await this.readIfMatches(path, filePath);
			if (hit && !hit.mismatch) await this.adapter.remove(path);
		} catch (e) {
			console.error(`[${NR_ID}] 删除审阅数据失败`, e);
		}
		if (legacyPath !== path) {
			try {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) await this.adapter.remove(legacyPath);
			} catch (e) {
				/* 忽略 */
			}
		}
		await this.removeBackup(filePath);
		await this.updateIndex(filePath, null);
	}

	/**
	 * 写入备份。snapshot 是「覆盖前」的数据副本，直接落盘。
	 * @returns {Promise<boolean>} 是否写成功
	 */
	async writeBackup(filePath, snapshot) {
		try {
			await this.ensureDir();
			const payload = {
				schemaVersion: NR_SCHEMA_VERSION,
				filePath,
				reviewEnabled: !!snapshot.reviewEnabled,
				dimConfirmed: !!snapshot.dimConfirmed,
				autoMarkOnScroll: !!snapshot.autoMarkOnScroll,
				noteMemo: typeof snapshot.noteMemo === 'string' ? snapshot.noteMemo : '',
				updatedAt: Date.now(),
				backupOf: filePath,
				blockMarks: (snapshot.blockMarks || []).map((m) => Object.assign({}, m)),
				inlineMarks: (snapshot.inlineMarks || []).map((m) => Object.assign({}, m)),
			};
			await this.adapter.write(this.pathForBackup(filePath), JSON.stringify(payload, null, 2));
			return true;
		} catch (e) {
			console.error(`[${NR_ID}] 写入备份失败`, e);
			return false;
		}
	}

	/** 读取备份（没有则返回 null，兼容旧 32-bit 文件名） */
	async readBackup(filePath) {
		try {
			const path = this.pathForBackup(filePath);
			const hit = await this.readIfMatches(path, filePath);
			if (hit) return hit.mismatch ? null : hit.data;
			const legacyPath = this.legacyPathForBackup(filePath);
			if (legacyPath !== path) {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) return legacyHit.data;
			}
			return null;
		} catch (e) {
			console.error(`[${NR_ID}] 读取备份失败`, e);
			return null;
		}
	}

	async removeBackup(filePath) {
		const path = this.pathForBackup(filePath);
		try {
			const hit = await this.readIfMatches(path, filePath);
			if (hit && !hit.mismatch) await this.adapter.remove(path);
		} catch (e) {
			/* 忽略 */
		}
		const legacyPath = this.legacyPathForBackup(filePath);
		if (legacyPath !== path) {
			try {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) await this.adapter.remove(legacyPath);
			} catch (e) {
				/* 忽略 */
			}
		}
	}

	/** 文件重命名：迁移内存缓存与磁盘文件（含旧 32-bit 文件） */
	async rename(oldPath, newPath) {
		// 旧路径可能还有未落盘的防抖任务，先取消，避免它写回旧文件名
		const pending = this.timers.get(oldPath);
		if (pending) {
			clearTimeout(pending);
			this.timers.delete(oldPath);
		}
		const oldFile = this.pathFor(oldPath);
		const oldLegacyFile = this.legacyPathFor(oldPath);
		const data = this.cache.get(oldPath);
		if (!data) {
			// 缓存里没有也要尝试迁移磁盘上的旧文件
			try {
				let hit = await this.readIfMatches(oldFile, oldPath);
				let sourceFile = oldFile;
				if (!hit && oldLegacyFile !== oldFile) {
					hit = await this.readIfMatches(oldLegacyFile, oldPath);
					sourceFile = oldLegacyFile;
				}
				if (hit && !hit.mismatch) {
					const parsed = this.normalize(hit.raw, newPath);
					this.cache.set(newPath, parsed);
					this.loaded.add(newPath);
					const saved = await this.saveNow(newPath);
					if (!saved) {
						return;
					}
					if (sourceFile !== this.pathFor(newPath)) {
						await this.adapter.remove(sourceFile);
					}
					if (oldPath !== newPath) await this.updateIndex(oldPath, null);
				}
			} catch (e) {
				console.error(`[${NR_ID}] 迁移审阅数据失败`, e);
			}
			await this.moveBackup(oldPath, newPath);
			return;
		}
		this.cache.delete(oldPath);
		const wasLoaded = this.loaded.has(oldPath);
		const wasFailed = this.failed.has(oldPath);
		this.loaded.delete(oldPath);
		this.failed.delete(oldPath);
		data.filePath = newPath;
		this.cache.set(newPath, data);
		if (!wasLoaded) {
			if (wasFailed) this.failed.add(newPath);
			return;
		}
		this.loaded.add(newPath);
		const saved = await this.saveNow(newPath);
		if (!saved) return;
		if (oldPath !== newPath) await this.updateIndex(oldPath, null);
		for (const candidate of [oldFile, oldLegacyFile]) {
			if (candidate === this.pathFor(newPath)) continue;
			try {
				const hit = await this.readIfMatches(candidate, oldPath);
				if (hit && !hit.mismatch) await this.adapter.remove(candidate);
			} catch (e) {
				/* 忽略 */
			}
		}
		await this.moveBackup(oldPath, newPath);
	}

	/** 备份文件跟随重命名（失败不影响主流程，兼容旧 32-bit 文件名） */
	async moveBackup(oldPath, newPath) {
		try {
			const oldBackup = this.pathForBackup(oldPath);
			const oldLegacyBackup = this.legacyPathForBackup(oldPath);
			let hit = await this.readIfMatches(oldBackup, oldPath);
			let source = oldBackup;
			if (!hit && oldLegacyBackup !== oldBackup) {
				hit = await this.readIfMatches(oldLegacyBackup, oldPath);
				source = oldLegacyBackup;
			}
			if (hit && !hit.mismatch) {
				const payload = Object.assign({}, hit.raw, { filePath: newPath, backupOf: newPath });
				await this.ensureDir();
				await this.adapter.write(this.pathForBackup(newPath), JSON.stringify(payload, null, 2));
				if (source !== this.pathForBackup(newPath)) {
					await this.adapter.remove(source);
				}
			}
		} catch (e) {
			/* 忽略 */
		}
	}
}

/**
 * 标记集合的轻量签名：覆盖模式开关与每条标记的内容字段（status/note/resolved/styles/color/坐标），
 * 避免同文件多视图在 id 未变时漏掉属性变更同步。
 */
function nrMarkSignature(blockMarks, inlineMarks, flags) {
	const b = blockMarks || [];
	const i = inlineMarks || [];
	const f = flags
		? `${flags.enabled ? 1 : 0}${flags.dim ? 1 : 0}${flags.autoMark ? 1 : 0}${
				typeof flags.noteMemo === 'string' ? ':' + nrPathHashHex(flags.noteMemo) : ''
		  }`
		: '';
	const bp = b
		.map((m) =>
			[
				m.id || '',
				m.statusId || '',
				m.resolved ? 1 : 0,
				m.isOrphaned ? 1 : 0,
				typeof m.startLine === 'number' ? m.startLine : '',
				m.textHash || '',
				m.note || '',
			].join('\x1f')
		)
		.join('\x1e');
	const ip = i
		.map((m) =>
			[
				m.id || '',
				nrInlineStylesOf(m).join(','),
				m.color || '',
				m.resolved ? 1 : 0,
				m.isOrphaned ? 1 : 0,
				`${m.startLine || 0}:${m.startChar || 0}-${m.endLine || 0}:${m.endChar || 0}`,
				m.comment || '',
			].join('\x1f')
		)
		.join('\x1e');
	return `${f}|${b.length}:${i.length}|${nrPathHashHex(bp)}:${nrPathHashHex(ip)}`;
}

/** 写盘前剥掉下划线开头的运行时字段 */
function nrStripRuntimeFields(mark) {
	const out = {};
	for (const key of Object.keys(mark)) {
		if (key.startsWith('_')) continue;
		out[key] = mark[key];
	}
	return out;
}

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

/* ==========================================================================
 * Marginalia Review · 62-cm-block-ui
 * 段落装饰（状态竖线 / 柔和底色 / 弱化已读 / 段尾备注胶囊）、左侧边槽圆点、
 * 悬停 120ms 微展的一键胶囊。
 * ========================================================================== */

const nrObsidian = require('obsidian');
const { setIcon } = nrObsidian;

/** 安全挂载 Lucide SVG 图标（装饰图标默认 aria-hidden，无图标时退回可选纯文本） */
function nrMountIcon(el, iconName, fallbackText) {
	if (!el) return false;
	el.textContent = '';
	let ok = false;
	if (iconName) {
		try {
			setIcon(el, iconName);
			ok = !!(el.firstChild || (el.children && el.children.length));
		} catch (e) {
			ok = false;
		}
	}
	if (ok && el.firstChild && typeof el.firstChild.setAttribute === 'function') {
		el.firstChild.setAttribute('aria-hidden', 'true');
	} else if (!ok && fallbackText) {
		el.textContent = fallbackText;
	}
	return ok;
}

/** 构造「SVG 图标 + 文字」按钮，保持跨平台视觉与无障碍一致 */
function nrMakeIconLabelBtn(doc, iconName, label, className, fallback) {
	const btn = doc.createElement('button');
	btn.className = className || 'nr-btn';
	btn.type = 'button';
	if (iconName) {
		const ico = doc.createElement('span');
		ico.className = 'nr-btn-ico';
		nrMountIcon(ico, iconName, fallback || '');
		btn.appendChild(ico);
	}
	if (label) {
		const txt = doc.createElement('span');
		txt.className = 'nr-btn-label';
		txt.textContent = label;
		btn.appendChild(txt);
	}
	return btn;
}

/** 是否触屏优先环境（移动端 Obsidian / 粗指针） */
function nrIsTouchLike() {
	const P = nrObsidian.Platform;
	if (P && P.isMobile) return true;
	return false;
}

/** 派生完成态取第一个 countsAsDone 状态的颜色 */
function nrDerivedColor(statuses) {
	const list = Array.isArray(statuses) && statuses.length ? statuses : NR_DEFAULT_STATUSES;
	const done = list.find((s) => s.countsAsDone);
	return done ? done.color : '#4d9a78';
}

/* --------------------------------------------------------------------------
 * 段尾备注胶囊 Widget
 * -------------------------------------------------------------------------- */

class NrNoteChipWidget extends nrCMView.WidgetType {
	constructor(mark) {
		super();
		this.markId = mark.id;
		this.text = mark.note || '';
		this.resolved = mark.resolved === true;
	}

	eq(other) {
		return other.markId === this.markId && other.text === this.text && other.resolved === this.resolved;
	}

	toDOM(view) {
		const doc = view.dom.ownerDocument;
		const el = doc.createElement('span');
		el.className = `nr-note-chip${this.resolved ? ' is-resolved' : ''}`;
		el.setAttribute('data-mark-id', this.markId);
		el.setAttribute('role', 'button');
		el.setAttribute('tabindex', '0');
		el.setAttribute('aria-label', nrT('block.noteChipAria', { text: nrTruncate(this.text, 240) }));
		el.addEventListener('keydown', (ev) => {
			if (ev.key !== 'Enter' && ev.key !== ' ') return;
			ev.preventDefault();
			ev.stopPropagation();
			if (typeof el.click === 'function') el.click();
		});
		const icon = doc.createElement('span');
		icon.className = 'nr-note-chip-ico';
		nrMountIcon(icon, this.resolved ? 'check' : 'message-square', this.resolved ? '✓' : '');
		el.appendChild(icon);
		const label = doc.createElement('span');
		label.className = 'nr-note-chip-text';
		label.textContent = nrTruncate(this.text, 24);
		el.appendChild(label);
		return el;
	}

	ignoreEvent() {
		return false;
	}
}

/* --------------------------------------------------------------------------
 * 装饰集
 * -------------------------------------------------------------------------- */

function nrBuildDecorations(state, value, explicitMap, effective, derived) {
	const doc = state.doc;
	const cursorLine = doc.lineAt(state.selection.main.head).number;
	const lineEntries = new Map();
	const decos = [];

	const entryFor = (lineObj) => {
		let entry = lineEntries.get(lineObj.from);
		if (!entry) {
			entry = { from: lineObj.from, classes: new Set(), color: null, soft: null, bg: null, bgDark: null };
			lineEntries.set(lineObj.from, entry);
		}
		return entry;
	};

	for (let i = 0; i < value.nodes.length; i++) {
		const node = value.nodes[i];
		const eff = effective[i];
		const mark = explicitMap.get(i);

		if (eff.statusId) {
			const status = nrStatusById(value.statuses, eff.statusId);
			const color = (status && status.color) || NR_NEUTRAL_COLOR;
			const isExplicit = eff.source === 'explicit';
			const dimmable = !!(value.dim && status && status.countsAsDone);
			const lastLine = Math.min(node.endLine + 1, doc.lines);
			for (let ln = node.startLine + 1; ln <= lastLine; ln++) {
				const lineObj = doc.line(ln);
				const entry = entryFor(lineObj);
				entry.color = color;
				entry.soft = nrRgba(color, 0.35);
				entry.bg = nrRgba(color, 0.06);
				entry.bgDark = nrRgba(color, 0.12);
				entry.classes.add(isExplicit ? 'nr-line--explicit' : 'nr-line--inherited');
				if (status && !status.countsAsDone) entry.classes.add('nr-line--soft');
				if (dimmable && lineObj.number !== cursorLine) entry.classes.add('nr-line--dim');
			}
		}

		if (mark && mark.note) {
			const lineObj = doc.line(Math.min(node.startLine + 1, doc.lines));
			decos.push({
				from: lineObj.to,
				to: lineObj.to,
				deco: nrCMView.Decoration.widget({ widget: new NrNoteChipWidget(mark), side: 1 }),
			});
		}
	}

	if (value.pulse) {
		const from = nrClamp(Math.min(value.pulse.from, value.pulse.to), 0, doc.length);
		const to = nrClamp(Math.max(value.pulse.from, value.pulse.to), 0, doc.length);
		const startLn = doc.lineAt(from).number;
		const endLn = doc.lineAt(to).number;
		for (let ln = startLn; ln <= endLn; ln++) {
			entryFor(doc.line(ln)).classes.add('nr-line--pulse');
		}
	}

	for (const entry of lineEntries.values()) {
		const cls = ['nr-line'].concat(Array.from(entry.classes)).join(' ');
		const attrs = {};
		if (entry.color) {
			attrs.style = `--nr-color:${entry.color};--nr-color-soft:${entry.soft};--nr-bg:${entry.bg};--nr-bg-dark:${entry.bgDark}`;
		}
		decos.push({
			from: entry.from,
			to: entry.from,
			deco: nrCMView.Decoration.line({ class: cls, attributes: attrs }),
		});
	}

	const inline = nrCollectInlineDecorations(state, value);
	for (const item of inline) decos.push(item);

	decos.sort((a, b) => a.from - b.from || a.to - b.to);
	const ranges = decos.map((d) => d.deco.range(d.from, d.to));
	try {
		return nrCMView.Decoration.set(ranges, true);
	} catch (e) {
		console.error(`[${NR_ID}] 装饰集构建失败`, e);
		return nrCMView.Decoration.none;
	}
}

/* --------------------------------------------------------------------------
 * 左侧边槽信息
 * -------------------------------------------------------------------------- */

function nrBuildGutterMap(state, value, explicitMap, effective, derived) {
	const map = new Map();
	const derivedColor = nrDerivedColor(value.statuses);
	let cursorLine = -1;
	try {
		if (state && state.doc && state.selection) {
			cursorLine = state.doc.lineAt(state.selection.main.head).number;
		}
	} catch (e) {
		cursorLine = -1;
	}
	for (let i = 0; i < value.nodes.length; i++) {
		const node = value.nodes[i];
		const eff = effective[i];
		const mark = explicitMap.get(i);
		const status = eff.statusId ? nrStatusById(value.statuses, eff.statusId) : null;

		let kind = 'empty';
		if (mark && mark.statusId === NR_UNMARKED) kind = 'explicit-unmarked';
		else if (mark && mark.statusId) kind = 'explicit';
		else if (eff.statusId) kind = 'inherited';
		else if (derived[i]) kind = 'derived';

		map.set(node.startLine + 1, {
			nodeIndex: i,
			kind,
			type: node.type,
			statusId: eff.statusId,
			source: eff.source,
			color: status ? status.color : kind === 'derived' ? derivedColor : NR_NEUTRAL_COLOR,
			icon: status && kind === 'explicit' ? status.icon : null,
			label: status ? status.label : '',
			hasNote: !!(mark && mark.note),
			note: mark && mark.note ? mark.note : '',
			active: node.startLine + 1 === cursorLine,
		});
	}
	return map;
}

/* --------------------------------------------------------------------------
 * 边槽圆点
 * -------------------------------------------------------------------------- */

/**
 * CM6 GutterMarker 子类。
 * 必须继承 GutterMarker 而不是直接返回裸 <span>：裸节点会让 CM6 的
 * 边槽测量与复用逻辑失效（宽度塌陷、重绘抖动、hover 命中错行）。
 */
class NrGutterMarker extends nrCMView.GutterMarker {
	constructor(info) {
		super();
		this.nodeIndex = info.nodeIndex;
		this.kind = info.kind;
		this.type = info.type || '';
		this.statusId = info.statusId || null;
		this.color = info.color || NR_NEUTRAL_COLOR;
		this.icon = info.icon || null;
		this.label = info.label || '';
		this.hasNote = !!info.hasNote;
		this.active = !!info.active;
	}

	eq(other) {
		return (
			other instanceof NrGutterMarker &&
			other.nodeIndex === this.nodeIndex &&
			other.kind === this.kind &&
			other.type === this.type &&
			other.statusId === this.statusId &&
			other.color === this.color &&
			other.icon === this.icon &&
			other.hasNote === this.hasNote &&
			other.active === this.active
		);
	}

	toDOM(view) {
		const doc = view.dom.ownerDocument;
		const wrap = doc.createElement('span');
		wrap.className = `nr-dot nr-dot--${this.kind}${this.active ? ' nr-dot-active' : ''}`;
		wrap.style.setProperty('--nr-color', this.color);
		wrap.style.setProperty('--nr-color-fg', nrContrastTextColor(this.color));
		wrap.setAttribute('data-node', String(this.nodeIndex));
		// 标题行的行高比正文高（h1/h2 尤其明显），首行对齐要按整行高度算
		if (this.type === 'heading') wrap.setAttribute('data-nr-heading', '1');

		if (this.kind === 'explicit') {
			const badge = doc.createElement('span');
			badge.className = 'nr-dot-badge';
			wrap.appendChild(badge);
			nrMountIcon(badge, this.icon || 'check', '✓');
		} else if (this.kind === 'explicit-unmarked') {
			const badge = doc.createElement('span');
			badge.className = 'nr-dot-badge nr-dot-badge--hollow';
			wrap.appendChild(badge);
		} else if (this.kind === 'derived') {
			const badge = doc.createElement('span');
			badge.className = 'nr-dot-derived';
			nrMountIcon(badge, 'check', '✓');
			wrap.appendChild(badge);
		} else {
			const ghost = doc.createElement('span');
			ghost.className = 'nr-dot-ghost';
			wrap.appendChild(ghost);
		}

		if (this.hasNote) {
			const noteDot = doc.createElement('span');
			noteDot.className = 'nr-dot-note';
			wrap.appendChild(noteDot);
		}

		const doneLabel =
			NR_RUNTIME.plugin && NR_RUNTIME.plugin.doneStatusLabel
				? NR_RUNTIME.plugin.doneStatusLabel()
				: nrT('status.confirmed');
		const tip = this.label
			? nrT('gutter.tipLabeled', { label: this.label, done: doneLabel })
			: nrT('gutter.tipEmpty', { done: doneLabel });
		wrap.setAttribute('role', 'button');
		wrap.setAttribute('aria-label', tip);

		const nodeIndex = this.nodeIndex;
		const win = doc.defaultView;
		const pressTimer = nrTimerSlot();
		let pressOrigin = null;
		let suppressClick = false;

		wrap.addEventListener('mousedown', (ev) => {
			if (ev.shiftKey) {
				ev.preventDefault();
				ev.stopPropagation();
			}
		});
		wrap.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			if (suppressClick) {
				// 长按已经展开操作条，这一次 click 直接吞掉
				suppressClick = false;
				return;
			}
			nrHideBlockCapsule();
			if (NR_RUNTIME.onGutterClick) NR_RUNTIME.onGutterClick(view, nodeIndex, ev);
		});

		// 触屏：轻点 = 切换完成态；长按 380ms = 展开操作条（移动超过 8px 取消）
		wrap.addEventListener('pointerdown', (ev) => {
			if (ev.pointerType !== 'touch') return;
			pressOrigin = { x: ev.clientX, y: ev.clientY };
			suppressClick = false;
			nrTimerSet(
				pressTimer,
				win,
				() => {
					suppressClick = true;
					nrShowBlockCapsule(view, nodeIndex, wrap, { touch: true });
				},
				380
			);
		});
		wrap.addEventListener('pointermove', (ev) => {
			if (!pressOrigin) return;
			if (Math.abs(ev.clientX - pressOrigin.x) > 8 || Math.abs(ev.clientY - pressOrigin.y) > 8) {
				nrTimerClear(pressTimer);
				pressOrigin = null;
			}
		});
		const endPress = () => {
			nrTimerClear(pressTimer);
			pressOrigin = null;
		};
		wrap.addEventListener('pointerup', endPress);
		wrap.addEventListener('pointercancel', endPress);
		wrap.addEventListener('pointerleave', endPress);
		// 长按不要弹系统右键菜单
		wrap.addEventListener('contextmenu', (ev) => {
			if (nrIsTouchLike()) ev.preventDefault();
		});

		wrap.addEventListener('mouseenter', () => {
			if (nrIsTouchLike()) return;
			if (NR_RUNTIME.onGutterHover) NR_RUNTIME.onGutterHover(view, nodeIndex, wrap, true);
		});
		wrap.addEventListener('mouseleave', (ev) => {
			if (nrIsTouchLike()) return;
			if (NR_RUNTIME.onGutterHover) NR_RUNTIME.onGutterHover(view, nodeIndex, wrap, false, ev);
		});
		return wrap;
	}
}

/* --------------------------------------------------------------------------
 * 悬停一键胶囊
 * -------------------------------------------------------------------------- */

let nrCapsuleEl = null;
let nrCapsuleWin = null;
let nrCapsuleAnchorEl = null;
let nrCapsuleScrollHandler = null;
let nrCapsuleMoveHandler = null;
let nrCapsuleDismiss = null;
/** 当前已展开胶囊归属：{ cm, nodeIndex } */
let nrCapsuleKey = null;

const nrCapsuleShowTimer = nrTimerSlot();
const nrCapsuleHideTimer = nrTimerSlot();

function nrCancelCapsuleHide() {
	nrTimerClear(nrCapsuleHideTimer);
}

function nrIsCapsuleOpenFor(viewOrCm, nodeIndex) {
	const cm = nrResolveCm(viewOrCm);
	if (!cm || !nrCapsuleEl || !nrCapsuleEl.isConnected || !nrCapsuleKey) return false;
	return nrCapsuleKey.cm === cm && nrCapsuleKey.nodeIndex === nodeIndex;
}

function nrHideBlockCapsule() {
	nrTimerClear(nrCapsuleShowTimer);
	nrTimerClear(nrCapsuleHideTimer);
	if (nrCapsuleMoveHandler) {
		try {
			nrCapsuleMoveHandler();
		} catch (e) {
			/* 忽略 */
		}
		nrCapsuleMoveHandler = null;
	}
	if (nrCapsuleDismiss) {
		try {
			nrCapsuleDismiss();
		} catch (e) {
			/* 忽略 */
		}
		nrCapsuleDismiss = null;
	}
	if (nrCapsuleScrollHandler) {
		try {
			nrCapsuleScrollHandler();
		} catch (e) {
			/* 忽略 */
		}
		nrCapsuleScrollHandler = null;
	}
	if (nrCapsuleEl && nrCapsuleEl.parentNode) nrCapsuleEl.parentNode.removeChild(nrCapsuleEl);
	nrCapsuleEl = null;
	nrCapsuleWin = null;
	nrCapsuleAnchorEl = null;
	nrCapsuleKey = null;
}

/** 指针是否仍在「圆点 + 胶囊」的热区内（各留 10px 容差） */
function nrCapsuleContainsPoint(x, y) {
	if (typeof x !== 'number' || typeof y !== 'number') return false;
	if (nrCapsuleEl && nrCapsuleEl.isConnected) {
		if (nrIsPointInRect(nrCapsuleEl.getBoundingClientRect(), x, y, 10)) return true;
	}
	if (nrCapsuleAnchorEl && nrCapsuleAnchorEl.isConnected) {
		if (nrIsPointInRect(nrCapsuleAnchorEl.getBoundingClientRect(), x, y, 12)) return true;
	}
	return false;
}

/**
 * 鼠标离开圆点 / 胶囊后的判定：
 * 还在热区内 → 取消隐藏；已经离开 → 才起 320ms 的宽限计时。
 * 这样「从圆点慢慢移向确认按钮」的途中永远不会被计时器打断。
 */
function nrKeepOrHideAtPoint(x, y, delay) {
	if (nrCapsuleContainsPoint(x, y)) {
		nrCancelCapsuleHide();
		return;
	}
	nrScheduleCapsuleHide(typeof delay === 'number' ? delay : 320);
}

function nrPositionCapsule(el, anchorEl, doc, win) {
	const rect = anchorEl.getBoundingClientRect();
	return nrPlaceFloating(el, rect, doc, win, { prefer: 'right', gap: 6, naturalWidth: true });
}

/**
 * 悬停延时展开：同一圆点已展开时只取消隐藏定时器，绝不销毁重建 DOM。
 * （重建会让鼠标下的节点消失 → mouseleave → 再 mouseenter，形成无限闪烁）
 */
function nrScheduleCapsuleShow(viewOrCm, nodeIndex, anchorEl, delay) {
	const cm = nrResolveCm(viewOrCm);
	if (!cm || !anchorEl) return;
	if (nrIsCapsuleOpenFor(cm, nodeIndex)) {
		nrCancelCapsuleHide();
		return;
	}
	nrTimerClear(nrCapsuleShowTimer);
	const win = nrGetDomEnv(anchorEl).win;
	nrTimerSet(
		nrCapsuleShowTimer,
		win,
		() => {
			nrShowBlockCapsule(cm, nodeIndex, anchorEl);
		},
		typeof delay === 'number' ? delay : 120
	);
}

function nrScheduleCapsuleHide(delay) {
	const win = nrCapsuleWin || (nrCapsuleEl ? nrGetDomEnv(nrCapsuleEl).win : null);
	nrTimerClear(nrCapsuleShowTimer);
	if (!win) {
		nrHideBlockCapsule();
		return;
	}
	nrTimerSet(
		nrCapsuleHideTimer,
		win,
		() => {
			nrHideBlockCapsule();
		},
		typeof delay === 'number' ? delay : 320
	);
}

/**
 * 边槽元素可能被 CM6 重建（高度变化、重新测量）。
 * 悬停延时到达时旧锚点往往已经断开，按 data-node 重新取一次，
 * 否则胶囊会因为「锚点不在文档里」直接放弃渲染，表现成「悬停没反应」。
 */
function nrFindDotEl(cm, nodeIndex) {
	const dom = cm && cm.dom;
	if (!dom || !dom.querySelector) return null;
	try {
		return dom.querySelector(`.nr-dot[data-node="${nodeIndex}"]`);
	} catch (e) {
		return null;
	}
}

function nrShowBlockCapsule(viewOrCm, nodeIndex, anchorEl, opts) {
	const plugin = NR_RUNTIME.plugin;
	if (!plugin) return;
	const view = nrResolveCm(viewOrCm);
	if (!view) return;
	const anchor = anchorEl && anchorEl.isConnected ? anchorEl : nrFindDotEl(view, nodeIndex);
	if (!anchor || !anchor.isConnected) return;
	const value = view.state.field(nrStateField, false);
	if (!value || !value.enabled) return;
	const node = value.nodes[nodeIndex];
	if (!node) return;

	// 同一圆点已在展开：仅重置定位与隐藏定时器
	if (nrIsCapsuleOpenFor(view, nodeIndex)) {
		const env = nrGetDomEnv(anchor);
		nrPositionCapsule(nrCapsuleEl, anchor, env.doc, env.win);
		nrCancelCapsuleHide();
		return;
	}

	nrHideBlockCapsule();
	const { doc, win } = nrGetDomEnv(anchor);
	const eff = value.effective[nodeIndex];
	const mark = value.explicitMap.get(nodeIndex);

	const el = doc.createElement('div');
	el.className = 'nr-capsule';

	const group = doc.createElement('div');
	group.className = 'nr-capsule-group';
	for (const status of value.statuses) {
		const btn = doc.createElement('button');
		btn.className = 'nr-cap-btn';
		btn.type = 'button';
		btn.style.setProperty('--nr-color', status.color);
		const ico = doc.createElement('span');
		ico.className = 'nr-cap-ico';
		nrMountIcon(ico, status.icon || 'circle', '•');
		btn.appendChild(ico);
		const label = doc.createElement('span');
		label.className = 'nr-cap-label';
		label.textContent = status.label;
		btn.appendChild(label);
		if (eff.statusId === status.id && eff.source === 'explicit') btn.classList.add('is-current');
		btn.addEventListener('mousedown', (ev) => {
			if (ev.shiftKey) {
				ev.preventDefault();
				ev.stopPropagation();
			}
		});
		btn.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			nrHideBlockCapsule();
			plugin.setBlockStatus(view, nodeIndex, status.id, { shiftKey: !!ev.shiftKey });
		});
		group.appendChild(btn);
	}
	el.appendChild(group);

	const divider = doc.createElement('span');
	divider.className = 'nr-capsule-divider';
	el.appendChild(divider);

	const noteBtn = doc.createElement('button');
	noteBtn.className = 'nr-cap-btn nr-cap-btn--note';
	noteBtn.type = 'button';
	const noteTip = nrT('capsule.note');
	noteBtn.setAttribute('aria-label', noteTip);
	nrMountIcon(noteBtn, 'message-square', '');
	if (mark && mark.note) noteBtn.classList.add('has-note');
	noteBtn.addEventListener('mousedown', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
	});
	noteBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		const liveAnchor = (anchor && anchor.isConnected ? anchor : nrFindDotEl(view, nodeIndex)) || noteBtn;
		const rect =
			liveAnchor && typeof liveAnchor.getBoundingClientRect === 'function'
				? liveAnchor.getBoundingClientRect()
				: null;
		nrHideBlockCapsule();
		plugin.openBlockNote(view, nodeIndex, liveAnchor === noteBtn ? null : liveAnchor, null, rect);
	});
	el.appendChild(noteBtn);

	if (eff.statusId && eff.source !== 'explicit-unmarked') {
		const unmarkBtn = doc.createElement('button');
		unmarkBtn.className = 'nr-cap-btn nr-cap-btn--unmark';
		unmarkBtn.type = 'button';
		const unmarkTip =
			eff.source === 'inherited' ? nrT('capsule.unmarkInherited') : nrT('capsule.unmarkExplicit');
		unmarkBtn.setAttribute('aria-label', unmarkTip);
		nrMountIcon(unmarkBtn, 'circle-off', '');
		unmarkBtn.addEventListener('mousedown', (ev) => {
			if (ev.shiftKey) {
				ev.preventDefault();
				ev.stopPropagation();
			}
		});
		unmarkBtn.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			nrHideBlockCapsule();
			plugin.setBlockStatus(view, nodeIndex, NR_UNMARKED, { shiftKey: !!ev.shiftKey });
		});
		el.appendChild(unmarkBtn);
	}

	doc.body.appendChild(el);
	nrPositionCapsule(el, anchor, doc, win);

	if (!(opts && opts.touch) && !nrIsTouchLike()) {
		el.addEventListener('pointerenter', () => {
			nrCancelCapsuleHide();
		});
		el.addEventListener('pointerleave', (ev) => nrKeepOrHideAtPoint(ev.clientX, ev.clientY, 320));
	}

	nrCapsuleEl = el;
	nrCapsuleWin = win;
	nrCapsuleAnchorEl = anchor;
	nrCapsuleKey = { cm: view, nodeIndex };

	const touchMode = !!(opts && opts.touch) || nrIsTouchLike();
	if (touchMode) {
		// 触屏没有 hover，改用「点外部 / 滚动 / 选中按钮」关闭
		nrCapsuleDismiss = nrBindDismiss(doc, el, () => nrHideBlockCapsule());
	} else {
		// 指针只要还在「圆点 + 胶囊」邻域内就保持展开；
		// 走出邻域才开始宽限计时，走回来立刻取消。
		const onDocMove = (ev) => {
			if (!nrCapsuleEl) return;
			if (nrCapsuleContainsPoint(ev.clientX, ev.clientY)) nrCancelCapsuleHide();
			else if (!nrCapsuleHideTimer.win) nrScheduleCapsuleHide(320);
		};
		doc.addEventListener('pointermove', onDocMove, { passive: true });
		nrCapsuleMoveHandler = () => doc.removeEventListener('pointermove', onDocMove);
	}

	const startScrollTop = view.scrollDOM ? view.scrollDOM.scrollTop || 0 : 0;
	const onScroll = () => {
		if (!view.scrollDOM) {
			nrHideBlockCapsule();
			return;
		}
		if (Math.abs((view.scrollDOM.scrollTop || 0) - startScrollTop) > 8) nrHideBlockCapsule();
	};
	view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
	nrCapsuleScrollHandler = () => view.scrollDOM.removeEventListener('scroll', onScroll);
}

/* --------------------------------------------------------------------------
 * 编辑器内点击：段尾备注胶囊 / 划词标记
 * -------------------------------------------------------------------------- */

const nrInlineClickPlugin = nrCMView.EditorView.domEventHandlers({
	mousedown(event, view) {
		const plugin = NR_RUNTIME.plugin;
		if (!plugin) return false;
		const target = event.target;
		if (!target || !target.closest) return false;

		const chip = target.closest('.nr-note-chip');
		if (chip) {
			const markId = chip.getAttribute('data-mark-id');
			if (markId) {
				event.preventDefault();
				const value = view.state.field(nrStateField, false);
				const mark = value && value.marks.find((m) => m.id === markId);
				const nodeIndex = mark ? mark._nodeIndex : -1;
				plugin.openBlockNote(view, nodeIndex, chip, markId);
				return true;
			}
		}

		// 划词标记绝不拦截 mousedown：否则正文无法落入光标、无法重新拖选。
		// 编辑/移除入口放在悬停气泡的操作栏里（见 65-cm-inline-ui）。
		return false;
	},
});

/* ==========================================================================
 * Marginalia Review · 65-cm-inline-ui
 * 划词非侵入装饰（多样式叠加：高亮 / 下划线 / 删除线 / 加粗 + 选色）、
 * 批注微章、悬停预览气泡、多窗口安全的选区悬浮工具条。
 * ========================================================================== */

/* --------------------------------------------------------------------------
 * 装饰
 * -------------------------------------------------------------------------- */

/** 找出覆盖/等于给定区间的划词标记（精确优先，其次包含） */
function nrFindInlineMarkForRange(value, from, to) {
	let exact = null;
	let cover = null;
	for (const mark of value.inlineMarks) {
		if (mark.isOrphaned || typeof mark._from !== 'number') continue;
		if (mark._from === from && mark._to === to) {
			exact = mark;
			break;
		}
		if (!cover && mark._from <= from && mark._to >= to) cover = mark;
	}
	return exact || cover;
}

/** 在覆盖位置 pos 的多条划词标记中选最精确的一条（区间最短优先，等长则带批注优先） */
function nrFindInlineMarkAtPos(value, pos) {
	if (!value || !Array.isArray(value.inlineMarks)) return null;
	let best = null;
	let bestLen = Infinity;
	let bestHasComment = false;
	for (const m of value.inlineMarks) {
		if (m.isOrphaned || typeof m._from !== 'number' || typeof m._to !== 'number') continue;
		if (m._from > pos || pos > m._to) continue;
		const len = m._to - m._from;
		const hasComment = !!(m.comment && String(m.comment).trim());
		if (len < bestLen || (len === bestLen && hasComment && !bestHasComment)) {
			best = m;
			bestLen = len;
			bestHasComment = hasComment;
		}
	}
	return best;
}

/**
 * 批注微章：带文字批注的划词标记在区间末尾插一枚行内上标，
 * 正文里一眼区分「纯高亮 / 待处理批注 / 已解决批注」。
 */
class NrInlineCommentBadgeWidget extends nrCMView.WidgetType {
	constructor(mark) {
		super();
		this.markId = mark.id;
		this.resolved = mark.resolved === true;
		this.color = mark.color || NR_PRESET_COLORS[0];
		this.text = mark.comment || '';
	}

	eq(other) {
		return (
			other.markId === this.markId &&
			other.resolved === this.resolved &&
			other.color === this.color &&
			other.text === this.text
		);
	}

	toDOM(view) {
		const doc = view.dom.ownerDocument;
		const el = doc.createElement('span');
		el.className = `nr-inline-badge${this.resolved ? ' is-resolved' : ''}`;
		el.setAttribute('data-inline-id', this.markId);
		el.setAttribute('role', 'button');
		el.setAttribute('tabindex', '0');
		el.style.setProperty('--nr-inline-color', this.color);
		nrMountIcon(el, this.resolved ? 'check' : 'message-square', this.resolved ? '✓' : '');
		const tip = this.resolved ? nrT('inline.badgeResolved') : nrT('inline.badgeOpen');
		el.setAttribute('aria-label', tip);
		const open = (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			const plugin = NR_RUNTIME.plugin;
			if (plugin) plugin.openInlineEditor(view, this.markId, el);
		};
		el.addEventListener('click', open);
		el.addEventListener('keydown', (ev) => {
			if (ev.key !== 'Enter' && ev.key !== ' ') return;
			open(ev);
		});
		return el;
	}

	ignoreEvent() {
		return false;
	}
}

function nrCollectInlineDecorations(state, value) {
	const items = [];
	for (const mark of value.inlineMarks) {
		if (mark.isOrphaned) continue;
		if (typeof mark._from !== 'number' || typeof mark._to !== 'number') continue;
		const from = nrClamp(mark._from, 0, state.doc.length);
		const to = nrClamp(mark._to, 0, state.doc.length);
		if (to <= from) continue;
		items.push({ from, to, mark, styles: nrInlineStylesOf(mark) });
	}
	if (!items.length) return [];

	const out = [];

	// 1) 分段合并：业务上允许两条标记区间交叠（如先高亮 A–C、再给 B–D 加下划线），
	//    但 CM6 的 RangeSet 不允许区间重叠。按所有边界切段，每段合并覆盖它的
	//    全部样式与状态，既保住叠加效果又不会让整份装饰集构建失败。
	const bounds = new Set();
	for (const it of items) {
		bounds.add(it.from);
		bounds.add(it.to);
	}
	const sorted = Array.from(bounds).sort((a, b) => a - b);

	for (let i = 0; i < sorted.length - 1; i++) {
		const a = sorted[i];
		const b = sorted[i + 1];
		if (b <= a) continue;
		const covering = items.filter((it) => it.from <= a && it.to >= b);
		if (!covering.length) continue;

		const styles = new Set();
		let color = null;
		let resolved = true;
		let hasComment = false;
		let id = null;
		for (const it of covering) {
			for (const st of it.styles) styles.add(st);
			if (!color) color = it.mark.color;
			if (!it.mark.resolved) resolved = false;
			if (it.mark.comment) hasComment = true;
			if (!id) id = it.mark.id;
		}

		const classNames = ['nr-inline'];
		for (const st of styles) classNames.push(`nr-inline--${st}`);
		if (resolved) classNames.push('is-resolved');
		if (hasComment) classNames.push('has-comment');

		const c = color || NR_PRESET_COLORS[0];
		out.push({
			from: a,
			to: b,
			deco: nrCMView.Decoration.mark({
				class: classNames.join(' '),
				attributes: {
					'data-inline-id': id,
					style: `--nr-inline-color:${c};--nr-inline-soft:${nrRgba(c, 0.22)};--nr-inline-soft-dim:${nrRgba(
						c,
						0.09
					)};--nr-inline-line-dim:${nrRgba(c, 0.36)}`,
				},
			}),
		});
	}

	// 2) 批注微章：每条带文字的标记在区间末尾插一枚
	for (const it of items) {
		if (!it.mark.comment) continue;
		out.push({
			from: it.to,
			to: it.to,
			deco: nrCMView.Decoration.widget({
				widget: new NrInlineCommentBadgeWidget(it.mark),
				side: 1,
			}),
		});
	}

	return out;
}

/* --------------------------------------------------------------------------
 * Markdown 渲染（安全降级为纯文本）
 * -------------------------------------------------------------------------- */

function nrCreateRenderComponent() {
	const Comp = nrObsidian && nrObsidian.Component;
	if (typeof Comp !== 'function') return null;
	try {
		const comp = new Comp();
		if (typeof comp.load === 'function') comp.load();
		return comp;
	} catch (e) {
		return null;
	}
}

function nrUnloadRenderComponent(comp) {
	if (!comp || typeof comp.unload !== 'function') return;
	try {
		comp.unload();
	} catch (e) {
		/* 忽略 */
	}
}

function nrRenderMarkdown(plugin, el, text, sourcePath, component) {
	el.textContent = '';
	const raw = String(text == null ? '' : text);
	if (!raw.trim()) return;
	try {
		const result = nrObsidian.MarkdownRenderer.render(
			plugin.app,
			raw,
			el,
			sourcePath || '',
			component || plugin
		);
		if (result && typeof result.catch === 'function') {
			result.catch(() => {
				el.textContent = raw;
			});
		}
	} catch (e) {
		el.textContent = raw;
	}
}

/* --------------------------------------------------------------------------
 * 悬停批注预览气泡
 * -------------------------------------------------------------------------- */

function nrInlineStyleLabel(styles) {
	const list = Array.isArray(styles) ? styles : [styles];
	const labels = list.map((id) => {
		const key = `style.${id}`;
		const label = nrT(key);
		return label === key ? id : label;
	});
	return labels.filter(Boolean).join(' + ');
}

/**
 * 悬停气泡：所有划词标记（含纯高亮）都展示样式标签 + 操作栏。
 * 正文的 mousedown 不做任何拦截，编辑/状态切换/移除只能从这里触发，
 * 保证正文随时可落入光标、可重新拖选。
 */
const nrInlineHoverExtension = nrCMView.hoverTooltip(
	(view, pos) => {
		const value = view.state.field(nrStateField, false);
		if (!value || !value.enabled) return null;
		const mark = nrFindInlineMarkAtPos(value, pos);
		if (!mark) return null;
		const plugin = NR_RUNTIME.plugin;
		if (!plugin) return null;

		return {
			pos: mark._from,
			end: mark._to,
			above: true,
			create(v) {
				const doc = v.dom.ownerDocument;
				const el = doc.createElement('div');
				el.className = 'nr-inline-tip';

				const head = doc.createElement('div');
				head.className = 'nr-inline-tip-head';
				const swatch = doc.createElement('span');
				swatch.className = 'nr-inline-tip-swatch';
				swatch.style.setProperty('--nr-swatch', mark.color || NR_PRESET_COLORS[0]);
				head.appendChild(swatch);
				const name = doc.createElement('span');
				name.textContent = nrInlineStyleLabel(nrInlineStylesOf(mark)) || nrT('inline.commentFallback');
				head.appendChild(name);
				if (mark.resolved) {
					const ok = doc.createElement('span');
					ok.className = 'nr-inline-tip-badge';
					ok.textContent = nrT('inline.resolvedBadge');
					head.appendChild(ok);
				}
				el.appendChild(head);

				let tipComp = null;
				if (mark.comment) {
					const body = doc.createElement('div');
					body.className = 'nr-inline-tip-body';
					tipComp = nrCreateRenderComponent();
					nrRenderMarkdown(
						plugin,
						body,
						mark.comment,
						plugin.currentSourcePath(plugin.resolveMarkdownView(view)),
						tipComp
					);
					el.appendChild(body);
				}

				const actions = doc.createElement('div');
				actions.className = 'nr-inline-tip-actions';

				const editBtn = nrMakeIconLabelBtn(
					doc,
					'pencil',
					mark.comment ? nrT('inline.editComment') : nrT('inline.addComment'),
					'nr-tip-btn'
				);
				editBtn.addEventListener('mousedown', (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					const rect = el.getBoundingClientRect();
					// 隐藏而不移除：CM6 自己持有外层 .cm-tooltip 包装节点
					el.style.display = 'none';
					plugin.openInlineEditor(view, mark.id, el, rect);
				});
				actions.appendChild(editBtn);

				if (mark.comment) {
					const resolveBtn = nrMakeIconLabelBtn(
						doc,
						mark.resolved ? 'undo-2' : 'check',
						mark.resolved ? nrT('inline.markUnresolved') : nrT('inline.markResolved'),
						`nr-tip-btn${mark.resolved ? '' : ' nr-tip-btn--resolve'}`
					);
					resolveBtn.addEventListener('mousedown', (ev) => {
						ev.preventDefault();
						ev.stopPropagation();
						el.style.display = 'none';
						plugin.toggleInlineResolved(view, mark.id);
					});
					actions.appendChild(resolveBtn);
				}

				const delBtn = nrMakeIconLabelBtn(
					doc,
					'trash-2',
					nrT('inline.remove'),
					'nr-tip-btn nr-tip-btn--danger'
				);
				delBtn.addEventListener('mousedown', (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					el.style.display = 'none';
					plugin.deleteInline(view, mark.id);
				});
				actions.appendChild(delBtn);

				el.appendChild(actions);
				return {
					dom: el,
					destroy() {
						nrUnloadRenderComponent(tipComp);
						tipComp = null;
					},
				};
			},
		};
	},
	{ hoverTime: 240 }
);

/* --------------------------------------------------------------------------
 * 触屏：轻点划词标记弹出的紧凑浮条
 * -------------------------------------------------------------------------- */

let nrInlineBarEl = null;
let nrInlineBarMarkId = null;
let nrInlineBarView = null;
let nrInlineBarDismiss = null;
let nrInlineBarScroll = null;

function nrHideInlineBar() {
	if (nrInlineBarDismiss) {
		try {
			nrInlineBarDismiss();
		} catch (e) {
			/* 忽略 */
		}
		nrInlineBarDismiss = null;
	}
	if (nrInlineBarScroll) {
		try {
			nrInlineBarScroll();
		} catch (e) {
			/* 忽略 */
		}
		nrInlineBarScroll = null;
	}
	if (nrInlineBarEl && nrInlineBarEl.parentNode) nrInlineBarEl.parentNode.removeChild(nrInlineBarEl);
	nrInlineBarEl = null;
	nrInlineBarMarkId = null;
	nrInlineBarView = null;
}

function nrShowInlineBar(view, markId, coords) {
	const plugin = NR_RUNTIME.plugin;
	if (!plugin) return;
	const value = view.state.field(nrStateField, false);
	if (!value) return;
	const mark = value.inlineMarks.find((m) => m.id === markId);
	if (!mark) return;

	if (nrInlineBarEl && nrInlineBarMarkId === markId && nrInlineBarEl.isConnected) {
		const { doc, win } = nrGetDomEnv(nrInlineBarEl);
		nrPlaceFloating(nrInlineBarEl, coords, doc, win, { prefer: 'above', gap: 10, align: 'center' });
		return;
	}

	nrHideInlineBar();
	const { doc, win } = nrGetDomEnv(view.dom);
	const el = doc.createElement('div');
	el.className = 'nr-inline-bar';

	const swatch = doc.createElement('span');
	swatch.className = 'nr-inline-tip-swatch';
	swatch.style.setProperty('--nr-swatch', mark.color || NR_PRESET_COLORS[0]);
	el.appendChild(swatch);

	const name = doc.createElement('span');
	name.className = 'nr-inline-bar-label';
	name.textContent = nrInlineStyleLabel(nrInlineStylesOf(mark)) || nrT('inline.commentFallback');
	el.appendChild(name);

	const mkBtn = (iconName, text, cls, handler, ariaLabel) => {
		const btn = nrMakeIconLabelBtn(doc, iconName, text, `nr-tip-btn${cls ? ` ${cls}` : ''}`);
		if (ariaLabel) {
			btn.setAttribute('aria-label', ariaLabel);
		}
		btn.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			// 先取锚点矩形再移除浮条，否则浮窗看到 el.isConnected === false 会掉到 body 底部
			const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
			nrHideInlineBar();
			handler(rect);
		});
		el.appendChild(btn);
	};

	mkBtn(
		'pencil',
		mark.comment ? nrT('inline.barEdit') : nrT('inline.barComment'),
		'',
		(rect) => plugin.openInlineEditor(view, mark.id, view.dom, rect)
	);
	if (mark.comment) {
		mkBtn(
			mark.resolved ? 'undo-2' : 'check',
			mark.resolved ? nrT('inline.markUnresolved') : nrT('inline.markResolved'),
			mark.resolved ? '' : 'nr-tip-btn--resolve',
			() => plugin.toggleInlineResolved(view, mark.id)
		);
	}
	mkBtn('trash-2', '', 'nr-tip-btn--danger nr-tip-btn--icon', () => plugin.deleteInline(view, mark.id), nrT('inline.remove'));

	doc.body.appendChild(el);
	nrPlaceFloating(el, coords, doc, win, { prefer: 'above', gap: 10, align: 'center' });

	nrInlineBarEl = el;
	nrInlineBarMarkId = markId;
	nrInlineBarView = view;
	nrInlineBarDismiss = nrBindDismiss(doc, el, () => nrHideInlineBar());

	const onScroll = () => nrHideInlineBar();
	view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
	nrInlineBarScroll = () => view.scrollDOM.removeEventListener('scroll', onScroll);
}

/** 触屏轻点正文里的划词标记 → 弹出紧凑浮条（不拦截光标落点） */
const nrInlineTouchPlugin = nrCMView.EditorView.domEventHandlers({
	pointerup(event, view) {
		if (!nrIsTouchLike()) return false;
		if (event.pointerType && event.pointerType !== 'touch') return false;
		const target = event.target;
		if (target && target.closest && target.closest('.nr-inline-badge')) return false;
		if (!NR_RUNTIME.plugin) return false;
		const win = nrGetDomEnv(view.dom).win;
		win.setTimeout(() => {
			if (!view.dom || !view.dom.isConnected) return;
			const value = view.state.field(nrStateField, false);
			if (!value || !value.enabled) return;
			const sel = view.state.selection.main;
			if (!sel.empty) {
				nrHideInlineBar();
				return;
			}
			const mark = nrFindInlineMarkAtPos(value, sel.head);
			if (!mark) {
				nrHideInlineBar();
				return;
			}
			const coords = view.coordsAtPos(sel.head);
			if (!coords) return;
			nrShowInlineBar(view, mark.id, coords);
		}, 0);
		return false;
	},
});

/** 光标离开标记 / 正文变动时收起浮条 */
const nrInlineBarWatcher = nrCMView.ViewPlugin.fromClass(
	class {
		constructor(view) {
			this.view = view;
		}
		update(update) {
			if (!nrInlineBarEl || nrInlineBarView !== update.view) return;
			if (update.docChanged) {
				nrHideInlineBar();
				return;
			}
			if (!update.selectionSet) return;
			const sel = update.state.selection.main;
			if (!sel.empty) {
				nrHideInlineBar();
				return;
			}
			const value = update.state.field(nrStateField, false);
			const mark = value && value.inlineMarks.find((m) => m.id === nrInlineBarMarkId);
			if (!mark || mark.isOrphaned || sel.head < mark._from || sel.head > mark._to) nrHideInlineBar();
		}
		destroy() {
			if (nrInlineBarView === this.view) nrHideInlineBar();
		}
	}
);

/* --------------------------------------------------------------------------
 * 选区悬浮工具条
 * -------------------------------------------------------------------------- */

/** 只绑一种按下事件：有 PointerEvent 用 pointerdown（触屏不延迟），否则退回 mousedown */
function nrBindPress(el, handler) {
	const { win } = nrGetDomEnv(el);
	if (win.PointerEvent) el.addEventListener('pointerdown', handler);
	else el.addEventListener('mousedown', handler);
}

let nrToolbarEl = null;
let nrToolbarDoc = null;
let nrToolbarView = null;
let nrToolbarScrollHandler = null;


/** 当前激活的预设色：样式按钮用它着色，点色点则切换它 */
let nrToolbarColor = NR_PRESET_COLORS[0];

function nrSyncToolbarState(el, activeStyles, color) {
	if (!el) return;
	const dots = el.querySelectorAll('.nr-sel-color');
	for (const dot of dots) {
		const active = dot.getAttribute('data-color') === color;
		dot.classList.toggle('is-active', active);
		dot.setAttribute('aria-pressed', active ? 'true' : 'false');
	}
	const styleBtns = el.querySelectorAll('.nr-sel-btn[data-style]');
	for (const btn of styleBtns) {
		const active = activeStyles.indexOf(btn.getAttribute('data-style')) >= 0;
		btn.classList.toggle('is-active', active);
		btn.setAttribute('aria-pressed', active ? 'true' : 'false');
	}
}

function nrHideSelectionToolbar() {
	if (nrToolbarScrollHandler) {
		try {
			nrToolbarScrollHandler();
		} catch (e) {
			/* 忽略 */
		}
		nrToolbarScrollHandler = null;
	}
	if (nrToolbarEl && nrToolbarEl.parentNode) nrToolbarEl.parentNode.removeChild(nrToolbarEl);
	nrToolbarEl = null;
	nrToolbarDoc = null;
	nrToolbarView = null;
}

function nrShowSelectionToolbar(view) {
	const plugin = NR_RUNTIME.plugin;
	if (!plugin) return;
	const value = view.state.field(nrStateField, false);
	if (!value || !value.enabled) {
		nrHideSelectionToolbar();
		return;
	}
	const sel = view.state.selection.main;
	if (sel.from === sel.to) {
		nrHideSelectionToolbar();
		return;
	}
	if (!view.hasFocus) {
		nrHideSelectionToolbar();
		return;
	}
	const start = view.coordsAtPos(sel.from);
	const end = view.coordsAtPos(sel.to);
	if (!start || !end) {
		nrHideSelectionToolbar();
		return;
	}

	const { doc, win } = nrGetDomEnv(view.dom);
	const currentMark = nrFindInlineMarkForRange(value, sel.from, sel.to);
	const activeStyles = currentMark ? nrInlineStylesOf(currentMark) : [];
	if (currentMark && currentMark.color) nrToolbarColor = currentMark.color;

	const anchor = {
		left: Math.min(start.left, end.left),
		right: Math.max(start.right, end.right),
		top: Math.min(start.top, end.top),
		bottom: Math.max(start.bottom, end.bottom),
		width: 0,
		height: 0,
	};
	anchor.width = anchor.right - anchor.left;
	anchor.height = anchor.bottom - anchor.top;

	const toolbarPlacement = nrIsTouchLike()
		? { prefer: 'below', gap: 14, align: 'center' }
		: { prefer: 'above', gap: 8, align: 'center' };

	if (nrToolbarEl && nrToolbarDoc === doc && nrToolbarView === view && nrToolbarEl.isConnected) {
		nrSyncToolbarState(nrToolbarEl, activeStyles, nrToolbarColor);
		nrPlaceFloating(nrToolbarEl, anchor, doc, win, toolbarPlacement);
		return;
	}

	nrHideSelectionToolbar();
	const el = doc.createElement('div');
	el.className = 'nr-sel-toolbar';
	el.setAttribute('role', 'toolbar');

	const group = doc.createElement('div');
	group.className = 'nr-sel-group';
	for (const style of NR_INLINE_STYLES) {
		const label = nrT(`style.${style.id}`);
		const btn = doc.createElement('button');
		btn.className = 'nr-sel-btn';
		btn.type = 'button';
		const tip = nrT('toolbar.styleTip', { label });
		btn.setAttribute('aria-label', tip);
		btn.setAttribute('data-style', style.id);
		const isActive = activeStyles.indexOf(style.id) >= 0;
		if (isActive) btn.classList.add('is-active');
		btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
		nrMountIcon(btn, style.icon, label.slice(0, 1));
		nrBindPress(btn, (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			plugin.applyInlineStyle(view, style.id, nrToolbarColor, { toggle: true });
			nrHideSelectionToolbar();
		});
		group.appendChild(btn);
	}
	el.appendChild(group);

	const divider = doc.createElement('span');
	divider.className = 'nr-sel-divider';
	el.appendChild(divider);

	const colors = doc.createElement('div');
	colors.className = 'nr-sel-colors';
	for (const color of NR_PRESET_COLORS) {
		const dot = doc.createElement('button');
		dot.className = 'nr-sel-color';
		dot.type = 'button';
		const cName = nrColorName(color);
		dot.setAttribute('aria-label', cName);
		dot.setAttribute('data-color', color);
		dot.style.setProperty('--nr-swatch', color);
		const isColorActive = color === nrToolbarColor;
		if (isColorActive) dot.classList.add('is-active');
		dot.setAttribute('aria-pressed', isColorActive ? 'true' : 'false');
		nrBindPress(dot, (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			nrToolbarColor = color;
			// 实时读当前选区的激活样式：工具条会复用，首次闭包里的 activeStyles 可能已过期
			const liveState = view.state.field(nrStateField, false);
			const liveSel = view.state.selection.main;
			const liveMark = liveState ? nrFindInlineMarkForRange(liveState, liveSel.from, liveSel.to) : null;
			const liveStyles = liveMark ? nrInlineStylesOf(liveMark) : [];
			nrSyncToolbarState(el, liveStyles, color);
			// 已有标记只换色、保留原样式；没有则新建高亮
			plugin.applyInlineStyle(view, null, color);
			nrHideSelectionToolbar();
		});
		colors.appendChild(dot);
	}
	el.appendChild(colors);

	const divider2 = doc.createElement('span');
	divider2.className = 'nr-sel-divider';
	el.appendChild(divider2);

	const commentBtn = doc.createElement('button');
	commentBtn.className = 'nr-sel-btn nr-sel-btn--comment';
	commentBtn.type = 'button';
	const commentTip = nrT('toolbar.comment');
	commentBtn.setAttribute('aria-label', commentTip);
	nrMountIcon(commentBtn, 'message-square', '');
	nrBindPress(commentBtn, (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		const rect = el.getBoundingClientRect();
		nrHideSelectionToolbar();
		plugin.openInlineCommentForSelection(view, rect);
	});
	el.appendChild(commentBtn);

	const eraserBtn = doc.createElement('button');
	eraserBtn.className = 'nr-sel-btn nr-sel-btn--eraser';
	eraserBtn.type = 'button';
	const eraserTip = nrT('toolbar.eraser');
	eraserBtn.setAttribute('aria-label', eraserTip);
	nrMountIcon(eraserBtn, 'eraser', '⌫');
	const eraseNow = (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		// 实时读取：工具条会复用，闭包里第一次的 sel 早已过期
		const live = view.state.selection.main;
		nrHideSelectionToolbar();
		if (live.from === live.to) return;
		plugin.clearInlineMarksInRange(view, live.from, live.to);
	};
	nrBindPress(eraserBtn, eraseNow);
	el.appendChild(eraserBtn);

	doc.body.appendChild(el);
	nrPlaceFloating(el, anchor, doc, win, toolbarPlacement);

	nrToolbarEl = el;
	nrToolbarDoc = doc;
	nrToolbarView = view;

	const onScroll = () => nrHideSelectionToolbar();
	view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
	nrToolbarScrollHandler = () => view.scrollDOM.removeEventListener('scroll', onScroll);
}

const nrSelectionToolbarPlugin = nrCMView.ViewPlugin.fromClass(
	class {
		constructor(view) {
			this.view = view;
			this.disposed = false;
			this.raf = 0;
			/** 注册 rAF 的窗口：副屏窗口的帧回调只能用同一个窗口取消 */
			this.rafWin = null;
		}
		cancelRaf() {
			if (this.raf && this.rafWin) {
				try {
					this.rafWin.cancelAnimationFrame(this.raf);
				} catch (e) {
					/* 窗口已关闭 */
				}
			}
			this.raf = 0;
			this.rafWin = null;
		}
		update(update) {
			if (!update.selectionSet && !update.docChanged && !update.focusChanged) return;
			if (this.disposed) return;
			this.cancelRaf();
			const win = nrGetDomEnv(update.view.dom).win;
			this.rafWin = win;
			this.raf = win.requestAnimationFrame(() => {
				this.raf = 0;
				this.rafWin = null;
				if (this.disposed) return;
				nrShowSelectionToolbar(this.view);
			});
		}
		destroy() {
			this.disposed = true;
			this.cancelRaf();
			if (nrToolbarView === this.view) nrHideSelectionToolbar();
		}
	}
);

/* ==========================================================================
 * Marginalia Review · 70-comment-popover
 * 就近输入浮窗：段落问题备注 / 划词批注共用。
 * 全部挂载到元素所属文档（新窗口即新文档），Cmd/Ctrl+Enter 保存并归还焦点。
 * ========================================================================== */

let nrActivePopover = null;

function nrCloseActivePopover() {
	if (nrActivePopover) {
		const p = nrActivePopover;
		nrActivePopover = null;
		p.close();
	}
}

function nrIsMemoPopoverOpenFor(key) {
	return !!(nrActivePopover && nrActivePopover.kind === 'memo' && nrActivePopover.key === key);
}

/**
 * @param {object} opts
 * @param {HTMLElement} opts.anchorEl 定位锚点
 * @param {Document} [opts.doc]
 * @param {Window} [opts.win]
 * @param {string} opts.title
 * @param {string} [opts.excerpt] 原文摘录
 * @param {string} [opts.initialText]
 * @param {string} [opts.placeholder]
 * @param {boolean} [opts.allowResolve]
 * @param {boolean} [opts.allowDelete]
 * @param {boolean} [opts.isResolved]
 * @param {(text:string)=>void} opts.onSubmit
 * @param {()=>void} [opts.onResolve]
 * @param {()=>void} [opts.onDelete]
 * @param {()=>void} [opts.onClose]
 */
function nrOpenCommentPopover(opts) {
	nrCloseActivePopover();
	const anchorEl = opts.anchorEl;
	const env = nrGetDomEnv(anchorEl);
	const doc = opts.doc || env.doc;
	const win = opts.win || env.win;
	const prevFocus = doc && doc.activeElement ? doc.activeElement : null;

	const el = doc.createElement('div');
	el.className = 'nr-popover';
	el.setAttribute('role', 'dialog');
	el.setAttribute('aria-modal', 'true');
	const titleId = nrUid('nr_dlg_title');
	el.setAttribute('aria-labelledby', titleId);

	const head = doc.createElement('div');
	head.className = 'nr-popover-head';
	const title = doc.createElement('span');
	title.className = 'nr-popover-title';
	title.id = titleId;
	title.textContent = opts.title || nrT('common.note');
	head.appendChild(title);
	if (opts.isResolved) {
		const badge = doc.createElement('span');
		badge.className = 'nr-popover-badge';
		badge.textContent = nrT('inline.resolvedBadge');
		head.appendChild(badge);
	}
	const headActions = doc.createElement('div');
	headActions.className = 'nr-popover-head-actions';

	let delBtn = null;
	if (opts.allowDelete) {
		delBtn = doc.createElement('button');
		delBtn.className = 'nr-popover-x nr-popover-x--danger';
		delBtn.type = 'button';
		const delLabel = nrT('common.delete');
		delBtn.setAttribute('aria-label', delLabel);
		nrMountIcon(delBtn, 'trash-2', '');
		headActions.appendChild(delBtn);

		const headDivider = doc.createElement('span');
		headDivider.className = 'nr-popover-head-divider';
		headDivider.setAttribute('aria-hidden', 'true');
		headActions.appendChild(headDivider);
	}

	const closeBtn = doc.createElement('button');
	closeBtn.className = 'nr-popover-x';
	closeBtn.type = 'button';
	const closeLabel = nrT('common.close');
	closeBtn.setAttribute('aria-label', closeLabel);
	nrMountIcon(closeBtn, 'x', '×');
	headActions.appendChild(closeBtn);
	head.appendChild(headActions);
	el.appendChild(head);

	if (opts.excerpt) {
		const excerpt = doc.createElement('div');
		excerpt.className = 'nr-popover-excerpt';
		excerpt.textContent = opts.excerpt;
		el.appendChild(excerpt);
	}

	const area = doc.createElement('textarea');
	area.className = 'nr-popover-input';
	area.placeholder = opts.placeholder || nrT('popover.placeholder');
	area.setAttribute('aria-labelledby', titleId);
	area.value = opts.initialText || '';
	area.spellcheck = false;
	el.appendChild(area);

	const initialTrimmed = String(opts.initialText || '').trim();

	let disposed = false;
	let unbindDismiss = null;
	let unbindFocusTrap = null;
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		if (unbindDismiss) unbindDismiss();
		if (unbindFocusTrap) unbindFocusTrap();
		if (el.parentNode) el.parentNode.removeChild(el);
		if (nrActivePopover && nrActivePopover.el === el) nrActivePopover = null;
	};

	const restoreFocus = () => {
		try {
			if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') {
				prevFocus.focus({ preventScroll: true });
			}
		} catch (e) {
			/* 忽略 */
		}
	};

	const commitAndClose = (skipRestore) => {
		if (disposed) return;
		const trimmed = area.value.trim();
		const shouldSave = !!trimmed && trimmed !== initialTrimmed;
		dispose();
		if (!skipRestore) restoreFocus();
		if (shouldSave && opts.onSubmit) opts.onSubmit(trimmed);
		if (opts.onClose) opts.onClose();
	};

	if (delBtn) {
		delBtn.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			dispose();
			restoreFocus();
			if (opts.onDelete) opts.onDelete();
		});
	}

	if (opts.allowResolve) {
		const footer = doc.createElement('div');
		footer.className = 'nr-popover-footer';

		const actions = doc.createElement('div');
		actions.className = 'nr-popover-actions';

		const resolve = nrMakeIconLabelBtn(
			doc,
			opts.isResolved ? 'undo-2' : 'check',
			opts.isResolved ? nrT('inline.markUnresolved') : nrT('inline.markResolved'),
			`nr-btn nr-btn--ghost${opts.isResolved ? ' is-resolved' : ' nr-btn--resolve'}`
		);
		resolve.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			const nextText = area.value.trim();
			const dirty = !!(nextText && nextText !== initialTrimmed);
			dispose();
			restoreFocus();
			if (dirty && opts.onSubmit) {
				Promise.resolve(opts.onSubmit(nextText)).then(() => {
					if (opts.onResolve) opts.onResolve();
				});
			} else if (opts.onResolve) {
				opts.onResolve();
			}
		});
		actions.appendChild(resolve);
		footer.appendChild(actions);
		el.appendChild(footer);
	}

	doc.body.appendChild(el);
	const rawRect = opts.rect || (anchorEl && anchorEl.isConnected ? anchorEl.getBoundingClientRect() : null);
	const hasValidRect =
		rawRect &&
		(rawRect.width > 0 || rawRect.height > 0 || rawRect.left !== 0 || rawRect.top !== 0);
	const vw = (win && win.innerWidth) || 1024;
	const vh = (win && win.innerHeight) || 768;
	const rect = hasValidRect
		? rawRect
		: { left: vw / 2 - 170, right: vw / 2 + 170, top: vh / 3, bottom: vh / 3, width: 340, height: 0 };
	nrPlaceFloating(el, rect, doc, win, { prefer: 'below', gap: 8, align: 'start', naturalWidth: false });

	const onKeyDown = (ev) => {
		if (ev.isComposing || ev.keyCode === 229) return;
		if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
			ev.preventDefault();
			ev.stopPropagation();
			commitAndClose(false);
		}
	};
	area.addEventListener('keydown', onKeyDown);
	closeBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		commitAndClose(false);
	});

	unbindDismiss = nrBindDismiss(doc, el, (source) => commitAndClose(source === 'outside'));
	unbindFocusTrap = nrBindFocusTrap(el);

	const autoGrow = () => {
		area.style.height = 'auto';
		area.style.height = `${Math.min(240, Math.max(72, area.scrollHeight + 2))}px`;
	};
	area.addEventListener('input', autoGrow);
	autoGrow();

	const winRef = win;
	if (winRef.setTimeout) winRef.setTimeout(() => {
		if (disposed) return;
		area.focus({ preventScroll: true });
		const len = area.value.length;
		area.setSelectionRange(len, len);
	}, 0);

	const close = () => commitAndClose(false);
	nrActivePopover = { el, close, kind: 'comment', key: null };

	return { el, close, get value() { return area.value; } };
}

/** 计算整篇备忘悬浮窗相对于正文容器的固定坐标 */
function nrComputeMemoCoords(containerRect, win, w, h, position, customPos, bottomSafeInset) {
	const vw = (win && win.innerWidth) || 1024;
	const vh = (win && win.innerHeight) || 768;
	const pad = 16;
	const c =
		containerRect && containerRect.width > 0 && containerRect.height > 0
			? containerRect
			: { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
	const minLeft = c.left + pad;
	const maxLeft = Math.max(minLeft, c.right - w - pad);
	const minTop = c.top + pad;
	const bottomExtra = typeof bottomSafeInset === 'number' && bottomSafeInset > 0 ? bottomSafeInset : 0;
	const maxTop = Math.max(minTop, c.bottom - h - pad - bottomExtra);

	let left;
	let top;
	if (position === 'top-left') {
		left = minLeft;
		top = minTop;
	} else if (position === 'bottom-left') {
		left = minLeft;
		top = maxTop;
	} else if (position === 'bottom-right') {
		left = maxLeft;
		top = maxTop;
	} else if (
		position === 'custom' &&
		customPos &&
		typeof customPos.rx === 'number' &&
		Number.isFinite(customPos.rx) &&
		typeof customPos.ry === 'number' &&
		Number.isFinite(customPos.ry)
	) {
		const rx = nrClamp(customPos.rx, 0, 1);
		const ry = nrClamp(customPos.ry, 0, 1);
		left = minLeft + (maxLeft - minLeft) * rx;
		top = minTop + (maxTop - minTop) * ry;
	} else {
		left = maxLeft;
		top = minTop;
	}

	left = nrClamp(left, 8, Math.max(8, vw - w - 8));
	top = nrClamp(top, 8, Math.max(8, vh - h - 8));
	return { left: Math.round(left), top: Math.round(top), minLeft, maxLeft, minTop, maxTop };
}

/**
 * 整篇备忘（Note Memo）悬浮草稿纸：支持非模态常驻悬浮、标题栏拖拽移动并记住位置、
 * 双击标题栏复位、Markdown 预览 / 编辑切换、预览态勾选任务框实时写回原文、
 * 四边与角落拖拽调整大小并持久化、500ms 防抖自动保存。
 */
function nrOpenMemoPopover(opts) {
	nrCloseActivePopover();
	const anchorEl = opts.anchorEl;
	const env = nrGetDomEnv(anchorEl);
	const doc = opts.doc || env.doc;
	const win = opts.win || env.win;
	const prevFocus = doc && doc.activeElement ? doc.activeElement : null;

	const maxInitW = Math.max(280, Math.min(720, (win.innerWidth || 1024) - 24));
	const maxInitH = Math.max(180, Math.min(640, (win.innerHeight || 768) - 24));
	const initW = nrClamp(typeof opts.width === 'number' && Number.isFinite(opts.width) ? opts.width : 420, 280, maxInitW);
	const initH = nrClamp(typeof opts.height === 'number' && Number.isFinite(opts.height) ? opts.height : 280, 180, maxInitH);

	const el = doc.createElement('div');
	el.className = 'nr-popover nr-memo-popover';
	el.setAttribute('role', 'dialog');
	const titleId = nrUid('nr_memo_title');
	el.setAttribute('aria-labelledby', titleId);
	el.style.width = `${Math.round(initW)}px`;
	el.style.height = `${Math.round(initH)}px`;

	const head = doc.createElement('div');
	head.className = 'nr-popover-head';
	const grip = doc.createElement('span');
	grip.className = 'nr-memo-grip';
	grip.setAttribute('aria-label', nrT('memo.dragHint'));
	nrMountIcon(grip, 'grip-vertical', '');
	head.appendChild(grip);
	const title = doc.createElement('span');
	title.className = 'nr-popover-title';
	title.id = titleId;
	title.textContent = nrT('memo.title');
	head.appendChild(title);

	const headActions = doc.createElement('div');
	headActions.className = 'nr-popover-head-actions';

	const modeBtn = doc.createElement('button');
	modeBtn.className = 'nr-popover-x nr-memo-mode-btn';
	modeBtn.type = 'button';
	headActions.appendChild(modeBtn);

	const copyBtn = doc.createElement('button');
	copyBtn.className = 'nr-popover-x';
	copyBtn.type = 'button';
	const copyLabel = nrT('memo.copy');
	copyBtn.setAttribute('aria-label', copyLabel);
	nrMountIcon(copyBtn, 'clipboard-copy', '');
	headActions.appendChild(copyBtn);

	const resetPosBtn = doc.createElement('button');
	resetPosBtn.className = 'nr-popover-x nr-memo-reset-pos-btn';
	resetPosBtn.type = 'button';
	const resetPosLabel = nrT('memo.resetPosition');
	resetPosBtn.setAttribute('aria-label', resetPosLabel);
	nrMountIcon(resetPosBtn, 'locate-fixed', '');
	resetPosBtn.style.display = opts.position === 'custom' ? '' : 'none';
	headActions.appendChild(resetPosBtn);

	const headDivider = doc.createElement('span');
	headDivider.className = 'nr-popover-head-divider';
	headDivider.setAttribute('aria-hidden', 'true');
	headActions.appendChild(headDivider);

	const clearBtn = doc.createElement('button');
	clearBtn.className = 'nr-popover-x nr-popover-x--danger';
	clearBtn.type = 'button';
	const clearLabel = nrT('memo.clear');
	clearBtn.setAttribute('aria-label', clearLabel);
	nrMountIcon(clearBtn, 'trash-2', '');
	headActions.appendChild(clearBtn);

	const closeBtn = doc.createElement('button');
	closeBtn.className = 'nr-popover-x';
	closeBtn.type = 'button';
	const closeLabel = nrT('common.close');
	closeBtn.setAttribute('aria-label', closeLabel);
	nrMountIcon(closeBtn, 'x', '×');
	headActions.appendChild(closeBtn);

	head.appendChild(headActions);
	el.appendChild(head);

	const body = doc.createElement('div');
	body.className = 'nr-memo-body';

	const area = doc.createElement('textarea');
	area.className = 'nr-popover-input nr-memo-input';
	area.placeholder = nrT('memo.placeholder');
	area.setAttribute('aria-labelledby', titleId);
	area.value = typeof opts.initialText === 'string' ? opts.initialText : '';
	area.spellcheck = false;
	body.appendChild(area);

	const previewEl = doc.createElement('div');
	previewEl.className = 'nr-memo-preview markdown-rendered';
	previewEl.setAttribute('tabindex', '0');
	previewEl.setAttribute('role', 'region');
	previewEl.setAttribute('aria-labelledby', titleId);
	previewEl.style.display = 'none';
	body.appendChild(previewEl);

	el.appendChild(body);

	let mode = 'edit';
	const syncActionStates = () => {
		const empty = !area.value.trim();
		copyBtn.disabled = empty;
		clearBtn.disabled = empty;
		modeBtn.disabled = empty && mode === 'edit';
	};

	let lastSaved = area.value;
	const saveTimer = nrTimerSlot();
	const flushSave = () => {
		nrTimerClear(saveTimer);
		if (area.value === lastSaved) return;
		lastSaved = area.value;
		if (opts.onChange) opts.onChange(area.value);
	};

	let previewComp = null;
	const renderPreview = () => {
		nrUnloadRenderComponent(previewComp);
		previewComp = null;
		if (opts.plugin && typeof nrRenderMarkdown === 'function') {
			previewComp = nrCreateRenderComponent();
			nrRenderMarkdown(opts.plugin, previewEl, area.value, opts.sourcePath || '', previewComp);
		} else {
			previewEl.textContent = area.value;
		}
	};

	const setMode = (nextMode, shouldFocus) => {
		mode = nextMode === 'preview' ? 'preview' : 'edit';
		if (mode === 'preview') {
			flushSave();
			area.style.display = 'none';
			previewEl.style.display = '';
			renderPreview();
			const label = nrT('memo.edit');
			modeBtn.setAttribute('aria-label', label);
			nrMountIcon(modeBtn, 'pencil', '');
			if (shouldFocus && typeof modeBtn.focus === 'function') {
				try {
					modeBtn.focus({ preventScroll: true });
				} catch (e) {
					/* 忽略 */
				}
			}
		} else {
			previewEl.style.display = 'none';
			area.style.display = '';
			const label = nrT('memo.preview');
			modeBtn.setAttribute('aria-label', label);
			nrMountIcon(modeBtn, 'eye', '');
			if (shouldFocus) {
				try {
					area.focus({ preventScroll: true });
					const len = area.value.length;
					area.setSelectionRange(len, len);
				} catch (e) {
					/* 忽略 */
				}
			}
		}
		syncActionStates();
	};

	let activeResizeCleanup = null;
	let activeDragCleanup = null;
	let unbindWinResize = null;
	let disposed = false;
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		if (unbindWinResize) {
			const off = unbindWinResize;
			unbindWinResize = null;
			try {
				off();
			} catch (e) {
				/* 忽略 */
			}
		}
		if (activeDragCleanup) {
			const off = activeDragCleanup;
			activeDragCleanup = null;
			try {
				off();
			} catch (e) {
				/* 忽略 */
			}
		}
		if (activeResizeCleanup) {
			const off = activeResizeCleanup;
			activeResizeCleanup = null;
			try {
				off();
			} catch (e) {
				/* 忽略 */
			}
		}
		flushSave();
		nrUnloadRenderComponent(previewComp);
		previewComp = null;
		if (el.parentNode) el.parentNode.removeChild(el);
		if (nrActivePopover && nrActivePopover.el === el) nrActivePopover = null;
	};

	const restoreFocus = () => {
		try {
			if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') {
				prevFocus.focus({ preventScroll: true });
			}
		} catch (e) {
			/* 忽略 */
		}
	};

	const close = () => {
		dispose();
		restoreFocus();
		if (opts.onClose) opts.onClose();
	};

	const toggleMode = () => {
		if (mode === 'edit') {
			if (!area.value.trim()) return;
			setMode('preview', true);
		} else {
			setMode('edit', true);
		}
	};

	modeBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		toggleMode();
	});

	previewEl.addEventListener('click', (ev) => {
		const t = ev.target;
		if (t && t.closest && t.closest('a, input')) return;
		setMode('edit', true);
	});

	previewEl.addEventListener('keydown', (ev) => {
		if (ev.target !== previewEl) return;
		if (ev.key !== 'Enter' && ev.key !== ' ') return;
		ev.preventDefault();
		setMode('edit', true);
	});

	previewEl.addEventListener('change', (ev) => {
		const t = ev.target;
		if (!t || String(t.tagName || '').toUpperCase() !== 'INPUT') return;
		if (String(t.type || '').toLowerCase() !== 'checkbox') return;
		const boxes = previewEl.querySelectorAll ? Array.from(previewEl.querySelectorAll('input[type="checkbox"]')) : [];
		const idx = boxes.indexOf(t);
		if (idx < 0) return;
		const li = t.closest ? t.closest('li.task-list-item') : null;
		if (li) {
			if (li.classList) li.classList.toggle('is-checked', !!t.checked);
			if (typeof li.setAttribute === 'function') li.setAttribute('data-task', t.checked ? 'x' : ' ');
		}
		area.value = nrToggleMarkdownTask(area.value, idx);
		syncActionStates();
		flushSave();
	});

	copyBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		const text = area.value;
		if (!text.trim()) return;
		nrCopyToClipboard(
			text,
			doc,
			win,
			() => new Notice(nrT('memo.copied'), 2500),
			() => new Notice(nrT('export.copyFailed'))
		);
	});

	clearBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		if (!area.value.trim()) return;
		const prevText = area.value;
		area.value = '';
		flushSave();
		setMode('edit', true);
		nrShowActionNotice(
			nrT('memo.clearedNotice'),
			nrT('notice.undoBtn'),
			() => {
				if (!disposed) {
					area.value = prevText;
					syncActionStates();
					flushSave();
				} else if (opts.onChange) {
					opts.onChange(prevText);
				}
				new Notice(nrT('memo.restoredNotice'), 2500);
			},
			8000
		);
	});

	closeBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		close();
	});

	const onKeyDown = (ev) => {
		if (ev.isComposing || ev.keyCode === 229) return;
		if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			close();
		}
	};
	el.addEventListener('keydown', onKeyDown);

	area.addEventListener('input', () => {
		syncActionStates();
		nrTimerSet(saveTimer, win, flushSave, 500);
	});

	const getContainerRect = () => {
		const vw = (win && win.innerWidth) || 1024;
		const vh = (win && win.innerHeight) || 768;
		if (opts.containerEl && opts.containerEl.isConnected && typeof opts.containerEl.getBoundingClientRect === 'function') {
			const r = opts.containerEl.getBoundingClientRect();
			if (r && r.width > 0 && r.height > 0) return r;
		}
		if (opts.rect && opts.rect.width > 0 && opts.rect.height > 0) return opts.rect;
		if (anchorEl && anchorEl.isConnected && typeof anchorEl.getBoundingClientRect === 'function') {
			const r = anchorEl.getBoundingClientRect();
			if (r && r.width > 0 && r.height > 0) return r;
		}
		return { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
	};

	const getBottomSafeInset = (containerRect) => nrMeasureStatusBarOverlap(doc, containerRect, 72);

	const isHeaderActionTarget = (target) =>
		!!(target && typeof target.closest === 'function' && target.closest('button, .nr-popover-head-actions'));

	// 标题栏拖拽移动位置（松手后按相对比例回调持久化）
	head.addEventListener('pointerdown', (ev) => {
		if (ev.button !== undefined && ev.button !== 0) return;
		if (isHeaderActionTarget(ev.target)) return;
		ev.preventDefault();
		ev.stopPropagation();

		const startX = ev.clientX;
		const startY = ev.clientY;
		const startRect = el.getBoundingClientRect();
		const startLeft = Number.isFinite(startRect.left) ? startRect.left : parseInt(el.style.left, 10) || 0;
		const startTop = Number.isFinite(startRect.top) ? startRect.top : parseInt(el.style.top, 10) || 0;
		const curW = startRect.width || parseInt(el.style.width, 10) || initW;
		const curH = startRect.height || parseInt(el.style.height, 10) || initH;
		const vw = (win && win.innerWidth) || 1024;
		const vh = (win && win.innerHeight) || 768;

		let lastLeft = startLeft;
		let lastTop = startTop;
		let dragging = false;

		try {
			if (head.setPointerCapture) head.setPointerCapture(ev.pointerId);
		} catch (e) {
			/* 忽略 */
		}

		const onMove = (e) => {
			const dx = e.clientX - startX;
			const dy = e.clientY - startY;
			if (!dragging) {
				if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
				dragging = true;
				el.classList.add('is-dragging');
				if (doc.body && doc.body.classList) doc.body.classList.add('nr-dragging-memo');
			}
			lastLeft = nrClamp(startLeft + dx, 8, Math.max(8, vw - curW - 8));
			lastTop = nrClamp(startTop + dy, 8, Math.max(8, vh - curH - 8));
			el.style.left = `${Math.round(lastLeft)}px`;
			el.style.top = `${Math.round(lastTop)}px`;
		};

		let finished = false;
		const cleanup = () => {
			if (finished) return;
			finished = true;
			doc.removeEventListener('pointermove', onMove);
			doc.removeEventListener('pointerup', onUp);
			doc.removeEventListener('pointercancel', onUp);
			el.classList.remove('is-dragging');
			if (doc.body && doc.body.classList) doc.body.classList.remove('nr-dragging-memo');
			try {
				if (head.releasePointerCapture) head.releasePointerCapture(ev.pointerId);
			} catch (e) {
				/* 忽略 */
			}
			if (activeDragCleanup === cleanup) activeDragCleanup = null;
		};

		const onUp = () => {
			cleanup();
			if (!dragging || !opts.onMove) return;
			const cRect = getContainerRect();
			const bottomSafe = getBottomSafeInset(cRect);
			const bounds = nrComputeMemoCoords(cRect, win, curW, curH, 'top-right', null, bottomSafe);
			const spanX = bounds.maxLeft - bounds.minLeft;
			const spanY = bounds.maxTop - bounds.minTop;
			const rx = spanX > 0 ? nrClamp((lastLeft - bounds.minLeft) / spanX, 0, 1) : 1;
			const ry = spanY > 0 ? nrClamp((lastTop - bounds.minTop) / spanY, 0, 1) : 0;
			resetPosBtn.style.display = '';
			opts.onMove({ rx, ry });
		};

		activeDragCleanup = cleanup;
		doc.addEventListener('pointermove', onMove);
		doc.addEventListener('pointerup', onUp);
		doc.addEventListener('pointercancel', onUp);
	});

	const resetPosition = () => {
		const r = el.getBoundingClientRect();
		const curW = r.width || parseInt(el.style.width, 10) || initW;
		const curH = r.height || parseInt(el.style.height, 10) || initH;
		const pos = nrComputeMemoCoords(getContainerRect(), win, curW, curH, 'top-right', null, 0);
		el.style.left = `${pos.left}px`;
		el.style.top = `${pos.top}px`;
		resetPosBtn.style.display = 'none';
		if (opts.onResetPosition) opts.onResetPosition();
	};

	resetPosBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		resetPosition();
	});

	head.addEventListener('dblclick', (ev) => {
		if (isHeaderActionTarget(ev.target)) return;
		ev.preventDefault();
		ev.stopPropagation();
		resetPosition();
	});

	// 拖拽调整大小（左侧 / 右侧 / 底部 / 左下角 / 右下角）
	const bindResizeHandle = (dir) => {
		const handle = doc.createElement('div');
		handle.className = `nr-memo-resize nr-memo-resize--${dir}`;
		handle.setAttribute('aria-label', nrT('memo.resizeAria'));
		handle.addEventListener('pointerdown', (ev) => {
			if (ev.button !== undefined && ev.button !== 0) return;
			ev.preventDefault();
			ev.stopPropagation();

			const startX = ev.clientX;
			const startY = ev.clientY;
			const startRect = el.getBoundingClientRect();
			const startW = startRect.width || initW;
			const startH = startRect.height || initH;
			const startLeft = startRect.left;
			const startRight = startRect.right;
			const vw = win.innerWidth || 1024;
			const vh = win.innerHeight || 768;
			const maxW = Math.max(280, Math.min(720, vw - 16));
			const maxH = Math.max(180, Math.min(640, vh - 16));
			const resizeLeft = dir === 'l' || dir === 'bl';
			const resizeRight = dir === 'r' || dir === 'br';
			const resizeBottom = dir === 'b' || dir === 'br' || dir === 'bl';

			let lastW = startW;
			let lastH = startH;

			el.classList.add('is-resizing');
			doc.body.classList.add('nr-resizing-memo');
			try {
				if (handle.setPointerCapture) handle.setPointerCapture(ev.pointerId);
			} catch (e) {
				/* 忽略 */
			}

			const onMove = (e) => {
				const dx = e.clientX - startX;
				const dy = e.clientY - startY;
				let nextW = startW;
				let nextH = startH;
				let nextLeft = startLeft;

				if (resizeLeft) {
					const maxAllowedLeft = Math.min(maxW, startRight - 8);
					nextW = nrClamp(startW - dx, 280, maxAllowedLeft);
					nextLeft = Math.max(8, startRight - nextW);
					el.style.left = `${Math.round(nextLeft)}px`;
					el.style.width = `${Math.round(nextW)}px`;
				} else if (resizeRight) {
					const maxAllowedRight = Math.min(maxW, vw - 8 - startLeft);
					nextW = nrClamp(startW + dx, 280, Math.max(280, maxAllowedRight));
					el.style.width = `${Math.round(nextW)}px`;
				}

				if (resizeBottom) {
					const maxAllowedBottom = Math.min(maxH, vh - 8 - startRect.top);
					nextH = nrClamp(startH + dy, 180, Math.max(180, maxAllowedBottom));
					el.style.height = `${Math.round(nextH)}px`;
				}

				lastW = nextW;
				lastH = nextH;
			};

			let finished = false;
			const cleanup = () => {
				if (finished) return;
				finished = true;
				doc.removeEventListener('pointermove', onMove);
				doc.removeEventListener('pointerup', onUp);
				doc.removeEventListener('pointercancel', onUp);
				el.classList.remove('is-resizing');
				doc.body.classList.remove('nr-resizing-memo');
				try {
					if (handle.releasePointerCapture) handle.releasePointerCapture(ev.pointerId);
				} catch (e) {
					/* 忽略 */
				}
				if (activeResizeCleanup === cleanup) activeResizeCleanup = null;
			};

			const onUp = () => {
				cleanup();
				if (opts.onResize) opts.onResize(Math.round(lastW), Math.round(lastH));
			};

			activeResizeCleanup = cleanup;
			doc.addEventListener('pointermove', onMove);
			doc.addEventListener('pointerup', onUp);
			doc.addEventListener('pointercancel', onUp);
		});
		el.appendChild(handle);
	};
	bindResizeHandle('l');
	bindResizeHandle('r');
	bindResizeHandle('b');
	bindResizeHandle('bl');
	bindResizeHandle('br');

	doc.body.appendChild(el);
	const cRect = getContainerRect();
	const bottomSafe = getBottomSafeInset(cRect);
	const initPos = nrComputeMemoCoords(
		cRect,
		win,
		initW,
		initH,
		opts.position || 'top-right',
		opts.customPos || null,
		bottomSafe
	);
	el.style.position = 'fixed';
	el.style.left = `${initPos.left}px`;
	el.style.top = `${initPos.top}px`;

	if (win && typeof win.addEventListener === 'function' && typeof win.removeEventListener === 'function') {
		const onWinResize = () => {
			if (disposed) return;
			const r = el.getBoundingClientRect();
			const cw = r.width || parseInt(el.style.width, 10) || initW;
			const ch = r.height || parseInt(el.style.height, 10) || initH;
			const vw = win.innerWidth || 1024;
			const vh = win.innerHeight || 768;
			const curL = Number.isFinite(r.left) ? r.left : parseInt(el.style.left, 10) || 0;
			const curT = Number.isFinite(r.top) ? r.top : parseInt(el.style.top, 10) || 0;
			el.style.left = `${Math.round(nrClamp(curL, 8, Math.max(8, vw - cw - 8)))}px`;
			el.style.top = `${Math.round(nrClamp(curT, 8, Math.max(8, vh - ch - 8)))}px`;
		};
		win.addEventListener('resize', onWinResize);
		unbindWinResize = () => win.removeEventListener('resize', onWinResize);
	}

	// 已有内容且有插件渲染器时默认预览态（所见即所得），空备忘直接进编辑态
	const initialMode = area.value.trim() && opts.plugin ? 'preview' : 'edit';
	setMode(initialMode, false);

	if (win && win.setTimeout) {
		win.setTimeout(() => {
			if (disposed) return;
			if (initialMode === 'edit' && mode === 'edit') {
				try {
					area.focus({ preventScroll: true });
					const len = area.value.length;
					area.setSelectionRange(len, len);
				} catch (e) {
					/* 忽略 */
				}
			} else if (initialMode === 'preview' && mode === 'preview' && typeof modeBtn.focus === 'function') {
				try {
					modeBtn.focus({ preventScroll: true });
				} catch (e) {
					/* 忽略 */
				}
			}
		}, 0);
	}

	nrActivePopover = { el, close, kind: 'memo', key: opts.key || null };
	return { el, close, flush: flushSave, setMode, get mode() { return mode; }, get value() { return area.value; } };
}

/* ==========================================================================
 * Marginalia Review · 75-view-shell
 * MarkdownView 右上角开关注入、顶部审阅条、页内右侧汇总抽屉、清除确认弹窗。
 * 所有 DOM 都内嵌在当前 MarkdownView 的 .view-content 内，不依赖主窗口右侧栏。
 * ========================================================================== */

const { Notice, MarkdownRenderer, setIcon: nrSetIcon } = nrObsidian;

/** 取审阅状态值；入参可以是 MarkdownView，也可以是 CM6 EditorView */
function nrViewState(viewOrCm) {
	const cm = nrResolveCm(viewOrCm);
	if (!cm) return null;
	try {
		return cm.state.field(nrStateField, false) || null;
	} catch (e) {
		return null;
	}
}

function nrViewIsSource(view) {
	if (!view) return false;
	if (typeof view.getMode === 'function') {
		try {
			return view.getMode() === 'source';
		} catch (e) {
			/* 忽略 */
		}
	}
	return !!(view.currentMode && view.currentMode.type === 'source');
}

function nrIconButton(doc, icon, title, className) {
	const btn = doc.createElement('button');
	btn.className = className || 'nr-tool';
	btn.type = 'button';
	btn.setAttribute('aria-label', title);
	nrMountIcon(btn, icon, title ? title.slice(0, 1) : '');
	return btn;
}

/* --------------------------------------------------------------------------
 * 注入 / 销毁
 * -------------------------------------------------------------------------- */

function nrSyncTopbarOverflow(bar) {
	if (!bar || !bar.classList) return;
	const scrollW = typeof bar.scrollWidth === 'number' ? bar.scrollWidth : 0;
	const clientW = typeof bar.clientWidth === 'number' ? bar.clientWidth : 0;
	const scrollL = typeof bar.scrollLeft === 'number' ? bar.scrollLeft : 0;
	const hasOverflow = scrollW > clientW + 2 && clientW > 0;
	bar.classList.toggle('has-overflow-left', hasOverflow && scrollL > 2);
	bar.classList.toggle('has-overflow-right', hasOverflow && scrollW - clientW - scrollL > 2);
}

function nrEnsureViewShell(plugin, view) {
	if (!view || !view.contentEl) return null;
	if (view.__nrShell && view.__nrShell.topbar && view.__nrShell.topbar.isConnected) {
		return view.__nrShell;
	}
	const content = view.contentEl;
	const { doc } = nrGetDomEnv(content);

	const topbar = doc.createElement('div');
	topbar.className = 'nr-topbar';
	if (typeof topbar.addEventListener === 'function') {
		topbar.addEventListener('scroll', () => nrSyncTopbarOverflow(topbar), { passive: true });
	}

	const drawer = doc.createElement('div');
	drawer.className = 'nr-drawer';

	const resizer = doc.createElement('div');
	resizer.className = 'nr-drawer-resizer';
	resizer.setAttribute('aria-label', nrT('drawer.resizeAria'));
	drawer.appendChild(resizer);

	const drawerInner = doc.createElement('div');
	drawerInner.className = 'nr-drawer-inner';
	drawer.appendChild(drawerInner);

	content.insertBefore(topbar, content.firstChild);
	content.appendChild(drawer);

	resizer.addEventListener('pointerdown', (ev) => nrStartDrawerResize(plugin, view, ev, resizer));

	const shell = {
		topbar,
		drawer,
		drawerInner,
		contentEl: content,
		topSig: '',
		drawerSig: '',
		drawerOpen: false,
		tab: 'todo',
		commentFilter: 'all',
		renderComp: null,
	};
	view.__nrShell = shell;

	topbar.addEventListener('click', (ev) => {
		const btn = ev.target.closest ? ev.target.closest('button') : null;
		if (!btn) return;
		const act = btn.getAttribute('data-act');
		const filter = btn.getAttribute('data-filter');
		if (act === 'furthest') {
			ev.preventDefault();
			plugin.jumpToFurthestMarked(view);
		} else if (act === 'dim') {
			ev.preventDefault();
			plugin.toggleDim(view);
		} else if (act === 'auto') {
			ev.preventDefault();
			plugin.toggleAutoMark(view);
		} else if (act === 'markrest') {
			ev.preventDefault();
			plugin.markRemainingAsDone(view);
		} else if (act === 'memo') {
			ev.preventDefault();
			plugin.toggleNoteMemo(view, btn);
		} else if (act === 'drawer') {
			ev.preventDefault();
			nrToggleDrawer(plugin, view);
		} else if (act === 'clear') {
			ev.preventDefault();
			nrOpenClearDialog(plugin, view, btn);
		} else if (filter) {
			ev.preventDefault();
			nrHandleTopbarFilter(plugin, view, filter, btn);
		}
	});

	drawer.addEventListener('click', (ev) => {
		const target = ev.target;
		const actionBtn = target.closest ? target.closest('[data-act]') : null;
		if (actionBtn) {
			ev.preventDefault();
			ev.stopPropagation();
			const act = actionBtn.getAttribute('data-act');

			// 抽屉级动作：不依赖卡片
			if (act === 'close') {
				nrToggleDrawer(plugin, view, false);
				return;
			}
			if (act === 'open-memo') {
				plugin.openNoteMemo(view, actionBtn);
				return;
			}
			if (act === 'copy-export') {
				nrCopyPendingList(plugin, view);
				return;
			}
			if (act === 'export-menu') {
				nrToggleExportOptionsPopover(plugin, view, actionBtn);
				return;
			}
			if (act === 'tab') {
				const tab = actionBtn.getAttribute('data-tab');
				if (view.__nrShell) {
					view.__nrShell.tab = tab;
					view.__nrShell.drawerSig = '';
					nrRefreshDrawer(plugin, view);
				}
				return;
			}
			if (act === 'comment-filter') {
				const nextFilter = actionBtn.getAttribute('data-filter');
				if (view.__nrShell && (nextFilter === 'all' || nextFilter === 'open' || nextFilter === 'resolved')) {
					view.__nrShell.commentFilter = nextFilter;
					view.__nrShell.drawerSig = '';
					nrRefreshDrawer(plugin, view);
				}
				return;
			}

			// 卡片级动作
			const card = actionBtn.closest('.nr-card');
			if (!card) return;
			const kind = card.getAttribute('data-kind');
			const id = card.getAttribute('data-id');
			if (act === 'resolve') {
				plugin.resolveItem(view, kind, id, {
					noteOnly: !!(view.__nrShell && view.__nrShell.tab === 'comments'),
				});
			}
			else if (act === 'edit') plugin.editItem(view, kind, id, actionBtn);
			else if (act === 'delete') plugin.deleteItem(view, kind, id);
			return;
		}

		const card = target.closest ? target.closest('.nr-card') : null;
		if (card) {
			plugin.jumpToItem(view, card.getAttribute('data-kind'), card.getAttribute('data-id'));
		}
	});

	drawer.addEventListener('keydown', (ev) => {
		const target = ev.target;
		if (target && typeof target.getAttribute === 'function' && target.getAttribute('role') === 'tab') {
			const order = ['todo', 'comments', 'all'];
			const cur = order.indexOf(target.getAttribute('data-tab'));
			let nextIdx = -1;
			if (ev.key === 'ArrowRight') nextIdx = (cur + 1) % order.length;
			else if (ev.key === 'ArrowLeft') nextIdx = (cur - 1 + order.length) % order.length;
			else if (ev.key === 'Home') nextIdx = 0;
			else if (ev.key === 'End') nextIdx = order.length - 1;
			if (nextIdx >= 0 && view.__nrShell) {
				ev.preventDefault();
				ev.stopPropagation();
				view.__nrShell.tab = order[nextIdx];
				view.__nrShell.drawerSig = '';
				nrRefreshDrawer(plugin, view);
				const activeTab = drawer.querySelector ? drawer.querySelector(`.nr-drawer-tab[data-tab="${order[nextIdx]}"]`) : null;
				if (activeTab && typeof activeTab.focus === 'function') activeTab.focus();
				return;
			}
		}
		if (ev.key !== 'Enter' && ev.key !== ' ') return;
		if (!target || !target.classList) return;
		if (target.classList.contains('nr-memo-card')) {
			ev.preventDefault();
			plugin.openNoteMemo(view, target);
			return;
		}
		if (target.classList.contains('nr-card-main')) {
			const card = target.closest ? target.closest('.nr-card') : null;
			if (!card) return;
			ev.preventDefault();
			plugin.jumpToItem(view, card.getAttribute('data-kind'), card.getAttribute('data-id'));
			return;
		}
		if (!target.classList.contains('nr-card')) return;
		ev.preventDefault();
		plugin.jumpToItem(view, target.getAttribute('data-kind'), target.getAttribute('data-id'));
	});

	return shell;
}

function nrRemoveViewShell(view) {
	if (!view) return;
	const shell = view.__nrShell;
	if (!shell) return;
	nrUnloadRenderComponent(shell.renderComp);
	shell.renderComp = null;
	if (shell.topbar && shell.topbar.parentNode) shell.topbar.parentNode.removeChild(shell.topbar);
	if (shell.drawer && shell.drawer.parentNode) shell.drawer.parentNode.removeChild(shell.drawer);
	if (shell.contentEl) {
		shell.contentEl.classList.remove('nr-shell-on');
		shell.contentEl.classList.remove('nr-drawer-open');
		shell.contentEl.classList.remove('nr-drawer-overlay');
		shell.contentEl.classList.remove('nr-topbar-empty');
		if (shell.contentEl.style && shell.contentEl.style.removeProperty) {
			shell.contentEl.style.removeProperty('--nr-drawer-width');
		}
	}
	view.__nrShell = null;
}

/* --------------------------------------------------------------------------
 * 顶部审阅条
 * -------------------------------------------------------------------------- */

function nrGetTopbarTools(plugin) {
	const raw =
		plugin && plugin.settings && plugin.settings.topbarTools && typeof plugin.settings.topbarTools === 'object'
			? plugin.settings.topbarTools
			: {};
	const out = {};
	for (const t of NR_TOPBAR_TOOLS) out[t.id] = raw[t.id] !== false;
	return out;
}

function nrIsTopbarChipVisible(plugin, key) {
	const raw = plugin && plugin.settings && plugin.settings.topbarChips;
	if (!raw || typeof raw !== 'object') return true;
	return raw[key] !== false;
}

function nrRefreshTopbar(plugin, view, value) {
	const shell = view.__nrShell;
	if (!shell) return;
	const { doc } = nrGetDomEnv(shell.topbar);
	const progress = value.progress;
	const counts = progress.counts || {};
	// 只有「带文字且未解决」的划词批注和可跳转的段落备注计入顶栏批注计数；纯高亮不进待办计数
	const inlineOpen = value.inlineMarks.filter((m) => nrInlineIsPending(m)).length;
	const inlineJumpableOpen = value.inlineMarks.filter(
		(m) => nrInlineIsPending(m) && !m.isOrphaned && typeof m._from === 'number'
	).length;
	const blockNotesOpen = (value.marks || []).filter(
		(m) => m._nodeIndex >= 0 && String(m.note || '').trim() && !m.resolved
	).length;
	const commentsOpen = blockNotesOpen + inlineJumpableOpen;

	const countSig = Object.keys(counts)
		.sort()
		.map((k) => `${k}:${counts[k]}`)
		.join(',');
	const memoText = String(value.noteMemo || '').trim();
	const memoOpen = nrIsMemoPopoverOpenFor(view.file ? view.file.path : '');
	const hasMarked =
		value.marks.some(
			(m) => m._nodeIndex >= 0 && ((m.statusId && m.statusId !== NR_UNMARKED) || String(m.note || '').trim())
		) ||
		value.inlineMarks.some(
			(m) => !m.isOrphaned && typeof m._from === 'number' && typeof m._to === 'number'
		);
	const vis = nrGetTopbarTools(plugin);
	const toolsSig = NR_TOPBAR_TOOLS.map((t) => (vis[t.id] ? '1' : '0')).join('');
	const nonDoneIds = (value.statuses || []).filter((s) => !s.countsAsDone).map((s) => s.id);
	const chipKeys = ['progress', 'unmarked'].concat(nonDoneIds, ['comments']);
	const chipsSig = chipKeys.map((k) => (nrIsTopbarChipVisible(plugin, k) ? '1' : '0')).join('');
	const sig = [
		nrGetLocale(),
		value.statusSig || '',
		progress.total,
		progress.done,
		progress.percent,
		countSig,
		progress.unmarked,
		inlineOpen,
		commentsOpen,
		value.dim ? 1 : 0,
		value.autoMark ? 1 : 0,
		value.inlineMarks.length,
		hasMarked ? 1 : 0,
		nrPathHashHex(memoText),
		memoOpen ? 1 : 0,
		shell.drawerOpen ? 1 : 0,
		toolsSig,
		chipsSig,
	].join('|');
	if (shell.topSig === sig) return;
	shell.topSig = sig;

	const bar = shell.topbar;
	bar.textContent = '';

	if (nrIsTopbarChipVisible(plugin, 'progress')) {
		const left = doc.createElement('div');
		left.className = 'nr-topbar-progress';

		const progressLabel = nrFormatProgressLabel(progress, value.statuses, { inlineOpen });
		const track = doc.createElement('div');
		track.className = 'nr-progress-track';
		track.setAttribute('role', 'progressbar');
		track.setAttribute('aria-valuemin', '0');
		track.setAttribute('aria-valuemax', '100');
		track.setAttribute('aria-valuenow', String(progress.percent));
		track.setAttribute('aria-label', progressLabel);
		const fill = doc.createElement('div');
		fill.className = 'nr-progress-fill';
		fill.style.width = `${progress.percent}%`;
		if (progress.percent >= 100) fill.classList.add('is-full');
		track.appendChild(fill);
		left.appendChild(track);

		const allDone =
			progress.total > 0 && progress.done >= progress.total && progress.unresolvedNotes === 0 && inlineOpen === 0;
		if (allDone) {
			const doneIco = doc.createElement('span');
			doneIco.className = 'nr-progress-ico';
			nrMountIcon(doneIco, 'check-circle-2', '');
			left.appendChild(doneIco);
		}
		const text = doc.createElement('span');
		text.className = 'nr-progress-text';
		if (allDone) text.classList.add('is-full');
		// 文案跟随状态名称与当前语言：单个完成态用它的名字，多个用「已完成 / Done」
		text.textContent = progressLabel;
		left.appendChild(text);
		bar.appendChild(left);
	}

	const filters = doc.createElement('div');
	filters.className = 'nr-topbar-filters';

	const mkChip = (filter, label, count, color, ariaLabel) => {
		const btn = doc.createElement('button');
		btn.className = 'nr-chip';
		btn.type = 'button';
		btn.setAttribute('data-filter', filter);
		btn.setAttribute('aria-label', ariaLabel || nrT('topbar.chipAria', { label, count }));
		if (color) {
			btn.style.setProperty('--nr-chip-color', color);
			const dot = doc.createElement('span');
			dot.className = 'nr-chip-dot';
			dot.setAttribute('aria-hidden', 'true');
			btn.appendChild(dot);
		}
		const name = doc.createElement('span');
		name.className = 'nr-chip-label';
		name.textContent = label;
		btn.appendChild(name);
		const num = doc.createElement('b');
		num.className = 'nr-chip-count';
		num.textContent = String(count);
		btn.appendChild(num);
		if (count === 0) btn.classList.add('is-zero');
		return btn;
	};

	if (nrIsTopbarChipVisible(plugin, 'unmarked')) {
		filters.appendChild(mkChip('unmarked', nrT('topbar.unmarked'), progress.unmarked));
	}
	// 每个「非完成态」状态一枚胶囊，完全由 settings.statuses 驱动
	for (const status of value.statuses) {
		if (status.countsAsDone) continue;
		if (!nrIsTopbarChipVisible(plugin, status.id)) continue;
		filters.appendChild(mkChip(status.id, status.label, counts[status.id] || 0, status.color));
	}
	if (nrIsTopbarChipVisible(plugin, 'comments')) {
		filters.appendChild(
			mkChip(
				'inline',
				nrT('topbar.comments'),
				commentsOpen,
				null,
				nrT('topbar.commentsChipAria', { count: commentsOpen })
			)
		);
	}
	if (filters.children.length > 0) bar.appendChild(filters);

	const tools = doc.createElement('div');
	tools.className = 'nr-topbar-tools';
	let normalToolCount = 0;

	if (vis.furthest) {
		const furthestBtn = nrIconButton(
			doc,
			'arrow-down-to-line',
			hasMarked ? nrT('topbar.furthest') : nrT('topbar.furthestEmpty'),
			'nr-tool'
		);
		furthestBtn.setAttribute('data-act', 'furthest');
		if (!hasMarked) {
			furthestBtn.classList.add('is-zero');
			furthestBtn.disabled = true;
		}
		tools.appendChild(furthestBtn);
		normalToolCount += 1;
	}

	if (vis.dim) {
		const dimBtn = nrIconButton(doc, 'eye', value.dim ? nrT('topbar.dimOff') : nrT('topbar.dimOn'), 'nr-tool');
		dimBtn.setAttribute('data-act', 'dim');
		dimBtn.setAttribute('aria-pressed', value.dim ? 'true' : 'false');
		if (value.dim) dimBtn.classList.add('is-active');
		tools.appendChild(dimBtn);
		normalToolCount += 1;
	}

	if (vis.auto) {
		const autoBtn = nrIconButton(
			doc,
			'book-open-check',
			value.autoMark ? nrT('topbar.autoOff') : nrT('topbar.autoOn'),
			'nr-tool'
		);
		autoBtn.setAttribute('data-act', 'auto');
		autoBtn.setAttribute('aria-pressed', value.autoMark ? 'true' : 'false');
		if (value.autoMark) autoBtn.classList.add('is-active');
		tools.appendChild(autoBtn);
		normalToolCount += 1;
	}

	if (vis.markrest) {
		const doneLabel = plugin.doneStatusLabel();
		const restBtn = nrIconButton(
			doc,
			'check-check',
			progress.unmarked > 0 ? nrT('topbar.markRest', { done: doneLabel }) : nrT('topbar.markRestEmpty'),
			'nr-tool'
		);
		restBtn.setAttribute('data-act', 'markrest');
		if (progress.unmarked === 0) {
			restBtn.classList.add('is-zero');
			restBtn.disabled = true;
		}
		tools.appendChild(restBtn);
		normalToolCount += 1;
	}

	if (vis.memo) {
		const memoBtn = nrIconButton(
			doc,
			'notebook-pen',
			memoText ? nrT('topbar.memoHasData') : nrT('topbar.memo'),
			'nr-tool'
		);
		memoBtn.setAttribute('data-act', 'memo');
		memoBtn.setAttribute('aria-haspopup', 'dialog');
		memoBtn.setAttribute('aria-expanded', memoOpen ? 'true' : 'false');
		if (memoOpen) memoBtn.classList.add('is-active');
		if (memoText) memoBtn.classList.add('nr-has-data');
		tools.appendChild(memoBtn);
		normalToolCount += 1;
	}

	if (vis.drawer) {
		const drawerBtn = nrIconButton(doc, 'panel-right', nrT('topbar.drawer'), 'nr-tool');
		drawerBtn.setAttribute('data-act', 'drawer');
		drawerBtn.setAttribute('aria-expanded', shell.drawerOpen ? 'true' : 'false');
		if (shell.drawerOpen) drawerBtn.classList.add('is-active');
		tools.appendChild(drawerBtn);
		normalToolCount += 1;
	}

	if (vis.clear) {
		if (normalToolCount > 0) {
			const clearDivider = doc.createElement('span');
			clearDivider.className = 'nr-topbar-divider';
			clearDivider.setAttribute('aria-hidden', 'true');
			tools.appendChild(clearDivider);
		}
		const clearBtn = nrIconButton(doc, 'trash-2', nrT('topbar.clear'), 'nr-tool nr-tool--danger');
		clearBtn.setAttribute('data-act', 'clear');
		tools.appendChild(clearBtn);
	}

	if (normalToolCount > 0 || vis.clear) {
		bar.appendChild(tools);
	}
	const topbarEmpty = bar.children.length === 0;
	if (shell.contentEl && shell.contentEl.classList) {
		shell.contentEl.classList.toggle('nr-topbar-empty', topbarEmpty);
	}
	const win = nrGetDomEnv(bar).win;
	if (win && typeof win.requestAnimationFrame === 'function') {
		win.requestAnimationFrame(() => nrSyncTopbarOverflow(bar));
	} else {
		nrSyncTopbarOverflow(bar);
	}
}

/* --------------------------------------------------------------------------
 * 抽屉
 * -------------------------------------------------------------------------- */

function nrSyncDrawerBottomInset(shell) {
	if (!shell || !shell.drawer || !shell.drawer.style || typeof shell.drawer.style.setProperty !== 'function') {
		return 0;
	}
	const isMobile = !!(nrObsidian && nrObsidian.Platform && nrObsidian.Platform.isMobile);
	if (!shell.drawerOpen || isMobile || !shell.drawer.isConnected) {
		shell.drawer.style.setProperty('--nr-drawer-bottom-inset', '0px');
		return 0;
	}
	const env = nrGetDomEnv(shell.drawer);
	const doc = env && env.doc;
	if (!doc || typeof shell.drawer.getBoundingClientRect !== 'function') {
		shell.drawer.style.setProperty('--nr-drawer-bottom-inset', '0px');
		return 0;
	}
	const inset = nrMeasureStatusBarOverlap(doc, shell.drawer.getBoundingClientRect(), 72);
	shell.drawer.style.setProperty('--nr-drawer-bottom-inset', `${inset}px`);
	return inset;
}

function nrScheduleDrawerInsetSync(shell) {
	if (!shell || !shell.drawer) return;
	const env = nrGetDomEnv(shell.drawer);
	const win = env && env.win;
	if (win && typeof win.requestAnimationFrame === 'function') {
		win.requestAnimationFrame(() => nrSyncDrawerBottomInset(shell));
	} else {
		nrSyncDrawerBottomInset(shell);
	}
}

function nrToggleDrawer(plugin, view, force) {
	const shell = view.__nrShell;
	if (!shell) return;
	const next = typeof force === 'boolean' ? force : !shell.drawerOpen;
	shell.drawerOpen = next;
	shell.contentEl.classList.toggle('nr-drawer-open', next);
	const btn = shell.topbar.querySelector('[data-act="drawer"]');
	if (btn) {
		btn.classList.toggle('is-active', next);
		btn.setAttribute('aria-expanded', next ? 'true' : 'false');
	}
	if (next) {
		shell.drawerSig = '';
		nrRefreshDrawer(plugin, view);
		nrScheduleDrawerInsetSync(shell);
	} else {
		if (nrIsExportPopoverOpenFor(view)) nrCloseExportPopover();
		nrSyncDrawerBottomInset(shell);
		nrUnloadRenderComponent(shell.renderComp);
		shell.renderComp = null;
	}
}

/** 汇总待处理项（只取「最外层」未处理节点，避免父项已列又列满屏子项） */
function nrCollectTodoItems(value) {
	const items = [];
	const listed = new Map();

	const hasOpenNote = (i) => {
		const mark = value.explicitMap.get(i);
		return !!(mark && String(mark.note || '').trim() && !mark.resolved);
	};

	const isActionable = (i) => {
		const eff = value.effective[i];
		if (eff.statusId && !nrIsDoneStatus(value.statuses, eff.statusId)) return true;
		return hasOpenNote(i);
	};

	const hasSameStatusAncestor = (i, statusId) => {
		let p = value.nodes[i].parentIndex;
		let guard = 0;
		while (p !== null && p !== undefined && guard++ < 5000) {
			if (listed.has(p) && listed.get(p) === statusId) return true;
			p = value.nodes[p].parentIndex;
		}
		return false;
	};

	for (let i = 0; i < value.nodes.length; i++) {
		if (!isActionable(i)) continue;
		const eff = value.effective[i];
		const statusId = eff && eff.statusId ? eff.statusId : '';
		if (!hasOpenNote(i) && hasSameStatusAncestor(i, statusId)) continue;
		listed.set(i, statusId);
		items.push({ kind: 'block', id: null, nodeIndex: i, startLine: value.nodes[i].startLine });
	}

	// 纯视觉标记（高亮/下划线/删除线/加粗）不进待办队列，只在「全部记录」里展示
	for (const mark of value.inlineMarks) {
		if (!nrInlineIsPending(mark)) continue;
		items.push({ kind: 'inline', id: mark.id, nodeIndex: -1, startLine: mark.startLine || 0 });
	}

	// 原文已改（失去锚点）但仍有未解决文字备注的段落记录也计入待处理
	for (const mark of value.marks || []) {
		if (mark._nodeIndex >= 0) continue;
		if (!String(mark.note || '').trim() || mark.resolved) continue;
		items.push({ kind: 'orphan-block', id: mark.id, nodeIndex: -1, startLine: mark.startLine || 0 });
	}

	items.sort((a, b) => a.startLine - b.startLine);
	return items;
}

/** 汇总所有带文字内容的批注/备注（含已解决与原文已改）；可选按 'open' | 'resolved' 过滤 */
function nrCollectCommentItems(value, filter) {
	const items = [];
	for (const mark of value.marks || []) {
		if (!String(mark.note || '').trim()) continue;
		items.push({
			kind: mark._nodeIndex < 0 ? 'orphan-block' : 'block',
			id: mark.id,
			nodeIndex: mark._nodeIndex,
			startLine: mark.startLine || 0,
			resolved: mark.resolved === true,
		});
	}
	for (const mark of value.inlineMarks || []) {
		if (!String(mark.comment || '').trim()) continue;
		items.push({
			kind: mark.isOrphaned ? 'orphan-inline' : 'inline',
			id: mark.id,
			nodeIndex: -1,
			startLine: mark.startLine || 0,
			resolved: mark.resolved === true,
		});
	}
	items.sort((a, b) => a.startLine - b.startLine);
	if (filter === 'open') return items.filter((x) => !x.resolved);
	if (filter === 'resolved') return items.filter((x) => x.resolved);
	return items;
}

function nrCollectAllItems(value) {
	const items = [];
	for (const mark of value.marks) {
		if (mark._nodeIndex < 0) {
			items.push({ kind: 'orphan-block', id: mark.id, nodeIndex: -1, startLine: mark.startLine || 0 });
		} else {
			items.push({ kind: 'block', id: mark.id, nodeIndex: mark._nodeIndex, startLine: mark.startLine || 0 });
		}
	}
	for (const mark of value.inlineMarks) {
		items.push({
			kind: mark.isOrphaned ? 'orphan-inline' : 'inline',
			id: mark.id,
			nodeIndex: -1,
			startLine: mark.startLine || 0,
		});
	}
	items.sort((a, b) => a.startLine - b.startLine);
	return items;
}

function nrCardFor(plugin, view, value, item) {
	const shell = view.__nrShell;
	const { doc } = nrGetDomEnv(shell.drawer);
	const card = doc.createElement('div');
	card.className = 'nr-card';
	card.setAttribute('role', 'article');
	card.setAttribute('data-kind', item.kind === 'orphan-block' ? 'block' : item.kind === 'orphan-inline' ? 'inline' : item.kind);

	let node = null;
	let mark = null;
	let inline = null;

	if (item.kind === 'block' && item.nodeIndex >= 0) {
		node = value.nodes[item.nodeIndex];
		mark = value.explicitMap.get(item.nodeIndex) || null;
		card.setAttribute('data-id', mark ? mark.id : `node_${item.nodeIndex}`);
	} else if (item.kind === 'inline' || item.kind === 'orphan-inline') {
		inline = value.inlineMarks.find((m) => m.id === item.id) || null;
		card.setAttribute('data-id', item.id);
	} else if (item.kind === 'orphan-block') {
		mark = value.marks.find((m) => m.id === item.id) || null;
		card.setAttribute('data-id', item.id);
		card.classList.add('is-orphan');
	}
	if (item.kind === 'orphan-inline') card.classList.add('is-orphan');

	const main = doc.createElement('div');
	main.className = 'nr-card-main';
	main.setAttribute('role', 'button');
	main.setAttribute('tabindex', '0');

	const head = doc.createElement('div');
	head.className = 'nr-card-head';
	const path = doc.createElement('span');
	path.className = 'nr-card-path';
	const pathParts = (node ? node.headingPath : inline ? inline.headingPath : mark ? mark.headingPath : []) || [];
	path.textContent = pathParts.length ? pathParts.slice(-2).join(' › ') : nrT('common.noSection');
	head.appendChild(path);

	const lineTag = doc.createElement('span');
	lineTag.className = 'nr-card-line';
	lineTag.textContent = node ? `L${node.startLine + 1}` : mark ? `L${(mark.startLine || 0) + 1}` : `L${(inline && inline.startLine ? inline.startLine : 0) + 1}`;
	head.appendChild(lineTag);
	main.appendChild(head);

	const badgeRow = doc.createElement('div');
	badgeRow.className = 'nr-card-badges';
	if (node) {
		const eff = value.effective[item.nodeIndex];
		const status = nrStatusById(value.statuses, eff.statusId);
		if (status) {
			const badge = doc.createElement('span');
			badge.className = 'nr-badge';
			badge.style.setProperty('--nr-color', status.color);
			const dot = doc.createElement('span');
			dot.className = 'nr-badge-dot';
			dot.setAttribute('aria-hidden', 'true');
			badge.appendChild(dot);
			const badgeText = doc.createElement('span');
			badgeText.textContent = status.label;
			badge.appendChild(badgeText);
			badgeRow.appendChild(badge);
		}
		if (eff.source === 'inherited') {
			const inh = doc.createElement('span');
			inh.className = 'nr-badge nr-badge--ghost';
			inh.textContent = nrT('drawer.inherited');
			badgeRow.appendChild(inh);
		}
		if (mark && String(mark.note || '').trim() && mark.resolved) {
			const done = doc.createElement('span');
			done.className = 'nr-badge nr-badge--success';
			done.textContent = nrT('inline.resolvedBadge');
			badgeRow.appendChild(done);
		}
	}
	if (inline) {
		const styleLabel = nrInlineStyleLabel(nrInlineStylesOf(inline)) || nrT('drawer.commentOnly');
		const badge = doc.createElement('span');
		badge.className = 'nr-badge nr-badge--inline';
		badge.style.setProperty('--nr-color', inline.color || '#f59e0b');
		const dot = doc.createElement('span');
		dot.className = 'nr-badge-dot';
		dot.setAttribute('aria-hidden', 'true');
		badge.appendChild(dot);
		const badgeText = doc.createElement('span');
		badgeText.textContent = styleLabel;
		badge.appendChild(badgeText);
		badgeRow.appendChild(badge);
		if (inline.resolved) {
			const ok = doc.createElement('span');
			ok.className = 'nr-badge nr-badge--success';
			ok.textContent = nrT('inline.resolvedBadge');
			badgeRow.appendChild(ok);
		}
	}
	if (item.kind === 'orphan-block' || item.kind === 'orphan-inline') {
		const orphan = doc.createElement('span');
		orphan.className = 'nr-badge nr-badge--warn';
		orphan.textContent = nrT('drawer.orphan');
		orphan.setAttribute('aria-label', nrT('drawer.orphanTip'));
		badgeRow.appendChild(orphan);
	}
	if (badgeRow.childNodes.length) main.appendChild(badgeRow);

	const excerpt = doc.createElement('div');
	excerpt.className = 'nr-card-excerpt';
	const excerptText = node
		? nrTruncate(nrStripMarkdown(node.rawHeadLine) || node.rawHeadLine.trim(), 160)
		: inline
		? `「${nrTruncate(inline.selectedText, 120)}」`
		: mark
		? nrTruncate(mark.fingerprint || mark.note || '', 160)
		: '';
	excerpt.textContent = excerptText;
	main.appendChild(excerpt);

	const noteText = inline ? inline.comment : mark ? mark.note : '';
	if (noteText) {
		const noteEl = doc.createElement('div');
		noteEl.className = 'nr-card-note';
		main.appendChild(noteEl);
		nrRenderMarkdown(plugin, noteEl, noteText, plugin.currentSourcePath(view), shell.renderComp);
	}
	card.appendChild(main);

	const actions = doc.createElement('div');
	actions.className = 'nr-card-actions';

	if (!(item.kind === 'orphan-block' || item.kind === 'orphan-inline')) {
		const isResolved =
			item.kind === 'inline'
				? !!(inline && inline.resolved)
				: shell && shell.tab === 'comments'
				? !!(mark && mark.resolved)
				: nrIsBlockActionResolved(value, item.nodeIndex, mark);
		const resolve = nrMakeIconLabelBtn(
			doc,
			isResolved ? 'undo-2' : 'check',
			isResolved ? nrT('inline.markUnresolved') : nrT('inline.markResolved'),
			`nr-card-btn${isResolved ? ' is-resolved' : ' nr-card-btn--resolve'}`
		);
		resolve.setAttribute('data-act', 'resolve');
		resolve.setAttribute('data-resolved', isResolved ? '1' : '0');
		actions.appendChild(resolve);
	}

	const edit = nrMakeIconLabelBtn(doc, 'pencil', nrT('common.edit'), 'nr-card-btn');
	edit.setAttribute('data-act', 'edit');
	actions.appendChild(edit);

	const del = doc.createElement('button');
	del.className = 'nr-card-btn nr-card-btn--icon nr-card-btn--danger';
	del.type = 'button';
	del.setAttribute('data-act', 'delete');
	const delLabel = nrT('common.delete');
	del.setAttribute('aria-label', delLabel);
	nrMountIcon(del, 'trash-2', '');
	actions.appendChild(del);

	card.appendChild(actions);
	return card;
}

function nrRefreshDrawer(plugin, view) {
	const shell = view.__nrShell;
	if (!shell || !shell.drawerOpen) return;
	const value = nrViewState(view);
	if (!value) return;
	const { doc } = nrGetDomEnv(shell.drawer);

	const commentFilter =
		shell.commentFilter === 'open' || shell.commentFilter === 'resolved' ? shell.commentFilter : 'all';
	const allComments = nrCollectCommentItems(value);
	const openComments = allComments.filter((x) => !x.resolved);
	const resolvedComments = allComments.filter((x) => x.resolved);
	const items =
		shell.tab === 'all'
			? nrCollectAllItems(value)
			: shell.tab === 'comments'
			? commentFilter === 'open'
				? openComments
				: commentFilter === 'resolved'
				? resolvedComments
				: allComments
			: nrCollectTodoItems(value);
	const memoText = String(value.noteMemo || '').trim();
	const hasMemo = !!memoText;
	const exportCfg = nrGetExportOptions(plugin);
	// 用内容签名（含状态配置 + 全部标记属性）代替自增 rev：
	// 在无关段落打字时不再销毁并重绘抽屉 DOM 与 Markdown 预览。
	const exportSig = [
		exportCfg.includeMemo ? 1 : 0,
		exportCfg.includeComments ? 1 : 0,
		exportCfg.includeAiPrompt ? 1 : 0,
		(exportCfg.includeStatusIds || []).slice().sort().join(','),
	].join(':');
	const markSig = nrMarkSignature(value.marks, value.inlineMarks);
	const sig = `${nrGetLocale()}|${shell.tab}|${commentFilter}|${value.statusSig || ''}|${markSig}|${items.length}|${nrPathHashHex(memoText)}|${exportSig}`;
	if (shell.drawerSig === sig) return;
	shell.drawerSig = sig;

	const drawer = shell.drawerInner || shell.drawer;
	const prevList = drawer.querySelector('.nr-drawer-list');
	const prevScroll = prevList ? prevList.scrollTop : 0;
	nrUnloadRenderComponent(shell.renderComp);
	shell.renderComp = nrCreateRenderComponent();
	drawer.textContent = '';

	const head = doc.createElement('div');
	head.className = 'nr-drawer-head';
	const title = doc.createElement('span');
	title.className = 'nr-drawer-title';
	title.textContent = nrT('drawer.title');
	head.appendChild(title);
	const closeBtn = nrIconButton(doc, 'x', nrT('drawer.close'), 'nr-drawer-close');
	closeBtn.setAttribute('data-act', 'close');
	head.appendChild(closeBtn);
	drawer.appendChild(head);

	const tabs = doc.createElement('div');
	tabs.className = 'nr-drawer-tabs';
	tabs.setAttribute('role', 'tablist');
	const todoCount = nrCollectTodoItems(value).length;
	const commentCount = allComments.length;
	const tabIds = {};
	const mkTab = (id, label) => {
		const btn = doc.createElement('button');
		const tabId = nrUid('nr_tab');
		tabIds[id] = tabId;
		btn.id = tabId;
		btn.className = 'nr-drawer-tab';
		btn.type = 'button';
		btn.setAttribute('role', 'tab');
		btn.setAttribute('aria-selected', shell.tab === id ? 'true' : 'false');
		btn.setAttribute('data-act', 'tab');
		btn.setAttribute('data-tab', id);
		if (shell.tab === id) btn.classList.add('is-active');
		btn.textContent = label;
		return btn;
	};
	tabs.appendChild(mkTab('todo', nrT('drawer.tabTodo', { count: todoCount })));
	tabs.appendChild(mkTab('comments', nrT('drawer.tabComments', { count: commentCount })));
	tabs.appendChild(mkTab('all', nrT('drawer.tabAll')));
	drawer.appendChild(tabs);

	if (shell.tab === 'comments') {
		const openCount = openComments.length;
		const resolvedCount = resolvedComments.length;
		const sub = doc.createElement('div');
		sub.className = 'nr-drawer-subfilters';
		sub.setAttribute('role', 'group');
		sub.setAttribute('aria-labelledby', tabIds.comments);
		const mkSub = (id, label) => {
			const btn = doc.createElement('button');
			btn.className = 'nr-drawer-subfilter';
			btn.type = 'button';
			btn.setAttribute('data-act', 'comment-filter');
			btn.setAttribute('data-filter', id);
			btn.setAttribute('aria-pressed', commentFilter === id ? 'true' : 'false');
			if (commentFilter === id) btn.classList.add('is-active');
			btn.textContent = label;
			return btn;
		};
		sub.appendChild(mkSub('all', nrT('drawer.filterAll', { count: allComments.length })));
		sub.appendChild(mkSub('open', nrT('drawer.filterOpen', { count: openCount })));
		sub.appendChild(mkSub('resolved', nrT('drawer.filterResolved', { count: resolvedCount })));
		drawer.appendChild(sub);
	}

	const list = doc.createElement('div');
	list.className = 'nr-drawer-list';
	list.setAttribute('role', 'tabpanel');
	list.setAttribute('aria-labelledby', tabIds[shell.tab] || tabIds.todo);
	if (hasMemo) {
		const memoCard = doc.createElement('div');
		memoCard.className = 'nr-memo-card';
		memoCard.setAttribute('role', 'button');
		memoCard.setAttribute('tabindex', '0');
		memoCard.setAttribute('data-act', 'open-memo');

		const memoHead = doc.createElement('div');
		memoHead.className = 'nr-memo-card-head';
		const memoIco = doc.createElement('span');
		memoIco.className = 'nr-memo-card-ico';
		nrMountIcon(memoIco, 'notebook-pen', '');
		memoHead.appendChild(memoIco);
		const memoTitle = doc.createElement('span');
		const memoTitleId = nrUid('nr_memo_card_title');
		memoTitle.id = memoTitleId;
		memoTitle.className = 'nr-memo-card-title';
		memoTitle.textContent = nrT('memo.title');
		memoHead.appendChild(memoTitle);
		memoCard.setAttribute('aria-labelledby', memoTitleId);
		const editIco = doc.createElement('span');
		editIco.className = 'nr-memo-card-edit';
		editIco.setAttribute('aria-label', nrT('memo.editHint'));
		nrMountIcon(editIco, 'pencil', '');
		memoHead.appendChild(editIco);
		memoCard.appendChild(memoHead);

		const memoBody = doc.createElement('div');
		memoBody.className = 'nr-memo-card-body markdown-rendered';
		memoCard.appendChild(memoBody);
		nrRenderMarkdown(plugin, memoBody, memoText, plugin.currentSourcePath(view), shell.renderComp);
		list.appendChild(memoCard);
	}
	if (!items.length && !(shell.tab === 'all' && hasMemo)) {
		const empty = doc.createElement('div');
		empty.className = 'nr-drawer-empty';
		empty.textContent =
			shell.tab === 'all'
				? nrT('drawer.emptyAll')
				: shell.tab === 'comments'
				? commentFilter === 'open'
					? nrT('drawer.emptyCommentsOpen')
					: commentFilter === 'resolved'
					? nrT('drawer.emptyCommentsResolved')
					: nrT('drawer.emptyComments')
				: nrT('drawer.emptyTodo');
		list.appendChild(empty);
	} else {
		for (const item of items) list.appendChild(nrCardFor(plugin, view, value, item));
	}
	drawer.appendChild(list);
	list.scrollTop = prevScroll;

	const foot = doc.createElement('div');
	foot.className = 'nr-drawer-foot';
	const split = doc.createElement('div');
	split.className = 'nr-export-split';

	const copyBtn = nrMakeIconLabelBtn(
		doc,
		exportCfg.includeAiPrompt ? 'sparkles' : 'clipboard-copy',
		nrT('drawer.copyExport'),
		'nr-btn nr-btn--ghost nr-export-main'
	);
	const copyTip = nrFormatExportTooltip(plugin);
	copyBtn.setAttribute('data-act', 'copy-export');
	copyBtn.setAttribute('aria-label', copyTip);
	split.appendChild(copyBtn);

	const menuOpen = nrIsExportPopoverOpenFor(view);
	const caretBtn = doc.createElement('button');
	caretBtn.className = `nr-btn nr-btn--ghost nr-export-caret${menuOpen ? ' is-active' : ''}`;
	caretBtn.type = 'button';
	caretBtn.setAttribute('data-act', 'export-menu');
	caretBtn.setAttribute('aria-haspopup', 'dialog');
	caretBtn.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
	const menuLabel = nrT('drawer.exportOptions');
	caretBtn.setAttribute('aria-label', menuLabel);
	nrMountIcon(caretBtn, 'chevron-up', '▾');
	split.appendChild(caretBtn);

	foot.appendChild(split);
	drawer.appendChild(foot);
}

/** 编辑器区域是否过窄（用于切换覆盖式抽屉） */
function isNarrowContent(contentEl) {
	try {
		const width = contentEl.clientWidth || 0;
		return width > 0 && width < 640;
	} catch (e) {
		return false;
	}
}

/* --------------------------------------------------------------------------
 * 抽屉宽度拖拽
 * -------------------------------------------------------------------------- */

function nrStartDrawerResize(plugin, view, ev, resizer) {
	const shell = view && view.__nrShell;
	if (!shell || !shell.drawer) return;
	if (ev.button !== undefined && ev.button !== 0) return;
	ev.preventDefault();

	const { doc } = nrGetDomEnv(resizer);
	const contentRect = shell.contentEl.getBoundingClientRect();
	const drawerRect = shell.drawer.getBoundingClientRect();
	const startX = ev.clientX;
	const startWidth = drawerRect.width || plugin.settings.drawerWidth || 250;
	const maxWidth = Math.max(180, Math.min(520, contentRect.width * 0.6));

	shell.drawer.classList.add('is-resizing');
	doc.body.classList.add('nr-resizing-drawer');

	try {
		resizer.setPointerCapture(ev.pointerId);
	} catch (e) {
		/* 某些窗口实现不支持 pointer capture，退回普通监听 */
	}

	const onMove = (e) => {
		const delta = startX - e.clientX;
		const width = nrClamp(startWidth + delta, 180, maxWidth);
		shell.contentEl.style.setProperty('--nr-drawer-width', `${Math.round(width)}px`);
		nrSyncDrawerBottomInset(shell);
	};

	let finished = false;
	const onUp = async () => {
		if (finished) return;
		finished = true;
		doc.removeEventListener('pointermove', onMove);
		doc.removeEventListener('pointerup', onUp);
		doc.removeEventListener('pointercancel', onUp);
		doc.body.classList.remove('nr-resizing-drawer');
		if (shell.drawer) shell.drawer.classList.remove('is-resizing');
		try {
			resizer.releasePointerCapture(ev.pointerId);
		} catch (e) {
			/* 忽略 */
		}
		nrSyncDrawerBottomInset(shell);
		const raw = parseInt(shell.contentEl.style.getPropertyValue('--nr-drawer-width'), 10);
		const width = Number.isFinite(raw) ? nrClamp(raw, 180, 520) : plugin.settings.drawerWidth;
		if (width !== plugin.settings.drawerWidth) {
			plugin.settings.drawerWidth = width;
			await plugin.saveSettings();
		}
	};

	doc.addEventListener('pointermove', onMove);
	doc.addEventListener('pointerup', onUp);
	doc.addEventListener('pointercancel', onUp);
}

/* --------------------------------------------------------------------------
 * 顶栏筛选跳转
 * -------------------------------------------------------------------------- */

function nrHandleTopbarFilter(plugin, view, filter, btn) {
	if (filter === 'unmarked') {
		plugin.jumpToNextUnreviewed(view, btn);
		return;
	}
	// 其余胶囊统一直接跳转到下一处对应状态/批注，不自动展开汇总抽屉
	plugin.jumpToNextOfKind(view, filter);
}

/* --------------------------------------------------------------------------
 * 刷新入口
 * -------------------------------------------------------------------------- */

function nrRefreshViewShell(plugin, view) {
	if (!view || !view.contentEl) return;
	const shell = nrEnsureViewShell(plugin, view);
	if (!shell) return;

	const value = nrViewState(view);
	const enabled = !!(value && value.enabled && nrViewIsSource(view));

	shell.contentEl.classList.toggle('nr-shell-on', enabled);
	if (!enabled) {
		if (!nrViewIsSource(view) && view.file && nrIsMemoPopoverOpenFor(view.file.path)) nrCloseActivePopover();
		if (nrIsExportPopoverOpenFor(view)) nrCloseExportPopover();
		shell.contentEl.classList.remove('nr-drawer-open');
		shell.contentEl.classList.remove('nr-topbar-empty');
		shell.topSig = '';
		shell.drawerSig = '';
		if (shell.drawerOpen) {
			shell.drawerOpen = false;
		}
		nrSyncDrawerBottomInset(shell);
		nrUnloadRenderComponent(shell.renderComp);
		shell.renderComp = null;
		return;
	}
	shell.contentEl.style.setProperty('--nr-drawer-width', `${plugin.settings.drawerWidth || 250}px`);
	// 窄屏 / 移动端：抽屉改为覆盖式侧滑层，不再挤压正文
	const narrow = isNarrowContent(shell.contentEl) || (nrObsidian.Platform && nrObsidian.Platform.isMobile);
	shell.contentEl.classList.toggle('nr-drawer-overlay', !!narrow);
	nrRefreshTopbar(plugin, view, value);
	if (shell.drawerOpen) {
		shell.contentEl.classList.add('nr-drawer-open');
		nrRefreshDrawer(plugin, view);
		nrScheduleDrawerInsetSync(shell);
	} else {
		nrSyncDrawerBottomInset(shell);
	}
}

/* --------------------------------------------------------------------------
 * 一键清除
 * -------------------------------------------------------------------------- */

let nrActiveClearDialog = null;

function nrCloseClearDialog() {
	if (nrActiveClearDialog) {
		const d = nrActiveClearDialog;
		nrActiveClearDialog = null;
		d.close();
	}
}

function nrOpenClearDialog(plugin, view, anchorEl) {
	nrCloseActivePopover();
	nrCloseClearDialog();
	const value = nrViewState(view);
	if (!value) return;
	const expectedPath = view.file ? view.file.path : '';
	const { doc, win } = nrGetDomEnv(anchorEl || view.contentEl);
	const prevFocus = doc && doc.activeElement ? doc.activeElement : null;

	const counts = value.progress.counts || {};
	const inlineCount = value.inlineMarks.length;
	const memoLen = String(value.noteMemo || '').trim().length;
	const risky = nrCollectTodoItems(value).length + (memoLen > 0 ? 1 : 0);

	const el = doc.createElement('div');
	el.className = 'nr-dialog';
	el.setAttribute('role', 'dialog');
	el.setAttribute('aria-modal', 'true');
	const titleId = nrUid('nr_clear_title');
	el.setAttribute('aria-labelledby', titleId);

	const title = doc.createElement('div');
	title.className = 'nr-dialog-title';
	title.id = titleId;
	title.textContent = nrT('dialog.clearTitle');
	el.appendChild(title);

	if (risky > 0) {
		const warn = doc.createElement('div');
		warn.className = 'nr-dialog-warn';
		warn.textContent = nrT('dialog.clearWarn', { count: risky });
		el.appendChild(warn);
	}

	const stats = doc.createElement('div');
	stats.className = 'nr-dialog-stats';
	const parts = value.statuses.map((st) => nrT('dialog.clearStatItem', { label: st.label, count: counts[st.id] || 0 }));
	parts.push(nrT('dialog.clearStatInline', { count: inlineCount }));
	if (memoLen > 0) parts.push(nrT('dialog.clearStatMemo', { chars: memoLen }));
	stats.textContent = parts.join(' · ');
	el.appendChild(stats);

	const note = doc.createElement('div');
	note.className = 'nr-dialog-note';
	note.textContent = nrT('dialog.clearNote');
	el.appendChild(note);

	const actions = doc.createElement('div');
	actions.className = 'nr-dialog-actions';

	let unbind = null;
	let unbindFocusTrap = null;
	let closed = false;
	const close = (skipRestore) => {
		if (closed) return;
		closed = true;
		if (unbind) {
			const off = unbind;
			unbind = null;
			try {
				off();
			} catch (e) {
				/* 忽略 */
			}
		}
		if (unbindFocusTrap) {
			const offTrap = unbindFocusTrap;
			unbindFocusTrap = null;
			try {
				offTrap();
			} catch (e) {
				/* 忽略 */
			}
		}
		if (backdrop && backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
		if (el.parentNode) el.parentNode.removeChild(el);
		if (nrActiveClearDialog && nrActiveClearDialog.el === el) nrActiveClearDialog = null;
		try {
			if (!skipRestore && prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') {
				prevFocus.focus({ preventScroll: true });
			}
		} catch (e) {
			/* 忽略 */
		}
	};

	const allBtn = doc.createElement('button');
	allBtn.className = 'nr-btn nr-btn--danger nr-btn--wide';
	allBtn.type = 'button';
	allBtn.textContent = nrT('dialog.clearAll');
	allBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close();
		if (!view.file || view.file.path !== expectedPath) return;
		plugin.clearAll(view, 'all');
	});
	actions.appendChild(allBtn);

	const doneList = value.statuses.filter((s) => s.countsAsDone);
	const onlyDoneBtn = doc.createElement('button');
	onlyDoneBtn.className = 'nr-btn nr-btn--ghost nr-btn--wide';
	onlyDoneBtn.type = 'button';
	onlyDoneBtn.textContent =
		doneList.length === 1
			? nrT('dialog.clearDoneOnly', { done: doneList[0].label })
			: nrT('dialog.clearDoneOnlyMulti');
	onlyDoneBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close();
		if (!view.file || view.file.path !== expectedPath) return;
		plugin.clearAll(view, 'confirmed');
	});
	actions.appendChild(onlyDoneBtn);

	const cancel = doc.createElement('button');
	cancel.className = 'nr-btn nr-btn--plain nr-btn--wide';
	cancel.type = 'button';
	cancel.textContent = nrT('common.cancel');
	cancel.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close();
	});
	actions.appendChild(cancel);

	el.appendChild(actions);
	const backdrop = doc.createElement('div');
	backdrop.className = 'nr-backdrop';
	backdrop.setAttribute('aria-hidden', 'true');
	backdrop.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close();
	});
	doc.body.appendChild(backdrop);
	doc.body.appendChild(el);

	const rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
	nrPlaceFloating(el, rect || { left: win.innerWidth / 2 - 160, right: win.innerWidth / 2 + 160, top: 80, bottom: 80, width: 320, height: 0 }, doc, win, {
		prefer: 'below',
		gap: 8,
		align: 'end',
		naturalWidth: false,
	});

	unbind = nrBindDismiss(doc, el, (source) => close(source === 'outside'));
	unbindFocusTrap = nrBindFocusTrap(el);
	try {
		if (typeof cancel.focus === 'function') cancel.focus();
	} catch (e) {
		/* 忽略 */
	}
	nrActiveClearDialog = { el, close };
	return el;
}

/* --------------------------------------------------------------------------
 * 统一导出：分段按钮 + 选项浮层 + Markdown 组装
 * -------------------------------------------------------------------------- */

let nrActiveExportPopover = null;

function nrCloseExportPopover() {
	if (nrActiveExportPopover) {
		const p = nrActiveExportPopover;
		nrActiveExportPopover = null;
		p.close();
	}
}

function nrIsExportPopoverOpenFor(view) {
	return !!(nrActiveExportPopover && nrActiveExportPopover.view === view);
}

function nrGetExportOptions(plugin, opts) {
	const s = (plugin && plugin.settings) || {};
	const raw =
		s.exportOptions && typeof s.exportOptions === 'object'
			? s.exportOptions
			: s.aiExport && typeof s.aiExport === 'object'
			? s.aiExport
			: {};
	const statuses =
		Array.isArray(s.statuses) && s.statuses.length ? s.statuses : NR_DEFAULT_STATUSES;
	const validStatusIds = new Set(statuses.map((st) => st && st.id).filter(Boolean));
	const cfg = {
		includeMemo: raw.includeMemo !== false,
		includeComments: raw.includeComments !== false,
		includeStatusIds: Array.isArray(raw.includeStatusIds)
			? raw.includeStatusIds.filter((x) => typeof x === 'string' && x && validStatusIds.has(x))
			: [],
		includeAiPrompt: raw.includeAiPrompt !== false,
	};
	if (opts && typeof opts.forAi === 'boolean') cfg.includeAiPrompt = opts.forAi;
	return cfg;
}

function nrEnsureExportOptions(plugin) {
	if (!plugin.settings) plugin.settings = {};
	if (!plugin.settings.exportOptions || typeof plugin.settings.exportOptions !== 'object') {
		plugin.settings.exportOptions = nrGetExportOptions(plugin);
	}
	const cfg = plugin.settings.exportOptions;
	if (typeof cfg.includeMemo !== 'boolean') cfg.includeMemo = true;
	if (typeof cfg.includeComments !== 'boolean') cfg.includeComments = true;
	if (!Array.isArray(cfg.includeStatusIds)) cfg.includeStatusIds = [];
	if (typeof cfg.includeAiPrompt !== 'boolean') cfg.includeAiPrompt = true;
	return cfg;
}

function nrHasAnyExportContent(cfg) {
	if (!cfg) return false;
	if (cfg.includeMemo !== false) return true;
	if (cfg.includeComments !== false) return true;
	return Array.isArray(cfg.includeStatusIds) && cfg.includeStatusIds.length > 0;
}

function nrFormatExportTooltip(plugin) {
	const cfg = nrGetExportOptions(plugin);
	const parts = [];
	if (cfg.includeMemo !== false) parts.push(nrT('drawer.exportMemo'));
	if (cfg.includeComments !== false) parts.push(nrT('drawer.exportComments'));
	const statuses =
		(plugin && plugin.settings && Array.isArray(plugin.settings.statuses) && plugin.settings.statuses.length
			? plugin.settings.statuses
			: NR_DEFAULT_STATUSES) || [];
	for (const id of cfg.includeStatusIds || []) {
		const st = statuses.find((s) => s.id === id);
		parts.push(st ? st.label || st.id : id);
	}
	if (!parts.length) return nrT('drawer.copySummaryEmpty');
	const sep = nrGetLocale() === 'zh' ? '、' : ', ';
	const joined = parts.join(sep);
	const text = cfg.includeAiPrompt ? nrT('drawer.copySummaryWithPrompt', { items: joined }) : joined;
	return nrT('drawer.copySummaryPrefix', { items: text });
}

function nrSyncExportBtnState(plugin, view) {
	const shell = view && view.__nrShell;
	if (!shell || !shell.drawer) return;
	const drawer = shell.drawerInner || shell.drawer;
	if (!drawer || typeof drawer.querySelector !== 'function') return;
	const cfg = nrGetExportOptions(plugin);
	const mainBtn = drawer.querySelector('[data-act="copy-export"]');
	if (mainBtn) {
		const icoSlot = mainBtn.querySelector ? mainBtn.querySelector('.nr-btn-ico') : null;
		if (icoSlot) nrMountIcon(icoSlot, cfg.includeAiPrompt ? 'sparkles' : 'clipboard-copy', '');
		const tip = nrFormatExportTooltip(plugin);
		if (typeof mainBtn.setAttribute === 'function') mainBtn.setAttribute('aria-label', tip);
	}
	const caretBtn = drawer.querySelector('[data-act="export-menu"]');
	if (caretBtn) {
		const open = nrIsExportPopoverOpenFor(view);
		if (typeof caretBtn.setAttribute === 'function') {
			caretBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
		}
		if (caretBtn.classList && typeof caretBtn.classList.toggle === 'function') {
			caretBtn.classList.toggle('is-active', open);
		}
	}
}

function nrOpenExportOptionsPopover(plugin, view, anchorEl) {
	nrCloseExportPopover();
	if (!plugin || !view) return null;
	const env = nrGetDomEnv(anchorEl || view.contentEl);
	const doc = env.doc;
	const win = env.win;

	const el = doc.createElement('div');
	el.className = 'nr-popover nr-export-popover';
	el.setAttribute('role', 'dialog');
	el.setAttribute('aria-modal', 'true');
	const titleId = nrUid('nr_exp_title');
	el.setAttribute('aria-labelledby', titleId);

	const head = doc.createElement('div');
	head.className = 'nr-popover-head';
	const title = doc.createElement('span');
	title.className = 'nr-popover-title';
	title.id = titleId;
	title.textContent = nrT('drawer.exportOptions');
	head.appendChild(title);

	let unbind = null;
	let unbindFocusTrap = null;
	let disposed = false;
	const close = (restoreFocus) => {
		if (disposed) return;
		disposed = true;
		if (unbind) unbind();
		if (unbindFocusTrap) unbindFocusTrap();
		if (el.parentNode) el.parentNode.removeChild(el);
		if (nrActiveExportPopover && nrActiveExportPopover.el === el) nrActiveExportPopover = null;
		nrSyncExportBtnState(plugin, view);
		if (restoreFocus && anchorEl && anchorEl.isConnected && typeof anchorEl.focus === 'function') {
			try {
				anchorEl.focus({ preventScroll: true });
			} catch (e) {
				/* 忽略 */
			}
		}
	};

	const closeBtn = doc.createElement('button');
	closeBtn.className = 'nr-popover-x';
	closeBtn.type = 'button';
	closeBtn.setAttribute('aria-label', nrT('common.close'));
	nrMountIcon(closeBtn, 'x', '×');
	closeBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close(true);
	});
	head.appendChild(closeBtn);
	el.appendChild(head);

	const body = doc.createElement('div');
	body.className = 'nr-export-body';

	let copyNowBtn = null;
	const syncCopyNowState = () => {
		if (!copyNowBtn) return;
		const hasAny = nrHasAnyExportContent(nrGetExportOptions(plugin));
		copyNowBtn.disabled = !hasAny;
		if (typeof copyNowBtn.setAttribute === 'function') {
			copyNowBtn.setAttribute('aria-disabled', hasAny ? 'false' : 'true');
		}
	};

	const saveOpts = async () => {
		const shell = view.__nrShell;
		if (shell) shell.drawerSig = '';
		nrSyncExportBtnState(plugin, view);
		syncCopyNowState();
		if (typeof plugin.saveSettings === 'function') await plugin.saveSettings();
	};

	let firstInput = null;
	const addCheck = (labelText, checked, dotColor, onChange, parentEl) => {
		const row = doc.createElement('label');
		row.className = 'nr-export-check';
		const input = doc.createElement('input');
		input.type = 'checkbox';
		input.checked = !!checked;
		if (!firstInput) firstInput = input;
		input.addEventListener('change', async () => {
			await onChange(input.checked);
		});
		row.appendChild(input);
		if (dotColor) {
			const dot = doc.createElement('span');
			dot.className = 'nr-badge-dot';
			dot.style.setProperty('--nr-color', dotColor);
			dot.setAttribute('aria-hidden', 'true');
			row.appendChild(dot);
		}
		const txt = doc.createElement('span');
		txt.textContent = labelText;
		row.appendChild(txt);
		(parentEl || body).appendChild(row);
		return row;
	};

	const cfg = nrEnsureExportOptions(plugin);
	addCheck(nrT('drawer.exportMemo'), cfg.includeMemo !== false, null, async (on) => {
		nrEnsureExportOptions(plugin).includeMemo = on;
		await saveOpts();
	});
	addCheck(nrT('drawer.exportComments'), cfg.includeComments !== false, null, async (on) => {
		nrEnsureExportOptions(plugin).includeComments = on;
		await saveOpts();
	});

	const statuses =
		(plugin.settings && Array.isArray(plugin.settings.statuses) && plugin.settings.statuses.length
			? plugin.settings.statuses
			: NR_DEFAULT_STATUSES) || [];
	if (statuses.length) {
		const d1 = doc.createElement('div');
		d1.className = 'nr-export-divider';
		body.appendChild(d1);

		const sec = doc.createElement('div');
		sec.className = 'nr-export-section';
		sec.textContent = nrT('drawer.exportStatusesHeading');
		body.appendChild(sec);

		for (const status of statuses) {
			addCheck(
				status.label || status.id,
				cfg.includeStatusIds.includes(status.id),
				status.color,
				async (on) => {
					const optsObj = nrEnsureExportOptions(plugin);
					const next = new Set(optsObj.includeStatusIds);
					if (on) next.add(status.id);
					else next.delete(status.id);
					optsObj.includeStatusIds = Array.from(next);
					await saveOpts();
				}
			);
		}
	}

	const d2 = doc.createElement('div');
	d2.className = 'nr-export-divider';
	body.appendChild(d2);

	const promptRow = doc.createElement('div');
	promptRow.className = 'nr-export-prompt-row';
	addCheck(nrT('drawer.exportIncludeAiPrompt'), cfg.includeAiPrompt !== false, null, async (on) => {
		nrEnsureExportOptions(plugin).includeAiPrompt = on;
		await saveOpts();
	}, promptRow);

	const editPromptBtn = doc.createElement('button');
	editPromptBtn.className = 'nr-export-edit-btn';
	editPromptBtn.type = 'button';
	const editPromptLabel = nrT('drawer.exportEditPrompt');
	editPromptBtn.setAttribute('aria-label', editPromptLabel);
	nrMountIcon(editPromptBtn, 'pencil', '');
	editPromptBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close();
		const setting = plugin && plugin.app && plugin.app.setting;
		if (setting && typeof setting.open === 'function') {
			plugin._focusAiPromptOnOpen = true;
			setting.open();
			const tabId = (plugin.manifest && plugin.manifest.id) || NR_ID;
			if (typeof setting.openTabById === 'function') setting.openTabById(tabId);
		}
	});
	promptRow.appendChild(editPromptBtn);
	body.appendChild(promptRow);
	const hint = doc.createElement('div');
	hint.className = 'nr-export-hint';
	hint.textContent = nrT('drawer.exportPromptHint');
	body.appendChild(hint);

	el.appendChild(body);

	const foot = doc.createElement('div');
	foot.className = 'nr-export-pop-foot';
	copyNowBtn = nrMakeIconLabelBtn(
		doc,
		'clipboard-copy',
		nrT('drawer.exportCopyNow'),
		'nr-btn nr-btn--primary nr-btn--wide'
	);
	copyNowBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		if (copyNowBtn.disabled) return;
		nrCopyPendingList(plugin, view);
		close(true);
	});
	syncCopyNowState();
	foot.appendChild(copyNowBtn);
	el.appendChild(foot);

	doc.body.appendChild(el);
	const rect = anchorEl && anchorEl.isConnected && typeof anchorEl.getBoundingClientRect === 'function'
		? anchorEl.getBoundingClientRect()
		: { left: (win.innerWidth || 1024) - 240, right: (win.innerWidth || 1024) - 16, top: (win.innerHeight || 768) - 44, bottom: (win.innerHeight || 768) - 16, width: 224, height: 28 };
	nrPlaceFloating(el, rect, doc, win, { prefer: 'above', gap: 6, align: 'end', naturalWidth: false });

	let dismissOff = false;
	const onOutsidePointerDown = (ev) => {
		if (dismissOff || disposed) return;
		const t = ev && ev.target;
		if (el && typeof el.contains === 'function' && el.contains(t)) return;
		if (anchorEl && typeof anchorEl.contains === 'function' && anchorEl.contains(t)) return;
		close(false);
	};
	const onDismissKeyDown = (ev) => {
		if (dismissOff || disposed) return;
		if (ev.isComposing || ev.keyCode === 229) return;
		if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			close(true);
		}
	};
	doc.addEventListener('pointerdown', onOutsidePointerDown, true);
	doc.addEventListener('keydown', onDismissKeyDown, true);
	unbind = () => {
		if (dismissOff) return;
		dismissOff = true;
		doc.removeEventListener('pointerdown', onOutsidePointerDown, true);
		doc.removeEventListener('keydown', onDismissKeyDown, true);
	};
	unbindFocusTrap = nrBindFocusTrap(el);
	nrActiveExportPopover = { el, view, close };
	nrSyncExportBtnState(plugin, view);
	if (firstInput && typeof firstInput.focus === 'function') {
		const focusFirst = () => {
			if (disposed) return;
			try {
				firstInput.focus();
			} catch (e) {
				/* 忽略 */
			}
		};
		if (win && typeof win.setTimeout === 'function') win.setTimeout(focusFirst, 0);
		else focusFirst();
	}
	return { el, close };
}

function nrToggleExportOptionsPopover(plugin, view, anchorEl) {
	if (nrIsExportPopoverOpenFor(view)) {
		nrCloseExportPopover();
		return;
	}
	nrOpenExportOptionsPopover(plugin, view, anchorEl);
}

function nrCollectExportData(plugin, value, cfg) {
	const opts = cfg || nrGetExportOptions(plugin);
	const includeMemo = opts.includeMemo !== false;
	const includeComments = opts.includeComments !== false;
	const statusSet = new Set(Array.isArray(opts.includeStatusIds) ? opts.includeStatusIds : []);
	const memo = includeMemo ? String(value.noteMemo || '').trim() : '';
	const items = [];
	const seenBlock = new Set();

	// 1) 按勾选的状态收集段落（支持全部状态，含「确认」与自定义状态）。
	//    若父节点已被列入且状态相同，折叠继承它的子孙节点，避免导出刷屏；
	//    若子节点被单独覆盖为另一个勾选状态，仍会单独列出。
	if (statusSet.size > 0 && Array.isArray(value.nodes)) {
		const listedByStatus = new Map();
		const hasSameStatusAncestor = (i, statusId) => {
			let p = value.nodes[i].parentIndex;
			let guard = 0;
			while (p !== null && p !== undefined && guard++ < 5000) {
				if (listedByStatus.get(p) === statusId) return true;
				p = value.nodes[p].parentIndex;
			}
			return false;
		};
		for (let i = 0; i < value.nodes.length; i++) {
			const eff = value.effective && value.effective[i];
			if (!eff || !eff.statusId || !statusSet.has(eff.statusId)) continue;
			if (hasSameStatusAncestor(i, eff.statusId)) continue;
			listedByStatus.set(i, eff.statusId);
			seenBlock.add(i);
			items.push({ kind: 'block', id: null, nodeIndex: i, startLine: value.nodes[i].startLine });
		}
	}

	// 2) 若勾选了「段落备注与划词批注」，直接扫描全部未解决备注/批注（避免被父级无备注状态遮挡）
	if (includeComments) {
		for (const mark of value.marks || []) {
			if (!String(mark.note || '').trim() || mark.resolved) continue;
			if (mark._nodeIndex >= 0) {
				if (seenBlock.has(mark._nodeIndex)) continue;
				seenBlock.add(mark._nodeIndex);
				const node = value.nodes && value.nodes[mark._nodeIndex];
				items.push({
					kind: 'block',
					id: null,
					nodeIndex: mark._nodeIndex,
					startLine: node ? node.startLine : mark.startLine || 0,
				});
			} else {
				items.push({
					kind: 'orphan-block',
					id: mark.id,
					nodeIndex: -1,
					startLine: mark.startLine || 0,
				});
			}
		}
		for (const mark of value.inlineMarks || []) {
			if (!nrInlineIsPending(mark)) continue;
			items.push({ kind: 'inline', id: mark.id, nodeIndex: -1, startLine: mark.startLine || 0 });
		}
	}

	items.sort((a, b) => a.startLine - b.startLine);
	return { memo, items };
}

function nrBuildPendingMarkdown(plugin, view, value, opts) {
	const cfg = nrGetExportOptions(plugin, opts);
	const forAi = !!cfg.includeAiPrompt;
	const sourcePath = plugin && typeof plugin.currentSourcePath === 'function' ? plugin.currentSourcePath(view) : '';
	const lines = [];
	if (forAi) {
		const customTpl =
			plugin && plugin.settings && typeof plugin.settings.aiPromptTemplate === 'string'
				? plugin.settings.aiPromptTemplate.trim()
				: '';
		lines.push(customTpl || nrT('export.aiIntro'));
		lines.push('');
		lines.push(nrT('export.aiTargetFile', { path: sourcePath || plugin.currentBasename(view) }));
		if (sourcePath && plugin && plugin.store && typeof plugin.store.pathFor === 'function') {
			lines.push(nrT('export.aiReviewData', { path: plugin.store.pathFor(sourcePath) }));
		}
		lines.push('');
	}
	lines.push(nrT('export.title', { name: plugin.currentBasename(view) }));
	if (!forAi && sourcePath) {
		lines.push(nrT('export.fileLine', { path: sourcePath }));
	}
	lines.push('');
	const exportData = nrCollectExportData(plugin, value, cfg);
	const memo = exportData.memo;
	const items = exportData.items;
	if (!memo && !items.length) {
		lines.push(nrT('export.empty'));
		return lines.join('\n');
	}
	if (memo) {
		lines.push(nrT('export.memoHeading'));
		lines.push('');
		lines.push(memo);
	}

	let lastPath = null;
	for (const item of items) {
		if (item.kind === 'block') {
			const node = value.nodes[item.nodeIndex];
			if (!node) continue;
			const path = node.headingPath && node.headingPath.length ? node.headingPath.join(' › ') : nrT('common.noSection');
			if (path !== lastPath) {
				lines.push('');
				lines.push(`### ${path}`);
				lastPath = path;
			}
			const eff = value.effective[item.nodeIndex];
			const status = nrStatusById(value.statuses, eff.statusId);
			const mark = value.explicitMap.get(item.nodeIndex);
			lines.push('');
			lines.push(
				`- **L${node.startLine + 1}** ${status ? `[${status.label}]` : nrT('export.unmarkedTag')} ${nrTruncate(node.rawHeadLine.trim(), 120)}`
			);
			if (cfg.includeComments && mark && mark.note && !mark.resolved) {
				lines.push(`  > ${node.rawHeadLine.trim()}`);
				for (const line of String(mark.note).split('\n')) lines.push(`  ${line}`);
			}
		} else if (item.kind === 'inline') {
			const mark = value.inlineMarks.find((m) => m.id === item.id);
			if (!mark || !nrInlineIsPending(mark)) continue;
			const path = mark.headingPath && mark.headingPath.length ? mark.headingPath.join(' › ') : nrT('common.noSection');
			if (path !== lastPath) {
				lines.push('');
				lines.push(`### ${path}`);
				lastPath = path;
			}
			lines.push('');
			lines.push(`- **L${(mark.startLine || 0) + 1}** ${nrT('export.inlineLabel')}: ${nrTruncate(mark.selectedText, 80)}`);
			if (mark.comment) {
				for (const line of String(mark.comment).split('\n')) lines.push(`  ${line}`);
			}
		} else if (item.kind === 'orphan-block') {
			const mark = (value.marks || []).find((m) => m.id === item.id);
			if (!mark || !String(mark.note || '').trim() || mark.resolved) continue;
			const path = mark.headingPath && mark.headingPath.length ? mark.headingPath.join(' › ') : nrT('common.noSection');
			if (path !== lastPath) {
				lines.push('');
				lines.push(`### ${path}`);
				lastPath = path;
			}
			lines.push('');
			lines.push(`- **L${(mark.startLine || 0) + 1}** [${nrT('drawer.orphan')}] ${nrTruncate(mark.fingerprint || '', 120)}`);
			for (const line of String(mark.note).split('\n')) lines.push(`  ${line}`);
		}
	}
	return lines.join('\n');
}

function nrCopyPendingList(plugin, view, opts) {
	const value = nrViewState(view);
	if (!value) return;
	const cfg = nrGetExportOptions(plugin, opts);
	const { memo, items } = nrCollectExportData(plugin, value, cfg);
	if (!memo && !items.length) {
		new Notice(nrT('export.emptyNotice'), 3500);
		return;
	}
	const md = nrBuildPendingMarkdown(plugin, view, value, opts);
	const { doc, win } = nrGetDomEnv(view.contentEl);
	nrCopyToClipboard(
		md,
		doc,
		win,
		() => new Notice(nrT(cfg.includeAiPrompt ? 'export.aiCopied' : 'export.copied'), 3000),
		() => new Notice(nrT('export.copyFailed'))
	);
}

/* ==========================================================================
 * Marginalia Review · 80-settings-tab
 * 插件设置页：状态类别增删改（名称 / 颜色 / 图标 / 是否算完成）、
 * 「写段落备注自动标为有问题」开关、弱化透明度。
 * ========================================================================== */

const { PluginSettingTab, Setting } = nrObsidian;

class NrSettingsTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		const prevScroll = containerEl.scrollTop || 0;
		containerEl.empty();
		containerEl.addClass('nr-settings');
		const doc = containerEl.ownerDocument || document;

		// 1. 常规与状态类别
		new Setting(containerEl).setName(nrT('settings.headingGeneral')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.languageName'))
			.setDesc(nrT('settings.languageDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('auto', nrT('settings.langAuto'))
					.addOption('en', nrT('settings.langEn'))
					.addOption('zh', nrT('settings.langZh'))
					.setValue(this.plugin.settings.language || 'auto')
					.onChange(async (value) => {
						const pref = value === 'en' || value === 'zh' ? value : 'auto';
						this.plugin.settings.language = pref;
						nrSetLocale(pref);
						await this.plugin.saveSettings();
						this.plugin.invalidateAllShells();
						this.plugin.refreshAllViews();
						this.display();
						new Notice(nrT('settings.languageReloadHint'), 4000);
					})
			);

		this.renderStatuses(containerEl);

		// 2. 顶栏与面板
		new Setting(containerEl).setName(nrT('settings.headingToolbar')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.topbarChipsName'))
			.setDesc(nrT('settings.topbarChipsDesc'));

		if (!this.plugin.settings.topbarChips || typeof this.plugin.settings.topbarChips !== 'object') {
			this.plugin.settings.topbarChips = {};
		}
		this._topbarChipsGrid = containerEl.createDiv({ cls: 'nr-settings-tools-grid' });
		this.renderTopbarChipsGrid();

		new Setting(containerEl)
			.setName(nrT('settings.topbarToolsName'))
			.setDesc(nrT('settings.topbarToolsDesc'));

		if (!this.plugin.settings.topbarTools || typeof this.plugin.settings.topbarTools !== 'object') {
			this.plugin.settings.topbarTools = nrGetTopbarTools(this.plugin);
		}
		const toolsGrid = containerEl.createDiv({ cls: 'nr-settings-tools-grid' });
		for (const tool of NR_TOPBAR_TOOLS) {
			const enabled = this.plugin.settings.topbarTools[tool.id] !== false;
			const chip = toolsGrid.createEl('label', {
				cls: `nr-settings-tool-chip${enabled ? ' is-checked' : ''}`,
			});
			const input = chip.createEl('input', { type: 'checkbox' });
			input.checked = enabled;
			const ico = chip.createSpan({ cls: 'nr-settings-tool-ico' });
			nrMountIcon(ico, tool.icon, '');
			chip.createSpan({ cls: 'nr-settings-tool-label', text: nrT(tool.i18nKey) });
			input.addEventListener('change', async () => {
				this.plugin.settings.topbarTools[tool.id] = input.checked;
				chip.classList.toggle('is-checked', input.checked);
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});
		}

		new Setting(containerEl)
			.setName(nrT('settings.memoPosName'))
			.setDesc(nrT('settings.memoPosDesc'))
			.addDropdown((dropdown) => {
				dropdown.addOption('top-right', nrT('settings.memoPosTopRight'));
				dropdown.addOption('bottom-right', nrT('settings.memoPosBottomRight'));
				dropdown.addOption('top-left', nrT('settings.memoPosTopLeft'));
				dropdown.addOption('bottom-left', nrT('settings.memoPosBottomLeft'));
				dropdown.addOption('custom', nrT('settings.memoPosCustom'));
				const cur = this.plugin.settings.memoPosition || 'top-right';
				dropdown.setValue(cur);
				dropdown.onChange(async (value) => {
					this.plugin.settings.memoPosition = value;
					if (value !== 'custom') this.plugin.settings.memoCustomPos = null;
					await this.plugin.saveSettings();
				});
			});

		const sizesDetails = containerEl.createEl('details', { cls: 'nr-settings-sizes' });
		sizesDetails.createEl('summary', {
			cls: 'nr-settings-sizes-summary',
			text: nrT('settings.panelSizesSummary'),
		});
		const sizesBody = sizesDetails.createDiv({ cls: 'nr-settings-sizes-body' });
		sizesBody.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.panelSizesHint'),
		});

		new Setting(sizesBody)
			.setName(nrT('settings.drawerWidthName'))
			.setDesc(nrT('settings.drawerWidthDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(180, 520, 10)
					.setValue(this.plugin.settings.drawerWidth || 250)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.drawerWidth = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(sizesBody)
			.setName(nrT('settings.memoWidthName'))
			.setDesc(nrT('settings.memoWidthDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(280, 720, 20)
					.setValue(this.plugin.settings.memoWidth || 420)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.memoWidth = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(sizesBody)
			.setName(nrT('settings.memoHeightName'))
			.setDesc(nrT('settings.memoHeightDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(180, 640, 20)
					.setValue(this.plugin.settings.memoHeight || 280)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.memoHeight = value;
						await this.plugin.saveSettings();
					})
			);

		// 3. 页边与审阅体验
		new Setting(containerEl).setName(nrT('settings.headingReview')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.paragraphSplitName'))
			.setDesc(nrT('settings.paragraphSplitDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('auto', nrT('settings.paragraphSplitAuto'))
					.addOption('single', nrT('settings.paragraphSplitSingle'))
					.addOption('blank', nrT('settings.paragraphSplitBlank'))
					.setValue(this.plugin.settings.paragraphSplit || 'auto')
					.onChange(async (value) => {
						this.plugin.settings.paragraphSplit =
							value === 'single' || value === 'blank' ? value : 'auto';
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		this._autoNoteDropdown = null;
		new Setting(containerEl)
			.setName(nrT('settings.autoNoteStatusName'))
			.setDesc(nrT('settings.autoNoteStatusDesc'))
			.addDropdown((dropdown) => {
				this._autoNoteDropdown = dropdown;
				this.populateAutoNoteDropdown();
				dropdown.onChange(async (value) => {
					this.plugin.settings.autoNoteStatusId = value || '';
					await this.plugin.saveSettings();
				});
			});

		this._autoInlineDropdown = null;
		new Setting(containerEl)
			.setName(nrT('settings.autoInlineStatusName'))
			.setDesc(nrT('settings.autoInlineStatusDesc'))
			.addDropdown((dropdown) => {
				this._autoInlineDropdown = dropdown;
				this.populateAutoInlineDropdown();
				dropdown.onChange(async (value) => {
					this.plugin.settings.autoInlineCommentStatusId = value || '';
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(nrT('settings.dimOpacityName'))
			.setDesc(nrT('settings.dimOpacityDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(10, 100, 5)
					.setValue(
						Math.round((this.plugin.settings.dimOpacity == null ? 0.6 : this.plugin.settings.dimOpacity) * 100)
					)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.dimOpacity = Math.round(value) / 100;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.gutterAlignName'))
			.setDesc(nrT('settings.gutterAlignDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('top', nrT('settings.gutterAlignTop'))
					.addOption('center', nrT('settings.gutterAlignCenter'))
					.setValue(this.plugin.settings.gutterAlign === 'center' ? 'center' : 'top')
					.onChange(async (value) => {
						this.plugin.settings.gutterAlign = value === 'center' ? 'center' : 'top';
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		let gapSetting = null;
		const lineNumbersOn = this.plugin.nativeLineNumbersOn();

		const posSetting = new Setting(containerEl)
			.setName(nrT('settings.gutterPosName'))
			.setDesc(lineNumbersOn ? nrT('settings.gutterPosDesc') : nrT('settings.gutterPosDescDisabled'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('left-of-numbers', nrT('settings.gutterPosLeft'))
					.addOption('right-of-numbers', nrT('settings.gutterPosRight'))
					.addOption('hide-numbers', nrT('settings.gutterPosHide'))
					.setValue(this.plugin.settings.gutterPosition || 'left-of-numbers')
					.onChange(async (value) => {
						this.plugin.settings.gutterPosition = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
						if (gapSetting) gapSetting.setDesc(this.gutterGapDesc());
					})
			);
		if (!lineNumbersOn && posSetting.settingEl && posSetting.settingEl.classList) {
			posSetting.settingEl.classList.add('nr-setting-muted');
		}

		gapSetting = new Setting(containerEl)
			.setName(nrT('settings.gutterGapName'))
			.setDesc(this.gutterGapDesc())
			.addSlider((slider) =>
				slider
					.setLimits(0, 24, 2)
					.setValue(this.plugin.settings.gutterGap == null ? 4 : this.plugin.settings.gutterGap)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.gutterGap = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.barGapName'))
			.setDesc(nrT('settings.barGapDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(0, 24, 2)
					.setValue(this.plugin.settings.barGap == null ? 4 : this.plugin.settings.barGap)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.barGap = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.hoverDelayName'))
			.setDesc(nrT('settings.hoverDelayDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(0, 400, 20)
					.setValue(this.plugin.settings.hoverDelay == null ? 120 : this.plugin.settings.hoverDelay)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.hoverDelay = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.preserveScrollName'))
			.setDesc(nrT('settings.preserveScrollDesc'))
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.preserveScrollOnExternalEdit !== false)
					.onChange(async (value) => {
						this.plugin.settings.preserveScrollOnExternalEdit = value;
						await this.plugin.saveSettings();
					})
			);

		// 4. AI 协作与复制导出
		new Setting(containerEl).setName(nrT('settings.headingAi')).setHeading();
		const promptSetting = new Setting(containerEl)
			.setName(nrT('settings.aiPromptName'))
			.setDesc(nrT('settings.aiPromptDesc'));
		const promptWrap = containerEl.createDiv({ cls: 'nr-settings-prompt-wrap' });
		const promptArea = promptWrap.createEl('textarea', { cls: 'nr-settings-textarea' });
		promptArea.rows = 4;
		promptArea.spellcheck = false;
		if (promptSetting && promptSetting.nameEl) {
			const promptLabelId = nrUid('nr_ai_prompt_label');
			promptSetting.nameEl.id = promptLabelId;
			promptArea.setAttribute('aria-labelledby', promptLabelId);
		}
		const defaultPrompt = nrT('export.aiIntro');
		promptArea.value =
			typeof this.plugin.settings.aiPromptTemplate === 'string' && this.plugin.settings.aiPromptTemplate.trim()
				? this.plugin.settings.aiPromptTemplate
				: defaultPrompt;
		promptArea.addEventListener('change', async () => {
			const val = String(promptArea.value || '').trim();
			this.plugin.settings.aiPromptTemplate = !val || val === defaultPrompt.trim() ? '' : val;
			await this.plugin.saveSettings();
		});
		const resetPromptBtn = nrMakeIconLabelBtn(doc, 'rotate-ccw', nrT('settings.aiPromptReset'), 'nr-btn nr-btn--ghost');
		resetPromptBtn.addEventListener('click', async () => {
			this.plugin.settings.aiPromptTemplate = '';
			promptArea.value = nrT('export.aiIntro');
			await this.plugin.saveSettings();
			new Notice(nrT('settings.aiPromptResetNotice'), 2000);
		});
		promptSetting.controlEl.appendChild(resetPromptBtn);

		const agentSetting = new Setting(containerEl)
			.setName(nrT('settings.aiAgentName'))
			.setDesc(nrT('settings.aiDesc'));
		const copyAiBtn = nrMakeIconLabelBtn(doc, 'sparkles', nrT('settings.copyAiSnippet'), 'nr-btn nr-btn--ghost');
		copyAiBtn.addEventListener('click', () => {
			const snippet = nrT('settings.aiSnippetBody', {
				indexPath: this.plugin.store.indexPath(),
				reviewDir: this.plugin.store.reviewDir,
			});
			const env = nrGetDomEnv(containerEl);
			nrCopyToClipboard(
				snippet,
				env.doc,
				env.win,
				() => new Notice(nrT('settings.aiSnippetCopied'), 3500),
				() => new Notice(nrT('export.copyFailed'))
			);
		});
		agentSetting.controlEl.appendChild(copyAiBtn);

		const focusingAiPrompt = !!this.plugin._focusAiPromptOnOpen;
		if (focusingAiPrompt) {
			this.plugin._focusAiPromptOnOpen = false;
			const win = nrGetDomEnv(containerEl).win;
			const focusPrompt = () => {
				try {
					if (promptSetting.settingEl && typeof promptSetting.settingEl.scrollIntoView === 'function') {
						promptSetting.settingEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
					}
					if (typeof promptArea.focus === 'function') promptArea.focus();
				} catch (e) {
					/* 忽略 */
				}
			};
			if (win && typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(focusPrompt);
			else focusPrompt();
		}

		// 5. 存储与快捷键
		new Setting(containerEl).setName(nrT('settings.headingStorage')).setHeading();
		const dataBox = containerEl.createDiv({ cls: 'nr-settings-data' });
		dataBox.createEl('code', { text: `${this.plugin.store.reviewDir}/` });
		const countEl = dataBox.createEl('span', {
			cls: 'nr-settings-data-count',
			text: nrT('settings.dataCounting'),
		});
		this.plugin.countReviewFiles().then((n) => {
			countEl.textContent = nrT('settings.dataCount', { count: n });
		});
		dataBox.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.dataDesc'),
		});

		const hotkeySetting = new Setting(containerEl)
			.setName(nrT('settings.headingHotkeys'))
			.setDesc(nrT('settings.hotkeysDesc'));
		const openHotkeysBtn = nrMakeIconLabelBtn(doc, 'keyboard', nrT('settings.openHotkeysBtn'), 'nr-btn nr-btn--ghost');
		openHotkeysBtn.addEventListener('click', () => {
			const setting = this.app && this.app.setting;
			if (setting && typeof setting.openTabById === 'function') {
				setting.openTabById('hotkeys');
			}
		});
		hotkeySetting.controlEl.appendChild(openHotkeysBtn);

		const firstStatus = this.plugin.settings.statuses && this.plugin.settings.statuses[0];
		const firstStatusLabel = firstStatus && firstStatus.label ? firstStatus.label : nrT('status.confirmed');
		const cmdList = containerEl.createDiv({ cls: 'nr-settings-cmd-list' });
		cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint1') });
		this._cmdHint2El = cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint2', { label: firstStatusLabel }) });
		cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint3') });
		cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint4') });

		if (prevScroll > 0 && !focusingAiPrompt) {
			containerEl.scrollTop = prevScroll;
		}
	}

	/** 渲染「顶栏进度与计数项」勾选网格（动态跟随自定义状态） */
	renderTopbarChipsGrid() {
		const grid = this._topbarChipsGrid;
		if (!grid) return;
		grid.textContent = '';
		if (!this.plugin.settings.topbarChips || typeof this.plugin.settings.topbarChips !== 'object') {
			this.plugin.settings.topbarChips = {};
		}
		const items = [
			{ key: 'progress', icon: 'check-circle-2', label: nrT('settings.chipProgress'), color: null },
			{ key: 'unmarked', icon: 'circle-dashed', label: nrT('topbar.unmarked'), color: null },
		];
		for (const s of this.plugin.settings.statuses || []) {
			if (s.countsAsDone) continue;
			items.push({ key: s.id, icon: null, label: s.label, color: s.color });
		}
		items.push({ key: 'comments', icon: 'message-square', label: nrT('topbar.comments'), color: null });

		for (const item of items) {
			const enabled = this.plugin.settings.topbarChips[item.key] !== false;
			const chip = grid.createEl('label', {
				cls: `nr-settings-tool-chip${enabled ? ' is-checked' : ''}`,
			});
			const input = chip.createEl('input', { type: 'checkbox' });
			input.checked = enabled;
			if (item.color) {
				const ico = chip.createSpan({ cls: 'nr-settings-tool-ico' });
				ico.setAttribute('aria-hidden', 'true');
				const dot = ico.createSpan({ cls: 'nr-chip-dot' });
				dot.style.setProperty('--nr-chip-color', item.color);
			} else {
				const ico = chip.createSpan({ cls: 'nr-settings-tool-ico' });
				nrMountIcon(ico, item.icon, '');
			}
			chip.createSpan({ cls: 'nr-settings-tool-label', text: item.label });
			input.addEventListener('change', async () => {
				this.plugin.settings.topbarChips[item.key] = input.checked;
				chip.classList.toggle('is-checked', input.checked);
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});
		}
	}

	/** 填充「不自动标记 + 所有非完成态」下拉框 */
	populateStatusDropdown(dropdown, currentId) {
		if (!dropdown) return;
		const selectEl = dropdown.selectEl;
		if (selectEl) {
			if (selectEl.options) selectEl.options.length = 0;
			else selectEl.textContent = '';
		}
		dropdown.addOption('', nrT('settings.autoNoteStatusNone'));
		for (const s of this.plugin.settings.statuses || []) {
			if (s.countsAsDone) continue;
			dropdown.addOption(s.id, s.label);
		}
		dropdown.setValue(currentId || '');
	}

	/** 填充「写段落备注时自动标记为」下拉框 */
	populateAutoNoteDropdown() {
		this.populateStatusDropdown(this._autoNoteDropdown, this.plugin.autoNoteStatusId() || '');
	}

	/** 填充「写行内批注时自动标记所属段落为」下拉框 */
	populateAutoInlineDropdown() {
		this.populateStatusDropdown(
			this._autoInlineDropdown,
			this.plugin.autoInlineCommentStatusId() || ''
		);
	}

	/** 状态改名或切换「计入进度」后，原地同步页面下方的依赖文案与下拉选项 */
	refreshDependentSettings() {
		this.populateAutoNoteDropdown();
		this.populateAutoInlineDropdown();
		this.renderTopbarChipsGrid();
		if (this._cmdHint2El) {
			const firstStatus = this.plugin.settings.statuses && this.plugin.settings.statuses[0];
			const firstStatusLabel = firstStatus && firstStatus.label ? firstStatus.label : nrT('status.confirmed');
			this._cmdHint2El.textContent = nrT('settings.cmdHint2', { label: firstStatusLabel });
		}
	}

	/** 「圆点与右侧内容的间距」说明：圆点紧邻行号时说明作用于行号 */
	gutterGapDesc() {
		const pos = this.plugin.settings.gutterPosition || 'left-of-numbers';
		const withNumbers = this.plugin.nativeLineNumbersOn();
		if (withNumbers && pos === 'left-of-numbers') {
			return nrT('settings.gutterGapToNumbers');
		}
		return nrT('settings.gutterGapToText');
	}

	renderStatuses(containerEl) {
		const doc = containerEl.ownerDocument || document;
		const wrap = containerEl.createDiv({ cls: 'nr-settings-statuses' });
		new Setting(wrap).setName(nrT('settings.headingStatuses')).setHeading();

		const actionsBar = wrap.createDiv({ cls: 'nr-settings-status-actions' });
		const resetBtn = nrMakeIconLabelBtn(doc, 'rotate-ccw', nrT('settings.resetStatuses'), 'nr-btn nr-btn--ghost');
		resetBtn.addEventListener('click', async () => {
			const prev = this.plugin.settings.statuses.map((s) => Object.assign({}, s));
			const prevExportIds =
				this.plugin.settings.exportOptions && Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)
					? this.plugin.settings.exportOptions.includeStatusIds.slice()
					: [];
			const prevAutoNoteStatusId = this.plugin.settings.autoNoteStatusId;
			const prevAutoInlineStatusId = this.plugin.settings.autoInlineCommentStatusId;
			this.plugin.settings.statuses = nrDefaultStatusesForLocale(nrGetLocale());
			if (this.plugin.settings.exportOptions && Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)) {
				const validIds = new Set(this.plugin.settings.statuses.map((s) => s.id));
				this.plugin.settings.exportOptions.includeStatusIds =
					this.plugin.settings.exportOptions.includeStatusIds.filter((id) => validIds.has(id));
			}
			this.plugin.reconcileAutoNoteStatus();
			await this.plugin.saveSettings();
			this.plugin.refreshAllViews();
			this.display();
			nrShowActionNotice(
				nrT('settings.statusesResetNotice'),
				nrT('notice.undoBtn'),
				async () => {
					this.plugin.settings.statuses = prev;
					this.plugin.settings.autoNoteStatusId = prevAutoNoteStatusId;
					this.plugin.settings.autoInlineCommentStatusId = prevAutoInlineStatusId;
					if (this.plugin.settings.exportOptions && Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)) {
						this.plugin.settings.exportOptions.includeStatusIds = prevExportIds;
					}
					await this.plugin.saveSettings();
					this.plugin.refreshAllViews();
					if (this.containerEl && this.containerEl.isConnected) this.display();
					new Notice(nrT('settings.statusesRestoredNotice'), 2500);
				},
				8000
			);
		});
		actionsBar.appendChild(resetBtn);

		const addBtn = nrMakeIconLabelBtn(doc, 'plus', nrT('settings.addStatus'), 'nr-btn nr-btn--ghost');
		addBtn.addEventListener('click', async () => {
			const n = this.plugin.settings.statuses.length + 1;
			this.plugin.settings.statuses.push({
				id: `status_${Date.now().toString(36)}`,
				label: nrT('settings.statusDefaultName', { n }),
				color: NR_PRESET_COLORS[n % NR_PRESET_COLORS.length],
				icon: 'circle',
				countsAsDone: false,
			});
			await this.plugin.saveSettings();
			this.plugin.refreshAllViews();
			this.display();
		});
		actionsBar.appendChild(addBtn);

		const cols = wrap.createDiv({ cls: 'nr-settings-status-cols' });
		cols.createSpan({ cls: 'nr-col-ico', text: '' });
		cols.createSpan({ cls: 'nr-col-name', text: nrT('settings.colName') });
		cols.createSpan({ cls: 'nr-col-color', text: nrT('settings.colColor') });
		cols.createSpan({ cls: 'nr-col-icon', text: nrT('settings.colIcon') });
		cols.createSpan({ cls: 'nr-col-done', text: nrT('settings.colDone') });
		cols.createSpan({ cls: 'nr-col-act', text: '' });

		const list = wrap.createDiv({ cls: 'nr-settings-status-list' });
		const statuses = this.plugin.settings.statuses;

		statuses.forEach((status, index) => {
			const row = list.createDiv({ cls: 'nr-settings-status-row' });

			const ico = row.createDiv({ cls: 'nr-settings-status-ico' });
			ico.style.setProperty('--nr-color', status.color);
			ico.style.setProperty('--nr-color-fg', nrContrastTextColor(status.color));
			const initIconOk = nrMountIcon(ico, status.icon || 'circle', '•');

			const label = row.createEl('input', { type: 'text', cls: 'nr-settings-input' });
			label.value = status.label;
			label.setAttribute('aria-label', nrT('settings.statusLabelAria'));
			label.addEventListener('change', async () => {
				status.label = label.value.trim() || status.id;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.refreshDependentSettings();
			});

			const color = row.createEl('input', { type: 'color', cls: 'nr-settings-color' });
			color.value = status.color;
			color.setAttribute('aria-label', nrT('settings.statusColorAria'));
			color.addEventListener('input', () => {
				status.color = color.value;
				ico.style.setProperty('--nr-color', color.value);
				ico.style.setProperty('--nr-color-fg', nrContrastTextColor(color.value));
			});
			color.addEventListener('change', async () => {
				status.color = color.value;
				ico.style.setProperty('--nr-color', color.value);
				ico.style.setProperty('--nr-color-fg', nrContrastTextColor(color.value));
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.renderTopbarChipsGrid();
			});

			const icon = row.createEl('input', { type: 'text', cls: 'nr-settings-input nr-settings-icon' });
			icon.value = status.icon || '';
			icon.setAttribute('placeholder', nrT('settings.statusIconPlaceholder'));
			icon.setAttribute('aria-label', nrT('settings.statusIconAria'));
			const iconErrId = nrUid('nr_icon_err');
			const iconErr = row.createDiv({
				cls: 'nr-settings-icon-err',
				text: nrT('settings.invalidIconHint'),
			});
			iconErr.id = iconErrId;
			iconErr.setAttribute('role', 'status');
			const syncIconValid = (ok) => {
				icon.classList.toggle('is-invalid', !ok);
				icon.setAttribute('aria-invalid', ok ? 'false' : 'true');
				if (ok) {
					icon.removeAttribute('aria-describedby');
					iconErr.style.display = 'none';
				} else {
					icon.setAttribute('aria-describedby', iconErrId);
					iconErr.style.display = '';
				}
			};
			let hadIconError = !initIconOk;
			syncIconValid(initIconOk);
			icon.addEventListener('input', () => {
				const ok = nrMountIcon(ico, icon.value.trim() || 'circle', '•');
				if (ok && hadIconError) {
					syncIconValid(true);
					hadIconError = false;
				}
			});
			icon.addEventListener('blur', () => {
				const ok = nrMountIcon(ico, icon.value.trim() || 'circle', '•');
				syncIconValid(ok);
				hadIconError = !ok;
			});
			icon.addEventListener('change', async () => {
				status.icon = icon.value.trim() || 'circle';
				const ok = nrMountIcon(ico, status.icon, '•');
				syncIconValid(ok);
				hadIconError = !ok;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});

			const doneWrap = row.createEl('label', { cls: 'nr-settings-done' });
			const done = doneWrap.createEl('input', { type: 'checkbox' });
			done.checked = !!status.countsAsDone;
			done.addEventListener('change', async () => {
				if (!done.checked && !statuses.some((s) => s !== status && s.countsAsDone)) {
					done.checked = true;
					new Notice(nrT('notice.minOneDoneStatus'));
					return;
				}
				status.countsAsDone = done.checked;
				this.plugin.reconcileAutoNoteStatus();
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.refreshDependentSettings();
			});
			doneWrap.createEl('span', { text: nrT('settings.countsAsDone') });

			const moveGroup = row.createDiv({ cls: 'nr-settings-move-group' });
			const upBtn = doc.createElement('button');
			upBtn.className = 'nr-settings-move';
			upBtn.type = 'button';
			upBtn.disabled = index === 0;
			upBtn.setAttribute('aria-label', nrT('settings.moveUpAria'));
			nrMountIcon(upBtn, 'chevron-up', '↑');
			upBtn.addEventListener('click', async () => {
				if (index <= 0) return;
				const tmp = statuses[index - 1];
				statuses[index - 1] = statuses[index];
				statuses[index] = tmp;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.display();
			});
			moveGroup.appendChild(upBtn);

			const downBtn = doc.createElement('button');
			downBtn.className = 'nr-settings-move';
			downBtn.type = 'button';
			downBtn.disabled = index === statuses.length - 1;
			downBtn.setAttribute('aria-label', nrT('settings.moveDownAria'));
			nrMountIcon(downBtn, 'chevron-down', '↓');
			downBtn.addEventListener('click', async () => {
				if (index >= statuses.length - 1) return;
				const tmp = statuses[index + 1];
				statuses[index + 1] = statuses[index];
				statuses[index] = tmp;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.display();
			});
			moveGroup.appendChild(downBtn);

			const del = row.createEl('button', { cls: 'nr-settings-del' });
			del.type = 'button';
			del.setAttribute('aria-label', nrT('settings.deleteStatusAria'));
			nrMountIcon(del, 'x', '×');
			del.addEventListener('click', async () => {
				if (this.plugin.settings.statuses.length <= 1) {
					new Notice(nrT('notice.minOneStatus'));
					return;
				}
				if (status.countsAsDone && !this.plugin.settings.statuses.some((s) => s !== status && s.countsAsDone)) {
					new Notice(nrT('notice.minOneDoneStatus'));
					return;
				}
				const removed = this.plugin.settings.statuses.splice(index, 1);
				const removedId = removed[0] && removed[0].id;
				if (
					removedId &&
					this.plugin.settings.exportOptions &&
					Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)
				) {
					this.plugin.settings.exportOptions.includeStatusIds =
						this.plugin.settings.exportOptions.includeStatusIds.filter((id) => id !== removedId);
				}
				this.plugin.reconcileAutoNoteStatus();
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.display();
			});
		});

		const foot = wrap.createEl('p', { cls: 'nr-settings-desc' });
		foot.appendText(nrT('settings.statusesFootPrefix'));
		const link = foot.createEl('a', {
			text: nrT('settings.statusesFootLink'),
			href: 'https://lucide.dev/icons/',
		});
		link.setAttribute('target', '_blank');
		link.setAttribute('rel', 'noopener');
		foot.appendText(nrT('settings.statusesFootSuffix'));
	}
}

/* ==========================================================================
 * Marginalia Review · 90-plugin
 * 主类：生命周期、事件总线、命令注册、数据流（store <-> CM state）、卸载清理。
 * ========================================================================== */

const { MarkdownView: NrMarkdownView } = nrObsidian;

class NoteReviewPlugin extends nrObsidian.Plugin {
	async onload() {
		await this.loadSettings();

		this.store = new NrReviewStore(this);
		this.cmViews = new WeakMap();
		// 编辑器 <-> 文件绑定必须挂在插件实例上（而不是 EditorView 上）：
		// 重载插件时 EditorView 实例不变，若把 __nrKey 写在 cm 上，
		// 新实例会误判「已加载」而跳过读盘，随后用空状态覆盖磁盘。
		this.cmBindings = new WeakMap();
		this.lastClear = null;
		this.lastGutterAnchor = null;
		this._syncTimer = nrTimerSlot();

		NR_RUNTIME.plugin = this;
		NR_RUNTIME.onGutterClick = (view, nodeIndex, ev) => this.handleGutterClick(view, nodeIndex, ev);
		NR_RUNTIME.onGutterHover = (view, nodeIndex, el, entering, ev) =>
			this.handleGutterHover(view, nodeIndex, el, entering, ev);

		this.registerEditorExtension(nrBuildEditorExtension());

		this.registerEvent(this.app.workspace.on('layout-change', () => this.scheduleSyncAll()));
		this.registerEvent(this.app.workspace.on('resize', () => this.scheduleSyncAll()));
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', () => {
				nrCloseActivePopover();
				nrCloseClearDialog();
				nrCloseExportPopover();
				this.scheduleSyncAll();
			})
		);
		this.registerEvent(
			this.app.workspace.on('file-open', () => {
				nrCloseActivePopover();
				nrCloseClearDialog();
				nrCloseExportPopover();
				this.scheduleSyncAll();
			})
		);
		this.registerEvent(this.app.workspace.on('window-open', () => this.scheduleSyncAll()));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.onVaultRename(file, oldPath)));
		this.registerEvent(this.app.vault.on('delete', (file) => this.onVaultDelete(file)));

		this.registerCommands();
		this.addSettingTab(new NrSettingsTab(this.app, this));

		this.app.workspace.onLayoutReady(() => {
			this.syncAllViews();
			if (this.store && typeof this.store.ensureIndex === 'function') this.store.ensureIndex();
		});
	}

	onunload() {
		nrTimerClear(this._syncTimer);
		const leaves = this.app.workspace.getLeavesOfType('markdown');
		for (const leaf of leaves) {
			const view = leaf.view;
			if (!view) continue;
			if (view.__nrRaf && view.__nrRafWin) {
				try {
					view.__nrRafWin.cancelAnimationFrame(view.__nrRaf);
				} catch (e) {
					/* 窗口已关闭 */
				}
			}
			view.__nrRaf = 0;
			view.__nrRafWin = null;
			const cm = view.editor && view.editor.cm;
			if (cm && cm.dom) {
				if (cm.dom.classList) {
					cm.dom.classList.remove(
						'nr-on',
						'nr-dim-on',
						'nr-gutter-top',
						'nr-gutter-center',
						'nr-native-linenums',
						'nr-gutter-left-of-numbers',
						'nr-gutter-right-of-numbers',
						'nr-hide-linenums',
						'nr-bar-gap-on'
					);
				}
				if (cm.dom.style && cm.dom.style.removeProperty) {
					cm.dom.style.removeProperty('--nr-dim-opacity');
					cm.dom.style.removeProperty('--nr-gutter-gap');
					cm.dom.style.removeProperty('--nr-bar-gap');
				}
				delete cm.dom.__nrVarSig;
			}
			if (view.__nrActionEl) {
				try {
					view.__nrActionEl.remove();
				} catch (e) {
					/* 忽略 */
				}
				view.__nrActionEl = null;
			}
			this.stopAutoMarkTimer(view);
			nrRemoveViewShell(view);
		}
		for (const off of this._scrollBindings || []) {
			try {
				off();
			} catch (e) {
				/* 忽略 */
			}
		}
		this._scrollBindings = [];
		nrHideBlockCapsule();
		nrHideInlineBar();
		nrHideSelectionToolbar();
		nrCloseActivePopover();
		nrCloseClearDialog();
		nrCloseExportPopover();
		if (this.store) {
			for (const path of Array.from(this.store.timers.keys())) this.store.flush(path);
		}
		NR_RUNTIME.plugin = null;
		NR_RUNTIME.onGutterClick = null;
		NR_RUNTIME.onGutterHover = null;
		this.lastGutterAnchor = null;
	}

	/* ---------------------------------------------------------------- 设置 */

	async loadSettings() {
		const raw = (await this.loadData()) || {};
		const merged = Object.assign({}, NR_DEFAULT_SETTINGS, raw);
		merged.language = raw.language === 'en' || raw.language === 'zh' ? raw.language : 'auto';
		nrSetLocale(merged.language);
		merged.statuses =
			Array.isArray(raw.statuses) && raw.statuses.length
				? raw.statuses.map((s) => ({
						id: s.id || nrUid('st'),
						label: s.label || s.id || nrT('common.statusFallback'),
						color: s.color || NR_NEUTRAL_COLOR,
						icon: s.icon || 'circle',
						countsAsDone: !!s.countsAsDone,
				  }))
				: nrDefaultStatusesForLocale(nrGetLocale());
		if (merged.statuses.length > 0 && !merged.statuses.some((s) => s.countsAsDone)) {
			merged.statuses[0].countsAsDone = true;
		}
		const nonDoneFallback =
			merged.statuses.find((s) => s.id === 'issue' && !s.countsAsDone) ||
			merged.statuses.filter((s) => !s.countsAsDone).pop() ||
			null;
		if (typeof raw.autoNoteStatusId === 'string') {
			if (raw.autoNoteStatusId === '') {
				merged.autoNoteStatusId = '';
			} else if (merged.statuses.some((s) => s.id === raw.autoNoteStatusId && !s.countsAsDone)) {
				merged.autoNoteStatusId = raw.autoNoteStatusId;
			} else {
				merged.autoNoteStatusId = nonDoneFallback ? nonDoneFallback.id : '';
			}
		} else {
			if (raw.autoIssueOnNote === false) merged.autoNoteStatusId = '';
			else merged.autoNoteStatusId = nonDoneFallback ? nonDoneFallback.id : '';
		}
		delete merged.autoIssueOnNote;
		if (
			typeof raw.autoInlineCommentStatusId === 'string' &&
			raw.autoInlineCommentStatusId &&
			merged.statuses.some((s) => s.id === raw.autoInlineCommentStatusId && !s.countsAsDone)
		) {
			merged.autoInlineCommentStatusId = raw.autoInlineCommentStatusId;
		} else {
			merged.autoInlineCommentStatusId = '';
		}
		if (typeof merged.dimOpacity !== 'number') merged.dimOpacity = 0.6;
		// 旧版本默认值是 0.48（一个不好理解的档位）；未改过设置的用户一次性迁到 0.6
		if (!raw.rev && merged.dimOpacity === 0.48) merged.dimOpacity = 0.6;
		// v1.0.1 起默认完成态绿色从高饱和 #10b981 降饱和为 #4d9a78（仅一次性迁移旧默认）
		if ((raw.rev || 0) < 2) {
			const conf = merged.statuses.find((s) => s.id === 'confirmed');
			if (conf && String(conf.color || '').toLowerCase() === '#10b981') {
				conf.color = '#4d9a78';
			}
			merged.rev = 2;
		}
		if (typeof merged.hoverDelay !== 'number') merged.hoverDelay = 120;
		if (merged.gutterAlign !== 'center') merged.gutterAlign = 'top';
		if (typeof merged.gutterGap !== 'number' || !Number.isFinite(merged.gutterGap)) {
			merged.gutterGap = 4;
		}
		if (typeof merged.barGap !== 'number' || !Number.isFinite(merged.barGap)) {
			merged.barGap = 4;
		} else {
			merged.barGap = nrClamp(Math.round(merged.barGap), 0, 24);
		}
		if (
			merged.gutterPosition !== 'right-of-numbers' &&
			merged.gutterPosition !== 'hide-numbers'
		) {
			merged.gutterPosition = 'left-of-numbers';
		}
		if (typeof merged.drawerWidth !== 'number' || !Number.isFinite(merged.drawerWidth)) {
			merged.drawerWidth = 250;
		}
		if (typeof merged.memoWidth !== 'number' || !Number.isFinite(merged.memoWidth)) {
			merged.memoWidth = 420;
		} else {
			merged.memoWidth = nrClamp(Math.round(merged.memoWidth), 280, 720);
		}
		if (typeof merged.memoHeight !== 'number' || !Number.isFinite(merged.memoHeight)) {
			merged.memoHeight = 280;
		} else {
			merged.memoHeight = nrClamp(Math.round(merged.memoHeight), 180, 640);
		}
		const validMemoPos = ['top-right', 'bottom-right', 'top-left', 'bottom-left', 'custom'];
		if (!validMemoPos.includes(merged.memoPosition)) {
			merged.memoPosition = 'top-right';
		}
		if (
			raw.memoCustomPos &&
			typeof raw.memoCustomPos === 'object' &&
			typeof raw.memoCustomPos.rx === 'number' &&
			Number.isFinite(raw.memoCustomPos.rx) &&
			typeof raw.memoCustomPos.ry === 'number' &&
			Number.isFinite(raw.memoCustomPos.ry)
		) {
			merged.memoCustomPos = {
				rx: nrClamp(raw.memoCustomPos.rx, 0, 1),
				ry: nrClamp(raw.memoCustomPos.ry, 0, 1),
			};
		} else {
			merged.memoCustomPos = null;
			if (merged.memoPosition === 'custom') merged.memoPosition = 'top-right';
		}
		if (typeof merged.preserveScrollOnExternalEdit !== 'boolean') {
			merged.preserveScrollOnExternalEdit = true;
		}
		if (merged.paragraphSplit !== 'single' && merged.paragraphSplit !== 'blank') {
			merged.paragraphSplit = 'auto';
		}
		const rawExport =
			raw.exportOptions && typeof raw.exportOptions === 'object'
				? raw.exportOptions
				: raw.aiExport && typeof raw.aiExport === 'object'
				? raw.aiExport
				: {};
		merged.exportOptions = {
			includeMemo: rawExport.includeMemo !== false,
			includeComments: rawExport.includeComments !== false,
			includeStatusIds: Array.isArray(rawExport.includeStatusIds)
				? rawExport.includeStatusIds.filter((x) => typeof x === 'string' && x)
				: [],
			includeAiPrompt: rawExport.includeAiPrompt !== false,
		};
		merged.aiPromptTemplate = typeof raw.aiPromptTemplate === 'string' ? raw.aiPromptTemplate : '';
		merged.topbarChips =
			raw.topbarChips && typeof raw.topbarChips === 'object' ? Object.assign({}, raw.topbarChips) : {};
		const rawTools = raw.topbarTools && typeof raw.topbarTools === 'object' ? raw.topbarTools : {};
		merged.topbarTools = {};
		for (const t of NR_TOPBAR_TOOLS) {
			merged.topbarTools[t.id] = rawTools[t.id] !== false;
		}
		delete merged.aiExport;
		this.settings = merged;
	}

	async saveSettings() {
		this._statusSig = null;
		await this.saveData(this.settings);
		if (
			this._commandsRegistered &&
			typeof this.addCommand === 'function' &&
			typeof this.removeCommand === 'function'
		) {
			this.syncStatusCommands();
		}
		this.syncAllViews();
	}

	/** 当前状态配置的签名（惰性计算并缓存，设置改动时置空） */
	statusSignature() {
		if (!this._statusSig) this._statusSig = nrStatusSignature(this.settings.statuses);
		return this._statusSig;
	}

	doneStatusId() {
		const list = this.settings.statuses || [];
		const done = list.find((s) => s.countsAsDone);
		return done ? done.id : null;
	}

	/** 完成态的显示名，用于圆点 tooltip / 弹窗等文案 */
	doneStatusLabel() {
		const status = nrStatusById(this.settings.statuses, this.doneStatusId());
		return status ? status.label : nrT('status.confirmed');
	}

	/**
	 * 默认的「待跟进」非完成态：
	 * 1) 优先取用户指定的 autoNoteStatusId（前提是仍存在且未计入完成）；
	 * 2) 否则优先内置 id 'issue'（前提是未计入完成）；
	 * 3) 否则取最后一个未计入完成的状态（全为完成态则返回 null）。
	 */
	issueStatusId() {
		const list = this.settings.statuses || [];
		const chosen = typeof this.settings.autoNoteStatusId === 'string' ? this.settings.autoNoteStatusId : '';
		if (chosen && list.some((s) => s.id === chosen && !s.countsAsDone)) return chosen;
		const explicit = list.find((s) => s.id === 'issue' && !s.countsAsDone);
		if (explicit) return explicit.id;
		const notDone = list.filter((s) => !s.countsAsDone);
		if (notDone.length) return notDone[notDone.length - 1].id;
		return null;
	}

	/** 写段落备注时自动赋予的状态 id；用户显式选了「不自动标记」则返回 null */
	autoNoteStatusId() {
		const list = this.settings.statuses || [];
		if (typeof this.settings.autoNoteStatusId === 'string') {
			if (!this.settings.autoNoteStatusId) return null;
			return list.some((s) => s.id === this.settings.autoNoteStatusId && !s.countsAsDone)
				? this.settings.autoNoteStatusId
				: null;
		}
		// 兼容旧结构（例如单测 harness 未显式设置 autoNoteStatusId）
		if (this.settings.autoIssueOnNote === false) return null;
		return this.issueStatusId();
	}

	/** 写行内批注时自动赋予所属段落的状态 id；未开启则返回 null */
	autoInlineCommentStatusId() {
		const list = this.settings.statuses || [];
		const cur = this.settings.autoInlineCommentStatusId;
		if (typeof cur !== 'string' || !cur) return null;
		return list.some((s) => s.id === cur && !s.countsAsDone) ? cur : null;
	}

	/** 当状态被删除或改勾选「计入完成」后，自动把失效的 autoNoteStatusId / autoInlineCommentStatusId 迁回可用非完成态或关闭 */
	reconcileAutoNoteStatus() {
		const list = this.settings.statuses || [];
		const cur = this.settings.autoNoteStatusId;
		if (typeof cur === 'string' && cur && !list.some((s) => s.id === cur && !s.countsAsDone)) {
			this.settings.autoNoteStatusId = this.issueStatusId() || '';
		}
		const curInline = this.settings.autoInlineCommentStatusId;
		if (
			typeof curInline === 'string' &&
			curInline &&
			!list.some((s) => s.id === curInline && !s.countsAsDone)
		) {
			this.settings.autoInlineCommentStatusId = '';
		}
	}

	/** Obsidian 是否开启了原生行号 */
	nativeLineNumbersOn(cm) {
		return nrNativeLineNumbersOn(this.app, cm);
	}

	/** 当前是否应按单回车切分普通自然段 */
	shouldSplitSingleLine() {
		return nrShouldSplitSingleLine(this.app, this.settings && this.settings.paragraphSplit);
	}

	/** 同步边槽布局（圆点在行号左/右、是否隐藏行号） */
	applyGutterLayout(cm) {
		if (!cm) return;
		nrSyncGutterLayout(cm, this.settings, this.nativeLineNumbersOn(cm));
	}

	/* -------------------------------------------------------- 视图参数解析 */

	/**
	 * 统一视图解析器：接受 Obsidian MarkdownView 或 CM6 EditorView。
	 * CM6 扩展（边槽、工具条、编辑器事件）回传的永远是 EditorView，
	 * 而插件的数据动作都基于 MarkdownView，这里做唯一收口。
	 */
	resolveMarkdownView(viewOrCm) {
		if (!viewOrCm) return null;
		// 已是 MarkdownView（有 editor）或至少像 ItemView（有 contentEl/file）
		if (viewOrCm.editor || viewOrCm.contentEl) return viewOrCm;
		// CM6 EditorView：有 state + dom
		if (viewOrCm.state && viewOrCm.dom) {
			let view = this.cmViews.get(viewOrCm);
			if (!view) {
				view = this.findMarkdownViewForCm(viewOrCm);
				if (view) this.cmViews.set(viewOrCm, view);
			}
			return view || null;
		}
		return null;
	}

	/* ------------------------------------------------------------ 视图同步 */

	scheduleSyncAll() {
		if (this._syncTimer && this._syncTimer.id) return;
		const win = nrGetDomEnv(this.app.workspace.containerEl).win;
		nrTimerSet(this._syncTimer, win, () => this.syncAllViews(), 120);
	}

	syncAllViews() {
		if (!this.app || !this.app.workspace) return;
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file) continue;
			this.ensureViewAction(view);
			const cm = view.editor && view.editor.cm;
			if (cm) {
				this.cmViews.set(cm, view);
				this.attachEditor(cm);
			}
			this.refreshView(view);
		}
	}

	refreshAllViews() {
		this.syncAllViews();
	}

	invalidateAllShells() {
		if (!this.app || !this.app.workspace) return;
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const shell = leaf.view && leaf.view.__nrShell;
			if (shell) {
				shell.topSig = '';
				shell.drawerSig = '';
			}
		}
	}

	ensureViewAction(view) {
		if (!view || typeof view.addAction !== 'function') return;
		if (view.__nrActionEl && view.__nrActionEl.isConnected) return;
		const el = view.addAction('list-checks', nrT('action.toggle'), (ev) => {
			if (ev && ev.preventDefault) ev.preventDefault();
			this.toggleReviewMode(view);
		});
		if (!el) return;
		el.addClass('nr-view-toggle-btn');
		view.__nrActionEl = el;
	}

	refreshView(view) {
		if (!view) return;
		const cm = view.editor && view.editor.cm;
		if (cm) {
			nrApplyEditorVars(cm, this.settings);
			this.applyGutterLayout(cm);
		}
		// 状态没绑定到本文件（重载插件 / 编辑器被重建）→ 重新读盘，
		// 否则标记虽然还在磁盘上，界面上却一条都不显示。
		if (cm && view.file) {
			const raw = nrViewState(view);
			if (!raw || raw.key !== view.file.path) {
				const now = Date.now();
				if (!view.__nrReloadAt || now - view.__nrReloadAt > 500) {
					view.__nrReloadAt = now;
					this.attachEditor(cm);
				}
			}
		}

		this.syncAutoMarkTimer(view);
		const value = nrViewState(view);
		// 设置页改了状态名称/颜色/图标：把新配置推进编辑器，装饰会随之重建。
		// 签名在保存设置时算一次，这里只做字符串比较，不再每次 stringify。
		const wantSingleLine = this.shouldSplitSingleLine();
		if (
			cm &&
			value &&
			(value.statusSig !== this.statusSignature() || !!value.singleLineParagraphs !== wantSingleLine)
		) {
			cm.dispatch({
				effects: nrEffectPatch.of({
					statuses: this.settings.statuses,
					singleLineParagraphs: wantSingleLine,
				}),
			});
			return;
		}
		const enabled = !!(value && value.enabled);
		const hasData = !!(
			value &&
			(value.marks.length > 0 || value.inlineMarks.length > 0 || String(value.noteMemo || '').trim())
		);
		const el = view.__nrActionEl;
		if (el) {
			el.classList.toggle('is-active', enabled);
			el.classList.toggle('nr-has-data', hasData && !enabled);
			el.setAttribute(
				'aria-label',
				enabled ? nrT('action.disable') : hasData ? nrT('action.resume') : nrT('action.enable')
			);
		}
		nrRefreshViewShell(this, view);
	}

	/** 审阅数据读取失败：提示一次，并让该笔记停写，避免空数据覆盖磁盘 */
	notifyStoreFailure(filePath) {
		const key = `fail:${filePath}`;
		if (!this._notified) this._notified = new Set();
		if (this._notified.has(key)) return;
		this._notified.add(key);
		new Notice(nrT('notice.storeFailure', { path: filePath }), 8000);
	}

	/* -------------------------------------------------------- 编辑器 <-> 文件 */

	findMarkdownViewForCm(cm) {
		if (!cm) return null;
		// 第一轮：精确匹配 view.editor.cm（最可靠，嵌入编辑器不会误命中）
		let exact = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (exact) return;
			const view = leaf.view;
			if (!view) return;
			if (view.getViewType && view.getViewType() !== 'markdown') return;
			if (view.editor && view.editor.cm === cm) exact = view;
		});
		if (exact) return exact;

		// 第二轮：DOM 包含关系兜底（例如 view.editor.cm 尚未就绪）
		let contained = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (contained) return;
			const view = leaf.view;
			if (!view || !view.containerEl || !cm.dom) return;
			if (view.getViewType && view.getViewType() !== 'markdown') return;
			if (view.containerEl.contains(cm.dom)) contained = view;
		});
		return contained;
	}

	attachEditor(cm) {
		if (!cm || !cm.state) return;
		let view = this.cmViews.get(cm);
		if (!view) {
			view = this.findMarkdownViewForCm(cm);
			if (view) this.cmViews.set(cm, view);
		}
		if (!view || !view.file) return;
		this.bindScrollAnchor(cm);
		const path = view.file.path;
		const binding = this.cmBindings.get(cm);
		const value = cm.state.field(nrStateField, false);
		// Obsidian 重载外部文件时可能整体重建 EditorState：StateField 会被重新
		// create 成空值，但 EditorView 与绑定都还在。只看绑定会误判「已加载」，
		// 后续任何操作都会把空状态写回磁盘 —— 所以必须同时检查 state 是否已绑定。
		const bound = !!(value && value.key === path);
		if (binding && binding.path === path && (bound || binding.promise)) return;
		const next = { path, token: 0, promise: null };
		this.cmBindings.set(cm, next);
		const done = () => {
			next.promise = null;
		};
		next.promise = this.loadInto(cm, path, next).then(done, done);
	}

	async loadInto(cm, path, binding) {
		const b = binding || this.cmBindings.get(cm);
		if (b) b.token += 1;
		const token = b ? b.token : 0;
		const data = await this.store.load(path);
		if (b && b.token !== token) return;
		// 注意：这里不再用 value.key === path 提前返回。
		// 绑定表本身已保证同一实例只加载一次；而插件重载后绑定表是新的，
		// 此时编辑器里可能还留着上一次的 key，提前返回就会跳过读盘。
		cm.dispatch({
			effects: nrEffectPatch.of({
				key: path,
				enabled: data.reviewEnabled === true,
				dim: data.dimConfirmed === true,
				autoMark: data.autoMarkOnScroll === true,
				noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
				statuses: this.settings.statuses,
				singleLineParagraphs: this.shouldSplitSingleLine(),
				marks: data.blockMarks || [],
				inlineMarks: data.inlineMarks || [],
			}),
		});

		// 重载插件时 Obsidian 可能还没把本扩展装回编辑器：此时 patch 会被
		// 直接丢弃，状态停在「未绑定」。稍后重试几次，别让标记一直不显示。
		const applied = cm.state.field(nrStateField, false);
		if (b) {
			if (applied && applied.key === path) {
				b.retries = 0;
			} else if ((b.retries || 0) < 6) {
				b.retries = (b.retries || 0) + 1;
				const win = nrGetDomEnv(cm.dom).win;
				win.setTimeout(() => {
					const cur = this.cmBindings.get(cm);
					if (cur !== b || b.token !== token) return;
					this.attachEditor(cm);
				}, 150);
			}
		}

		const view = this.cmViews.get(cm);
		if (view) this.refreshView(view);
	}

	async ensureReady(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return false;
		const cm = view && view.editor ? view.editor.cm : null;
		if (!cm || !view.file) return false;
		const path = view.file.path;
		let binding = this.cmBindings.get(cm);
		const current = cm.state.field(nrStateField, false);
		const storeReady = this.store.isLoaded(path) || this.store.isFailed(path);
		const bound = !!(current && current.key === path && storeReady);
		if (!binding || binding.path !== path || (!bound && !binding.promise)) {
			binding = { path, token: 0, promise: null };
			this.cmBindings.set(cm, binding);
			const done = () => {
				binding.promise = null;
			};
			binding.promise = this.loadInto(cm, path, binding).then(done, done);
		}
		// 必须等读盘 + patch 落地：否则动作会作用在空状态上，写盘时抹掉整篇标记
		if (binding.promise) {
			try {
				await binding.promise;
			} catch (e) {
				/* loadInto 内部已兜底 */
			}
		}
		const after = cm.state.field(nrStateField, false);
		if (after && after.nodesStale) {
			cm.dispatch({ effects: nrEffectPatch.of({ refreshNodes: true }) });
		}
		return true;
	}

	onEditorUpdate(update) {
		const cm = update.view;
		if (!this.cmViews.has(cm)) {
			const view = this.findMarkdownViewForCm(cm);
			if (view) this.cmViews.set(cm, view);
		}
		this.attachEditor(cm);
		const view = this.cmViews.get(cm);
		if (!view) return;
		if (update.docChanged) {
			const value = cm.state.field(nrStateField, false);
			// 外部改写会让编辑器整体重排，先记下变更前的锚点再恢复
			if (value && value.enabled && value.externalBulk && this.settings.preserveScrollOnExternalEdit) {
				this.restoreScroll(view, value);
			}
		}
		this.scheduleRefresh(view);
		if (update.docChanged) this.persistView(view, { fromDocChange: true });
	}

	scheduleRefresh(view) {
		if (view.__nrRaf) return;
		const win = nrGetDomEnv(view.contentEl).win;
		view.__nrRafWin = win;
		view.__nrRaf = win.requestAnimationFrame(() => {
			view.__nrRaf = 0;
			view.__nrRafWin = null;
			this.refreshView(view);
		});
	}

	persistView(view, opts) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value || !view.file) return;
		const path = view.file.path;
		const cm = view.editor && view.editor.cm;
		// 尚未从磁盘读完（插件刚重载 / 首次打开）→ 一律不写，
		// 否则会把「空状态」当成用户操作写回去，抹掉整篇标记
		if (!this.store.isLoaded(path)) return;
		// 本视图还没把磁盘数据装进来（新建 / 被重建）→ 写回去就是清空
		if (value.key !== path) return;

		// 同一篇笔记可能同时开在主窗口与浮窗。外部改写会让两个视图同时收到
		// 文档变更，陈旧的那个视图会把另一边的标记整体覆盖掉。
		// 文档变更只让「正在编辑的那个视图」写盘，其余视图随后从磁盘同步。
		if (opts && opts.fromDocChange && cm && !cm.hasFocus && this.hasFocusedSibling(path, cm)) {
			return;
		}
		let data = this.store.get(path);
		if (!data) {
			data = this.store.emptyData(path);
			this.store.cache.set(path, data);
		}
		// 外部改写让标记缩水：覆盖前先把旧数据留一份，避免用户数据被静默抹掉
		if (value.externalDrop && value.externalDrop.lost > 0) {
			this.backupBeforeOverwrite(path, value.externalDrop);
		}
		data.filePath = path;
		data.reviewEnabled = !!value.enabled;
		data.dimConfirmed = !!value.dim;
		data.autoMarkOnScroll = !!value.autoMark;
		data.noteMemo = typeof value.noteMemo === 'string' ? value.noteMemo : '';
		data.blockMarks = value.marks.map(nrStripRuntimeFields);
		data.inlineMarks = value.inlineMarks.map(nrStripRuntimeFields);
		this.store.scheduleSave(path, 500);
		this.syncSiblingViews(path, cm);
	}

	/** 同一文件是否还有另一个正在编辑的视图 */
	hasFocusedSibling(path, cm) {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file || view.file.path !== path) continue;
			const other = view.editor && view.editor.cm;
			if (!other || other === cm) continue;
			if (other.hasFocus) return true;
		}
		return false;
	}

	/** 把刚写盘的数据推给同一文件的其它视图，避免它们停留在旧标记上 */
	syncSiblingViews(path, sourceCm) {
		const data = this.store.get(path);
		if (!data) return;
		const flags = {
			enabled: data.reviewEnabled === true,
			dim: data.dimConfirmed === true,
			autoMark: data.autoMarkOnScroll === true,
			noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
		};
		const want = nrMarkSignature(data.blockMarks, data.inlineMarks, flags);
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file || view.file.path !== path) continue;
			const cm = view.editor && view.editor.cm;
			if (!cm || cm === sourceCm) continue;
			const value = cm.state.field(nrStateField, false);
			if (!value) continue;
			const have = nrMarkSignature(value.marks, value.inlineMarks, {
				enabled: value.enabled === true,
				dim: value.dim === true,
				autoMark: value.autoMark === true,
				noteMemo: typeof value.noteMemo === 'string' ? value.noteMemo : '',
			});
			if (have === want) continue;
			this.cmBindings.set(cm, { path, token: 0, promise: null });
			cm.dispatch({
				effects: nrEffectPatch.of({
					key: path,
					enabled: flags.enabled,
					dim: flags.dim,
					autoMark: flags.autoMark,
					noteMemo: flags.noteMemo,
					statuses: this.settings.statuses,
					marks: data.blockMarks || [],
					inlineMarks: data.inlineMarks || [],
				}),
			});
		}
	}

	/* ------------------------------------------------------------ 段落操作 */

	makeBlockMark(node, statusId) {
		const now = Date.now();
		return {
			id: nrUid('bm'),
			statusId: statusId || null,
			note: '',
			resolved: false,
			startLine: node.startLine,
			blockType: node.type,
			headingPath: node.headingPath.slice(),
			fingerprint: node.fingerprint,
			textHash: node.textHash,
			isOrphaned: false,
			createdAt: now,
			updatedAt: now,
		};
	}

	dispatchMarks(view, marks, extra) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField, false);
		const patch = Object.assign({ marks, statuses: this.settings.statuses }, extra || {});
		if (value && !value.enabled) patch.enabled = true;
		cm.dispatch({ effects: nrEffectPatch.of(patch) });
		this.persistView(view);
		this.refreshView(view);
	}

	async setBlockStatus(view, nodeIndex, statusId, opts) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		if (nodeIndex < 0 || nodeIndex >= value.nodes.length) return;
		if (opts && opts.shiftKey) {
			const anchor = this.lastGutterAnchor;
			if (
				anchor &&
				view.file &&
				anchor.path === view.file.path &&
				anchor.nodeIndex >= 0 &&
				anchor.nodeIndex < value.nodes.length
			) {
				return this.setBlockStatusRange(view, anchor.nodeIndex, nodeIndex, statusId);
			}
		}
		const marks = value.marks.map(nrCloneMark);
		const existing = marks.find((m) => m._nodeIndex === nodeIndex);
		const target = statusId;
		let cleared = false;

		if (existing && existing.statusId === target) {
			existing.statusId = null;
			existing.updatedAt = Date.now();
			cleared = true;
			if (!existing.note) {
				const at = marks.indexOf(existing);
				if (at >= 0) marks.splice(at, 1);
			}
		} else if (existing) {
			existing.statusId = target;
			existing.updatedAt = Date.now();
		} else {
			const node = value.nodes[nodeIndex];
			marks.push(this.makeBlockMark(node, target));
		}
		this.dispatchMarks(view, marks);
		if (view.file) this.lastGutterAnchor = { path: view.file.path, nodeIndex, cleared };
	}

	async setBlockStatusRange(view, fromIndex, toIndex, statusId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const len = value.nodes.length;
		if (!len || fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len) return;

		const lo = Math.min(fromIndex, toIndex);
		const hi = Math.max(fromIndex, toIndex);
		const now = Date.now();
		const marks = value.marks.map(nrCloneMark);
		const byIdx = new Map();
		for (const m of marks) {
			if (m._nodeIndex >= 0) byIdx.set(m._nodeIndex, m);
		}
		const pruned = new Set();

		const hasAncestorInRange = (idx) => {
			let p = value.nodes[idx].parentIndex;
			let guard = 0;
			while (p !== null && p !== undefined && guard < 10000) {
				guard += 1;
				if (p >= lo && p <= hi) return true;
				p = value.nodes[p].parentIndex;
			}
			return false;
		};

		for (let i = lo; i <= hi; i++) {
			const existing = byIdx.get(i);
			if (statusId === null || hasAncestorInRange(i)) {
				if (existing) {
					existing.statusId = null;
					existing.updatedAt = now;
					if (!existing.note) pruned.add(existing);
				}
			} else if (existing) {
				existing.statusId = statusId;
				existing.updatedAt = now;
			} else {
				const created = this.makeBlockMark(value.nodes[i], statusId);
				marks.push(created);
				byIdx.set(i, created);
			}
		}

		const nextMarks = pruned.size ? marks.filter((m) => !pruned.has(m)) : marks;
		this.dispatchMarks(view, nextMarks);
		if (view.file) this.lastGutterAnchor = { path: view.file.path, nodeIndex: toIndex, cleared: statusId === null };
	}

	async setBlockNote(view, nodeIndex, text, markId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const trimmed = String(text == null ? '' : text).trim();
		const marks = value.marks.map(nrCloneMark);
		const existing = markId
			? marks.find((m) => m.id === markId)
			: marks.find((m) => m._nodeIndex === nodeIndex);

		if (!trimmed) {
			if (!existing) return;
			existing.note = '';
			existing.resolved = false;
			existing.updatedAt = Date.now();
			if (!existing.statusId) {
				const at = marks.indexOf(existing);
				if (at >= 0) marks.splice(at, 1);
			}
		} else if (existing) {
			const hadNote = !!(existing.note && String(existing.note).trim());
			existing.note = trimmed;
			existing.updatedAt = Date.now();
			// 仅在「从无到有新增备注」时重置未解决并触发自动标态；改已有备注措辞保持原 resolved 与段落状态
			if (!hadNote) {
				existing.resolved = false;
				const targetId = this.autoNoteStatusId();
				if (targetId && existing._nodeIndex >= 0) {
					const eff = value.effective[existing._nodeIndex];
					const alreadyActionable = !!(
						eff &&
						eff.statusId &&
						!nrIsDoneStatus(value.statuses, eff.statusId)
					);
					if (!alreadyActionable) existing.statusId = targetId;
				}
			}
		} else {
			if (nodeIndex < 0 || nodeIndex >= value.nodes.length) return;
			const node = value.nodes[nodeIndex];
			const mark = this.makeBlockMark(node, null);
			mark.note = trimmed;
			const targetId = this.autoNoteStatusId();
			if (targetId) {
				const eff = value.effective[nodeIndex];
				const alreadyActionable = !!(
					eff &&
					eff.statusId &&
					!nrIsDoneStatus(value.statuses, eff.statusId)
				);
				if (!alreadyActionable) mark.statusId = targetId;
			}
			marks.push(mark);
		}
		this.dispatchMarks(view, marks);
	}

	async clearBlockMark(view, nodeIndex) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const marks = value.marks
			.filter((m) => !(m._nodeIndex === nodeIndex))
			.map(nrCloneMark);
		this.dispatchMarks(view, marks);
	}

	openBlockNote(view, nodeIndex, anchorEl, markId, rect) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const mark = markId
			? value.marks.find((m) => m.id === markId)
			: value.marks.find((m) => m._nodeIndex === nodeIndex);
		const node = nodeIndex >= 0 ? value.nodes[nodeIndex] : null;
		const idx = mark ? mark._nodeIndex : nodeIndex;
		if (idx < 0 && !mark) return;
		const expectedPath = view.file ? view.file.path : '';
		const guard = (fn) => (...args) => {
			if (!view.file || view.file.path !== expectedPath) return;
			return fn(...args);
		};

		nrOpenCommentPopover({
			anchorEl: anchorEl || view.contentEl,
			rect,
			title: nrT('popover.blockNoteTitle'),
			excerpt: node
				? nrTruncate(nrStripMarkdown(node.rawHeadLine) || node.rawHeadLine.trim(), 140)
				: mark
				? nrTruncate(mark.fingerprint || '', 140)
				: '',
			initialText: mark ? mark.note : '',
			isResolved: !!(mark && mark.resolved),
			allowResolve: !!(mark && mark.note),
			allowDelete: !!(mark && mark.note),
			onSubmit: guard((text) => this.setBlockNote(view, idx, text, mark ? mark.id : null)),
			onResolve: guard(() => this.toggleBlockNoteResolved(view, idx, mark ? mark.id : null)),
			onDelete: guard(() => {
				if (!mark || !mark.note) return;
				const prevMark = nrCloneMark(mark);
				const prevNote = mark.note;
				const prevResolved = mark.resolved === true;
				this.setBlockNote(view, idx, '', mark.id);
				nrShowActionNotice(
					nrT('notice.noteDeleted'),
					nrT('notice.undoBtn'),
					async () => {
						if (!view.file || view.file.path !== expectedPath) return;
						if (!(await this.ensureReady(view))) return;
						const cm = view.editor && view.editor.cm;
						if (!cm) return;
						const cur = cm.state.field(nrStateField);
						const marks = cur.marks.map(nrCloneMark);
						const existing = marks.find(
							(m) => m.id === prevMark.id || (idx >= 0 && m._nodeIndex === idx)
						);
						if (existing) {
							existing.note = prevNote;
							existing.resolved = prevResolved;
							existing.updatedAt = Date.now();
						} else {
							prevMark.note = prevNote;
							prevMark.resolved = prevResolved;
							prevMark.updatedAt = Date.now();
							marks.push(prevMark);
						}
						this.dispatchMarks(view, marks);
						new Notice(nrT('notice.noteRestored'), 2500);
					},
					8000
				);
			}),
		});
	}

	/* ------------------------------------------------------------ 划词操作 */

	makeInlineMark(state, value, from, to, styles, color, comment) {
		const text = state.doc.toString();
		const coords = nrComputeInlineCoords(text, from, to);
		const selectedText = text.slice(from, to);
		const nodeIdx = nrFindNodeIndexForPos(value.nodes, from);
		const node = value.nodes[nodeIdx];
		let occurrenceIndex = 0;
		let at = text.indexOf(selectedText);
		while (at !== -1 && at < from) {
			occurrenceIndex += 1;
			at = text.indexOf(selectedText, at + 1);
		}
		const now = Date.now();
		const styleList = Array.isArray(styles) ? styles.filter(Boolean) : styles ? [styles] : [];
		return {
			id: nrUid('im'),
			styles: styleList,
			color: color || NR_PRESET_COLORS[0],
			comment: comment || '',
			resolved: false,
			startLine: coords.startLine,
			startChar: coords.startChar,
			endLine: coords.endLine,
			endChar: coords.endChar,
			selectedText,
			contextBefore: text.slice(Math.max(0, from - 40), from),
			contextAfter: text.slice(to, Math.min(text.length, to + 40)),
			headingPath: node ? node.headingPath.slice() : [],
			occurrenceIndex,
			isOrphaned: false,
			createdAt: now,
			updatedAt: now,
		};
	}

	dispatchInline(view, inlineMarks, extra) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField, false);
		const patch = Object.assign({ inlineMarks, statuses: this.settings.statuses }, extra || {});
		if (value && !value.enabled) patch.enabled = true;
		cm.dispatch({ effects: nrEffectPatch.of(patch) });
		this.persistView(view);
		this.refreshView(view);
	}

	/** 写入非空行内批注时，按设置计算所属段落的新 marks（已有未完成态则不动） */
	applyAutoStatusForInline(value, fromPos, toPos, targetId) {
		if (!targetId || !value || !value.nodes || !value.nodes.length) return null;
		const start = typeof fromPos === 'number' ? fromPos : -1;
		const end = typeof toPos === 'number' && toPos >= start ? toPos : start;
		if (start < 0) return null;
		let nodeIdx = -1;
		for (let i = 0; i < value.nodes.length; i++) {
			const n = value.nodes[i];
			if (n.to < start) continue;
			if (n.from > end) break;
			if (end > start && n.to === start) continue;
			nodeIdx = i;
			break;
		}
		if (nodeIdx < 0) return null;
		const eff = value.effective && value.effective[nodeIdx];
		if (eff && eff.statusId && !nrIsDoneStatus(value.statuses, eff.statusId)) return null;
		const marks = value.marks.map(nrCloneMark);
		const existing = marks.find((m) => m._nodeIndex === nodeIdx);
		if (existing) {
			existing.statusId = targetId;
			existing.updatedAt = Date.now();
		} else {
			marks.push(this.makeBlockMark(value.nodes[nodeIdx], targetId));
		}
		return marks;
	}

	/**
	 * 对当前选区施加/更新划词标记。
	 * @param {object} viewOrCm MarkdownView 或 CM6 EditorView
	 * @param {string|null} style 目标样式；null = 保留已有样式（没有则 highlight）
	 * @param {string|null} color 目标颜色；null = 保留已有颜色
	 * @param {{toggle?:boolean}} [opts] toggle=true 时「同款同色再点一次」取消该标记
	 */
	/**
	 * 对当前选区施加 / 叠加 / 取消划词样式。
	 * @param {object} viewOrCm MarkdownView 或 CM6 EditorView
	 * @param {string|null} style 目标样式；null = 只调色（保留已有样式，没有则 highlight）
	 * @param {string|null} color 目标颜色；null = 保留已有颜色
	 * @param {{toggle?:boolean}} [opts] toggle=true 时对已存在的同一样式做「再点取消」
	 */
	async applyInlineStyle(viewOrCm, style, color, opts) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const cm0 = view.editor && view.editor.cm;
		if (!cm0) return;
		const sel0 = cm0.state.selection.main;
		if (sel0.from === sel0.to) return;
		const from0 = sel0.from;
		const to0 = sel0.to;
		if (!(await this.ensureReady(view))) return;

		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.map(nrCloneMark);
		const toggle = !!(opts && opts.toggle);
		const exact = inline.find((m) => !m.isOrphaned && m._from === from0 && m._to === to0);
		const covering = exact
			? null
			: inline.find((m) => m._from <= from0 && m._to >= to0 && !m.isOrphaned);
		// 选区落在已有标记内部时：
		//   · 只调色 → 改覆盖它的那条
		//   · 取消已激活样式 → 也从覆盖它的那条上移除
		let existing = exact;
		if (!existing && covering) {
			if (!style) existing = covering;
			else if (toggle && nrInlineStylesOf(covering).indexOf(style) >= 0) existing = covering;
		}

		if (existing) {
			const current = nrInlineStylesOf(existing);
			let nextStyles;
			if (style) {
				nextStyles = toggle ? nrToggleStyleInList(current, style) : current.concat([style]);
			} else {
				nextStyles = current.length ? current.slice() : ['highlight'];
			}
			// 去重保序
			nextStyles = nextStyles.filter((x, i, arr) => arr.indexOf(x) === i);

			existing.styles = nextStyles;
			delete existing.style;
			existing.color = color || existing.color || NR_PRESET_COLORS[0];
			existing.updatedAt = Date.now();

			const hasComment = !!(existing.comment && String(existing.comment).trim());
			if (!nextStyles.length && !hasComment) {
				const at = inline.indexOf(existing);
				if (at >= 0) inline.splice(at, 1);
			}
		} else {
			const initial = style ? [style] : ['highlight'];
			inline.push(
				this.makeInlineMark(
					cm.state,
					value,
					from0,
					to0,
					initial,
					color || NR_PRESET_COLORS[0],
					''
				)
			);
		}
		this.dispatchInline(view, inline);
	}

	/**
	 * 橡皮擦：清除与 [from, to] 有交集的划词标记。
	 * 无文字批注 → 直接移除；有文字批注 → 只清空视觉样式，保留批注与句末微章；
	 * 已是「纯批注」状态的再擦一次 → 彻底移除。
	 */
	async clearInlineMarksInRange(viewOrCm, from, to) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const next = [];
		let touched = 0;
		for (const mark of value.inlineMarks) {
			const overlaps =
				typeof mark._from === 'number' &&
				typeof mark._to === 'number' &&
				mark._from < to &&
				mark._to > from;
			if (!overlaps) {
				next.push(nrCloneMark(mark));
				continue;
			}
			touched += 1;
			const hasComment = !!(mark.comment && String(mark.comment).trim());
			const hasStyles = nrInlineStylesOf(mark).length > 0;
			if (!hasComment) continue;
			if (!hasStyles) continue;
			const copy = nrCloneMark(mark);
			copy.styles = [];
			delete copy.style;
			copy.updatedAt = Date.now();
			next.push(copy);
		}
		if (!touched) return;
		this.dispatchInline(view, next);
	}

	/**
	 * 段落「已解决 / 未解决」原子切换：
	 * - 标为已解决：resolved=true，且 issue/pending → done 状态
	 * - 撤回未解决：resolved=false，且 done → issue 状态
	 * 一次 dispatch 完成，避免 setBlockStatus + setBlockResolved 互相覆盖。
	 */
	/** 仅切换段落备注本身的「已解决 / 未解决」状态，不改动段落审阅状态 */
	async toggleBlockNoteResolved(viewOrCm, nodeIndex, markId) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const marks = value.marks.map(nrCloneMark);
		const mark = markId
			? marks.find((m) => m.id === markId)
			: marks.find((m) => m._nodeIndex === nodeIndex);
		if (!mark || !String(mark.note || '').trim()) return;
		mark.resolved = !mark.resolved;
		mark.updatedAt = Date.now();
		this.dispatchMarks(view, marks);
	}

	async toggleBlockActionResolved(viewOrCm, nodeIndex) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const node = value.nodes[nodeIndex];
		if (!node) return;

		const doneId = this.doneStatusId();
		const issueId = this.issueStatusId();
		const marks = value.marks.map(nrCloneMark);
		let mark = marks.find((m) => m._nodeIndex === nodeIndex);

		const isResolved = nrIsBlockActionResolved(value, nodeIndex, mark);
		if (!mark) {
			// 继承态条目（如父标题标了有问题）：先落一条显式标记再切
			if (isResolved) {
				mark = this.makeBlockMark(node, issueId);
				mark.resolved = false;
			} else {
				mark = this.makeBlockMark(node, doneId);
				mark.resolved = true;
			}
			marks.push(mark);
		} else if (isResolved) {
			mark.resolved = false;
			if (nrIsDoneStatus(value.statuses, mark.statusId) && issueId) mark.statusId = issueId;
			else if (!mark.statusId && issueId) mark.statusId = issueId;
			mark.updatedAt = Date.now();
		} else {
			mark.resolved = true;
			if (doneId) mark.statusId = doneId;
			mark.updatedAt = Date.now();
		}
		this.dispatchMarks(view, marks);
	}

	openInlineCommentForSelection(view, rect) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor && view.editor.cm;
		if (!cm) return;
		const sel = cm.state.selection.main;
		if (sel.from === sel.to) return;
		const value = cm.state.field(nrStateField, false);
		if (!value) return;
		const existingMark = value.inlineMarks.find((m) => !m.isOrphaned && m._from === sel.from && m._to === sel.to);
		if (existingMark) {
			this.openInlineEditor(view, existingMark.id, cm.dom, rect);
			return;
		}
		const expectedPath = view.file ? view.file.path : '';
		const selectedText = cm.state.doc.sliceString(sel.from, sel.to);
		const { doc, win } = nrGetDomEnv(cm.dom);
		nrOpenCommentPopover({
			anchorEl: cm.dom,
			doc,
			win,
			rect,
			title: nrT('popover.inlineCommentTitle'),
			excerpt: `「${nrTruncate(selectedText, 80)}」`,
			initialText: '',
			onSubmit: async (text) => {
				if (!text) return;
				if (!view.file || view.file.path !== expectedPath) return;
				if (!(await this.ensureReady(view))) return;
				if (!view.file || view.file.path !== expectedPath) return;
				const state = view.editor.cm.state;
				const current = state.field(nrStateField);
				const from = nrClamp(sel.from, 0, state.doc.length);
				const to = nrClamp(sel.to, 0, state.doc.length);
				if (to <= from) return;
				const inline = current.inlineMarks.map(nrCloneMark);
				const existing = inline.find((m) => m._from === from && m._to === to);
				let addedNewComment = false;
				if (existing) {
					const hadComment = !!(existing.comment && String(existing.comment).trim());
					existing.comment = text;
					if (!hadComment) {
						existing.resolved = false;
						addedNewComment = true;
					}
					existing.updatedAt = Date.now();
				} else {
					addedNewComment = true;
					inline.push(
						this.makeInlineMark(
							state,
							current,
							from,
							to,
							['highlight'],
							nrToolbarColor || NR_PRESET_COLORS[0],
							text
						)
					);
				}
				const nextMarks = addedNewComment
					? this.applyAutoStatusForInline(current, from, to, this.autoInlineCommentStatusId())
					: null;
				this.dispatchInline(view, inline, nextMarks ? { marks: nextMarks } : null);
			},
		});
	}

	openInlineEditor(viewOrCm, markId, anchorEl, rect) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const mark = value.inlineMarks.find((m) => m.id === markId);
		if (!mark) return;
		const expectedPath = view.file ? view.file.path : '';
		const guard = (fn) => (...args) => {
			if (!view.file || view.file.path !== expectedPath) return;
			return fn(...args);
		};
		nrOpenCommentPopover({
			anchorEl: anchorEl || view.contentEl,
			rect,
			title: nrT('popover.inlineCommentTitle'),
			excerpt: `「${nrTruncate(mark.selectedText, 90)}」`,
			initialText: mark.comment,
			isResolved: mark.resolved === true,
			allowResolve: !!(mark.comment && String(mark.comment).trim()),
			allowDelete: true,
			onSubmit: guard((text) => this.setInlineComment(view, markId, text)),
			onResolve: guard(() => this.toggleInlineResolved(view, markId)),
			onDelete: guard(() => {
				const prevMark = nrCloneMark(mark);
				this.deleteInline(view, markId);
				nrShowActionNotice(
					nrT('notice.inlineDeleted'),
					nrT('notice.undoBtn'),
					async () => {
						if (!view.file || view.file.path !== expectedPath) return;
						if (!(await this.ensureReady(view))) return;
						const cm = view.editor && view.editor.cm;
						if (!cm) return;
						const cur = cm.state.field(nrStateField);
						const inline = cur.inlineMarks.map(nrCloneMark);
						if (!inline.some((m) => m.id === prevMark.id)) {
							inline.push(prevMark);
							this.dispatchInline(view, inline);
						}
						new Notice(nrT('notice.inlineRestored'), 2500);
					},
					8000
				);
			}),
		});
	}

	async setInlineComment(view, markId, text) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.map(nrCloneMark);
		const mark = inline.find((m) => m.id === markId);
		if (!mark) return;
		const hadComment = !!(mark.comment && String(mark.comment).trim());
		mark.comment = String(text || '').trim();
		// 清空纯批注文字且无任何视觉样式 → 直接移除，不留正文中不可见的空壳记录
		if (!mark.comment && nrInlineStylesOf(mark).length === 0) {
			const at = inline.indexOf(mark);
			if (at >= 0) inline.splice(at, 1);
			this.dispatchInline(view, inline);
			return;
		}
		// 仅改措辞 → 保留原「已解决 / 未解决」状态；从无到有新增批注 → 重新打开并按需自动标记所属段落
		if (!hadComment) mark.resolved = false;
		mark.updatedAt = Date.now();
		const nextMarks =
			!hadComment && mark.comment && !mark.isOrphaned && typeof mark._from === 'number'
				? this.applyAutoStatusForInline(value, mark._from, mark._to, this.autoInlineCommentStatusId())
				: null;
		this.dispatchInline(view, inline, nextMarks ? { marks: nextMarks } : null);
	}

	async toggleInlineResolved(view, markId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.map(nrCloneMark);
		const mark = inline.find((m) => m.id === markId);
		if (!mark) return;
		mark.resolved = !mark.resolved;
		mark.updatedAt = Date.now();
		this.dispatchInline(view, inline);
	}

	async deleteInline(view, markId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.filter((m) => m.id !== markId).map(nrCloneMark);
		this.dispatchInline(view, inline);
	}

	/* ------------------------------------------------------------ 抽屉动作 */

	/** 抽屉卡片 / 弹窗共用：已解决 ↔ 未解决 双向切换 */
	resolveItem(view, kind, id, opts) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		if (kind === 'inline') {
			this.toggleInlineResolved(view, id);
			return;
		}
		let nodeIndex = -1;
		if (id && id.indexOf('node_') === 0) nodeIndex = parseInt(id.slice(5), 10);
		else {
			const mark = value.marks.find((m) => m.id === id);
			if (mark) nodeIndex = mark._nodeIndex;
		}
		if (nodeIndex < 0) return;
		if (opts && opts.noteOnly) {
			this.toggleBlockNoteResolved(view, nodeIndex, id && id.indexOf('node_') !== 0 ? id : null);
			return;
		}
		this.toggleBlockActionResolved(view, nodeIndex);
	}

	editItem(view, kind, id, anchorEl) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (kind === 'inline') {
			this.openInlineEditor(view, id, anchorEl);
			return;
		}
		const value = nrViewState(view);
		if (!value) return;
		let nodeIndex = -1;
		let mark = null;
		if (id && id.indexOf('node_') === 0) nodeIndex = parseInt(id.slice(5), 10);
		else {
			mark = value.marks.find((m) => m.id === id) || null;
			if (mark) nodeIndex = mark._nodeIndex;
		}
		if (nodeIndex < 0) {
			if (mark && String(mark.note || '').trim()) {
				this.openBlockNote(view, -1, anchorEl, mark.id);
				return;
			}
			new Notice(nrT('notice.blockUnlocated'));
			return;
		}
		this.openBlockNote(view, nodeIndex, anchorEl, id.indexOf('node_') === 0 ? null : id);
	}

	deleteItem(view, kind, id) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (kind === 'inline') {
			this.deleteInline(view, id);
			return;
		}
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const marks = value.marks.filter((m) => m.id !== id).map(nrCloneMark);
		this.dispatchMarks(view, marks);
	}

	jumpToItem(view, kind, id) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		if (kind === 'inline') {
			const mark = value.inlineMarks.find((m) => m.id === id);
			if (!mark) return;
			if (mark.isOrphaned || typeof mark._from !== 'number') {
				new Notice(nrT('notice.inlineOrphaned'));
				return;
			}
			this.pulseRange(view, mark._from, mark._to);
			return;
		}
		let nodeIndex = -1;
		if (id && id.indexOf('node_') === 0) nodeIndex = parseInt(id.slice(5), 10);
		else {
			const mark = value.marks.find((m) => m.id === id);
			if (mark) nodeIndex = mark._nodeIndex;
		}
		if (nodeIndex < 0) {
			new Notice(nrT('notice.blockOrphaned'));
			return;
		}
		this.jumpToBlock(view, nodeIndex);
	}

	/* ------------------------------------------------------------ 跳转/脉冲 */

	pulseRange(view, from, to) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor.cm;
		const win = nrGetDomEnv(cm.dom).win;
		cm.dispatch({
			selection: { anchor: from },
			effects: [
				nrCMView.EditorView.scrollIntoView(from, { y: 'center' }),
				nrEffectPulse.of({ from, to }),
			],
		});
		cm.focus();
		win.setTimeout(() => {
			try {
				cm.dispatch({ effects: nrEffectPulse.of(null) });
			} catch (e) {
				/* 编辑器已销毁 */
			}
		}, 1300);
	}

	jumpToBlock(view, nodeIndex) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const node = value.nodes[nodeIndex];
		if (!node) return;
		this.pulseRange(view, node.from, node.to);
	}

	jumpToNextUnreviewed(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const head = cm.state.selection.main.head;
		const candidates = value.nodes.filter(
			(n) => nrIsSubstantiveBlock(n) && !value.effective[n.index].statusId
		);
		if (!candidates.length) {
			new Notice(nrT('notice.noUnmarked'));
			return;
		}
		const next = candidates.find((n) => n.from > head) || candidates[0];
		this.jumpToBlock(view, next.index);
	}

	jumpToPrevUnreviewed(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const head = cm.state.selection.main.head;
		const candidates = value.nodes.filter(
			(n) => nrIsSubstantiveBlock(n) && !value.effective[n.index].statusId
		);
		if (!candidates.length) {
			new Notice(nrT('notice.noUnmarked'));
			return;
		}
		const prev = candidates.filter((n) => n.from < head).pop() || candidates[candidates.length - 1];
		this.jumpToBlock(view, prev.index);
	}

	/**
	 * 顶栏筛选胶囊：循环跳到下一处对应类型的条目并脉冲定位。
	 * @param {string} kind 任意 status.id，或 'inline'
	 */
	jumpToNextOfKind(viewOrCm, kind) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const value = nrViewState(view);
		const cm = view.editor && view.editor.cm;
		if (!value || !cm) return;
		const head = cm.state.selection.main.head;
		const targets = [];

		if (kind === 'inline') {
			for (const mark of value.marks) {
				if (mark._nodeIndex < 0 || !String(mark.note || '').trim() || mark.resolved) continue;
				const node = value.nodes[mark._nodeIndex];
				if (node) targets.push({ from: node.from, to: node.to });
			}
			for (const mark of value.inlineMarks) {
				if (!nrInlineIsPending(mark) || mark.isOrphaned || typeof mark._from !== 'number') continue;
				targets.push({ from: mark._from, to: mark._to });
			}
		} else {
			for (let i = 0; i < value.nodes.length; i++) {
				const eff = value.effective[i];
				if (!eff || eff.statusId !== kind) continue;
				// 跳过同状态继承的子孙节点，点击胶囊时按块级区块逐处跳转
				const parentIdx = value.nodes[i].parentIndex;
				if (
					eff.source === 'inherited' &&
					parentIdx !== null &&
					parentIdx !== undefined &&
					value.effective[parentIdx] &&
					value.effective[parentIdx].statusId === kind
				) {
					continue;
				}
				targets.push({ from: value.nodes[i].from, to: value.nodes[i].to });
			}
		}

		const status = kind === 'inline' ? null : nrStatusById(value.statuses, kind);
		const label = kind === 'inline' ? nrT('topbar.comments') : status ? status.label : kind;
		if (!targets.length) {
			new Notice(nrT('notice.noKind', { label }));
			return;
		}
		targets.sort((a, b) => a.from - b.from);
		const next = targets.find((t) => t.from > head) || targets[0];
		this.pulseRange(view, next.from, next.to);
	}

	/** 跳转到整篇笔记最远的已标记位置（继续上次阅读进度） */
	jumpToFurthestMarked(viewOrCm) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const target = nrFindFurthestMarkedRange(value);
		if (!target) {
			new Notice(nrT('notice.noMarkedYet'));
			return;
		}
		this.pulseRange(view, target.from, target.to);
	}

	jumpToNextActionable(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const head = cm.state.selection.main.head;
		const targets = [];
		for (let i = 0; i < value.nodes.length; i++) {
			const eff = value.effective[i];
			const mark = value.explicitMap.get(i);
			const actionableStatus = eff.statusId && !nrIsDoneStatus(value.statuses, eff.statusId);
			if (actionableStatus || (mark && mark.note && !mark.resolved)) {
				targets.push({ from: value.nodes[i].from, to: value.nodes[i].to, kind: 'block', index: i });
			}
		}
		for (const mark of value.inlineMarks) {
			if (!nrInlineIsPending(mark)) continue;
			if (mark.isOrphaned || typeof mark._from !== 'number') continue;
			targets.push({ from: mark._from, to: mark._to, kind: 'inline', id: mark.id });
		}
		if (!targets.length) {
			new Notice(nrT('notice.noActionable'));
			return;
		}
		targets.sort((a, b) => a.from - b.from);
		const next = targets.find((t) => t.from > head) || targets[0];
		this.pulseRange(view, next.from, next.to);
	}

	/* ------------------------------------------------------------ 模式/弱化 */

	async toggleReviewMode(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!nrViewIsSource(view)) {
			new Notice(nrT('notice.readingViewUnsupported'), 4000);
			return;
		}
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const next = !value.enabled;
		cm.dispatch({
			effects: nrEffectPatch.of({ enabled: next, statuses: this.settings.statuses }),
		});
		if (!next && view.file && nrIsMemoPopoverOpenFor(view.file.path)) nrCloseActivePopover();
		this.persistView(view);
		this.refreshView(view);
		if (next) new Notice(nrT('notice.reviewEnabled'), 2000);
	}

	async toggleDim(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		cm.dispatch({ effects: nrEffectPatch.of({ dim: !value.dim }) });
		this.persistView(view);
		this.refreshView(view);
	}

	async setNoteMemo(viewOrCm, text) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		cm.dispatch({
			effects: nrEffectPatch.of({ noteMemo: String(text == null ? '' : text) }),
		});
		this.persistView(view);
		this.refreshView(view);
	}

	async setNoteMemoForPath(path, text, view) {
		if (!path) return;
		if (view && view.file && view.file.path === path) {
			await this.setNoteMemo(view, text);
			return;
		}
		const data = await this.store.load(path);
		if (this.store.isFailed(path) || !data) return;
		data.noteMemo = String(text == null ? '' : text);
		await this.store.saveNow(path);
		this.reloadPath(path);
	}

	async openNoteMemo(viewOrCm, anchorEl) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const value = nrViewState(view);
		if (!value) return;
		const key = view.file ? view.file.path : '';
		const syncMemoExpanded = (expanded) => {
			const shell = view.__nrShell;
			const btn = shell && shell.topbar && shell.topbar.querySelector ? shell.topbar.querySelector('[data-act="memo"]') : null;
			if (btn && typeof btn.setAttribute === 'function') {
				btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
			}
			if (btn && btn.classList && typeof btn.classList.toggle === 'function') {
				btn.classList.toggle('is-active', !!expanded);
			}
		};
		const containerEl =
			(view.contentEl &&
				typeof view.contentEl.querySelector === 'function' &&
				(view.contentEl.querySelector('.cm-scroller') ||
					view.contentEl.querySelector('.markdown-source-view'))) ||
			view.contentEl;
		nrOpenMemoPopover({
			anchorEl: anchorEl || view.contentEl,
			containerEl,
			key,
			plugin: this,
			sourcePath: this.currentSourcePath(view),
			width: this.settings.memoWidth,
			height: this.settings.memoHeight,
			position: this.settings.memoPosition,
			customPos: this.settings.memoCustomPos,
			initialText: value.noteMemo || '',
			onChange: (txt) => this.setNoteMemoForPath(key, txt, view),
			onMove: async (pos) => {
				if (!pos || !Number.isFinite(pos.rx) || !Number.isFinite(pos.ry)) return;
				this.settings.memoPosition = 'custom';
				this.settings.memoCustomPos = {
					rx: nrClamp(pos.rx, 0, 1),
					ry: nrClamp(pos.ry, 0, 1),
				};
				await this.saveSettings();
			},
			onResetPosition: async () => {
				this.settings.memoPosition = 'top-right';
				this.settings.memoCustomPos = null;
				await this.saveSettings();
				new Notice(nrT('memo.positionReset'), 2000);
			},
			onResize: async (w, h) => {
				const nextW = nrClamp(Math.round(w), 280, 720);
				const nextH = nrClamp(Math.round(h), 180, 640);
				if (nextW === this.settings.memoWidth && nextH === this.settings.memoHeight) return;
				this.settings.memoWidth = nextW;
				this.settings.memoHeight = nextH;
				await this.saveSettings();
			},
			onClose: () => syncMemoExpanded(false),
		});
		syncMemoExpanded(true);
	}

	toggleNoteMemo(viewOrCm, anchorEl) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const key = view.file ? view.file.path : '';
		if (key && nrIsMemoPopoverOpenFor(key)) {
			nrCloseActivePopover();
			return;
		}
		this.openNoteMemo(view, anchorEl);
	}

	/* -------------------------------------------------------- 批量与自动化 */

	/**
	 * 把剩余未标记段落一次性标为完成态。
	 * 用树形继承极简落标：只给「最外层未标记节点」打标，子树靠继承，
	 * 已有的「待定 / 有问题」显式状态优先级更高，不会被覆盖。
	 */
	async markRemainingAsDone(viewOrCm, targetStatusId) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const target = targetStatusId || this.doneStatusId();
		if (!target) {
			new Notice(nrT('notice.noDoneStatus'));
			return;
		}
		const remaining = value.progress.unmarked || 0;
		if (!remaining) {
			new Notice(nrT('notice.noUnmarked'));
			return;
		}

		const snapshot = {
			filePath: view.file ? view.file.path : null,
			reviewEnabled: value.enabled,
			dimConfirmed: value.dim,
			autoMarkOnScroll: value.autoMark,
			noteMemo: typeof value.noteMemo === 'string' ? value.noteMemo : '',
			blockMarks: value.marks.map(nrStripRuntimeFields),
			inlineMarks: value.inlineMarks.map(nrStripRuntimeFields),
		};

		// 1) 清掉显式「未标记」覆盖：有备注的只清状态，保留备注
		const marks = [];
		for (const mark of value.marks) {
			const copy = nrCloneMark(mark);
			if (copy.statusId === NR_UNMARKED) {
				if (String(copy.note || '').trim()) {
					copy.statusId = null;
					marks.push(copy);
				}
				continue;
			}
			marks.push(copy);
		}

		// 2) 用清完的状态重算，再挑最外层未标记节点
		const explicit = nrBuildExplicitMap(value.nodes, marks);
		const effective = nrComputeEffective(value.nodes, explicit);
		const derived = nrComputeDerived(value.nodes, explicit, effective, value.statuses);
		const picked = nrPickOutermostUnmarked(value.nodes, effective, derived);

		for (const idx of picked) {
			const existing = marks.find((m) => m._nodeIndex === idx);
			if (existing) {
				existing.statusId = target;
				existing.updatedAt = Date.now();
			} else {
				marks.push(this.makeBlockMark(value.nodes[idx], target));
			}
		}

		this.lastClear = snapshot;
		this.dispatchMarks(view, marks);
		const status = nrStatusById(value.statuses, target);
		this.showUndoNotice(
			nrT('notice.markRestDone', { count: remaining, label: status ? status.label : target })
		);
	}

	async toggleAutoMark(viewOrCm) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const next = !value.autoMark;
		cm.dispatch({ effects: nrEffectPatch.of({ autoMark: next }) });
		this.persistView(view);
		this.refreshView(view);
		new Notice(next ? nrT('notice.autoOn') : nrT('notice.autoOff'), 2500);
	}

	/* -------------------------------------------------------- 随阅读自动标记 */

	syncAutoMarkTimer(view) {
		if (!view) return;
		const cm = view.editor && view.editor.cm;
		const value = nrViewState(view);
		const on = !!(cm && value && value.enabled && value.autoMark && nrViewIsSource(view));
		if (!on) {
			this.stopAutoMarkTimer(view);
			return;
		}
		if (view.__nrAutoTimer && view.__nrAutoTimer.id) return;
		const { win } = nrGetDomEnv(cm.dom);
		const id = win.setInterval(() => this.autoMarkTick(view), 400);
		view.__nrAutoTimer = { win, id };
	}

	stopAutoMarkTimer(view) {
		const timer = view && view.__nrAutoTimer;
		if (!timer) return;
		try {
			timer.win.clearInterval(timer.id);
		} catch (e) {
			/* 窗口已关闭 */
		}
		view.__nrAutoTimer = null;
		view.__nrAutoSince = null;
	}

	/**
	 * 一次检查：只有当前窗口聚焦时才统计「连续完整可见 ≥1.5s」的块。
	 * @param {object} view
	 * @param {number} [now] 便于测试注入时间
	 */
	autoMarkTick(view, now) {
		const t = typeof now === 'number' ? now : Date.now();
		const cm = view && view.editor && view.editor.cm;
		if (!cm || !cm.state) return;
		// 编辑器已被销毁（标签页关闭）→ 停表，避免定时器空转
		if (cm.dom && cm.dom.isConnected === false) {
			this.stopAutoMarkTimer(view);
			return;
		}
		const { doc } = nrGetDomEnv(cm.dom);
		// 副屏 / 主窗口未聚焦时不自动打标，避免后台窗口悄悄改数据
		if (doc.hasFocus && !doc.hasFocus()) return;
		// 同一窗口左右分屏时，跳过非当前激活的窗格
		const activeView =
			this.app &&
			this.app.workspace &&
			this.app.workspace.activeLeaf &&
			this.app.workspace.activeLeaf.view;
		if (
			activeView &&
			activeView !== view &&
			activeView.contentEl &&
			activeView.contentEl.ownerDocument === doc
		) {
			return;
		}

		const value = cm.state.field(nrStateField, false);
		if (!value || !value.enabled || !value.autoMark) {
			this.stopAutoMarkTimer(view);
			return;
		}
		if (!view.__nrAutoSince) view.__nrAutoSince = new Map();

		const visible = this.collectVisibleBlocks(cm, value);
		const ready = nrPickDwellReady(visible, view.__nrAutoSince, t, 1500);
		if (!ready.length) return;

		const target = this.doneStatusId();
		if (!target) return;

		const marks = value.marks.map(nrCloneMark);
		let changed = false;
		for (const idx of ready) {
			if (!nrIsAutoMarkable(value, idx)) continue;
			const existing = marks.find((m) => m._nodeIndex === idx);
			if (existing) {
				existing.statusId = target;
				existing.updatedAt = t;
			} else {
				marks.push(this.makeBlockMark(value.nodes[idx], target));
			}
			changed = true;
		}
		if (!changed) return;
		// 一批只落一次标，避免高频重绘与写盘
		this.dispatchMarks(view, marks);
	}

	/** 当前视口内「完整可见」的候选块下标 */
	collectVisibleBlocks(cm, value) {
		const out = [];
		const scroll = cm.scrollDOM;
		if (!scroll || !cm.coordsAtPos || !cm.viewport || !cm.state) return out;
		const vp = scroll.getBoundingClientRect();
		if (!vp || vp.height <= 0) return out;

		let fromLine = 0;
		let toLine = Infinity;
		try {
			fromLine = cm.state.doc.lineAt(cm.viewport.from).number - 1;
			toLine = cm.state.doc.lineAt(cm.viewport.to).number - 1;
		} catch (e) {
			return out;
		}

		for (let i = 0; i < value.nodes.length; i++) {
			const node = value.nodes[i];
			if (node.endLine < fromLine || node.startLine > toLine) continue;
			if (!nrIsAutoMarkable(value, i)) continue;
			let top;
			let bottom;
			try {
				top = cm.coordsAtPos(node.from);
				bottom = cm.coordsAtPos(node.to);
			} catch (e) {
				continue;
			}
			if (!top || !bottom) continue;
			const tall = bottom.bottom - top.top > vp.height - 4;
			// 超长块：底部进入视口（含已滚过）即算可见
			const visible = tall
				? bottom.bottom <= vp.bottom + 1
				: top.top >= vp.top - 1 && bottom.bottom <= vp.bottom + 1;
			if (visible) out.push(i);
		}
		return out;
	}

	/* -------------------------------------------------- 外部改写：滚动位置 */

	bindScrollAnchor(cm) {
		if (!cm || cm.__nrAnchorBound || !cm.scrollDOM || !cm.scrollDOM.addEventListener) return;
		cm.__nrAnchorBound = true;
		const win = nrGetDomEnv(cm.dom).win;
		let timer = 0;
		// 滚动期间零 DOM 读写：captureAnchor 里有 getBoundingClientRect + posAtCoords，
		// 放进每帧 rAF 会造成强制同步重排（Layout Thrashing），滚轮必然一卡一卡。
		// 改成滚动停下 200ms 后采样一次 —— 记录下来的正是用户停留的位置。
		const onScroll = () => {
			if (timer) win.clearTimeout(timer);
			timer = win.setTimeout(() => {
				timer = 0;
				const view = this.cmViews.get(cm);
				if (!view) return;
				const value = nrViewState(view);
				if (!value || !value.enabled) return;
				this.captureAnchor(view);
			}, 200);
		};
		cm.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
		if (!this._scrollBindings) this._scrollBindings = [];
		this._scrollBindings.push(() => {
			cm.__nrAnchorBound = false;
			try {
				cm.scrollDOM.removeEventListener('scroll', onScroll);
				if (timer) win.clearTimeout(timer);
			} catch (e) {
				/* 忽略 */
			}
		});
	}

	/** 记录视口顶部所在的块（指纹优先，行号兜底）与 scrollTop */
	captureAnchor(view) {
		const cm = view && view.editor && view.editor.cm;
		if (!cm || !cm.state || !cm.scrollDOM || !cm.contentDOM || !cm.posAtCoords) return;
		const vp = cm.scrollDOM.getBoundingClientRect();
		const contentRect = cm.contentDOM.getBoundingClientRect();
		let pos = null;
		try {
			pos = cm.posAtCoords({ x: contentRect.left + 8, y: vp.top + 6 });
		} catch (e) {
			pos = null;
		}
		if (typeof pos !== 'number') return;
		let line = 0;
		try {
			line = cm.state.doc.lineAt(pos).number - 1;
		} catch (e) {
			return;
		}
		let hash = '';
		const value = cm.state.field(nrStateField, false);
		if (value && value.nodes.length) {
			const idx = nrFindNodeIndexForPos(value.nodes, pos);
			const node = value.nodes[idx];
			if (node && pos >= node.from && pos <= node.to) hash = node.textHash || '';
		}
		view.__nrAnchor = { line, hash, scrollTop: cm.scrollDOM.scrollTop };
	}

	restoreScroll(view, value) {
		const cm = view && view.editor && view.editor.cm;
		const anchor = view && view.__nrAnchor;
		if (!cm || !cm.scrollDOM || !anchor) return;
		const win = nrGetDomEnv(cm.dom).win;
		win.requestAnimationFrame(() => {
			if (!cm.dom || !cm.dom.isConnected) return;
			let node = null;
			if (anchor.hash) node = value.nodes.find((n) => n.textHash === anchor.hash) || null;
			if (!node && value.nodes.length) {
				let best = null;
				let bestGap = Infinity;
				for (const n of value.nodes) {
					const gap = Math.abs(n.startLine - anchor.line);
					if (gap < bestGap) {
						bestGap = gap;
						best = n;
					}
				}
				node = best;
			}
			if (node) {
				try {
					const coords = cm.coordsAtPos(node.from);
					const vp = cm.scrollDOM.getBoundingClientRect();
					if (coords) {
						cm.scrollDOM.scrollTop += coords.top - vp.top;
						return;
					}
				} catch (e) {
					/* 落到兜底 */
				}
			}
			cm.scrollDOM.scrollTop = anchor.scrollTop;
		});
	}

	/* ------------------------------------------------------ 外部改写：备份 */

	backupBeforeOverwrite(path, drop) {
		const guard = this._backupGuard || (this._backupGuard = new Map());
		const last = guard.get(path) || 0;
		if (Date.now() - last < 5000) return;
		guard.set(path, Date.now());

		if (typeof this.store.writeBackup !== 'function') return;
		const prev = this.store.get(path);
		if (!prev) return;
		// 深拷贝一份：随后 persistView 会就地改写缓存对象
		const snapshot = {
			reviewEnabled: !!prev.reviewEnabled,
			dimConfirmed: !!prev.dimConfirmed,
			autoMarkOnScroll: !!prev.autoMarkOnScroll,
			noteMemo: typeof prev.noteMemo === 'string' ? prev.noteMemo : '',
			blockMarks: (prev.blockMarks || []).map((m) => Object.assign({}, m)),
			inlineMarks: (prev.inlineMarks || []).map((m) => Object.assign({}, m)),
		};
		this.store.writeBackup(path, snapshot).then((ok) => {
			if (!ok) return;
			console.warn(`[${NR_ID}] 外部改写后有 ${drop.lost} 条标记未能定位，已写入 .bak.json`);
			this.showRestoreNotice(drop.lost, path);
		});
	}

	showRestoreNotice(lost, targetPath) {
		nrShowActionNotice(
			nrT('notice.externalDrop', { count: lost }),
			nrT('notice.restoreBackupBtn'),
			() => this.restoreBackup(targetPath),
			10000
		);
	}

	async restoreBackup(viewOrPath) {
		let path = '';
		if (typeof viewOrPath === 'string' && viewOrPath) {
			path = viewOrPath;
		} else {
			let view = this.resolveMarkdownView(viewOrPath);
			if (!view) view = this.app.workspace.getActiveViewOfType(NrMarkdownView);
			if (!view || !view.file) {
				new Notice(nrT('notice.openNoteToRestore'));
				return;
			}
			path = view.file.path;
		}
		const data = await this.store.readBackup(path);
		if (!data) {
			new Notice(nrT('notice.noBackup'));
			return;
		}
		data.filePath = path;
		this.store.cache.set(path, data);
		this.store.loaded.add(path);
		this.store.failed.delete(path);
		await this.store.saveNow(path);
		this.reloadPath(path);
		new Notice(nrT('notice.restoredBackup'), 3000);
	}

	/* ------------------------------------------------------------ 一键清除 */

	async clearAll(view, mode) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		if (!view.file) return;
		const snapshot = {
			filePath: view.file.path,
			reviewEnabled: value.enabled,
			dimConfirmed: value.dim,
			autoMarkOnScroll: value.autoMark,
			noteMemo: typeof value.noteMemo === 'string' ? value.noteMemo : '',
			blockMarks: value.marks.map(nrStripRuntimeFields),
			inlineMarks: value.inlineMarks.map(nrStripRuntimeFields),
		};

		let marks = [];
		let inline = [];
		let enabled = false;
		let noteMemo = '';
		if (mode === 'confirmed') {
			const doneIds = new Set(this.settings.statuses.filter((s) => s.countsAsDone).map((s) => s.id));
			marks = value.marks
				.filter((m) => !(m.statusId && doneIds.has(m.statusId) && !m.note))
				.map(nrStripRuntimeFields);
			inline = value.inlineMarks.map(nrStripRuntimeFields);
			enabled = value.enabled;
			noteMemo = typeof value.noteMemo === 'string' ? value.noteMemo : '';
		}

		this.lastClear = snapshot;
		this.lastGutterAnchor = null;
		const patch = { marks, inlineMarks: inline, enabled, noteMemo, statuses: this.settings.statuses };
		if (mode !== 'confirmed') {
			patch.dim = false;
			patch.autoMark = false;
		}
		cm.dispatch({
			effects: nrEffectPatch.of(patch),
		});
		this.persistView(view);
		await this.store.flush(view.file.path);
		if (mode === 'all') await this.store.removeBackup(view.file.path);
		this.refreshView(view);
		this.showUndoNotice(mode === 'confirmed' ? nrT('notice.clearedDone') : nrT('notice.clearedAll'));
	}

	showUndoNotice(message) {
		nrShowActionNotice(message, nrT('notice.undoBtn'), () => this.undoLastClear(), 10000);
	}

	async undoLastClear() {
		const snapshot = this.lastClear;
		if (!snapshot) {
			new Notice(nrT('notice.noUndo'));
			return;
		}
		this.lastClear = null;
		const data = this.store.emptyData(snapshot.filePath);
		data.reviewEnabled = snapshot.reviewEnabled;
		data.dimConfirmed = snapshot.dimConfirmed;
		data.autoMarkOnScroll = snapshot.autoMarkOnScroll === true;
		data.noteMemo = typeof snapshot.noteMemo === 'string' ? snapshot.noteMemo : '';
		data.blockMarks = snapshot.blockMarks;
		data.inlineMarks = snapshot.inlineMarks;
		this.store.cache.set(snapshot.filePath, data);
		// saveNow 有 loaded 守卫，恢复快照时必须同时把它标记为已加载
		this.store.loaded.add(snapshot.filePath);
		this.store.failed.delete(snapshot.filePath);
		await this.store.saveNow(snapshot.filePath);
		this.reloadPath(snapshot.filePath);
		new Notice(nrT('notice.undone'), 2500);
	}

	reloadPath(path) {
		const data = this.store.get(path) || this.store.emptyData(path);
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file || view.file.path !== path) continue;
			const cm = view.editor && view.editor.cm;
			if (!cm) continue;
			this.cmBindings.set(cm, { path, token: 0, promise: null });
			cm.dispatch({
				effects: nrEffectPatch.of({
					key: path,
					enabled: data.reviewEnabled === true,
					dim: data.dimConfirmed === true,
					autoMark: data.autoMarkOnScroll === true,
					noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
					statuses: this.settings.statuses,
					marks: data.blockMarks || [],
					inlineMarks: data.inlineMarks || [],
				}),
			});
			this.refreshView(view);
		}
	}

	/* ------------------------------------------------------------ 边槽交互 */

	handleGutterClick(view, nodeIndex, ev) {
		const doneId = this.doneStatusId();
		if (!doneId) {
			new Notice(nrT('notice.noDoneStatus'));
			return;
		}
		if (ev && ev.shiftKey) {
			const mdView = this.resolveMarkdownView(view);
			const anchor = this.lastGutterAnchor;
			if (anchor && mdView && mdView.file && anchor.path === mdView.file.path) {
				if (anchor.cleared) {
					const val = mdView.editor && mdView.editor.cm && mdView.editor.cm.state.field(nrStateField, false);
					const eff = val && val.effective ? val.effective[nodeIndex] : null;
					if (!eff || !eff.statusId) {
						return this.setBlockStatus(mdView, nodeIndex, doneId);
					}
					return this.setBlockStatusRange(mdView, anchor.nodeIndex, nodeIndex, null);
				}
				return this.setBlockStatusRange(mdView, anchor.nodeIndex, nodeIndex, doneId);
			}
		}
		return this.setBlockStatus(view, nodeIndex, doneId);
	}

	handleGutterHover(view, nodeIndex, el, entering, ev) {
		if (!entering) {
			// 离开圆点：先取消尚未触发的展开；若指针仍在「圆点 + 胶囊」热区内
			// （正在移向按钮），则保持展开，只有真正离开才起宽限计时
			if (ev && typeof ev.clientX === 'number') nrKeepOrHideAtPoint(ev.clientX, ev.clientY, 320);
			else nrScheduleCapsuleHide(320);
			return;
		}
		// 同一圆点已展开时，nrScheduleCapsuleShow 内部只取消隐藏定时器，不重建 DOM
		nrScheduleCapsuleShow(
			view,
			nodeIndex,
			el,
			this.settings.hoverDelay == null ? 120 : this.settings.hoverDelay
		);
	}

	/** 统计 reviews 目录下的 JSON 数量（排除 .bak.json，设置页展示用） */
	async countReviewFiles() {
		try {
			const adapter = this.app.vault.adapter;
			if (!adapter || typeof adapter.list !== 'function') return 0;
			const list = await adapter.list(this.store.reviewDir);
			return (list.files || []).filter(
				(f) => f.endsWith('.json') && !f.endsWith('.bak.json') && !f.endsWith('/index.json') && f !== 'index.json'
			).length;
		} catch (e) {
			return 0;
		}
	}

	/* ------------------------------------------------------------ 文件事件 */

	async onVaultRename(file, oldPath) {
		if (!file || !file.path) return;
		if (file.extension !== 'md') return;
		if (oldPath === file.path) return;
		// 单篇 .md 改名/移动：无论是否打开过，都要迁移磁盘上的审阅文件
		await this.store.rename(oldPath, file.path);
		this.reloadPath(file.path);
	}

	async onVaultDelete(file) {
		if (!file || !file.path) return;
		if (file.extension !== 'md') return;
		await this.store.remove(file.path);
	}

	/* ------------------------------------------------------------ 命令 */

	currentSourcePath(view) {
		return view && view.file ? view.file.path : '';
	}

	currentBasename(view) {
		return view && view.file ? view.file.basename : nrT('common.fallbackNoteName');
	}

	/** 按当前状态数量动态同步打标命令（前 3 个保留历史 ID，第 4 个起用 mark-block-slot-N） */
	syncStatusCommands() {
		if (!this._makeMarkSlotCallback || typeof this.addCommand !== 'function') return;
		const statuses = Array.isArray(this.settings.statuses) ? this.settings.statuses : [];
		const sig = [nrGetLocale(), ...statuses.map((s) => `${s.id}:${s.label}`)].join('|');
		if (this._statusCmdSig === sig) return;
		const legacySlotIds = ['mark-block-confirmed', 'mark-block-pending', 'mark-block-issue'];
		if (Array.isArray(this._statusCmdIds) && typeof this.removeCommand === 'function') {
			for (const oldId of this._statusCmdIds) {
				try {
					this.removeCommand(oldId);
				} catch (e) {
					/* 旧命令不存在时忽略 */
				}
			}
		}
		const nextIds = [];
		for (let i = 0; i < statuses.length; i++) {
			const status = statuses[i];
			const id = i < legacySlotIds.length ? legacySlotIds[i] : `mark-block-slot-${i + 1}`;
			const label = status && status.label ? status.label : nrT('cmd.markSlotFallback', { n: i + 1 });
			this.addCommand({
				id,
				name: nrT('cmd.markSlot', { label }),
				callback: this._makeMarkSlotCallback(i),
			});
			nextIds.push(id);
		}
		this._statusCmdIds = nextIds;
		this._statusCmdSig = sig;
	}

	registerCommands() {
		const withView = (fn) => async () => {
			const view = this.app.workspace.getActiveViewOfType(NrMarkdownView);
			if (!view || !view.file) {
				new Notice(nrT('notice.openMdFirst'));
				return;
			}
			await fn(view);
		};

		const withSourceView = (fn) =>
			withView(async (view) => {
				if (!nrViewIsSource(view)) {
					new Notice(nrT('notice.readingViewUnsupported'), 4000);
					return;
				}
				if (!(await this.ensureReady(view))) return;
				if (!view.editor || !view.editor.cm) return;
				await fn(view);
			});

		this._makeMarkSlotCallback = (index) =>
			withSourceView(async (view) => {
				const status = this.settings.statuses[index];
				if (!status) {
					new Notice(nrT('notice.statusMissing'));
					return;
				}
				const cm = view.editor.cm;
				const idx = nrBlockIndexAtCursor(cm.state);
				if (idx < 0) {
					new Notice(nrT('notice.cursorNotOnBlock'));
					return;
				}
				await this.setBlockStatus(view, idx, status.id);
			});

		this.addCommand({
			id: 'toggle-review-mode',
			name: nrT('cmd.toggleReview'),
			callback: withView((view) => this.toggleReviewMode(view)),
		});

		this._commandsRegistered = true;
		this.syncStatusCommands();

		this.addCommand({
			id: 'edit-block-note',
			name: nrT('cmd.editNote'),
			callback: withSourceView(async (view) => {
				const cm = view.editor.cm;
				const idx = nrBlockIndexAtCursor(cm.state);
				if (idx < 0) {
					new Notice(nrT('notice.cursorNotOnBlock'));
					return;
				}
				const value = cm.state.field(nrStateField);
				const mark = value.marks.find((m) => m._nodeIndex === idx);
				const head = cm.state.selection.main.head;
				const coords = cm.coordsAtPos ? cm.coordsAtPos(head) : null;
				const rect = coords
					? {
							left: coords.left,
							right: coords.right,
							top: coords.top,
							bottom: coords.bottom,
							width: coords.right - coords.left,
							height: coords.bottom - coords.top,
					  }
					: null;
				if (mark && mark.note) {
					this.openBlockNote(view, idx, cm.dom, mark.id, rect);
				} else {
					this.openBlockNote(view, idx, cm.dom, null, rect);
				}
			}),
		});

		this.addCommand({
			id: 'clear-block-mark',
			name: nrT('cmd.clearBlock'),
			callback: withSourceView(async (view) => {
				const cm = view.editor.cm;
				const idx = nrBlockIndexAtCursor(cm.state);
				if (idx < 0) return;
				await this.clearBlockMark(view, idx);
			}),
		});

		this.addCommand({
			id: 'jump-next-unreviewed',
			name: nrT('cmd.jumpNextUnreviewed'),
			callback: withSourceView((view) => this.jumpToNextUnreviewed(view)),
		});

		this.addCommand({
			id: 'jump-prev-unreviewed',
			name: nrT('cmd.jumpPrevUnreviewed'),
			callback: withSourceView((view) => this.jumpToPrevUnreviewed(view)),
		});

		this.addCommand({
			id: 'jump-next-actionable',
			name: nrT('cmd.jumpNextActionable'),
			callback: withSourceView((view) => this.jumpToNextActionable(view)),
		});

		this.addCommand({
			id: 'jump-furthest-marked',
			name: nrT('cmd.jumpFurthestMarked'),
			callback: withSourceView((view) => this.jumpToFurthestMarked(view)),
		});

		this.addCommand({
			id: 'toggle-dim-confirmed',
			name: nrT('cmd.toggleDim'),
			callback: withSourceView((view) => this.toggleDim(view)),
		});

		this.addCommand({
			id: 'toggle-review-drawer',
			name: nrT('cmd.toggleDrawer'),
			callback: withSourceView((view) => {
				nrEnsureViewShell(this, view);
				const value = nrViewState(view);
				if (!value || !value.enabled) {
					view.editor.cm.dispatch({
						effects: nrEffectPatch.of({ enabled: true, statuses: this.settings.statuses }),
					});
					this.persistView(view);
					this.refreshView(view);
					nrToggleDrawer(this, view, true);
					return;
				}
				nrRefreshViewShell(this, view);
				nrToggleDrawer(this, view);
			}),
		});

		this.addCommand({
			id: 'clear-all-review-data',
			name: nrT('cmd.clearAll'),
			callback: withSourceView((view) => {
				nrOpenClearDialog(this, view, view.__nrActionEl || view.contentEl);
			}),
		});

		this.addCommand({
			id: 'undo-last-clear',
			name: nrT('cmd.undoClear'),
			callback: () => this.undoLastClear(),
		});

		this.addCommand({
			id: 'mark-remaining-done',
			name: nrT('cmd.markRemaining'),
			callback: withSourceView((view) => this.markRemainingAsDone(view)),
		});

		this.addCommand({
			id: 'toggle-auto-mark',
			name: nrT('cmd.toggleAutoMark'),
			callback: withSourceView((view) => this.toggleAutoMark(view)),
		});

		this.addCommand({
			id: 'reload-review-data',
			name: nrT('cmd.reloadData'),
			callback: withView(async (view) => {
				const path = view.file.path;
				// 强制重读磁盘：先摘掉「已加载」标记，再 load 一次
				this.store.loaded.delete(path);
				this.store.cache.delete(path);
				await this.store.load(path);
				this.reloadPath(path);
				new Notice(nrT('notice.reloaded'), 2500);
			}),
		});

		this.addCommand({
			id: 'restore-from-backup',
			name: nrT('cmd.restoreBackup'),
			callback: withView((view) => this.restoreBackup(view)),
		});

		this.addCommand({
			id: 'open-note-memo',
			name: nrT('cmd.openNoteMemo'),
			callback: withSourceView((view) => {
				const memoBtn =
					view.__nrShell && view.__nrShell.topbar
						? view.__nrShell.topbar.querySelector('[data-act="memo"]')
						: null;
				this.toggleNoteMemo(view, memoBtn || view.contentEl);
			}),
		});

		this.addCommand({
			id: 'copy-export',
			name: nrT('cmd.copyExport'),
			callback: withSourceView((view) => nrCopyPendingList(this, view)),
		});

		this.addCommand({
			id: 'copy-review-json-path',
			name: nrT('cmd.copyReviewJsonPath'),
			callback: withView(async (view) => {
				const path = view.file.path;
				if (this.store.timers && this.store.timers.has(path)) {
					await this.store.flush(path);
				}
				const jsonPath = this.store.pathFor(path);
				const exists = this.store.has(path) || (await this.store.adapter.exists(jsonPath));
				if (!exists) {
					new Notice(nrT('export.noReviewFile'), 2500);
					return;
				}
				const env = nrGetDomEnv(view.contentEl);
				nrCopyToClipboard(
					jsonPath,
					env.doc,
					env.win,
					() => new Notice(nrT('export.jsonPathCopied', { path: jsonPath }), 3000),
					() => new Notice(nrT('export.copyFailed'))
				);
			}),
		});
	}
}

module.exports = NoteReviewPlugin;
