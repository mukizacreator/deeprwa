(() => {
  'use strict';
  const audience = location.pathname.startsWith('/gift-from-Mukiza') ? 'gift' : 'app';
  const shown = new Set();
  let host;
  function mount(item) {
    if (shown.has(item.id)) return;
    shown.add(item.id);
    host ||= (() => {const x=document.createElement('aside');x.className='dr-announcements';x.setAttribute('aria-label','Site announcements');document.body.append(x);return x;})();
    const card=document.createElement('section');card.className=`dr-announcement dr-${item.severity||'info'}`;card.setAttribute('role','status');
    const copy=document.createElement('div');const title=document.createElement('strong');title.textContent=item.title;const body=document.createElement('p');body.textContent=item.body;copy.append(title,body);if(typeof item.photo_url==='string'&&/^https:\/\//i.test(item.photo_url)){const photo=document.createElement('img');photo.className='dr-announcement-photo';photo.src=item.photo_url;photo.alt='Announcement profile photo';photo.loading='lazy';card.append(photo);}
    const close=document.createElement('button');close.type='button';close.className='dr-announcement-close';close.setAttribute('aria-label','Dismiss announcement');close.textContent='×';close.addEventListener('click',()=>card.remove());card.append(copy,close);host.append(card);
  }
  function addStyles(){if(document.getElementById('dr-announcement-css'))return;const s=document.createElement('style');s.id='dr-announcement-css';s.textContent='.dr-announcements{position:fixed;z-index:10020;top:max(12px,env(safe-area-inset-top));left:50%;translate:-50% 0;width:min(680px,calc(100vw - 24px));display:grid;gap:8px;pointer-events:none;font:14px/1.5 system-ui,sans-serif}.dr-announcement{position:relative;display:flex;align-items:flex-start;gap:12px;padding:13px 54px 13px 14px;border:1px solid #ffffff35;border-radius:14px;background:linear-gradient(140deg,#162c3df2,#241b3ef2);box-shadow:0 12px 38px #0008;color:#fff;backdrop-filter:blur(14px);pointer-events:auto}.dr-announcement.dr-security{border-color:#ffbd6c99;background:linear-gradient(140deg,#402b19f2,#311d32f2)}.dr-announcement.dr-success{border-color:#79edc788}.dr-announcement strong{display:block;font-size:.86rem}.dr-announcement-photo{flex:none;width:42px;height:42px;object-fit:cover;border-radius:50%;border:1px solid #ffffff55}.dr-announcement p{margin:4px 0 0;color:#d8dfef;font-size:.78rem;white-space:pre-wrap}.dr-announcement-close{position:absolute;z-index:1;top:4px;right:4px;display:grid;place-items:center;flex:none;width:44px;height:44px;border:0;border-radius:12px;background:transparent;color:#fff;font-size:1.45rem;line-height:1;cursor:pointer;touch-action:manipulation}.dr-announcement-close:hover,.dr-announcement-close:focus-visible{background:#ffffff20;outline:2px solid #fff;outline-offset:-2px}';document.head.append(s);}
  async function check(){try{const r=await fetch(`/api/announcements/active?audience=${audience}`,{cache:'no-store'});if(!r.ok)return;const d=await r.json();if((d.announcements||[]).length){addStyles();for(const a of [...d.announcements].reverse())mount(a);}}catch(_){}}
  check();setInterval(check,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
})();
