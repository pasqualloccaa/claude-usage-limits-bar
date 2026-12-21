// Shows the Claude plan limits saved by the usage-limits-bar mod, and the Codex plan limits that
// Codex writes in its session logs, in the VS Code status bar.
const fs = require('fs'), path = require('path'), os = require('os');

const TEXT = {
  en: { five_hour: ['5h', '5-hour limit'], seven_day: ['7d', 'Weekly limit'], resets: 'resets', reset: '(reset, waiting for new data)', at: 'at' },
  it: { five_hour: ['5h', 'Limite di 5 ore'], seven_day: ['sett', 'Limite settimanale'], resets: 'si azzera', reset: '(azzerato, in attesa del dato nuovo)', at: 'alle' },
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

// Codex logs one JSON object per line; token_count events carry rate_limits with a primary and a
// secondary window (window_minutes 300 and 10080). Returns the last reading in the text, or null.
function codexWindows(text, now = Date.now()) {
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"rate_limits"')) continue;
    let rl;
    try { rl = JSON.parse(lines[i]).payload.rate_limits; } catch { continue; }
    if (!rl) continue;
    const kinds = { 300: 'five_hour', 10080: 'seven_day' };
    const list = [rl.primary, rl.secondary]
      .filter(w => w && kinds[w.window_minutes])
      .map(w => ({
        kind: kinds[w.window_minutes],
        percentUsed: w.used_percent,
        resetsAt: w.resets_at ? new Date(w.resets_at * 1000).toISOString() : undefined,
      }));
    if (list.length) return expire(list, now);
  }
  return null;
}

// Session logs sit in sessions/YYYY/MM/DD/*.jsonl. Newest first, looking at most at `max` files,
// because the latest session may not have a reading yet.
function newestLogs(root, max = 20) {
  const out = [];
  const desc = dir => { try { return fs.readdirSync(dir).sort().reverse(); } catch { return []; } };
  for (const y of desc(root)) for (const m of desc(path.join(root, y))) for (const d of desc(path.join(root, y, m))) {
    const dir = path.join(root, y, m, d);
    const files = desc(dir).filter(f => f.endsWith('.jsonl'))
      .map(f => { const st = fs.statSync(path.join(dir, f)); return { f: path.join(dir, f), t: st.mtimeMs, size: st.size }; })
      .sort((a, b) => b.t - a.t);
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

  const show = (item, name, icon, list) => {
    if (!list || !list.length) { item.hide(); return; }
    const max = Math.max(...list.map(w => w.percentUsed));
    item.text = `${icon} ` + list.map(w => `${t[w.kind][0]} ${Math.round(w.percentUsed)}%`).join(' · ');
    item.tooltip = `${name}\n` + list.map(w => `${t[w.kind][1]}: ${Math.round(w.percentUsed)}%` +
      (w.expired ? ` ${t.reset}` : w.resetsAt ? `, ${t.resets} ${when(w.resetsAt, lang, t)}` : '')).join('\n');
    item.backgroundColor = max >= 90 ? new vscode.ThemeColor('statusBarItem.errorBackground')
      : max >= 75 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    item.show();
  };

  const claudeItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 101);
  const codexItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  context.subscriptions.push(claudeItem, codexItem);
  const claudeFile = limitsFile();
  const codexRoot = codexSessions();
  let codexSeen = '', codexLast = null;

  const refresh = () => {
    let claude = null;
    try { claude = windows(fs.readFileSync(claudeFile, 'utf8')); } catch {}
    show(claudeItem, 'Claude', 'Claude', claude);

    // Re-read the Codex logs only when the newest one changed; re-check the reset times every time.
    // The size is in the key because Windows does not update the modified time of a file Codex keeps open.
    let logs = [];
    try { logs = newestLogs(codexRoot); } catch {}
    const key = logs.length ? `${logs[0].f}|${logs[0].t}|${logs[0].size}` : '';
    if (key !== codexSeen) {
      codexSeen = key;
      codexLast = null;
      for (const { f } of logs) {
        let text; try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
        const r = codexWindows(text);
        if (r) { codexLast = r; break; }
      }
    }
    show(codexItem, 'Codex', 'Codex', codexLast && expire(codexLast));
  };

  refresh();
  const timer = setInterval(refresh, 30000); // also catches a reset time passing and new Codex readings
  let watcher;
  try { watcher = fs.watch(path.dirname(claudeFile), (_, name) => name === path.basename(claudeFile) && refresh()); } catch {}
  context.subscriptions.push({ dispose: () => { clearInterval(timer); if (watcher) watcher.close(); } });
}

module.exports = { activate, deactivate() {}, windows, limitsFile, codexWindows, newestLogs };
