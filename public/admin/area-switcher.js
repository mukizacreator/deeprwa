(() => {
  'use strict';
  const chooser = document.getElementById('adminAreaChooser');
  const switchButton = document.getElementById('areaSwitch');
  const brand = document.getElementById('areaBrand');
  const title = document.getElementById('areaTitle');
  const eyebrow = document.getElementById('areaEyebrow');
  const description = document.getElementById('areaDescription');
  const app = document.getElementById('app');
  if (!chooser || !switchButton) return;
  let ready = false;
  function showChooser() { if (!ready) return; chooser.hidden = false; }
  function selectArea(area) {
    if (!ready || !['app', 'gift'].includes(area)) return;
    if (app) app.hidden = false;
    const isApp = area === 'app';
    document.body.dataset.adminArea = area;
    chooser.hidden = true;
    switchButton.hidden = false;
    if (brand) brand.textContent = isApp ? 'DEEP RWA AI ADMIN' : 'GIFT ADMIN';
    if (title) title.textContent = isApp ? 'DeepRWA AI control room' : 'Gift experience studio';
    if (eyebrow) eyebrow.textContent = isApp ? 'DEEP RWA OPERATIONS' : 'GIFT ADMINISTRATION';
    if (description) description.textContent = isApp
      ? 'Manage DeepRWA accounts, conversations, service activity and app announcements.'
      : 'Manage recipients, gift content, publishing, visitor activity and gift announcements.';
    const allowed = isApp ? new Set(['home', 'users', 'conversations', 'announcements', 'activity', 'systemPrompt']) : new Set(['gifts', 'giftActivity', 'announcements']);
    document.querySelectorAll('.tabs [data-view]').forEach(node => { node.hidden = !allowed.has(node.dataset.view); });
    document.querySelectorAll('.view').forEach(node => { node.hidden = node.id !== (isApp ? 'view-home' : 'view-gifts'); });
    const audienceField = document.querySelector('#announcementForm [name=audience]');
    if (audienceField) { audienceField.value = area; [...audienceField.options].forEach(option => { option.hidden = option.value !== area; }); audienceField.closest('label')?.setAttribute('hidden', ''); }
    document.querySelectorAll('.tab').forEach(node => node.classList.toggle('active', node.dataset.view === (isApp ? 'home' : 'gifts')));
    document.dispatchEvent(new CustomEvent('deeprwa-admin-load-area', { detail: { area } }));
  }
  chooser.querySelectorAll('[data-admin-area]').forEach(button => button.addEventListener('click', () => selectArea(button.dataset.adminArea)));
  document.addEventListener('deeprwa-admin-denied', () => { chooser.hidden = true; });
  switchButton.addEventListener('click', showChooser);
  document.addEventListener('deeprwa-admin-ready', () => {
    if (ready) return;
    ready = true;
    chooser.setAttribute('aria-busy', 'false');
    chooser.querySelectorAll('[data-admin-area]').forEach(button => { button.disabled = false; });
    showChooser();
  });
})();
