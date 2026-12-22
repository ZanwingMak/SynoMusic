import {t} from "./i18n";
import type {Song,Playlist} from "./mygo";
import {playerIcon} from "./station-icons";

export const ratings=new Set<number>();
const filterIcon=`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true" fill="currentColor">
 <path fill-rule="evenodd" d="M1 0h16v3h-1.6L10 9v6l-2-1.6V9L2.6 3H1zm4.2 3L9 7.1 12.8 3z"/>
 <path d="m15.4 6.1 1.3 3.2 3.3.2-2.6 2.2.9 3.4-2.9-1.9-2.9 1.9.9-3.4-2.6-2.2 3.4-.2z"/>
</svg>`;
function ratingChoices(filter:boolean,score=-1){
 return [0,1,2,3,4,5].map(n=>{
  const label=n?`${n} ${t(n===1?"star":"stars")}`:t("No rating");
  if(filter)return `<label><input type="checkbox" data-filter-rating="${n}" ${ratings.has(n)?"checked":""}>${label}</label>`;
  return `${n===1?"<hr>":""}<button role="menuitemradio" aria-checked="${score===n}" data-action="selection-rate-${n}"><span class="station-check"></span>${label}</button>`;
 }).join("");
}
type Options={
 items:Song[]; total:number; playlists:Playlist[]; rating:(id:string)=>number;
 escape:(text:string)=>string; collection:boolean; radio:string; favorites:string[]; playlistsPage:boolean;folder:boolean;pinEnabled:boolean; queueIndex?:number; queueSize?:number;
};
export function musicActionMenu({items,total,playlists,rating,escape,collection,radio,favorites,playlistsPage,folder,pinEnabled,queueIndex,queueSize=0}:Options):string {
 const active=items.length>0, single=items.length===1, queue=queueIndex!==undefined;
 const score=active&&items.every(song=>rating(song.id)===rating(items[0].id))?rating(items[0].id):-1;
 const command=(name:string,label:string,enabled=active)=>
  `<button role="menuitem" data-action="${name}" ${enabled?"":"disabled"}>${t(label)}</button>`;
 const branch=(label:string,content:string,enabled=active)=>
  `<section class="station-branch"><button role="menuitem" aria-haspopup="menu" aria-expanded="false" ${enabled?"":"disabled"}>${t(label)}</button>
   <div role="menu" aria-label="${escape(t(label))}" class="station-submenu" hidden>${content}</div></section>`;
 const info=`${command("selection-info","Song information",single)}
   ${command("selection-search","Search information online",single)}
   ${branch("Rating",ratingChoices(false,score))}`;
 const save=branch("Save to personal playlist",playlists.filter(p=>!p.smart).map(p=>
  `<button role="menuitem" data-playlist-target="${escape(p.id)}" title="${escape(p.name)}">${escape(p.name)}</button>`
 ).join("")+command("selection-playlist","New Playlist",active||queueSize>0),active||queueSize>0);
 const download=command("selection-download","Download selected song(s)",items.some(s=>!["radio","local","podcast"].includes(s.profileID)));
 const pin=command("pin-selection",folder?"Pin current folder":"Pin selected items",pinEnabled);
 const folderIndex=folder&&!total&&!ratings.size;
 const stationActions=`${command("selection-play","Play")}${command("selection-last","Add selections to queue")}${command("selection-next","Add selections next to current")}<hr>
 ${command("favorite-station",single&&favorites.includes(items[0].id)?"Remove from favorites":"Add to favorites",single)}
 ${command("add-station","Add station",true)}${radio==="user-radio"?command("remove-station","Remove",single):""}`;
 const commands=radio?stationActions:playlistsPage?`${command("new-playlist","Create playlist",true)}${command("new-smart-playlist","New smart playlist",true)}<hr>${command("import-playlist","Import playlist",true)}`:
  folderIndex?`${command("refresh","Refresh",true)}${pin}`:
  queue?`${command("selection-play","Play",queueSize>0)}
  ${command("save-queue","Save playing queue",queueSize>0)}${save}<hr>
  ${command("selection-remove","Remove")}${command("clear-queue","Remove all",queueSize>0)}<hr>
  ${command("download-queue","Download playlist",queueSize>0)}${download}<hr>${info}<hr>
  ${command("selection-up","Up",queueIndex>0)}${command("selection-down","Down",active&&queueIndex<queueSize-1)}`:
  `${command("selection-play","Play")}
   ${command("selection-last","Add selections to queue")}
   ${command("selection-next","Add selections next to current")}
   ${collection?"":`<hr>${info}`}<hr>${save}${download}${collection||folder?"<hr>"+pin:""}`;
 return `<details class="track-menu action-menu">
   <summary aria-haspopup="menu">${t("Action")}</summary>
   <div role="menu">${commands}</div>
  </details>`;
}

