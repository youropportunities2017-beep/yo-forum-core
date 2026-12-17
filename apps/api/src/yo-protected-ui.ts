// Shared visual language for the protected member and administration pages.
// Authentication, nonces, and role checks remain owned by their existing services.
export const protectedPageCSS = `
:root{color-scheme:light dark;--paper:#fff;--bg:#f1f5f8;--ink:#173047;--muted:#62768a;--line:#dae4ec;--accent:#195b9c;--primary:#17654f;--primary-ink:#fff;--tint:#edf3fa;--good:#216c4b;--bad:#a43434}
@media(prefers-color-scheme:dark){:root{--paper:#1b2c3e;--bg:#101c2a;--ink:#ecf4fc;--muted:#b1c4d6;--line:#34495f;--accent:#96ccff;--primary:#9dd9bd;--primary-ink:#123c2c;--tint:#243b52;--good:#a0dfbf;--bad:#ffb8b8}}
body{background:var(--bg);color:var(--ink);font:15px/1.55 system-ui,sans-serif}
header{background:#123e70;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px max(16px,calc((100% - 900px)/2));font-size:15px}
header a{color:#fff;text-decoration:none;font-size:18px;font-weight:750}header span{font-size:12px;color:#dfebfa;font-weight:600}
main{margin:16px auto;max-width:900px;padding:0 14px}
main>section,main>.card{background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:18px;box-shadow:0 4px 18px #1439500c;overflow-wrap:anywhere}
h1{font-size:23px;line-height:1.25;margin:0 0 12px;letter-spacing:-.3px}h2{font-size:18px;line-height:1.4;margin:22px 0 10px}h3{font-size:15px;line-height:1.4;margin:14px 0 8px}
p,small,.item small{color:var(--muted)}
a{color:var(--accent);font-weight:600}
nav,.panel-nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:12px 0 18px;padding:0;border:0}
nav a,.panel-nav a,.quick-link{display:flex;align-items:center;min-height:44px;background:var(--tint);border:1px solid var(--line);border-radius:10px;padding:10px 11px;font-size:13px;line-height:1.3;text-decoration:none;overflow-wrap:anywhere}
nav a[aria-current=page],.panel-nav a[aria-current=page]{border-color:var(--accent);background:var(--paper);box-shadow:inset 3px 0 var(--accent)}
.admin-nav-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin:0 0 18px}
.admin-nav-groups details{margin:0;padding:9px;background:var(--bg)}.admin-nav-groups summary{color:var(--accent);font-size:14px}
.admin-nav-groups nav{grid-template-columns:1fr;margin:6px 0 0;gap:5px}.admin-nav-groups nav a{background:var(--paper)}
label{font-size:14px;font-weight:650}
input:not([type=checkbox]),select,textarea{background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px;min-height:44px;max-width:100%;font:inherit;padding:10px}
input[type=checkbox]{width:auto;min-width:18px;vertical-align:middle}
button{background:var(--primary);color:var(--primary-ink);border:1px solid transparent;padding:10px 12px;border-radius:10px;min-height:44px;font:inherit;font-weight:700}
button.secondary,.secondary{background:var(--paper);color:var(--accent);border:1px solid var(--line)}
button:disabled{opacity:.65;cursor:default}
button:focus-visible,a:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
details{border:1px solid var(--line);background:var(--paper);border-radius:12px;padding:12px;margin:9px 0}
summary{min-height:30px;cursor:pointer;overflow-wrap:anywhere;line-height:1.5}
.item{border-bottom:1px solid var(--line);padding:12px 4px}
.ok{color:var(--good);font-weight:650}.error{color:var(--bad);font-weight:650}
.account-head{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--line);background:var(--tint);border-radius:13px;margin-bottom:12px}.account-head h1{margin:0;font-size:20px}.account-head p{margin:2px 0}
.account-avatar{width:46px;height:46px;display:grid;place-items:center;border-radius:13px;background:var(--paper);color:var(--accent);font-weight:750;flex-shrink:0}
.account-head .ok{font-size:13px}
.account-group{background:var(--bg);border-radius:12px;padding:10px;border:1px solid var(--line);margin:8px 0}
.account-group summary{font-weight:700;color:var(--accent)}
.account-group .member-space{background:var(--paper);border-radius:9px;padding:10px;border:1px solid var(--line);margin:8px 0}.member-space p{margin:0}.member-space strong{color:var(--ink)}
.account-actions{margin-top:18px}
input[readonly]{background:var(--tint)}
@media(max-width:450px){main{padding:0 10px;margin:10px auto}main>section,main>.card{padding:14px}nav,.panel-nav{grid-template-columns:repeat(2,minmax(0,1fr))}header{padding:12px 14px}h1{font-size:21px}.admin-nav-groups{grid-template-columns:1fr}}
`;
