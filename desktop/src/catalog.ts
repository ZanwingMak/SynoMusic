import {continuous} from "./continuous";
import { columnSet } from "./columns";
import {getLanguage} from "./i18n";

const labels={
 composer:"Composer",average:"Average rating",name:"Name",album:"Album",artist:"Artist",genre:"Genre",year:"Year",tracks:"Tracks",
 albums:"Albums",artists:"Artists",duration:"Duration",type:"Type",date:"Date",
 description:"Description",author:"Author"
};
type Key=keyof typeof labels;
const sizes:Record<Key,[number,number]>={
 composer:[150,3],average:[130,0],name:[150,3],album:[150,3],artist:[118,2],genre:[108,2],year:[72,0],tracks:[86,0],
 albums:[86,0],artists:[86,0],duration:[100,0],type:[130,1],date:[165,1],
 description:[220,4],author:[130,2]
};
function list(kind:string,defaults:Key[],extra:Key[]=[]){
 const available=Object.fromEntries([...defaults,...extra].map(k=>[k,labels[k]]));
 return columnSet<Key>(kind,available as Record<Key,string>,defaults,sizes);
}
const tables={
 albums:list("albums",["album","artist","year","average"],["genre","tracks","duration"]),
 artists:list("artists",["artist","average"],["albums","tracks","duration"]),
 composers:list("composers",["composer"],["artists","albums","tracks","duration"]),
 genres:list("genres",["genre","artists","albums","tracks","duration"]),
 playlists:list("playlists",["name","type","tracks","duration"],["artists","albums"]),
 serverPlaylists:list("serverPlaylists",["name","tracks"]),
 folders:list("folders",["name","tracks"],["type"]),
 queues:list("queues",["name","tracks","duration","date"]),
 mixes:list("mixes",["name","description"]),
 podcasts:list("podcasts",["name","author"])
};
type Kind=keyof typeof tables;
export type Entry={
 label:string; action:string; image:string; trailing?:string;
 values:Partial<Record<Key,string|number>>;
};
const sorting:Partial<Record<Kind,{key:Key;descending:boolean}>>={};
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:"base"});
function format(key:Key,value:string|number|undefined){
 if(value==null||value==="")return "—";
 if(key==="average")return "★".repeat(+value);
 if(key==="date")return new Date(+value).toLocaleString(getLanguage());
 if(key==="duration"){
  const seconds=Math.round(+value);
  if(!seconds)return "—";
  const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds/60)%60;
  return (hours?hours+":"+String(minutes).padStart(2,"0"):minutes)+":"+String(seconds%60).padStart(2,"0");
 }
 return String(value);
}

export function catalog(kind:Kind,rows:Entry[],escape:(v:unknown)=>string,start=0,end?:number):string{
 const table=tables[kind],sort=sorting[kind],visible=table.columns();
 if(sort)rows.sort((a,b)=>{
  const x=a.values[sort.key]??"",y=b.values[sort.key]??"";
  return (sort.descending?-1:1)*(typeof x==="number"&&typeof y==="number"?x-y:collator.compare(String(x),String(y)));
 });
 const items=rows.slice(start,end);
 if(!items.length)return "";
 const rowHTML=(row:Entry)=>`<div class="song-row catalog-row">
    <button class="catalog-open" ${row.action} aria-label="${escape(row.label)}" title="${escape(row.label)}">
     <span class="catalog-art">${row.image}</span>
     ${visible.map(k=>`<span class="catalog-cell" title="${escape(format(k,row.values[k]))}">${escape(format(k,row.values[k]))}</span>`).join("")}
    </button>${row.trailing||""}
   </div>`;
 const body=kind==="queues"||kind==="podcasts"?items.map(rowHTML).join(""):continuous(items,rowHTML);
 return `<div class="track-list catalog-list" data-columns="${kind}" style="--columns:${table.grid()}">
  ${table.header(sort?.key||"",!!sort?.descending)}
  ${body}
 </div>`;
}
export function bindCatalog(render:()=>void,scrollToStart:()=>void){
 for(const kind of Object.keys(tables) as Kind[]){
  tables[kind].bind(render,key=>{
   const previous=sorting[kind];
   if(previous?.key===key&&previous.descending)delete sorting[kind];
   else sorting[kind]={key,descending:previous?.key===key};
   scrollToStart();render();
  });
 }
}
