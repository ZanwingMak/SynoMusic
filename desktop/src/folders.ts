import type { Song, FolderEntry } from "./mygo";

type Child = {id:string; name:string; count?:number; cover?:Song};
type Directory = {children:Child[]; files:Song[]; names:Map<string,string>};
export type Trail = {id:string; name:string}[];
export function isFolder(view:string) { return view==="folders"||view.startsWith("folder:"); }
export function trail(view:string):Trail { return view==="folders"?[]:JSON.parse(view.slice(7)); }
export function folderView(path:Trail) { return path.length?"folder:"+JSON.stringify(path):"folders"; }

// A provider's playback key is not necessarily a filesystem path.
function parts(song:Song,provider:string) {
  let path=song.libraryPath||(["local","smb","webDAV"].includes(provider)?song.path:"")||"";
  if(/^\w+:\/\//.test(path)){
    try{return new URL(path).pathname.split("/").filter(Boolean).map(decodeURIComponent);}
    catch{return [];}
  }
  return path.replace(/\\/g,"/").split("/").filter(Boolean);
}
export function localDirectory(songs:Song[],provider:string,path:Trail):Directory {
  const paths=songs.map(song=>({song,parts:parts(song,provider)})).filter(item=>item.parts.length);
  const first=paths[0]?.parts||[];
  let base=0;
  while(base<first.length-1 && paths.every(p=>p.parts.length>base+1 && p.parts[base]===first[base]))base++;
  const depth=base+path.length;
  const children=new Map<string,Child>(),files:Song[]=[],names=new Map<string,string>();
  for(const entry of paths){
    if(!path.every((p,i)=>entry.parts[base+i]===p.id))continue;
    const name=entry.parts[depth];
    if(entry.parts.length===depth+1){
      names.set(entry.song.id,name);
      files.push(entry.song);
    }else if(entry.parts.length>depth+1){
      const child=children.get(name);
      if(child)child.count=(child.count||0)+1;
      else children.set(name,{id:name,name,count:1,cover:entry.song});
    }
  }
  return {children:[...children.values()],files,names};
}
export function remoteDirectory(entries:FolderEntry[],songs:Song[]):Directory {
  const index=new Map(songs.map(song=>[song.id,song]));
  const children:Child[]=[],files:Song[]=[],names=new Map<string,string>();
  for(const entry of entries){
    if(!entry.songID){children.push({id:entry.id,name:entry.name});continue;}
    const track=index.get(entry.songID);
    if(track){files.push(track);names.set(track.id,entry.name);}
  }
  return {children,files,names};
}
