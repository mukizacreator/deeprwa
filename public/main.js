// DeepRWA — Complete frontend logic (rev.4.8.2)

// ============ CLIENT ID ============
function getOrCreateClientId() {
  const key = 'deeprwa_client_id';
  let id = localStorage.getItem(key);
  if (!id || !/^c_[a-f0-9]{32}$/.test(id)) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    id = 'c_' + Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(key, id);
  }
  return id;
}
const CLIENT_ID = getOrCreateClientId();

// ============ COMPATIBILITY ============
// Older iPhones (iOS < 16) don't have form.requestSubmit(), which voice mode
// and the suggestion chips rely on.
if (typeof HTMLFormElement !== 'undefined' && !HTMLFormElement.prototype.requestSubmit) {
  HTMLFormElement.prototype.requestSubmit = function () {
    this.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };
}

// ============ PLATFORM DETECTION ============
const PLATFORM = (() => {
  const ua = navigator.userAgent || '';
  const isIPadOS = /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPadOS;
  const isAndroid = /Android/i.test(ua);
  const isChromeOS = /CrOS/.test(ua);
  const isWindows = /Windows/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
  const isLinux = /Linux/i.test(ua) && !isAndroid && !isChromeOS;
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isEdge = /Edg(A|iOS)?\//i.test(ua);
  const isOpera = /OPR\/|OPT\/|Opera/i.test(ua);
  const isFirefox = /Firefox\/|FxiOS/i.test(ua);
  const isInApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|MicroMessenger|TikTok|musical_ly|Snapchat|Twitter|LinkedInApp|GSA\//i.test(ua) || (isAndroid && /; wv\)/.test(ua));
  const isChrome = /Chrome\/|CriOS/i.test(ua) && !isEdge && !isOpera && !isSamsung;
  const isSafari = /Safari\//i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile|Tablet/i.test(ua);
  const os = isIOS ? (isIPadOS || /iPad/.test(ua) ? 'iPadOS' : 'iOS') : isAndroid ? 'Android' : isChromeOS ? 'ChromeOS'
    : isWindows ? 'Windows' : isMac ? 'macOS' : isLinux ? 'Linux' : 'your device';
  const browser = isInApp ? 'in-app browser' : isSamsung ? 'Samsung Internet' : isEdge ? 'Edge' : isOpera ? 'Opera'
    : isFirefox ? 'Firefox' : isChrome ? 'Chrome' : isSafari ? 'Safari' : 'browser';
  return { ua, isIOS, isIPadOS, isAndroid, isChromeOS, isWindows, isMac, isLinux, isSamsung, isEdge, isOpera, isFirefox, isInApp, isChrome, isSafari, isMobile, os, browser };
})();

function isStandaloneApp() {
  try {
    if (['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(m => window.matchMedia(`(display-mode: ${m})`).matches)) return true;
  } catch {}
  return window.navigator.standalone === true;
}

// ============ EARLY INSTALL-PROMPT CAPTURE ============
let _deferredInstallPrompt = null;
let _onInstallPromptReady = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _deferredInstallPrompt = e;
  if (document.body) document.body.classList.add('can-install');
  if (typeof _onInstallPromptReady === 'function') { const f = _onInstallPromptReady; _onInstallPromptReady = null; f(); }
});
window.addEventListener('appinstalled', () => {
  _deferredInstallPrompt = null;
  try { localStorage.setItem('deeprwa_installed', '1'); } catch {}
  if (document.body) document.body.classList.remove('can-install');
  hideInstallBanner();
  toast('DeepRWA installed! Open it from your home screen or app list.', 'success', 5000);
});

