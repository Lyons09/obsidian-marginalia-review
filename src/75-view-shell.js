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
