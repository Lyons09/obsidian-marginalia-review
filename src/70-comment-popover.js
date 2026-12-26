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
	const closeBtn = doc.createElement('button');
	closeBtn.className = 'nr-popover-x';
	closeBtn.type = 'button';
	const closeLabel = nrT('common.close');
	closeBtn.title = closeLabel;
	closeBtn.setAttribute('aria-label', closeLabel);
	nrMountIcon(closeBtn, 'x', '×');
	head.appendChild(closeBtn);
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
	area.value = opts.initialText || '';
	area.spellcheck = false;
	el.appendChild(area);

	const dirtyEl = doc.createElement('div');
	dirtyEl.className = 'nr-popover-dirty';
	dirtyEl.setAttribute('role', 'status');
	dirtyEl.setAttribute('aria-live', 'polite');
	dirtyEl.style.display = 'none';
	dirtyEl.textContent = nrT('popover.unsavedHint');
	el.appendChild(dirtyEl);

	const footer = doc.createElement('div');
	footer.className = 'nr-popover-footer';

	const hint = doc.createElement('span');
	hint.className = 'nr-popover-hint';
	hint.textContent = nrT('popover.saveHint');
	footer.appendChild(hint);

	const actions = doc.createElement('div');
	actions.className = 'nr-popover-actions';

	const initialTrimmed = String(opts.initialText || '').trim();
	let discardArmed = false;
	const hasUnsavedChanges = () => area.value.trim() !== initialTrimmed;
	const showDirtyWarning = () => {
		discardArmed = true;
		dirtyEl.style.display = '';
		try {
			area.focus();
		} catch (e) {
			/* 忽略 */
		}
	};

	let disposed = false;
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
				prevFocus.focus();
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

	if (opts.allowDelete) {
		const del = doc.createElement('button');
		del.className = 'nr-btn nr-btn--danger-ghost';
		del.type = 'button';
		del.textContent = nrT('common.delete');
		del.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			dispose();
			restoreFocus();
			if (opts.onDelete) opts.onDelete();
		});
		actions.appendChild(del);
	}

	if (opts.allowResolve) {
		const resolve = nrMakeIconLabelBtn(
			doc,
			opts.isResolved ? 'undo-2' : 'check',
			opts.isResolved ? nrT('inline.markUnresolved') : nrT('inline.markResolved'),
			`nr-btn nr-btn--ghost${opts.isResolved ? ' is-resolved' : ''}`
		);
		resolve.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			dispose();
			restoreFocus();
			if (opts.onResolve) opts.onResolve();
		});
		actions.appendChild(resolve);
	}

	const cancel = doc.createElement('button');
	cancel.className = 'nr-btn nr-btn--ghost';
	cancel.type = 'button';
	cancel.textContent = nrT('common.cancel');
	cancel.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		close();
	});
	actions.appendChild(cancel);

	const save = doc.createElement('button');
	save.className = 'nr-btn nr-btn--primary';
	save.type = 'button';
	save.textContent = nrT('common.save');
	const submit = () => {
		const text = area.value.trim();
		dispose();
		restoreFocus();
		if (opts.onSubmit) opts.onSubmit(text);
	};
	save.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		submit();
	});
	actions.appendChild(save);

	footer.appendChild(actions);
	el.appendChild(footer);

	doc.body.appendChild(el);
	const rect = opts.rect || (anchorEl && anchorEl.isConnected ? anchorEl.getBoundingClientRect() : null);
	if (rect) nrPlaceFloating(el, rect, doc, win, { prefer: 'below', gap: 8, align: 'start', naturalWidth: false });

	const requestClose = () => {
		if (hasUnsavedChanges() && !discardArmed) {
			showDirtyWarning();
			return;
		}
		close();
	};
	const onKeyDown = (ev) => {
		if (ev.isComposing || ev.keyCode === 229) return;
		if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			requestClose();
			return;
		}
		if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
			ev.preventDefault();
			ev.stopPropagation();
			submit();
		}
	};
	area.addEventListener('keydown', onKeyDown);
	closeBtn.addEventListener('click', (ev) => {
		ev.preventDefault();
		requestClose();
	});

	let unbindDismiss = nrBindDismiss(doc, el, requestClose);
	unbindFocusTrap = nrBindFocusTrap(el);

	const autoGrow = () => {
		area.style.height = 'auto';
		area.style.height = `${Math.min(240, Math.max(72, area.scrollHeight + 2))}px`;
	};
	area.addEventListener('input', () => {
		if (discardArmed) {
			discardArmed = false;
			dirtyEl.style.display = 'none';
		}
		autoGrow();
	});
	autoGrow();

	const winRef = win;
	if (winRef.setTimeout) winRef.setTimeout(() => {
		if (disposed) return;
		area.focus();
		const len = area.value.length;
		area.setSelectionRange(len, len);
	}, 0);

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
	head.title = nrT('memo.dragHint');
	const grip = doc.createElement('span');
	grip.className = 'nr-memo-grip';
	grip.setAttribute('aria-hidden', 'true');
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
	copyBtn.title = copyLabel;
	copyBtn.setAttribute('aria-label', copyLabel);
	nrMountIcon(copyBtn, 'clipboard-copy', '');
	headActions.appendChild(copyBtn);

	const headDivider = doc.createElement('span');
	headDivider.className = 'nr-popover-head-divider';
	headDivider.setAttribute('aria-hidden', 'true');
	headActions.appendChild(headDivider);

	const clearBtn = doc.createElement('button');
	clearBtn.className = 'nr-popover-x nr-popover-x--danger';
	clearBtn.type = 'button';
	const clearLabel = nrT('memo.clear');
	clearBtn.title = clearLabel;
	clearBtn.setAttribute('aria-label', clearLabel);
	nrMountIcon(clearBtn, 'trash-2', '');
	headActions.appendChild(clearBtn);

	const closeBtn = doc.createElement('button');
	closeBtn.className = 'nr-popover-x';
	closeBtn.type = 'button';
	const closeLabel = nrT('common.close');
	closeBtn.title = closeLabel;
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
	area.value = typeof opts.initialText === 'string' ? opts.initialText : '';
	area.spellcheck = false;
	body.appendChild(area);

	const previewEl = doc.createElement('div');
	previewEl.className = 'nr-memo-preview markdown-rendered';
	previewEl.setAttribute('tabindex', '0');
	previewEl.setAttribute('role', 'region');
	previewEl.setAttribute('aria-label', nrT('memo.previewAria'));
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
			modeBtn.title = label;
			modeBtn.setAttribute('aria-label', label);
			nrMountIcon(modeBtn, 'pencil', '');
			if (shouldFocus && typeof modeBtn.focus === 'function') {
				try {
					modeBtn.focus();
				} catch (e) {
					/* 忽略 */
				}
			}
		} else {
			previewEl.style.display = 'none';
			area.style.display = '';
			const label = nrT('memo.preview');
			modeBtn.title = label;
			modeBtn.setAttribute('aria-label', label);
			nrMountIcon(modeBtn, 'eye', '');
			if (shouldFocus) {
				try {
					area.focus();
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
				prevFocus.focus();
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
		const notice = new Notice(nrT('memo.clearedNotice'), 8000);
		const noticeEl = notice && (notice.messageEl || notice.noticeEl);
		if (noticeEl && typeof noticeEl.createSpan === 'function' && typeof noticeEl.createEl === 'function') {
			noticeEl.textContent = '';
			const span = noticeEl.createSpan({ text: nrT('memo.clearedNotice') });
			span.addClass('nr-notice-text');
			const undoBtn = noticeEl.createEl('button', { text: nrT('notice.undoBtn'), cls: 'nr-notice-undo' });
			undoBtn.type = 'button';
			undoBtn.addEventListener('click', (e2) => {
				e2.preventDefault();
				if (notice.hide) notice.hide();
				if (!disposed) {
					area.value = prevText;
					syncActionStates();
					flushSave();
				} else if (opts.onChange) {
					opts.onChange(prevText);
				}
				new Notice(nrT('memo.restoredNotice'), 2500);
			});
		}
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

	const getBottomSafeInset = (containerRect) => {
		if (!doc || typeof doc.querySelector !== 'function') return 0;
		const statusBar = doc.querySelector('.status-bar');
		if (!statusBar || typeof statusBar.getBoundingClientRect !== 'function') return 0;
		const sRect = statusBar.getBoundingClientRect();
		const overlaps =
			sRect.width > 0 &&
			sRect.height > 0 &&
			sRect.left < containerRect.right - 2 &&
			sRect.right > containerRect.left + 2 &&
			sRect.top < containerRect.bottom &&
			sRect.bottom > containerRect.top;
		return overlaps ? nrClamp(Math.ceil(containerRect.bottom - sRect.top) + 6, 0, 72) : 0;
	};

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
			opts.onMove({ rx, ry });
		};

		activeDragCleanup = cleanup;
		doc.addEventListener('pointermove', onMove);
		doc.addEventListener('pointerup', onUp);
		doc.addEventListener('pointercancel', onUp);
	});

	head.addEventListener('dblclick', (ev) => {
		if (isHeaderActionTarget(ev.target)) return;
		ev.preventDefault();
		ev.stopPropagation();
		const r = el.getBoundingClientRect();
		const curW = r.width || parseInt(el.style.width, 10) || initW;
		const curH = r.height || parseInt(el.style.height, 10) || initH;
		const pos = nrComputeMemoCoords(getContainerRect(), win, curW, curH, 'top-right', null, 0);
		el.style.left = `${pos.left}px`;
		el.style.top = `${pos.top}px`;
		if (opts.onResetPosition) opts.onResetPosition();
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
					area.focus();
					const len = area.value.length;
					area.setSelectionRange(len, len);
				} catch (e) {
					/* 忽略 */
				}
			} else if (initialMode === 'preview' && mode === 'preview' && typeof modeBtn.focus === 'function') {
				try {
					modeBtn.focus();
				} catch (e) {
					/* 忽略 */
				}
			}
		}, 0);
	}

	nrActivePopover = { el, close, kind: 'memo', key: opts.key || null };
	return { el, close, flush: flushSave, setMode, get mode() { return mode; }, get value() { return area.value; } };
}