// ============ AUTH MODAL STATE PERSISTENCE ============
const AUTH_MODAL_KEY = 'deeprwa_auth_modal_v1';
function saveAuthModalState(payload) {
  try { if (!payload) sessionStorage.removeItem(AUTH_MODAL_KEY); else sessionStorage.setItem(AUTH_MODAL_KEY, JSON.stringify(payload)); } catch {}
}
function loadAuthModalState() {
  try { const raw = sessionStorage.getItem(AUTH_MODAL_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function clearAuthModalState() { try { sessionStorage.removeItem(AUTH_MODAL_KEY); } catch {} }

// ============ VISUAL VIEWPORT ============
function setupVisualViewport() {
  if (!window.visualViewport) return;
  const apply = () => {
    const vv = window.visualViewport;
    document.documentElement.style.setProperty('--vvh', vv.height + 'px');
  };
  window.visualViewport.addEventListener('resize', apply);
  window.visualViewport.addEventListener('scroll', apply);
  apply();
}

// ============ STATE ============
const state = {
  user: null,
  token: localStorage.getItem('deeprwa_token') || null,
  chats: [],
  activeChatId: null,
  messages: [],
  isGenerating: false,
  abortController: null,
  attachments: [],
  editingMessageId: null,
  editingValue: '',
  messageVersions: {},
  view: 'chats',
  authModal: { mode: 'login', pendingToken: null, forgot: { email: null, pendingToken: null, grantedToken: null } },
  sessionCheckInterval: null,
  lastSessionCheck: 0,
  _pendingAction: null,
  _pendingPw: null,
  _loginAt: 0,
  _filesCache: [],
  _selectedFiles: new Set(),
  _multiSelectMode: false,
  _chatMultiSelectMode: false,
  _selectedChats: new Set(),
  _onStreamDone: null,
  _streamingTTS: false,
  _inlineDictationActive: false,
  _inlineRecorder: null,
  _voiceModeStreaming: false,
  _followStream: true
};

// ============ DOM ============
const $ = (id) => document.getElementById(id);
const chatEl = $('chat');
const formEl = $('composer');
const inputEl = $('input');
const sendBtn = $('sendBtn');
const micBtn = $('micBtn');
const newChatBtn = $('newChatBtn');
const sidebar = $('sidebar');
const sidebarBackdrop = $('sidebarBackdrop');
const menuBtn = $('menuBtn');
const expandBtn = $('expandBtn');
const sidebarCollapseBtn = $('sidebarCollapseBtn');
const attachBtn = $('attachBtn');
const fileInput = $('fileInput');
const filePreviews = $('filePreviews');
const sidebarNav = $('sidebarNav');
const sidebarContent = $('sidebarContent');
const sidebarFooter = $('sidebarFooter');
const filesMultiBar = $('filesMultiBar');
const filesSelectAllBtn = $('filesSelectAllBtn');
const filesDeleteSelectedBtn = $('filesDeleteSelectedBtn');
const filesDeleteCountLabel = $('filesDeleteCountLabel');
const filesCancelSelectBtn = $('filesCancelSelectBtn');
const chatsMultiBar = $('chatsMultiBar');
const chatsSelectAllBtn = $('chatsSelectAllBtn');
const chatsPinSelectedBtn = $('chatsPinSelectedBtn');
const chatsDeleteSelectedBtn = $('chatsDeleteSelectedBtn');
const chatsDeleteCountLabel = $('chatsDeleteCountLabel');
const chatsCancelSelectBtn = $('chatsCancelSelectBtn');
const authModal = $('authModal');
const authModalBody = $('authModalBody');
const authModalClose = $('authModalClose');
const profileModal = $('profileModal');
const profileModalClose = $('profileModalClose');
const profileModalBody = $('profileModalBody');
const settingsModal = $('settingsModal');
const settingsModalClose = $('settingsModalClose');
const settingsSidebar = $('settingsSidebar');
const settingsContent = $('settingsContent');
const accountDropdown = $('accountDropdown');
const shareModal = $('shareModal');
const shareModalClose = $('shareModalClose');
const shareLinkInput = $('shareLinkInput');
const copyShareLink = $('copyShareLink');
const renameModal = $('renameModal');
const renameModalClose = $('renameModalClose');
const renameInput = $('renameInput');
const renameSubmit = $('renameSubmit');
const confirmModal = $('confirmModal');
const confirmTitle = $('confirmTitle');
const confirmText = $('confirmText');
const confirmCancel = $('confirmCancel');
const confirmOk = $('confirmOk');
const fileViewModal = $('fileViewModal');
const fileViewModalClose = $('fileViewModalClose');
const fileViewBody = $('fileViewBody');
const toastContainer = $('toastContainer');
const voiceStatus = $('voiceStatus');
const voiceLabel = $('voiceLabel');

// ============ UTILS ============
function refreshIcons() { if (window.lucide) window.lucide.createIcons(); }
function escapeHtml(t) { return String(t || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function escapeHtmlOutsideCode(text) {
  const lines = (text || '').split('\n');
  let inCode = false;
  return lines.map(line => {
    if (/^\s*```/.test(line)) { inCode = !inCode; return line; }
    if (inCode) return line;
    let cleaned = line
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<hr\s*\/?>/gi, '\n')
      .replace(/<a\s+[^>]*?href\s*=\s*["']([^"']*)["'][^>]*?>(.*?)<\/a>/gi, '[$2]($1)')
      .replace(/<\/?(p|div|span|strong|em|b|i|u|ul|ol|li|blockquote|table|thead|tbody|tr|td|th|h[1-6]|section|article|header|footer|nav|aside|main|pre|code|sup|sub|small|mark|del|ins|figure|figcaption|picture|source|video|audio|canvas|iframe|form|input|button|select|textarea|label|fieldset|legend|details|summary|body|html|head|title|meta|link|script|style)[^>]*>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    return cleaned.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }).join('\n');
}

function renderMarkdown(text) {
  const safe = escapeHtmlOutsideCode(text || '');
  let html;
  try { html = window.marked.parse(safe, { breaks: true, gfm: true }); }
  catch { return safe.replace(/\n/g, '<br>'); }
  html = html.replace(/<hr\s*\/?>/gi, '');
  html = html.replace(/<a\s+([^>]*?)>/gi, (_match, attrs) => {
    const cleanedAttrs = attrs
      .replace(/\btarget\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\brel\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .trim();
    return `<a ${cleanedAttrs ? cleanedAttrs + ' ' : ''}target="_blank" rel="noopener noreferrer">`;
  });
  return html;
}

function scrollBottom(force = false) {
  // Streaming must never keep pulling the reader's viewport down. We move to
  // the new reply once when it is created, then leave all scrolling to them.
  if (!force && state.isGenerating) return;
  chatEl.scrollTop = chatEl.scrollHeight;
}
chatEl.addEventListener('scroll', () => {
  if (!state.isGenerating) return;
  const gap = chatEl.scrollHeight - chatEl.clientHeight - chatEl.scrollTop;
  state._followStream = gap <= 56;
}, { passive: true });
function bindEnterToPrimary(container) {
  if (!container) return;
  container.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.target?.tagName !== 'INPUT') return;
    const input = event.target;
    if (input.disabled || input.readOnly || ['button', 'submit', 'checkbox', 'radio', 'file'].includes(input.type)) return;
    const scope = input.closest('.settings-section') || container;
    const button = scope.querySelector('button.btn-primary:not(:disabled),button.btn-danger:not(:disabled)')
      || container.querySelector('button.btn-primary:not(:disabled),button.btn-danger:not(:disabled)');
    if (!button) return;
    event.preventDefault();
    button.click();
  });
}
bindEnterToPrimary(authModalBody);
bindEnterToPrimary(settingsContent);
renameInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); renameSubmit.click(); }
});
function authHeaders() {
  const h = { 'X-Client-Id': CLIENT_ID };
  if (state.token) h['Authorization'] = `Bearer ${state.token}`;
  return h;
}
function isLocalId(id) { return typeof id === 'string' && id.startsWith('local_'); }
function makeLocalId() { return 'local_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function nowISO() { return new Date().toISOString(); }
function formatDate(iso) { if (!iso) return ''; try { return new Date(iso).toLocaleString(); } catch { return ''; } }
function timeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

// ============ TOASTS ============
function toast(message, type = 'info', duration = 3500) {
  const icons = { success: 'check-circle', error: 'alert-circle', info: 'info' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i data-lucide="${icons[type]}"></i><span>${escapeHtml(message)}</span>`;
  toastContainer.appendChild(el);
  refreshIcons();
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.25s'; }, duration - 300);
  setTimeout(() => el.remove(), duration);
}

// ============ PASSWORD TOGGLE ============
function passwordFieldHTML(id, placeholder, autocomplete = 'current-password') {
  return `
    <div class="input-wrap">
      <input type="password" id="${id}" placeholder="${placeholder}" class="modal-input" autocomplete="${autocomplete}" />
      <button type="button" class="input-toggle" data-toggle="${id}" aria-label="Show password"><i data-lucide="eye"></i></button>
    </div>`;
}
function attachPasswordToggles(root = document) {
  root.querySelectorAll('[data-toggle]').forEach(btn => {
    if (btn._wired) return;
    btn._wired = true;
    btn.addEventListener('click', () => {
      const inp = document.getElementById(btn.dataset.toggle);
      if (!inp) return;
      const isPw = inp.type === 'password';
      inp.type = isPw ? 'text' : 'password';
      btn.innerHTML = `<i data-lucide="${isPw ? 'eye-off' : 'eye'}"></i>`;
      refreshIcons();
    });
  });
}

// ============ BUTTON HELPERS ============
function setBtnLoading(btn, text) {
  if (!btn) return;
  if (!btn._originalHTML) btn._originalHTML = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span><span>${escapeHtml(text)}</span>`;
}
function resetBtn(btn) {
  if (!btn || !btn._originalHTML) return;
  btn.disabled = false;
  btn.innerHTML = btn._originalHTML;
  refreshIcons();
}
function attachCountdown(btn, seconds = 60) {
  if (!btn) return;
  if (btn._cdInterval) clearInterval(btn._cdInterval);
  const original = btn.dataset.originalText || btn.textContent.trim();
  btn.dataset.originalText = original;
  let remaining = seconds;
  btn.disabled = true;
  btn.textContent = `Resend in ${remaining}s`;
  btn._cdInterval = setInterval(() => {
    remaining--;
    if (remaining <= 0) { clearInterval(btn._cdInterval); btn._cdInterval = null; btn.disabled = false; btn.textContent = original; }
    else btn.textContent = `Resend in ${remaining}s`;
  }, 1000);
}

// ============ IMAGE COMPRESSION ============
async function compressImage(file, maxDimension = 1600, quality = 0.85) {
  if (!file.type.startsWith('image/')) return file;
  if (file.type === 'image/gif') return file;
  if (file.size < 200 * 1024) return file;
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { naturalWidth: w, naturalHeight: h } = img;
      if (w > maxDimension || h > maxDimension) {
        if (w >= h) { h = Math.round((h * maxDimension) / w); w = maxDimension; }
        else { w = Math.round((w * maxDimension) / h); h = maxDimension; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((blob) => {
        if (!blob) { resolve(file); return; }
        const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
        const newFile = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
        resolve(newFile);
      }, 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// ============ SHARED AUDIO CONTEXT ============
let _sharedAudioCtx = null;
function getAudioContext() {
  if (!_sharedAudioCtx) {
    try { _sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { _sharedAudioCtx = null; }
  }
  if (_sharedAudioCtx && _sharedAudioCtx.state === 'suspended') {
    _sharedAudioCtx.resume().catch(() => {});
  }
  return _sharedAudioCtx;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ============ SPEECH ENGINE SELECTION ============
// Two ways to turn speech into text:
//  • 'webspeech' – the browser's built-in recogniser (live captions). Only
//    reliable in desktop Chrome / Edge / Opera / Brave.
//  • 'whisper'   – record audio with MediaRecorder and transcribe on our
//    server (/api/stt). Works on Android (any browser), iPhone/iPad, Samsung
//    Internet, Firefox, Safari and installed apps.
// Phones use 'whisper' because on Android the built-in recogniser cannot
// share the microphone with the barge-in monitor, and on iOS / Samsung it is
// unreliable or missing — that is why voice did nothing on phones before.
function getSpeechRecognition() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}
function speechRecognitionAvailable() {
  return !!getSpeechRecognition();
}
const VOICE_ENGINE_KEY = 'deeprwa_voice_engine';
let _forceWhisper = false;
function preferredVoiceEngine() {
  let override = null;
  try { override = localStorage.getItem(VOICE_ENGINE_KEY); } catch {}
  if (override === 'whisper') return 'whisper';
  if (override === 'webspeech' && speechRecognitionAvailable()) return 'webspeech';
  if (_forceWhisper || !speechRecognitionAvailable()) return 'whisper';
  if (PLATFORM.isMobile || PLATFORM.isInApp || PLATFORM.isSamsung || PLATFORM.isFirefox || PLATFORM.isSafari) return 'whisper';
  return 'webspeech';
}
function recorderSupported() {
  return typeof window.MediaRecorder === 'function' && !!navigator.mediaDevices?.getUserMedia;
}
function pickRecognitionLang() {
  return navigator.language || 'en-US';
}
// Language hint for server transcription. Empty = auto-detect, which lets
// people speak English, French, Kiswahili… regardless of the phone setting.
function sttHint() {
  let pref = null;
  try { pref = localStorage.getItem('deeprwa_voice_lang'); } catch {}
  if (pref) return pref;
  const l = (navigator.language || '').toLowerCase();
  if (l.startsWith('rw') || l.startsWith('kin')) return 'rw';
  return '';
}
function isMobileDevice() { return PLATFORM.isMobile; }

// ============ SEMANTIC ENDPOINTING ============
const INCOMPLETE_TAIL = /\b(and|or|but|because|so|the|a|an|of|to|for|with|about|in|on|at|is|are|was|were|my|your|his|her|its|their|our|this|that|these|those|if|when|while|though|although|um|uh|like|well|then|also|plus|such as|as|than|by|from|into|over|under|between|before|after|during|without|within|along|across|behind|beyond|upon|via|per|versus|vs)\s*$/i;
const QUESTION_TAIL = /\b(what|where|when|why|who|how|which|whose|whom)\s*$/i;
const INTRO_TAIL = /^(so|now|okay|ok|well|alright|right|hmm|um|uh|let me|i want to|i need to|can you|could you|please|tell me|explain|describe|show me|give me|help me|i was|i have|i'd like)\b/i;

function computeDynamicSilenceMs(interim) {
  const text = (interim || '').trim();
  if (!text) return 1500;
  if (INCOMPLETE_TAIL.test(text)) return 3000;
  if (QUESTION_TAIL.test(text)) return 3000;
  if (INTRO_TAIL.test(text) && text.length < 40) return 2800;
  if (/[.!?]\s*$/.test(text)) return 1000;
  if (text.length < 12) return 2500;
  return 1500;
}

// ============ TEXT-TO-SPEECH ============
let _ttsUnlocked = false;
// iOS / Safari only allow speech after a user tap. Call this inside a click.
function unlockTTS() {
  if (_ttsUnlocked || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
    _ttsUnlocked = true;
  } catch {}
}

function guessTextLang(text) {
  const t = ' ' + String(text || '').toLowerCase().slice(0, 600) + ' ';
  const count = (re) => (t.match(re) || []).length;
  const fr = count(/\s(le|la|les|des|est|et|vous|je|une|du|pour|avec|dans|que|qui|pas|sur|au|aux|c'est|ce)\s/g);
  const sw = count(/\s(na|ya|wa|kwa|ni|za|katika|hii|hiyo|sana|habari|ndiyo|lakini)\s/g);
  const en = count(/\s(the|and|is|are|you|to|of|in|for|with|that|this|it|on)\s/g);
  if (fr > en && fr >= 3) return 'fr';
  if (sw > en && sw >= 3) return 'sw';
  return null;
}

function pickTtsVoice(lang) {
  if (!window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  if (!lang) return null;
  const norm = String(lang).toLowerCase().replace('_', '-');
  const base = norm.split('-')[0];
  const sameLang = (v) => v.lang.toLowerCase().replace('_', '-');
  const ranked = (list) => list.sort((a, b) => (b.localService === true) - (a.localService === true));
  let list = voices.filter(v => sameLang(v) === norm);
  if (!list.length) list = voices.filter(v => sameLang(v).startsWith(base + '-') || sameLang(v) === base);
  return list.length ? ranked(list)[0] : null;
}
function applyVoice(utter, text) {
  const lang = guessTextLang(text) || pickRecognitionLang();
  const voice = pickTtsVoice(lang);
  if (voice) { utter.voice = voice; utter.lang = voice.lang; }
  else utter.lang = lang;
}
if (window.speechSynthesis) {
  try { window.speechSynthesis.getVoices(); window.speechSynthesis.onvoiceschanged = () => {}; } catch {}
}

function stripMarkdownForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' link ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}
// Long sentences are cut off by some engines (Chrome ~15 s), so speak in pieces.
function utteranceTimeoutMs(text) { return Math.max(7000, String(text).length * 120); }

// Waits until the speech engine has really gone quiet (so the mic doesn't
// record the end of our own voice on phones, where speech is slower).
async function waitForSpeechIdle(maxMs = 4000) {
  if (!window.speechSynthesis) return;
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    let busy = false;
    try { busy = window.speechSynthesis.speaking || window.speechSynthesis.pending; } catch {}
    if (!busy) return;
    await sleep(120);
  }
}

// ============ STREAMING TTS (voice conversation) ============
const StreamingTTS = {
  active: false,
  buffer: '',
  queue: [],
  speaking: false,
  session: 0,
  resolveEnd: null,
  onSpeak: null,

  start() {
    this.stop();
    this.active = true;
    this.session++;
  },

  feed(chunk) {
    if (!this.active || !chunk) return;
    this.buffer += chunk;
    let idx;
    while ((idx = this._findBreak(this.buffer)) !== -1) {
      const sentence = this.buffer.slice(0, idx + 1).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (sentence) this._enqueue(sentence);
    }
  },

  end() {
    if (!this.active && this.queue.length === 0 && !this.speaking) return waitForSpeechIdle(1500);
    const tail = this.buffer.trim();
    this.buffer = '';
    this.active = false;
    if (tail) this._enqueue(tail);
    if (!this.speaking && this.queue.length === 0) return waitForSpeechIdle();
    return new Promise((resolve) => { this.resolveEnd = resolve; });
  },

  stop() {
    this.active = false;
    this.buffer = '';
    this.session++;
    this.queue = [];
    this.speaking = false;
    if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch {} }
    if (this.resolveEnd) { const r = this.resolveEnd; this.resolveEnd = null; r(); }
  },

  _findBreak(s) {
    for (let i = 8; i < s.length; i++) {
      const c = s[i];
      if (c === '\n') return i;
      if ((c === '.' || c === '!' || c === '?') && !(c === '.' && /\d/.test(s[i + 1] || ''))) {
        if (c === '.' && s[i + 1] === '.') continue;
        return i;
      }
      if ((c === ',' || c === ';' || c === ':') && i >= 60) return i;
    }
    if (s.length > 180) {
      const sp = s.lastIndexOf(' ', 160);
      return sp > 40 ? sp : 160;
    }
    return -1;
  },

  _enqueue(text) {
    const clean = stripMarkdownForSpeech(text);
    if (!clean) return;
    this.queue.push(clean);
    if (!this.speaking) this._speakNext();
  },

  async _finish() {
    this.speaking = false;
    const session = this.session;
    await waitForSpeechIdle();
    if (session !== this.session) return;
    if (this.resolveEnd) { const r = this.resolveEnd; this.resolveEnd = null; r(); }
  },

  _speakNext() {
    if (this.queue.length === 0) { this._finish(); return; }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      this.queue = [];
      this._finish();
      return;
    }
    this.speaking = true;
    const text = this.queue.shift();
    const session = this.session;
    if (typeof this.onSpeak === 'function') { try { this.onSpeak(text); } catch {} }
    const utter = new SpeechSynthesisUtterance(text);
    applyVoice(utter, text);
    utter.rate = 1.03;
    utter.pitch = 1.0;
    let advanced = false;
    const advance = () => { if (advanced) return; advanced = true; clearTimeout(guard); if (session === this.session) this._speakNext(); };
    utter.onend = advance;
    utter.onerror = advance;
    const guard = setTimeout(advance, utteranceTimeoutMs(text));
    try { window.speechSynthesis.resume(); } catch {}
    try { window.speechSynthesis.speak(utter); }
    catch { advance(); }
  }
};

// ============ VOICE OUTPUT (per-message speak button) ============
let _currentSpeakBtn = null;
let _speakChunks = [];
let _speakIndex = 0;
let _speakSession = 0;

// Note: no regex look-behind here — it crashed the whole app on iPhones
// running iOS older than 16.4.
function chunkTextForSpeech(text, maxLen = 180) {
  const sentences = (String(text || '').match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || []).map(s => s.trim()).filter(Boolean);
  const chunks = [];
  let current = '';
  for (const s of sentences) {
    if ((current + ' ' + s).trim().length <= maxLen) {
      current = (current + ' ' + s).trim();
    } else {
      if (current) { chunks.push(current); current = ''; }
      if (s.length > maxLen) {
        let piece = '';
        for (const word of s.split(/\s+/)) {
          if ((piece + ' ' + word).trim().length <= maxLen) piece = (piece + ' ' + word).trim();
          else { if (piece) chunks.push(piece); piece = word; }
        }
        if (piece) current = piece;
      } else current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function stopSpeaking() {
  _speakSession++;
  _speakChunks = []; _speakIndex = 0;
  if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch {} }
  if (_currentSpeakBtn) { _currentSpeakBtn.classList.remove('speaking'); _currentSpeakBtn = null; }
}

function speakMessage(text, btn) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    toast('Read-aloud is not supported in this browser', 'error');
    return;
  }
  if (_currentSpeakBtn === btn) { stopSpeaking(); return; }
  stopSpeaking();
  const clean = stripMarkdownForSpeech(text);
  if (!clean) { toast('Nothing to read', 'info'); return; }
  _speakChunks = chunkTextForSpeech(clean);
  _speakIndex = 0;
  const mySession = _speakSession;
  _currentSpeakBtn = btn;
  btn.classList.add('speaking');
  const speakNext = () => {
    if (mySession !== _speakSession) return;
    if (_speakIndex >= _speakChunks.length) {
      if (_currentSpeakBtn === btn) _currentSpeakBtn = null;
      btn.classList.remove('speaking');
      return;
    }
    const chunk = _speakChunks[_speakIndex];
    const utter = new SpeechSynthesisUtterance(chunk);
    applyVoice(utter, clean);
    utter.rate = 1.0; utter.pitch = 1.0;
    let advanced = false;
    const advance = () => { if (advanced) return; advanced = true; clearTimeout(guard); if (mySession === _speakSession) { _speakIndex++; speakNext(); } };
    utter.onend = advance;
    utter.onerror = advance;
    const guard = setTimeout(advance, utteranceTimeoutMs(chunk));
    try { window.speechSynthesis.resume(); } catch {}
    try { window.speechSynthesis.speak(utter); } catch { advance(); }
  };
  speakNext();
}

window.addEventListener('beforeunload', () => { stopSpeaking(); StreamingTTS.stop(); });

// ============ AUDIO RECORDER (server transcription) ============
function pickAudioMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/aac'];
  for (const t of candidates) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch {} }
  return '';
}

const MIC_CONSTRAINTS = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } };

function micErrorMessage(e) {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
    return PLATFORM.isIOS
      ? 'Microphone blocked. Go to Settings › Safari (or your browser) › Microphone and allow it, then try again.'
      : 'Microphone blocked. Tap the lock/ⓘ icon next to the address bar, allow the microphone, then try again.';
  }
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return 'No microphone was found on this device.';
  if (n === 'NotReadableError' || n === 'TrackStartError') return 'The microphone is busy in another app (a call or recorder). Close it and try again.';
  return 'Could not access the microphone. Please try again.';
}

// Records one utterance. If `stream` is given it is reused (and not stopped),
// which avoids a new permission prompt / mic start-up delay on every turn.
function createRecorder(opts = {}) {
  const {
    stream: providedStream = null,
    maxMs = 60000,
    silenceMs = 2000,
    minSpeechMs = 300,
    minPeakRms = 0.012,
    vadThreshold = 0.012,
    vadMultiplier = 2.2,
    autoStopOnSilence = true,
    noSpeechTimeoutMs = 0,
    onLevel = null,
    onSpeechStart = null
  } = opts;

  let recorder = null, stream = null, source = null, analyser = null;
  let vadInterval = null, maxTimer = null;
  const chunks = [];
  let stopped = false;
  let resolveFn, rejectFn;
  let peakRms = 0, speechMs = 0;
  const startedAt = Date.now();

  const promise = new Promise((resolve, reject) => { resolveFn = resolve; rejectFn = reject; });

  const teardown = () => {
    if (vadInterval) { clearInterval(vadInterval); vadInterval = null; }
    if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
    try { source?.disconnect(); } catch {}
    if (!providedStream) { try { stream?.getTracks().forEach(t => t.stop()); } catch {} }
  };

  const finish = () => {
    if (stopped) return;
    stopped = true;
    if (vadInterval) { clearInterval(vadInterval); vadInterval = null; }
    if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
    const finalize = () => {
      teardown();
      if (peakRms < minPeakRms || speechMs < minSpeechMs) {
        console.log(`[recorder] discarded silent recording (peak=${peakRms.toFixed(4)}, speechMs=${speechMs})`);
        resolveFn(null);
        return;
      }
      const type = (recorder && recorder.mimeType) || pickAudioMime() || 'audio/webm';
      resolveFn(new Blob(chunks, { type }));
    };
    try {
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = finalize;
        try { recorder.requestData(); } catch {}
        recorder.stop();
      } else finalize();
    } catch { finalize(); }
  };

  const abort = (reason) => {
    if (stopped) return;
    stopped = true;
    try { if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; recorder.stop(); } } catch {}
    teardown();
    const err = reason instanceof Error ? reason : new Error(reason || 'aborted');
    rejectFn(err);
  };

  (async () => {
    try {
      stream = providedStream || await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (stopped) { if (!providedStream) stream.getTracks().forEach(t => t.stop()); return; }
      const mime = pickAudioMime();
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

      const ctx = getAudioContext();
      if (ctx) {
        if (ctx.state === 'suspended') { try { await ctx.resume(); } catch {} }
        source = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.4;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const history = [];
        let noiseFloor = 0.01;
        let hasSpeech = false;
        let silenceStart = 0;

        vadInterval = setInterval(() => {
          if (stopped || !analyser) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
          const rms = Math.sqrt(sum / data.length);
          history.push(rms); if (history.length > 20) history.shift();
          if (history.length >= 6) {
            const sorted = [...history].sort((a, b) => a - b);
            noiseFloor = noiseFloor * 0.7 + (sorted[Math.floor(sorted.length * 0.1)] || sorted[0]) * 0.3;
          }
          if (rms > peakRms) peakRms = rms;
          if (typeof onLevel === 'function') { try { onLevel(Math.min(1, rms * 8)); } catch {} }
          const speaking = rms > Math.max(vadThreshold, noiseFloor * vadMultiplier);
          if (speaking) {
            if (!hasSpeech && typeof onSpeechStart === 'function') { try { onSpeechStart(); } catch {} }
            hasSpeech = true; silenceStart = 0; speechMs += 100;
          } else if (hasSpeech) {
            if (!silenceStart) silenceStart = Date.now();
            if (autoStopOnSilence && Date.now() - silenceStart > silenceMs) finish();
          } else if (noSpeechTimeoutMs && Date.now() - startedAt > noSpeechTimeoutMs) {
            finish();
          }
        }, 100);
      } else {
        // No Web Audio: we can't measure loudness, so accept the recording.
        peakRms = 1; speechMs = 10000;
      }
      maxTimer = setTimeout(() => finish(), maxMs);
      recorder.start(250);
    } catch (e) { abort(e); }
  })();

  return { promise, stop: () => finish(), abort };
}

async function transcribeBlob(blob) {
  const base64 = arrayBufferToBase64(await blob.arrayBuffer());
  const res = await fetch('/api/stt', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio: base64, mime: blob.type || 'audio/webm', hint: sttHint() })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Transcription failed. Please try again.');
  }
  const data = await res.json();
  return (data.text || '').trim();
}

// ============ VOICE SESSION (hands-free conversation) ============
const VoiceSession = {
  active: false,
  phase: 'idle',
  engine: 'whisper',
  _analyser: null,
  _source: null,
  _micStream: null,
  _monitorTimer: null,
  _currentRecognition: null,
  _bargeHits: 0,
  _speakStart: 0,
  _echoPeak: 0,
  _noiseFloor: 0.01,
  _lastBargeIn: 0,
  _sttErrors: 0,
  recorder: null,

  async enter() {
    if (this.active) return;
    if (state.isGenerating) { toast('Please wait for the current response to finish', 'info'); return; }
    if (!window.isSecureContext) { toast('Voice requires a secure (HTTPS) connection.', 'error', 5000); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast(PLATFORM.isInApp
        ? 'Voice does not work inside this app\'s built-in browser. Open DeepRWA in Chrome or Safari.'
        : 'Voice is not supported in this browser. Please update it or use Chrome / Safari.', 'error', 6000);
      return;
    }
    getAudioContext();
    unlockTTS();
    this.engine = preferredVoiceEngine();
    if (this.engine === 'whisper' && !recorderSupported()) {
      toast('Voice conversation needs a newer browser on this device.', 'error', 5000);
      return;
    }
    if (!window.speechSynthesis) toast('This browser cannot speak replies aloud — you will see them as text.', 'info', 4000);

    this.active = true;
    this._sttErrors = 0;
    this._bargeHits = 0;
    document.body.classList.add('voice-mode');
    voiceStatus.classList.remove('hidden');
    inputEl.disabled = true;
    this.setPhase('starting', 'Starting microphone…');
    updateSendButton();

    try {
      this._micStream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
    } catch (e) {
      console.warn('[voice] mic error:', e?.name, e?.message);
      this.exit();
      toast(micErrorMessage(e), 'error', 6500);
      return;
    }
    if (!this.active) { try { this._micStream.getTracks().forEach(t => t.stop()); } catch {} this._micStream = null; return; }

    this._startMonitor();
    this._loop();
  },

  exit(reason) {
    if (!this.active) return;
    this.active = false;
    this.setPhase('idle', '');
    document.body.classList.remove('voice-mode');
    document.body.removeAttribute('data-voice-phase');
    voiceStatus.classList.add('hidden');
    inputEl.disabled = false;
    if (this._currentRecognition) {
      const rec = this._currentRecognition;
      this._currentRecognition = null;
      try { rec.onend = null; rec.onresult = null; rec.onerror = null; } catch {}
      try { rec.abort(); } catch {}
    }
    if (this.recorder) { try { this.recorder.abort('exit'); } catch {} this.recorder = null; }
    if (this._monitorTimer) { clearInterval(this._monitorTimer); this._monitorTimer = null; }
    try { this._source?.disconnect(); } catch {}
    this._source = null; this._analyser = null;
    if (this._micStream) { try { this._micStream.getTracks().forEach(t => t.stop()); } catch {} this._micStream = null; }
    if (state.isGenerating && state._streamingTTS) stopGeneration();
    StreamingTTS.stop();
    stopSpeaking();
    state._streamingTTS = false;
    updateSendButton();
    if (reason) toast(reason, 'info', 3000);
  },

  setPhase(phase, label) {
    this.phase = phase;
    if (voiceLabel) voiceLabel.textContent = label || '';
    if (phase === 'idle') document.body.removeAttribute('data-voice-phase');
    else document.body.dataset.voicePhase = phase;
    if (phase === 'speaking') { this._speakStart = Date.now(); this._echoPeak = 0; this._bargeHits = 0; }
  },

  // Stop talking (and stop the answer) so the user can speak.
  bargeIn() {
    if (this.phase !== 'speaking' && this.phase !== 'thinking') return;
    this._lastBargeIn = Date.now();
    StreamingTTS.stop();
    stopSpeaking();
    if (state.abortController) { try { state.abortController.abort(); } catch {} }
  },

  // Watches the mic level while DeepRWA speaks. If the user talks over it,
  // we interrupt. On phones the speaker's own sound reaches the mic, so we
  // first learn how loud that echo is and only react to louder speech.
  _startMonitor() {
    const ctx = getAudioContext();
    if (!ctx || !this._micStream) return;
    try {
      this._source = ctx.createMediaStreamSource(this._micStream);
      this._analyser = ctx.createAnalyser();
      this._analyser.fftSize = 512;
      this._analyser.smoothingTimeConstant = 0.3;
      this._source.connect(this._analyser);
      const data = new Uint8Array(this._analyser.fftSize);
      const mobile = PLATFORM.isMobile;

      this._monitorTimer = setInterval(() => {
        if (!this.active || !this._analyser) return;
        this._analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / data.length);

        if (this.phase !== 'speaking') {
          this._noiseFloor = this._noiseFloor * 0.95 + rms * 0.05;
          this._bargeHits = 0;
          return;
        }
        const since = Date.now() - this._speakStart;
        if (since < 700) { this._echoPeak = Math.max(this._echoPeak, rms); return; }
        const minThreshold = mobile ? 0.05 : Math.max(0.03, this._noiseFloor * 3);
        const threshold = Math.max(minThreshold, this._echoPeak * (mobile ? 1.8 : 1.35));
        if (rms > threshold) {
          this._bargeHits++;
          if (this._bargeHits >= (mobile ? 4 : 3)) {
            console.log('[voice] barge-in detected');
            this._bargeHits = 0;
            this.bargeIn();
          }
        } else {
          this._bargeHits = Math.max(0, this._bargeHits - 1);
          this._echoPeak = Math.max(this._echoPeak * 0.985, rms);
        }
      }, 80);
    } catch (e) {
      console.warn('[voice] monitor failed:', e.message);
    }
  },

  async _loop() {
    let emptyTurns = 0;
    while (this.active) {
      if (state.isGenerating) { await sleep(200); continue; }
      const afterBargeIn = Date.now() - this._lastBargeIn < 2000;
      await sleep(afterBargeIn ? 60 : 250);
      if (!this.active) return;

      this.setPhase('listening', afterBargeIn ? 'Go ahead, I\'m listening…' : (emptyTurns >= 2 ? 'Still listening — just start talking' : 'Listening…'));
      let text = '';
      try { text = await this._listenForTurn(); }
      catch (e) { console.warn('[voice] listen error:', e); await sleep(500); }
      if (!this.active) return;
      if (!text || looksLikePhantom(text)) { emptyTurns++; continue; }
      emptyTurns = 0;

      this.setPhase('thinking', 'Thinking…');
      await this._sendAndWait(text);
    }
  },

  async _listenForTurn() {
    if (this.engine === 'webspeech' && speechRecognitionAvailable() && !_forceWhisper) {
      return this._listenWebSpeech();
    }
    return this._listenWhisper();
  },

  async _listenWhisper() {
    const rec = createRecorder({
      stream: this._micStream,
      maxMs: 30000,
      silenceMs: 1600,
      minSpeechMs: 300,
      minPeakRms: 0.012,
      vadThreshold: 0.012,
      vadMultiplier: 2.2,
      autoStopOnSilence: true,
      noSpeechTimeoutMs: 25000,
      onSpeechStart: () => { if (this.active) this.setPhase('listening', 'Listening… (pause when you\'re done)'); }
    });
    this.recorder = rec;
    let blob = null;
    try { blob = await rec.promise; } catch { blob = null; }
    this.recorder = null;
    if (!this.active || !blob || blob.size < 1000) return '';
    this.setPhase('transcribing', 'Got it…');
    try {
      const text = await transcribeBlob(blob);
      this._sttErrors = 0;
      if (text) this.setPhase('transcribing', text.slice(-70));
      return text;
    } catch (e) {
      this._sttErrors++;
      if (this._sttErrors === 1 || this._sttErrors % 3 === 0) toast(e.message || 'Could not understand the audio', 'error', 3000);
      if (this._sttErrors >= 5) this.exit('Voice paused — the transcription service is not responding.');
      return '';
    }
  },

  // Desktop Chrome / Edge: live recognition with smart end-of-speech timing.
  async _listenWebSpeech() {
    return new Promise((resolve) => {
      const SR = getSpeechRecognition();
      if (!SR) { resolve(''); return; }

      let resolved = false;
      let activeRec = null;
      let committedFinal = '';
      let currentSessionFinal = '';
      let currentSessionInterim = '';
      let silenceTimer = null;
      let hardCapTimer = null;
      let lastSpeechTime = 0;
      let noSpeechCount = 0;

      const cleanupRec = (r) => {
        if (!r) return;
        try { r.onend = null; r.onresult = null; r.onerror = null; } catch {}
        try { r.abort(); } catch {}
      };

      const finish = (text) => {
        if (resolved) return;
        resolved = true;
        if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
        if (hardCapTimer) { clearTimeout(hardCapTimer); hardCapTimer = null; }
        if (activeRec) { cleanupRec(activeRec); activeRec = null; }
        this._currentRecognition = null;
        resolve((text || '').trim());
      };

      const scheduleEnd = () => {
        if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
        if (hardCapTimer) { clearTimeout(hardCapTimer); hardCapTimer = null; }
        const combined = (committedFinal + ' ' + currentSessionFinal + ' ' + currentSessionInterim).replace(/\s+/g, ' ').trim();
        if (!combined) { silenceTimer = setTimeout(() => finish(''), 15000); return; }
        silenceTimer = setTimeout(() => finish(combined), computeDynamicSilenceMs(combined));
        hardCapTimer = setTimeout(() => {
          if (Date.now() - (lastSpeechTime || Date.now()) >= 5000) finish(combined);
        }, 6000);
      };

      const startSession = () => {
        if (resolved || !this.active) return;
        const r = new SR();
        r.continuous = true;
        r.interimResults = true;
        r.lang = pickRecognitionLang();
        r.maxAlternatives = 1;
        activeRec = r;
        this._currentRecognition = r;
        currentSessionFinal = '';
        currentSessionInterim = '';

        r.onresult = (e) => {
          if (!this.active || resolved || activeRec !== r) return;
          let sf = '', si = '';
          for (let k = 0; k < e.results.length; k++) {
            const t = e.results[k][0].transcript;
            if (e.results[k].isFinal) sf += t; else si += t;
          }
          currentSessionFinal = sf;
          currentSessionInterim = si;
          lastSpeechTime = Date.now();
          const combined = (committedFinal + ' ' + currentSessionFinal + ' ' + currentSessionInterim).replace(/\s+/g, ' ').trim();
          if (combined) this.setPhase('listening', combined.slice(-70));
          scheduleEnd();
        };

        r.onerror = (e) => {
          if (!this.active || resolved) return;
          if (e.error === 'no-speech') {
            noSpeechCount++;
            if (committedFinal || currentSessionFinal) return;
            if (noSpeechCount >= 3) finish('');
            return;
          }
          if (e.error === 'not-allowed') {
            this.exit();
            toast('Microphone access denied', 'error');
            finish('');
            return;
          }
          if (['service-not-allowed', 'audio-capture', 'network', 'language-not-supported', 'bad-grammar'].includes(e.error)) {
            console.log(`[voice] web speech error "${e.error}" → switching to server transcription`);
            _forceWhisper = true;
            this.engine = 'whisper';
            finish('');
            return;
          }
          if (e.error === 'aborted') return;
          console.warn('[voice] rec error:', e.error);
        };

        r.onend = () => {
          if (resolved || activeRec !== r) return;
          if (currentSessionFinal) committedFinal = (committedFinal + ' ' + currentSessionFinal).replace(/\s+/g, ' ').trim();
          currentSessionFinal = '';
          currentSessionInterim = '';
          if (this.active && !resolved) setTimeout(() => { if (!resolved && this.active) startSession(); }, 120);
        };

        try { r.start(); }
        catch (e) {
          console.warn('[voice] rec start failed:', e);
          activeRec = null;
          if (this.active && !resolved) setTimeout(() => { if (!resolved && this.active) startSession(); }, 300);
          else finish(committedFinal);
        }
      };

      startSession();
    });
  },

  _sendAndWait(text) {
    return new Promise((resolve) => {
      let settled = false;
      const settle = () => { if (!settled) { settled = true; resolve(); } };
      inputEl.value = text;
      autoGrow();
      updateSendButton();
      state._streamingTTS = true;
      state._onStreamDone = settle;
      formEl.requestSubmit();
      // If the submit did not start for any reason, don't hang the loop.
      setTimeout(() => {
        if (!state.isGenerating && state._onStreamDone === settle) {
          state._onStreamDone = null;
          state._streamingTTS = false;
          settle();
        }
      }, 500);
    });
  }
};

StreamingTTS.onSpeak = () => {
  if (VoiceSession.active && VoiceSession.phase !== 'speaking') {
    VoiceSession.setPhase('speaking', 'Speaking… talk or tap to interrupt');
  }
};

// ============ PHANTOM FILTER ============
const PHANTOM_PHRASES = new Set([
  'thank you for watching','thanks for watching','please subscribe','subscribe',
  'the end','a film by','film by','subtitles by','amara.org','amara org',
  'blank audio','music','silence','applause','laughter',
  'you','the','a','an','uh','um','hmm','mm hmm','oh','ah','eh'
]);
function looksLikePhantom(text) {
  if (!text) return true;
  const t = String(text).trim();
  if (t.length < 2) return true;
  const lower = t.toLowerCase().replace(/[.,!?;:。、！？…♪"'`~]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!lower) return true;
  if (PHANTOM_PHRASES.has(lower)) return true;
  if (/^[\[\(][^\]\)]{0,40}[\]\)]$/.test(t)) return true;
  if (!/[\p{L}\p{N}]/u.test(t)) return true;
  return false;
}

// ============ DICTATION (mic button → text in the box, send manually) ============
function insertDictatedText(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  const existing = inputEl.value.replace(/\s+$/, '');
  inputEl.value = existing ? `${existing} ${clean}` : clean;
  autoGrow();
  updateSendButton();
  if (PLATFORM.isMobile) { try { inputEl.scrollTop = inputEl.scrollHeight; } catch {} }
}

const Dictation = {
  state: 'idle',          // idle | recording | transcribing | live
  recorder: null,
  timer: null,
  startedAt: 0,
  savedPlaceholder: '',
  // live (Web Speech) mode
  rec: null,
  baseText: '',
  finalText: '',
  interimText: '',
  noSpeechCount: 0,

  toggle() {
    if (this.state === 'recording') { this.finishRecording(); return; }
    if (this.state === 'live') { this.stopLive(); return; }
    if (this.state === 'transcribing') return;
    if (!window.isSecureContext) { toast('Voice typing requires a secure (HTTPS) connection.', 'error', 5000); return; }
    getAudioContext();
    if (preferredVoiceEngine() === 'webspeech') this.startLive();
    else this.startRecording();
  },

  cancel() {
    if (this.state === 'recording' && this.recorder) { this.state = 'idle'; try { this.recorder.abort('cancel'); } catch {} }
    if (this.state === 'live') this.stopLive();
    this._resetUi();
  },

  _setUi(mode) {
    micBtn.classList.toggle('listening', mode === 'recording' || mode === 'live');
    micBtn.classList.toggle('transcribing', mode === 'transcribing');
    micBtn.setAttribute('aria-label', mode === 'recording' || mode === 'live' ? 'Stop dictation' : 'Dictate');
    micBtn.title = mode === 'recording' || mode === 'live' ? 'Tap to finish' : 'Dictate';
  },
  _resetUi() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    micBtn.style.removeProperty('--level');
    this._setUi('idle');
    if (this.savedPlaceholder) { inputEl.placeholder = this.savedPlaceholder; this.savedPlaceholder = ''; }
    this.state = 'idle';
  },

  // ---- Record → transcribe on the server (phones, tablets, Safari, Firefox) ----
  startRecording() {
    if (!recorderSupported()) {
      toast(PLATFORM.isInApp
        ? 'Voice typing does not work in this app\'s built-in browser. Open DeepRWA in Chrome or Safari.'
        : 'Voice typing is not supported in this browser. Please update it or use Chrome / Safari.', 'error', 6000);
      return;
    }
    this.state = 'recording';
    this.savedPlaceholder = inputEl.placeholder;
    this.startedAt = Date.now();
    this._setUi('recording');
    const tick = () => {
      const s = Math.floor((Date.now() - this.startedAt) / 1000);
      inputEl.placeholder = `Listening… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} — tap the mic when you're done`;
    };
    tick();
    this.timer = setInterval(tick, 500);
    const rec = createRecorder({
      maxMs: 120000,
      silenceMs: 4000,          // long pauses are fine; tap the mic to finish sooner
      minSpeechMs: 150,
      minPeakRms: 0.006,
      vadThreshold: 0.01,
      vadMultiplier: 2.0,
      autoStopOnSilence: true,
      noSpeechTimeoutMs: 15000,
      onLevel: (l) => micBtn.style.setProperty('--level', l.toFixed(2))
    });
    this.recorder = rec;
    rec.promise
      .then((blob) => this._onRecorded(blob))
      .catch((e) => {
        this.recorder = null;
        const wasRecording = this.state === 'recording';
        this._resetUi();
        if (wasRecording && e && e.message !== 'cancel') toast(micErrorMessage(e), 'error', 6000);
      });
  },

  finishRecording() {
    if (this.recorder) this.recorder.stop();
  },

  async _onRecorded(blob) {
    this.recorder = null;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    micBtn.style.removeProperty('--level');
    if (this.state !== 'recording') { this._resetUi(); return; }
    if (!blob || blob.size < 800) {
      this._resetUi();
      toast('No speech detected — try again, a little closer to the mic.', 'info', 2800);
      return;
    }
    this.state = 'transcribing';
    this._setUi('transcribing');
    inputEl.placeholder = 'Transcribing your voice…';
    try {
      const text = await transcribeBlob(blob);
      if (!text || looksLikePhantom(text)) toast('No speech detected', 'info', 2200);
      else insertDictatedText(text);
    } catch (e) {
      toast(e.message || 'Transcription failed', 'error');
    } finally {
      this._resetUi();
    }
  },

  // ---- Live captions with the browser recogniser (desktop Chrome / Edge) ----
  startLive() {
    const SR = getSpeechRecognition();
    if (!SR) { this.startRecording(); return; }
    this.state = 'live';
    this.baseText = inputEl.value || '';
    this.finalText = '';
    this.interimText = '';
    this.noSpeechCount = 0;
    this._setUi('live');
    this._startLiveSession();
  },

  _render() {
    const parts = [];
    if (this.baseText) parts.push(this.baseText.replace(/\s+$/, ''));
    if (this.finalText) parts.push(this.finalText.trim());
    if (this.interimText) parts.push(this.interimText.replace(/^\s+/, ''));
    inputEl.value = parts.join(' ').replace(/\s+/g, ' ').trim();
    autoGrow();
    updateSendButton();
  },

  _startLiveSession() {
    if (this.state !== 'live') return;
    const SR = getSpeechRecognition();
    if (this.rec) { const old = this.rec; this.rec = null; try { old.onend = old.onresult = old.onerror = null; old.abort(); } catch {} }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = pickRecognitionLang();
    rec.maxAlternatives = 1;
    this.rec = rec;
    let sessionFinal = '';

    rec.onresult = (e) => {
      if (this.state !== 'live' || this.rec !== rec) return;
      let sf = '', si = '';
      for (let k = 0; k < e.results.length; k++) {
        const t = e.results[k][0].transcript;
        if (e.results[k].isFinal) sf += t; else si += t;
      }
      sessionFinal = sf;
      this.finalText = sf;
      this.interimText = si;
      this._render();
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') { toast('Microphone access denied', 'error'); this.stopLive(); return; }
      if (['service-not-allowed', 'audio-capture', 'network', 'language-not-supported', 'bad-grammar'].includes(e.error)) {
        console.log(`[dictation] web speech error "${e.error}" → server transcription`);
        _forceWhisper = true;
        this.stopLive();
        this.startRecording();
        return;
      }
      if (e.error === 'no-speech') { this.noSpeechCount++; if (this.noSpeechCount > 6) this.stopLive(); }
    };
    rec.onend = () => {
      if (this.rec !== rec || this.state !== 'live') return;
      if (sessionFinal) this.baseText = [this.baseText.replace(/\s+$/, ''), sessionFinal.trim()].filter(Boolean).join(' ');
      this.finalText = '';
      this.interimText = '';
      this._render();
      this.rec = null;
      setTimeout(() => { if (this.state === 'live') this._startLiveSession(); }, 120);
    };
    try { rec.start(); }
    catch (e) { console.warn('[dictation] start failed:', e); this.rec = null; setTimeout(() => this._startLiveSession(), 300); }
  },

  stopLive() {
    if (this.rec) {
      const old = this.rec; this.rec = null;
      try { old.onend = old.onresult = old.onerror = null; old.abort(); } catch {}
    }
    if (this.finalText || this.interimText) {
      this.baseText = [this.baseText.replace(/\s+$/, ''), (this.finalText + ' ' + this.interimText).trim()].filter(Boolean).join(' ');
      this.finalText = ''; this.interimText = '';
      this._render();
    }
    this._resetUi();
  }
};

// Back-compat names used elsewhere in the file.
function startInlineDictation() { Dictation.toggle(); }
function stopInlineDictation() { Dictation.cancel(); }

function setupVoiceControls() {
  micBtn.addEventListener('click', () => {
    getAudioContext();
    unlockTTS();
    if (VoiceSession.active) { VoiceSession.bargeIn(); return; }
    Dictation.toggle();
  });

  // Tapping the voice pill also interrupts DeepRWA while it is speaking.
  voiceStatus.addEventListener('click', () => { if (VoiceSession.active) VoiceSession.bargeIn(); });

  sendBtn.addEventListener('click', async () => {
    if (VoiceSession.active) { VoiceSession.exit('Voice conversation ended.'); return; }
    if (state.isGenerating) { stopGeneration(); return; }
    if (Dictation.state === 'recording') { Dictation.finishRecording(); return; }
    if (Dictation.state === 'live') Dictation.stopLive();

    const hasText = inputEl.value.trim().length > 0;
    const hasFiles = state.attachments.length > 0;
    if (hasText || hasFiles) { formEl.requestSubmit(); return; }

    getAudioContext();
    unlockTTS();
    VoiceSession.enter();
  });
}

// ============ IMAGE LIGHTBOX ============
let _lightbox = null;
function openLightbox(src) {
  if (!src) return;
  if (!_lightbox) {
    _lightbox = document.createElement('div');
    _lightbox.className = 'lightbox';
    _lightbox.innerHTML = `<button class="lightbox-close" aria-label="Close"><i data-lucide="x"></i></button><img alt="Preview" />`;
    _lightbox.addEventListener('click', (e) => {
      if (e.target === _lightbox || e.target.closest('.lightbox-close')) _lightbox.classList.remove('open');
    });
    document.body.appendChild(_lightbox);
  }
  const img = _lightbox.querySelector('img');
  img.src = src;
  _lightbox.classList.add('open');
  refreshIcons();
}

// ============ DOWNLOAD GENERATED IMAGE ============
async function downloadGeneratedImage(url, filename) {
  if (!url) return;
  const safeName = (filename || 'deeprwa-image.jpg').replace(/[^\w.\-]+/g, '_');
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('fetch failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = safeName.endsWith('.jpg') || safeName.endsWith('.png') ? safeName : safeName + '.jpg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    toast('Image downloaded', 'success', 2000);
  } catch (e) {
    window.open(url, '_blank', 'noopener,noreferrer');
    toast('Opened in new tab', 'info', 2000);
  }
}

// ============ SERVICE WORKER ============
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;

  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      const checkForWorkerUpdate = () => reg.update().catch(() => {});
      checkForWorkerUpdate();
      window.setInterval(checkForWorkerUpdate, 60000);
      window.addEventListener('focus', checkForWorkerUpdate);
      window.addEventListener('pageshow', checkForWorkerUpdate);
      if (reg.waiting) {
        try { reg.waiting.postMessage('SKIP_WAITING'); } catch {}
      }
      reg.addEventListener('updatefound', () => {
        const newSW = reg.installing;
        if (!newSW) return;
        newSW.addEventListener('statechange', () => {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            try { newSW.postMessage('SKIP_WAITING'); } catch {}
          }
        });
      });
    })
    .catch((e) => { console.warn('[sw]', e.message); });

  // Only reload when an OLD version was controlling the page (a real update),
  // not on someone's very first visit.
  const hadController = !!navigator.serviceWorker.controller;
  let refreshed = false;
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'SW_UPDATED' && !refreshed && hadController && !state.isGenerating && !VoiceSession.active) {
      refreshed = true;
      console.log('[sw] updated — reloading page');
      location.reload();
    }
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshed && hadController && !state.isGenerating && !VoiceSession.active) {
      refreshed = true;
      location.reload();
    }
  });
}

