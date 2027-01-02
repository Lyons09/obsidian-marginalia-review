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
