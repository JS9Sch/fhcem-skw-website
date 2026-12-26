// The 肢體專區 menu, shared by the member app (/members/app.js), 會友消息 and 內容管理, so the
// three always show the same items. Names and addresses only; every page checks the login itself.
window.memberNav = (() => {
const icons={home:'<path d="m3 10 9-7 9 7v11H3z"/><path d="M9 21v-8h6v8"/>',attendance:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 13l3 3 5-6"/>',songs:'<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="17" cy="16" rx="3" ry="3"/>',rooms:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>',ppt:'<path d="M3 3h18v13H3zM12 16v5M7 21l5-5 5 5M7 7h10M7 11h6"/>',resources:'<path d="M3 5h7l2 3h9v12H3z"/>',news:'<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5"/>',edit:'<path d="m4 20 1-5L16 4l4 4L9 19zM14 6l4 4"/>',sermon:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7"/>',weekly:'<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 14h7M9 17h4"/>',monthly:'<path d="M12 6.5C10 5 7 4.500 3.500 4.500v13c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2v-13c-3.500 0-6.500.5-8.500 2zM12 6.500v13"/>',photos:'<rect x="3" y="5" width="18" height="14" rx="1.500"/><path d="m3 16 5-5 4 4 3-3 6 5"/><circle cx="16" cy="9.500" r="1.300"/>',updates:'<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>'};
const navItems=[['home','總覽','/members/'],['news','會友消息','/members/news/'],['resources','講道及資源','/members/resources/'],['attendance','團契點名','/members/attendance/'],['songs','詩歌庫','/members/songs/'],['rooms','房間預約','/members/rooms/'],['ppt','詩歌簡報','/members/ppt/'],['updates','網站更新','/members/updates/']];
const EDIT=['edit','內容管理','/members/edit/'];
const DEV=['rooms'];
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[n]}</svg>`;
// What waits for this person in 內容管理: letters from visitors and, for 網站管理員, changes by others.
const waiting=({changes=0,letters=0}={})=>[letters&&`${letters} 封來信`,changes&&`${changes} 項新修改`].filter(Boolean);
const links=(view,s={})=>(s.edit?[...navItems,EDIT]:navItems).map(([i,t,u])=>`<a class="${i===view?'active':''}" href="${u}" ${i===view?'aria-current="page"':''}>${icon(i)}<span>${t.replace('及','及<wbr>')}${i==='edit'?waiting(s).map(x=>` <b class="cms-dot">${x}</b>`).join(''):''}</span>${DEV.includes(i)?'<span class="wip" title="這項功能仍在開發中">開發中</span>':''}</a>`).join('');
async function logout(button,failed){button.disabled=true;try{const r=await fetch('/api/logout',{method:'POST'});if(!r.ok)throw new Error();try{for(const k of Object.keys(localStorage))if(k==='fhcem-editor'||k.startsWith('fhcem-cms-draft:'))localStorage.removeItem(k);localStorage.removeItem('fhcem-slides-v1');indexedDB.deleteDatabase('fhcem-slides')}catch{}location.replace('/')}catch{button.disabled=false;failed()}}
// On a phone each page but 總覽 starts with one line instead of the site header, path and menu
// (members.css, up to 900px); its button opens the same menu (ui.js). `#member-logout` stays in the page.
const line=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const bar=view=>view==='home'?'':`<div class="side-bar"><a href="/members/" aria-label="返回肢體專區">${line('m15 5-7 7 7 7')}肢體專區</a><button type="button" class="side-open" aria-haspopup="dialog" aria-expanded="false">${line('M4 7h16M4 12h16M4 17h16')}功能</button></div>`;
const label=a=>[...a.querySelector('span').childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
document.addEventListener('click',e=>{
  const b=e.target.closest?.('.side-open');if(!b)return;
  const pages=[...document.querySelectorAll('.side-nav a')].map(a=>({svg:a.querySelector('svg').outerHTML,label:label(a),note:[...a.querySelectorAll('.cms-dot')].map(x=>x.textContent).join('・')||(a.querySelector('.wip')?'開發中':''),href:a.getAttribute('href'),current:a.classList.contains('active')}));
  ui.menu(b,'肢體專區',[...pages,{icon:'back',label:'教會網站主頁',href:'/'},{icon:'exit',label:'登出',run:()=>document.getElementById('member-logout')?.click()}]);
});
// 會友消息 and 內容管理 leave an empty menu in the page; this script stands right after it, so the
// menu is there before the page is painted. The login answer then adds what only editors see.
const side=document.querySelector('.side-nav[data-view]');let known={};
const mark=news=>{if(!side)return;known={...known,...news};side.innerHTML=links(side.dataset.view,known)};
if(side){
  let edit=side.dataset.view==='edit';try{edit=edit||!!localStorage.getItem('fhcem-editor')}catch{}
  side.innerHTML=links(side.dataset.view,{edit});
  const brought=document.getElementById('session'); // the answer of /api/session, which the page brings with it
  (brought?Promise.resolve(JSON.parse(brought.textContent)):fetch('/api/session',{cache:'no-store'}).then(r=>r.json())).then(s=>{if(s.authenticated)mark(s)}).catch(()=>{});
  document.getElementById('member-logout')?.addEventListener('click',e=>{const b=e.currentTarget;logout(b,()=>{b.textContent='登出未完成，請再試';window.ui?.toast(null,'登出未完成，請檢查網絡後再試。','bad')})});
  if(side.dataset.view==='news')side.closest('.member-shell').insertAdjacentHTML('afterbegin',bar('news'));
}
return {icons,icon,navItems,DEV,links,waiting,mark,bar,logout};
})();
