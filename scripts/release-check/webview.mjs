// Runs JavaScript inside the installed app, through the debugging port of its WebView (debug builds only).
// Usage: node scripts/release-check/webview.mjs '<code>'   Needs adb and the app in the foreground.
import { execFileSync } from 'node:child_process';

const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8' }).trim();
const pid = adb('shell', 'pidof', 'ai.pogodin.gymtracker.dev').split(' ')[0];
adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
const pages = await (await fetch('http://localhost:9333/json')).json();
const page = pages.find((p) => p.type === 'page');
if (!page) throw new Error(`no page in ${JSON.stringify(pages)}`);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no connection to the WebView')); });
const answer = new Promise((ok) => { ws.onmessage = (m) => { if (JSON.parse(m.data).id === 1) ok(m.data); }; });
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2] } }));
console.log(await answer);
ws.close();
adb('forward', '--remove', 'tcp:9333');
