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
		el.title = tip;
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
			btn.title = ariaLabel;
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
	el.setAttribute('aria-label', nrT('toolbar.ariaLabel'));

	const group = doc.createElement('div');
	group.className = 'nr-sel-group';
	for (const style of NR_INLINE_STYLES) {
		const label = nrT(`style.${style.id}`);
		const btn = doc.createElement('button');
		btn.className = 'nr-sel-btn';
		btn.type = 'button';
		const tip = nrT('toolbar.styleTip', { label });
		btn.title = tip;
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
		dot.title = cName;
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
	commentBtn.title = commentTip;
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
	eraserBtn.title = eraserTip;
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
