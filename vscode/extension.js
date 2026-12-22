// Shows the Claude plan limits saved by the usage-limits-bar mod, and the Codex plan limits that
// Codex writes in its session logs, in the VS Code status bar.
const fs = require('fs'), path = require('path'), os = require('os');

const TEXT = {
  en: { five_hour: ['5h', '5-hour limit'], seven_day: ['7d', 'Weekly limit'], resets: 'resets', reset: '(reset, waiting for new data)', at: 'at', others: 'Other models (separate limits):' },
  it: { five_hour: ['5h', 'Limite di 5 ore'], seven_day: ['sett', 'Limite settimanale'], resets: 'si azzera', reset: '(azzerato, in attesa del dato nuovo)', at: 'alle', others: 'Altri modelli (limiti separati):' },
};

function limitsFile(env = process.env) {
  return path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'usage-limits.json');
}

function codexSessions(env = process.env) {
  return path.join(env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
}

// A window whose reset time has passed no longer holds: show 0% until a new reading arrives.
function expire(list, now = Date.now()) {
  return list
    .filter(w => TEXT.en[w.kind])
    .map(w => (w.resetsAt && Date.parse(w.resetsAt) <= now ? { ...w, percentUsed: 0, expired: true } : w));
}

function windows(text, now = Date.now()) {
  return expire(JSON.parse(text), now);
}

// Codex logs one JSON object per line. token_count events carry rate_limits with a primary and a
// secondary window (window_minutes 300 and 10080); turn_context events name the model in use, and
// Codex keeps separate limits for each model; session_meta says who started the session.
// Returns { interactive, byModel: Map(model -> { at, windows }) }, the last reading of each model.
function parseCodexLog(text) {
  const byModel = new Map();
  let model = '?', interactive = true;
  for (const line of text.split('\n')) {
    if (!line.includes('"rate_limits"') && !line.includes('"turn_context"') && !line.includes('"session_meta"')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    const p = o.payload || {};
    // A session the person opened has a plain source ("vscode", "cli"); codex exec and subagents
    // such as the auto reviewer do not.
    if (o.type === 'session_meta') { interactive = typeof p.source !== 'object' && p.source !== 'exec'; continue; }
    if (o.type === 'turn_context') { model = p.model || model; continue; }
    const rl = p.rate_limits;
    if (!rl) continue;
    const kinds = { 300: 'five_hour', 10080: 'seven_day' };
    const windows = [rl.primary, rl.secondary]
      .filter(w => w && kinds[w.window_minutes])
      .map(w => ({
        kind: kinds[w.window_minutes],
        percentUsed: w.used_percent,
        resetsAt: w.resets_at ? new Date(w.resets_at * 1000).toISOString() : undefined,
      }));
    if (windows.length) byModel.set(model, { at: Date.parse(o.timestamp) || 0, windows });
  }
  return { interactive, byModel };
}

// The last reading in one log, whatever the model.
function codexWindows(text, now = Date.now()) {
  let best = null;
  for (const r of parseCodexLog(text).byModel.values()) if (!best || r.at >= best.at) best = r;
  return best && expire(best.windows, now);
}

// Which limits to show, across several logs. The model is the one of the latest reading in a
// session the person opened (codex exec runs and auto reviews use other models with their own
// limits); its figures are the latest reading of that model from any session. Readings are ordered by
// the time written inside them: several sessions can be open at once, and on Windows a file Codex
// keeps open keeps an old modified time. `cache` keeps each file's parse by size, so a file is read
// again only when it grew. Returns { model, windows, others: [{ model, windows }] } or null.
function latestCodex(logs, cache = new Map()) {
  const byModel = new Map();
  let current = null, any = null;
  for (const { f, size } of logs) {
    let c = cache.get(f);
    if (!c || c.size !== size) {
      let parsed = { interactive: false, byModel: new Map() };
      try { parsed = parseCodexLog(fs.readFileSync(f, 'utf8')); } catch {}
      cache.set(f, c = { size, parsed });
    }
    for (const [model, r] of c.parsed.byModel) {
      if (!byModel.has(model) || r.at > byModel.get(model).at) byModel.set(model, r);
      if (!any || r.at > any.at) any = { model, at: r.at };
      if (c.parsed.interactive && (!current || r.at > current.at)) current = { model, at: r.at };
    }
  }
  for (const f of cache.keys()) if (!logs.some(l => l.f === f)) cache.delete(f);
  const pick = current || any;
  if (!pick) return null;
  const others = [...byModel].filter(([m]) => m !== pick.model).map(([model, r]) => ({ model, windows: r.windows }));
  return { model: pick.model, windows: byModel.get(pick.model).windows, others };
}

// Session logs sit in sessions/YYYY/MM/DD/rollout-<start time>-<id>.jsonl. The `max` most recently
// started, by name, since the modified time cannot be trusted (see latestCodex).
function newestLogs(root, max = 20) {
  const out = [];
  const desc = dir => { try { return fs.readdirSync(dir).sort().reverse(); } catch { return []; } };
  for (const y of desc(root)) for (const m of desc(path.join(root, y))) for (const d of desc(path.join(root, y, m))) {
    const dir = path.join(root, y, m, d);
    const files = desc(dir).filter(f => f.endsWith('.jsonl'))
      .map(f => ({ f: path.join(dir, f), size: fs.statSync(path.join(dir, f)).size }));
    for (const x of files) { out.push(x); if (out.length >= max) return out; }
  }
  return out;
}

function when(iso, lang, t) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? `${t.at} ${time}`
    : `${d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric' })} ${t.at} ${time}`;
}

function activate(context) {
  const vscode = require('vscode');
  const lang = vscode.env.language.startsWith('it') ? 'it' : 'en';
  const t = TEXT[lang];

  const line = list => list.map(w => `${t[w.kind][0]} ${Math.round(w.percentUsed)}%`).join(' · ');
  const show = (item, name, icon, list, extra = '') => {
    if (!list || !list.length) { item.hide(); return; }
    const max = Math.max(...list.map(w => w.percentUsed));
    item.text = `${icon} ` + line(list);
    item.tooltip = `${name}\n` + list.map(w => `${t[w.kind][1]}: ${Math.round(w.percentUsed)}%` +
      (w.expired ? ` ${t.reset}` : w.resetsAt ? `, ${t.resets} ${when(w.resetsAt, lang, t)}` : '')).join('\n') + extra;
    item.backgroundColor = max >= 90 ? new vscode.ThemeColor('statusBarItem.errorBackground')
      : max >= 75 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    item.show();
  };

  const claudeItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 101);
  const codexItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  context.subscriptions.push(claudeItem, codexItem);
  const claudeFile = limitsFile();
  const codexRoot = codexSessions();
  const codexCache = new Map();

  const refresh = () => {
    let claude = null;
    try { claude = windows(fs.readFileSync(claudeFile, 'utf8')); } catch {}
    show(claudeItem, 'Claude', 'Claude', claude);

    let logs = [];
    try { logs = newestLogs(codexRoot); } catch {}
    const codex = latestCodex(logs, codexCache);
    if (!codex) { codexItem.hide(); return; }
    const extra = codex.others.length
      ? `\n\n${t.others}\n` + codex.others.map(o => `${o.model}: ${line(expire(o.windows))}`).join('\n') : '';
    show(codexItem, `Codex (${codex.model})`, 'Codex', expire(codex.windows), extra);
  };

  refresh();
  const timer = setInterval(refresh, 30000); // also catches a reset time passing and new Codex readings
  let watcher;
  try { watcher = fs.watch(path.dirname(claudeFile), (_, name) => name === path.basename(claudeFile) && refresh()); } catch {}
  context.subscriptions.push({ dispose: () => { clearInterval(timer); if (watcher) watcher.close(); } });
}

module.exports = { activate, deactivate() {}, windows, limitsFile, codexWindows, latestCodex, newestLogs };
