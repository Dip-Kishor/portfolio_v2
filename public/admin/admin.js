const $ = id => document.getElementById(id);

// Field types: text, long, lines (one item per line), check, date, image, file
const F = (key, label, type = 'text') => ({ key, label, type });
const group = (key, label, fields) => ({ key, label, type: 'group', fields });
const list = (key, label, fields, extra = {}) => ({ key, label, type: 'list', fields, ...extra });
const words = s => s.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

const profileFields = [
  F('name', 'Name'), F('photo', 'Profile photo', 'image'), F('headline', 'Headline', 'long'),
  F('description', 'Introduction', 'long'), F('availability', 'Badge text when no job is current'),
  F('counterLabel', 'Experience counter title'), F('email', 'Email'), F('github', 'GitHub URL'),
  F('linkedin', 'LinkedIn URL'), F('cvUrl', 'Resume (PDF)', 'file'), F('footerCta', 'Footer message'),
];

function tabs(data) {
  const texts = keys => keys.map(k => F(k, words(k)));
  return {
    'Profile': [group('profile', 'Profile', profileFields)],
    'Experience': [list('experience', 'Job', [F('role', 'Role'), F('company', 'Company'), F('location', 'Location'),
      F('period', 'Period shown'), F('startDate', 'Start date', 'date'), F('isCurrent', 'This is my current job', 'check'),
      F('highlights', 'Highlights (one per line)', 'lines'), F('stack', 'Tech used (one per line)', 'lines')], { atTop: true })],
    'Projects': [list('projects', 'Project', [F('title', 'Title'), F('category', 'Category'), F('summary', 'Summary', 'long'),
      F('architecture', 'Architecture notes', 'long'), F('stack', 'Tech used (one per line)', 'lines'),
      F('liveUrl', 'Live URL'), F('repoUrl', 'Code URL'),
      list('images', 'Image', [F('src', 'Image', 'image'), F('caption', 'Caption')], { max: 3 })]),
      group('profile', 'Other projects', [F('otherProjects', 'Names, separated by commas', 'long')])],
    'Tech stack': [list('stacks', 'Card', [F('category', 'Category'), F('items', 'Skills (one per line)', 'lines')])],
    'Education': [list('education', 'Entry', [F('title', 'Title'), F('org', 'Institution'), F('period', 'Period'), F('certificate', 'Certificate image (optional)', 'image')])],
    'Titles & labels': [
      group('nav', 'Menu', texts(Object.keys(data.nav))),
      group('buttons', 'Main buttons', texts(Object.keys(data.buttons))),
      group('sections', 'Section titles', Object.keys(data.sections).map(k => group(k, words(k), [F('eyebrow', 'Small heading'), F('title', 'Title')]))),
      group('labels', 'Small labels', texts(Object.keys(data.labels))),
    ],
  };
}

// Fill in labels that an older data.json does not have
const defaultLabels = {
  "siteTitle": "Software Developer",
  "resume": "Resume ↗",
  "copyEmail": "Copy Email",
  "copied": "Copied!",
  "copyFailed": "Copy failed",
  "all": "All",
  "caseStudy": "Case Study ↗",
  "live": "Live ↗",
  "code": "Code ↗",
  "viewCode": "View Code ↗",
  "visitLive": "Visit Live ↗",
  "overview": "Overview",
  "architecture": "Architecture & Implementation",
  "builtWith": "Built with",
  "active": "Active",
  "otherProjects": "Other projects",
  "viewCertificate": "View certificate ↗",
  "github": "GitHub",
  "linkedin": "LinkedIn",
  "years": "Years",
  "months": "Months",
  "days": "Days",
  "hours": "Hours",
  "minutes": "Mins",
  "seconds": "Secs"
};
const complete = d => ({ ...d, education: (d.education || []).map(e => ({ certificate: '', ...e })), profile: { otherProjects: '', ...d.profile }, labels: { ...defaultLabels, ...d.labels } });

let data, current = 'Profile', dirty = false;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
const button = (text, onclick, cls = 'btn-outline') => el('button', { type: 'button', className: cls, textContent: text, onclick });
const status = text => { $('status').textContent = text; };
function changed() { dirty = true; $('save').disabled = false; status('Unsaved changes'); }

async function api(path, options) {
  const res = await fetch('/admin/api/' + path, options);
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error || 'Request failed. Reload the page and sign in again.');
  return body;
}