async function forceClearCache() {
  const params = new URLSearchParams(location.search);
  if (!params.has('clearcache')) return;
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        try { await reg.unregister(); } catch {}
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    try { localStorage.removeItem('deeprwa_token'); } catch {}
    try { sessionStorage.clear(); } catch {}
  } catch {}
  const url = new URL(location.href);
  url.searchParams.delete('clearcache');
  location.replace(url.toString());
}

// ============ INIT ============
async function init() {
  setupVisualViewport();
  setupVoiceControls();
  registerServiceWorker();
  applyUrlVoiceOverride();
  setupInstallUI();
  renderUser(); renderChatList(); renderWelcome(); updateSendButton();
  if (state.token) {
    try {
      const res = await fetch('/api/auth/me', { headers: authHeaders() });
      if (res.ok) {
        const d = await res.json();
        state.user = d.user;
        state._loginAt = Date.now();
        renderUser();
        await loadConversations();
      } else {
        let revoked = false;
        try { const d = await res.json(); if (d && d.code === 'SESSION_REVOKED') revoked = true; } catch {}
        state.token = null;
        localStorage.removeItem('deeprwa_token');
        renderUser();
        if (revoked) toast('Signed out from another device', 'info');
      }
    } catch { renderUser(); }
  }
  restoreAuthModalState();
  startSessionCheck();
}

// ?voice=whisper | webspeech | auto — lets you force a speech engine for testing.
function applyUrlVoiceOverride() {
  const v = new URLSearchParams(location.search).get('voice');
  if (!v) return;
  try {
    if (v === 'auto') localStorage.removeItem(VOICE_ENGINE_KEY);
    else if (v === 'whisper' || v === 'webspeech') localStorage.setItem(VOICE_ENGINE_KEY, v);
  } catch {}
  toast(`Voice engine: ${v === 'auto' ? 'automatic' : v}`, 'info', 2500);
}

// ============ SESSION CHECK ============
function startSessionCheck() {
  if (state.sessionCheckInterval) clearInterval(state.sessionCheckInterval);
  const doCheck = () => {
    if (!state.token) return;
    const now = Date.now();
    if (now - state.lastSessionCheck < 15000) return;
    state.lastSessionCheck = now;
    fetch('/api/auth/session-check', { headers: authHeaders() })
      .then(async (r) => {
        if (r.ok) {
          try { const d = await r.json(); if (d && d.valid === false) forceSignOut('Signed out from another device'); } catch {}
        } else if (r.status === 401) {
          forceSignOut('Signed out from another device');
        }
      })
      .catch(() => {});
  };
  setTimeout(doCheck, 5000);
  state.sessionCheckInterval = setInterval(doCheck, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) doCheck(); });
}

async function forceSignOut(reason) {
  if (VoiceSession.active) VoiceSession.exit();
  state.token = null; state.user = null; state.chats = []; state.activeChatId = null; state.messages = [];
  state._selectedFiles.clear(); state._multiSelectMode = false;
  state._selectedChats.clear(); state._chatMultiSelectMode = false;
  localStorage.removeItem('deeprwa_token');
  clearAuthModalState();
  renderUser(); renderChatList(); renderWelcome(); closeAllModals();
  toast(reason || 'Signed out', 'info');
}

// ============ USER ============
function renderUser() {
  updateAdminEntry();
  if (state.user) {
    const initial = (state.user.email || 'U')[0].toUpperCase();
    sidebarFooter.innerHTML = `
      <button class="auth-btn account" id="accountBtn">
        <div class="account-info">
          <div class="account-avatar">${escapeHtml(initial)}</div>
          <span class="account-email">${escapeHtml(state.user.email || 'Account')}</span>
        </div>
        <i data-lucide="chevron-up"></i>
      </button>`;
    refreshIcons();
    $('accountBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleAccountDropdown(e.currentTarget); });
  } else {
    sidebarFooter.innerHTML = `
      <button class="auth-btn getapp-side-btn" id="guestGetAppBtn"><i data-lucide="download"></i><span>Get app</span></button>
      <button class="auth-btn" id="authBtn"><i data-lucide="log-in"></i><span>Log in</span></button>`;
    refreshIcons();
    $('authBtn').addEventListener('click', () => openAuthModal('login'));
    $('guestGetAppBtn').addEventListener('click', () => openGetAppModal());
  }
}

let adminEntryCheckedUser = '';
let adminEntryCheckedAt = 0;
let adminEntryRequest = 0;
function updateAdminEntry(force = false) {
  const item = accountDropdown?.querySelector('[data-action="admin"]');
  if (!item) return;
  const userId = state.user?.id || '';
  if (!userId || !state.token) {
    item.hidden = true;
    adminEntryCheckedUser = '';
    return;
  }
  if (!force && userId === adminEntryCheckedUser && Date.now() - adminEntryCheckedAt < 60000) return;
  const request = ++adminEntryRequest;
  item.hidden = true;
  fetch('/api/admin/me', { headers: authHeaders(), cache: 'no-store' })
    .then(async response => ({ response, data: await response.json().catch(() => ({})) }))
    .then(({ response, data }) => {
      if (request !== adminEntryRequest || state.user?.id !== userId) return;
      adminEntryCheckedUser = userId;
      adminEntryCheckedAt = Date.now();
      item.hidden = !(response.ok && ['owner', 'admin', 'editor', 'analyst'].includes(data.role));
    })
    .catch(() => {
      if (request === adminEntryRequest) { item.hidden = true; adminEntryCheckedAt = 0; }
    });
}

function toggleAccountDropdown(anchor) {
  if (!accountDropdown.classList.contains('hidden')) { accountDropdown.classList.add('hidden'); return; }
  const rect = anchor.getBoundingClientRect();
  accountDropdown.style.left = Math.max(8, rect.left) + 'px';
  accountDropdown.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
  accountDropdown.classList.remove('hidden');
  refreshIcons();
  const close = (ev) => {
    if (!accountDropdown.contains(ev.target) && ev.target !== anchor) {
      accountDropdown.classList.add('hidden');
      document.removeEventListener('click', close);
    }
  };
  setTimeout(() => document.addEventListener('click', close), 0);
}

accountDropdown.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const act = btn.dataset.action;
  accountDropdown.classList.add('hidden');
  if (act === 'profile') openProfileModal();
  else if (act === 'settings') openSettingsModal('account');
  else if (act === 'getapp') openGetAppModal();
  else if (act === 'admin') location.assign('/admin/');
  else if (act === 'logout') confirmLogout();
});

// ============ SIDEBAR ============
function openSidebar() { sidebar.classList.add('open'); sidebarBackdrop.classList.add('show'); }
function closeSidebar() { sidebar.classList.remove('open'); sidebarBackdrop.classList.remove('show'); }
menuBtn.addEventListener('click', openSidebar);
sidebarBackdrop.addEventListener('click', closeSidebar);
sidebarCollapseBtn.addEventListener('click', () => {
  document.body.classList.add('sidebar-collapsed'); expandBtn.classList.remove('hidden');
  try { localStorage.setItem('dr_sidebar', 'collapsed'); } catch {}
});
expandBtn.addEventListener('click', () => {
  document.body.classList.remove('sidebar-collapsed'); expandBtn.classList.add('hidden');
  try { localStorage.setItem('dr_sidebar', 'expanded'); } catch {}
});
try { if (localStorage.getItem('dr_sidebar') === 'collapsed' && window.innerWidth > 820) { document.body.classList.add('sidebar-collapsed'); expandBtn.classList.remove('hidden'); } } catch {}

sidebarNav.addEventListener('click', (e) => {
  const item = e.target.closest('.nav-item'); if (!item) return;
  sidebarNav.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  item.classList.add('active');
  state.view = item.dataset.view;
  state._selectedFiles.clear();
  state._multiSelectMode = false;
  state._selectedChats.clear();
  state._chatMultiSelectMode = false;
  renderChatList();
});

// ============ CHAT LIST ============
function updateChatsMultiBar() {
  if (!state._chatMultiSelectMode || !state.chats.length) { chatsMultiBar.classList.add('hidden'); return; }
  chatsMultiBar.classList.remove('hidden');
  const n = state._selectedChats.size;
  chatsDeleteCountLabel.textContent = n > 0 ? `Delete (${n})` : 'Delete';
  chatsDeleteSelectedBtn.disabled = n === 0;
  chatsPinSelectedBtn.disabled = n === 0;
  const selectedIds = Array.from(state._selectedChats);
  const allSelectedArePinned = selectedIds.length > 0 && selectedIds.every(id => { const c = state.chats.find(x => x.id === id); return c && c.pinned; });
  chatsPinSelectedBtn.innerHTML = allSelectedArePinned ? '<i data-lucide="pin-off"></i>' : '<i data-lucide="pin"></i>';
  chatsPinSelectedBtn.title = allSelectedArePinned ? 'Unpin selected' : 'Pin selected';
  const allSelected = state.chats.length > 0 && state.chats.every(c => state._selectedChats.has(c.id));
  chatsSelectAllBtn.innerHTML = allSelected ? '<i data-lucide="check-square"></i><span>Deselect all</span>' : '<i data-lucide="square"></i><span>Select all</span>';
  refreshIcons();
}

function renderChatList() {
  if (state.view === 'files') {
    chatsMultiBar.classList.add('hidden');
    updateMultiBar();
    renderFilesList();
    return;
  }
  filesMultiBar.classList.add('hidden');
  updateChatsMultiBar();
  if (!state.chats.length) {
    sidebarContent.innerHTML = `<div class="sidebar-empty"><p>No chats yet</p><span>Start a conversation with DeepRWA</span></div>`;
    return;
  }
  const inMulti = state._chatMultiSelectMode;
  const renderOne = (c) => {
    if (inMulti) {
      const checked = state._selectedChats.has(c.id);
      return `<div class="chat-item ${checked ? 'selected' : ''}" data-id="${c.id}">
        <label class="file-checkbox" title="Select">
          <input type="checkbox" data-chat-check="${c.id}" ${checked ? 'checked' : ''} />
          <span class="file-checkbox-mark"></span>
        </label>
        <span class="chat-item-title" title="${escapeHtml(c.title || 'New chat')}">${escapeHtml(c.title || 'New chat')}</span>
      </div>`;
    }
    return `<div class="chat-item ${c.id === state.activeChatId ? 'active' : ''}" data-id="${c.id}">
      <i data-lucide="${c.pinned ? 'pin' : 'message-square'}" class="chat-item-icon"></i>
      <span class="chat-item-title" title="${escapeHtml(c.title || 'New chat')}">${escapeHtml(c.title || 'New chat')}</span>
      <button class="chat-item-menu" data-menu="${c.id}" aria-label="Menu"><i data-lucide="more-horizontal"></i></button>
    </div>`;
  };
  if (inMulti) {
    sidebarContent.innerHTML = state.chats.map(renderOne).join('');
  } else {
    const pinned = state.chats.filter(c => c.pinned);
    const rest = state.chats.filter(c => !c.pinned);
    let html = '';
    if (pinned.length) html += `<div class="sidebar-section">Pinned</div>` + pinned.map(renderOne).join('');
    if (rest.length) html += (pinned.length ? `<div class="sidebar-section">Chats</div>` : '') + rest.map(renderOne).join('');
    sidebarContent.innerHTML = html;
  }
  refreshIcons();
}

