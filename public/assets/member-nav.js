// The 肢體專區 menu, shared by the member app (/members/app.js), 會友消息 and 內容管理, so the
// three always show the same items. Names and addresses only; every page checks the login itself.
window.memberNav = (() => {
const icons={home:'<path d="m3 10 9-7 9 7v11H3z"/><path d="M9 21v-8h6v8"/>',attendance:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 13l3 3 5-6"/>',songs:'<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="17" cy="16" rx="3" ry="3"/>',rooms:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>',ppt:'<path d="M3 3h18v13H3zM12 16v5M7 21l5-5 5 5M7 7h10M7 11h6"/>',resources:'<path d="M3 5h7l2 3h9v12H3z"/>',news:'<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5"/>',edit:'<path d="m4 20 1-5L16 4l4 4L9 19zM14 6l4 4"/>',updates:'<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>'};
const navItems=[['home','總覽','/members/'],['news','會友消息','/members/news/'],['resources','講道及資源','/members/resources/'],['attendance','團契點名','/members/attendance/'],['songs','詩歌庫','/members/songs/'],['rooms','房間預約','/members/rooms/'],['ppt','詩歌簡報','/members/ppt/'],['updates','網站更新','/members/updates/']];
const EDIT=['edit','內容管理','/members/edit/'];
const DEV=['rooms'];
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[n]}</svg>`;
const links=(view,{edit=false,changes=0}={})=>(edit?[...navItems,EDIT]:navItems).map(([i,t,u])=>`<a class="${i===view?'active':''}" href="${u}" ${i===view?'aria-current="page"':''}>${icon(i)}<span>${t}${i==='edit'&&changes?` <b class="cms-dot">${changes} 項新修改</b>`:''}</span>${DEV.includes(i)?'<span class="wip" title="這項功能仍在開發中">WIP・開發中</span>':''}</a>`).join('');
async function logout(button,failed){button.disabled=true;try{const r=await fetch('/api/logout',{method:'POST'});if(!r.ok)throw new Error();try{for(const k of Object.keys(localStorage))if(k==='fhcem-editor'||k.startsWith('fhcem-cms-draft:'))localStorage.removeItem(k);localStorage.removeItem('fhcem-slides-v1');indexedDB.deleteDatabase('fhcem-slides')}catch{}location.replace('/')}catch{button.disabled=false;failed()}}
// On a phone each page but 總覽 starts with one line instead of the site header, path and menu
// (members.css, up to 900px); its button opens the same menu (ui.js). `#member-logout` stays in the page.
const line=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const bar=view=>view==='home'?'':`<div class="side-bar"><a href="/members/" aria-label="返回肢體專區">${line('m15 5-7 7 7 7')}肢體專區</a><button type="button" class="side-open" aria-haspopup="dialog" aria-expanded="false">${line('M4 7h16M4 12h16M4 17h16')}功能</button></div>`;
document.addEventListener('click',e=>{
  const b=e.target.closest?.('.side-open');if(!b)return;
  const pages=[...document.querySelectorAll('.side-nav a')].map(a=>({svg:a.querySelector('svg').outerHTML,label:a.querySelector('span').firstChild.textContent.trim(),note:a.querySelector('.cms-dot')?.textContent||(a.querySelector('.wip')?'開發中':''),href:a.getAttribute('href'),current:a.classList.contains('active')}));
  ui.menu(b,'肢體專區',[...pages,{icon:'back',label:'教會網站主頁',href:'/'},{icon:'exit',label:'登出',run:()=>document.getElementById('member-logout')?.click()}]);
});
// 會友消息 and 內容管理 leave an empty menu in the page; this script stands right after it, so the
// menu is there before the page is painted. The login answer then adds what only editors see.
const side=document.querySelector('.side-nav[data-view]');
if(side){
  let edit=side.dataset.view==='edit';try{edit=edit||!!localStorage.getItem('fhcem-editor')}catch{}
  side.innerHTML=links(side.dataset.view,{edit});
  const known=document.getElementById('session'); // the answer of /api/session, which the page brings with it
  (known?Promise.resolve(JSON.parse(known.textContent)):fetch('/api/session',{cache:'no-store'}).then(r=>r.json())).then(s=>{if(s.authenticated)side.innerHTML=links(side.dataset.view,{edit:!!s.edit,changes:s.changes||0})}).catch(()=>{});
  document.getElementById('member-logout')?.addEventListener('click',e=>{const b=e.currentTarget;logout(b,()=>{b.textContent='登出未完成，請再試';window.ui?.toast(null,'登出未完成，請檢查網絡後再試。','bad')})});
  if(side.dataset.view==='news')side.closest('.member-shell').insertAdjacentHTML('afterbegin',bar('news'));
}
return {icons,icon,navItems,DEV,links,bar,logout};
})();
