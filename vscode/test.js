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

// The reading written last wins, whatever the file order: the 21/12 case, where the open session
// (started first, old modified time) had 28% while a later, closed session had 14%.
const { latestCodex } = require('./extension.js');
const at = (ts, p5) => JSON.stringify({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', rate_limits: {
  primary: { used_percent: p5, window_minutes: 300, resets_at: 1797900000 },
  secondary: { used_percent: 5, window_minutes: 10080, resets_at: 1798400000 } } } });
const dir2 = fsT.mkdtempSync(path.join(osT.tmpdir(), 'codex-'));
const open = path.join(dir2, 'rollout-2026-12-21T14-40-29-open.jsonl');
const closed = path.join(dir2, 'rollout-2026-12-21T16-50-07-closed.jsonl');
fsT.writeFileSync(open, at('2026-12-21T13:41:00Z', 9) + '\n' + at('2026-12-21T17:14:56Z', 28) + '\n');
fsT.writeFileSync(closed, at('2026-12-21T15:53:27Z', 14) + '\n');
const logs = [closed, open].map(f => ({ f, size: fsT.statSync(f).size }));
const cache = new Map();
assert.strictEqual(latestCodex(logs, cache).windows[0].percentUsed, 28);
// The open session grows: only its new size makes it read again.
fsT.appendFileSync(open, at('2026-12-21T17:30:00Z', 31) + '\n');
assert.strictEqual(latestCodex([closed, open].map(f => ({ f, size: fsT.statSync(f).size })), cache).windows[0].percentUsed, 31);
fsT.rmSync(dir2, { recursive: true });
console.log('latest ok');

// The 22/12 case: each model has its own limits, and a codex exec run on another model must not
// take over the item. The model shown is the one of the latest reading in a session the person opened.
const meta = src => JSON.stringify({ timestamp: '2026-12-22T09:00:00Z', type: 'session_meta', payload: { source: src } });
const ctx = m => JSON.stringify({ timestamp: '2026-12-22T09:00:00Z', type: 'turn_context', payload: { model: m } });
const dir3 = fsT.mkdtempSync(path.join(osT.tmpdir(), 'codex-'));
const vs = path.join(dir3, 'rollout-2026-12-21T15-39-29-vscode.jsonl');
const ex = path.join(dir3, 'rollout-2026-12-22T11-37-26-exec.jsonl');
const rv = path.join(dir3, 'rollout-2026-12-22T11-50-00-review.jsonl');
fsT.writeFileSync(vs, [meta('vscode'), ctx('gpt-6.3-astra'), at('2026-12-22T10:30:00Z', 22)].join('\n'));
fsT.writeFileSync(ex, [meta('exec'), ctx('gpt-6-sol'), at('2026-12-22T10:41:07Z', 3)].join('\n'));
fsT.writeFileSync(rv, [meta({ subagent: { other: 'guardian' } }), ctx('codex-auto-review'), at('2026-12-22T10:50:00Z', 35)].join('\n'));
const pickLogs = () => [rv, ex, vs].map(f => ({ f, size: fsT.statSync(f).size }));
let r = latestCodex(pickLogs());
assert.strictEqual(r.model, 'gpt-6.3-astra');
assert.strictEqual(r.windows[0].percentUsed, 22);
assert.deepStrictEqual(r.others.map(o => o.model).sort(), ['codex-auto-review', 'gpt-6-sol']);
// Switching model in the open session: the item follows the new model.
fsT.appendFileSync(vs, '\n' + [ctx('gpt-6-sol'), at('2026-12-22T11:00:00Z', 4)].join('\n'));
r = latestCodex(pickLogs());
assert.strictEqual(r.model, 'gpt-6-sol');
assert.strictEqual(r.windows[0].percentUsed, 4);
fsT.rmSync(dir3, { recursive: true });
console.log('models ok');