// ============ CHATS MULTI-SELECT BAR ============
chatsSelectAllBtn.addEventListener('click', () => {
  const allSelected = state.chats.length > 0 && state.chats.every(c => state._selectedChats.has(c.id));
  if (allSelected) state._selectedChats.clear();
  else state.chats.forEach(c => state._selectedChats.add(c.id));
  renderChatList();
});

chatsCancelSelectBtn.addEventListener('click', () => {
  state._chatMultiSelectMode = false;
  state._selectedChats.clear();
  renderChatList();
});

chatsPinSelectedBtn.addEventListener('click', async () => {
  const ids = Array.from(state._selectedChats);
  if (!ids.length) return;
  const allPinned = ids.every(id => { const c = state.chats.find(x => x.id === id); return c && c.pinned; });
  const targetPinned = !allPinned;
  for (const id of ids) {
    const c = state.chats.find(x => x.id === id);
    if (!c) continue;
    c.pinned = targetPinned;
    if (state.user && !isLocalId(id)) {
      try { await fetch(`/api/conversations/${id}`, { method: 'PATCH', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pinned: c.pinned }) }); } catch {}
    }
  }
  state._chatMultiSelectMode = false;
  state._selectedChats.clear();
  renderChatList();
  toast(`${ids.length} chat(s) ${targetPinned ? 'pinned' : 'unpinned'}`, 'success');
});

chatsDeleteSelectedBtn.addEventListener('click', () => {
  const count = state._selectedChats.size;
  if (!count) return;
  confirmAction({
    title: `Delete ${count} chat(s)?`,
    text: 'They will be removed from your chat list.',
    confirmLabel: 'Delete',
    onConfirm: async () => {
      const ids = Array.from(state._selectedChats);
      for (const id of ids) {
        if (state.user && !isLocalId(id)) {
          try { await fetch(`/api/conversations/${id}`, { method: 'DELETE', headers: authHeaders() }); } catch {}
        }
        state.chats = state.chats.filter(c => c.id !== id);
        if (state.activeChatId === id) newChatSilent();
      }
      state._selectedChats.clear();
      state._chatMultiSelectMode = false;
      renderChatList();
      toast(`${ids.length} chat(s) deleted`, 'success');
    }
  });
});

// ============ FILES LIST ============
async function renderFilesList() {
  if (state.user) {
    sidebarContent.innerHTML = `<div class="sidebar-empty"><p>Loading files…</p></div>`;
    try {
      const res = await fetch('/api/files-with-ids', { headers: authHeaders() });
      const d = await res.json();
      state._filesCache = (d.files || []).filter(f => !f.generated);
      renderFilesArray(state._filesCache, false);
    } catch {
      sidebarContent.innerHTML = `<div class="sidebar-empty"><p>Could not load files</p></div>`;
      state._filesCache = [];
    }
    updateMultiBar();
    return;
  }
  const files = [];
  for (const chat of state.chats) {
    for (const m of chat.messages || []) {
      if (Array.isArray(m.files)) {
        m.files.forEach((f, i) => {
          if (f && !f.generated && (f.dataUrl || f.url)) files.push({ ...f, _guestRef: { chatId: chat.id, msgId: m.id, index: i }, created_at: m._createdAt || nowISO() });
        });
      }
    }
  }
  state._filesCache = files;
  renderFilesArray(files, true);
  updateMultiBar();
}

function fileKey(f, idx) {
  if (f.messageId !== undefined) return `${f.messageId}:${f.index}`;
  if (f._guestRef) return `g:${f._guestRef.chatId}:${f._guestRef.msgId}:${f._guestRef.index}`;
  return `i:${idx}`;
}

function updateMultiBar() {
  if (state._multiSelectMode && state._filesCache.length > 0) {
    filesMultiBar.classList.remove('hidden');
    const n = state._selectedFiles.size;
    filesDeleteCountLabel.textContent = n > 0 ? `Delete (${n})` : 'Delete';
    filesDeleteSelectedBtn.disabled = n === 0;
    const allSelected = state._filesCache.length > 0 && state._filesCache.every((f, idx) => state._selectedFiles.has(fileKey(f, idx)));
    filesSelectAllBtn.innerHTML = allSelected ? '<i data-lucide="check-square"></i><span>Deselect all</span>' : '<i data-lucide="square"></i><span>Select all</span>';
    refreshIcons();
  } else {
    filesMultiBar.classList.add('hidden');
  }
}

function renderFilesArray(files, isGuest = false) {
  if (!files.length) {
    sidebarContent.innerHTML = isGuest
      ? `<div class="sidebar-empty"><p>No files in this session</p><span>Guest files are cleared when you reload.</span></div>`
      : `<div class="sidebar-empty"><p>No files yet</p><span>Files you send or receive will appear here</span></div>`;
    return;
  }
  const inMulti = state._multiSelectMode;
  sidebarContent.innerHTML = files.map((f, idx) => {
    const isImg = (f.type || '').startsWith('image/');
    const url = f.url || f.dataUrl || f.public_url || '';
    const key = fileKey(f, idx);
    const checked = state._selectedFiles.has(key);
    return `<div class="file-item-wrap" data-file-idx="${idx}">
      ${inMulti ? `<label class="file-checkbox" title="Select">
        <input type="checkbox" data-file-check="${idx}" ${checked ? 'checked' : ''} />
        <span class="file-checkbox-mark"></span>
      </label>` : ''}
      <button class="file-item" data-file-view='${escapeHtml(JSON.stringify({url, name: f.name, type: f.type}))}'>
        ${isImg && url ? `<img src="${url}" class="file-thumb-sm" loading="lazy" alt="file" />` : `<div class="file-thumb-sm"><i data-lucide="file-text"></i></div>`}
        <div class="file-item-info">
          <div class="file-item-name" title="${escapeHtml(f.name || 'file')}">${escapeHtml(f.name || 'file')}</div>
          <div class="file-item-meta">${timeAgo(f.created_at)}</div>
        </div>
      </button>
      ${!inMulti ? `<button class="file-item-menu" data-file-menu="${idx}" aria-label="File menu"><i data-lucide="more-vertical"></i></button>` : ''}
    </div>`;
  }).join('');
  refreshIcons();
}

// ============ SIDEBAR INTERACTION ============
sidebarContent.addEventListener('click', (e) => {
  const fileMenuBtn = e.target.closest('[data-file-menu]');
  if (fileMenuBtn) { e.stopPropagation(); openFileMenu(parseInt(fileMenuBtn.dataset.fileMenu), fileMenuBtn.getBoundingClientRect()); return; }
  const fileBtn = e.target.closest('[data-file-view]');
  if (fileBtn && !e.target.closest('.file-checkbox')) {
    try { const d = JSON.parse(fileBtn.dataset.fileView); showFileView(d.url, d.name, d.type); } catch {}
    return;
  }
  const chatMenuBtn = e.target.closest('.chat-item-menu');
  if (chatMenuBtn) { e.stopPropagation(); openChatMenu(chatMenuBtn.dataset.menu, chatMenuBtn.getBoundingClientRect()); return; }
  const chatItem = e.target.closest('.chat-item');
  if (chatItem) {
    if (state._chatMultiSelectMode) {
      if (e.target.closest('.file-checkbox')) return;
      const id = chatItem.dataset.id;
      const chk = chatItem.querySelector('[data-chat-check]');
      if (chk) {
        chk.checked = !chk.checked;
        if (chk.checked) state._selectedChats.add(id); else state._selectedChats.delete(id);
        chatItem.classList.toggle('selected', chk.checked);
        updateChatsMultiBar();
      }
      return;
    }
    selectChat(chatItem.dataset.id);
    return;
  }
});

sidebarContent.addEventListener('change', (e) => {
  const chatChk = e.target.closest('[data-chat-check]');
  if (chatChk) {
    const id = chatChk.dataset.chatCheck;
    if (chatChk.checked) state._selectedChats.add(id); else state._selectedChats.delete(id);
    const item = chatChk.closest('.chat-item');
    if (item) item.classList.toggle('selected', chatChk.checked);
    updateChatsMultiBar();
    return;
  }
  const fileChk = e.target.closest('[data-file-check]');
  if (fileChk) {
    const idx = parseInt(fileChk.dataset.fileCheck);
    const f = state._filesCache[idx];
    if (!f) return;
    const key = fileKey(f, idx);
    if (fileChk.checked) state._selectedFiles.add(key); else state._selectedFiles.delete(key);
    updateMultiBar();
  }
});

// ============ FILE MENU ============
function openFileMenu(idx, rect) {
  document.querySelectorAll('.file-menu').forEach(m => m.remove());
  const f = state._filesCache[idx];
  if (!f) return;
  const menu = document.createElement('div');
  menu.className = 'file-menu';
  menu.style.left = Math.max(8, Math.min(rect.left - 160, window.innerWidth - 200)) + 'px';
  menu.style.top = Math.min(rect.bottom + 4, window.innerHeight - 120) + 'px';
  menu.innerHTML = `
    <button data-act="multi"><i data-lucide="check-square"></i>Multi-select</button>
    <button data-act="delete" class="danger"><i data-lucide="trash-2"></i>Delete</button>`;
  document.body.appendChild(menu);
  refreshIcons();
  const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', close); } };
  setTimeout(() => document.addEventListener('click', close), 0);
  menu.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button'); if (!btn) return;
    const act = btn.dataset.act;
    menu.remove();
    if (act === 'multi') {
      state._multiSelectMode = true;
      state._selectedFiles.clear();
      state._selectedFiles.add(fileKey(f, idx));
      await renderFilesList();
    } else if (act === 'delete') {
      confirmAction({
        title: 'Delete this file?',
        text: `"${f.name || 'File'}" will be removed from your Files list.`,
        confirmLabel: 'Delete',
        onConfirm: async () => { await deleteFiles([f]); toast('File deleted', 'success'); }
      });
    }
  });
}

// ============ FILES MULTI-SELECT BAR ============
filesSelectAllBtn.addEventListener('click', () => {
  const allSelected = state._filesCache.length > 0 && state._filesCache.every((f, idx) => state._selectedFiles.has(fileKey(f, idx)));
  if (allSelected) state._selectedFiles.clear();
  else state._filesCache.forEach((f, idx) => state._selectedFiles.add(fileKey(f, idx)));
  renderFilesArray(state._filesCache, !state.user);
  updateMultiBar();
});

filesCancelSelectBtn.addEventListener('click', () => {
  state._multiSelectMode = false;
  state._selectedFiles.clear();
  renderFilesArray(state._filesCache, !state.user);
  updateMultiBar();
});

filesDeleteSelectedBtn.addEventListener('click', () => {
  const count = state._selectedFiles.size;
  if (!count) return;
  confirmAction({
    title: `Delete ${count} file(s)?`,
    text: 'They will be removed from your Files list.',
    confirmLabel: 'Delete',
    onConfirm: async () => {
      const toDelete = state._filesCache.filter((f, idx) => state._selectedFiles.has(fileKey(f, idx)));
      await deleteFiles(toDelete);
      state._selectedFiles.clear();
      state._multiSelectMode = false;
      toast(`${toDelete.length} file(s) deleted`, 'success');
    }
  });
});

async function deleteFiles(files) {
  if (!files.length) return;
  if (state.user) {
    const byMessage = {};
    for (const f of files) {
      if (f.messageId === undefined) continue;
      if (!byMessage[f.messageId]) byMessage[f.messageId] = [];
      byMessage[f.messageId].push(f.index);
    }
    for (const [messageId, indices] of Object.entries(byMessage)) {
      indices.sort((a, b) => b - a);
      for (const index of indices) {
        try { await fetch(`/api/files/${messageId}/${index}`, { method: 'DELETE', headers: authHeaders() }); } catch {}
      }
    }
    await renderFilesList();
  } else {
    const byMsg = {};
    for (const f of files) {
      if (!f._guestRef) continue;
      const k = `${f._guestRef.chatId}::${f._guestRef.msgId}`;
      if (!byMsg[k]) byMsg[k] = { chatId: f._guestRef.chatId, msgId: f._guestRef.msgId, indices: [] };
      byMsg[k].indices.push(f._guestRef.index);
    }
    for (const entry of Object.values(byMsg)) {
      entry.indices.sort((a, b) => b - a);
      const chat = state.chats.find(c => c.id === entry.chatId);
      if (!chat) continue;
      const msg = (chat.messages || []).find(m => m.id === entry.msgId);
      if (!msg || !Array.isArray(msg.files)) continue;
      for (const idx of entry.indices) msg.files.splice(idx, 1);
    }
    renderFilesList();
    renderMessages();
  }
}

// ============ CHAT MENU ============
function openChatMenu(id, rect) {
  document.querySelectorAll('.chat-menu').forEach(m => m.remove());
  const chat = state.chats.find(c => c.id === id);
  if (!chat) return;
  const menu = document.createElement('div');
  menu.className = 'chat-menu';
  menu.style.left = Math.max(8, Math.min(rect.left - 140, window.innerWidth - 200)) + 'px';
  menu.style.top = Math.min(rect.bottom + 4, window.innerHeight - 220) + 'px';
  menu.innerHTML = `
    <button data-act="pin"><i data-lucide="${chat.pinned ? 'pin-off' : 'pin'}"></i>${chat.pinned ? 'Unpin' : 'Pin'}</button>
    <button data-act="multi"><i data-lucide="check-square"></i>Multi-select</button>
    <button data-act="share"><i data-lucide="share-2"></i>Share</button>
    <button data-act="rename"><i data-lucide="pencil"></i>Rename</button>
    <button data-act="delete" class="danger"><i data-lucide="trash-2"></i>Delete</button>`;
  document.body.appendChild(menu);
  refreshIcons();
  const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', close); } };
  setTimeout(() => document.addEventListener('click', close), 0);
  menu.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button'); if (!btn) return;
    const act = btn.dataset.act; menu.remove();
    if (act === 'pin') await togglePin(id);
    else if (act === 'multi') {
      state._chatMultiSelectMode = true;
      state._selectedChats.clear();
      state._selectedChats.add(id);
      renderChatList();
    }
    else if (act === 'share') await shareChat(id);
    else if (act === 'rename') openRenameModal(id);
    else if (act === 'delete') askDelete(id);
  });
}

async function togglePin(id) {
  const chat = state.chats.find(c => c.id === id); if (!chat) return;
  chat.pinned = !chat.pinned;
  if (state.user && !isLocalId(id)) {
    try { await fetch(`/api/conversations/${id}`, { method: 'PATCH', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pinned: chat.pinned }) }); } catch {}
  }
  renderChatList();
}

function askDelete(id) {
  const chat = state.chats.find(c => c.id === id); if (!chat) return;
  confirmAction({
    title: 'Delete this chat?', text: `"${chat.title || 'New chat'}" will be removed.`, confirmLabel: 'Delete',
    onConfirm: async () => {
      if (state.user && !isLocalId(id)) {
        try { await fetch(`/api/conversations/${id}`, { method: 'DELETE', headers: authHeaders() }); } catch {}
      }
      state.chats = state.chats.filter(c => c.id !== id);
      if (state.activeChatId === id) newChatSilent();
      renderChatList(); toast('Chat deleted', 'success');
    }
  });
}

function confirmAction({ title, text, confirmLabel = 'Confirm', danger = true, onConfirm }) {
  confirmTitle.textContent = title; confirmText.textContent = text;
  confirmOk.textContent = confirmLabel;
  confirmOk.className = danger ? 'btn-danger' : 'btn-primary';
  confirmModal.classList.remove('hidden');
  const cleanup = () => { confirmOk.onclick = null; confirmCancel.onclick = null; };
  confirmOk.onclick = async () => { confirmModal.classList.add('hidden'); cleanup(); await onConfirm(); };
  confirmCancel.onclick = () => { confirmModal.classList.add('hidden'); cleanup(); };
}

function openRenameModal(id) {
  const chat = state.chats.find(c => c.id === id); if (!chat) return;
  renameInput.value = chat.title || '';
  renameModal.classList.remove('hidden'); renameModal.dataset.id = id;
  // Leave focus under the visitor's control so opening this modal does not summon a mobile keyboard.
}
renameModalClose.addEventListener('click', () => renameModal.classList.add('hidden'));
renameSubmit.addEventListener('click', async () => {
  const id = renameModal.dataset.id;
  const newTitle = renameInput.value.trim();
  if (!newTitle) return;
  const chat = state.chats.find(c => c.id === id); if (!chat) return;
  chat.title = newTitle;
  if (state.user && !isLocalId(id)) {
    try { await fetch(`/api/conversations/${id}`, { method: 'PATCH', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ title: newTitle }) }); } catch {}
  }
  renderChatList(); renameModal.classList.add('hidden'); toast('Chat renamed', 'success');
});

function newChatSilent() {
  if (VoiceSession.active) VoiceSession.exit();
  state.activeChatId = null; state.messages = []; state.attachments = [];
  renderFilePreviews(); renderWelcome(); updateSendButton();
}

// ============ NEW CHAT ============
newChatBtn.addEventListener('click', () => {
  if (state.isGenerating) return;
  if (VoiceSession.active) VoiceSession.exit();
  if (state.activeChatId) {
    const chat = state.chats.find(c => c.id === state.activeChatId);
    if (chat && (!chat.messages || !chat.messages.length) && !state.messages.length) {
      closeSidebar(); return;
    }
  }
  createNewChat();
});

function createNewChat() {
  if (VoiceSession.active) VoiceSession.exit();
  const chat = { id: makeLocalId(), title: 'New chat', messages: [], pinned: false, createdAt: nowISO(), updatedAt: nowISO() };
  state.chats.unshift(chat);
  state.activeChatId = chat.id;
  state.messages = []; state.attachments = []; state.editingMessageId = null;
  state._chatMultiSelectMode = false;
  state._selectedChats.clear();
  renderFilePreviews(); renderWelcome(); renderChatList(); updateSendButton();
  closeSidebar();
}

// ============ WELCOME ============
function renderWelcome() {
  chatEl.innerHTML = `
    <div class="welcome">
      <img src="/av.png" alt="DeepRWA" class="welcome-logo" />
      <h1 class="brand-name brand-name-lg"><span class="b-deep">Deep</span><span class="b-r">R</span><span class="b-w">W</span><span class="b-a">A</span></h1>
      <p>The smart AI for everything <strong>Rwanda</strong> — services, studies, work, travel, culture and daily life. Ask, write, learn or talk, in any language.</p>
      <div class="chips">
        <button class="chip" data-q="Tell me about the history of Rwanda">Rwanda history</button>
        <button class="chip" data-q="Plan a 3-day trip in Rwanda for a first-time visitor">Plan a trip</button>
        <button class="chip" data-q="Help me write a professional CV for a job in Kigali">Write my CV</button>
        <button class="chip" data-q="Explain photosynthesis simply, with an example">Homework help</button>
        <button class="chip" data-q="How do I register a small business in Rwanda?">Start a business</button>
      </div>
    </div>`;
}

chatEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  inputEl.value = chip.dataset.q || '';
  autoGrow(); updateSendButton(); formEl.requestSubmit();
});

// ============ SEND/STOP ============
function updateSendButton() {
  const hasText = inputEl.value.trim().length > 0;
  const hasFiles = state.attachments.length > 0;
  const iconSend = sendBtn.querySelector('.icon-send');
  const iconStop = sendBtn.querySelector('.icon-stop');
  const iconVoice = sendBtn.querySelector('.icon-voice');
  const iconExit = sendBtn.querySelector('.icon-exit');
  if (!iconSend || !iconStop || !iconVoice || !iconExit) {
    setTimeout(() => { try { updateSendButton(); } catch {} }, 100);
    return;
  }
  iconSend.classList.add('hidden');
  iconStop.classList.add('hidden');
  iconVoice.classList.add('hidden');
  iconExit.classList.add('hidden');
  sendBtn.classList.remove('generating', 'voice-entry', 'voice-exit');

  if (VoiceSession.active) {
    iconExit.classList.remove('hidden');
    sendBtn.classList.add('voice-exit');
    sendBtn.setAttribute('aria-label', 'Exit voice session');
    return;
  }
  if (state.isGenerating) {
    iconStop.classList.remove('hidden');
    sendBtn.classList.add('generating');
    sendBtn.setAttribute('aria-label', 'Stop');
    return;
  }
  if (hasText || hasFiles) {
    iconSend.classList.remove('hidden');
    sendBtn.setAttribute('aria-label', 'Send');
    return;
  }
  iconVoice.classList.remove('hidden');
  sendBtn.classList.add('voice-entry');
  sendBtn.setAttribute('aria-label', 'Start voice conversation');
  sendBtn.title = 'Start voice conversation';
}

function stopGeneration() {
  if (state.abortController) { state.abortController.abort(); state.abortController = null; }
  state.isGenerating = false;
  if (!VoiceSession.active) inputEl.disabled = false;
  StreamingTTS.stop();
  state._streamingTTS = false;
  updateSendButton();
}

// ============ COMPOSER ============
function autoGrow() {
  inputEl.style.height = '0px';
  const maxH = Math.min(window.innerHeight * 0.5, 400);
  const want = Math.min(inputEl.scrollHeight, maxH);
  inputEl.style.height = Math.max(want, 44) + 'px';
  inputEl.style.overflowY = inputEl.scrollHeight > maxH ? 'auto' : 'hidden';
}
inputEl.addEventListener('input', () => { autoGrow(); updateSendButton(); });
inputEl.addEventListener('keydown', (e) => {
  // Keep Enter for a line break on phones and other on-screen keyboards.
  if (PLATFORM.isMobile) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (state.isGenerating || VoiceSession.active) return;
    const hasText = inputEl.value.trim().length > 0;
    const hasFiles = state.attachments.length > 0;
    if (hasText || hasFiles) formEl.requestSubmit();
  }
});

function setAssistantStatus(messageId, status) {
  const label = chatEl.querySelector(`.msg-assistant[data-id="${messageId}"] .thinking-label`);
  if (label) label.textContent = status;
}

inputEl.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      e.preventDefault();
      const file = item.getAsFile();
      if (file) {
        const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const named = new File([file], file.name || `pasted-${Date.now()}.${ext}`, { type: file.type });
        addAttachment(named).then(ok => { if (ok) { toast('Image pasted', 'success', 2000); renderFilePreviews(); updateSendButton(); } });
      }
    }
  }
});

attachBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async (e) => {
  for (const f of e.target.files) await addAttachment(f);
  fileInput.value = '';
  renderFilePreviews(); updateSendButton();
});

