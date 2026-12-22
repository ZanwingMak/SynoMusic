import { t } from "./i18n";
import { trackSpeaker } from "./station-icons";

export const fields = {
  title:"Title", album:"Album", artist:"Artist", albumArtist:"Album artist",
  composer:"Composer", genre:"Genre", duration:"Duration", year:"Year",
  discNumber:"Disc", trackNumber:"Track", rating:"Rating", codec:"Codec",
};
export type Field = keyof typeof fields;
const defaults: Field[] = ["title","album","artist","duration","year","trackNumber","rating"];
const sizing: Record<Field,[number,number]> = {
  title:[128,3], album:[112,2], artist:[108,2], albumArtist:[112,2], composer:[112,2],
  genre:[94,1], duration:[84,0], year:[62,0], discNumber:[58,0], trackNumber:[78,0],
  rating:[76,0], codec:[70,0],
};
type Layout<K extends string> = {order:K[]; visible:K[]; widths:Partial<Record<K,number>>};
type Sizing = [number,number];

// Each kind of list owns its preferences. Repeated sections can share a layout.
export function columnSet<K extends string>(kind:string,labels:Record<K,string>,initial:K[],sizes:Record<K,Sizing>) {
 const keys=Object.keys(labels) as K[];
 const storageKey=`synomusic.${kind}Columns.v1`;
 const selector=`.track-list[data-columns="${kind}"]`;
 function readLayout():Layout<K> {
   try {
     const saved:Layout<K>=JSON.parse(localStorage.getItem(storageKey)||"null");
     if (saved && Array.isArray(saved.visible) && saved.visible.length && saved.visible.every(k=>keys.includes(k)) &&
        Array.isArray(saved.order) && saved.order.every(k=>keys.includes(k)) &&
        new Set(saved.order).size===saved.order.length && saved.widths && typeof saved.widths==="object") {
       saved.order.push(...keys.filter(k=>!saved.order.includes(k)));
       return saved;
     }
   } catch { /* Invalid preferences revert to the standard layout. */ }
   return {order:[...keys],visible:[...initial],widths:{}};
 }
 let layout=readLayout();
 function columns() { return layout.order.filter(k=>layout.visible.includes(k)); }
 function grid() {
   const widths=columns().map(k=>{
     const [min,weight]=sizes[k],width=layout.widths[k];
     if(width && Number.isFinite(width))return `${Math.max(52,Math.min(1600,width))}px`;
     return weight?`minmax(${min}px,${weight}fr)`:`${min}px`;
   });
   if(kind!=="track")return `42px ${widths.join(" ")} var(--catalog-actions,36px)`;
   return `36px var(--index-width,32px) 34px ${widths.join(" ")} var(--song-actions-width,70px)`;
 }
 function header(sort:string,descending:boolean) {
   const leading=kind==="track"
     ? `<span class="station-track-check"></span><span class="station-index">#</span><span class="station-control-slot">${trackSpeaker}</span>`
     : "<span></span>";
   return `<div class="song-row table-header">${leading}${columns().map(k=>
     `<div class="column" data-field="${k}"><button type="button" title="${t(labels[k])}" data-sort="${k}">${t(labels[k])}${sort===k?(descending?" ▾":" ▴"):""}</button><span class="resize-column" role="separator" aria-orientation="vertical" aria-label="${t(labels[k])}" tabindex="0"></span></div>`
   ).join("")}<details class="track-menu column-menu"><summary title="${t("Columns")}" aria-label="${t("Columns")}">⋮</summary><div>
   ${layout.order.map((key,i)=>`<div class="column-option"><label><input type="checkbox" data-column="${key}" ${layout.visible.includes(key)?"checked":""} ${layout.visible.length===1&&layout.visible[0]===key?"disabled":""}>${t(labels[key])}</label><button data-move="-1" aria-label="${t("Move up")} · ${t(labels[key])}" ${i===0?"disabled":""}>↑</button><button data-move="1" aria-label="${t("Move down")} · ${t(labels[key])}" ${i===keys.length-1?"disabled":""}>↓</button></div>`).join("")}
   <button data-reset-columns>${t("Reset columns")}</button></div></details></div>`;
 }
 function move(from:K,to:K) {
   const pos=layout.order.indexOf(to);
   layout.order.splice(layout.order.indexOf(from),1);
   layout.order.splice(pos,0,from);
 }
 function bind(render:()=>void,sort:(key:K)=>void) {
  document.querySelectorAll<HTMLElement>(selector).forEach((table,index)=>{
   const menu=table.querySelector<HTMLDetailsElement>(".column-menu")!;
   table.querySelector<HTMLElement>(".table-header")!.oncontextmenu=event=>{
    event.preventDefault();menu.open=true;
   };
   const save=(open=false)=>{
     localStorage.setItem(storageKey,JSON.stringify(layout));
     const left=table.scrollLeft;
     const popup=menu.querySelector("div")!;
     const scroll=popup.scrollTop;
     const focus=Array.from(popup.querySelectorAll("input,button")).indexOf(document.activeElement as HTMLElement);
     render();
     const next=document.querySelectorAll<HTMLElement>(selector)[index];
     if(!next)return;
     next.scrollLeft=left;
     if(open){
       const updated=next.querySelector<HTMLDetailsElement>(".column-menu")!;
       updated.open=true;
       updated.querySelector<HTMLElement>("div")!.scrollTop=scroll;
       updated.querySelectorAll<HTMLElement>("input,button")[focus]?.focus({preventScroll:true});
     }
   };
   table.querySelectorAll<HTMLInputElement>("[data-column]").forEach(box=>{
     const key=box.dataset.column as K;
     box.onchange=()=>{
       layout.visible=box.checked?[...layout.visible,key]:layout.visible.filter(k=>k!==key);
       save(true);
     };
     box.closest(".column-option")!.querySelectorAll<HTMLButtonElement>("[data-move]").forEach(b=>{
       b.onclick=()=>{move(key,layout.order[layout.order.indexOf(key)+Number(b.dataset.move)]);save(true);};
     });
   });
   table.querySelector<HTMLButtonElement>("[data-reset-columns]")!.onclick=()=>{
     localStorage.removeItem(storageKey);layout=readLayout();save();
   };
   const heads=[...table.querySelectorAll<HTMLElement>(".column")];
   heads.forEach(head=>{
     const key=head.dataset.field as K, grip=head.querySelector<HTMLElement>(".resize-column")!;
     const label=head.querySelector<HTMLButtonElement>("button")!;
     const resize=(width:number)=>{
       layout.widths[key]=Math.max(52,Math.min(1600,Math.round(width)));
       table.style.setProperty("--columns",grid());
     };
     grip.ondblclick=()=>{delete layout.widths[key];save();};
     grip.onkeydown=e=>{
       if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
       e.preventDefault();resize(head.offsetWidth+(e.key==="ArrowLeft"?-12:12));
       localStorage.setItem(storageKey,JSON.stringify(layout));
     };
     let dragged=false;
     label.onclick=()=>{if(!dragged)sort(key);dragged=false;};
     head.onpointerdown=e=>{
       if(e.button!==0)return;
       const resizing=e.target===grip, start=e.clientX, width=head.offsetWidth;
       const target=resizing?grip:label;
       dragged=false;
       target.setPointerCapture(e.pointerId);
       let destination=head;
       target.onpointermove=event=>{
         const delta=event.clientX-start;
         if(!dragged&&Math.abs(delta)<4)return;
         dragged=true;
         if(resizing){resize(width+delta);return;}
         destination.classList.remove("drop-target");
         destination=heads.find(el=>el.getBoundingClientRect().right>event.clientX)||heads[heads.length-1];
         destination.classList.add("drop-target");
       };
       target.onlostpointercapture=()=>{
         target.onpointermove=null;
         destination.classList.remove("drop-target");
         if(!dragged)return;
         if(!resizing)move(key,destination.dataset.field as K);
         save();
       };
     };
   });
  });
 }
 return {columns,grid,header,bind};
}
export const trackColumns=columnSet("track",fields,defaults,sizing);
