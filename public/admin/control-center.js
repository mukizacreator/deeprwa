(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const token = localStorage.getItem('deeprwa_token');
  const clientId = localStorage.getItem('deeprwa_client_id') || localStorage.getItem('deeprwa_clientId') || '';
  const state = { role: 'analyst', userPage: 1, userHasMore: false, users: [], conversationPage: 1, conversationTotal: 0, conversations: [], selectedUserId: '', selectedConversationId: '', initialized: false, busy: false };
  const api = async (url, options = {}) => {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (clientId) headers['X-Client-Id'] = clientId;
    const response = await fetch(url, { ...options, headers, cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const date = value => window.deeprwaAdminDateText ? window.deeprwaAdminDateText(value) : (value && Number.isFinite(new Date(value).getTime()) ? `${new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))} ${Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}` : 'Not recorded');
  function toast(message) { const node = $('#toast'); if (!node) return; node.textContent = message; node.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('show'), 3600); }
  async function buttonAction(button, busyLabel, successLabel, action) {
    if (!button || button.disabled) return;
    const old = button.textContent;
    button.disabled = true; button.textContent = busyLabel; button.setAttribute('aria-busy', 'true');
    try { await action(); button.textContent = successLabel; }
    catch (error) { button.textContent = old; toast(error.message || 'Action failed.'); }
    finally { button.disabled = false; button.removeAttribute('aria-busy'); setTimeout(() => { if (button.isConnected && button.textContent === successLabel) button.textContent = old; }, 1500); }
  }
  function roleLabel(role) { return ({ owner: 'Owner', admin: 'Admin', editor: 'Editor', analyst: 'Analyst', user: 'Standard user' })[role] || 'Standard user'; }
  function accountStatus(user) { if (user.bannedUntil && new Date(user.bannedUntil) > new Date()) return 'Suspended'; return user.emailConfirmedAt ? 'Verified' : 'Needs verification'; }
  function renderUsers() {
    const box = $('#userList'); if (!box) return;
    const query = ($('#userSearch').value || '').trim().toLowerCase();
    const users = state.users.filter(user => `${user.email} ${user.displayName} ${user.id}`.toLowerCase().includes(query));
    box.replaceChildren();
    if (!users.length) { const empty = document.createElement('p'); empty.className = 'muted empty-state'; empty.textContent = query ? 'No accounts on this page match.' : 'No accounts on this page.'; box.append(empty); }
    for (const user of users) {
      const row = document.createElement('button'); row.type = 'button'; row.className = `admin-row${state.selectedUserId === user.id ? ' selected' : ''}`;
      const avatar = document.createElement('span'); avatar.className = 'admin-avatar'; avatar.textContent = (user.displayName || user.email || '?').trim().slice(0, 1).toUpperCase();
      const copy = document.createElement('span'); copy.className = 'admin-row-copy';
      const title = document.createElement('b'); title.textContent = user.displayName || user.email || 'No email';
      const sub = document.createElement('small'); sub.textContent = user.displayName ? user.email : `${roleLabel(user.role)} · ${user.id.slice(0, 8)}`;
      copy.append(title, sub);
      const badge = document.createElement('span'); badge.className = `admin-badge ${user.role === 'owner' ? 'is-owner' : user.role !== 'user' ? 'is-admin' : ''}`; badge.textContent = roleLabel(user.role);
      row.append(avatar, copy, badge); row.addEventListener('click', () => openUser(user)); box.append(row);
    }
    $('#usersPageLabel').textContent = `Page ${state.userPage}`;
    $('#usersPrev').disabled = state.userPage <= 1;
    $('#usersNext').disabled = !state.userHasMore;
  }
  async function loadUsers(page = state.userPage, preserveSelection = true) {
    const data = await api(`/api/admin/users?page=${page}`);
    state.userPage = data.page || page; state.userHasMore = !!data.hasMore; state.users = data.users || [];
    renderUsers();
    if (preserveSelection && state.selectedUserId) {
      const current = state.users.find(user => user.id === state.selectedUserId);
      if (current) await openUser(current, false);
    }
  }
  async function openUser(user, loadSessions = true) {
    state.selectedUserId = user.id; renderUsers();
    const panel = $('#userDetail');
    panel.innerHTML = `<div class="detail-heading"><div><p class="eyebrow">ACCOUNT RECORD</p><h3>${escapeHtml(user.displayName || user.email || 'DeepRWA account')}</h3><p class="muted">${escapeHtml(user.email || 'No email recorded')}</p></div><span class="admin-badge ${user.role === 'owner' ? 'is-owner' : user.role !== 'user' ? 'is-admin' : ''}">${escapeHtml(roleLabel(user.role))}</span></div><dl class="detail-grid"><div><dt>Status</dt><dd>${escapeHtml(accountStatus(user))}</dd></div><div><dt>Email verification</dt><dd>${escapeHtml(date(user.emailConfirmedAt))}</dd></div><div><dt>Created</dt><dd>${escapeHtml(date(user.createdAt))}</dd></div><div><dt>Last sign-in</dt><dd>${escapeHtml(date(user.lastSignInAt))}</dd></div><div><dt>Two-factor authentication</dt><dd>${user.twoFactorEnabled ? 'Enabled' : 'Off'}</dd></div><div><dt>User ID</dt><dd class="mono">${escapeHtml(user.id)}</dd></div></dl><section class="admin-control-block" id="roleControl"><h4>Admin access</h4><p class="muted">Only an owner can change roles. Standard users cannot open this workspace.</p><div class="inline-controls"><select id="userRoleSelect" aria-label="Account role"><option value="user">Standard user</option><option value="analyst">Analyst</option><option value="editor">Editor</option><option value="admin">Admin</option><option value="owner">Owner</option></select><button id="saveUserRole" class="secondary" type="button">Save access role</button></div></section><section class="admin-control-block"><div class="detail-heading"><div><h4>Device sessions</h4><p class="muted">Revoke active sessions to stop access on their next protected request.</p></div><button id="revokeUserSessions" class="danger-button" type="button">Revoke all sessions</button></div><div id="userSessions" class="session-list"><p class="muted">Loading sessions…</p></div></section>${state.role === 'owner' ? '<section class="admin-control-block destructive-block"><h4>Delete account</h4><p class="muted">Permanently remove this account through Supabase Auth. This cannot be undone.</p><button id="deleteUserAccount" class="danger-button" type="button">Delete this account</button></section>' : ''}`;
    const select = $('#userRoleSelect'); select.value = user.role || 'user'; select.disabled = state.role !== 'owner'; $('#saveUserRole').disabled = state.role !== 'owner';
    $('#saveUserRole').addEventListener('click', async event => {
      const button = event.currentTarget, role = select.value;
      if (role !== user.role && !window.confirm(`Set ${user.email || 'this account'} to ${roleLabel(role)}?`)) return;
      await buttonAction(button, 'Saving…', 'Role saved', async () => {
        await api(`/api/admin/users/${encodeURIComponent(user.id)}/role`, { method: 'PUT', body: JSON.stringify({ role }) });
        await loadUsers(state.userPage, false); const updated = state.users.find(item => item.id === user.id) || { ...user, role }; await openUser(updated);
        toast(`Access role updated: ${roleLabel(role)}.`);
      });
    });
    $('#revokeUserSessions').addEventListener('click', async event => {
      if (!window.confirm(`Revoke every active session for ${user.email || 'this account'}?`)) return;
      await buttonAction(event.currentTarget, 'Revoking…', 'Sessions revoked', async () => {
        const result = await api(`/api/admin/users/${encodeURIComponent(user.id)}/revoke-sessions`, { method: 'POST', body: '{}' });
        toast(`${result.revoked || 0} active session(s) revoked.`); await loadSessionsForUser(user);
      });
    });
    const deleteAccountButton = $('#deleteUserAccount');
    if (deleteAccountButton) deleteAccountButton.addEventListener('click', async event => {
      const expected = user.email || '';
      const typed = window.prompt(`Permanently delete ${expected || 'this account'}? Type the exact account email to confirm.`);
      if (typed !== expected) { if (typed !== null) toast('Email did not match. Account was not deleted.'); return; }
      await buttonAction(event.currentTarget, 'Deleting account…', 'Account deleted', async () => {
        await api(`/api/admin/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
        state.selectedUserId = ''; $('#userDetail').innerHTML = '<div class="empty-icon">✓</div><h3>Account deleted</h3><p class="muted">The account was permanently removed.</p>';
        await loadUsers(state.userPage, false); toast('Account deleted.');
      });
    });
    if (loadSessions) await loadSessionsForUser(user);
  }
  async function loadSessionsForUser(user) {
    const box = $('#userSessions'); if (!box || state.selectedUserId !== user.id) return;
    try {
      const data = await api(`/api/admin/users/${encodeURIComponent(user.id)}/sessions`); box.replaceChildren();
      const sessions = data.sessions || [];
      if (!sessions.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'No device sessions are recorded.'; box.append(p); return; }
      for (const session of sessions) {
        const row = document.createElement('article'); row.className = 'session-row';
        const title = document.createElement('b'); title.textContent = session.device || 'Unknown device';
        const detail = document.createElement('small'); detail.textContent = `${session.revoked ? 'Revoked' : 'Active'} · ${date(session.last_active)}${session.ip ? ` · ${session.ip}` : ''}`;
        const ua = document.createElement('small'); ua.className = 'session-ua'; ua.textContent = session.user_agent || 'Device details unavailable';
        row.append(title, detail, ua); box.append(row);
      }
    } catch (error) { box.textContent = error.message || 'Could not load sessions.'; }
  }
  function renderConversations() {
    const box = $('#conversationList'); if (!box) return;
    const query = ($('#conversationSearch').value || '').trim().toLowerCase();
    const rows = state.conversations.filter(row => `${row.title || ''} ${row.user?.email || ''} ${row.user?.display_name || ''} ${row.id}`.toLowerCase().includes(query));
    box.replaceChildren();
    if (!rows.length) { const empty = document.createElement('p'); empty.className = 'muted empty-state'; empty.textContent = query ? 'No conversations on this page match.' : 'No conversations on this page.'; box.append(empty); }
    for (const conv of rows) {
      const button = document.createElement('button'); button.type = 'button'; button.className = `admin-row${state.selectedConversationId === conv.id ? ' selected' : ''}`;
      const icon = document.createElement('span'); icon.className = 'admin-avatar'; icon.textContent = '◈';
      const copy = document.createElement('span'); copy.className = 'admin-row-copy';
      const title = document.createElement('b'); title.textContent = conv.title || 'Untitled conversation';
      const sub = document.createElement('small'); sub.textContent = `${conv.user?.email || conv.user_id || 'Unknown account'} · ${date(conv.updated_at)}`;
      copy.append(title, sub); button.append(icon, copy); button.addEventListener('click', () => openConversation(conv)); box.append(button);
    }
    const pages = Math.max(1, Math.ceil(state.conversationTotal / 30));
    $('#conversationsPageLabel').textContent = `Page ${state.conversationPage} of ${pages} · ${state.conversationTotal} total`;
    $('#conversationsPrev').disabled = state.conversationPage <= 1; $('#conversationsNext').disabled = state.conversationPage >= pages;
  }
  async function loadConversations(page = state.conversationPage, preserveSelection = true) {
    const data = await api(`/api/admin/conversations?page=${page}`);
    state.conversationPage = data.page || page; state.conversationTotal = data.total || 0; state.conversations = data.conversations || []; renderConversations();
    if (preserveSelection && state.selectedConversationId) {
      const current = state.conversations.find(row => String(row.id) === String(state.selectedConversationId));
      if (current) await openConversation(current, false);
    }
  }
  async function openConversation(conv, loadMessages = true) {
    state.selectedConversationId = String(conv.id); renderConversations();
    const panel = $('#conversationDetail');
    panel.innerHTML = `<div class="detail-heading"><div><p class="eyebrow">SAVED CONVERSATION</p><h3>${escapeHtml(conv.title || 'Untitled conversation')}</h3><p class="muted">${escapeHtml(conv.user?.email || conv.user_id || 'Unknown account')}</p></div><button id="deleteConversation" class="danger-button" type="button">Delete conversation</button></div><p class="detail-meta">Created ${escapeHtml(date(conv.created_at))} · Updated ${escapeHtml(date(conv.updated_at))} · ID <span class="mono">${escapeHtml(conv.id)}</span></p><div id="conversationMessages" class="message-list"><p class="muted">Loading messages…</p></div><div class="page-actions"><button id="messagesPrev" class="secondary" type="button">← Earlier messages</button><span id="messagesPageLabel" class="muted">Page 1</span><button id="messagesNext" class="secondary" type="button">Later messages →</button></div>`;
    const deleteButton = $('#deleteConversation');
    deleteButton.addEventListener('click', async event => {
      if (!window.confirm(`Permanently delete “${conv.title || 'Untitled conversation'}” and its saved messages? This cannot be undone.`)) return;
      await buttonAction(event.currentTarget, 'Deleting…', 'Deleted', async () => {
        await api(`/api/admin/conversations/${encodeURIComponent(conv.id)}`, { method: 'DELETE' });
        state.selectedConversationId = ''; $('#conversationDetail').innerHTML = '<div class="empty-icon">✓</div><h3>Conversation deleted</h3><p class="muted">The saved conversation was removed.</p>';
        await loadConversations(state.conversationPage, false); toast('Conversation deleted.');
      });
    });
    if (loadMessages) await loadMessagesForConversation(conv.id, 1);
  }
  async function loadMessagesForConversation(id, page) {
    const box = $('#conversationMessages'); if (!box) return;
    try {
      const data = await api(`/api/admin/conversations/${encodeURIComponent(id)}/messages?page=${page}`); if (state.selectedConversationId !== String(id)) return;
      box.replaceChildren(); const messages = data.messages || [];
      if (!messages.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'This conversation has no stored messages.'; box.append(p); }
      for (const message of messages) {
        const card = document.createElement('article'); card.className = `message-item ${message.role === 'assistant' ? 'assistant-message' : 'user-message'}`;
        const header = document.createElement('header'); const role = document.createElement('b'); role.textContent = message.role || 'Message'; const stamp = document.createElement('time'); stamp.textContent = date(message.created_at); header.append(role, stamp);
        const body = document.createElement('div'); body.className = 'message-content'; body.textContent = message.content || '(No text content)'; card.append(header, body);
        const raw = document.createElement('details'); raw.className = 'message-raw'; const summary = document.createElement('summary'); summary.textContent = 'Show all stored message fields'; const pre = document.createElement('pre'); raw.addEventListener('toggle', () => { if (raw.open && !pre.dataset.loaded) { pre.textContent = JSON.stringify(message, null, 2); pre.dataset.loaded = 'true'; } }); raw.append(summary, pre); card.append(raw); box.append(card);
      }
      const pages = Math.max(1, Math.ceil((data.total || 0) / data.perPage)); $('#messagesPageLabel').textContent = `Page ${page} of ${pages} · ${data.total || 0} messages`;
      $('#messagesPrev').disabled = page <= 1; $('#messagesNext').disabled = page >= pages;
      $('#messagesPrev').onclick = () => loadMessagesForConversation(id, Math.max(1, page - 1)); $('#messagesNext').onclick = () => loadMessagesForConversation(id, Math.min(pages, page + 1));
    } catch (error) { box.textContent = error.message || 'Could not load messages.'; }
  }
  function activeView() { return document.querySelector('.tab.active')?.dataset.view || 'home'; }
  async function refreshActive(silent = false) {
    if (state.busy || !$('#app') || $('#app').hidden || !['app', 'gift'].includes(window.deeprwaAdminArea)) return;
    state.busy = true;
    try {
      if (window.deeprwaAdminArea === 'gift') {
        if (activeView() === 'gifts') document.dispatchEvent(new CustomEvent('deeprwa-admin-refresh-gifts'));
        else if (activeView() === 'giftActivity') document.dispatchEvent(new CustomEvent('deeprwa-admin-refresh-gift-activity'));
        else if (activeView() === 'announcements') document.dispatchEvent(new CustomEvent('deeprwa-admin-refresh-announcements'));
      } else if (activeView() === 'users') await loadUsers(state.userPage);
      else if (activeView() === 'conversations') await loadConversations(state.conversationPage);
      else if (activeView() === 'announcements') document.dispatchEvent(new CustomEvent('deeprwa-admin-refresh-announcements'));
      else if (activeView() === 'activity' || activeView() === 'home') document.dispatchEvent(new CustomEvent('deeprwa-admin-refresh-activity'));
      else if (activeView() === 'gifts') document.dispatchEvent(new CustomEvent('deeprwa-admin-refresh-gifts'));
      if (!silent) toast('Current workspace data refreshed.');
    } catch (error) { if (!silent) toast(error.message || 'Refresh failed.'); }
    finally { state.busy = false; }
  }
  function init() {
    if (state.initialized || !$('#app') || $('#app').hidden) return;
    state.initialized = true;
    $('#userSearch').addEventListener('input', renderUsers); $('#conversationSearch').addEventListener('input', renderConversations);
    $('#usersRefresh').addEventListener('click', event => buttonAction(event.currentTarget, 'Refreshing…', 'Updated', () => loadUsers(state.userPage)));
    $('#conversationsRefresh').addEventListener('click', event => buttonAction(event.currentTarget, 'Refreshing…', 'Updated', () => loadConversations(state.conversationPage)));
    $('#usersPrev').addEventListener('click', () => loadUsers(Math.max(1, state.userPage - 1), false).catch(error => toast(error.message)));
    $('#usersNext').addEventListener('click', () => loadUsers(state.userPage + 1, false).catch(error => toast(error.message)));
    $('#conversationsPrev').addEventListener('click', () => loadConversations(Math.max(1, state.conversationPage - 1), false).catch(error => toast(error.message)));
    $('#conversationsNext').addEventListener('click', () => loadConversations(state.conversationPage + 1, false).catch(error => toast(error.message)));
    $('#refresh').textContent = 'Refresh workspace';
    $('#refresh').addEventListener('click', event => buttonAction(event.currentTarget, 'Refreshing…', 'Updated', () => refreshActive(false)));
    document.addEventListener('deeprwa-admin-refresh', () => refreshActive(false));
    state.role = window.deeprwaAdminRole || 'analyst';
    const canManageAccounts = ['owner', 'admin'].includes(state.role);
    if (!canManageAccounts) document.querySelectorAll('.tab[data-view="users"],.tab[data-view="conversations"],.choice[data-view="users"],.choice[data-view="conversations"]').forEach(node => node.hidden = true);
    document.addEventListener('deeprwa-admin-area-changed', event => {
      if (event.detail?.area !== 'app' || !canManageAccounts) return;
      loadUsers(1).catch(error => { $('#userList').textContent = error.message || 'Could not load accounts.'; });
      loadConversations(1).catch(error => { $('#conversationList').textContent = error.message || 'Could not load conversations.'; });
    });
    window.setInterval(() => refreshActive(true), 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshActive(true); });
  }
  document.addEventListener('deeprwa-admin-area-changed', event => { if (['app', 'gift'].includes(event.detail?.area)) init(); });
  const watcher = new MutationObserver(init); watcher.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
  init();
})();