async function addAttachment(file) {
  for (const existing of state.attachments) {
    if (existing.originalName === file.name && existing.originalSize === file.size && existing.originalLastModified === file.lastModified) {
      toast(`"${file.name}" is already attached`, 'info', 2000);
      return false;
    }
  }
  let processedFile = file;
  if (file.type.startsWith('image/') && file.size > 200 * 1024) {
    try { processedFile = await compressImage(file); } catch { processedFile = file; }
  }
  const id = Math.random().toString(36).slice(2);
  state.attachments.push({
    id, file: processedFile,
    url: URL.createObjectURL(processedFile),
    name: processedFile.name, type: processedFile.type,
    originalName: file.name, originalSize: file.size, originalLastModified: file.lastModified
  });
  return true;
}

function renderFilePreviews() {
  if (!state.attachments.length) { filePreviews.hidden = true; filePreviews.innerHTML = ''; return; }
  filePreviews.hidden = false;
  filePreviews.innerHTML = state.attachments.map(f => {
    const isImg = f.type.startsWith('image/');
    return `<div class="file-chip" data-id="${f.id}" title="${escapeHtml(f.name)}">
      ${isImg ? `<img src="${f.url}" class="file-thumb" data-preview-id="${f.id}" />` : `<div class="file-icon" data-preview-id="${f.id}"><i data-lucide="file-text"></i></div>`}
      <button type="button" class="file-remove" data-remove="${f.id}" aria-label="Remove"><i data-lucide="x"></i></button>
    </div>`;
  }).join('');
  refreshIcons();
}
filePreviews.addEventListener('click', (e) => {
  const removeBtn = e.target.closest('[data-remove]');
  if (removeBtn) {
    e.stopPropagation();
    const id = removeBtn.dataset.remove;
    const i = state.attachments.findIndex(x => x.id === id);
    if (i >= 0) { URL.revokeObjectURL(state.attachments[i].url); state.attachments.splice(i, 1); }
    renderFilePreviews(); updateSendButton();
    return;
  }
  const previewEl = e.target.closest('[data-preview-id]');
  if (previewEl) {
    const att = state.attachments.find(x => x.id === previewEl.dataset.previewId);
    if (att) showFileView(att.url, att.name, att.type);
  }
});

// ============ FILE VIEW MODAL ============
function showFileView(url, name, type) {
  if (!url) return;
  const isImg = (type || '').startsWith('image/');
  const isPdf = type === 'application/pdf';
  fileViewBody.innerHTML = `
    <div class="file-view-header">
      <span class="file-view-name">${escapeHtml(name || 'file')}</span>
      <a href="${url}" target="_blank" rel="noopener noreferrer" class="btn-secondary" style="padding:0.4rem 0.8rem;font-size:0.8rem;">Open in new tab <i data-lucide="external-link"></i></a>
    </div>
    <div class="file-view-content">
      ${isImg ? `<img src="${url}" alt="${escapeHtml(name)}" class="file-view-img" />`
        : isPdf ? `<iframe src="${url}" class="file-view-pdf" title="${escapeHtml(name)}"></iframe>`
        : `<div class="file-view-other"><i data-lucide="file-text"></i><p>Preview not available for this file type.</p><a href="${url}" target="_blank" rel="noopener noreferrer" class="btn-primary" style="width:auto;padding:0.6rem 1.2rem;">Open file</a></div>`}
    </div>`;
  fileViewModal.classList.remove('hidden');
  refreshIcons();
}
fileViewModalClose.addEventListener('click', () => fileViewModal.classList.add('hidden'));
fileViewModal.addEventListener('click', (e) => { if (e.target === fileViewModal) fileViewModal.classList.add('hidden'); });

// ============ MESSAGES ============
function renderMessages() {
  if (!state.messages.length) { renderWelcome(); return; }
  chatEl.innerHTML = '';
  state.messages.forEach((m, i) => {
    if (m.role === 'user') chatEl.appendChild(buildUserMessage(m, i));
    else chatEl.appendChild(buildAssistantMessage(m, i));
  });
  scrollBottom(); refreshIcons();
}

function renderGeneratedImageBlock(file) {
  const url = file.public_url || file.url || '';
  if (!url) return '';
  const filename = file.name || file.filename || 'deeprwa-image.jpg';
  return `<div class="generated-image-wrap">
    <img src="${escapeHtml(url)}" loading="lazy" alt="Generated image" class="generated-image" data-lightbox-src="${escapeHtml(url)}" />
    <button type="button" class="gen-download-btn" data-download-url="${escapeHtml(url)}" data-download-name="${escapeHtml(filename)}" aria-label="Download image" title="Download">
      <i data-lucide="download"></i>
    </button>
  </div>`;
}

// If a storage/CDN URL is not publicly readable, explain the failure instead
// of leaving an apparently empty generated-image area in the chat.
chatEl.addEventListener('error', (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('generated-image')) return;
  const wrap = img.closest('.generated-image-wrap');
  if (!wrap || wrap.querySelector('.generated-image-error')) return;
  img.remove();
  const note = document.createElement('div');
  note.className = 'generated-image-error';
  note.textContent = 'The image was created, but this link could not be loaded.';
  const link = document.createElement('a');
  link.href = img.dataset.lightboxSrc || img.currentSrc || img.src;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Try opening the image';
  note.append(' ', link);
  wrap.appendChild(note);
}, true);

function renderFilesInline(files) {
  if (!files || !files.length) return '';
  const normal = files.filter(f => !f.generated);
  const generated = files.filter(f => f.generated);
  let html = '';
  if (normal.length) {
    html += `<div class="msg-files">${normal.map(f => {
      const isImg = (f.type || '').startsWith('image/');
      const url = f.url || f.dataUrl || f.public_url || '';
      if (!url) return '';
      const inner = isImg
        ? `<img src="${url}" class="msg-file-thumb" loading="lazy" alt="attachment" />`
        : `<div class="msg-file-doc"><i data-lucide="file-text"></i></div>`;
      return `<button class="msg-file-btn" data-msg-file='${escapeHtml(JSON.stringify({url, name: f.name, type: f.type}))}'>${inner}</button>`;
    }).join('')}</div>`;
  }
  if (generated.length) html += generated.map(f => renderGeneratedImageBlock(f)).join('');
  return html;
}

function buildUserMessage(m, i) {
  const wrap = document.createElement('div');
  wrap.className = 'msg msg-user';
  wrap.dataset.index = i;
  wrap.dataset.id = m.id || '';
  if (state.editingMessageId === m.id) {
    wrap.classList.add('editing');
    wrap.innerHTML = `
      ${renderFilesInline(m.files)}
      <div class="edit-area">
        <textarea class="edit-textarea" id="editTextarea">${escapeHtml(state.editingValue)}</textarea>
        <div class="edit-actions">
          <button class="btn-secondary" id="editCancel"><i data-lucide="x"></i>Cancel</button>
          <button class="btn-primary" id="editSend" style="width:auto;padding:0.55rem 1rem;margin:0;"><i data-lucide="send"></i>Send</button>
        </div>
      </div>`;
    return wrap;
  }
  const v = state.messageVersions[m.id];
  const switcher = v && v.versions.length > 1 ? `
    <div class="version-switcher">
      <button class="vs-btn" data-vs="prev" ${v.currentIndex === 0 ? 'disabled' : ''} aria-label="Previous"><i data-lucide="chevron-left"></i></button>
      <span class="vs-label">${v.currentIndex + 1} / ${v.versions.length}</span>
      <button class="vs-btn" data-vs="next" ${v.currentIndex === v.versions.length - 1 ? 'disabled' : ''} aria-label="Next"><i data-lucide="chevron-right"></i></button>
    </div>` : '';
  wrap.innerHTML = `
    ${renderFilesInline(m.files)}
    <div class="bubble">${escapeHtml(m.content).replace(/\n/g, '<br>')}</div>
    <div class="msg-actions msg-actions-user">
      <button class="msg-action" data-action="copy" title="Copy" aria-label="Copy"><i data-lucide="copy"></i></button>
      <button class="msg-action" data-action="edit" title="Edit" aria-label="Edit"><i data-lucide="pencil"></i></button>
    </div>
    ${switcher}`;
  return wrap;
}

function buildAssistantMessage(m, i) {
  const wrap = document.createElement('div');
  wrap.className = 'msg msg-assistant';
  wrap.dataset.index = i;
  wrap.dataset.id = m.id || '';
  const content = m.content || '';
  wrap.innerHTML = `
    <div class="avatar"><img src="/av.png" alt="DeepRWA" /></div>
    <div class="assistant-body">
      <div class="assistant-name">DeepRWA</div>
      <div class="assistant-text">${content ? renderMarkdown(content) : ''}</div>
      ${renderFilesInline(m.files)}
      ${!content ? `<div class="thinking"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="thinking-label">Preparing your message…</span></div>` : ''}
      <div class="msg-actions msg-actions-assistant ${content ? '' : 'hidden'}">
        <button class="msg-action" data-action="copy" title="Copy" aria-label="Copy"><i data-lucide="copy"></i></button>
        <button class="msg-action" data-action="like" title="Like" aria-label="Like"><i data-lucide="thumbs-up"></i></button>
        <button class="msg-action" data-action="dislike" title="Dislike" aria-label="Dislike"><i data-lucide="thumbs-down"></i></button>
        <button class="msg-action" data-action="share" title="Share" aria-label="Share"><i data-lucide="share-2"></i></button>
        <button class="msg-action" data-action="speak" title="Read aloud" aria-label="Read aloud"><i data-lucide="volume-2"></i></button>
      </div>
    </div>`;
  return wrap;
}

// ============ MESSAGE ACTIONS ============
chatEl.addEventListener('click', async (e) => {
  const dlBtn = e.target.closest('[data-download-url]');
  if (dlBtn) { e.stopPropagation(); downloadGeneratedImage(dlBtn.dataset.downloadUrl, dlBtn.dataset.downloadName); return; }
  const genImg = e.target.closest('[data-lightbox-src]');
  if (genImg) { openLightbox(genImg.dataset.lightboxSrc); return; }
  const fileBtn = e.target.closest('[data-msg-file]');
  if (fileBtn) {
    try { const d = JSON.parse(fileBtn.dataset.msgFile); showFileView(d.url, d.name, d.type); } catch {}
    return;
  }
  const vs = e.target.closest('[data-vs]');
  if (vs) { const wrap = vs.closest('.msg-user'); applyVersionChange(wrap.dataset.id, vs.dataset.vs); return; }
  if (e.target.closest('#editCancel')) { state.editingMessageId = null; state.editingValue = ''; renderMessages(); return; }
  if (e.target.closest('#editSend')) { const ta = document.getElementById('editTextarea'); if (ta) await saveEditAndSend(ta.value); return; }
  const action = e.target.closest('.msg-action'); if (!action) return;
  const msgEl = action.closest('.msg');
  const idx = parseInt(msgEl.dataset.index);
  const act = action.dataset.action;
  if (act === 'copy') {
    const text = state.messages[idx]?.content || '';
    try { await navigator.clipboard.writeText(text); } catch {}
    action.classList.add('copied'); toast('Copied to clipboard', 'success', 2000);
    setTimeout(() => action.classList.remove('copied'), 1500);
  } else if (act === 'like') {
    action.classList.toggle('active');
    action.closest('.msg-actions').querySelector('[data-action="dislike"]')?.classList.remove('active');
  } else if (act === 'dislike') {
    action.classList.toggle('active');
    action.closest('.msg-actions').querySelector('[data-action="like"]')?.classList.remove('active');
  } else if (act === 'edit') {
    if (state.isGenerating) { toast('Please wait for the current response to finish, or stop it first', 'info'); return; }
    const m = state.messages[idx];
    state.editingMessageId = m.id; state.editingValue = m.content; renderMessages();
    setTimeout(() => { const ta = document.getElementById('editTextarea'); if (ta) { ta.style.height = ta.scrollHeight + 'px'; } }, 0);
  } else if (act === 'share') {
    await shareSingleMessage(idx);
  } else if (act === 'speak') {
    const m = state.messages[idx];
    if (m && m.content) {
      action.disabled = true;
      try {
        const response = await fetch('/api/read-aloud-settings', { cache: 'no-store' });
        const settings = response.ok ? await response.json() : {};
        const prefix = typeof settings.prefixText === 'string' ? settings.prefixText.trim() : '';
        speakMessage([prefix, m.content].filter(Boolean).join('\n\n'), action);
      } catch {
        speakMessage(m.content, action);
      } finally { action.disabled = false; }
    }
  }
});
chatEl.addEventListener('input', (e) => {
  if (e.target.id === 'editTextarea') {
    state.editingValue = e.target.value;
    e.target.style.height = '0px';
    e.target.style.height = e.target.scrollHeight + 'px';
  }
});

// ============ HELPERS ============
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
async function uploadAttachmentsSnapshot(attachments) {
  if (!state.user || !attachments.length) return null;
  const uploaded = [];
  for (const att of attachments) {
    try {
      if (att.file.size > 10 * 1024 * 1024) { toast(`${att.name} is over 10 MB — kept locally`, 'error'); uploaded.push({ name: att.name, type: att.type, url: att.url }); continue; }
      const base64 = await fileToBase64(att.file);
      const res = await fetch('/api/upload', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ name: att.name, type: att.type, data: base64 }) });
      if (res.ok) { const d = await res.json(); uploaded.push({ name: d.name, type: d.type, url: d.url }); }
      else { uploaded.push({ name: att.name, type: att.type, url: att.url }); }
    } catch { uploaded.push({ name: att.name, type: att.type, url: att.url }); }
  }
  return uploaded;
}
async function attachmentsToDataUrlsSnapshot(attachments) {
  const out = [];
  for (const att of attachments) {
    try {
      if (att.file.size > 5 * 1024 * 1024) { out.push({ name: att.name, type: att.type, dataUrl: att.url }); continue; }
      const dataUrl = await fileToDataURL(att.file);
      out.push({ name: att.name, type: att.type, dataUrl });
    } catch {}
  }
  return out;
}
async function collectAttachmentsForAISnapshot(attachments) {
  const out = [];
  for (const a of attachments) {
    try {
      if (a.type.startsWith('image/') && a.file.size < 4 * 1024 * 1024) out.push({ name: a.name, mime: a.type, data: await fileToBase64(a.file) });
      else if (a.type === 'application/pdf' && a.file.size < 6 * 1024 * 1024) out.push({ name: a.name, mime: 'application/pdf', data: await fileToBase64(a.file) });
      else if (a.type === 'text/plain' || a.type === 'text/markdown' || a.type === 'text/csv' || a.type === 'application/json') {
        const text = await a.file.text();
        out.push({ name: a.name, mime: 'text/plain', data: btoa(unescape(encodeURIComponent(text.slice(0, 30000)))) });
      }
    } catch {}
  }
  return out;
}
async function requestTitle(text) {
  try {
    const res = await fetch('/api/chat/title', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text }) });
    if (!res.ok) return null;
    return (await res.json()).title || null;
  } catch { return null; }
}

// ============ SEND MESSAGE ============
formEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.isGenerating) return;
  const text = inputEl.value.trim();
  if (!text && !state.attachments.length) return;

  state.isGenerating = true;
  state._followStream = false;
  inputEl.blur();
  if (!VoiceSession.active) inputEl.disabled = true;
  updateSendButton();

  const useTTS = state._streamingTTS === true;
  if (useTTS) {
    StreamingTTS.start();
    if (VoiceSession.active) VoiceSession.setPhase('thinking', 'Thinking…');
  }
  if (Dictation.state === 'live') Dictation.stopLive();

  try {
    let chat = state.chats.find(c => c.id === state.activeChatId);
    let isNewChat = false;
    if (!chat) {
      chat = { id: makeLocalId(), title: 'New chat', messages: [], pinned: false, createdAt: nowISO(), updatedAt: nowISO() };
      state.chats.unshift(chat); state.activeChatId = chat.id; isNewChat = true; renderChatList();
    }
    const isFirstMessage = isNewChat || chat.title === 'New chat' || !chat.messages.length;

    const attachmentsSnapshot = [...state.attachments];
    const localFiles = attachmentsSnapshot.map(f => ({ name: f.name, type: f.type, url: f.url }));

    inputEl.value = ''; autoGrow();
    state.attachments = []; renderFilePreviews();
    chatEl.querySelector('.welcome')?.remove();

    const userMsg = { id: 'user_' + Date.now(), role: 'user', content: text, files: localFiles, _createdAt: nowISO() };
    state.messages.push(userMsg); chat.messages = state.messages;

    const assistantMsg = { id: 'asst_' + Date.now(), role: 'assistant', content: '', files: [], _createdAt: nowISO() };
    state.messages.push(assistantMsg);
    renderMessages();
    setAssistantStatus(assistantMsg.id, 'Preparing your message…');
    scrollBottom(true);

    // Guests get an AI title from /api/chat/title; for logged-in users the
    // server names the chat in the background (see loadConversations below).
    if (isFirstMessage && text && !state.user) {
      requestTitle(text).then(title => {
        if (!title) return;
        const c = state.chats.find(x => x.id === chat.id) || chat;
        c.title = title;
        renderChatList();
      }).catch(() => {});
    }

    setAssistantStatus(assistantMsg.id, attachmentsSnapshot.length ? 'Preparing your attachments…' : 'Preparing your reply…');
    const attachmentsForAI = await collectAttachmentsForAISnapshot(attachmentsSnapshot);
    let filesForMsg;
    if (state.user) filesForMsg = await uploadAttachmentsSnapshot(attachmentsSnapshot) || [];
    else filesForMsg = await attachmentsToDataUrlsSnapshot(attachmentsSnapshot);

    userMsg.files = filesForMsg;
    renderMessages();

    state.abortController = new AbortController();

    const endpoint = state.user ? '/api/chat' : '/api/chat/guest';
    setAssistantStatus(assistantMsg.id, 'Connecting to DeepRWA…');
    const payload = {
      // Skip the empty assistant placeholder and failed/stopped replies.
      messages: state.messages
        .filter(m => m !== assistantMsg && (m.role === 'user' || (m.role === 'assistant' && m.content && m.content !== '*Stopped.*')))
        .map(m => {
          const out = { role: m.role, content: m.content };
          if (m.role === 'user' && Array.isArray(m.files) && m.files.length) out.files = m.files;
          return out;
        }),
      attachments: attachmentsForAI,
      voice: useTTS && VoiceSession.active
    };
    if (state.user) payload.conversationId = isLocalId(chat.id) ? null : chat.id;

    let res;
    try { res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(payload), signal: state.abortController.signal }); }
    catch (fetchErr) { if (fetchErr && fetchErr.name === 'AbortError') throw fetchErr; throw new Error('NETWORK: ' + fetchErr.message); }
    if (!res.ok || !res.body) throw new Error('Bad response: ' + res.status);
    setAssistantStatus(assistantMsg.id, 'Processing your request…');

    const serverConvId = res.headers.get('X-Conversation-Id');
    if (serverConvId && isLocalId(chat.id)) { chat.id = serverConvId; state.activeChatId = serverConvId; renderChatList(); }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', firstChunk = true, fullText = '';
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const p = line.slice(5).trim();
        if (p === '[DONE]') break;
        try {
          const j = JSON.parse(p);
          if (j.text) {
            if (firstChunk) { firstChunk = false; setAssistantStatus(assistantMsg.id, 'Writing your reply…'); chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .thinking`)?.remove(); }
            fullText += j.text; assistantMsg.content = fullText;
            const el = chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .assistant-text`);
            if (el) el.innerHTML = renderMarkdown(fullText);
            scrollBottom();
            if (useTTS) StreamingTTS.feed(j.text);
          }
          if (j.image) {
            const imageType = j.imageType || 'image/jpeg';
            const imageExt = imageType === 'image/png' ? 'png' : imageType === 'image/webp' ? 'webp' : 'jpg';
            const genFile = { url: j.image, public_url: j.image, type: imageType, name: `generated-${Date.now()}.${imageExt}`, generated: true };
            if (!assistantMsg.files) assistantMsg.files = [];
            assistantMsg.files.push(genFile);
            const body = chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .assistant-body`);
            if (body && !body.querySelector('.generated-image-wrap')) {
              const holder = document.createElement('div');
              holder.innerHTML = renderGeneratedImageBlock(genFile);
              const imgEl = holder.firstElementChild;
              const actions = body.querySelector('.msg-actions-assistant');
              if (actions) body.insertBefore(imgEl, actions);
              else body.appendChild(imgEl);
              refreshIcons();
              scrollBottom();
            }
          }
        } catch {}
      }
    }

    if (fullText || (assistantMsg.files && assistantMsg.files.length)) {
      if (fullText) assistantMsg.content = fullText;
      const actEl = chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .msg-actions-assistant`);
      if (actEl) actEl.classList.remove('hidden');
      if (state.user) {
        loadConversations();
        // The server names new chats in the background — pick the title up shortly after.
        if (isFirstMessage) setTimeout(() => { if (state.user) loadConversations(); }, 4000);
      }
      if (state.view === 'files') renderFilesList();
      setTimeout(() => { if (state.view === 'files') renderFilesList(); }, 800);
    } else { assistantMsg.content = 'No response received.'; renderMessages(); }
  } catch (err) {
    if (err.name === 'AbortError') {
      const last = state.messages[state.messages.length - 1];
      if (last && last.role === 'assistant') { last.content = last.content ? last.content + '\n\n*[stopped]*' : '*Stopped.*'; }
      renderMessages();
    } else {
      console.error(err);
      const last = state.messages[state.messages.length - 1];
      if (last && last.role === 'assistant') last.content = err.message.startsWith('NETWORK:') ? 'Could not reach the server. Please check your connection and try again.' : 'Something went wrong. Please try again.';
      renderMessages();
    }
  } finally {
    state.isGenerating = false;
    state.abortController = null;
    if (!VoiceSession.active) {
      inputEl.disabled = false;
    }
    updateSendButton();
    if (!VoiceSession.active && !PLATFORM.isMobile) {
      try { inputEl.focus({ preventScroll: true }); } catch { inputEl.focus(); }
    }
    if (useTTS) {
      try { await StreamingTTS.end(); } catch (e) { console.warn('[tts]', e); }
      state._streamingTTS = false;
    }
    if (state._onStreamDone) {
      const cb = state._onStreamDone;
      state._onStreamDone = null;
      try { cb(); } catch (e) { console.warn('[onStreamDone]', e); }
    }
  }
});

