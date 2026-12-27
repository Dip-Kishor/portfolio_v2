const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tags = list => (list || []).map(t => `<span class="tag">${esc(t)}</span>`).join('');
const link = (url, label, cls = '') => url ? `<a href="${esc(url)}" class="${cls}" target="_blank" rel="noreferrer">${label}</a>` : '';

let data;

// Used when data.json has no value for a label
const defaults = {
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
const label = key => data?.labels?.[key] || defaults[key];

const imagesOf = p => (p.images || []).filter(i => i && i.src).slice(0, 3);
const ALL = '__all';
let activeCategory = ALL;

function renderProjects() {
  const categories = [ALL, ...new Set(data.projects.map(p => p.category).filter(Boolean))];
  $('filter-buttons').replaceChildren(...categories.map(cat => {
    const b = document.createElement('button');
    b.className = 'filter-btn' + (cat === activeCategory ? ' active' : '');
    b.textContent = cat === ALL ? label('all') : cat;
    b.setAttribute('aria-pressed', cat === activeCategory);
    b.onclick = () => { activeCategory = cat; renderProjects(); $('filter-buttons').querySelector('.active').focus(); };
    return b;
  }));

  const shown = data.projects.filter(p => activeCategory === ALL || p.category === activeCategory).slice(0, 8);

  // Names only: projects after the 8th, plus those typed in the admin
  const others = [...data.projects.slice(8).map(p => p.title),
    ...String(data.profile.otherProjects || '').split(',')].map(n => n.trim()).filter(Boolean);
  const box = $('other-projects');
  box.hidden = activeCategory !== ALL || !others.length;
  box.innerHTML = `<h3>${esc(label('otherProjects'))}</h3><div class="tech-tags">${tags(others)}</div>`;
  $('projects-grid').innerHTML = shown.map(p => `
    <article class="project-card">
      <div>
        <div class="project-thumb">
          <span>${esc(p.title.split('—')[0].trim())}</span>
          ${imagesOf(p)[0] ? `<img src="${esc(imagesOf(p)[0].src)}" alt="Screenshot of ${esc(p.title)}" loading="lazy">` : ''}
        </div>
        <div class="project-cat">${esc(p.category)}</div>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.summary)}</p>
      </div>
      <div>
        <div class="tech-tags">${tags(p.stack)}</div>
        <div class="project-links">
          <button data-case="${data.projects.indexOf(p)}">${esc(label('caseStudy'))}</button>
          ${link(p.liveUrl, esc(label('live')), 'secondary')}
          ${link(p.repoUrl, esc(label('code')), 'secondary')}
        </div>
      </div>
    </article>`).join('');
}

function setupGallery(p) {
  const gallery = $('case-modal').querySelector('.gallery');
  if (!gallery) return;
  const thumbs = [...gallery.querySelectorAll('button')];

  const show = button => {
    const img = button.querySelector('img');
    $('gallery-main').src = img.src;
    $('gallery-main').alt = img.dataset.caption || 'Screenshot of ' + p.title;
    $('gallery-caption').textContent = img.dataset.caption;
    thumbs.forEach(t => t.setAttribute('aria-current', t === button));
  };

  // Drop images whose file is missing
  const refresh = () => {
    const left = thumbs.filter(t => t.isConnected);
    if (!left.length) return gallery.remove();
    gallery.querySelector('.gallery-thumbs').hidden = left.length < 2;
    if (!left.some(t => t.getAttribute('aria-current') === 'true')) show(left[0]);
  };

  thumbs.forEach(t => {
    t.onclick = () => show(t);
    t.querySelector('img').onerror = () => { t.remove(); refresh(); };
  });
  refresh();
}

function openCaseStudy(p) {
  const links = link(p.repoUrl, esc(label('viewCode')), 'btn-outline') + link(p.liveUrl, esc(label('visitLive')), 'btn-primary');
  $('case-modal').innerHTML = `
    <div class="case-head">
      <span class="case-cat">${esc(p.category)}</span>
      <h3 id="case-title">${esc(p.title)}</h3>
      <form method="dialog" class="case-x"><button aria-label="Close">×</button></form>
    </div>
    <div class="case-body">
      ${imagesOf(p).length ? `
      <div class="gallery">
        <figure><img id="gallery-main" alt=""><figcaption id="gallery-caption"></figcaption></figure>
        <div class="gallery-thumbs">${imagesOf(p).map((img, i) => `
          <button type="button" aria-label="Show image ${i + 1}">
            <img src="${esc(img.src)}" alt="" data-caption="${esc(img.caption)}">
          </button>`).join('')}
        </div>
      </div>` : ''}
      <div><h4>${esc(label('overview'))}</h4><p>${esc(p.summary)}</p></div>
      ${p.architecture ? `<div class="case-note"><h4>${esc(label('architecture'))}</h4><p>${esc(p.architecture)}</p></div>` : ''}
      <div><h4>${esc(label('builtWith'))}</h4><div class="tech-tags">${tags(p.stack)}</div></div>
    </div>
    ${links ? `<div class="case-foot">${links}</div>` : ''}`;
  setupGallery(p);
  $('case-modal').showModal();
}

// Experience counter: runs from the oldest job's start date
function startOf(job) {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(job.startDate || '');
  if (d) return new Date(d[1], d[2] - 1, d[3]);
  const year = /\d{4}/.exec(job.period || '');   // fallback: 1 January of the first year
  return year ? new Date(year[0], 0, 1) : null;
}

function addMonths(date, n) {
  const r = new Date(date);
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  r.setDate(Math.min(date.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
  return r;
}

function elapsed(start, now) {
  let months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth();
  if (addMonths(start, months) > now) months--;
  let s = Math.floor((now - addMonths(start, months)) / 1000);
  const days = Math.floor(s / 86400); s %= 86400;
  const hours = Math.floor(s / 3600); s %= 3600;
  return [Math.floor(months / 12), months % 12, days, hours, Math.floor(s / 60), s % 60];
}

let timer;
function startCounter() {
  clearInterval(timer);
  const starts = data.experience.map(startOf).filter(d => d && d <= new Date());
  if (!starts.length) return;
  const first = new Date(Math.min(...starts));
  const units = ['years', 'months', 'days', 'hours', 'minutes', 'seconds'].map(label);
  $('counter-label').textContent = data.profile.counterLabel || 'Professional experience';
  $('counter-grid').innerHTML = units.map(u => `<div class="counter-box"><strong>0</strong><span>${esc(u)}</span></div>`).join('');
  const numbers = $('counter-grid').querySelectorAll('strong');
  const tick = () => elapsed(first, new Date()).forEach((v, i) => { numbers[i].textContent = v; });
  tick();
  timer = setInterval(tick, 1000);
  $('counter').hidden = false;
}

function render() {
  const p = data.profile;
  document.title = `${p.name} — ${label('siteTitle')}`;
  $('copy-email-btn').textContent = label('copyEmail');
  document.querySelectorAll('[data-text]').forEach(n => {
    n.textContent = n.dataset.text.split('.').reduce((o, k) => o?.[k], data) ?? '';
  });
  $('nav-brand').textContent = p.name;
  if (p.photo) document.querySelector('.hero-photo').src = p.photo;
  document.querySelector('.hero-photo').alt = 'Portrait of ' + p.name;
  $('hero-headline').textContent = p.headline;
  $('hero-description').textContent = p.description;
  $('footer-cta').textContent = p.footerCta;
  $('footer-email').textContent = p.email;
  $('footer-copy').textContent = `© ${new Date().getFullYear()} ${p.name}`;
  $('nav-cv-link').textContent = label('resume');
  if (p.cvUrl) $('nav-cv-link').href = p.cvUrl; else $('nav-cv-link').remove();
  $('hero-socials').innerHTML = ['github', 'linkedin'].map(k => p[k] ? `<a href="${esc(p[k])}" class="social-icon" target="_blank" rel="noreferrer" aria-label="${esc(label(k))}" title="${esc(label(k))}"><i class="fa-brands fa-${k}" aria-hidden="true"></i></a>` : '').join('');

  const job = data.experience.find(j => j.isCurrent);
  $('current-role-badge').textContent = job ? `${job.role} at ${job.company} · ${job.location}` : p.availability;

  startCounter();
  renderProjects();

  $('experience-timeline').innerHTML = data.experience.map(j => `
    <div class="timeline-item ${j.isCurrent ? 'is-active' : ''}">
      <span class="timeline-dot"></span>
      <div class="timeline-head">
        <h3>${esc(j.role)} <span class="company">· ${esc(j.company)}</span>
          ${j.isCurrent ? `<span class="active-badge">${esc(label('active'))}</span>` : ''}</h3>
        <span class="timeline-period">${esc(j.period)} · ${esc(j.location)}</span>
      </div>
      <ul class="timeline-bullets">${(j.highlights || []).map(h => `<li>${esc(h)}</li>`).join('')}</ul>
      <div class="tech-tags" style="margin-top:12px">${tags(j.stack)}</div>
    </div>`).join('');

  $('stack-grid').innerHTML = data.stacks.map(g => `
    <div class="stack-card"><h3>${esc(g.category)}</h3><div class="tech-tags">${tags(g.items)}</div></div>`).join('');

  $('education-grid').innerHTML = data.education.map(e => `
    <div class="edu-card"><h3>${esc(e.title)}</h3><div class="edu-org">${esc(e.org)}</div><div class="edu-meta">${esc(e.period)}</div>${e.certificate ? `<a class="edu-cert" href="${esc(e.certificate)}" target="_blank" rel="noreferrer"><img src="${esc(e.certificate)}" alt="Certificate: ${esc(e.title)}" loading="lazy"><span>${esc(label('viewCertificate'))}</span></a>` : ''}</div>`).join('');

  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme-toggle').textContent = theme === 'dark' ? '☀️' : '🌙';
}
let saved;
try { saved = localStorage.getItem('theme'); } catch {}
setTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme-toggle').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  try { localStorage.setItem('theme', next); } catch {}
};

$('copy-email-btn').onclick = async () => {
  try {
    await navigator.clipboard.writeText(data.profile.email);
    $('copy-email-btn').textContent = label('copied');
  } catch { $('copy-email-btn').textContent = label('copyFailed'); }
  setTimeout(() => { $('copy-email-btn').textContent = label('copyEmail'); }, 1800);
};
$('projects-grid').onclick = e => {
  const b = e.target.closest('[data-case]');
  if (b) openCaseStudy(data.projects[b.dataset.case]);
};
// If a cover image is missing, show the project name instead
$('projects-grid').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
$('case-modal').onclick = e => { if (e.target === $('case-modal')) $('case-modal').close(); };

fetch('data.json', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(json => { data = json; render(); })
  .catch(err => {
    console.error(err);
    $('hero-headline').textContent = location.protocol === 'file:'
      ? 'Open this site through a local server (run: python -m http.server).'
      : 'Content could not be loaded. Please refresh the page.';
  });
