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
