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
