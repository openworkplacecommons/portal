import type { Settings } from './settings.ts';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const STYLE = `
:root{color-scheme:light dark;--fg:#0f1f2a;--bg:#f6f8f9;--card:#fff;--brand:#0b6577;--line:#c9d3d8;--err:#a1261b}
@media (prefers-color-scheme:dark){:root{--fg:#e8eef1;--bg:#0d1a22;--card:#13252f;--brand:#5fc0cf;--line:#2c4350;--err:#ff8a80}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;color:var(--fg);background:var(--bg)}
main{max-width:28rem;margin:10vh auto;padding:2rem;background:var(--card);border:1px solid var(--line);border-radius:12px}
h1{font-size:1.4rem;margin:0 0 1rem}label{display:block;font-weight:600;margin:1rem 0 .25rem}
input[type=password]{width:100%;padding:.6rem;font:inherit;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit}
button{margin-top:1rem;padding:.6rem 1rem;font:inherit;font-weight:600;border:0;border-radius:6px;background:var(--brand);color:#fff;cursor:pointer}
button.secondary{background:transparent;color:var(--brand);border:1px solid var(--brand)}
:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
.error{color:var(--err);font-weight:600}.muted{opacity:.8;font-size:.9rem}
fieldset{border:1px solid var(--line);border-radius:8px;margin:1rem 0;padding:1rem}legend{font-weight:600;padding:0 .25rem}
.row{display:flex;gap:.5rem;align-items:center;margin:.25rem 0}
`;

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>${escapeHtml(title)} · OWC dev</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

export function loginPage(opts: { next: string; error?: string }): string {
  const error = opts.error ? `<p class="error" role="alert">${escapeHtml(opts.error)}</p>` : '';
  return layout(
    'Sign in',
    `<h1>OWC dev: admin sign-in</h1>
<p class="muted">This environment is private.</p>
${error}
<form method="post" action="/admin/login">
<input type="hidden" name="next" value="${escapeHtml(opts.next)}">
<label for="password">Admin password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">Sign in</button>
</form>`,
  );
}

export function settingsPage(opts: { settings: Settings; csrf: string; saved?: boolean }): string {
  const { settings, csrf } = opts;
  const updated = settings.updatedAt
    ? `Last changed ${escapeHtml(settings.updatedAt.replace('T', ' ').slice(0, 16))} UTC.`
    : 'Never changed (default: private).';
  const saved = opts.saved ? '<p role="status">Settings saved.</p>' : '';
  return layout(
    'Settings',
    `<h1>OWC dev: system settings</h1>
${saved}
<form method="post" action="/admin/settings">
<input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
<fieldset>
<legend>Site visibility</legend>
<div class="row"><input type="radio" id="pm-on" name="privateMode" value="on"${settings.privateMode ? ' checked' : ''}>
<label for="pm-on" style="margin:0">Private: only a signed-in admin can see the site</label></div>
<div class="row"><input type="radio" id="pm-off" name="privateMode" value="off"${settings.privateMode ? '' : ' checked'}>
<label for="pm-off" style="margin:0">Open: anyone with the address can see the site</label></div>
<p class="muted">Search engines are always told not to index dev, either way.</p>
</fieldset>
<p class="muted">${updated}</p>
<button type="submit">Save</button>
</form>
<p><a href="/">Open the site</a></p>
<form method="post" action="/admin/logout">
<input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
<button type="submit" class="secondary">Sign out</button>
</form>`,
  );
}
