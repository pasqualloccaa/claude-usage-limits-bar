// Shows the Claude plan limits saved by the usage-limits-bar mod in the VS Code status bar.
const fs = require('fs'), path = require('path'), os = require('os');

const TEXT = {
  en: { five_hour: ['5h', '5-hour limit'], seven_day: ['7d', 'Weekly limit'], resets: 'resets', reset: '(reset, waiting for new data)', at: 'at' },
  it: { five_hour: ['5h', 'Limite di 5 ore'], seven_day: ['sett', 'Limite settimanale'], resets: 'si azzera', reset: '(azzerato, in attesa del dato nuovo)', at: 'alle' },
};

function limitsFile(env = process.env) {
  return path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'usage-limits.json');
}

// A window whose reset time has passed no longer holds: show 0% until Claude Code sends a new reading.
function windows(text, now = Date.now()) {
  return JSON.parse(text)
    .filter(w => TEXT.en[w.kind])
    .map(w => (w.resetsAt && Date.parse(w.resetsAt) <= now ? { ...w, percentUsed: 0, expired: true } : w));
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
  const file = limitsFile();
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  context.subscriptions.push(item);

  const refresh = () => {
    let list;
    try { list = windows(fs.readFileSync(file, 'utf8')); } catch { item.hide(); return; }
    if (!list.length) { item.hide(); return; }
    const max = Math.max(...list.map(w => w.percentUsed));
    item.text = '$(pulse) ' + list.map(w => `${t[w.kind][0]} ${Math.round(w.percentUsed)}%`).join(' · ');
    item.tooltip = 'Claude\n' + list.map(w => `${t[w.kind][1]}: ${Math.round(w.percentUsed)}%` +
      (w.expired ? ` ${t.reset}` : w.resetsAt ? `, ${t.resets} ${when(w.resetsAt, lang, t)}` : '')).join('\n');
    item.backgroundColor = max >= 90 ? new vscode.ThemeColor('statusBarItem.errorBackground')
      : max >= 75 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    item.show();
  };

  refresh();
  const timer = setInterval(refresh, 30000); // also catches a reset time passing
  let watcher;
  try { watcher = fs.watch(path.dirname(file), (_, name) => name === path.basename(file) && refresh()); } catch {}
  context.subscriptions.push({ dispose: () => { clearInterval(timer); if (watcher) watcher.close(); } });
}

module.exports = { activate, deactivate() {}, windows, limitsFile };