// ============ EDIT & VERSIONS ============
async function saveEditAndSend(newText) {
  const trimmed = newText.trim();
  if (!trimmed) return;
  if (state.isGenerating) {
    if (state.abortController) { try { state.abortController.abort(); } catch {} }
    state.abortController = null; state.isGenerating = false;
  }
  const editId = state.editingMessageId;
  const editIdx = state.messages.findIndex(m => m.id === editId);
  if (editIdx < 0) return;
  const userMsg = state.messages[editIdx];
  const nextMsg = state.messages[editIdx + 1];
  const isAsst = nextMsg && nextMsg.role === 'assistant';
  if (!state.messageVersions[editId]) {
    state.messageVersions[editId] = { versions: [userMsg.content], files: [userMsg.files || []], aiReplies: [isAsst ? nextMsg.content : ''], aiFiles: [isAsst ? (nextMsg.files || []) : []], currentIndex: 0 };
  }
  const v = state.messageVersions[editId];
  if (v.versions[v.versions.length - 1] !== trimmed) {
    v.versions.push(trimmed); v.files.push(userMsg.files || []); v.aiReplies.push(''); v.aiFiles.push([]);
  }
  v.currentIndex = v.versions.length - 1;
  userMsg.content = trimmed; userMsg.files = v.files[v.currentIndex];
  state.messages = state.messages.slice(0, editIdx + 1);
  const chat = state.chats.find(c => c.id === state.activeChatId);
  if (chat) chat.messages = state.messages;
  state.editingMessageId = null; state.editingValue = '';
  const assistantMsg = { id: 'asst_' + Date.now(), role: 'assistant', content: '', files: [], _createdAt: nowISO() };
  state.messages.push(assistantMsg);
  renderMessages();
  state.isGenerating = true; state._followStream = false; inputEl.blur(); inputEl.disabled = true; updateSendButton();
  state.abortController = new AbortController();
  let fullText = '';
  try {
    const endpoint = state.user ? '/api/chat' : '/api/chat/guest';
    const payload = {
      messages: state.messages
        .filter(m => m !== assistantMsg && (m.role === 'user' || (m.role === 'assistant' && m.content && m.content !== '*Stopped.*')))
        .map(m => {
          const out = { role: m.role, content: m.content };
          if (m.role === 'user' && Array.isArray(m.files) && m.files.length) out.files = m.files;
          return out;
        })
    };
    if (state.user && chat && !isLocalId(chat.id)) payload.conversationId = chat.id;
    let res;
    try { res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(payload), signal: state.abortController.signal }); }
    catch (fetchErr) { if (fetchErr && fetchErr.name === 'AbortError') throw fetchErr; throw new Error('NETWORK: ' + fetchErr.message); }
    if (!res.ok || !res.body) throw new Error('Bad response');
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', firstChunk = true;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const p = line.slice(5).trim();
        if (p === '[DONE]') break;
        try {
          const j = JSON.parse(p);
          if (j.text) {
            if (firstChunk) { firstChunk = false; chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .thinking`)?.remove(); }
            fullText += j.text; assistantMsg.content = fullText;
            const el = chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .assistant-text`);
            if (el) el.innerHTML = renderMarkdown(fullText);
            scrollBottom();
          }
          if (j.image) {
            const imageType = j.imageType || 'image/jpeg';
            const imageExt = imageType === 'image/png' ? 'png' : imageType === 'image/webp' ? 'webp' : 'jpg';
            const genFile = { url: j.image, public_url: j.image, type: imageType, name: `generated-${Date.now()}.${imageExt}`, generated: true };
            if (!assistantMsg.files) assistantMsg.files = [];
            assistantMsg.files.push(genFile);
            const body = chatEl.querySelector(`.msg-assistant[data-id="${assistantMsg.id}"] .assistant-body`);
            if (body && !body.querySelector('.generated-image-wrap')) {
              const holder = document.createElement('div');
              holder.innerHTML = renderGeneratedImageBlock(genFile);
              const imgEl = holder.firstElementChild;
              const actions = body.querySelector('.msg-actions-assistant');
              if (actions) body.insertBefore(imgEl, actions);
              else body.appendChild(imgEl);
              refreshIcons();
              scrollBottom();
            }
          }
        } catch {}
      }
    }
    v.aiReplies[v.currentIndex] = fullText;
    v.aiFiles[v.currentIndex] = assistantMsg.files || [];
    renderMessages();
    if (state.user && chat && !isLocalId(chat.id) && userMsg.id && !userMsg.id.startsWith('user_')) {
      try {
        await fetch(`/api/chat/messages/${userMsg.id}/sync-versions`, {
          method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ userMessageContent: userMsg.content, userMessageFiles: userMsg.files || [], versions: v.versions, versionFiles: v.files, aiReplies: v.aiReplies, aiFiles: v.aiFiles, currentVersionIndex: v.currentIndex, assistantContent: fullText, assistantFiles: assistantMsg.files || [] })
        });
      } catch (e) { console.warn('sync versions failed', e); }
    }
  } catch (err) {
    if (err.name === 'AbortError') v.aiReplies[v.currentIndex] = fullText || '*Stopped.*';
    else { console.error(err); v.aiReplies[v.currentIndex] = err.message.startsWith('NETWORK:') ? 'Could not reach the server. Please check your connection.' : 'Something went wrong.'; }
    renderMessages();
  } finally {
    state.isGenerating = false; inputEl.disabled = false; state.abortController = null; updateSendButton();
    if (!VoiceSession.active && !PLATFORM.isMobile) {
      try { inputEl.focus({ preventScroll: true }); } catch { inputEl.focus(); }
    }
  }
}

function applyVersionChange(msgId, dir) {
  const v = state.messageVersions[msgId]; if (!v) return;
  const newIdx = dir === 'prev' ? Math.max(0, v.currentIndex - 1) : Math.min(v.versions.length - 1, v.currentIndex + 1);
  if (newIdx === v.currentIndex) return;
  v.currentIndex = newIdx;
  const msgIdx = state.messages.findIndex(m => m.id === msgId);
  if (msgIdx < 0) return;
  state.messages[msgIdx].content = v.versions[newIdx];
  state.messages[msgIdx].files = v.files[newIdx];
  const next = state.messages[msgIdx + 1];
  if (next && next.role === 'assistant') { next.content = v.aiReplies[newIdx] || ''; next.files = v.aiFiles[newIdx] || []; }
  renderMessages();
}

// ============ LOAD CONVERSATIONS ============
async function loadConversations() {
  if (!state.user) return;
  try {
    const res = await fetch('/api/conversations', { headers: authHeaders() });
    const data = await res.json();
    const prev = new Map(state.chats.map(c => [c.id, c]));
    const serverChats = (data.conversations || []).map(c => {
      const old = prev.get(c.id);
      const title = (c.title && c.title !== 'New chat') ? c.title : (old && old.title) || c.title || 'New chat';
      return { id: c.id, title, pinned: c.pinned, messages: (old && old.messages) || [], createdAt: c.created_at, updatedAt: c.updated_at };
    });
    state.chats = serverChats;
    renderChatList();
  } catch {}
}

async function selectChat(id) {
  if (state.isGenerating) return;
  const chat = state.chats.find(c => c.id === id); if (!chat) return;
  stopSpeaking();
  if (VoiceSession.active) VoiceSession.exit();
  state.activeChatId = id; state.editingMessageId = null; state.editingValue = '';
  state.attachments = []; renderFilePreviews();
  if (state.user && !isLocalId(id)) {
    try {
      const res = await fetch(`/api/conversations/${id}/messages`, { headers: authHeaders() });
      const data = await res.json();
      state.messages = (data.messages || []).map(m => ({ id: m.id, role: m.role, content: m.content, files: m.files || [], _createdAt: m.created_at }));
      state.messageVersions = {};
      (data.messages || []).forEach(m => {
        if (m.role === 'user' && m.versions && m.versions.length > 0) {
          state.messageVersions[m.id] = { versions: m.versions, files: m.version_files || [], aiReplies: m.ai_replies || [], aiFiles: m.ai_files || [], currentIndex: m.current_version_index || 0 };
        }
      });
    } catch { state.messages = []; }
  } else {
    state.messages = chat.messages || [];
  }
  chat.messages = state.messages;
  if (state.messages.length) renderMessages(); else renderWelcome();
  renderChatList(); closeSidebar();
}

// ============ AUTH MODAL ============
function openAuthModal(mode) {
  authModal.classList.remove('hidden');
  authModal.dataset.mode = mode;
  if (mode === 'login') renderLoginForm();
  else if (mode === 'signup') renderSignupForm();
}
authModalClose.addEventListener('click', () => { authModal.classList.add('hidden'); clearAuthModalState(); });
authModal.addEventListener('click', (e) => { if (e.target === authModal) { authModal.classList.add('hidden'); clearAuthModalState(); } });

function renderLoginForm(prefillEmail) {
  saveAuthModalState({ form: 'login' });
  authModalBody.innerHTML = `
    <h3>Log in to DeepRWA</h3>
    <p class="modal-sub">Save your chats and access them anywhere.</p>
    <input type="email" id="authEmail" placeholder="Email" class="modal-input" autocomplete="username email" value="${escapeHtml(typeof prefillEmail === 'string' ? prefillEmail : '')}" />
    ${passwordFieldHTML('authPassword', 'Password', 'current-password')}
    <button class="btn-primary" id="authSubmit">Log in</button>
    <button class="link-btn" id="forgotLink">Forgot password?</button>
    <p class="modal-switch">Don't have an account? <a id="switchSignup">Sign up</a></p>`;
  refreshIcons(); attachPasswordToggles(authModalBody);
  $('switchSignup').onclick = (e) => { e.preventDefault(); renderSignupForm(); };
  $('forgotLink').onclick = (e) => { e.preventDefault(); renderForgotStep1(); };
  $('authSubmit').onclick = async () => {
    const email = $('authEmail').value.trim().toLowerCase();
    const password = $('authPassword').value;
    if (!email || !password) { toast('Enter email and password', 'error'); return; }
    const btn = $('authSubmit'); setBtnLoading(btn, 'Logging in…');
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID }, body: JSON.stringify({ email, password }) });
      const data = await res.json();
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Login failed', 'error'); return; }
      state.authModal.pendingToken = data.pendingToken;
      renderVerifyCodeForm('login');
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function renderSignupForm() {
  saveAuthModalState({ form: 'signup' });
  authModalBody.innerHTML = `
    <h3>Create your DeepRWA account</h3>
    <p class="modal-sub">Save chats, access from any device.</p>
    <input type="email" id="authEmail" placeholder="Email" class="modal-input" autocomplete="email" />
    <input type="text" id="authName" placeholder="Full name (optional)" class="modal-input" autocomplete="name" />
    ${passwordFieldHTML('authPassword', 'Password (min 8, letters + numbers)', 'new-password')}
    ${passwordFieldHTML('authConfirm', 'Confirm password', 'new-password')}
    <button class="btn-primary" id="authSubmit">Create account</button>
    <p class="modal-switch">Already have an account? <a id="switchLogin">Log in</a></p>`;
  refreshIcons(); attachPasswordToggles(authModalBody);
  $('switchLogin').onclick = (e) => { e.preventDefault(); renderLoginForm(); };
  $('authSubmit').onclick = async () => {
    const email = $('authEmail').value.trim();
    const fullName = $('authName').value.trim();
    const password = $('authPassword').value;
    const confirm = $('authConfirm').value;
    if (!email || !password) { toast('Fill all required fields', 'error'); return; }
    if (password !== confirm) { toast('Passwords do not match', 'error'); return; }
    if (password.length < 8) { toast('Password must be at least 8 characters', 'error'); return; }
    const btn = $('authSubmit'); setBtnLoading(btn, 'Sending code…');
    try {
      const res = await fetch('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID }, body: JSON.stringify({ email, password, fullName }) });
      const data = await res.json();
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Signup failed', 'error'); return; }
      state.authModal.pendingToken = data.pendingToken;
      renderVerifyCodeForm('signup');
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function renderVerifyCodeForm(type) {
  saveAuthModalState({ form: 'verify', type, pendingToken: state.authModal.pendingToken });
  authModalBody.innerHTML = `
    <h3>${type === 'signup' ? 'Verify your email' : 'Enter login code'}</h3>
    <p class="modal-sub">We sent a 6-digit code to your email.</p>
    <input type="text" id="verifyCode" placeholder="000000" maxlength="6" class="modal-input code-input" inputmode="numeric" autocomplete="one-time-code" />
    <button class="btn-primary" id="verifySubmit">Verify</button>
    <button class="link-btn" id="resendBtn">Resend code</button>`;
  refreshIcons();
  const codeInput = $('verifyCode');
  const resendBtn = $('resendBtn'); attachCountdown(resendBtn, 60);
  resendBtn.onclick = async () => {
    if (resendBtn.disabled) return;
    const endpoint = type === 'signup' ? '/api/auth/resend-verification' : '/api/auth/resend-login-code';
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID }, body: JSON.stringify({ pendingToken: state.authModal.pendingToken }) });
      const data = await res.json();
      if (!res.ok) { toast(data.error || 'Could not resend', 'error'); return; }
      state.authModal.pendingToken = data.pendingToken;
      saveAuthModalState({ form: 'verify', type, pendingToken: state.authModal.pendingToken });
      attachCountdown(resendBtn, 60); toast('Code resent', 'success');
    } catch { toast('Network error', 'error'); }
  };
  $('verifySubmit').onclick = async () => {
    const code = codeInput.value.trim();
    if (code.length !== 6) { toast('Enter the 6-digit code', 'error'); return; }
    const btn = $('verifySubmit'); setBtnLoading(btn, 'Verifying…');
    const endpoint = type === 'signup' ? '/api/auth/confirm-signup' : '/api/auth/verify-login';
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID }, body: JSON.stringify({ pendingToken: state.authModal.pendingToken, code }) });
      const data = await res.json();
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Invalid code', 'error'); return; }
      if (data.requires2fa) { render2FALoginForm(data.twofaToken); return; }
      await handleLoginSuccess(data);
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

async function handleLoginSuccess(data) {
  state.chats = []; state.activeChatId = null; state.messages = []; state.attachments = [];
  state._selectedFiles.clear(); state._multiSelectMode = false;
  state._selectedChats.clear(); state._chatMultiSelectMode = false;
  state.messageVersions = {};
  state.token = data.accessToken;
  state.user = data.user;
  state._loginAt = Date.now();
  localStorage.setItem('deeprwa_token', data.accessToken);
  clearAuthModalState();
  authModal.classList.add('hidden');
  renderFilePreviews(); renderWelcome(); renderUser();
  await loadConversations();
  toast('Logged in', 'success');
}

