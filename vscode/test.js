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

// Codex: the last rate_limits line wins, windows are named from window_minutes, other lines are skipped.
const { codexWindows, newestLogs } = require('./extension.js');
const fsT = require('fs'), osT = require('os');
const line = (p5, p7) => JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: {
  primary: { used_percent: p5, window_minutes: 300, resets_at: 1797540882 },
  secondary: { used_percent: p7, window_minutes: 10080, resets_at: 1797843255 } } } });
const log = [line(1, 2), '{"type":"response_item","payload":{}}', line(5, 6), 'not json'].join('\n');
const cw = codexWindows(log, Date.parse('2026-12-17T00:00:00Z'));
assert.deepStrictEqual(cw.map(w => [w.kind, w.percentUsed]), [['five_hour', 5], ['seven_day', 6]]);
assert.strictEqual(cw[0].resetsAt, new Date(1797540882000).toISOString());
assert.strictEqual(codexWindows('{"payload":{}}'), null);

const root = fsT.mkdtempSync(path.join(osT.tmpdir(), 'codex-'));
for (const [d, f] of [['2026/12/17', 'a.jsonl'], ['2026/12/18', 'b.jsonl'], ['2025/01/01', 'c.jsonl']]) {
  fsT.mkdirSync(path.join(root, d), { recursive: true });
  fsT.writeFileSync(path.join(root, d, f), '');
}
assert.deepStrictEqual(newestLogs(root).map(x => path.basename(x.f)), ['b.jsonl', 'a.jsonl', 'c.jsonl']);
fsT.rmSync(root, { recursive: true });
console.log('codex ok');
