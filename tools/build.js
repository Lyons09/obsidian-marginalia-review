#!/usr/bin/env node
/**
 * marginalia-review · 构建脚本（零依赖）
 *
 * src/*.js 是同一作用域下的代码片段，按 MODULES 顺序纯拼接成 main.js。
 * 不做转译、不引第三方依赖 —— obsidian / @codemirror/* 全部在运行时 require。
 *
 * 纪律：
 *   1. 只改 src/ 下的文件，不要直接改 main.js（下次构建会覆盖）。
 *   2. 每个片段不得出现 require('./…')，也不要重复声明同名顶层 const。
 *   3. 构建先在临时文件上跑 node --check，通过后才写入 main.js。
 *
 * 用法：node tools/build.js
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'main.js');

// 拼接顺序 = 依赖顺序：常量 → 纯函数 → 存储 → CM 状态 → UI → 视图 → 插件主体。
const MODULES = [
	'10-constants.js',
	'15-i18n.js',
	'20-dom-env.js',
	'30-block-parser.js',
	'35-status-cascade.js',
	'40-reconciler.js',
	'50-review-store.js',
	'60-cm-state.js',
	'62-cm-block-ui.js',
	'65-cm-inline-ui.js',
	'70-comment-popover.js',
	'75-view-shell.js',
	'80-settings-tab.js',
	'90-plugin.js',
];

function readModule(name) {
	const file = path.join(SRC, name);
	if (!fs.existsSync(file)) {
		throw new Error(`缺少模块：src/${name}`);
	}
	const text = fs.readFileSync(file, 'utf8').replace(/\s+$/, '');
	if (!text.trim()) throw new Error(`模块为空：src/${name}`);
	if (/require\(\s*['"]\.\.?\//.test(text)) {
		throw new Error(`src/${name} 使用了相对 require；构建是纯拼接，不能用模块导入`);
	}
	return text;
}

function build() {
	const chunks = MODULES.map(readModule);
	const body = `${chunks.join('\n\n')}\n`;

	const exportCount = (body.match(/^module\.exports\s*=/gm) || []).length;
	if (exportCount !== 1) {
		throw new Error(`main.js 必须恰好有一个 module.exports，当前 ${exportCount} 个`);
	}
	if (!/^'use strict';/m.test(chunks[0])) {
		throw new Error("第一个模块必须以 'use strict'; 开头");
	}

	const tmp = path.join(os.tmpdir(), `marginalia-review-main-${process.pid}.js`);
	fs.writeFileSync(tmp, body, 'utf8');
	try {
		execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
	} catch (e) {
		const detail = (e.stderr || e.stdout || '').toString().trim();
		throw new Error(`node --check 未通过：\n${detail}`);
	} finally {
		if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
	}

	fs.writeFileSync(OUT, body, 'utf8');
	return {
		modules: MODULES.length,
		lines: body.split('\n').length,
		bytes: Buffer.byteLength(body, 'utf8'),
	};
}

try {
	const stats = build();
	console.log(
		`built main.js ← ${stats.modules} modules · ${stats.lines} lines · ${(
			stats.bytes / 1024
		).toFixed(1)} KB · syntax OK`
	);
} catch (e) {
	console.error(`build failed: ${e.message}`);
	process.exit(1);
}