function render2FALoginForm(twofaToken) {
  saveAuthModalState({ form: '2fa', twofaToken });
  authModalBody.innerHTML = `
    <h3>Two-factor authentication</h3>
    <p class="modal-sub">Enter the 6-digit code from your authenticator app.</p>
    <input type="text" id="faCode" placeholder="000000" maxlength="6" class="modal-input code-input" inputmode="numeric" autocomplete="one-time-code" />
    <button class="btn-primary" id="faSubmit">Verify</button>`;
  refreshIcons();
  $('faSubmit').onclick = async () => {
    const code = $('faCode').value.trim();
    const btn = $('faSubmit'); setBtnLoading(btn, 'Verifying…');
    try {
      const res = await fetch('/api/auth/verify-2fa', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID }, body: JSON.stringify({ twofaToken, code }) });
      const data = await res.json();
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Invalid code', 'error'); return; }
      await handleLoginSuccess(data);
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function renderForgotStep1() {
  saveAuthModalState({ form: 'forgot-step1' });
  authModalBody.innerHTML = `
    <h3>Reset your password</h3>
    <p class="modal-sub">Enter the email registered to your account.</p>
    <input type="email" id="fpEmail" placeholder="Email" class="modal-input" autocomplete="email" />
    <button class="btn-primary" id="fpSubmit">Send code</button>
    <button class="link-btn" id="fpBack">Back to login</button>`;
  refreshIcons();
  $('fpBack').onclick = (e) => { e.preventDefault(); renderLoginForm(); };
  $('fpSubmit').onclick = async () => {
    const email = $('fpEmail').value.trim();
    if (!email) { toast('Enter your email', 'error'); return; }
    const btn = $('fpSubmit'); setBtnLoading(btn, 'Sending code…');
    try {
      const res = await fetch('/api/auth/forgot-password-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      const data = await res.json();
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Failed', 'error'); return; }
      state.authModal.forgot.email = email; state.authModal.forgot.pendingToken = data.pendingToken;
      renderForgotStep2();
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function renderForgotStep2() {
  saveAuthModalState({ form: 'forgot-step2', email: state.authModal.forgot.email, pendingToken: state.authModal.forgot.pendingToken });
  authModalBody.innerHTML = `
    <h3>Enter verification code</h3>
    <p class="modal-sub">We sent a 6-digit code to ${escapeHtml(state.authModal.forgot.email)}</p>
    <input type="text" id="fpCode" placeholder="000000" maxlength="6" class="modal-input code-input" inputmode="numeric" autocomplete="one-time-code" />
    <button class="btn-primary" id="fpVerify">Verify code</button>
    <button class="link-btn" id="fpResend">Resend code</button>`;
  refreshIcons();
  const resendBtn = $('fpResend'); attachCountdown(resendBtn, 60);
  resendBtn.onclick = async () => {
    if (resendBtn.disabled) return;
    try {
      const res = await fetch('/api/auth/resend-forgot-password-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pendingToken: state.authModal.forgot.pendingToken }) });
      const data = await res.json();
      if (!res.ok) { toast(data.error || 'Failed', 'error'); return; }
      state.authModal.forgot.pendingToken = data.pendingToken;
      saveAuthModalState({ form: 'forgot-step2', email: state.authModal.forgot.email, pendingToken: state.authModal.forgot.pendingToken });
      attachCountdown(resendBtn, 60); toast('Code resent', 'success');
    } catch { toast('Network error', 'error'); }
  };
  $('fpVerify').onclick = async () => {
    const code = $('fpCode').value.trim();
    if (code.length !== 6) { toast('Enter the 6-digit code', 'error'); return; }
    const btn = $('fpVerify'); setBtnLoading(btn, 'Verifying code…');
    try {
      const res = await fetch('/api/auth/forgot-password-verify-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pendingToken: state.authModal.forgot.pendingToken, code }) });
      const data = await res.json();
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Invalid code', 'error'); return; }
      state.authModal.forgot.grantedToken = data.grantedToken;
      renderForgotStep3();
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function renderForgotStep3() {
  saveAuthModalState({ form: 'forgot-step3', grantedToken: state.authModal.forgot.grantedToken, email: state.authModal.forgot.email });
  // The hidden username field lets phone/browser password managers save the
  // NEW password for this email (otherwise they keep auto-filling the old one).
  authModalBody.innerHTML = `
    <h3>Set new password</h3>
    <p class="modal-sub">Choose a new password different from your current one.</p>
    <input type="email" name="username" autocomplete="username" value="${escapeHtml(state.authModal.forgot.email || '')}" readonly hidden />
    ${passwordFieldHTML('fpNew', 'New password (min 8, letters + numbers)', 'new-password')}
    ${passwordFieldHTML('fpConfirm', 'Confirm new password', 'new-password')}
    <button class="btn-primary" id="fpReset">Reset password</button>`;
  refreshIcons(); attachPasswordToggles(authModalBody);
  $('fpReset').onclick = async () => {
    const newPassword = $('fpNew').value;
    const confirm = $('fpConfirm').value;
    if (newPassword.length < 8) { toast('Password must be at least 8 characters', 'error'); return; }
    if (!/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) { toast('Password must contain letters and numbers', 'error'); return; }
    if (newPassword !== confirm) { toast('Passwords do not match', 'error'); return; }
    const btn = $('fpReset'); setBtnLoading(btn, 'Resetting password…');
    try {
      const res = await fetch('/api/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID }, body: JSON.stringify({ grantedToken: state.authModal.forgot.grantedToken, newPassword }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { resetBtn(btn); toast(data.error || 'Failed', 'error'); return; }
      // Tell the browser's password manager about the new password.
      try {
        if (window.PasswordCredential && navigator.credentials && data.email) {
          await navigator.credentials.store(new PasswordCredential({ id: data.email, password: newPassword }));
        }
      } catch {}
      state.authModal.forgot = { email: null, pendingToken: null, grantedToken: null };
      if (data.accessToken) {
        await handleLoginSuccess(data);
        toast('Password reset — you are logged in.', 'success');
        return;
      }
      toast('Password reset. Log in with your new password.', 'success');
      renderLoginForm(data.email || '');
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function restoreAuthModalState() {
  const saved = loadAuthModalState();
  if (!saved || !saved.form) return;
  try {
    if (saved.form === 'login') { authModal.classList.remove('hidden'); authModal.dataset.mode = 'login'; renderLoginForm(); }
    else if (saved.form === 'signup') { authModal.classList.remove('hidden'); authModal.dataset.mode = 'signup'; renderSignupForm(); }
    else if (saved.form === 'verify') { state.authModal.pendingToken = saved.pendingToken; authModal.classList.remove('hidden'); authModal.dataset.mode = saved.type; renderVerifyCodeForm(saved.type); }
    else if (saved.form === '2fa') { authModal.classList.remove('hidden'); render2FALoginForm(saved.twofaToken); }
    else if (saved.form === 'forgot-step1') { authModal.classList.remove('hidden'); renderForgotStep1(); }
    else if (saved.form === 'forgot-step2') { state.authModal.forgot.email = saved.email; state.authModal.forgot.pendingToken = saved.pendingToken; authModal.classList.remove('hidden'); renderForgotStep2(); }
    else if (saved.form === 'forgot-step3') { state.authModal.forgot.grantedToken = saved.grantedToken; state.authModal.forgot.email = saved.email || null; authModal.classList.remove('hidden'); renderForgotStep3(); }
    else if (saved.form === 'action-verify') {
      if (!state.user) { clearAuthModalState(); return; }
      state._pendingAction = saved.pendingAction;
      settingsModal.classList.remove('hidden');
      settingsSidebar.querySelectorAll('.settings-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'account'));
      renderActionVerify(saved.action, saved.targetEmail);
    } else clearAuthModalState();
  } catch (e) { console.warn('restoreAuthModalState failed:', e); clearAuthModalState(); }
}

// ============ PROFILE MODAL ============
function openProfileModal() {
  if (!state.user) return;
  const u = state.user;
  const initial = (u.email || 'U')[0].toUpperCase();
  profileModalBody.innerHTML = `
    <div class="profile-header">
      <div class="profile-avatar">${escapeHtml(initial)}</div>
      <h3>${escapeHtml(u.display_name || u.email || 'Your profile')}</h3>
      <p class="modal-sub">${escapeHtml(u.email || '')}</p>
    </div>
    <div class="settings-section"><h4>Member since</h4><p>${formatDate(u.created_at) || 'Recently'}</p></div>
    <div class="settings-divider"></div>
    <div class="settings-section"><h4>Two-factor authentication</h4>
      <p><span class="status-badge ${u.totp_enabled ? 'on' : 'off'}">${u.totp_enabled ? 'Enabled' : 'Disabled'}</span></p>
    </div>
    <div class="settings-divider"></div>
    <div class="settings-section"><h4>Account ID</h4>
      <p style="font-family: ui-monospace, monospace; font-size: 0.75rem; word-break: break-all;">${escapeHtml(u.id || '')}</p>
    </div>`;
  profileModal.classList.remove('hidden');
  refreshIcons();
}
profileModalClose.addEventListener('click', () => profileModal.classList.add('hidden'));
profileModal.addEventListener('click', (e) => { if (e.target === profileModal) profileModal.classList.add('hidden'); });

// ============ SETTINGS MODAL ============
function openSettingsModal(tab = 'account') {
  if (!state.user) return;
  settingsModal.classList.remove('hidden');
  settingsSidebar.querySelectorAll('.settings-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  renderSettingsTab(tab);
}
settingsModalClose.addEventListener('click', () => { settingsModal.classList.add('hidden'); clearAuthModalState(); });
settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) { settingsModal.classList.add('hidden'); clearAuthModalState(); } });
settingsSidebar.addEventListener('click', (e) => {
  const tab = e.target.closest('.settings-tab'); if (!tab) return;
  settingsSidebar.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  renderSettingsTab(tab.dataset.tab);
});
function renderSettingsTab(tab) {
  clearAuthModalState();
  if (tab === 'account') renderAccountTab();
  else if (tab === 'security') renderSecurityTab();
  else if (tab === 'sessions') renderSessionsTab();
  refreshIcons();
}

function renderAccountTab() {
  settingsContent.innerHTML = `
    <h3>Account</h3>
    <p class="modal-sub">Manage your email, password, and account.</p>
    <div class="settings-section">
      <h4>Change email</h4>
      <p>Current: <strong>${escapeHtml(state.user.email || '')}</strong></p>
      <button class="btn-secondary" id="changeEmailBtn">Change email</button>
      <div id="changeEmailArea" class="hidden" style="margin-top:1rem;">
        <input type="email" id="newEmailInput" class="modal-input" placeholder="New email address" autocomplete="email" />
        <button class="btn-primary" id="sendEmailCodeBtn" style="width:auto;padding:0.55rem 1rem;">Send code</button>
      </div>
    </div>
    <div class="settings-divider"></div>
    <div class="settings-section">
      <h4>Change password</h4>
      <p>Update your account password.</p>
      <button class="btn-secondary" id="changePwBtn">Change password</button>
      <div id="changePwArea" class="hidden" style="margin-top:1rem;">
        ${passwordFieldHTML('currentPw', 'Current password')}
        ${passwordFieldHTML('newPw', 'New password (min 8, letters + numbers)', 'new-password')}
        ${passwordFieldHTML('confirmPw', 'Confirm new password', 'new-password')}
        <button class="btn-primary" id="sendPwCodeBtn" style="width:auto;padding:0.55rem 1rem;">Send code</button>
      </div>
    </div>
    <div class="settings-divider"></div>
    <div class="settings-section danger-zone">
      <h4>Danger zone</h4>
      <p>Permanently delete your account and all associated data. This action cannot be undone.</p>
      <button class="btn-danger" id="deleteAccBtn">Delete account</button>
    </div>`;
  refreshIcons(); attachPasswordToggles(settingsContent);

  $('changeEmailBtn').onclick = () => { $('changeEmailArea').classList.toggle('hidden'); };
  $('sendEmailCodeBtn').onclick = async () => {
    const newEmail = $('newEmailInput')?.value.trim();
    const btn = $('sendEmailCodeBtn');
    if (!newEmail) { toast('Enter new email', 'error'); return; }
    setBtnLoading(btn, 'Verifying email…');
    await new Promise(r => setTimeout(r, 250));
    const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!EMAIL_RE.test(newEmail)) { resetBtn(btn); toast('Invalid email format', 'error'); return; }
    if (newEmail.toLowerCase() === (state.user.email || '').toLowerCase()) { resetBtn(btn); toast('New email must be different from your current one', 'error'); return; }
    setBtnLoading(btn, 'Sending code…');
    sendActionCode('change-email', { newEmail });
  };

  $('changePwBtn').onclick = () => { $('changePwArea').classList.toggle('hidden'); };
  $('sendPwCodeBtn').onclick = async () => {
    const current = $('currentPw').value, newPw = $('newPw').value, confirm = $('confirmPw').value;
    const btn = $('sendPwCodeBtn');
    setBtnLoading(btn, 'Checking fields…');
    await new Promise(r => setTimeout(r, 200));
    if (!current || !newPw || !confirm) { resetBtn(btn); toast('Fill all password fields', 'error'); return; }
    if (newPw.length < 8) { resetBtn(btn); toast('Password must be at least 8 characters', 'error'); return; }
    if (newPw !== confirm) { resetBtn(btn); toast('Passwords do not match', 'error'); return; }
    if (current === newPw) { resetBtn(btn); toast('New password must be different', 'error'); return; }
    setBtnLoading(btn, 'Verifying current password…');
    try {
      const res = await fetch('/api/auth/verify-current-password', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ password: current }) });
      if (!res.ok) { resetBtn(btn); toast('Current password is incorrect', 'error'); return; }
      state._pendingPw = { current, newPw };
      setBtnLoading(btn, 'Sending code…');
      sendActionCode('change-password');
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };

  $('deleteAccBtn').onclick = () => confirmAction({
    title: 'Delete your account?',
    text: 'This will permanently delete your account, chats, and files.',
    confirmLabel: 'Delete account',
    onConfirm: () => {
      const btn = $('deleteAccBtn');
      if (btn) setBtnLoading(btn, 'Sending code…');
      sendActionCode('delete-account');
    }
  });
}

async function sendActionCode(action, extra = {}) {
  try {
    const res = await fetch('/api/auth/send-action-code', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
    const data = await res.json();
    if (!res.ok) { toast(data.error || 'Failed', 'error'); return; }
    state._pendingAction = { action, token: data.pendingToken, targetEmail: data.targetEmail };
    renderActionVerify(action, data.targetEmail);
  } catch { toast('Network error', 'error'); }
}

function renderActionVerify(action, targetEmail) {
  saveAuthModalState({ form: 'action-verify', action, targetEmail, pendingAction: state._pendingAction });
  const headline = action === 'change-email' ? 'Verify new email' : action === 'change-password' ? 'Verify password change' : 'Verify account deletion';
  const verifyLabel = action === 'change-email' ? 'Verify & change email' : action === 'change-password' ? 'Verify & change password' : 'Verify & delete';
  const workingLabel = action === 'change-email' ? 'Changing email…' : action === 'change-password' ? 'Changing password…' : 'Deleting account…';
  settingsContent.innerHTML = `
    <h3>${headline}</h3>
    <p class="modal-sub">We sent a 6-digit code to <strong>${escapeHtml(targetEmail || '')}</strong></p>
    <input type="text" id="actCode" placeholder="000000" maxlength="6" class="modal-input code-input" inputmode="numeric" autocomplete="one-time-code" />
    <button class="btn-primary" id="actVerify">${verifyLabel}</button>
    <button class="link-btn" id="actResend">Resend code</button>
    <button class="link-btn" id="actBack">Back</button>`;
  refreshIcons();
  const resendBtn = $('actResend'); attachCountdown(resendBtn, 60);
  resendBtn.onclick = async () => {
    if (resendBtn.disabled) return;
    try {
      const res = await fetch('/api/auth/resend-action-code', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pendingToken: state._pendingAction.token }) });
      const data = await res.json();
      if (!res.ok) { toast(data.error || 'Failed', 'error'); return; }
      state._pendingAction.token = data.pendingToken;
      saveAuthModalState({ form: 'action-verify', action, targetEmail, pendingAction: state._pendingAction });
      attachCountdown(resendBtn, 60); toast('Code resent', 'success');
    } catch { toast('Network error', 'error'); }
  };
  $('actBack').onclick = () => renderSettingsTab('account');
  $('actVerify').onclick = async () => {
    const code = $('actCode').value.trim();
    if (code.length !== 6) { toast('Enter 6-digit code', 'error'); return; }
    const btn = $('actVerify');
    setBtnLoading(btn, 'Verifying code…');
    try {
      const vres = await fetch('/api/auth/verify-action-code', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pendingToken: state._pendingAction.token, code, action }) });
      const vdata = await vres.json();
      if (!vres.ok) { resetBtn(btn); toast(vdata.error || 'Invalid code', 'error'); return; }
      setBtnLoading(btn, workingLabel);
      if (action === 'change-email') {
        const r = await fetch('/api/auth/change-email', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ grantedToken: vdata.grantedToken }) });
        const d = await r.json();
        if (!r.ok) { resetBtn(btn); toast(d.error || 'Failed', 'error'); return; }
        state.user.email = d.newEmail;
        toast('Email changed to ' + d.newEmail, 'success');
        clearAuthModalState();
        renderUser(); renderAccountTab();
      } else if (action === 'change-password') {
        const pw = state._pendingPw || {};
        const r = await fetch('/api/auth/change-password', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ grantedToken: vdata.grantedToken, currentPassword: pw.current, newPassword: pw.newPw }) });
        const d = await r.json();
        if (!r.ok) { resetBtn(btn); toast(d.error || 'Failed', 'error'); return; }
        state._pendingPw = null;
        toast('Password changed', 'success');
        clearAuthModalState();
        renderAccountTab();
      } else if (action === 'delete-account') {
        const r = await fetch('/api/auth/account', { method: 'DELETE', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ grantedToken: vdata.grantedToken }) });
        const d = await r.json();
        if (!r.ok) { resetBtn(btn); toast(d.error || 'Failed', 'error'); return; }
        settingsModal.classList.add('hidden');
        await forceSignOut('Account deleted');
      }
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

function renderSecurityTab() {
  const enabled = state.user.totp_enabled;
  settingsContent.innerHTML = `
    <h3>Security</h3>
    <p class="modal-sub">Two-factor authentication adds an extra layer of security.</p>
    <div class="settings-section">
      <h4>Authenticator app</h4>
      <p>Status: <span class="status-badge ${enabled ? 'on' : 'off'}">${enabled ? 'Enabled' : 'Disabled'}</span></p>
      ${enabled ? `<button class="btn-danger" id="disable2faBtn">Disable 2FA</button>` : `<button class="btn-primary" id="enable2faBtn" style="width:auto;padding:0.55rem 1rem;">Enable 2FA</button>`}
    </div>`;
  refreshIcons();
  if (enabled) $('disable2faBtn').onclick = () => disable2FA();
  else $('enable2faBtn').onclick = () => setup2FA();
}

