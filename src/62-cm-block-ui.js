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
