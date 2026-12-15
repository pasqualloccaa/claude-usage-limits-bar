// node vscode/test.js — checks the parts that do not need VS Code.
const assert = require('assert');
const path = require('path');
const { windows, limitsFile } = require('./extension.js');

const text = JSON.stringify([
  { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2026-12-15T10:00:00Z' },
  { kind: 'seven_day', percentUsed: 41, resetsAt: '2026-12-21T09:00:00Z' },
  { kind: 'spend_limit', percentUsed: 5 },
]);
const list = windows(text, Date.parse('2026-12-15T11:00:00Z'));
assert.strictEqual(list.length, 2, 'spend_limit is dropped');
assert.strictEqual(list[0].percentUsed, 0, 'a passed reset shows 0%');
assert.ok(list[0].expired);
assert.strictEqual(list[1].percentUsed, 41);
assert.strictEqual(limitsFile({ CLAUDE_CONFIG_DIR: path.join('x', 'cfg') }), path.join('x', 'cfg', 'usage-limits.json'));
console.log('ok');