async function setup2FA() {
  settingsContent.innerHTML = `<h3>Setting up 2FA…</h3><p class="modal-sub">Generating secure key.</p>`;
  try {
    const res = await fetch('/api/auth/2fa/setup', { method: 'POST', headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) { toast(data.error || 'Failed', 'error'); renderSecurityTab(); return; }
    settingsContent.innerHTML = `
      <h3>Enable 2FA</h3>
      <p class="modal-sub">Scan this QR code with your authenticator app.</p>
      <div class="qr-wrap"><img src="${data.qrDataUrl}" alt="QR code" /></div>
      <p style="font-size:0.83rem;color:var(--text-muted);margin-bottom:0.5rem;">Or enter this key manually:</p>
      <div class="secret-box"><code>${escapeHtml(data.secret)}</code><button class="btn-secondary" id="copySecret" style="padding:0.4rem 0.7rem;font-size:0.8rem;">Copy</button></div>
      <div style="margin-top:1rem;">
        <input type="text" id="faSetupCode" placeholder="Enter 6-digit code from app" maxlength="6" class="modal-input code-input" inputmode="numeric" autocomplete="one-time-code" />
        <button class="btn-primary" id="confirm2faBtn">Verify & enable</button>
      </div>
      <button class="link-btn" id="cancel2fa">Cancel</button>`;
    refreshIcons();
    $('copySecret').onclick = async () => { try { await navigator.clipboard.writeText(data.secret); toast('Secret copied', 'success', 2000); } catch {} };
    $('cancel2fa').onclick = () => renderSecurityTab();
    $('confirm2faBtn').onclick = async () => {
      const code = $('faSetupCode').value.trim();
      if (code.length !== 6) { toast('Enter the 6-digit code', 'error'); return; }
      const btn = $('confirm2faBtn');
      setBtnLoading(btn, 'Verifying code…');
      await new Promise(r => setTimeout(r, 200));
      setBtnLoading(btn, 'Enabling 2FA…');
      try {
        const r = await fetch('/api/auth/2fa/enable', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
        const d = await r.json();
        if (!r.ok) { resetBtn(btn); toast(d.error || 'Invalid code', 'error'); return; }
        state.user.totp_enabled = true;
        toast('2FA enabled', 'success');
        renderSecurityTab();
      } catch { resetBtn(btn); toast('Network error', 'error'); }
    };
  } catch { toast('Network error', 'error'); renderSecurityTab(); }
}

async function disable2FA() {
  settingsContent.innerHTML = `
    <h3>Disable 2FA</h3>
    <p class="modal-sub">Enter the 6-digit code from your authenticator app to confirm.</p>
    <input type="text" id="faDisableCode" placeholder="000000" maxlength="6" class="modal-input code-input" inputmode="numeric" autocomplete="one-time-code" />
    <button class="btn-danger" id="confirmDisableBtn">Disable 2FA</button>
    <button class="link-btn" id="cancelDisable">Cancel</button>`;
  refreshIcons();
  $('cancelDisable').onclick = () => renderSecurityTab();
  $('confirmDisableBtn').onclick = async () => {
    const code = $('faDisableCode').value.trim();
    if (code.length !== 6) { toast('Enter the 6-digit code', 'error'); return; }
    const btn = $('confirmDisableBtn');
    setBtnLoading(btn, 'Verifying code…');
    await new Promise(r => setTimeout(r, 200));
    setBtnLoading(btn, 'Disabling 2FA…');
    try {
      const r = await fetch('/api/auth/2fa/disable', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const d = await r.json();
      if (!r.ok) { resetBtn(btn); toast(d.error || 'Invalid code', 'error'); return; }
      state.user.totp_enabled = false;
      toast('2FA disabled', 'success');
      renderSecurityTab();
    } catch { resetBtn(btn); toast('Network error', 'error'); }
  };
}

async function renderSessionsTab() {
  settingsContent.innerHTML = `<h3>Sessions</h3><p class="modal-sub">Loading…</p>`;
  try {
    const res = await fetch('/api/auth/sessions', { headers: authHeaders() });
    const data = await res.json();
    const sessions = data.sessions || [];
    const current = sessions.find(s => s.current);
    const others = sessions.filter(s => !s.current);
    settingsContent.innerHTML = `
      <h3>Sessions</h3>
      <p class="modal-sub">Devices currently signed in to your account.</p>
      ${current ? `<div class="settings-section"><h4>This device (current)</h4>
        <div class="session-item session-current"><div class="session-info">
          <div class="session-device">${escapeHtml(current.device || 'Current device')}</div>
          <div class="session-meta">${escapeHtml(current.ip || '')} · Active ${timeAgo(current.last_active)}</div>
        </div></div></div>` : ''}
      <div class="settings-divider"></div>
      <div class="settings-section">
        <h4>Other sessions (${others.length})</h4>
        ${others.length === 0 ? `<p>No other active sessions.</p>`
          : others.map(s => `<div class="session-item"><div class="session-info">
              <div class="session-device">${escapeHtml(s.device || 'Unknown device')}</div>
              <div class="session-meta">${escapeHtml(s.ip || '')} · Active ${timeAgo(s.last_active)}</div>
            </div><button class="btn-secondary" data-logout-session="${s.id}" style="padding:0.4rem 0.7rem;font-size:0.8rem;">Log out</button></div>`).join('')}
        ${others.length > 0 ? `<button class="btn-danger" id="logoutAllBtn" style="width:auto;padding:0.55rem 1rem;margin-top:0.5rem;">Log out all other sessions</button>` : ''}
      </div>`;
    refreshIcons();
    settingsContent.querySelectorAll('[data-logout-session]').forEach(btn => {
      btn.onclick = () => confirmAction({
        title: 'Log out this session?', text: 'That device will need to log in again.', confirmLabel: 'Log out',
        onConfirm: async () => {
          const orig = btn.textContent;
          btn.disabled = true; btn.textContent = 'Logging out…';
          try {
            await fetch(`/api/auth/sessions/${btn.dataset.logoutSession}`, { method: 'DELETE', headers: authHeaders() });
            toast('Session logged out', 'success');
            renderSessionsTab();
          } catch { btn.disabled = false; btn.textContent = orig; toast('Failed', 'error'); }
        }
      });
    });
    const allBtn = $('logoutAllBtn');
    if (allBtn) allBtn.onclick = () => confirmAction({
      title: 'Log out all other sessions?', text: 'All devices except this one will be signed out.', confirmLabel: 'Log out all',
      onConfirm: async () => {
        const orig = allBtn.textContent;
        allBtn.disabled = true; allBtn.textContent = 'Logging out all…';
        try {
          await fetch('/api/auth/sessions-all-others', { method: 'DELETE', headers: authHeaders() });
          toast('All other sessions logged out', 'success');
          renderSessionsTab();
        } catch { allBtn.disabled = false; allBtn.textContent = orig; toast('Failed', 'error'); }
      }
    });
  } catch { settingsContent.innerHTML = `<h3>Sessions</h3><p class="modal-sub">Could not load sessions.</p>`; }
}

function confirmLogout() {
  confirmAction({
    title: 'Log out?', text: 'You will need to log in again to access your chats.', confirmLabel: 'Log out', danger: true,
    onConfirm: async () => {
      try { await fetch('/api/auth/sessions-current', { method: 'DELETE', headers: authHeaders() }); } catch {}
      if (VoiceSession.active) VoiceSession.exit();
      state.token = null; state.user = null; state.chats = []; state.activeChatId = null; state.messages = [];
      state.messageVersions = {};
      state._selectedChats.clear(); state._chatMultiSelectMode = false;
      clearAuthModalState();
      localStorage.removeItem('deeprwa_token');
      renderUser(); renderChatList(); renderWelcome(); settingsModal.classList.add('hidden');
      toast('Logged out', 'info');
    }
  });
}

async function shareChat(chatId) {
  const chat = state.chats.find(c => c.id === chatId); if (!chat) return;
  let msgs = chat.messages || [];
  if ((!msgs || !msgs.length) && state.user && !isLocalId(chatId)) {
    try {
      const res = await fetch(`/api/conversations/${chatId}/messages`, { headers: authHeaders() });
      const d = await res.json();
      msgs = (d.messages || []).map(m => ({ id: m.id, role: m.role, content: m.content, files: m.files || [] }));
      (d.messages || []).forEach(m => {
        if (m.role === 'user' && m.versions && m.versions.length > 0) {
          state.messageVersions[m.id] = { versions: m.versions, files: m.version_files || [], aiReplies: m.ai_replies || [], aiFiles: m.ai_files || [], currentIndex: m.current_version_index || 0 };
        }
      });
    } catch {}
  }
  if (!msgs.length) { toast('Nothing to share yet', 'error'); return; }
  await postShare(msgs, { includeVersions: true });
}

async function shareSingleMessage(idx) {
  const msg = state.messages[idx]; if (!msg) return;
  let userMsg = null, assistantMsg = null;
  if (msg.role === 'assistant') {
    assistantMsg = msg;
    const prev = state.messages[idx - 1];
    if (prev && prev.role === 'user') userMsg = prev;
  } else if (msg.role === 'user') {
    userMsg = msg;
    const next = state.messages[idx + 1];
    if (next && next.role === 'assistant') assistantMsg = next;
  }
  const msgs = [];
  let currentUserContent = userMsg?.content || '';
  let currentUserFiles = userMsg?.files || [];
  let currentAiContent = assistantMsg?.content || '';
  let currentAiFiles = assistantMsg?.files || [];
  if (userMsg && userMsg.id && state.messageVersions[userMsg.id]) {
    const v = state.messageVersions[userMsg.id];
    const i = Math.max(0, Math.min(v.currentIndex || 0, v.versions.length - 1));
    currentUserContent = v.versions[i] ?? currentUserContent;
    currentUserFiles = v.files[i] ?? currentUserFiles;
    currentAiContent = v.aiReplies[i] ?? currentAiContent;
    currentAiFiles = v.aiFiles[i] ?? currentAiFiles;
  }
  if (userMsg) msgs.push({ role: 'user', content: currentUserContent, files: currentUserFiles });
  if (assistantMsg) msgs.push({ role: 'assistant', content: currentAiContent, files: currentAiFiles });
  if (!msgs.length) { toast('Nothing to share', 'error'); return; }
  await postShare(msgs, { includeVersions: false });
}

async function postShare(msgs, opts = {}) {
  const includeVersions = opts.includeVersions === true;
  const enriched = msgs.map(m => {
    const out = { role: m.role, content: m.content, files: m.files || [] };
    if (includeVersions && m.id && state.messageVersions[m.id]) {
      const v = state.messageVersions[m.id];
      out.versions = v.versions || [];
      out.versionFiles = v.files || [];
      out.aiReplies = v.aiReplies || [];
      out.aiFiles = v.aiFiles || [];
      out.currentVersionIndex = v.currentIndex || 0;
    }
    return out;
  }).filter(m => (m.content && m.content.trim()) || (m.files && m.files.length));
  const payloadStr = JSON.stringify({ messages: enriched });
  if (payloadStr.length > 25 * 1024 * 1024) { toast('Share is too large. Try removing some files.', 'error'); return; }
  try {
    const res = await fetch('/api/share/guest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payloadStr });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    showShareModal(data.url);
    toast(includeVersions ? 'Chat share created — versions included.' : 'Message share created.', 'success');
  } catch { toast('Could not create share link', 'error'); }
}

function showShareModal(url) { shareLinkInput.value = url; shareModal.classList.remove('hidden'); }
shareModalClose.addEventListener('click', () => shareModal.classList.add('hidden'));
shareModal.addEventListener('click', (e) => { if (e.target === shareModal) shareModal.classList.add('hidden'); });
copyShareLink.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(shareLinkInput.value); } catch {}
  copyShareLink.textContent = 'Copied!';
  toast('Link copied', 'success', 2000);
  setTimeout(() => copyShareLink.textContent = 'Copy', 1500);
});

function closeAllModals() {
  authModal.classList.add('hidden');
  profileModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  shareModal.classList.add('hidden');
  renameModal.classList.add('hidden');
  confirmModal.classList.add('hidden');
  fileViewModal.classList.add('hidden');
  accountDropdown.classList.add('hidden');
  clearAuthModalState();
}

// ============ DIAGNOSTIC PANEL ============
function renderDiagnosticPanel() {
  const ua = navigator.userAgent || 'unknown';
  const md = navigator.mediaDevices;
  const hasGetUserMedia = typeof md?.getUserMedia === 'function';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const hasSR = typeof SR === 'function';
  const hasSynth = typeof window.SpeechSynthesisUtterance === 'function';
  const hasAudioCtx = !!(window.AudioContext || window.webkitAudioContext);
  const hasMediaRec = typeof window.MediaRecorder === 'function';
  const hasServiceWorker = 'serviceWorker' in navigator;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const isInApp = /FBAN|FBAV|Instagram|Twitter|Line\/|WhatsApp|MicroMessenger|GSA|TikTok|Snapchat/i.test(ua);

  const deviceType = /Android/i.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
    : /Windows/i.test(ua) ? 'Windows'
    : /Mac/i.test(ua) ? 'macOS'
    : /Linux/i.test(ua) ? 'Linux'
    : 'unknown';

  const browser = /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
    : /Chrome\//i.test(ua) && !/Edg/i.test(ua) ? 'Chrome'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /Safari\//i.test(ua) ? 'Safari'
    : 'unknown';

  const rows = [
    ['Device type', deviceType],
    ['Browser (UA)', browser],
    ['Mobile device (our check)', isMobileDevice() ? 'yes' : 'no'],
    ['Detected OS / browser', `${PLATFORM.os} / ${PLATFORM.browser}`],
    ['Voice engine in use', preferredVoiceEngine() === 'webspeech' ? 'Browser speech (live captions)' : 'Server transcription (record → Whisper)'],
    ['One-tap install available', _deferredInstallPrompt ? '✓ yes' : 'no (manual steps shown)'],
    ['In-app browser?', isInApp ? '⚠ YES (blocks mic access)' : 'no'],
    ['Page URL', location.href],
    ['Protocol', location.protocol],
    ['Secure context (HTTPS)', window.isSecureContext ? '✓ yes' : '✗ no'],
    ['Standalone (PWA)', isStandalone ? 'yes' : 'no'],
    ['', ''],
    ['navigator.mediaDevices', md ? '✓ object' : '✗ undefined'],
    ['mediaDevices.getUserMedia', hasGetUserMedia ? '✓ function' : '✗ missing'],
    ['MediaRecorder', hasMediaRec ? '✓ yes' : '✗ no'],
    ['AudioContext', hasAudioCtx ? '✓ yes' : '✗ no'],
    ['SpeechRecognition (Web Speech)', hasSR ? '✓ yes' : '✗ missing'],
    ['SpeechSynthesis (TTS)', hasSynth ? '✓ yes' : '✗ missing'],
    ['Service Worker', hasServiceWorker ? 'yes' : 'no'],
    ['', ''],
    ['Expected voice button', (window.isSecureContext && md && hasGetUserMedia) ? '✓ should appear' : '⚠ restricted'],
    ['', ''],
    ['Full user agent', ua]
  ];

  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 99999;
    background: #000; color: #e6e8eb;
    font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 16px; padding-top: calc(16px + env(safe-area-inset-top,0px));
    padding-bottom: calc(16px + env(safe-area-inset-bottom,0px));
    overflow-y: auto; -webkit-overflow-scrolling: touch;
  `;

  const close = document.createElement('button');
  close.textContent = '✕ close';
  close.style.cssText = `
    position: sticky; top: 0; float: right;
    background: #2a2a2a; color: #fff; border: 1px solid #444;
    border-radius: 6px; padding: 6px 12px; font-size: 13px;
    cursor: pointer; margin-left: 8px; margin-bottom: 12px;
  `;
  close.addEventListener('click', () => overlay.remove());

  const title = document.createElement('h2');
  title.textContent = 'DeepRWA — Device diagnostics';
  title.style.cssText = 'font-family: -apple-system, system-ui, sans-serif; font-size: 18px; margin: 0 0 4px 0; color: #fff;';

  const sub = document.createElement('p');
  sub.textContent = 'Screenshot this and share to help diagnose voice button issues.';
  sub.style.cssText = 'color: #8b9199; font-size: 12px; margin: 0 0 16px 0; font-family: system-ui, sans-serif;';

  const table = document.createElement('table');
  table.style.cssText = 'width: 100%; border-collapse: collapse;';
  rows.forEach(([k, v]) => {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td');
    td1.textContent = k;
    td1.style.cssText = 'padding: 6px 8px 6px 0; vertical-align: top; color: #8b9199; white-space: nowrap;';
    const td2 = document.createElement('td');
    td2.textContent = v;
    td2.style.cssText = 'padding: 6px 0; word-break: break-all; color: #e6e8eb;';
    if (/^⚠/.test(v)) td2.style.color = '#fad201';
    if (/^✗/.test(v)) td2.style.color = '#ef5350';
    if (/^✓/.test(v)) td2.style.color = '#4caf50';
    tr.appendChild(td1); tr.appendChild(td2);
    table.appendChild(tr);
  });

  const copyBtn = document.createElement('button');
  copyBtn.textContent = '📋 Copy report to clipboard';
  copyBtn.style.cssText = `
    margin-top: 16px; padding: 10px 16px;
    background: #3b6ef5; color: #fff; border: none; border-radius: 6px;
    font-size: 14px; font-weight: 600; cursor: pointer;
    width: 100%; min-height: 44px;
  `;
  copyBtn.addEventListener('click', async () => {
    const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = '✓ Copied';
      setTimeout(() => { copyBtn.textContent = '📋 Copy report to clipboard'; }, 2000);
    } catch {
      copyBtn.textContent = 'Copy failed — screenshot instead';
    }
  });

  overlay.appendChild(close);
  overlay.appendChild(title);
  overlay.appendChild(sub);
  overlay.appendChild(table);
  overlay.appendChild(copyBtn);
  document.body.appendChild(overlay);
}

function maybeShowDiagnosticPanel() {
  const params = new URLSearchParams(location.search);
  if (params.has('diag') || params.has('debug')) {
    setTimeout(renderDiagnosticPanel, 300);
  }
}

// ============ INSTALL APP (PWA) — banner + "Get app" ============
// One-tap install exists only where the browser supports it (Chrome, Edge,
// Opera, Samsung Internet… on Android, Windows, macOS, Linux, ChromeOS).
// Everywhere else (iPhone/iPad, Safari on Mac, Firefox) the browser does not
// allow a website to install itself, so we show short, device-specific steps.

// Optional: if you later publish packaged apps (e.g. an Android APK on GitHub
// Releases or a Microsoft Store listing), put the links here and they will
// appear in the "Get app" window automatically. Leave empty to hide.
const APP_DOWNLOADS = {
  android: '',   // e.g. 'https://github.com/mukizacreator/deeprwa/releases/latest'
  windows: '',   // e.g. Microsoft Store link
  other: ''
};

const INSTALL_SNOOZE_KEY = 'deeprwa_install_snooze_until';
const INSTALLED_KEY = 'deeprwa_installed';
const BANNER_VISIBLE_MS = 9000;
let _installBannerEl = null;
let _installBannerShownThisPage = false;
let _bannerHideTimer = null;
let _bannerRemaining = BANNER_VISIBLE_MS;
let _bannerShownAt = 0;

function installSnoozed() {
  try { return Date.now() < (parseInt(localStorage.getItem(INSTALL_SNOOZE_KEY), 10) || 0); } catch { return false; }
}
function snoozeInstall(days) {
  try { localStorage.setItem(INSTALL_SNOOZE_KEY, String(Date.now() + days * 86400000)); } catch {}
}
function markInstalled() {
  try { localStorage.setItem(INSTALLED_KEY, '1'); } catch {}
}
function wasInstalledBefore() {
  try { return localStorage.getItem(INSTALLED_KEY) === '1'; } catch { return false; }
}
function isChromiumInstallCapable() {
  // Browsers that fire `beforeinstallprompt` when the app is installable.
  return !PLATFORM.isIOS && !PLATFORM.isInApp && !PLATFORM.isFirefox && !PLATFORM.isSafari &&
    (PLATFORM.isChrome || PLATFORM.isEdge || PLATFORM.isOpera || PLATFORM.isSamsung);
}

const SHARE_ICON_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-3px"><path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><rect x="4" y="11" width="16" height="10" rx="2"/></svg>';

// Returns install steps for a given platform/browser combination.
function installGuideFor(p) {
  if (p.isInApp) {
    return {
      title: 'Open DeepRWA in your browser first',
      steps: [
        p.isIOS ? 'Tap the <b>•••</b> or <b>Share</b> menu in this app.' : 'Tap the <b>⋮</b> menu at the top-right of this screen.',
        p.isIOS ? 'Choose <b>Open in Safari</b> (or Open in browser).' : 'Choose <b>Open in Chrome</b> (or Open in browser).',
        'Then come back to the <b>Get app</b> button and install.'
      ],
      note: 'Apps like WhatsApp, Instagram and Facebook open links in a mini-browser that cannot install apps or use the microphone.'
    };
  }
  if (p.isIOS) {
    if (p.isSafari) {
      return {
        title: `Install on your ${p.os === 'iPadOS' ? 'iPad' : 'iPhone'}`,
        steps: [
          `Tap the <b>Share</b> button ${SHARE_ICON_SVG} ${p.os === 'iPadOS' ? 'at the top of Safari' : 'at the bottom of Safari'}.`,
          'Scroll down and tap <b>Add to Home Screen</b>.',
          'Keep <b>Open as Web App</b> switched on (if shown), then tap <b>Add</b>.'
        ],
        note: 'Apple does not let websites show a one-tap install button, so it takes these 3 taps. DeepRWA then opens full-screen like a normal app.'
      };
    }
    return {
      title: `Install on your ${p.os === 'iPadOS' ? 'iPad' : 'iPhone'}`,
      steps: [
        `Tap the <b>Share</b> button ${SHARE_ICON_SVG} (in the address bar, or inside the <b>•••</b> menu).`,
        'Tap <b>Add to Home Screen</b>.',
        'Tap <b>Add</b>.'
      ],
      note: `Works in ${p.browser} on iOS 16.4 or newer. On older iOS versions, open this page in <b>Safari</b> to install.`
    };
  }
  if (p.isAndroid) {
    if (p.isSamsung) {
      return {
        title: 'Install on your Samsung / Android phone',
        steps: [
          'Tap the <b>install icon</b> (⬇) in the address bar if you see it — or tap the <b>☰ menu</b> at the bottom-right.',
          'Tap <b>Add page to</b> → <b>Apps screen</b> or <b>Home screen</b>.',
          'Confirm with <b>Add</b> / <b>Install</b>.'
        ]
      };
    }
    if (p.isFirefox) {
      return {
        title: 'Install on your Android phone',
        steps: ['Tap the <b>⋮</b> menu.', 'Tap <b>Add app to Home screen</b> (or <b>Install</b>).', 'Confirm with <b>Add</b>.']
      };
    }
    if (p.isEdge) {
      return {
        title: 'Install on your Android phone',
        steps: ['Tap the <b>☰ / •••</b> menu at the bottom.', 'Tap <b>Add to phone</b> (or <b>Install app</b>).', 'Confirm with <b>Install</b>.']
      };
    }
    if (p.isOpera) {
      return {
        title: 'Install on your Android phone',
        steps: ['Tap the <b>⋮</b> menu.', 'Tap <b>Add to</b> → <b>Home screen</b>.', 'Confirm with <b>Add</b>.']
      };
    }
    return {
      title: 'Install on your Android phone',
      steps: ['Tap the <b>⋮</b> menu at the top-right of Chrome.', 'Tap <b>Install app</b> (or <b>Add to Home screen</b> → <b>Install</b>).', 'Confirm with <b>Install</b>.']
    };
  }
  if (p.isMac && p.isSafari) {
    return {
      title: 'Install on your Mac',
      steps: ['In Safari\'s menu bar, click <b>File</b>.', 'Click <b>Add to Dock…</b>', 'Click <b>Add</b>. DeepRWA appears in your Dock and Launchpad.'],
      note: 'Needs macOS Sonoma (14) / Safari 17 or newer. On older versions, use Chrome or Edge to install.'
    };
  }
  if (p.isFirefox) {
    return {
      title: `Install on ${p.os}`,
      steps: ['Desktop Firefox can\'t install web apps.', 'Open <b>deeprwa.kozow.com</b> in <b>Chrome</b> or <b>Edge</b>.', 'Click the <b>install icon</b> in the address bar.'],
      note: 'You can keep using DeepRWA in Firefox normally — only the app install needs Chrome or Edge.'
    };
  }
  if (p.isEdge) {
    return {
      title: `Install on ${p.os}`,
      steps: ['Click the <b>App available</b> icon in the address bar — or the <b>•••</b> menu.', 'Choose <b>Apps</b> → <b>Install DeepRWA</b>.', 'Click <b>Install</b>. It opens in its own window and can be pinned to the taskbar / Start.']
    };
  }
  return {
    title: `Install on ${p.os}`,
    steps: ['Click the <b>install icon</b> (a monitor with a down-arrow) on the right side of the address bar.', 'Or open the <b>⋮</b> menu → <b>Cast, save and share</b> → <b>Install page as app…</b>', 'Click <b>Install</b>. It opens in its own window and can be pinned to the taskbar / Dock.']
  };
}

const OTHER_DEVICE_GUIDES = [
  { label: 'Android phone or tablet', p: { isAndroid: true, isChrome: true, os: 'Android' } },
  { label: 'iPhone / iPad', p: { isIOS: true, isSafari: true, os: 'iOS', browser: 'Safari' } },
  { label: 'Windows / Linux / ChromeOS (Chrome)', p: { isChrome: true, os: 'your computer' } },
  { label: 'Windows (Microsoft Edge)', p: { isEdge: true, os: 'Windows' } },
  { label: 'Mac (Safari)', p: { isMac: true, isSafari: true, os: 'macOS' } }
];

function renderSteps(guide) {
  return `<ol class="getapp-steps">${guide.steps.map(s => `<li>${s}</li>`).join('')}</ol>${guide.note ? `<p class="getapp-note">${guide.note}</p>` : ''}`;
}

function openGetAppModal() {
  accountDropdown.classList.add('hidden');
  closeSidebar();
  let modal = document.getElementById('getAppModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'getAppModal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<div class="modal modal-getapp"><button class="modal-close" data-getapp-close aria-label="Close"><i data-lucide="x"></i></button><div class="modal-body" id="getAppBody"></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', async (e) => {
      if (e.target === modal || e.target.closest('[data-getapp-close]')) { modal.classList.add('hidden'); return; }
      if (e.target.closest('[data-getapp-install]')) { await triggerNativeInstall(); renderGetAppBody(); return; }
      if (e.target.closest('[data-getapp-share]')) { await shareAppLink(); return; }
    });
  }
  renderGetAppBody();
  modal.classList.remove('hidden');
}

function renderGetAppBody() {
  const body = document.getElementById('getAppBody');
  if (!body) return;
  const standalone = isStandaloneApp();
  const canNative = !!_deferredInstallPrompt;
  const guide = installGuideFor(PLATFORM);
  const downloads = [
    APP_DOWNLOADS.android && `<a class="btn-secondary getapp-dl" href="${APP_DOWNLOADS.android}" target="_blank" rel="noopener"><i data-lucide="smartphone"></i>Android app (APK)</a>`,
    APP_DOWNLOADS.windows && `<a class="btn-secondary getapp-dl" href="${APP_DOWNLOADS.windows}" target="_blank" rel="noopener"><i data-lucide="monitor"></i>Windows app</a>`,
    APP_DOWNLOADS.other && `<a class="btn-secondary getapp-dl" href="${APP_DOWNLOADS.other}" target="_blank" rel="noopener"><i data-lucide="package"></i>Other downloads</a>`
  ].filter(Boolean).join('');

  let main;
  if (standalone) {
    main = `<div class="getapp-installed"><i data-lucide="check-circle"></i><div><b>You're using the DeepRWA app.</b><span>To get it on another device, open <b>deeprwa.kozow.com</b> there, or use the steps below.</span></div></div>`;
  } else if (canNative) {
    main = `<button class="btn-primary getapp-primary" data-getapp-install><i data-lucide="download"></i>Install DeepRWA on this ${PLATFORM.isMobile ? 'phone' : 'computer'}</button>
      <p class="getapp-note">Free · no app store needed · about 1 MB · updates automatically.</p>`;
  } else {
    main = `<div class="getapp-guide"><h4>${guide.title}</h4>${renderSteps(guide)}</div>`;
  }

  const others = OTHER_DEVICE_GUIDES.map(o => {
    const g = installGuideFor({ os: '', browser: '', ...o.p });
    return `<details class="getapp-other"><summary>${o.label}</summary>${renderSteps(g)}</details>`;
  }).join('');

  body.innerHTML = `
    <div class="getapp-head">
      <img src="/av.png" alt="" class="getapp-logo" />
      <div>
        <h3>Get the DeepRWA app</h3>
        <p class="modal-sub">Detected: <b>${escapeHtml(PLATFORM.os)}</b> · ${escapeHtml(PLATFORM.browser)}</p>
      </div>
    </div>
    ${main}
    ${downloads ? `<div class="getapp-downloads">${downloads}</div>` : ''}
    <div class="getapp-section-title">Other devices</div>
    ${others}
    <button class="btn-secondary getapp-share" data-getapp-share><i data-lucide="share-2"></i>Send the link to another device</button>`;
  refreshIcons();
}

async function triggerNativeInstall() {
  if (!_deferredInstallPrompt) { openGetAppModal(); return false; }
  const evt = _deferredInstallPrompt;
  _deferredInstallPrompt = null;
  document.body.classList.remove('can-install');
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    if (choice && choice.outcome === 'accepted') {
      markInstalled();
      hideInstallBanner();
      toast('Installing DeepRWA…', 'success');
      return true;
    }
    snoozeInstall(3);
  } catch (e) { console.warn('[install]', e); }
  return false;
}

async function shareAppLink() {
  const url = 'https://deeprwa.kozow.com/';
  if (navigator.share) {
    try { await navigator.share({ title: 'DeepRWA', text: 'DeepRWA — your AI assistant, made in Rwanda', url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied — open it on your other device', 'success'); }
  catch { toast(url, 'info', 6000); }
}

// ---- Auto banner: slides in, disappears by itself after a few seconds ----
function showInstallBanner() {
  if (_installBannerShownThisPage || isStandaloneApp() || installSnoozed()) return;
  if (!_deferredInstallPrompt && wasInstalledBefore()) return;
  _installBannerShownThisPage = true;
  const native = !!_deferredInstallPrompt;
  const where = PLATFORM.isMobile ? (PLATFORM.isIOS ? (PLATFORM.os === 'iPadOS' ? 'iPad' : 'iPhone') : 'phone') : 'computer';
  const el = document.createElement('div');
  el.className = 'install-banner';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Install DeepRWA');
  el.innerHTML = `
    <img src="/av.png" alt="" class="install-banner-icon" />
    <div class="install-banner-text">
      <strong>Install DeepRWA</strong>
      <span>${PLATFORM.isInApp ? 'Open in your browser to install the app' : `Add the app to your ${where} — faster, full-screen, one tap away`}</span>
    </div>
    <button type="button" class="install-banner-btn">${native ? 'Install' : 'How?'}</button>
    <button type="button" class="install-banner-close" aria-label="Close"><i data-lucide="x"></i></button>
    <div class="install-banner-progress"><span style="animation-duration:${BANNER_VISIBLE_MS}ms"></span></div>`;
  document.body.appendChild(el);
  _installBannerEl = el;
  refreshIcons();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));

  el.querySelector('.install-banner-btn').addEventListener('click', async () => {
    if (_deferredInstallPrompt) await triggerNativeInstall();
    else { snoozeInstall(7); hideInstallBanner(); openGetAppModal(); }
  });
  el.querySelector('.install-banner-close').addEventListener('click', () => { snoozeInstall(7); hideInstallBanner(); });

  // Pause the countdown while the user is touching / hovering the banner.
  const pause = () => {
    if (!_bannerHideTimer) return;
    clearTimeout(_bannerHideTimer); _bannerHideTimer = null;
    _bannerRemaining = Math.max(1500, _bannerRemaining - (Date.now() - _bannerShownAt));
    el.classList.add('paused');
  };
  const resume = () => {
    if (_bannerHideTimer || !_installBannerEl) return;
    el.classList.remove('paused');
    _bannerShownAt = Date.now();
    _bannerHideTimer = setTimeout(autoHide, _bannerRemaining);
  };
  el.addEventListener('pointerenter', pause);
  el.addEventListener('pointerleave', resume);
  el.addEventListener('touchstart', pause, { passive: true });
  el.addEventListener('touchend', () => setTimeout(resume, 1200), { passive: true });

  const autoHide = () => { snoozeInstall(2); hideInstallBanner(); };
  _bannerRemaining = BANNER_VISIBLE_MS;
  _bannerShownAt = Date.now();
  _bannerHideTimer = setTimeout(autoHide, BANNER_VISIBLE_MS);
}

function hideInstallBanner() {
  if (_bannerHideTimer) { clearTimeout(_bannerHideTimer); _bannerHideTimer = null; }
  const el = _installBannerEl;
  _installBannerEl = null;
  if (!el) return;
  el.classList.remove('show');
  setTimeout(() => el.remove(), 350);
}

function updateGetAppVisibility() {
  document.body.classList.toggle('is-standalone', isStandaloneApp());
}

function setupInstallUI() {
  updateGetAppVisibility();
  try {
    window.matchMedia('(display-mode: standalone)').addEventListener('change', updateGetAppVisibility);
  } catch {}
  const topBtn = $('topGetAppBtn');
  if (topBtn) topBtn.addEventListener('click', () => { if (_deferredInstallPrompt) triggerNativeInstall(); else openGetAppModal(); });
  if (new URLSearchParams(location.search).has('getapp')) setTimeout(openGetAppModal, 400);
  if (isStandaloneApp() || installSnoozed()) return;

  if (isChromiumInstallCapable()) {
    // Chrome / Edge / Samsung… tell us when the app is installable. If the
    // event already fired, show now; if it never fires (already installed),
    // stay quiet.
    if (_deferredInstallPrompt) setTimeout(showInstallBanner, 2500);
    else {
      _onInstallPromptReady = () => setTimeout(showInstallBanner, 2500);
      // Samsung Internet doesn't always fire the event — fall back to steps.
      if (PLATFORM.isSamsung) setTimeout(() => { if (!_deferredInstallPrompt) showInstallBanner(); }, 6000);
    }
  } else {
    // iPhone / iPad / Mac Safari / Firefox / in-app browsers: manual steps.
    setTimeout(showInstallBanner, 3000);
  }
}

// ============ BOOT ============
forceClearCache().then(() => {
  init();
  window.setInterval(() => updateAdminEntry(true), 60000);
  maybeShowDiagnosticPanel();
});