export function musicActions(options:Options):string {
 const {total,queueIndex,playlistsPage,folder,radio,collection,escape}=options;
 const queue=queueIndex!==undefined, folderIndex=folder&&!total&&!ratings.size;
 const filterTitle=escape(t("Filter by rating"));
 return `<div class="music-actions">
  ${queue||playlistsPage||folderIndex?"":`<button class="button primary" data-action="play-all" ${total?"":"disabled"}>${playerIcon("play")}<span>${t("Play all")}</span></button>
  <button class="button" data-action="shuffle-all" ${total?"":"disabled"}>${playerIcon("shuffle")}<span>${t("Shuffle")}</span></button>`}
  ${queue||radio||collection||playlistsPage||folderIndex?"":`<details class="track-menu rating-filter ${ratings.size?"filtered":""}">
   <summary title="${filterTitle}" aria-label="${filterTitle}">${filterIcon}</summary>
   <div>${ratingChoices(true)}</div>
  </details>`}
  ${musicActionMenu(options)}
  ${queue?"":`<button class="station-settings" data-action="show-settings">${t("Settings")}</button>`}
 </div>`;
}

export function bindRatingFilter(root:HTMLElement, refresh:()=>void){
 root.querySelectorAll<HTMLInputElement>("[data-filter-rating]").forEach(input=>input.onchange=()=>{
  const n=Number(input.dataset.filterRating);
  if(input.checked)ratings.add(n);else ratings.delete(n);
  refresh();
  const menu=root.querySelector<HTMLDetailsElement>(".rating-filter");
  if(menu){
   menu.open=true;
   menu.querySelector<HTMLInputElement>(`[data-filter-rating="${n}"]`)?.focus({preventScroll:true});
  }
 });
}

// Flyouts share an edge with their parent so the pointer never crosses a gap.
export function bindFlyouts(menu:HTMLDetailsElement){
 const popup=menu.querySelector<HTMLElement>(":scope > div")!;
 let current:HTMLElement|undefined;
 function hide(){
  if(!current)return;
  current.querySelector("button")!.setAttribute("aria-expanded","false");
  current.querySelector<HTMLElement>(".station-submenu")!.hidden=true;
  current=undefined;
 }
 function show(branch:HTMLElement){
  if(current===branch)return;
  hide();
  const trigger=branch.querySelector("button")!;
  if(trigger.disabled)return;
  current=branch;
  trigger.setAttribute("aria-expanded","true");
  const sub=branch.querySelector<HTMLElement>(".station-submenu")!;
  sub.hidden=false;
  const r=branch.getBoundingClientRect();
  const left=r.right+sub.offsetWidth<=innerWidth-6?r.right:r.left-sub.offsetWidth;
  sub.style.left=`${Math.max(4,left)}px`;
  sub.style.top=`${Math.max(4,Math.min(r.top,innerHeight-4-sub.offsetHeight))}px`;
 }
 for(const item of popup.children){
  if(!(item instanceof HTMLElement))continue;
  const branch=item.classList.contains("station-branch");
  item.onpointerenter=()=>branch?show(item):hide();
  if(branch)item.querySelector("button")!.onclick=()=>show(item);
 }
 menu.addEventListener("toggle",()=>{if(!menu.open)hide();});
 menu.addEventListener("keydown",event=>{
  const target=event.target as HTMLElement;
  const sub=target.closest<HTMLElement>(".station-submenu");
  const parent=target.closest<HTMLElement>(".station-branch");
  const key=event.key;
  if((key==="Escape"||key==="ArrowLeft")&&current){
   const trigger=current.querySelector("button")!;
   hide();trigger.focus();
  }else if(key==="ArrowRight"&&parent&&!sub){
   show(parent);
   parent.querySelector<HTMLElement>(".station-submenu button:enabled")?.focus();
  }else if(["ArrowDown","ArrowUp","Home","End"].includes(key)){
   const items=Array.from((sub||popup).querySelectorAll<HTMLElement>(":scope > button:enabled,:scope > section > button:enabled,:scope > label input"));
   if(!items.length)return;
   menu.open=true;
   if(!sub)hide();
   const i=items.indexOf(target);
   const next=key==="Home"?0:key==="End"?items.length-1:key==="ArrowDown"?(i+1)%items.length:i<=0?items.length-1:i-1;
   items[next].focus();
  }else return;
  event.preventDefault();event.stopPropagation();
 });
}