function upload(obj, f) {
  const accept = f.type === 'file' ? 'application/pdf' : 'image/jpeg,image/png,image/webp,image/gif';
  const picker = el('input', { type: 'file', accept });
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    status('Uploading…');
    try {
      const { path } = await api('upload', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      obj[f.key] = path;
      changed(); draw();
      status('Uploaded. Press Save to publish.');
    } catch (e) { status(e.message); }
  };
  const value = obj[f.key];
  return el('div', { className: 'field' }, f.label,
    el('div', { className: 'upload' },
      value && f.type === 'image' && el('img', { src: '/' + value, alt: '', onerror: e => e.target.remove() }),
      picker,
      value && button('Remove', () => { obj[f.key] = ''; changed(); draw(); })),
    el('small', { textContent: value || 'No file' }));
}

function control(obj, f) {
  if (f.type === 'group') {
    obj[f.key] ||= {};
    return el('fieldset', { className: 'group' }, el('h2', { textContent: f.label }), ...f.fields.map(x => control(obj[f.key], x)));
  }
  if (f.type === 'list') return listControl(obj, f);
  if (f.type === 'image' || f.type === 'file') return upload(obj, f);

  const long = f.type === 'long' || f.type === 'lines';
  const input = el(long ? 'textarea' : 'input');
  if (long) input.rows = 3; else input.type = f.type === 'check' ? 'checkbox' : f.type === 'date' ? 'date' : 'text';

  if (f.type === 'check') input.checked = !!obj[f.key];
  else input.value = f.type === 'lines' ? (obj[f.key] || []).join('\n') : obj[f.key] || '';

  input.oninput = () => {
    if (f.type === 'check') {
      // only one job can be current
      if (input.checked && f.key === 'isCurrent') data.experience.forEach(j => { j.isCurrent = false; });
      obj[f.key] = input.checked;
    } else if (f.type === 'lines') obj[f.key] = input.value.split('\n').map(s => s.trim()).filter(Boolean);
    else obj[f.key] = input.value;
    changed();
  };
  return f.type === 'check'
    ? el('label', { className: 'field check' }, input, f.label)
    : el('label', { className: 'field' }, f.label, input);
}

function listControl(obj, f) {
  const items = (obj[f.key] ||= []);
  const move = (i, by) => { [items[i], items[i + by]] = [items[i + by], items[i]]; changed(); draw(); };

  const cards = items.map((item, i) => {
    const up = button('↑', () => move(i, -1)); up.disabled = i === 0; up.ariaLabel = 'Move up';
    const down = button('↓', () => move(i, 1)); down.disabled = i === items.length - 1; down.ariaLabel = 'Move down';
    const remove = button('Delete', () => {
      if (confirm(`Delete this ${f.label.toLowerCase()}?`)) { items.splice(i, 1); changed(); draw(); }
    }, 'btn-outline danger');
    const name = item.title || item.company || item.category || item.caption || `${f.label} ${i + 1}`;
    return el('fieldset', { className: 'group' },
      el('div', { className: 'item-head' }, el('h2', { textContent: name }), el('div', {}, up, down, remove)),
      ...f.fields.map(x => control(item, x)));
  });

  const add = button(`+ Add ${f.label.toLowerCase()}`, () => {
    items[f.atTop ? 'unshift' : 'push']({});
    changed(); draw();
  }, 'btn-outline add');
  if (f.max && items.length >= f.max) add.disabled = true;

  return el('div', { className: 'group' }, ...cards, add);
}

function draw() {
  const all = tabs(data);
  const y = scrollY;
  $('tabs').replaceChildren(...Object.keys(all).map(name =>
    button(name, () => { current = name; draw(); scrollTo(0, 0); }, 'filter-btn' + (name === current ? ' active' : ''))));
  $('form').replaceChildren(...all[current].map(f => control(data, f)));
  scrollTo(0, y);
}

$('form').onsubmit = e => e.preventDefault();

$('save').onclick = async () => {
  $('save').disabled = true;
  status('Saving…');
  try {
    await api('content', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    dirty = false;
    status('Saved. The site can take a minute to update.');
  } catch (e) { $('save').disabled = false; status(e.message); }
};

$('restore').onclick = async () => {
  if (!confirm('Load the version from before your last save? Press Save afterwards to publish it.')) return;
  try { data = complete(await api('backup')); changed(); draw(); } catch (e) { status(e.message); }
};

addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

api('content').then(d => { data = complete(d); draw(); status('Ready'); }).catch(e => status(e.message));

// Match the theme chosen on the site
let theme;
try { theme = localStorage.getItem('theme'); } catch {}
document.documentElement.dataset.theme = theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
