import appIcon from "./icon.svg";
import { t } from "./i18n";
import type { Profile } from "./mygo";

export function accountStrip(profile:Profile|undefined, icon:(name:string)=>string, escape:(value:string)=>string, connection:string, windowTools:string):string {
 const label=profile?.username?.trim()||profile?.name||t("Menu");
 const item=(action:string,glyph:string,text:string)=>
  `<button type="button" data-action="${action}">${icon(glyph)}${escape(t(text))}</button>`;
 return `<div class="window-strip">
  <div class="station-brand">
   <button type="button" class="brand" data-view="library"><img class="brand-mark" src="${appIcon}" alt="">Syno Music</button>
   <button type="button" class="icon-button" id="toggle-sidebar" aria-controls="station-sidebar">${icon("panel-left")}</button>
  </div>
  <div class="window-tools">${windowTools}</div>
  <div class="station-connection">${connection}</div><div class="account">
  <button type="button" id="user-btn" aria-controls="user-menu" aria-expanded="false">
   <span>${escape(label)}</span>${icon("chevron-down")}
  </button>
  <div id="user-menu" hidden>
   ${item("show-settings","settings","Settings")}
   ${item("skins","palette","Skins")}
   ${item("shortcuts","keyboard","Keyboard shortcuts")}
   ${item("help","circle-help","Help")}
   ${profile?`<hr>${item("sign-out","log-out","Sign out")}`:""}
  </div>
 </div></div>`;
}

export function connectionMenu(profiles:Profile[],source:string,icon:(name:string)=>string,h:(s:string)=>string){
 const add=`<button type="button" class="connect-server" data-action="server">${icon("plus")}${h(t("Add server"))}</button>`;
 if(!profiles.length)return add;
 const sources=[...profiles,{id:"local",name:t("Local music")}];
 const current=sources.find(p=>p.id===source)||sources[sources.length-1];
 return `<button type="button" id="source-btn" aria-controls="source-menu" aria-expanded="false" title="${h(t("Music source"))}">
  ${icon(source==="local"?"folder":"server")}<span>${h(current.name)}</span>${icon("chevron-down")}</button>
  <div id="source-menu" hidden>${add}<hr>
   ${sources.map(p=>`<button type="button" data-switch-source="${h(p.id)}" aria-pressed="${p.id===source}">
    ${icon("check")}<span>${h(p.name)}</span></button>`).join("")}
   <hr><button type="button" data-action="manage-servers">${icon("settings")}${h(t("Server profiles"))}</button>
  </div>`;
}

const areas=".window-strip .account, .window-strip .station-connection";
export function bindAccountMenu(root:HTMLElement):void {
 root.querySelectorAll<HTMLElement>(areas).forEach(area=>{
  const trigger=area.querySelector<HTMLButtonElement>("button[aria-controls]");
  const menu=area.querySelector<HTMLElement>("div[hidden]");
  if(trigger&&menu)bindDisclosure(area,trigger,menu);
 });
}
function bindDisclosure(area:HTMLElement,trigger:HTMLButtonElement,menu:HTMLElement){
 let timer=0, pinned=false;
 function show(open:boolean){
  clearTimeout(timer);
  if(open&&menu.hidden)dismissAccountMenu();
  menu.hidden=!open;
  trigger.setAttribute("aria-expanded",String(open));
  if(!open)pinned=false;
 }
 if(trigger.id==="user-btn")area.onpointerenter=e=>{if(e.pointerType==="mouse"&&!document.querySelector("#source-menu:not([hidden])"))show(true);};
 area.onpointerleave=()=>{
  if(!pinned&&!menu.contains(document.activeElement))timer=window.setTimeout(()=>show(false),150);
 };
 trigger.onclick=()=>{pinned=!pinned;show(pinned);};
 area.addEventListener("focusout",e=>{if(!area.contains(e.relatedTarget as Node|null))show(false);});
 menu.addEventListener("click",e=>{
  if((e.target as Element).closest("button")){show(false);trigger.focus({preventScroll:true});}
 },true);
 area.onkeydown=e=>{
  if(!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  pinned=true;show(true);
  const items=Array.from(menu.querySelectorAll("button"));
  const i=items.indexOf(document.activeElement as HTMLButtonElement);
  const last=items.length-1;
  const next=e.key==="Home"?0:e.key==="End"?last:e.key==="ArrowDown"?(i+1)%items.length:i<=0?last:i-1;
  items[next].focus();
 };
 area.addEventListener("dismiss",()=>show(false));
}

export function dismissAccountMenu(restoreFocus=false):boolean {
 for(const area of document.querySelectorAll<HTMLElement>(areas)){
  const trigger=area.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
  if(!trigger)continue;
  area.dispatchEvent(new Event("dismiss"));
  if(restoreFocus)trigger.focus();
  return true;
 }
 return false;
}
